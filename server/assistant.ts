/**
 * Poolie: the admin's assistant for one campaign.
 *
 * It talks to the team's own AI provider through any OpenAI-compatible
 * chat-completions endpoint (OpenAI, Gemini, Groq, DeepSeek, OpenRouter,
 * Ollama…), set with three environment variables:
 *   AI_BASE_URL  e.g. https://api.openai.com/v1
 *   AI_API_KEY
 *   AI_MODEL     e.g. gpt-4.1 (optional: when empty, a model is picked from the provider's list)
 *
 * Poolie reads the campaign directly, but never changes anything itself: a
 * change comes back as a proposal listing the exact logs it touches, and the
 * admin's panel runs it through the normal admin actions only when the admin
 * confirms.
 */
import {ASSISTANT_NAME, type AssistantChatMessage, type AssistantProposal, type AssistantReply, type AssistantStep} from '../src/lib/assistantTypes.ts';
import {FIX_STATUS_LABEL, fixStatusLabel, isFixStatus} from '../src/lib/fixStatus.ts';
import {qatOverview, qatRowsForDay} from '../src/lib/qat.ts';
import type {Campaign, TestLog, TestSeverity} from '../src/types/testpool.ts';

export {ASSISTANT_NAME};

export interface AssistantConfig {
  baseUrl: string;
  apiKey: string;
  /** The model to use; empty in the settings means "pick one automatically" (see withModel). */
  model: string;
  /** True when the model was picked automatically because AI_MODEL is empty. */
  autoModel?: boolean;
  /** Most requests to the provider per minute, across everyone (AI_REQUESTS_PER_MINUTE, default 40). */
  requestsPerMinute: number;
  /** Most requests to the provider for one question (AI_MAX_CALLS_PER_QUESTION, default 6). */
  maxCallsPerQuestion: number;
}

const intEnv = (v: string | undefined, def: number, min: number, max: number) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= min ? Math.min(max, n) : def;
};

