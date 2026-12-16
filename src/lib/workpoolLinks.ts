/**
 * Workpool links. Every screen builds its links from
 * here, so the paths stay in one place. Old links still work: they are
 * redirected by vercel.json, by server.ts and by legacyWorkpoolPath() below.
 *
 *   /workpool                    Workpool's public page
 *   /workpool/signin             Workpool sign-in
 *   /workpool/boards             the company's boards
 *   /workpool/boards/<id>        one board (?tab=board|review|manage)
 *   /workpool/join/<code>        board invite
 */
export const WORKPOOL_NAME = 'Workpool';

export const wp = {
  home: '/workpool',
  signin: '/workpool/signin',
  boards: '/workpool/boards',
  board: (id: string, tab?: string) =>
    `/workpool/boards/${encodeURIComponent(id)}${tab ? `?tab=${encodeURIComponent(tab)}` : ''}`,
  join: (code: string) => `/workpool/join/${encodeURIComponent(code)}`,
};

/** True for any Workpool screen a sign-in may return to. */
export function isWorkpoolReturnPath(p: string | null | undefined): p is string {
  if (!p) return false;
  const path = p.split('?')[0].replace(/\/+$/, '');
  return path === wp.boards || path.startsWith(`${wp.boards}/`) || path.startsWith('/workpool/join/');
}

/**
 * The current path for an older link, or null if it isn't one.
 * /teamwork → /workpool, /teamwork/signin → /workpool/signin,
 * /work → /workpool/boards, /work/<id> → /workpool/boards/<id>,
 * /w/<code> → /workpool/join/<code>. The query string is kept.
 */
export function legacyWorkpoolPath(pathWithQuery: string): string | null {
  const [rawPath, query] = pathWithQuery.split('?');
  const path = rawPath.replace(/\/+$/, '') || '/';
  const q = query ? `?${query}` : '';
  if (path === '/teamwork') return `${wp.home}${q}`;
  if (path === '/teamwork/signin') return `${wp.signin}${q}`;
  if (path === '/work') return `${wp.boards}${q}`;
  const board = path.match(/^\/work\/([^/]+)$/);
  if (board) return `/workpool/boards/${board[1]}${q}`;
  const invite = path.match(/^\/w\/([^/]+)$/);
  if (invite) return `/workpool/join/${invite[1]}${q}`;
  return null;
}
