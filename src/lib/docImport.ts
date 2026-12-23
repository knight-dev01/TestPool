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
  /** Test summary (what the case checks). */
  details?: string;
  /** Pre-condition, Test Data, Post-condition and Dependencies: the log form's own fields. */
  prerequisite?: string;
  inputs?: string;
  postCondition?: string;
  dependencies?: string;
  /** Tester's name, from a file that says who tests each case. */
  assignee?: string;
  /** Exact words from the source document that show this case is in it. */
  quote?: string;
}

/** Where an import came from, so every assigned case can be traced. */
export interface CaseImportSource {
  /** File name of the source document. */
  document: string;
  /** SHA-256 of the uploaded document, when it was checked. */
  sha256?: string;
  /** How many cases the AI said the document has (AI imports). */
  totalCases: number;
  /** Every case was found in the uploaded document. */
  verified: boolean;
  method: 'table' | 'json';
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
export const QAT_JSON_FORMAT = 'testpool-qat-v3';
/** Older formats still read: v1 (cases only), v2 (+ document details). */
const QAT_JSON_FORMATS = [QAT_JSON_FORMAT, 'testpool-qat-v2', 'testpool-qat-v1'];

export const QAT_JSON_EXAMPLE = `{
  "format": "${QAT_JSON_FORMAT}",
  "document": "Sprint 12 test cases.docx",
  "totalCases": 1,
  "cases": [
    {
      "caseId": "TC-001",
      "title": "Log in with a valid email and password",
      "quote": "TC-001 Log in with a valid email and password",
      "module": "Login",
      "summary": "A registered user can sign in with the right email and password",
      "precondition": "A registered user account exists",
      "testData": "Email: kemi@example.com, password: from the test sheet",
      "steps": ["Open the app", "Enter a valid email and password", "Tap Sign in"],
      "expected": "The home screen opens",
      "postcondition": "The user stays signed in",
      "dependencies": "Auth service online",
      "assignee": "Kemi Adeyemi"
    }
  ]
}`;

// JSON key → case field (and its length limit). "priority" is still accepted
// so older AI outputs import, but ignored: Priority was removed (v1.46.0).
const TEXT_KEYS: [string, keyof ImportedCase, number][] = [
  ['module', 'module', 80],
  ['summary', 'details', 600],
  ['precondition', 'prerequisite', 400],
  ['testData', 'inputs', 600],
  ['expected', 'expected', 600],
  ['postcondition', 'postCondition', 400],
  ['dependencies', 'dependencies', 200],
  ['assignee', 'assignee', 80],
];
const CASE_KEYS = ['caseId', 'title', 'quote', 'steps', 'priority', ...TEXT_KEYS.map(([k]) => k)];
const TOP_KEYS = ['format', 'document', 'totalCases', 'cases', 'part', 'parts'];

/** Parsed AI JSON: the cases plus what the AI said about the document. */
export interface ParsedCasesJson {
  cases: ImportedCase[];
  document: string;
  totalCases: number;
  /** How many parts were joined (1 for a single JSON). */
  parts: number;
}

export class CasesJsonError extends Error {
  constructor(public problems: string[]) {
    super(problems.length === 1 ? problems[0] : `${problems.length} problems in the JSON`);
  }
}

/**
 * Splits text holding one or more JSON objects pasted one after another (a
 * long document comes from the AI in parts) into the separate objects' text.
 * Code fences around each part are ignored; anything else between parts is
 * reported, never guessed at.
 */
export function splitJsonObjects(text: string): {objects: string[]; stray: string} {
  const t = text.replace(/```(?:json)?/gi, ' ');
  const objects: string[] = [];
  let stray = '';
  let depth = 0;
  let start = -1;
  let inStr = false;
  let esc = false;
  for (let k = 0; k < t.length; k++) {
    const ch = t[k];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"' && depth > 0) inStr = true;
    else if (ch === '{') {
      if (depth === 0) start = k;
      depth++;
    } else if (ch === '}' && depth > 0) {
      depth--;
      if (depth === 0) {
        objects.push(t.slice(start, k + 1));
        start = -1;
      }
    } else if (depth === 0 && ch.trim()) stray += ch;
  }
  if (depth > 0 && start >= 0) objects.push(t.slice(start)); // unfinished: JSON.parse reports it
  return {objects, stray: stray.trim()};
}

/**
 * Reads JSON in the TestPool QAT format, strictly. Throws CasesJsonError
 * listing every problem (wrong top level, unknown keys, missing or wrong
 * values, exact duplicate cases, missing parts) so nothing half-imports.
 * A long document may come as several parts pasted one after another; they
 * are checked to be complete and joined in order.
 */
export function parseCasesJsonFull(text: string): ParsedCasesJson {
  const {objects, stray} = splitJsonObjects(text.trim());
  if (!objects.length) {
    throw new CasesJsonError(['No JSON found. Paste exactly what the AI returned (every part, one after another, for a long document).']);
  }
  const problems: string[] = [];
  if (stray) problems.push(`Text outside the JSON: "${stray.slice(0, 60)}${stray.length > 60 ? '…' : ''}". Paste only what the AI returned between the braces.`);
  const many = objects.length > 1;
  const tops: {top: Record<string, unknown>; label: string}[] = [];
  objects.forEach((o, n) => {
    const label = many ? `Part ${n + 1} (as pasted)` : 'The JSON';
    let data: unknown;
    try {
      data = JSON.parse(o);
    } catch (e) {
      problems.push(`${label} is not valid JSON: ${e instanceof Error ? e.message : 'could not read it'}. If the AI stopped mid-way, ask it to send that part again.`);
      return;
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      problems.push(`${label} must be an object: { "format": "${QAT_JSON_FORMAT}", "document": …, "totalCases": …, "cases": [ … ] }.`);
      return;
    }
    tops.push({top: data as Record<string, unknown>, label});
  });
  if (problems.length && !tops.length) throw new CasesJsonError(problems);

  // Parts: each says "part" and "parts"; all must agree and none may be missing.
  let document = '';
  let totalCases = -1;
  let parts = 1;
  const partNo = (t: Record<string, unknown>) => (typeof t.part === 'number' && Number.isInteger(t.part) && t.part >= 1 ? t.part : 0);
  if (tops.length > 1 || tops.some(({top}) => top.parts !== undefined || top.part !== undefined)) {
    const declared = tops.map(({top}) => top.parts);
    const n = typeof declared[0] === 'number' && Number.isInteger(declared[0]) && declared[0] >= 1 ? (declared[0] as number) : 0;
    if (!n || declared.some((d) => d !== n)) problems.push('Every part must say the same "parts" (how many parts there are in all).');
    else {
      parts = n;
      const nums = tops.map(({top}) => partNo(top));
      if (nums.some((x) => !x || x > n)) problems.push(`Every part must say its "part" number, from 1 to ${n}.`);
      const missing = Array.from({length: n}, (_, k) => k + 1).filter((k) => !nums.includes(k));
      if (missing.length) problems.push(`Part ${missing.join(', ')} of ${n} is missing. Ask the AI for ${missing.length === 1 ? 'it' : 'them'} and paste every part here, one after another.`);
      const twice = nums.filter((x, k) => x && nums.indexOf(x) !== k);
      if (twice.length) problems.push(`Part ${[...new Set(twice)].join(', ')} was pasted twice.`);
    }
    tops.sort((a, b) => partNo(a.top) - partNo(b.top));
  }

  const seen = new Map<string, number>();
  const out: ImportedCase[] = [];
  for (const {top, label} of tops) {
    const where0 = many ? `${label.replace(' (as pasted)', '')}` : '';
    for (const k of Object.keys(top)) {
      if (!TOP_KEYS.includes(k)) problems.push(`${where0 ? where0 + ': ' : ''}unknown top-level key "${k}". Only ${TOP_KEYS.map((x) => `"${x}"`).join(', ')} are allowed.`);
    }
    if (!QAT_JSON_FORMATS.includes(top.format as string)) problems.push(`${where0 ? where0 + ': ' : ''}"format" must be "${QAT_JSON_FORMAT}".`);
    const doc = typeof top.document === 'string' ? top.document.trim().slice(0, 200) : '';
    if (doc && document && doc !== document) problems.push(`The parts name different documents ("${document}" and "${doc}").`);
    if (doc && !document) document = doc;
    if (top.totalCases !== undefined) {
      if (typeof top.totalCases === 'number' && Number.isInteger(top.totalCases) && top.totalCases >= 0) {
        if (totalCases >= 0 && totalCases !== top.totalCases) problems.push('Every part must give the same "totalCases" (all the cases in the document).');
        totalCases = top.totalCases;
      } else problems.push('"totalCases" must be a whole number (or left out).');
    }
    if (!Array.isArray(top.cases)) {
      problems.push(`${where0 ? where0 + ': ' : ''}"cases" must be a list.`);
      continue;
    }
    if (top.cases.length === 0) problems.push(`${where0 ? where0 + ': ' : ''}"cases" is empty.`);
    top.cases.forEach((raw) => {
      const i = out.length;
      const where = `Case ${i + 1}`;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        problems.push(`${where}: must be an object.`);
        out.push({title: ''});
        return;
      }
      const o = raw as Record<string, unknown>;
      const name = typeof o.caseId === 'string' && o.caseId.trim() ? `${where} (${o.caseId.trim()})` : where;
      for (const k of Object.keys(o)) {
        if (!CASE_KEYS.includes(k)) problems.push(`${name}: unknown key "${k}".`);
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
      const quote = text('quote', 300, false);
      const fields: Partial<ImportedCase> = {};
      for (const [key, field, max] of TEXT_KEYS) {
        const v = text(key, max, false);
        if (v) (fields as Record<string, string>)[field] = v;
      }
      let steps = '';
      if (o.steps !== undefined && o.steps !== null) {
        if (typeof o.steps === 'string') steps = o.steps.trim();
        else if (Array.isArray(o.steps) && o.steps.every((x) => typeof x === 'string')) {
          steps = (o.steps as string[]).map((x, n) => `${n + 1}. ${x.trim()}`).join('\n');
        } else problems.push(`${name}: "steps" must be text or a list of text.`);
        if (steps.length > 1200) problems.push(`${name}: "steps" is longer than 1200 characters.`);
      }
      if (caseId) {
        // A case is its ID + title + module: a document may reuse one ID (even
        // one title) for different tests, e.g. Login under Web and under Mobile.
        // Only the same ID, title and module twice is a duplicate.
        const key = `${caseId.toLowerCase()}|${normCaseTitle(title)}|${normCaseTitle(fields.module ?? '')}`;
        if (seen.has(key)) problems.push(`${name}: same caseId, title and module as case ${seen.get(key)! + 1}.`);
        else seen.set(key, i);
      }
      out.push({caseId, title, ...fields, ...(steps ? {steps} : {}), ...(quote ? {quote} : {})});
    });
  }
  if (out.length > 2000) problems.push('At most 2000 cases per import.');
  if (totalCases >= 0 && totalCases !== out.length) {
    problems.push(
      parts > 1
        ? `"totalCases" says ${totalCases} but the ${parts} parts hold ${out.length}. Every test case in the document must be listed, once.`
        : `"totalCases" says ${totalCases} but "cases" has ${out.length}. Every test case in the document must be listed, once.`,
    );
  }
  if (problems.length) throw new CasesJsonError(problems);
  return {cases: out, document, totalCases: totalCases >= 0 ? totalCases : out.length, parts};
}

/** Just the cases (older callers). */
export function parseCasesJson(text: string): ImportedCase[] {
  return parseCasesJsonFull(text).cases;
}

/* ---------------------------------------------------- checking the source */

/** A title normalised for case identity: case, spacing and a trailing full stop don't matter. */
export function normCaseTitle(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ').replace(/\.+$/, '');
}

/** Short tag from a document name, e.g. "Login Tests.docx" → "LOGIN". */
export function docSlug(name: string): string {
  const base = name.replace(/\.[^.]+$/, '');
  const slug = base.split(/[^a-zA-Z0-9]+/).filter(Boolean).slice(0, 2).join('-').toUpperCase().slice(0, 12);
  return slug || 'IMP';
}

/**
 * Display ID for a case whose document ID is already taken by a different
 * test: `<DOC>-<ID>`, numbered if that is taken too ("LOGIN-TC-001-2").
 */
export function qualifiedCaseId(document: string, caseId: string, taken: ReadonlySet<string>): string {
  const takenLower = new Set([...taken].map((x) => x.toLowerCase()));
  let q = `${docSlug(document)}-${caseId}`;
  let n = 2;
  while (takenLower.has(q.toLowerCase())) q = `${docSlug(document)}-${caseId}-${n++}`;
  return q;
}

/** Compare text loosely: case, spacing, quotes, dashes and bullets don't matter. */
export function normalizeForMatch(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u2018\u2019\u201b`´]/g, "'")
    .replace(/[\u201c\u201d\u201e]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u2022\u25cf\u25aa\u2023\u2043]/g, ' ')
    // A table row quoted as "SD1 | Open the menu" reads as "SD1 Open the menu" from a Word table.
    .replace(/\s*\|\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Plain text of a source document, for checking quotes. */
export async function documentText(file: File): Promise<string> {
  return (await documentParts(file)).text;
}

/** The document's text (table rows as lines) and its tables, for checking AI cases against it. */
export async function documentParts(file: File): Promise<ParsedDoc> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.docx')) {
    const d = await parseDocx(await file.arrayBuffer());
    return {tables: d.tables, text: [d.text, ...d.tables.flatMap((t) => [t.header, ...t.rows].map((r) => r.join(' ')))].join('\n')};
  }
  if (name.endsWith('.xlsx')) {
    const d = await parseXlsx(await file.arrayBuffer());
    return {tables: d.tables, text: d.tables.flatMap((t) => [t.header, ...t.rows].map((r) => r.join(' '))).join('\n')};
  }
  if (/\.(txt|md|csv|tsv|text)$/.test(name)) return {tables: [], text: await file.text()};
  throw new Error('To check the cases, upload the document as .docx, .xlsx or .txt. A PDF or scan can’t be read here: save it as .docx or .txt first.');
}

