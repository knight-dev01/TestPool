/**
 * "These were corrected": match a list (pasted, or from a gap register document)
 * to logs, by Test Case# or by the gap register entry, so they can be marked
 * "Corrected and finalised" in one go.
 */
import type {TestLog} from '../types/testpool.ts';

export const codeKey = (id: string) => id.toUpperCase().replace(/[\s_-]/g, '');

/** Codes in the text: QAT IDs (TC-070, OWN-4) and register codes (SD3, B3, A1). */
export function codesIn(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of text.matchAll(/\b[A-Za-z]{1,6}[-_]?\d{1,5}\b/g)) {
    const raw = m[0];
    // Lower-case words with digits (e.g. "item2") are rare in a list: keep only if the letters are capitals.
    if (!/^[A-Z]/.test(raw)) continue;
    const k = codeKey(raw);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(raw.toUpperCase().replace('_', '-'));
    }
  }
  return out;
}

/** Row numbers in the text (e.g. "1, 4, 12"), for registers numbered by row. */
export function numbersIn(text: string): string[] {
  const seen = new Set<string>();
  for (const m of text.matchAll(/(?<![\w.\-/:])(\d{1,4})(?![\w\-/:]|\.\d)/g)) seen.add(String(Number(m[1])));
  return [...seen];
}

function refHasCode(ref: string, code: string): boolean {
  const k = codeKey(code);
  const letters = k.match(/^[A-Z]+/)?.[0] ?? '';
  const digits = k.slice(letters.length);
  if (!letters || !digits) return false;
  return new RegExp(`(^|[^A-Za-z0-9])${letters}[\\s_-]?0*${Number(digits)}(?![0-9])`, 'i').test(ref);
}

function refStartsWithNumber(ref: string, n: string): boolean {
  return new RegExp(`^\\s*(?:no\\.?|#|s/n)?\\s*0*${n}(?![0-9])`, 'i').test(ref);
}

export interface CorrectedMatch {
  code: string;
  /** How the code was matched. */
  how: 'Test Case#' | 'gap register';
  logs: TestLog[];
}

export interface CorrectedListResult {
  matches: CorrectedMatch[];
  /** Codes that match no log. */
  notFound: string[];
  /** Row numbers that matched a gap register entry (unmatched numbers are ignored). */
  numbersMatched: number;
}

export function matchCorrectedList(text: string, logs: TestLog[]): CorrectedListResult {
  const byId = new Map<string, TestLog[]>();
  for (const l of logs) {
    const k = codeKey(l.testCaseId || '');
    if (k) byId.set(k, [...(byId.get(k) ?? []), l]);
  }
  const inGap = logs.filter((l) => l.gap?.ref);
  const matches: CorrectedMatch[] = [];
  const notFound: string[] = [];
  for (const code of codesIn(text)) {
    const direct = byId.get(codeKey(code));
    if (direct?.length) {
      matches.push({code, how: 'Test Case#', logs: direct});
      continue;
    }
    const viaGap = inGap.filter((l) => refHasCode(l.gap!.ref, code));
    if (viaGap.length) matches.push({code, how: 'gap register', logs: viaGap});
    else notFound.push(code);
  }
  let numbersMatched = 0;
  if (inGap.length) {
    for (const n of numbersIn(text)) {
      const viaGap = inGap.filter((l) => refStartsWithNumber(l.gap!.ref, n));
      if (viaGap.length) {
        numbersMatched++;
        matches.push({code: `#${n}`, how: 'gap register', logs: viaGap});
      }
    }
  }
  return {matches, notFound, numbersMatched};
}

/**
 * The line of the list that names a code (its register row), used as the gap
 * register entry. A Word table row comes through as one line, so the fullest
 * line that fits (up to 300 characters) is picked over a cell holding only the code.
 */
export function lineFor(text: string, code: string): string {
  const has = code.startsWith('#') ? (s: string) => refStartsWithNumber(s, code.slice(1)) : (s: string) => refHasCode(s, code);
  const lines = text
    .split(/\r?\n/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s && has(s));
  if (!lines.length) return code;
  const fit = lines.filter((s) => s.length <= 300);
  const pick = fit.length ? fit.reduce((a, b) => (b.length > a.length ? b : a)) : lines[0];
  return pick.slice(0, 300);
}

/** "Phase 2" (or "phase: B") in a register row. */
export function phaseIn(line: string): string | undefined {
  const m = line.match(/\bphase\b\s*[:\-]?\s*(\d{1,3}[A-Za-z]?|[A-Za-z]\d?)\b|\bphase(\d{1,3})\b/i);
  return m ? m[1] || m[2] : undefined;
}

/** The gap register name from an uploaded file: its name without the extension. */
export function registerNameFrom(fileName: string): string {
  return fileName.replace(/\.[A-Za-z0-9]{1,5}$/, '').trim().slice(0, 120);
}

/** Whether a matched log should be ticked by default: a failed issue or a gap register entry, not yet corrected. */
export function preselect(l: TestLog): boolean {
  return l.fixStatus !== 'closed' && (l.testResult === 'Fail' || Boolean(l.gap));
}
