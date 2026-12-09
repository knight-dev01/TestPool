import {Plus, Trash2} from 'lucide-react';
import {useState} from 'react';
import type {CustomFieldDefinition, CustomFieldType} from '../types/testpool.ts';

interface CustomFieldsBuilderProps {
  fields: CustomFieldDefinition[];
  onChange: (next: CustomFieldDefinition[]) => void;
}

export function CustomFieldsBuilder({
  fields,
  onChange,
}: CustomFieldsBuilderProps) {
  const [label, setLabel] = useState('');
  const [type, setType] = useState<CustomFieldType>('text');
  const [required, setRequired] = useState(false);
  const [placeholder, setPlaceholder] = useState('');
  const [optionsText, setOptionsText] = useState('');
  const [localError, setLocalError] = useState('');

  function handleAdd() {
    const trimmed = label.trim();
    if (!trimmed) {
      setLocalError('Enter a field label before adding.');
      return;
    }
    if (fields.length >= 12) {
      setLocalError('Maximum 12 custom fields per campaign.');
      return;
    }
    const slug = trimmed
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 20);
    const id = `cf_${slug || 'field'}_${Date.now().toString(36).slice(-4)}`;
    const parsedOptions =
      type === 'select'
        ? optionsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 15)
        : undefined;

    if (type === 'select' && (!parsedOptions || parsedOptions.length === 0)) {
      setLocalError('Add at least one comma-separated option for a dropdown.');
      return;
    }

    onChange([
      ...fields,
      {
        id,
        label: trimmed,
        type,
        required,
        placeholder: placeholder.trim() || undefined,
        ...(parsedOptions ? {options: parsedOptions} : {}),
      },
    ]);
    setLabel('');
    setType('text');
    setRequired(false);
    setPlaceholder('');
    setOptionsText('');
    setLocalError('');
  }

  function handleRemove(id: string) {
    onChange(fields.filter((f) => f.id !== id));
  }

  function handleToggleRequired(id: string) {
    onChange(
      fields.map((f) => (f.id === id ? {...f, required: !f.required} : f)),
    );
  }

  const inputClass =
    'w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 rounded-xl text-xs sm:text-sm focus:outline-none focus:border-slate-900';

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
            Custom Log Fields ({fields.length}/12)
          </h3>
          <p className="text-xs text-slate-500">
            Add campaign-specific columns (e.g. Build Number, Environment,
            Ticket ID). Synced automatically to CSV and Google Sheets.
          </p>
        </div>
      </div>

      {fields.length > 0 && (
        <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 bg-slate-50">
          {fields.map((f) => (
            <div
              key={f.id}
              className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <div className="font-semibold text-slate-900">
                  {f.label}{' '}
                  <span className="font-mono-num text-[11px] font-normal text-slate-500">
                    ({f.type}
                    {f.options?.length ? `: ${f.options.join(', ')}` : ''})
                  </span>
                </div>
                {f.placeholder && (
                  <div className="text-[11px] text-slate-500 truncate">
                    Hint: {f.placeholder}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleToggleRequired(f.id)}
                  className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                    f.required
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-300 text-slate-600 hover:border-slate-500'
                  }`}
                >
                  {f.required ? 'Required' : 'Optional'}
                </button>
                <button
                  type="button"
                  onClick={() => handleRemove(f.id)}
                  aria-label={`Remove ${f.label}`}
                  className="min-h-[30px] min-w-[30px] p-1 rounded-lg border border-slate-300 bg-white text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-5">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Field Label
            </label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. App Build / Environment"
              className={inputClass}
            />
          </div>

          <div className="sm:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Field Type
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as CustomFieldType)}
              className={`${inputClass} font-medium`}
            >
              <option value="text">Text</option>
              <option value="number">Number</option>
              <option value="select">Dropdown</option>
              <option value="url">URL</option>
            </select>
          </div>

          <div className="sm:col-span-4">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              {type === 'select' ? 'Options (comma separated)' : 'Placeholder'}
            </label>
            {type === 'select' ? (
              <input
                type="text"
                value={optionsText}
                onChange={(e) => setOptionsText(e.target.value)}
                placeholder="Staging, Production, QA"
                className={inputClass}
              />
            ) : (
              <input
                type="text"
                value={placeholder}
                onChange={(e) => setPlaceholder(e.target.value)}
                placeholder="Optional hint"
                className={inputClass}
              />
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={required}
              onChange={(e) => setRequired(e.target.checked)}
              className="rounded border-slate-300"
            />
            Required on every test log
          </label>

          <button
            type="button"
            onClick={handleAdd}
            className="min-h-[36px] px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer spring-btn"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Custom Field
          </button>
        </div>

        {localError && (
          <p className="text-xs font-medium text-rose-600">{localError}</p>
        )}
      </div>
    </div>
  );
}
