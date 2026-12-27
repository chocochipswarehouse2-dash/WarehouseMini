import React, { useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, Users, X } from 'lucide-react';
import { SOP_PIC_OPTIONS, parseSopPics } from '../../data/defaultSopWorkflows';
import { ResponsiveMenuPopover } from '../common/ResponsiveMenuPopover';

export interface SopMultiPicPickerProps {
  selectedPics: string[];
  onChange: (nextPics: string[]) => void;
  allOptions?: string[];
  compact?: boolean;
  placeholder?: string;
  title?: string;
}

export const SopMultiPicPicker: React.FC<SopMultiPicPickerProps> = ({
  selectedPics,
  onChange,
  allOptions = SOP_PIC_OPTIONS,
  compact = false,
  placeholder = 'Pilih PIC...',
  title = 'Pilih PIC (Boleh Lebih dari 1)',
}) => {
  const [open, setOpen] = useState(false);
  const [customPic, setCustomPic] = useState('');
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const normalizedSelected = useMemo(() => parseSopPics(undefined, selectedPics), [selectedPics]);
  const selectedLowerSet = useMemo(
    () => new Set(normalizedSelected.map((p) => p.toLowerCase())),
    [normalizedSelected]
  );

  const mergedOptions = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const opt of [...allOptions, ...normalizedSelected]) {
      const clean = String(opt || '').trim();
      const key = clean.toLowerCase();
      if (clean && !seen.has(key)) {
        seen.add(key);
        out.push(clean);
      }
    }
    return out;
  }, [allOptions, normalizedSelected]);

  const togglePic = (pic: string) => {
    const clean = pic.trim();
    const key = clean.toLowerCase();
    if (!clean) return;
    if (selectedLowerSet.has(key)) {
      onChange(normalizedSelected.filter((p) => p.toLowerCase() !== key));
    } else {
      onChange([...normalizedSelected, clean]);
    }
  };

  const handleAddCustom = () => {
    const clean = customPic.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!selectedLowerSet.has(key)) {
      onChange([...normalizedSelected, clean]);
    }
    setCustomPic('');
  };

  const fullTitle = normalizedSelected.length > 0 ? normalizedSelected.join(', ') : placeholder;
  const firstPic = normalizedSelected[0] || '';
  const extraCount = Math.max(0, normalizedSelected.length - 1);

  return (
    <div className={compact ? 'min-w-0 flex-1' : 'space-y-1.5 w-full'}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={fullTitle}
        className={
          compact
            ? 'w-full min-w-0 flex items-center justify-between gap-1 text-[10.5px] font-bold text-indigo-900 dark:text-indigo-200 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200 dark:border-indigo-800 rounded-lg px-2 py-0.5 transition cursor-pointer'
            : 'w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 text-xs font-semibold text-slate-800 dark:text-slate-100 transition cursor-pointer'
        }
      >
        <span className="flex items-center gap-1 min-w-0 flex-1 text-left">
          {!compact && <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
          {normalizedSelected.length === 0 ? (
            <span className="text-slate-400 truncate">{placeholder}</span>
          ) : (
            <>
              <span className="truncate">{firstPic}</span>
              {extraCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[9.5px] font-extrabold bg-indigo-600 text-white shrink-0 leading-4">
                  +{extraCount}
                </span>
              )}
            </>
          )}
        </span>
        <ChevronDown className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-slate-400 shrink-0`} />
      </button>

      {!compact && normalizedSelected.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {normalizedSelected.map((pic) => (
            <span
              key={pic}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800"
            >
              <span className="truncate max-w-[170px]">{pic}</span>
              <button
                type="button"
                onClick={() => togglePic(pic)}
                title={`Hapus ${pic}`}
                className="text-indigo-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <ResponsiveMenuPopover
        isOpen={open}
        onClose={() => setOpen(false)}
        triggerRef={triggerRef}
        title={title}
        subtitle={`${normalizedSelected.length} PIC dipilih`}
        desktopWidth={285}
        desktopAlign="left"
      >
        <div className="p-2 space-y-2">
          <div className="max-h-56 overflow-y-auto space-y-0.5 pr-0.5">
            {mergedOptions.map((pic) => {
              const checked = selectedLowerSet.has(pic.toLowerCase());
              return (
                <button
                  key={pic}
                  type="button"
                  onClick={() => togglePic(pic)}
                  className={`w-full px-2.5 py-2 sm:py-1.5 rounded-lg text-left text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                    checked
                      ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-900 dark:text-indigo-100 font-bold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium'
                  }`}
                >
                  <span className="truncate">{pic}</span>
                  <span
                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition ${
                      checked
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    {checked && <Check className="w-3 h-3" />}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center gap-1.5">
            <input
              type="text"
              value={customPic}
              onChange={(e) => setCustomPic(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCustom();
                }
              }}
              placeholder="Tambah PIC kustom..."
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
            <button
              type="button"
              onClick={handleAddCustom}
              disabled={!customPic.trim()}
              title="Tambah PIC"
              className="w-8 h-8 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 disabled:opacity-40 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {normalizedSelected.length} terpilih
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
            >
              Selesai
            </button>
          </div>
        </div>
      </ResponsiveMenuPopover>
    </div>
  );
};
