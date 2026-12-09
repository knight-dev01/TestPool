/**
 * Pasted links often carry junk: leading/trailing spaces, line breaks from
 * wrapped chat messages, zero-width characters, or surrounding <> / quotes.
 * A URL never contains raw whitespace, so it is safe to strip all of it.
 */
export function cleanPastedUrl(raw: string): string {
  return raw
    .replace(/[\s​-‍⁠﻿]+/g, '')
    .replace(/^[<"'(\[]+|[>"')\],.;]+$/g, '');
}

/** localhost, *.localhost/.local/.test, 127.x, 10.x, 192.168.x, 172.16-31.x */
export function isLocalHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '::1' || /\.(localhost|local|test|internal)$/.test(h)) return true;
  const m = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(h);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || a === 0;
}

/**
 * Normalise the "app to test" link. Accepts "myapp.com", "localhost:3000",
 * "192.168.1.5:5173", full URLs. Local addresses default to http://, others
 * to https://. Returns '' for empty and null for invalid.
 */
export function normalizeAppLink(raw: string): string | null {
  const value = cleanPastedUrl(raw);
  if (!value) return '';
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value);
  let candidate = value;
  if (!hasScheme) {
    const host = value.split(/[/:?#]/)[0] || '';
    candidate = `${isLocalHost(host) ? 'http' : 'https'}://${value}`;
  }
  try {
    const u = new URL(candidate);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (!u.hostname.includes('.') && !isLocalHost(u.hostname)) return null;
    return u.toString().slice(0, 500);
  } catch {
    return null;
  }
}

export function isLocalAppLink(url: string): boolean {
  try {
    return isLocalHost(new URL(url).hostname);
  } catch {
    return false;
  }
}