/** A pasted setting without the usual slips: spaces, line breaks, surrounding quotes. */
const cleanSetting = (v: string | undefined) => (v || '').trim().replace(/^(['"`])(.*)\1$/s, '$2').trim();

export function assistantConfig(env: NodeJS.ProcessEnv = process.env): AssistantConfig | null {
  const baseUrl = cleanSetting(env.AI_BASE_URL).replace(/\/chat\/completions\/?$/, '').replace(/\/+$/, '');
  // Keys never contain spaces; a pasted "Bearer " in front is dropped.
  const apiKey = cleanSetting(env.AI_API_KEY).replace(/^Bearer\s+/i, '').replace(/\s+/g, '');
  const model = cleanSetting(env.AI_MODEL);
  if (!baseUrl) return null;
  // A local server (Ollama) needs no key; any other provider does.
  if (!apiKey && !/^https?:\/\/(localhost|127\.0\.0\.1)/.test(baseUrl)) return null;
  return {
    baseUrl,
    apiKey,
    model,
    requestsPerMinute: intEnv(env.AI_REQUESTS_PER_MINUTE, 40, 1, 10_000),
    maxCallsPerQuestion: intEnv(env.AI_MAX_CALLS_PER_QUESTION, 6, 2, 20),
  };
}

// Which provider a key or an address belongs to, from their usual shapes.
const KEY_SHAPES: [RegExp, string][] = [
  [/^nvapi-/, 'NVIDIA'],
  [/^gsk_/, 'Groq'],
  [/^sk-or-/, 'OpenRouter'],
  [/^AIza/, 'Google Gemini'],
  [/^csk-/, 'Cerebras'],
  [/^sk-/, 'OpenAI'],
];
const HOST_SHAPES: [RegExp, string, string][] = [
  [/nvidia\.com/, 'NVIDIA', 'nvapi-'],
  [/groq\.com/, 'Groq', 'gsk_'],
  [/openrouter\.ai/, 'OpenRouter', 'sk-or-'],
  [/googleapis\.com/, 'Google Gemini', 'AIza'],
  [/cerebras\.ai/, 'Cerebras', 'csk-'],
  [/openai\.com/, 'OpenAI', 'sk-'],
];

/** A plain-words reason for a refused key (401/403), or null for other errors. */
export function keyProblem(config: AssistantConfig, status: number): string | null {
  if (status !== 401 && status !== 403) return null;
  const host = HOST_SHAPES.find(([re]) => re.test(config.baseUrl));
  const keyFrom = KEY_SHAPES.find(([re]) => re.test(config.apiKey))?.[1];
  // Real keys are long; a short value shows only its length, so it isn't revealed.
  const k = config.apiKey;
  const masked = !k ? 'empty' : k.length >= 20 ? `${k.slice(0, 6)}…${k.slice(-4)} (${k.length} characters)` : `a ${k.length}-character value, too short to be a real key`;
  const steps = 'In Vercel → Settings → Environment Variables, set AI_API_KEY for Production, then Redeploy (new settings only apply after a redeploy).';
  if (host && keyFrom && keyFrom !== host[1]) {
    return `AI_BASE_URL is ${host[1]}, but AI_API_KEY looks like a ${keyFrom} key (${masked}). Put your ${host[1]} key in AI_API_KEY (it starts with “${host[2]}”). ${steps}`;
  }
  return `Your AI provider${host ? ` (${host[1]})` : ''} refused the API key (${status}). The key in use is ${masked}${
    host ? `; a ${host[1]} key starts with “${host[2]}”` : ''
  }. Check it was copied whole, that it wasn't deleted, and that it belongs to this provider. ${steps}`;
}

/** A model the provider offers: tools = whether it says it supports tool calling (unknown when absent). */
export interface ProviderModel {
  id: string;
  tools?: boolean;
}

// Models that can't chat (speech, embeddings, safety filters, images…): never listed.
const NOT_CHAT = /embed|whisper|tts|speech|audio|transcri|rerank|guard|safety|moderation|retriev|parakeet|canary|clip|image|vision-only|diffusion|flux|sdxl|ocr|orpheus|asr|nv-ingest/i;

let modelCache: {key: string; at: number; models: ProviderModel[]} | null = null;

/** The provider's chat models (GET {base}/models), cached for 10 minutes. */
export async function listProviderModels(config: AssistantConfig): Promise<ProviderModel[]> {
  const key = `${config.baseUrl}|${config.apiKey.slice(-6)}`;
  if (modelCache && modelCache.key === key && Date.now() - modelCache.at < 10 * 60_000) return modelCache.models;
  const res = await fetch(`${config.baseUrl}/models`, {
    headers: config.apiKey ? {Authorization: `Bearer ${config.apiKey}`} : {},
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new AssistantError(keyProblem(config, res.status) ?? `Your AI provider didn't list its models (${res.status}).`);
  const data = (await res.json()) as {data?: {id?: unknown; supported_parameters?: unknown}[]; models?: {id?: unknown; name?: unknown}[]};
  const raw = Array.isArray(data.data) ? data.data : Array.isArray(data.models) ? data.models : [];
  const models = raw
    .map((m) => {
      const r = m as {id?: unknown; name?: unknown; supported_parameters?: unknown};
      const id = String(r.id ?? r.name ?? '').replace(/^models\//, '').trim();
      const params = Array.isArray(r.supported_parameters) ? (r.supported_parameters as unknown[]).map(String) : null;
      return {id, ...(params ? {tools: params.includes('tools')} : {})};
    })
    .filter((m) => m.id && m.id.length <= 200 && !NOT_CHAT.test(m.id));
  const unique = [...new Map(models.map((m) => [m.id, m])).values()]
    // Known tool-capable models first, then by name.
    .sort((a, b) => Number(b.tools === true) - Number(a.tools === true) || a.id.localeCompare(b.id))
    .slice(0, 500);
  modelCache = {key, at: Date.now(), models: unique};
  return unique;
}

/**
 * Some models think at length before answering unless told not to: Qwen 3
 * ("/no_think") and NVIDIA Nemotron ("detailed thinking off"). Poolie's
 * questions don't need it, and it is the usual cause of slow answers.
 */
export function thinkingOff(model: string): {before: Json[]; suffix: string} {
  if (/nemotron/i.test(model)) return {before: [{role: 'system', content: 'detailed thinking off'}], suffix: '\n/no_think'};
  if (/qwen-?3/i.test(model)) return {before: [], suffix: '\n/no_think'};
  return {before: [], suffix: ''};
}

const slowMessage = (model: string, seconds: number) =>
  `The AI model “${model}” didn't answer within ${seconds} seconds. It may be busy, or a slow “thinking” model. Tap “Test speed” in ${ASSISTANT_NAME}'s Model menu to find a faster one, or use another provider. The instant answers still work.`;

/** A tiny request to time a model: how many seconds to answer "OK". */
export async function pingModel(config: AssistantConfig, model: string): Promise<{seconds: number}> {
  const t0 = Date.now();
  const off = thinkingOff(model);
  try {
    const res = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', ...(config.apiKey ? {Authorization: `Bearer ${config.apiKey}`} : {})},
      body: JSON.stringify({
        model,
        messages: [...off.before, {role: 'system', content: `Reply with the single word OK.${off.suffix}`}, {role: 'user', content: 'Ping'}],
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 429) throw new AssistantError('The provider says it is busy (too many requests). Try again in a minute.');
    if (!res.ok) throw new AssistantError(keyProblem(config, res.status) ?? `The provider refused this model (${res.status}): ${(await res.text().catch(() => '')).slice(0, 200)}`);
    await res.json();
  } catch (err) {
    if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw new AssistantError(`No answer within 30 seconds: too slow for ${ASSISTANT_NAME}.`);
    }
    throw err;
  }
  return {seconds: Math.round((Date.now() - t0) / 100) / 10};
}

/** Models that think at length before answering: slower, so not picked automatically. */
export const SLOW_MODEL = /(^|[-/_.])r1\b|reason|think|qwq|magistral|(^|\/)o[134](-|$)/i;

// Good, quick, tool-capable chat models across providers, best first.
const PREFERRED: RegExp[] = [
  /gpt-oss-120b/i,
  /llama-3\.3-70b/i,
  /llama-4-(maverick|scout)/i,
  /gemini-[\d.]+-flash(?!-lite)/i,
  /gpt-oss-20b/i,
  /gemini-[\d.]+-flash-lite/i,
  /qwen-?3/i,
  /mistral-(large|medium|small)/i,
  /llama-3\.1-(70|405)b/i,
  /gpt-[\d.]+(-mini)?$/i,
];

/** The model Poolie picks when AI_MODEL is empty, from the provider's list. */
export function pickModel(models: ProviderModel[], baseUrl: string): string | null {
  // On OpenRouter, a key without credits can only use the free (":free") models.
  const pool = /openrouter\.ai/.test(baseUrl) && models.some((m) => m.id.endsWith(':free')) ? models.filter((m) => m.id.endsWith(':free')) : models;
  const usable = pool.filter((m) => m.tools !== false && !SLOW_MODEL.test(m.id) && !/preview|exp(erimental)?\b|vision|guard/i.test(m.id));
  for (const re of PREFERRED) {
    const hit = usable.filter((m) => re.test(m.id)).sort((a, b) => a.id.length - b.id.length)[0];
    if (hit) return hit.id;
  }
  return (usable.find((m) => m.tools === true) ?? usable[0])?.id ?? null;
}

/**
 * The settings with a model filled in: AI_MODEL when set, else one picked from
 * the provider's list (cached with the list for 10 minutes).
 */
export async function withModel(config: AssistantConfig): Promise<AssistantConfig> {
  if (config.model) return config;
  let models: ProviderModel[];
  try {
    models = await listProviderModels(config);
  } catch (err) {
    throw new AssistantError(
      `AI_MODEL is empty and ${ASSISTANT_NAME} couldn't load your provider's models to pick one. ${err instanceof Error ? err.message : ''} You can also set AI_MODEL in Vercel.`.trim(),
    );
  }
  const picked = pickModel(models, config.baseUrl);
  if (!picked) throw new AssistantError(`AI_MODEL is empty and your provider lists no chat model ${ASSISTANT_NAME} can use. Set AI_MODEL in Vercel and redeploy.`);
  return {...config, model: picked, autoModel: true};
}

/** Takes one slot of the shared per-minute budget; refused when it's full. */
export type RateGate = () => Promise<{ok: boolean; retryAfterMs: number}>;

/* ------------------------------------------------------------------ tools */

const REVIEW = ['approved', 'pending', 'changes', 'rejected'];
const FIX = ['in_progress', 'retest', 'closed', 'none'];
const SEVERITIES: TestSeverity[] = ['Critical', 'Major', 'Minor', 'Improvement', 'None'];

type Json = Record<string, unknown>;
const fn = (name: string, description: string, properties: Json, required: string[] = []) => ({
  type: 'function',
  function: {name, description, parameters: {type: 'object', properties, required, additionalProperties: false}},
});

const TOOLS = [
  fn('campaign_overview', 'Counts for the whole campaign: logs by review state, result, fix status and gap register, plus testers and modules. Call this first for any question about totals.', {}),
  fn(
    'find_logs',
    'Find logs (submitted test results). Every filter is optional and they combine. testCaseIds matches QAT IDs exactly (case-insensitive) and reports the ones with no log in notFoundIds. Returns the total and up to `limit` logs.',
    {
      testCaseIds: {type: 'array', items: {type: 'string'}, description: 'Exact QAT IDs (Test Case#) to match, e.g. ["TC-070","OWN-004"].'},
      excludeTestCaseIds: {type: 'array', items: {type: 'string'}, description: 'QAT IDs to leave out, e.g. the gap register IDs.'},
      query: {type: 'string', description: 'Words to look for in the ID, title, summary, module or tester name.'},
      testerName: {type: 'string'},
      result: {type: 'string', enum: ['Pass', 'Fail']},
      reviewStatus: {type: 'string', enum: REVIEW, description: 'approved = finalized (counts for points), pending = in review, changes = sent back for a fix, rejected = not approved.'},
      fixStatus: {type: 'string', enum: FIX},
      inGapRegister: {type: 'boolean'},
      severity: {type: 'string', enum: SEVERITIES},
      module: {type: 'string'},
      dateFrom: {type: 'string', description: 'YYYY-MM-DD, test day'},
      dateTo: {type: 'string', description: 'YYYY-MM-DD, test day'},
      limit: {type: 'integer', description: 'Most logs to list (default 40, at most 300). The total is always exact; ask for more only when you need them all.'},
    },
  ),
  fn('get_log', 'Everything about one log, including its history of reviews and fix status changes. Give logId, or a testCaseId (lists every log with that ID).', {
    logId: {type: 'string'},
    testCaseId: {type: 'string'},
  }),
  fn('qat_summary', 'The QAT sheet for one day (default today): per tester the cases assigned, done so far, own cases, waiting, what is left, pass/fail/improvement and points so far, plus campaign completion.', {
    date: {type: 'string', description: 'YYYY-MM-DD'},
  }),
  fn('list_cases', 'Test cases assigned to testers (the test list), with whether each is done. Optional filters.', {
    query: {type: 'string'},
    testerName: {type: 'string'},
    limit: {type: 'integer'},
  }),
  fn(
    'propose_change',
    'Propose a change for the admin to confirm. Nothing changes until they tap Confirm, so never say it is done. Use exact logIds from find_logs/get_log. One call per kind of change; for the gap register use entries (one per log) instead of logIds.',
    {
      action: {
        type: 'string',
        enum: ['approve', 'unapprove', 'set_fix_status', 'set_gap_register', 'clear_gap_register', 'send_back', 'set_severity', 'set_comment', 'mark_duplicate', 'mark_original', 'delete'],
        description:
          'approve = finalize (counts for points); unapprove = take approval away, back to In review (tester is not asked to change anything); send_back = ask the tester to fix their log (needs comment); set_comment = response shown to the tester; delete = remove logs for good (evidence goes to Drive trash).',
      },
      logIds: {type: 'array', items: {type: 'string'}},
      entries: {
        type: 'array',
        description: 'For set_gap_register: one per log, with the register row it belongs to.',
        items: {
          type: 'object',
          properties: {
            logId: {type: 'string'},
            ref: {type: 'string', description: 'Short description of the register row, e.g. "A. Branch access: accountant can switch to HO"'},
            phase: {type: 'string'},
          },
          required: ['logId', 'ref'],
          additionalProperties: false,
        },
      },
      register: {type: 'string', description: 'Name of the gap register, e.g. "Gap register 17 Dec"'},
      fixStatus: {type: 'string', enum: FIX},
      severity: {type: 'string', enum: SEVERITIES},
      comment: {type: 'string'},
      reason: {type: 'string', description: 'One or two sentences the admin reads: why this change.'},
    },
    ['action', 'reason'],
  ),
];

/* -------------------------------------------------------------- read side */

type Ctx = {campaign: Campaign; today: string; proposals: AssistantProposal[]};

const norm = (s: string) => s.trim().toLowerCase();
const clip = (s: string | undefined, n: number) => (s && s.length > n ? `${s.slice(0, n)}…` : s || '');
const reviewOf = (l: TestLog) => l.reviewStatus || 'approved';

function brief(l: TestLog) {
  return {
    logId: l.id,
    testCaseId: l.testCaseId,
    tester: l.testerName,
    day: l.date,
    title: clip(l.testTitle || l.description, 100),
    module: l.moduleName || undefined,
    result: l.testResult,
    severity: l.severity,
    review: reviewOf(l),
    fixStatus: l.fixStatus ?? 'none',
    gapRegister: l.gap ? `${l.gap.ref}${l.gap.phase ? ` (phase ${l.gap.phase})` : ''}` : undefined,
    duplicate: l.isDuplicate || undefined,
  };
}

function countBy<T>(items: T[], key: (t: T) => string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of items) out[key(t)] = (out[key(t)] ?? 0) + 1;
  return out;
}

function overview(ctx: Ctx) {
  const {campaign: c} = ctx;
  return {
    campaign: c.name,
    startDate: c.startDate,
    endDate: c.endDate,
    today: ctx.today,
    testers: c.testers.filter((t) => t.role !== 'admin').map((t) => t.name),
    logs: c.logs.length,
    byReview: countBy(c.logs, reviewOf),
    byResult: countBy(c.logs, (l) => l.testResult),
    byFixStatus: countBy(c.logs, (l) => l.fixStatus ?? 'none'),
    inGapRegister: c.logs.filter((l) => l.gap).length,
    failedNotInGapRegister: c.logs.filter((l) => l.testResult === 'Fail' && !l.gap).length,
    modules: [...new Set(c.logs.map((l) => l.moduleName).filter(Boolean))].slice(0, 60),
    assignedCases: Object.values(c.assignments ?? {}).reduce((n, a) => n + (a?.tasks?.length ?? 0), 0),
  };
}

function findLogs(ctx: Ctx, a: Json) {
  const ids = Array.isArray(a.testCaseIds) ? (a.testCaseIds as unknown[]).map((x) => norm(String(x))).filter(Boolean) : [];
  const exclude = new Set(Array.isArray(a.excludeTestCaseIds) ? (a.excludeTestCaseIds as unknown[]).map((x) => norm(String(x))) : []);
  const q = typeof a.query === 'string' ? norm(a.query) : '';
  const tester = typeof a.testerName === 'string' ? norm(a.testerName) : '';
  const mod = typeof a.module === 'string' ? norm(a.module) : '';
  const want = new Set(ids);
  const list = ctx.campaign.logs.filter((l) => {
    const id = norm(l.testCaseId);
    if (want.size && !want.has(id)) return false;
    if (exclude.has(id)) return false;
    if (a.result && l.testResult !== a.result) return false;
    if (a.reviewStatus && reviewOf(l) !== a.reviewStatus) return false;
    if (a.fixStatus && (l.fixStatus ?? 'none') !== a.fixStatus) return false;
    if (typeof a.inGapRegister === 'boolean' && Boolean(l.gap) !== a.inGapRegister) return false;
    if (a.severity && l.severity !== a.severity) return false;
    if (mod && norm(l.moduleName || '') !== mod) return false;
    if (tester && !norm(l.testerName).includes(tester)) return false;
    if (typeof a.dateFrom === 'string' && l.date < a.dateFrom) return false;
    if (typeof a.dateTo === 'string' && l.date > a.dateTo) return false;
    if (q) {
      const hay = norm([l.testCaseId, l.testTitle, l.description, l.moduleName, l.testerName].filter(Boolean).join(' '));
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  list.sort((x, y) => x.testCaseId.localeCompare(y.testCaseId, undefined, {numeric: true}) || x.date.localeCompare(y.date));
  const limit = Math.min(300, Math.max(1, Number(a.limit) || 100));
  const found = new Set(list.map((l) => norm(l.testCaseId)));
  const perId = countBy(list, (l) => norm(l.testCaseId));
  return {
    total: list.length,
    listed: Math.min(limit, list.length),
    ...(ids.length
      ? {
          notFoundIds: ids.filter((id) => !found.has(id)).map((id) => id.toUpperCase()),
          idsWithSeveralLogs: Object.entries(perId).filter(([, n]) => n > 1).map(([id, n]) => `${id.toUpperCase()} (${n} logs)`),
        }
      : {}),
    logs: list.slice(0, limit).map(brief),
  };
}

function getLog(ctx: Ctx, a: Json) {
  const logs = a.logId
    ? ctx.campaign.logs.filter((l) => l.id === a.logId)
    : typeof a.testCaseId === 'string'
      ? ctx.campaign.logs.filter((l) => norm(l.testCaseId) === norm(a.testCaseId as string))
      : [];
  if (!logs.length) return {error: 'No log found. Use find_logs to search.'};
  return {
    logs: logs.slice(0, 10).map((l) => ({
      ...brief(l),
      summary: clip(l.description, 600),
      steps: clip(l.steps, 600),
      expected: clip(l.expectedOutput, 400),
      actual: clip(l.actualOutput, 600),
      reviewedBy: l.reviewedBy,
      reviewNote: l.reviewNote,
      responseToTester: l.adminComment,
      testerReply: l.testerReply,
      points: l.manualXp ?? l.xp,
      gap: l.gap,
      history: (l.history ?? []).slice(-20),
    })),
  };
}

function qatSummary(ctx: Ctx, a: Json) {
  const day = typeof a.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a.date) ? a.date : ctx.today;
  const rows = qatRowsForDay(ctx.campaign, day);
  const o = qatOverview(rows, ctx.campaign, day);
  return {
    day,
    completionPercent: o.completion,
    expectedByNowPercent: o.expected,
    testers: rows.map((r) => ({
      name: r.name,
      totalCases: r.qatCount,
      doneSoFar: r.allDoneToDate,
      assignedDone: r.doneToDate,
      ownCases: r.extrasToDate,
      waiting: r.waiting,
      left: r.carriedForward,
      passSoFar: r.passToDate,
      failSoFar: r.failToDate,
      improvementSoFar: r.improvementToDate,
      pointsSoFar: r.pointsToDate,
      completionPercent: r.completion,
      remark: r.remark || undefined,
    })),
  };
}

function listCases(ctx: Ctx, a: Json) {
  const q = typeof a.query === 'string' ? norm(a.query) : '';
  const tester = typeof a.testerName === 'string' ? norm(a.testerName) : '';
  const names = new Map(ctx.campaign.testers.map((t) => [t.id, t.name]));
  const out: Json[] = [];
  for (const [testerId, as] of Object.entries(ctx.campaign.assignments ?? {})) {
    const name = names.get(testerId) || testerId;
    if (tester && !norm(name).includes(tester)) continue;
    for (const t of as?.tasks ?? []) {
      if (q && !norm([t.caseId, t.title, t.module].filter(Boolean).join(' ')).includes(q)) continue;
      out.push({caseId: t.caseId, title: clip(t.title, 100), module: t.module, tester: name, assignedOn: t.assignedOn, logged: Boolean(t.logId)});
    }
  }
  const limit = Math.min(300, Math.max(1, Number(a.limit) || 50));
  return {total: out.length, cases: out.slice(0, limit)};
}

/* ------------------------------------------------------------- proposals */

function propose(ctx: Ctx, a: Json): Json {
  const byId = new Map(ctx.campaign.logs.map((l) => [l.id, l]));
  const action = String(a.action || '');
  const reason = clip(typeof a.reason === 'string' ? a.reason : '', 400);
  const comment = typeof a.comment === 'string' ? a.comment.trim().slice(0, 1000) : '';
  const rawIds = [...new Set((Array.isArray(a.logIds) ? a.logIds : []).map(String))];
  const unknown = rawIds.filter((id) => !byId.has(id));
  if (unknown.length) return {error: `Unknown logIds: ${unknown.slice(0, 20).join(', ')}. Use logIds exactly as find_logs returned them.`};
  let logs = rawIds.map((id) => byId.get(id)!);
  const steps: AssistantStep[] = [];
  let title = '';
  let notes = new Map<string, string>();
  const n = (k: number, w = 'log') => `${k} ${k === 1 ? w : `${w}s`}`;

  if (action === 'set_gap_register') {
    const entries = (Array.isArray(a.entries) ? a.entries : []).map((e) => (e || {}) as Json);
    const bad = entries.filter((e) => !byId.has(String(e.logId)) || !String(e.ref || '').trim());
    if (!entries.length || bad.length) return {error: 'Give entries: one {logId, ref, phase} per log, with logIds from find_logs.'};
    const register = typeof a.register === 'string' ? a.register.trim().slice(0, 120) : '';
    const clean = entries.map((e) => ({logId: String(e.logId), ref: String(e.ref).trim().slice(0, 300), ...(e.phase ? {phase: String(e.phase).slice(0, 20)} : {})}));
    logs = [...new Map(clean.map((e) => [e.logId, byId.get(e.logId)!])).values()];
    notes = new Map(clean.map((e) => [e.logId, `${e.ref}${e.phase ? ` · phase ${e.phase}` : ''}`]));
    steps.push({action: 'set_gap_register', entries: clean, ...(register ? {register} : {})});
    title = `Add ${n(logs.length)} to the gap register${register ? ` (${register})` : ''}`;
  } else {
    if (!logs.length) return {error: 'Give logIds.'};
    if (logs.length > 1000) return {error: 'At most 1000 logs in one change.'};
    const ids = logs.map((l) => l.id);
    if (action === 'approve' || action === 'unapprove') {
      logs = logs.filter((l) => (reviewOf(l) === 'approved') === (action === 'unapprove'));
      if (!logs.length) return {error: action === 'approve' ? 'All of those logs are already approved.' : 'None of those logs are approved.'};
      steps.push({action: action === 'approve' ? 'approve_logs' : 'unapprove_logs', logIds: logs.map((l) => l.id), ...(comment ? {comment} : {})});
      title = action === 'approve' ? `Approve ${n(logs.length)}` : `Remove approval from ${n(logs.length)} (back to In review)`;
    } else if (action === 'set_fix_status') {
      const fs = a.fixStatus === 'none' ? null : a.fixStatus;
      if (fs !== null && !isFixStatus(fs)) return {error: `fixStatus must be one of ${FIX.join(', ')}.`};
      logs = logs.filter((l) => (l.fixStatus ?? null) !== fs);
      if (!logs.length) return {error: 'Those logs already have that fix status.'};
      steps.push({action: 'set_fix_status', logIds: logs.map((l) => l.id), fixStatus: fs, ...(comment ? {comment} : {})});
      title = `Set ${n(logs.length)} to “${fixStatusLabel(fs ?? undefined)}”`;
    } else if (action === 'clear_gap_register') {
      logs = logs.filter((l) => l.gap);
      if (!logs.length) return {error: 'None of those logs are in the gap register.'};
      steps.push({action: 'clear_gap_register', logIds: logs.map((l) => l.id)});
      title = `Remove ${n(logs.length)} from the gap register`;
    } else if (action === 'send_back') {
      if (!comment) return {error: 'send_back needs a comment: what the tester should fix.'};
      for (const l of logs) steps.push({action: 'review_log', logId: l.id, decision: 'changes', comment});
      title = `Send ${n(logs.length)} back to the testers for a fix`;
    } else if (action === 'set_severity') {
      if (!SEVERITIES.includes(a.severity as TestSeverity)) return {error: 'Give a severity.'};
      logs = logs.filter((l) => l.severity !== a.severity);
      if (!logs.length) return {error: 'Those logs already have that severity.'};
      for (const l of logs) steps.push({action: 'update_severity', logId: l.id, severity: String(a.severity)});
      title = `Set severity of ${n(logs.length)} to ${a.severity}`;
    } else if (action === 'set_comment') {
      if (!comment) return {error: 'set_comment needs a comment.'};
      for (const l of logs) steps.push({action: 'set_admin_comment', logId: l.id, comment});
      title = `Write a response to ${n(logs.length, 'tester log')}`;
    } else if (action === 'mark_duplicate' || action === 'mark_original') {
      logs = logs.filter((l) => Boolean(l.isDuplicate) !== (action === 'mark_duplicate'));
      if (!logs.length) return {error: 'Those logs are already marked that way.'};
      for (const l of logs) steps.push({action: 'toggle_duplicate', logId: l.id});
      title = action === 'mark_duplicate' ? `Mark ${n(logs.length)} as duplicate (half points)` : `Mark ${n(logs.length)} as original`;
    } else if (action === 'delete') {
      for (let i = 0; i < ids.length; i += 200) steps.push({action: 'delete_logs', logIds: ids.slice(i, i + 200)});
      title = `Delete ${n(logs.length)} for good (evidence goes to Drive trash)`;
    } else {
      return {error: `Unknown action "${action}".`};
    }
  }
  const proposal: AssistantProposal = {
    id: `p${ctx.proposals.length + 1}-${Date.now().toString(36)}`,
    title,
    ...(reason ? {reason} : {}),
    steps,
    items: logs.map((l) => ({logId: l.id, testCaseId: l.testCaseId, testerName: l.testerName, ...(notes.get(l.id) ? {note: notes.get(l.id)} : {})})),
  };
  ctx.proposals.push(proposal);
  return {
    proposed: title,
    logs: logs.length,
    note: 'Shown to the admin with a Confirm button. It has NOT happened yet: tell the admin what you proposed and ask them to check the list and confirm.',
  };
}

function runTool(ctx: Ctx, name: string, args: Json): Json {
  switch (name) {
    case 'campaign_overview':
      return overview(ctx);
    case 'find_logs':
      return findLogs(ctx, args);
    case 'get_log':
      return getLog(ctx, args);
    case 'qat_summary':
      return qatSummary(ctx, args);
    case 'list_cases':
      return listCases(ctx, args);
    case 'propose_change':
      return propose(ctx, args);
    default:
      return {error: `Unknown tool ${name}`};
  }
}

/* ---------------------------------------------------------- conversation */

function systemPrompt(ctx: Ctx, adminName: string): string {
  return `You are ${ASSISTANT_NAME}, the assistant inside TestPool, a QA test tracking platform. You help ${adminName}, an admin of the campaign "${ctx.campaign.name}" (${ctx.campaign.startDate} to ${ctx.campaign.endDate || 'open'}). Today is ${ctx.today}.

How TestPool works:
- Testers submit logs: one test result each, with a QAT ID (Test Case#, e.g. TC-070, or OWN-004 for a tester's own case), Pass or Fail, a severity, and evidence.
- Review: approved (finalized; counts for points and the QAT sheet), pending (in review), changes (sent back to the tester to fix their log), rejected.
- Fix status, for failed issues being corrected: ${Object.values(FIX_STATUS_LABEL).join(' → ')}. "none" means not set.
- Gap register: the list of valid issues being corrected. A log in it carries its register row and phase.
- The QAT sheet tracks each tester's assigned cases, done so far, own cases, waiting and points.

Rules:
- Use the tools for every fact and number. Never guess an ID, a count or a log.
- You cannot change anything yourself. To change something, call propose_change; the admin sees the exact list and confirms. Never say a change is done: say you've proposed it and they need to confirm.
- Be exact with QAT IDs. When the admin gives a list of IDs (for example a gap register), extract every ID, call find_logs with testCaseIds, and report: how many matched, every ID not found (notFoundIds), and IDs with more than one log. Ask the admin how to handle IDs not found or with several logs before proposing changes for them. IDs that don't look like TestPool IDs (e.g. SD3, B3) must be checked, never guessed.
- Approval changes testers' points. Before proposing to remove approval from many logs, say how many logs and testers it affects.
- Keep answers short and clear: plain sentences and short lists, no tables wider than 4 columns.
- Be quick: answer from the overview below when it's enough, without calling a tool. When you need several lookups, request them together in one step.

Campaign overview right now (exact; use it directly): ${JSON.stringify(overview(ctx))}`;
}

/**
 * Token limits a provider has told us about ("Request too large … Limit 8000"),
 * per address + model, as the size each request should stay under. Free plans
 * (Groq, for one) count tokens per minute, so a request aims at well under the limit.
 */
const learnedBudgets = new Map<string, number>();
const BUDGET_SHARE = 0.6;
const CUT_NOTE = '… (cut to fit your AI provider’s size limit: ask a narrower question)';

/** A cautious token estimate: about 3 characters a token for JSON-heavy text. */
export function estimateTokens(v: unknown): number {
  return Math.ceil((typeof v === 'string' ? v : JSON.stringify(v)).length / 3);
}

/** What a provider's limit error says: the limit, how long to wait, and whether it is per minute. */
export function readLimitError(text: string): {limit?: number; waitMs?: number; perMinute: boolean} {
  const limit = Number(/\blimit:?\s*(\d{3,})/i.exec(text)?.[1]);
  let waitMs: number | undefined;
  const w = /try again in\s*(?:(\d+)m)?\s*(?:([\d.]+)s|(\d+)ms)/i.exec(text);
  if (w) waitMs = Math.ceil((Number(w[1] || 0) * 60 + Number(w[2] || 0)) * 1000 + Number(w[3] || 0));
  return {...(limit > 0 ? {limit} : {}), ...(waitMs && waitMs > 0 ? {waitMs} : {}), perMinute: /per minute|\bTPM\b/i.test(text)};
}

/**
 * Shrinks the conversation in place to fit a token budget: lookup results first
 * (largest first), then older chat turns. Returns whether it now fits.
 */
export function fitToBudget(messages: Json[], fixedTokens: number, budget: number): boolean {
  const total = () => fixedTokens + estimateTokens(messages);
  if (total() <= budget) return true;
  const tools = messages.filter((m) => m.role === 'tool' && typeof m.content === 'string');
  for (let pass = 0; pass < 4 && total() > budget; pass++) {
    for (const m of [...tools].sort((a, b) => String(b.content).length - String(a.content).length)) {
      const over = total() - budget;
      if (over <= 0) break;
      const text = String(m.content);
      const keep = Math.max(600, text.length - over * 3 - CUT_NOTE.length);
      if (keep < text.length - CUT_NOTE.length) m.content = text.slice(0, keep) + CUT_NOTE;
    }
  }
  if (total() > budget) {
    // Drop earlier chat turns, keeping the question being answered and what came after it.
    const lastUser = messages.map((m) => m.role).lastIndexOf('user');
    for (let i = 0; i < lastUser && total() > budget; ) {
      if ((messages[i].role === 'user' || messages[i].role === 'assistant') && !messages[i].tool_calls) {
        messages.splice(i, 1);
      } else i++;
    }
  }
  return total() <= budget;
}

function tooBigMessage(model: string, limit: number | undefined, needed: number): string {
  return `Your AI provider allows only ${limit ? `${limit.toLocaleString('en-US')} tokens` : 'small requests'}${limit ? ' a minute' : ''} for “${model}” on your plan, and this question needs more (about ${needed.toLocaleString('en-US')}). Pick a model with a higher limit in the Model menu, start a new chat, or ask a narrower question. The instant answers still work.`;
}

/** One chat turn: the conversation so far → Poolie's reply, any proposals, and how long it took. */
export async function runAssistant(opts: Parameters<typeof answer>[0]): Promise<AssistantReply> {
  const t0 = Date.now();
  const stats = {requests: 0};
  const out = await answer(opts, stats);
  return {...out, stats: {requests: stats.requests, seconds: Math.round((Date.now() - t0) / 100) / 10}};
}

async function answer(opts: {
  config: AssistantConfig;
  campaign: Campaign;
  messages: AssistantChatMessage[];
  adminName: string;
  today: string;
  deadlineMs?: number;
  /** The shared per-minute budget; without it, no per-minute limit. */
  rateGate?: RateGate;
  /** A model the admin picked (already checked against the provider's list); default config.model. */
  model?: string;
}, stats: {requests: number}): Promise<AssistantReply> {
  const model = opts.model || opts.config.model;
  const ctx: Ctx = {campaign: opts.campaign, today: opts.today, proposals: []};
  const deadline = Date.now() + (opts.deadlineMs ?? 50_000);
  const history = opts.messages
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-30)
    .map((m) => ({role: m.role, content: m.content.slice(0, 60_000)}));
  const off = thinkingOff(model);
  const messages: Json[] = [...off.before, {role: 'system', content: systemPrompt(ctx, opts.adminName) + off.suffix}, ...history];

  const maxCalls = opts.config.maxCallsPerQuestion || 6;
  const budgetKey = `${opts.config.baseUrl}|${model}`;
  const toolTokens = estimateTokens(TOOLS);
  let sizeRetried = false;
  let waits = 0;
  const limited = (sec: number) => ({
    reply: `${ASSISTANT_NAME} has used its ${opts.config.requestsPerMinute || 40} AI requests for this minute. Ask again in about ${sec} seconds.${
      ctx.proposals.length ? ' The changes below were ready before that, so you can still check and confirm them.' : ''
    }`,
    proposals: ctx.proposals,
  });
  for (let round = 0; round < maxCalls; round++) {
    // The shared per-minute budget: wait a little for a free slot, else stop.
    if (opts.rateGate) {
      let slot = await opts.rateGate();
      while (!slot.ok && slot.retryAfterMs <= 8000 && deadline - Date.now() > slot.retryAfterMs + 6000) {
        await new Promise((r) => setTimeout(r, slot.retryAfterMs + 50));
        slot = await opts.rateGate();
      }
      if (!slot.ok) return limited(Math.ceil(slot.retryAfterMs / 1000));
    }
    const left = deadline - Date.now();
    if (left < 4000) break;
    // Stay under a size limit the provider told us about.
    const budget = learnedBudgets.get(budgetKey);
    if (budget && !fitToBudget(messages, toolTokens, budget)) {
      throw new AssistantError(tooBigMessage(model, Math.round(budget / BUDGET_SHARE), toolTokens + estimateTokens(messages)));
    }
    // The last allowed request must answer in words, with what it has found.
    const last = round === maxCalls - 1;
    stats.requests++;
    const startedAt = Date.now();
    const res = await fetch(`${opts.config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(opts.config.apiKey ? {Authorization: `Bearer ${opts.config.apiKey}`} : {}),
      },
      body: JSON.stringify({
        model,
        messages: last
          ? [...messages, {role: 'system', content: 'Answer now with what you have found; you cannot look anything else up for this question.'}]
          : messages,
        tools: TOOLS,
        tool_choice: last ? 'none' : 'auto',
      }),
      signal: AbortSignal.timeout(left),
    }).catch((err: unknown) => {
      if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
        throw new AssistantError(slowMessage(model, Math.round((Date.now() - startedAt) / 1000)));
      }
      throw err;
    });
    if (res.status === 429) {
      // The provider's own limit (it may be lower than ours): a short wait, then try again.
      const text = await res.text().catch(() => '');
      const info = readLimitError(text);
      const header = Number(res.headers.get('retry-after'));
      const waitMs = Number.isFinite(header) && header > 0 ? Math.ceil(header * 1000) : info.waitMs;
      if (waitMs && waitMs <= 10_000 && waits < 2 && deadline - Date.now() > waitMs + 8000) {
        waits++;
        await new Promise((r) => setTimeout(r, waitMs + 250));
        round--;
        continue;
      }
      const sec = waitMs ? Math.ceil(waitMs / 1000) : 0;
      return {
        reply: `${
          info.perMinute && info.limit
            ? `Your AI provider’s plan allows ${info.limit.toLocaleString('en-US')} tokens a minute for “${model}”, and they’re used up for now.`
            : 'Your AI provider says it’s busy (too many requests).'
        } Ask again in ${sec ? `about ${sec} seconds` : 'a minute'}${info.perMinute ? ', or pick a model with a higher limit in the Model menu' : ''}.${
          ctx.proposals.length ? ' The changes below were ready before that.' : ''
        }`,
        proposals: ctx.proposals,
      };
    }
    if (res.status === 413 || res.status === 400 || res.status === 422) {
      // "Request too large": learn the limit, shrink once, and try again.
      const text = await res.clone().text().catch(() => '');
      if (res.status === 413 || /too large|reduce your message|context length|maximum context/i.test(text)) {
        const info = readLimitError(text);
        const budget = Math.floor((info.limit ?? Math.max(2000, (toolTokens + estimateTokens(messages)) / 2)) * BUDGET_SHARE);
        learnedBudgets.set(budgetKey, Math.min(learnedBudgets.get(budgetKey) ?? Infinity, budget));
        if (!sizeRetried && fitToBudget(messages, toolTokens, budget)) {
          sizeRetried = true;
          round--;
          continue;
        }
        throw new AssistantError(tooBigMessage(model, info.limit, toolTokens + estimateTokens(messages)));
      }
    }
    if (!res.ok) {
      const text = (await res.text().catch(() => '')).slice(0, 300);
      throw new AssistantError(keyProblem(opts.config, res.status) ?? `The AI provider answered ${res.status}${text ? `: ${text}` : ''}`);
    }
    const data = (await res.json()) as {choices?: {message?: {content?: string | null; tool_calls?: {id: string; function?: {name?: string; arguments?: string}}[]}}[]};
    const msg = data.choices?.[0]?.message;
    if (!msg) throw new AssistantError('The AI provider sent an empty answer.');
    const calls = msg.tool_calls ?? [];
    if (!calls.length) return {reply: (msg.content || '').trim() || 'I have nothing to add.', proposals: ctx.proposals};
    if (last) {
      // The provider ignored "answer now": stop rather than go over the cap.
      return {
        reply:
          (msg.content || '').trim() ||
          `That question needed more than ${maxCalls} lookups, my limit for one question. Try a narrower question, or split it into steps.${
            ctx.proposals.length ? ' The changes below were ready before that.' : ''
          }`,
        proposals: ctx.proposals,
      };
    }
    messages.push({role: 'assistant', content: msg.content ?? null, tool_calls: calls});
    for (const call of calls) {
      let args: Json = {};
      let out: Json;
      try {
        args = call.function?.arguments ? (JSON.parse(call.function.arguments) as Json) : {};
        out = runTool(ctx, call.function?.name || '', args && typeof args === 'object' ? args : {});
      } catch {
        out = {error: 'The tool input was not valid JSON. Try again.'};
      }
      let content = JSON.stringify(out);
      if (content.length > 24_000) content = `${content.slice(0, 24_000)}… (cut: narrow the search or lower limit)`;
      messages.push({role: 'tool', tool_call_id: call.id, content});
    }
  }
  return {
    reply: ctx.proposals.length
      ? 'I ran out of time before finishing my answer, but the changes below are ready for you to check.'
      : 'That took longer than I’m allowed. Try a narrower question, or split it into steps.',
    proposals: ctx.proposals,
  };
}

export class AssistantError extends Error {}
