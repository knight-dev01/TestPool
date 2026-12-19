import {useEffect, useRef} from 'react';

/**
 * Keeps a page's numbers live: runs `refresh` every `ms` while the tab is
 * visible, and straight away when the person comes back to the tab. Nothing
 * runs while the tab is hidden, so idle tabs don't hit the server.
 * `refresh` should only replace the loaded data (never reset form drafts).
 */
export function useLiveRefresh(refresh: () => unknown, enabled = true, ms = 30_000): void {
  const fn = useRef(refresh);
  fn.current = refresh;
  useEffect(() => {
    if (!enabled) return;
    const run = () => {
      if (document.visibilityState === 'visible') void Promise.resolve(fn.current()).catch(() => {});
    };
    const t = window.setInterval(run, ms);
    const onVisible = () => {
      if (document.visibilityState === 'visible') run();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [enabled, ms]);
}
