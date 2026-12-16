/**
 * Read test cases from a Word document (.docx), Excel (.xlsx), CSV, or JSON
 * made by an AI. Runs in the browser with no libraries: .docx/.xlsx are zip
 * files, unpacked with the built-in DecompressionStream.
 */

export interface ImportedCase {
  caseId?: string;
  title: string;
  module?: string;
  steps?: string;
  expected?: string;
  priority?: string;
  details?: string;
  /** Tester's name, from a file that says who tests each case. */
  assignee?: string;
}

export type CaseField = keyof ImportedCase | 'ignore';

/** A table found in the file: a header row plus data rows. */
export interface ParsedTable {
  header: string[];
  rows: string[][];
}

export interface ParsedDoc {
  tables: ParsedTable[];
  /** Plain text of the document (for the AI route, or when there are no tables). */
  text: string;
}

/* ------------------------------------------------------------------ zip */

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data.slice() as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Read named entries out of a zip file (central directory walk). */
async function unzip(buf: ArrayBuffer, wanted: (name: string) => boolean): Promise<Map<string, string>> {
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('This file is not a Word or Excel document.');
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const out = new Map<string, string>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (!wanted(name)) continue;
    const lNameLen = view.getUint16(local + 26, true);
    const lExtraLen = view.getUint16(local + 28, true);
    const start = local + 30 + lNameLen + lExtraLen;
    const raw = bytes.subarray(start, start + size);
    const data = method === 0 ? raw : method === 8 ? await inflateRaw(raw) : null;
    if (data) out.set(name, dec.decode(data));
  }
  return out;
}

function xml(text: string): Document {
  return new DOMParser().parseFromString(text, 'application/xml');
}

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

/* ----------------------------------------------------------------- docx */

function paragraphText(p: Element): string {
  let s = '';
  for (const n of Array.from(p.getElementsByTagNameNS(W, '*'))) {
    if (n.localName === 't') s += n.textContent ?? '';
    else if (n.localName === 'tab') s += ' ';
    else if (n.localName === 'br') s += '\n';
  }
  return s;
}

function cellText(tc: Element): string {
  return Array.from(tc.getElementsByTagNameNS(W, 'p'))
    .map(paragraphText)
    .join('\n')
    .trim();
}

export async function parseDocx(buf: ArrayBuffer): Promise<ParsedDoc> {
  const files = await unzip(buf, (n) => n === 'word/document.xml');
  const docXml = files.get('word/document.xml');
  if (!docXml) throw new Error('Could not read this Word document.');
  const doc = xml(docXml);
  const tables: ParsedTable[] = [];
  for (const tbl of Array.from(doc.getElementsByTagNameNS(W, 'tbl'))) {
    // Skip tables nested inside other tables' cells (they're read as cell text).
    let up = tbl.parentElement;
    let nested = false;
    while (up) {
      if (up.localName === 'tbl') nested = true;
      up = up.parentElement;
    }
    if (nested) continue;
    const rows = Array.from(tbl.children)
      .filter((r) => r.localName === 'tr')
      .map((tr) => Array.from(tr.children).filter((c) => c.localName === 'tc').map(cellText));
    const nonEmpty = rows.filter((r) => r.some((c) => c));
    if (nonEmpty.length >= 2) tables.push({header: nonEmpty[0], rows: nonEmpty.slice(1)});
  }
  const body = doc.getElementsByTagNameNS(W, 'body')[0];
  const text = body
    ? Array.from(body.getElementsByTagNameNS(W, 'p')).map(paragraphText).filter(Boolean).join('\n')
    : '';
  return {tables, text};
}

/* ----------------------------------------------------------------- xlsx */

export async function parseXlsx(buf: ArrayBuffer): Promise<ParsedDoc> {
  const files = await unzip(buf, (n) => n === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const shared = files.get('xl/sharedStrings.xml');
  const strings = shared
    ? Array.from(xml(shared).getElementsByTagName('si')).map((si) =>
        Array.from(si.getElementsByTagName('t')).map((t) => t.textContent ?? '').join(''),
      )
    : [];
  const tables: ParsedTable[] = [];
  const sheets = [...files.keys()].filter((k) => k.startsWith('xl/worksheets/')).sort();
  for (const name of sheets) {
    const sheet = xml(files.get(name)!);
    const rows: string[][] = [];
    for (const row of Array.from(sheet.getElementsByTagName('row'))) {
      const cells: string[] = [];
      for (const c of Array.from(row.getElementsByTagName('c'))) {
        const ref = c.getAttribute('r') || '';
        const col = ref.replace(/\d+/g, '').split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
        const inline = c.getElementsByTagName('t')[0]?.textContent;
        const value = c.getAttribute('t') === 's' ? (strings[Number(v)] ?? '') : (inline ?? v);
        cells[col >= 0 ? col : cells.length] = value.trim();
      }
      rows.push(Array.from(cells, (x) => x ?? ''));
    }
    const nonEmpty = rows.filter((r) => r.some((c) => c));
    if (nonEmpty.length >= 2) tables.push({header: nonEmpty[0], rows: nonEmpty.slice(1)});
  }
  return {tables, text: ''};
}

/* ------------------------------------------------------------------ csv */

export function parseCsv(text: string): ParsedDoc {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell.trim());
    rows.push(row);
  }
  const nonEmpty = rows.filter((r) => r.some((c) => c));
  return {tables: nonEmpty.length >= 2 ? [{header: nonEmpty[0], rows: nonEmpty.slice(1)}] : [], text};
}