/** A case whose title doesn't match what the document says for that case. */
export interface TitleIssue {
  index: number;
  caseId?: string;
  title: string;
  /** The document's own title (its title column), when it has one. */
  docTitle?: string;
  /** What the document says for the case, when it has no title column. */
  context?: string;
}

const TITLE_COLUMN = /\btitles?\b|scenario|test ?name|case ?name/i;
const TITLE_STOP = new Set(
  'the and for with that this from into when then are was were has have not all any its can should must verify verifies check checks ensure confirm test tests case able user users only'.split(' '),
);
const titleWords = (x: string) => normalizeForMatch(x).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !TITLE_STOP.has(w));
const idKey = (id: string) => id.toUpperCase().replace(/[\s_-]/g, '');
const sameTitle = (a: string, b: string) => {
  const n = (x: string) => normalizeForMatch(x).replace(/[.:;,!]+$/, '').slice(0, 120).trim();
  return n(a) === n(b);
};

/**
 * Checks each case's title against the document. Where the document has a
 * title column, the title must match that row's title (differs); where it has
 * none, most of the title's words must appear in what the document says for
 * that case (unrelated), so a made-up title is caught.
 */
export function titleIssues(cases: ImportedCase[], doc: ParsedDoc): {differs: TitleIssue[]; unrelated: TitleIssue[]} {
  type Row = {title?: string; text: string};
  const byId = new Map<string, Row[]>();
  const allRows: Row[] = [];
  const caseIds = new Set(cases.map((c) => idKey(c.caseId || '')).filter(Boolean));
  for (const t of doc.tables) {
    const width = Math.max(t.header.length, ...t.rows.map((r) => r.length));
    // The ID column is the one whose cells are the cases' IDs.
    let idCol = -1;
    let best = 0;
    for (let i = 0; i < width; i++) {
      const hits = t.rows.filter((r) => caseIds.has(idKey(r[i] || ''))).length;
      if (hits > best) [best, idCol] = [hits, i];
    }
    const titleCol = t.header.findIndex((h, i) => i !== idCol && TITLE_COLUMN.test(h.trim()));
    for (const r of t.rows) {
      const row: Row = {text: r.join(' '), ...(titleCol >= 0 && r[titleCol]?.trim() ? {title: r[titleCol].trim()} : {})};
      allRows.push(row);
      if (idCol >= 0 && r[idCol]) byId.set(idKey(r[idCol]), [...(byId.get(idKey(r[idCol])) ?? []), row]);
    }
  }
  const lines = doc.text.split(/\n/).map((l) => l.trim()).filter(Boolean);
  const normLines = lines.map(normalizeForMatch);
  const normDoc = normLines.join(' ');

  const differs: TitleIssue[] = [];
  const unrelated: TitleIssue[] = [];
  cases.forEach((c, index) => {
    const quote = normalizeForMatch(c.quote || '');
    const hasQuote = (r: Row) => quote.length > 8 && normalizeForMatch(r.text).includes(quote);
    const same = byId.get(idKey(c.caseId || '')) ?? [];
    const row = same.length === 1 ? same[0] : same.find(hasQuote) ?? (same.length ? undefined : allRows.find(hasQuote));
    if (row?.title) {
      if (!sameTitle(c.title, row.title)) differs.push({index, caseId: c.caseId, title: c.title, docTitle: row.title.replace(/\s+/g, ' ').slice(0, 120)});
      return;
    }
    let context = row?.text;
    if (!context && quote.length > 8) {
      const at = normLines.findIndex((l) => l.includes(quote));
      if (at >= 0) context = lines.slice(at, at + 4).join(' ');
    }
    if (!context) return;
    // The section heading the case sits under counts too, when it's really in the document.
    if (c.module && normDoc.includes(normalizeForMatch(c.module))) context = `${c.module} ${context}`;
    const words = [...new Set(titleWords(c.title))];
    if (words.length < 2) return;
    const stems = new Set(titleWords(context).map((w) => w.slice(0, 5)));
    const found = words.filter((w) => stems.has(w.slice(0, 5))).length;
    if (found / words.length < 0.5) {
      unrelated.push({index, caseId: c.caseId, title: c.title, context: context.length > 220 ? `${context.slice(0, 220)}…` : context});
    }
  });
  return {differs, unrelated};
}

