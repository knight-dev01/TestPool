import {useEffect, useState} from 'react';
import {fetchLinkPreviewApi} from '../lib/api.ts';
import {cleanPastedUrl, isLocalAppLink, normalizeAppLink} from '../lib/url.ts';
import type {LinkPreview} from '../types/testpool.ts';
import {AppPreviewCard} from './AppPreviewCard.tsx';

/**
 * Admin input for the app under test, with a live preview. Accepts public
 * sites, app store links and local dev links (localhost:3000, 192.168.x.x).
 * Pasted whitespace and line breaks are stripped.
 */
export function AppLinkField({
  value,
  onChange,
  inputClass,
  initialPreview,
}: {
  value: string;
  onChange: (v: string) => void;
  inputClass: string;
  initialPreview?: LinkPreview | null;
}) {
  const [preview, setPreview] = useState<LinkPreview | null>(initialPreview ?? null);
  const [loading, setLoading] = useState(false);
  const normalized = normalizeAppLink(value);
  const local = Boolean(normalized) && isLocalAppLink(normalized as string);

  useEffect(() => {
    if (!normalized || local) {
      setPreview(null);
      return;
    }
    if (initialPreview && normalized === initialPreview.url) {
      setPreview(initialPreview);
      return;
    }
    let active = true;
    setLoading(true);
    const t = window.setTimeout(() => {
      fetchLinkPreviewApi(normalized)
        .then((p) => active && setPreview(p))
        .catch(() => active && setPreview(null))
        .finally(() => active && setLoading(false));
    }, 700);
    return () => {
      active = false;
      window.clearTimeout(t);
      setLoading(false);
    };
  }, [normalized, local, initialPreview]);

  return (
    <div className="space-y-2">
      <input
        type="text"
        inputMode="url"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(cleanPastedUrl(e.target.value))}
        placeholder="myapp.com, an app store link, or localhost:3000"
        className={inputClass}
      />
      {value && normalized === null && (
        <div className="text-xs font-semibold text-rose-600">Not a valid link</div>
      )}
      {loading && <div className="text-xs text-slate-500">Loading preview…</div>}
      {normalized && local && <AppPreviewCard url={normalized} compact />}
      {normalized && !local && preview && !loading && (
        <AppPreviewCard url={normalized} preview={preview} compact />
      )}
    </div>
  );
}
