import {useEffect, useState} from 'react';
import {fetchLinkPreviewApi} from '../lib/api.ts';
import type {LinkPreview} from '../types/testpool.ts';
import {AppPreviewCard} from './AppPreviewCard.tsx';

/** Admin input for the app under test, with a live preview. */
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

  useEffect(() => {
    const url = value.trim();
    if (!url || !/\.[a-z]{2,}/i.test(url)) {
      setPreview(null);
      return;
    }
    if (initialPreview && url === initialPreview.url) {
      setPreview(initialPreview);
      return;
    }
    let active = true;
    setLoading(true);
    const t = window.setTimeout(() => {
      fetchLinkPreviewApi(url)
        .then((p) => active && setPreview(p))
        .catch(() => active && setPreview(null))
        .finally(() => active && setLoading(false));
    }, 700);
    return () => {
      active = false;
      window.clearTimeout(t);
      setLoading(false);
    };
  }, [value, initialPreview]);

  const href = /^https?:\/\//i.test(value.trim()) ? value.trim() : `https://${value.trim()}`;

  return (
    <div className="space-y-2">
      <input
        type="url"
        inputMode="url"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="https://your-app.com or an app store link"
        className={inputClass}
      />
      {loading && <div className="text-xs text-slate-500">Loading preview…</div>}
      {preview && !loading && <AppPreviewCard url={href} preview={preview} compact />}
    </div>
  );
}
