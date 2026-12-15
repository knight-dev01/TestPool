import {Plus} from 'lucide-react';
import {useState} from 'react';
import {workApi} from '../../lib/workApi.ts';
import {WORK_TEMPLATES} from '../../lib/workTemplates.ts';
import {Spinner} from '../CuteLoader.tsx';
import {ErrorNote, inputCls, labelCls, primaryBtn, Sheet, Toggle} from './WorkUi.tsx';

/** Admins: create a Team Work board from a template. */
export function CreateBoardSheet({onClose, onCreated}: {onClose: () => void; onCreated: (id: string) => void}) {
  const [templateId, setTemplateId] = useState(WORK_TEMPLATES[0]?.id ?? 'blank');
  const [name, setName] = useState('');
  const [period, setPeriod] = useState<'month' | 'week'>('month');
  const [everyone, setEveryone] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const template = WORK_TEMPLATES.find((t) => t.id === templateId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const {board} = await workApi.createBoard({
        name: name.trim() || template?.name || 'Team board',
        templateId,
        cadence: 'ongoing',
        period,
        autoJoin: everyone,
        ...(everyone ? {} : {memberIds: []}),
      });
      onCreated(board.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the board');
      setBusy(false);
    }
  }

  return (
    <Sheet title="New Team Work board" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <span className={labelCls}>Start from</span>
          <div className="grid grid-cols-2 gap-2">
            {WORK_TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTemplateId(t.id)}
                aria-pressed={t.id === templateId}
                className={`rounded-xl border p-3 text-left cursor-pointer ${
                  t.id === templateId ? 'border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600' : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <span className="block text-sm font-bold text-slate-900">{t.name}</span>
                <span className="block text-[11px] leading-snug text-slate-500">{t.blurb}</span>
              </button>
            ))}
          </div>
        </div>
        <div>
          <label htmlFor="wb-name" className={labelCls}>Board name</label>
          <input
            id="wb-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={template?.name || 'e.g. Support team'}
            maxLength={80}
            className={inputCls}
          />
        </div>
        <div>
          <span className={labelCls}>Points add up per</span>
          <div className="grid grid-cols-2 gap-2">
            {(['month', 'week'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                aria-pressed={period === p}
                className={`min-h-[44px] rounded-xl border text-sm font-semibold cursor-pointer ${
                  period === p ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 text-slate-700'
                }`}
              >
                {p === 'month' ? 'Month (recommended)' : 'Week'}
              </button>
            ))}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Totals are saved at the end of each {period}, so you can reward them. All-time points keep growing.
          </p>
        </div>
        <Toggle
          checked={everyone}
          onChange={setEveryone}
          label="Everyone in the company"
          hint={everyone ? 'All staff are added now, and new staff join automatically.' : 'Start empty; share the invite link with who you want.'}
        />
        <ErrorNote message={error} />
        <button type="submit" disabled={busy} className={`${primaryBtn} w-full`}>
          {busy ? <Spinner /> : <Plus className="h-4 w-4" />}
          Create board
        </button>
        <p className="text-center text-[11px] text-slate-500">Next you’ll add the tasks people should log.</p>
      </form>
    </Sheet>
  );
}
