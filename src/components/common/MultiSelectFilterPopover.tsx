import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronDown,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';

export interface SortRule<Field extends string = string> {
  field: Field;
  dir: 'asc' | 'desc';
}

export function multiSortItems<Item, Field extends string>(
  items: Item[],
  rules: SortRule<Field>[],
  getters: Record<Field, (item: Item) => string | number | null | undefined>
): Item[] {
  if (!rules || rules.length === 0) return items;
  return [...items].sort((a, b) => {
    for (const rule of rules) {
      const getter = getters[rule.field];
      if (!getter) continue;
      const va = getter(a);
      const vb = getter(b);

      let cmp = 0;
      if (typeof va === 'number' && typeof vb === 'number') {
        cmp = va - vb;
      } else {
        const sa = String(va ?? '').trim().toLowerCase();
        const sb = String(vb ?? '').trim().toLowerCase();
        cmp = sa.localeCompare(sb, 'id', { numeric: true, sensitivity: 'base' });
      }
      if (cmp !== 0) {
        return rule.dir === 'asc' ? cmp : -cmp;
      }
    }
    return 0;
  });
}

export interface MultiSelectFilterOption {
  value: string;
  label: string;
  count?: number;
}

interface MultiSelectFilterPopoverProps {
  label: string;
  options: MultiSelectFilterOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  searchPlaceholder?: string;
}

