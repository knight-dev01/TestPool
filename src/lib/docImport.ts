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

/** JSON made by an AI: an array of cases (or {cases: [...]}) with loose key names. */
export function parseCasesJson(text: string): ImportedCase[] {
  const cleaned = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  let data: unknown;
  try {
    data = JSON.parse(cleaned);
  } catch {
    throw new Error('That is not valid JSON. Paste exactly what the AI returned.');
  }
  const list = Array.isArray(data)
    ? data
    : Array.isArray((data as {cases?: unknown}).cases)
      ? (data as {cases: unknown[]}).cases
      : Array.isArray((data as {testCases?: unknown}).testCases)
        ? (data as {testCases: unknown[]}).testCases
        : null;
  if (!list) throw new Error('Expected a list of test cases.');
  const pick = (o: Record<string, unknown>, keys: string[]) => {
    for (const [k, v] of Object.entries(o)) {
      if (keys.includes(k.toLowerCase().replace(/[^a-z]/g, '')) && v != null) {
        return Array.isArray(v) ? v.map(String).join('\n') : String(v);
      }
    }
    return '';
  };
  return list
    .map((raw) => {
      const o = (raw || {}) as Record<string, unknown>;
      return {
        caseId: pick(o, ['caseid', 'id', 'tcid', 'testcaseid', 'testcase']),
        title: pick(o, ['title', 'name', 'summary', 'testtitle', 'scenario', 'description']),
        module: pick(o, ['module', 'feature', 'area', 'component']),
        steps: pick(o, ['steps', 'teststeps', 'procedure']),
        expected: pick(o, ['expected', 'expectedresult', 'expectedoutput', 'expectedoutcome']),
        priority: pick(o, ['priority', 'severity']),
      };
    })
    .filter((c) => c.title || c.caseId)
    .map((c) => ({...c, title: c.title || c.caseId}));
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

/** Prompt to give any AI along with the document, so it returns importable JSON. */
export const AI_IMPORT_PROMPT = `Read the attached test case document and return ONLY a JSON array, no other text.
One object per test case, with these keys:
  "caseId"   - the test case ID (e.g. "TC-001"); make one up in order if missing
  "title"    - a short name for the test case
  "module"   - the feature or screen it belongs to
  "steps"    - the steps, one per line
  "expected" - the expected result
  "priority" - High, Medium or Low
Keep the wording from the document. Do not skip any test case.`;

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
