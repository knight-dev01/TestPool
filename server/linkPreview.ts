/**
 * Link previews for "the app under test". Reads the page's own Open Graph /
 * Twitter tags (title, description, image, icon). Only public http(s) hosts
 * are fetched: private, loopback and link-local addresses are refused so the
 * server can't be pointed at internal services.
 */
import {lookup} from 'node:dns/promises';
import net from 'node:net';
import type {LinkPreview} from '../src/types/testpool.ts';
import {isLocalAppLink, normalizeAppLink} from '../src/lib/url.ts';

const MAX_BYTES = 600 * 1024;
const TIMEOUT_MS = 6000;
const MAX_REDIRECTS = 4;

/** Normalise what the admin typed. '' clears; null means invalid. */
export function normalizeAppUrl(raw: string): string | null {
  return normalizeAppLink(raw);
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith('::ffff:')) return isPrivateIp(v6.slice(7));
  return (
    v6 === '::' ||
    v6 === '::1' ||
    v6.startsWith('fc') ||
    v6.startsWith('fd') ||
    v6.startsWith('fe80') ||
    v6.startsWith('ff')
  );
}

async function assertPublicHost(hostname: string): Promise<void> {
  const host = hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal')) {
    throw new Error('private host');
  }
  const addresses = net.isIP(host) ? [{address: host}] : await lookup(host, {all: true});
  if (addresses.length === 0 || addresses.some((a) => isPrivateIp(a.address))) {
    throw new Error('private host');
  }
}

async function readLimited(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total < MAX_BYTES) {
    const {done, value} = await reader.read();
    if (done || !value) break;
    chunks.push(value);
    total += value.length;
  }
  await reader.cancel().catch(() => undefined);
  return Buffer.concat(chunks).toString('utf8');
}

function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([a-zA-Z:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    out[m[1].toLowerCase()] = m[3] ?? m[4] ?? m[5] ?? '';
  }
  return out;
}

function absolute(href: string, base: string): string {
  if (!href.trim()) return '';
  try {
    const u = new URL(href, base);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : '';
  } catch {
    return '';
  }
}

export function parsePreview(html: string, pageUrl: string): Omit<LinkPreview, 'fetchedAt'> {
  const head = html.slice(0, 200_000);
  const meta: Record<string, string> = {};
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const key = (a.property || a.name || '').toLowerCase();
    if (key && a.content && !(key in meta)) meta[key] = a.content;
  }
  let icon = '';
  for (const m of head.matchAll(/<link\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const rel = (a.rel || '').toLowerCase();
    if (a.href && /(^|\s)(apple-touch-icon|icon)(\s|$)/.test(rel)) {
      icon = a.href;
      if (rel.includes('apple-touch-icon')) break; // larger, prefer it
    }
  }
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1] ?? '';
  const host = new URL(pageUrl).hostname.replace(/^www\./, '');
  return {
    url: pageUrl,
    title: decodeEntities(meta['og:title'] || meta['twitter:title'] || titleTag).slice(0, 140),
    description: decodeEntities(
      meta['og:description'] || meta['twitter:description'] || meta.description || '',
    ).slice(0, 280),
    image: absolute(
      meta['og:image:secure_url'] || meta['og:image'] || meta['og:image:url'] ||
        meta['twitter:image'] || meta['twitter:image:src'] || '',
      pageUrl,
    ),
    favicon: absolute(icon || '/favicon.ico', pageUrl),
    siteName: decodeEntities(meta['og:site_name'] || meta['application-name'] || host).slice(0, 80),
  };
}

/**
 * Fetch a preview. Never throws: on any failure returns a minimal preview
 * (domain only) so the app can still draw a generated card.
 */
export async function fetchLinkPreview(url: string): Promise<LinkPreview> {
  const fetchedAt = new Date().toISOString();
  const host = (() => {
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch {
      return url;
    }
  })();
  const minimal: LinkPreview = {url, title: '', description: '', image: '', favicon: '', siteName: host, fetchedAt};
  // Local dev links (localhost, LAN IPs) only work on the tester's machine or
  // network; the server can't (and must not) fetch them.
  if (isLocalAppLink(url)) return minimal;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    let current = url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const u = new URL(current);
      await assertPublicHost(u.hostname);
      const res = await fetch(current, {
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          // Many sites only serve OG tags to link-preview bots.
          'User-Agent': 'Mozilla/5.0 (compatible; TestPoolLinkPreview/1.0; +https://testpool-xi.vercel.app)',
          Accept: 'text/html,application/xhtml+xml',
        },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        current = new URL(res.headers.get('location')!, current).toString();
        continue;
      }
      if (!res.ok || !(res.headers.get('content-type') || '').includes('html')) {
        return {...minimal, url: current, favicon: absolute('/favicon.ico', current)};
      }
      const html = await readLimited(res);
      return {...parsePreview(html, current), url: current, fetchedAt};
    }
    return minimal;
  } catch {
    return minimal;
  } finally {
    clearTimeout(timer);
  }
}

export type EmbedCheck = {embeddable: 'yes' | 'no' | 'unknown'; reason?: string; url: string};

/**
 * Can this page be shown inside TestPool (an iframe)? Sites opt out with
 * X-Frame-Options or a CSP frame-ancestors rule; plain http pages can't be
 * framed in an https site. 'unknown' = try it, with a fallback ready.
 */
export async function checkEmbeddable(url: string, ourOrigin: string): Promise<EmbedCheck> {
  if (isLocalAppLink(url)) return {embeddable: 'unknown', reason: 'local', url};
  if (url.startsWith('http://')) return {embeddable: 'no', reason: 'insecure', url};
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    let current = url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const u = new URL(current);
      await assertPublicHost(u.hostname);
      const res = await fetch(current, {
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml',
        },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        current = new URL(res.headers.get('location')!, current).toString();
        if (current.startsWith('http://')) return {embeddable: 'no', reason: 'insecure', url: current};
        continue;
      }
      void res.body?.cancel().catch(() => {});
      const xfo = (res.headers.get('x-frame-options') || '').trim().toLowerCase();
      if (xfo === 'deny' || xfo === 'sameorigin' || xfo.startsWith('allow-from')) {
        return {embeddable: 'no', reason: 'blocked', url: current};
      }
      const csp = res.headers.get('content-security-policy') || '';
      const fa = csp
        .split(';')
        .map((d) => d.trim())
        .find((d) => d.toLowerCase().startsWith('frame-ancestors'));
      if (fa) {
        const sources = fa.split(/\s+/).slice(1).map((s) => s.toLowerCase());
        const ours = ourOrigin.toLowerCase();
        const ourHost = new URL(ours).host;
        const allowed = sources.some(
          (s) =>
            s === '*' ||
            s === 'https:' ||
            s === ours ||
            s === ourHost ||
            (s.startsWith('*.') && ourHost.endsWith(s.slice(1))) ||
            (s.startsWith('https://*.') && ourHost.endsWith(s.slice('https://*'.length))),
        );
        if (!allowed) return {embeddable: 'no', reason: 'blocked', url: current};
      }
      return {embeddable: 'yes', url: current};
    }
    return {embeddable: 'unknown', url};
  } catch {
    return {embeddable: 'unknown', url};
  } finally {
    clearTimeout(timer);
  }
}