/* ----------------------------------------------------------------- json */

/**
 * TestPool's QAT import format. Admins copy it (or the ready-made AI prompt
 * that contains it); a file must follow it exactly or nothing is imported,
 * and every problem is listed by case so it can be fixed in one go.
 */
export const QAT_JSON_FORMAT = 'testpool-qat-v1';

export const QAT_JSON_EXAMPLE = `{
  "format": "${QAT_JSON_FORMAT}",
  "cases": [
    {
      "caseId": "TC-001",
      "title": "Log in with a valid email and password",
      "module": "Login",
      "steps": ["Open the app", "Enter a valid email and password", "Tap Sign in"],
      "expected": "The home screen opens",
      "priority": "High",
      "assignee": "Kemi Adeyemi"
    }
  ]
}`;

const CASE_KEYS = ['caseId', 'title', 'module', 'steps', 'expected', 'priority', 'assignee'] as const;
const PRIORITIES = ['High', 'Medium', 'Low'];

export class CasesJsonError extends Error {
  constructor(public problems: string[]) {
    super(problems.length === 1 ? problems[0] : `${problems.length} problems in the JSON`);
  }
}

/**
 * Reads JSON in the TestPool QAT format, strictly. Throws CasesJsonError
 * listing every problem (wrong top level, unknown keys, missing or wrong
 * values, duplicate IDs) so nothing half-imports.
 */
export function parseCasesJson(text: string): ImportedCase[] {
  // AIs often wrap JSON in ``` fences; that's the only thing forgiven.
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  let data: unknown;
  try {
    data = JSON.parse(cleaned);
  } catch (e) {
    throw new CasesJsonError([`Not valid JSON: ${e instanceof Error ? e.message : 'could not read it'}. Paste exactly what the AI returned.`]);
  }
  const top = data as {format?: unknown; cases?: unknown};
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new CasesJsonError([`The JSON must be an object: { "format": "${QAT_JSON_FORMAT}", "cases": [ … ] }.`]);
  }
  const problems: string[] = [];
  for (const k of Object.keys(top)) {
    if (k !== 'format' && k !== 'cases') problems.push(`Unknown top-level key "${k}". Only "format" and "cases" are allowed.`);
  }
  if (top.format !== QAT_JSON_FORMAT) problems.push(`"format" must be "${QAT_JSON_FORMAT}".`);
  if (!Array.isArray(top.cases)) {
    problems.push('"cases" must be a list.');
    throw new CasesJsonError(problems);
  }
  if (top.cases.length === 0) problems.push('"cases" is empty.');
  if (top.cases.length > 2000) problems.push('At most 2000 cases per import.');

  const seen = new Map<string, number>();
  const out: ImportedCase[] = [];
  top.cases.slice(0, 2000).forEach((raw, i) => {
    const where = `Case ${i + 1}`;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      problems.push(`${where}: must be an object.`);
      return;
    }
    const o = raw as Record<string, unknown>;
    const name = typeof o.caseId === 'string' && o.caseId.trim() ? `${where} (${o.caseId.trim()})` : where;
    for (const k of Object.keys(o)) {
      if (!(CASE_KEYS as readonly string[]).includes(k)) problems.push(`${name}: unknown key "${k}".`);
    }
    const text = (k: string, max: number, required: boolean): string => {
      const v = o[k];
      if (v === undefined || v === null) {
        if (required) problems.push(`${name}: "${k}" is missing.`);
        return '';
      }
      if (typeof v !== 'string') {
        problems.push(`${name}: "${k}" must be text.`);
        return '';
      }
      const t = v.trim();
      if (required && !t) problems.push(`${name}: "${k}" is empty.`);
      if (t.length > max) problems.push(`${name}: "${k}" is longer than ${max} characters.`);
      return t;
    };
    const caseId = text('caseId', 60, true);
    const title = text('title', 120, true);
    const module = text('module', 80, false);
    const expected = text('expected', 600, false);
    const assignee = text('assignee', 80, false);
    let steps = '';
    if (o.steps !== undefined && o.steps !== null) {
      if (typeof o.steps === 'string') steps = o.steps.trim();
      else if (Array.isArray(o.steps) && o.steps.every((x) => typeof x === 'string')) {
        steps = (o.steps as string[]).map((x, n) => `${n + 1}. ${x.trim()}`).join('\n');
      } else problems.push(`${name}: "steps" must be text or a list of text.`);
      if (steps.length > 1200) problems.push(`${name}: "steps" is longer than 1200 characters.`);
    }
    let priority = '';
    if (o.priority !== undefined && o.priority !== null) {
      if (typeof o.priority !== 'string' || !PRIORITIES.includes(o.priority)) {
        problems.push(`${name}: "priority" must be "High", "Medium" or "Low".`);
      } else priority = o.priority;
    }
    if (caseId) {
      const key = caseId.toLowerCase();
      if (seen.has(key)) problems.push(`${name}: same caseId as case ${seen.get(key)! + 1}.`);
      else seen.set(key, i);
    }
    out.push({
      caseId,
      title,
      ...(module ? {module} : {}),
      ...(steps ? {steps} : {}),
      ...(expected ? {expected} : {}),
      ...(priority ? {priority} : {}),
      ...(assignee ? {assignee} : {}),
    });
  });
  if (problems.length) throw new CasesJsonError(problems);
  return out;
}