/** SHA-256 of a file, as hex: a fingerprint recorded with the import. */
export async function sha256Hex(file: File): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Cases whose quote (or, failing that, title) can't be found in the document text. */
export function casesNotInDocument(cases: ImportedCase[], text: string): {index: number; caseId?: string; quote: string}[] {
  const doc = normalizeForMatch(text);
  const missing: {index: number; caseId?: string; quote: string}[] = [];
  cases.forEach((c, index) => {
    const q = normalizeForMatch(c.quote || c.title);
    if (!q || !doc.includes(q)) missing.push({index, caseId: c.caseId, quote: c.quote || c.title});
  });
  return missing;
}

/**
 * Test case IDs written in the document that no case carries: what the AI
 * skipped. Only IDs shaped like the ones the cases use are looked for (e.g.
 * TC-001 → TC-<number>, QAT-SCRIPT-B-9-3 → QAT-SCRIPT-<letter>-<n>-<n>), so
 * codes such as GL-1130 or R-INV-09 in the text aren't mistaken for cases.
 */
export function idsMissingFromCases(text: string, cases: ImportedCase[]): string[] {
  const have = new Set(cases.map((c) => (c.caseId || '').trim().toUpperCase()).filter(Boolean));
  const shapes = new Set<string>();
  for (const id of have) {
    const parts = id.split(/([-_./])/);
    if (!parts.some((p) => /\d/.test(p)) || !/^[A-Z]/.test(id)) continue;
    shapes.add(
      parts
        .map((p) => (/^[-_./]$/.test(p) ? '\\' + p : /^\d+$/.test(p) ? '\\d+' : /^[A-Z]$/.test(p) ? '[A-Z]' : /^[A-Z]+$/.test(p) ? p : p.replace(/\d+/g, '\\d+')))
        .join(''),
    );
  }
  const found = new Set<string>();
  for (const shape of shapes) {
    const re = new RegExp(`(?<![\\w-])${shape}(?![\\w-])`, 'gi');
    for (const m of text.matchAll(re)) found.add(m[0].toUpperCase());
  }
  return [...found].filter((id) => !have.has(id)).sort((a, b) => a.localeCompare(b, undefined, {numeric: true}));
}

