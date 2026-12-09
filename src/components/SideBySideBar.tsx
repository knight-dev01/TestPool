import {AppWindow, Columns2, PictureInPicture2} from 'lucide-react';
import {useState} from 'react';
import {canFloatOnTop, openAppBeside, popOutLogWindow} from '../lib/sideBySide.ts';

/** "Test side by side": float the log form and open the app beside it. */
export function SideBySideBar({
  campaignId,
  appUrl,
  onOpenStudio,
}: {
  campaignId: string;
  appUrl?: string;
  onOpenStudio: () => void;
}) {
  const [note, setNote] = useState('');
  const floating = canFloatOnTop();
  const btn =
    'min-h-[42px] px-3.5 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer spring-btn';
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="font-display text-base font-bold text-slate-900">Test side by side</div>
        <p className="text-xs sm:text-sm text-slate-600">
          Open the test studio: the app on the left, the log form on the right, without leaving
          TestPool. Or {floating ? 'float the log form on top of any window, like a video call' : 'pop the log form into a small window'}.
        </p>
        {note && <p className="text-xs font-semibold text-amber-700 mt-1">{note}</p>}
      </div>
      <div className="flex flex-wrap gap-2 shrink-0">
        {appUrl && (
          <button
            type="button"
            onClick={() => {
              setNote(openAppBeside(appUrl) ? '' : 'Your browser blocked the window. Allow pop-ups for TestPool.');
            }}
            className={`${btn} bg-white border border-slate-300 text-slate-800 hover:bg-slate-50`}
          >
            <AppWindow className="w-4 h-4" />
            Open app
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            void popOutLogWindow(campaignId).then((how) =>
              setNote(how === 'blocked' ? 'Your browser blocked the window. Allow pop-ups for TestPool.' : ''),
            );
          }}
          className={`${btn} hidden md:inline-flex bg-white border border-slate-300 text-slate-800 hover:bg-slate-50`}
        >
          <PictureInPicture2 className="w-4 h-4" />
          Pop out
        </button>
        <button type="button" onClick={onOpenStudio} className={`${btn} bg-slate-900 hover:bg-slate-800 text-white`}>
          <Columns2 className="w-4 h-4" />
          Open test studio
        </button>
      </div>
    </div>
  );
}
