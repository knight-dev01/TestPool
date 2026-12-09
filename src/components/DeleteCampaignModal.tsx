import {Trash2, X} from 'lucide-react';

interface DeleteCampaignModalProps {
  campaignName: string;
  deleting: boolean;
  error?: string;
  /** After deleting: things that could not be removed. Shows a Done button. */
  leftovers?: string[];
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteCampaignModal({
  campaignName,
  deleting,
  error,
  leftovers,
  onCancel,
  onConfirm,
}: DeleteCampaignModalProps) {
  if (leftovers && leftovers.length > 0) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-campaign-done"
      >
        <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-md w-full shadow-xl">
          <h2 id="delete-campaign-done" className="font-display text-lg font-bold text-slate-900 mb-1">
            Campaign deleted
          </h2>
          <p className="text-sm text-slate-600 mb-3">
            {campaignName} is gone from TestPool. A few things in Google need your hand:
          </p>
          <ul className="space-y-2 mb-4">
            {leftovers.map((note) => {
              const url = note.match(/https:\/\/\S+/)?.[0];
              return (
                <li key={note} className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 break-words">
                  {url ? note.replace(url, '') : note}
                  {url && (
                    <a href={url} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
                      Open in Google
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[40px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-campaign-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-md w-full shadow-xl">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center shrink-0">
              <Trash2 className="w-4 h-4 text-rose-600" />
            </div>
            <div>
              <h2
                id="delete-campaign-title"
                className="font-display text-lg font-bold text-slate-900"
              >
                Delete Campaign
              </h2>
              <p className="text-xs text-slate-500">
                This action cannot be undone
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={deleting}
            aria-label="Close"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-slate-600 leading-relaxed mb-2">
          Permanently delete{' '}
          <span className="font-semibold text-slate-900">{campaignName}</span>? This removes:
        </p>
        <ul className="text-sm text-slate-600 leading-relaxed mb-3 list-disc pl-5 space-y-0.5">
          <li>All test logs, points, standings, payouts and assignments in TestPool</li>
          <li>The campaign&apos;s evidence folder and files in your company Google Drive</li>
          <li>The campaign&apos;s Google Sheet</li>
        </ul>
        <p className="text-xs text-slate-500 mb-4">
          Drive files and the Sheet go to your Google Drive trash, where Google deletes them for good
          after 30 days. Evidence testers shared as links from their own Drive stays with them.
        </p>

        {error && (
          <p className="text-xs font-medium text-rose-600 mb-3" role="alert">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={deleting}
            className="min-h-[40px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-sm font-semibold rounded-xl cursor-pointer transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={deleting}
            className="min-h-[40px] px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold rounded-xl cursor-pointer transition-colors disabled:opacity-60"
          >
            {deleting ? 'Deleting...' : 'Delete Permanently'}
          </button>
        </div>
      </div>
    </div>
  );
}