const CHECK_WORDS = /\b(verify|check|ensure|confirm|validate|should|must|make sure|test that|expected)\b/i;
const LIST_ITEM = /^(\(?\d+(\.\d+)*[.)]|\(?[a-z][.)]|[-–•*●▪◦])\s+/i;

/**
 * Lines of the document that look like a check (a numbered or bulleted item,
 * or a "verify / ensure / should …" sentence) but that no case seems to cover:
 * likely skipped cases, for the admin to look at. A line counts as covered when
 * a case's quote is in it, or most of its words are in one case's text.
 */
export function uncoveredLines(text: string, cases: ImportedCase[]): string[] {
  const words = (x: string) => new Set(normalizeForMatch(x).split(/[^a-z0-9]+/).filter((w) => w.length > 2));
  const caseWords = cases.map((c) =>
    words([c.caseId, c.title, c.quote, c.details, c.prerequisite, c.inputs, c.steps, c.expected, c.postCondition].filter(Boolean).join(' ')),
  );
  const quotes = cases.map((c) => normalizeForMatch(c.quote || '')).filter((q) => q.length > 8);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(/\n/).slice(0, 5000)) {
    const line = raw.trim();
    const n = line.split(/\s+/).length;
    if (n < 4 || n > 80) continue;
    if (!LIST_ITEM.test(line) && !CHECK_WORDS.test(line)) continue;
    const norm = normalizeForMatch(line);
    if (seen.has(norm)) continue;
    seen.add(norm);
    if (quotes.some((q) => norm.includes(q) || q.includes(norm))) continue;
    const w = words(line);
    if (w.size < 3) continue;
    const covered = caseWords.some((cw) => {
      let k = 0;
      for (const x of w) if (cw.has(x)) k++;
      return k / w.size >= 0.6;
    });
    if (!covered) out.push(line.length > 200 ? `${line.slice(0, 200)}…` : line);
  }
  return out;
}

