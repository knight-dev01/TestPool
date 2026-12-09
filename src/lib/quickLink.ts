export function getQuickLinkPath(inviteCode: string): string {
  return `/${encodeURIComponent(inviteCode.trim().toLowerCase())}`;
}

export function getQuickLinkUrl(inviteCode: string): string {
  const path = getQuickLinkPath(inviteCode);
  if (typeof window === 'undefined') return path;
  return `${window.location.origin}${path}`;
}

export function normalizeInviteCode(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

export type ParsedJoinTarget =
  | {type: 'code'; code: string}
  | {type: 'campaign'; campaignId: string};

/**
 * Parses either a raw invite code (e.g. "kmp-qrxw-ztb" or "kmpqrxwztb")
 * or a pasted full URL (e.g. "https://app.com/kmp-qrxw-ztb",
 * "https://app.com/join/kmp-qrxw-ztb", "https://app.com/campaign/camp-123").
 */
export function parseJoinInput(rawInput: string): ParsedJoinTarget | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  let pathCandidate = trimmed;

  if (/^https?:\/\//i.test(trimmed) || trimmed.includes('/')) {
    try {
      const asUrl = /^https?:\/\//i.test(trimmed)
        ? new URL(trimmed)
        : new URL(`https://placeholder.local/${trimmed.replace(/^\/+/, '')}`);
      pathCandidate = asUrl.pathname;
    } catch {
      pathCandidate = trimmed;
    }
  }

  const segments = pathCandidate
    .split('/')
    .map((s) => decodeURIComponent(s).trim())
    .filter(Boolean);

  if (segments.length === 0) return null;

  if (segments[0].toLowerCase() === 'campaign' && segments[1]) {
    if (segments[1].toLowerCase() === 'new') return null;
    return {type: 'campaign', campaignId: segments[1]};
  }

  if (
    (segments[0].toLowerCase() === 'join' ||
      segments[0].toLowerCase() === 'j') &&
    segments[1]
  ) {
    return {type: 'code', code: segments[1]};
  }

  const last = segments[segments.length - 1];
  return {type: 'code', code: last};
}
