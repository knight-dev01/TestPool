import {CheckCircle2} from 'lucide-react';
import {createContext, useCallback, useContext, useRef, useState, type ReactNode} from 'react';

/**
 * Success toasts: one small confirmation card, bottom-centre, springing in
 * like the modals and cards elsewhere in the app. Mounted once at the root
 * (App.tsx); call `useToast().success('…')` after an action succeeds.
 */
interface ToastItem {
  id: number;
  message: string;
}

const ToastContext = createContext<{success: (message: string) => void}>({success: () => {}});

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({children}: {children: ReactNode}) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const success = useCallback((message: string) => {
    const id = nextId.current++;
    setToasts((t) => [...t.slice(-2), {id, message}]);
    window.setTimeout(() => {
      setToasts((t) => t.filter((x) => x.id !== id));
    }, 3500);
  }, []);

  return (
    <ToastContext.Provider value={{success}}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[90] flex flex-col items-center gap-2 px-4" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className="spring-modal pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-2xl border border-emerald-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900 shadow-xl"
          >
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