/* -------------------------------------------------------------- mapping */

const GUESS: [CaseField, RegExp][] = [
  ['caseId', /^(tc|test ?case)? ?(id|#|no\.?|number)$|^tc ?#?$|case ?id/i],
  ['title', /title|summary|scenario|name|description|test ?case$/i],
  ['module', /module|feature|area|component|screen/i],
  ['steps', /step|procedure|action/i],
  ['expected', /expect/i],
  ['details', /summary|description|objective|purpose/i],
  ['prerequisite', /pre-?\s?condition|prerequisite|set ?up/i],
  ['inputs', /test ?data|input/i],
  ['postCondition', /post-?\s?condition/i],
  ['dependencies', /dependenc/i],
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
  return `Read the attached document and turn every test case in it into JSON for TestPool.
The document may be rough: a test case table, a test script, a checklist, bullet points, notes, user stories or
acceptance criteria. Use what is there and normalise it into TestPool's format below.
Return ONLY the JSON, with no other text before or after it.

Use exactly this format (same key names, same spelling, nothing extra):
${QAT_JSON_EXAMPLE}

What counts as one test case: one behaviour someone can check and mark Pass or Fail. That is a row of a test case
table, a scenario in a test script, a numbered or bulleted check, a "verify / check / ensure / confirm / should /
must" statement, or an acceptance criterion. If a paragraph describes several checks, make one case per check.
Headings that only group cases are not cases: use them as "module".

Rules:
- Read the whole document, start to end, before writing. Do not skip any case, do not merge cases, and do not
  invent any: every case must come from the document.
- "format" must be "${QAT_JSON_FORMAT}". "document": the attached document's file name.
- "totalCases": how many test cases you found in the whole document. It must equal the number of cases you return.
- Long documents: if there are more than 100 cases, answer in parts. Each part is a complete JSON object like the
  one above, with the same "document" and "totalCases", plus "part" (1, 2, 3 …) and "parts" (how many parts in all).
  Part 1 holds cases 1–100, part 2 cases 101–200, and so on. Send part 1, then wait until you are asked for the next.
- "caseId" (required): the document's test case ID exactly as written. If cases have none, number them TC-001,
  TC-002, … in document order, continuing across parts. Never renumber or change IDs the document gives, even if the
  same ID appears for different tests.
- "title" (required): if the document gives the case a title or name (for example a "Test Title" or "Scenario"
  column), copy it exactly as written. Otherwise write a short name using the document's own words for that case.
  At most 120 characters. TestPool checks every title against the document.
- "quote" (required): 5 to 25 words copied EXACTLY, character for character, from the place in the document this case
  comes from (for example its ID and title line, or the sentence that describes the check). Do not rephrase,
  translate, fix typos or join separate lines. TestPool looks up every quote in the document and refuses cases it
  can't find.
- "module": the section, screen, platform or feature heading the case sits under. If the same ID appears more than
  once for different tests, "module" is what tells them apart.
- "summary", "precondition", "testData", "steps", "expected", "postcondition", "dependencies": fill each one from the
  document whenever it says so, even if the information is scattered or written informally. Normalise the wording:
  "steps" is a list with one action per item; "expected" is what should happen; "testData" is the values to use.
  Use only facts from the document: never invent data, values, screens or results. Leave a key out when the
  document doesn't say.
- "assignee" (optional): ${
    testerNames.length
      ? `only if the document says who tests the case, or you are asked to share the cases out. Use one of these exact names: ${testerNames.map((n) => `"${n}"`).join(', ')}.`
      : 'leave it out.'
  }
- Leave out an optional key rather than writing null or an empty string.`;
}

/** The plain prompt (no tester names), kept for older callers. */
export const AI_IMPORT_PROMPT = buildAiImportPrompt();

export async function parseImportFile(file: File): Promise<ParsedDoc | {cases: ImportedCase[]}> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.docx')) return parseDocx(await file.arrayBuffer());
  if (name.endsWith('.xlsx')) return parseXlsx(await file.arrayBuffer());
  if (name.endsWith('.csv')) return parseCsv(await file.text());
  if (name.endsWith('.doc') || name.endsWith('.xls')) {
    throw new Error('Old .doc/.xls files can’t be read. In Word or Excel use “Save as” .docx or .xlsx, or use the AI option.');
  }
  throw new Error('Choose a Word (.docx), Excel (.xlsx) or CSV file. For any other document, use “Let an AI read any document”.');
}
