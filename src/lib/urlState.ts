/**
 * Reload-consistent UI selections: filters, tabs and chosen days live in the
 * URL query, so a refresh (or the back button) lands exactly where the user
 * left things. Writes use replaceState (no history spam, no remount).
 */
export function readParam(name: string): string | null {
  try {
    return new URLSearchParams(window.location.search).get(name);
  } catch {
    return null;
  }
}

/** Merge params into the current URL; null/'' deletes a param. */
export function setParams(patch: Record<string, string | null>) {
  try {
    const url = new URL(window.location.href);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '') url.searchParams.delete(k);
      else url.searchParams.set(k, v);
    }
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // ignore (SSR/no window)
  }
}

/** Read a param validated against a list of allowed values. */
export function readChoice<T extends string>(name: string, allowed: readonly T[], fallback: T): T {
  const v = readParam(name);
  return v !== null && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}
