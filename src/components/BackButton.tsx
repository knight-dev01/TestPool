import {ArrowLeft} from 'lucide-react';

/**
 * Back arrow. Returns to the previous screen when it was inside the app;
 * otherwise (opened from a shared link, a new tab, a refresh) goes to the
 * parent page, so nobody is ever stranded or sent off the site.
 */
export function BackButton({
  to,
  label,
  onNavigate,
  className = '',
}: {
  to: string;
  label: string;
  onNavigate: (path: string) => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => {
        const state = window.history.state as {tp?: boolean} | null;
        if (state?.tp) window.history.back();
        else onNavigate(to);
      }}
      className={`-ml-2 mb-2 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer ${className}`}
    >
      <ArrowLeft className="h-5 w-5" />
      {label}
    </button>
  );
}
