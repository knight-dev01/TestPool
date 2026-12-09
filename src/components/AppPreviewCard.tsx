import {ExternalLink, Globe} from 'lucide-react';
import {useEffect, useState} from 'react';
import {isLocalAppLink} from '../lib/url.ts';
import type {LinkPreview} from '../types/testpool.ts';

function hostOf(url: string): string {
  try {
    // keep the port: "localhost:3000" vs "localhost:5173" matters
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** Stable two-colour gradient picked from the domain name. */
function gradientFor(host: string): string {
  let h = 0;
  for (const ch of host) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const a = h % 360;
  const b = (a + 40 + (h % 60)) % 360;
  return `linear-gradient(135deg, hsl(${a} 70% 42%), hsl(${b} 75% 32%))`;
}

/**
 * Generated preview for sites without an og:image: the site's icon, name and
 * domain on a gradient picked from the domain.
 */
function GeneratedPreview({host, title, favicon}: {host: string; title: string; favicon: string}) {
  const [iconOk, setIconOk] = useState(Boolean(favicon));
  useEffect(() => setIconOk(Boolean(favicon)), [favicon]);
  return (
    <div
      className="w-full h-full flex flex-col items-center justify-center gap-3 p-5 text-white text-center"
      style={{background: gradientFor(host)}}
    >
      <div className="w-14 h-14 rounded-2xl bg-white/95 shadow-md flex items-center justify-center overflow-hidden">
        {iconOk ? (
          <img
            src={favicon}
            alt=""
            className="w-9 h-9 object-contain"
            onError={() => setIconOk(false)}
            referrerPolicy="no-referrer"
          />
        ) : (
          <span className="font-display text-2xl font-extrabold text-slate-900">
            {(title || host).charAt(0).toUpperCase()}
          </span>
        )}
      </div>
      <div className="font-display text-lg font-bold leading-tight line-clamp-2 drop-shadow-sm">
        {title || host}
      </div>
      <div className="text-xs font-semibold text-white/85">{host}</div>
    </div>
  );
}

/** "What you're testing": preview image (or a generated one) + Open button. */
export function AppPreviewCard({
  url,
  preview,
  compact = false,
  action,
}: {
  url: string;
  preview?: LinkPreview | null;
  compact?: boolean;
  action?: React.ReactNode;
}) {
  const host = hostOf(url);
  const [imageOk, setImageOk] = useState(Boolean(preview?.image));
  useEffect(() => setImageOk(Boolean(preview?.image)), [preview?.image]);
  const title = preview?.title || preview?.siteName || host;
  const local = isLocalAppLink(url);

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden spring-card">
      <div className={`grid grid-cols-1 ${compact ? 'sm:grid-cols-[200px_1fr]' : 'sm:grid-cols-[280px_1fr]'}`}>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="block aspect-[1200/630] bg-slate-100 overflow-hidden"
          aria-label={`Open ${title}`}
        >
          {imageOk && preview?.image ? (
            <img
              src={preview.image}
              alt=""
              className="w-full h-full object-cover"
              onError={() => setImageOk(false)}
              referrerPolicy="no-referrer"
            />
          ) : (
            <GeneratedPreview host={host} title={preview?.title || preview?.siteName || ''} favicon={preview?.favicon || ''} />
          )}
        </a>
        <div className="p-4 sm:p-5 flex flex-col justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1 inline-flex items-center gap-1">
              <Globe className="w-3 h-3" />
              Testing · {host}
              {local && (
                <span className="ml-1 px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 normal-case tracking-normal">
                  Local
                </span>
              )}
            </div>
            <div className="font-display text-base sm:text-lg font-bold text-slate-900 leading-snug line-clamp-2">
              {title}
            </div>
            {local && (
              <p className="text-xs text-slate-600 mt-1">
                Opens only on the computer or Wi-Fi network running it.
              </p>
            )}
            {preview?.description && !compact && (
              <p className="text-xs sm:text-sm text-slate-600 mt-1 line-clamp-2">{preview.description}</p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[42px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-1.5 spring-btn"
            >
              Open app
              <ExternalLink className="w-4 h-4" />
            </a>
            {action}
          </div>
        </div>
      </div>
    </div>
  );
}