export const MultiSelectFilterPopover: React.FC<MultiSelectFilterPopoverProps> = ({
  label,
  options,
  selected,
  onChange,
  searchPlaceholder = 'Cari opsi...',
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        o.value.toLowerCase().includes(q)
    );
  }, [options, query]);

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const toggleValue = (val: string) => {
    if (selectedSet.has(val)) {
      onChange(selected.filter((x) => x !== val));
    } else {
      onChange([...selected, val]);
    }
  };

  const buttonSummary = useMemo(() => {
    if (selected.length === 0) return label;
    if (selected.length === 1) {
      const match = options.find((o) => o.value === selected[0]);
      const shortLabel = match?.label || selected[0];
      return `${label}: ${shortLabel.length > 16 ? `${shortLabel.slice(0, 15)}…` : shortLabel}`;
    }
    return `${label} (${selected.length})`;
  }, [label, options, selected]);

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`h-8 px-2.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
          selected.length > 0
            ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800'
            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
        }`}
      >
        <span className="truncate max-w-[180px]">{buttonSummary}</span>
        {selected.length > 0 && (
          <span
            role="button"
            tabIndex={-1}
            onClick={(e) => {
              e.stopPropagation();
              onChange([]);
            }}
            className="p-0.5 rounded hover:bg-indigo-200/70 dark:hover:bg-indigo-900 text-indigo-600 dark:text-indigo-300"
            title={`Reset filter ${label}`}
          >
            <X className="w-3 h-3" />
          </span>
        )}
        <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute left-0 mt-1.5 w-64 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl z-50 overflow-hidden">
          <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-800/60">
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
              Filter {label} (Multi-pilih)
            </span>
            <div className="flex items-center gap-2 text-[11px] font-semibold">
              {options.length > 0 && selected.length < options.length && (
                <button
                  type="button"
                  onClick={() => onChange(options.map((o) => o.value))}
                  className="text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  Semua
                </button>
              )}
              {selected.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChange([])}
                  className="text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {options.length > 5 && (
            <div className="p-2 border-b border-slate-100 dark:border-slate-800">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="w-full h-7 pl-7 pr-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
            </div>
          )}

          <div className="max-h-56 overflow-y-auto p-1.5 space-y-0.5">
            {filteredOptions.length === 0 ? (
              <div className="py-4 text-center text-[11px] text-slate-400">
                Tidak ada pilihan
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isChecked = selectedSet.has(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => toggleValue(opt.value)}
                    className={`w-full px-2 py-1.5 rounded-lg text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isChecked
                        ? 'bg-indigo-50/90 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200 font-semibold'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                          isChecked
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'
                        }`}
                      >
                        {isChecked && <Check className="w-3 h-3" />}
                      </span>
                      <span className="truncate">{opt.label}</span>
                    </span>
                    {opt.count !== undefined && (
                      <span className="text-[10px] font-mono text-slate-400 tabular-nums shrink-0">
                        {opt.count}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export interface MultiSortFieldOption<Field extends string = string> {
  field: Field;
  label: string;
  ascLabel?: string;
  descLabel?: string;
}

interface MultiSortPopoverProps<Field extends string> {
  rules: SortRule<Field>[];
  onChange: (next: SortRule<Field>[]) => void;
  fields: MultiSortFieldOption<Field>[];
  defaultRules: SortRule<Field>[];
}

export function MultiSortPopover<Field extends string>({
  rules,
  onChange,
  fields,
  defaultRules,
}: MultiSortPopoverProps<Field>) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const fieldMap = useMemo(() => {
    const m = new Map<Field, MultiSortFieldOption<Field>>();
    for (const f of fields) m.set(f.field, f);
    return m;
  }, [fields]);

  const unusedFields = useMemo(
    () => fields.filter((f) => !rules.some((r) => r.field === f.field)),
    [fields, rules]
  );

  const isCustomSort =
    rules.length !== defaultRules.length ||
    rules.some(
      (r, idx) =>
        !defaultRules[idx] ||
        defaultRules[idx].field !== r.field ||
        defaultRules[idx].dir !== r.dir
    );

  const moveRule = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= rules.length) return;
    const next = [...rules];
    const [picked] = next.splice(idx, 1);
    next.splice(target, 0, picked);
    onChange(next);
  };

  const toggleDir = (idx: number) => {
    onChange(
      rules.map((r, i) => (i === idx ? { ...r, dir: r.dir === 'asc' ? 'desc' : 'asc' } : r))
    );
  };

  const removeRule = (idx: number) => {
    const next = rules.filter((_, i) => i !== idx);
    onChange(next.length > 0 ? next : defaultRules);
  };

  const addField = (field: Field) => {
    if (!field || rules.some((r) => r.field === field)) return;
    onChange([...rules, { field, dir: 'asc' }]);
  };

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`h-8 px-2.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
          isCustomSort || rules.length > 1
            ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800'
            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
        }`}
        title="Atur urutan bertingkat (bisa multi-kolom sekaligus)"
      >
        <ArrowUpDown className="w-3.5 h-3.5" />
        <span>Urutkan</span>
        {rules.length > 1 && (
          <span className="px-1.5 rounded-full bg-indigo-600 text-white text-[10px] font-mono tabular-nums">
            {rules.length}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 sm:left-0 sm:right-auto mt-1.5 w-72 sm:w-80 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl z-50 overflow-hidden">
          <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/60">
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
              Urutkan Bertingkat (Multi-Kolom)
            </span>
            {isCustomSort && (
              <button
                type="button"
                onClick={() => onChange(defaultRules)}
                className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            )}
          </div>

          <div className="p-2.5 space-y-1.5">
            {rules.map((r, idx) => {
              const meta = fieldMap.get(r.field);
              const dirText =
                r.dir === 'asc' ? meta?.ascLabel || 'A → Z' : meta?.descLabel || 'Z → A';
              return (
                <div
                  key={r.field}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/50 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-4 h-4 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {meta?.label || r.field}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleDir(idx)}
                      className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer"
                    >
                      {dirText}
                    </button>
                    <button
                      type="button"
                      onClick={() => moveRule(idx, -1)}
                      disabled={idx === 0}
                      className="p-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-30 hover:bg-white cursor-pointer"
                      aria-label="Naik"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveRule(idx, 1)}
                      disabled={idx === rules.length - 1}
                      className="p-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-30 hover:bg-white cursor-pointer"
                      aria-label="Turun"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    {rules.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeRule(idx)}
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        aria-label="Hapus urutan"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {unusedFields.length > 0 && (
              <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) addField(e.target.value as Field);
                  }}
                  className="flex-1 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200"
                >
                  <option value="">+ Tambah urutan kolom berikutnya...</option>
                  {unusedFields.map((f) => (
                    <option key={f.field} value={f.field}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
