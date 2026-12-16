import {cleanPastedUrl} from './url.ts';
/** QA Testing (campaigns) version. */
export const PLATFORM_VERSION = 'v1.32.0';
/** Team Work (daily task boards) has its own version line. */
export const TEAM_WORK_VERSION = 'v1.2.2';

export function isValidGoogleDriveUrl(raw: string): boolean {
  const trimmed = cleanPastedUrl(raw);
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'drive.google.com' ||
      host.endsWith('.drive.google.com') ||
      host === 'docs.google.com' ||
      host.endsWith('.docs.google.com')
    );
  } catch {
    return false;
  }
}

export function extractDriveFolderId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch) return folderMatch[1];
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idParamMatch) return idParamMatch[1];
  if (/^[a-zA-Z0-9_-]{10,80}$/.test(trimmed)) return trimmed;
  return '';
}
