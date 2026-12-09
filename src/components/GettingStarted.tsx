import {Check, X} from 'lucide-react';
import {useState} from 'react';

export interface GettingStartedStep {
  id: string;
  title: string;
  description: string;
  done: boolean;
  optional?: boolean;
  action?: {label: string; onClick: () => void};
}

interface GettingStartedProps {
  /** Used to remember dismissal per account. */
  storageKey: string;
  title: string;
  subtitle: string;
  steps: GettingStartedStep[];
}

function readDismissed(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

/**
 * First-run checklist. Progress is derived from real account data by the
 * caller, so it can't drift; it hides itself once every required step is done
 * or the user dismisses it.
 */
export function GettingStarted({
  storageKey,
  title,
  subtitle,
  steps,
}: GettingStartedProps) {
  const [dismissed, setDismissed] = useState(() => readDismissed(storageKey));

  const required = steps.filter((s) => !s.optional);
  const doneCount = steps.filter((s) => s.done).length;
  const allRequiredDone = required.every((s) => s.done);
  if (dismissed || allRequiredDone) return null;

  const nextStep = steps.find((s) => !s.done && !s.optional) ?? null;
  const pct = Math.round((doneCount / steps.length) * 100);

  function dismiss() {
    try {
      window.localStorage.setItem(storageKey, '1');
    } catch {
      // Storage unavailable: dismiss for this session only.
    }
    setDismissed(true);
  }

  return (
    <section
      aria-labelledby="getting-started-title"
      className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-7 mb-6 spring-enter spring-card"
    >
      <div className="flex items-start justify-between gap-4 mb-4">
        <div>
          <h2
            id="getting-started-title"
            className="font-display text-lg sm:text-xl font-bold text-slate-900"
          >
            {title}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Hide getting started checklist"
          className="p-1.5 -m-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 cursor-pointer transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex items-center gap-3 mb-5">
        <div
          className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden"
          role="progressbar"
          aria-valuenow={doneCount}
          aria-valuemin={0}
          aria-valuemax={steps.length}
          aria-label="Setup progress"
        >
          <div
            className="h-full bg-slate-900 rounded-full transition-all duration-500"
            style={{width: `${pct}%`}}
          />
        </div>
        <span className="font-mono-num text-xs font-semibold text-slate-600 shrink-0">
          {doneCount}/{steps.length}
        </span>
      </div>

      <ol className="space-y-2">
        {steps.map((step, idx) => {
          const isNext = nextStep?.id === step.id;
          return (
            <li
              key={step.id}
              className={`flex items-start gap-3.5 p-3.5 rounded-xl border transition-colors ${
                isNext
                  ? 'border-slate-900 bg-slate-50'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <span
                className={`w-7 h-7 rounded-full shrink-0 flex items-center justify-center text-xs font-bold ${
                  step.done
                    ? 'bg-slate-900 text-white'
                    : isNext
                      ? 'bg-white border-2 border-slate-900 text-slate-900'
                      : 'bg-white border border-slate-300 text-slate-500'
                }`}
                aria-hidden="true"
              >
                {step.done ? <Check className="w-3.5 h-3.5" /> : idx + 1}
              </span>
              <div className="flex-1 min-w-0">
                <div
                  className={`text-sm font-semibold ${
                    step.done ? 'text-slate-500 line-through' : 'text-slate-900'
                  }`}
                >
                  {step.title}
                  {step.optional && (
                    <span className="ml-2 text-[11px] font-medium text-slate-400 no-underline">
                      Optional
                    </span>
                  )}
                  <span className="sr-only">{step.done ? ' (done)' : ''}</span>
                </div>
                {!step.done && (
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    {step.description}
                  </p>
                )}
              </div>
              {!step.done && step.action && (
                <button
                  type="button"
                  onClick={step.action.onClick}
                  className={`min-h-[44px] sm:min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer spring-btn ${
                    isNext
                      ? 'bg-slate-900 hover:bg-slate-800 text-white'
                      : 'bg-white hover:bg-slate-50 border border-slate-300 text-slate-800'
                  }`}
                >
                  {step.action.label}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