/* -------------------------------------------------------------- mapping */

const GUESS: [CaseField, RegExp][] = [
  ['caseId', /^(tc|test ?case)? ?(id|#|no\.?|number)$|^tc ?#?$|case ?id/i],
  ['title', /title|summary|scenario|name|description|test ?case$/i],
  ['module', /module|feature|area|component|screen/i],
  ['steps', /step|procedure|action/i],
  ['expected', /expect/i],
  ['priority', /priority|severity/i],
];

/** Best guess of which field each column is. */
export function guessMapping(header: string[]): CaseField[] {
  const used = new Set<CaseField>();
  return header.map((h) => {
    const name = h.trim();
    for (const [field, re] of GUESS) {
      if (!used.has(field) && re.test(name)) {
        used.add(field);
        return field;
      }
    }
    return 'ignore';
  });
}

export function rowsToCases(table: ParsedTable, mapping: CaseField[]): ImportedCase[] {
  return table.rows
    .map((r) => {
      const c: Partial<ImportedCase> = {};
      mapping.forEach((f, i) => {
        if (f === 'ignore' || !r[i]) return;
        c[f] = c[f] ? `${c[f]}\n${r[i]}` : r[i];
      });
      return c;
    })
    .filter((c) => c.title || c.caseId)
    .map((c) => ({...c, title: (c.title || c.caseId || '').slice(0, 120)}) as ImportedCase);
}

/**
 * The instruction to give any AI with the test case document. It contains the
 * exact format, so the JSON it returns can be imported as it is. Tester names
 * (no emails) are included so the AI can fill "assignee" if asked to.
 */
export function buildAiImportPrompt(testerNames: string[] = []): string {
  return `Read the attached test case document and turn it into JSON for TestPool.
Return ONLY the JSON below, with no other text before or after it.

Use exactly this format (same key names, same spelling, nothing extra):
${QAT_JSON_EXAMPLE}

Rules:
- "format" must be "${QAT_JSON_FORMAT}".
- One object in "cases" per test case. Do not skip any; do not invent new ones.
- "caseId" (required): the document's test case ID; if it has none, number them TC-001, TC-002, …
  Every caseId must be different.
- "title" (required): a short name for the case, at most 120 characters.
- "module", "steps", "expected" (optional): keep the document's wording. "steps" is a list, one step per item.
- "priority" (optional): exactly "High", "Medium" or "Low".
- "assignee" (optional): ${
    testerNames.length
      ? `only if the document says who tests the case, or you are asked to share the cases out. Use one of these exact names: ${testerNames.map((n) => `"${n}"`).join(', ')}.`
      : 'leave it out.'
  }
- Leave out a key rather than writing null or an empty string.`;
}

/** The plain prompt (no tester names), kept for older callers. */
export const AI_IMPORT_PROMPT = buildAiImportPrompt();

export async function parseImportFile(file: File): Promise<ParsedDoc | {cases: ImportedCase[]}> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.docx')) return parseDocx(await file.arrayBuffer());
  if (name.endsWith('.xlsx')) return parseXlsx(await file.arrayBuffer());
  if (name.endsWith('.csv')) return parseCsv(await file.text());
  if (name.endsWith('.json')) return {cases: parseCasesJson(await file.text())};
  if (name.endsWith('.doc') || name.endsWith('.xls')) {
    throw new Error('Old .doc/.xls files can’t be read. In Word or Excel use “Save as” .docx or .xlsx, or use the AI option.');
  }
  throw new Error('Choose a Word (.docx), Excel (.xlsx), CSV or JSON file.');
}
