import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface ResponsiveSelectOption {
  value: string;
  label: string;
  /** Optional short label rendered inside the closed trigger button (e.g. concise mobile text). */
  shortLabel?: string;
  /** Optional monospace code badge (e.g. SOP-INB-01). */
  code?: string;
  /** Optional secondary line rendered inside the picker list. */
  description?: string;
  /** Optional metadata pill text on the right (e.g. "6 Langkah"). */
  meta?: string;
  /** Optional section group heading inside the picker list. */
  group?: string;
  disabled?: boolean;
}

export interface ResponsiveSelectProps {
  options: ResponsiveSelectOption[];
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  /** Header title shown on the mobile slide-up bottom sheet. */
  title?: string;
  subtitle?: string;
  placeholder?: string;
  /** Enable search input. Defaults to true when options.length >= 6. */
  searchable?: boolean;
  searchPlaceholder?: string;
  icon?: React.ReactNode;
  /** Trigger sizing preset. */
  size?: 'xs' | 'sm' | 'md';
  /** Extra classes for the trigger wrapper/button. */
  className?: string;
  /** Desktop floating popover width in px. Default: 300. */
  desktopWidth?: number;
  desktopAlign?: 'left' | 'right';
  disabled?: boolean;
  /** Show the selected option's code badge inside the trigger button. */
  showCodeInTrigger?: boolean;
  /** Highlight trigger subtly when value differs from defaultValue (e.g. active filter). */
  defaultValue?: string;
  /** Render as a compact icon+label filter chip on mobile if true. */
  compactTrigger?: boolean;
}

const MOBILE_BREAKPOINT = 640;
const VIEWPORT_MARGIN = 12;
const TRIGGER_GAP = 6;

export const ResponsiveSelect: React.FC<ResponsiveSelectProps> = ({
  options,
  value,
  onChange,
  ariaLabel,
  title,
  subtitle,
  placeholder = 'Pilih opsi...',
  searchable,
  searchPlaceholder = 'Cari pilihan...',
  icon,
  size = 'sm',
  className = '',
  desktopWidth = 300,
  desktopAlign = 'left',
  disabled = false,
  showCodeInTrigger = false,
  defaultValue,
  compactTrigger = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < MOBILE_BREAKPOINT : false
  );
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    ready: boolean;
  }>({ top: 0, left: 0, width: desktopWidth, maxHeight: 380, ready: false });

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const selectedOption = useMemo(
    () => options.find((o) => o.value === value) || null,
    [options, value]
  );

  const isFiltered = defaultValue !== undefined && value !== defaultValue;
  const shouldSearch = searchable ?? options.length >= 6;

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      return;
    }
    const handleResize = () => setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
    handleResize();
    window.addEventListener('resize', handleResize);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKey);
    };
  }, [isOpen]);

  // Auto-focus search only on desktop (avoid jarring keyboard popup on mobile sheet open)
  useEffect(() => {
    if (isOpen && shouldSearch && !isMobile) {
      const t = window.setTimeout(() => searchInputRef.current?.focus(), 40);
      return () => window.clearTimeout(t);
    }
  }, [isOpen, shouldSearch, isMobile]);

  useLayoutEffect(() => {
    if (!isOpen || isMobile) return;

    const updatePosition = () => {
      const triggerEl = triggerRef.current;
      if (!triggerEl) return;
      const rect = triggerEl.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const width = Math.min(Math.max(desktopWidth, rect.width), vw - VIEWPORT_MARGIN * 2);

      let left = desktopAlign === 'right' ? rect.right - width : rect.left;
      if (left + width > vw - VIEWPORT_MARGIN) left = vw - VIEWPORT_MARGIN - width;
      if (left < VIEWPORT_MARGIN) left = VIEWPORT_MARGIN;

      const spaceBelow = vh - rect.bottom - VIEWPORT_MARGIN - TRIGGER_GAP;
      const spaceAbove = rect.top - VIEWPORT_MARGIN - TRIGGER_GAP;
      let top = rect.bottom + TRIGGER_GAP;
      let maxHeight = Math.max(180, Math.min(420, spaceBelow));

      if (spaceBelow < 240 && spaceAbove > spaceBelow) {
        maxHeight = Math.max(180, Math.min(420, spaceAbove));
        const estimated = Math.min(panelRef.current?.offsetHeight || 280, maxHeight);
        top = Math.max(VIEWPORT_MARGIN, rect.top - estimated - TRIGGER_GAP);
      }

      setCoords({
        top: Math.round(top),
        left: Math.round(left),
        width: Math.round(width),
        maxHeight: Math.round(maxHeight),
        ready: true,
      });
    };

    updatePosition();
    const raf = window.requestAnimationFrame(updatePosition);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, isMobile, desktopWidth, desktopAlign]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => {
      return (
        o.label.toLowerCase().includes(q) ||
        (o.code && o.code.toLowerCase().includes(q)) ||
        (o.description && o.description.toLowerCase().includes(q)) ||
        (o.group && o.group.toLowerCase().includes(q)) ||
        o.value.toLowerCase().includes(q)
      );
    });
  }, [options, query]);

  const groupedSections = useMemo(() => {
    const hasGroups = filteredOptions.some((o) => Boolean(o.group));
    if (!hasGroups) return [{ group: '', items: filteredOptions }];
    const map = new Map<string, ResponsiveSelectOption[]>();
    for (const opt of filteredOptions) {
      const g = opt.group || 'Lainnya';
      const arr = map.get(g) || [];
      arr.push(opt);
      map.set(g, arr);
    }
    return Array.from(map.entries()).map(([group, items]) => ({ group, items }));
  }, [filteredOptions]);

  const sizeClass =
    size === 'xs'
      ? 'h-8 px-2.5 text-[11px] rounded-lg'
      : size === 'md'
      ? 'h-10 px-3 text-xs rounded-xl'
      : 'h-9 px-3 text-xs rounded-xl';

  const triggerText = selectedOption
    ? selectedOption.shortLabel || selectedOption.label
    : placeholder;

  const handleSelect = (val: string) => {
    onChange(val);
    setIsOpen(false);
  };

  const renderOptionsList = (mobile: boolean) => (
    <div
      className={
        mobile
          ? 'flex-1 overflow-y-auto px-3 py-2 pb-[calc(1rem+env(safe-area-inset-bottom))] space-y-3'
          : 'overflow-y-auto p-1.5 space-y-2'
      }
    >
      {filteredOptions.length === 0 ? (
        <div className="py-8 px-4 text-center text-xs text-slate-400 dark:text-slate-500">
          Tidak ada pilihan yang cocok untuk &ldquo;{query}&rdquo;.
        </div>
      ) : (
        groupedSections.map((sec) => (
          <div key={sec.group || '__all__'} className={mobile ? 'space-y-1' : 'space-y-0.5'}>
            {sec.group && (
              <div
                className={
                  mobile
                    ? 'px-2 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500'
                    : 'px-2.5 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500'
                }
              >
                {sec.group}
              </div>
            )}
            {sec.items.map((opt) => {
              const active = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={active}
                  disabled={opt.disabled}
                  onClick={() => handleSelect(opt.value)}
                  className={`w-full text-left flex items-start justify-between gap-2.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    mobile
                      ? 'min-h-[50px] px-3.5 py-3 rounded-2xl border'
                      : 'px-2.5 py-2 rounded-lg'
                  } ${
                    active
                      ? mobile
                        ? 'bg-indigo-50/90 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-950 dark:text-indigo-100'
                        : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold'
                      : mobile
                      ? 'bg-slate-50/70 dark:bg-slate-800/50 border-slate-200/70 dark:border-slate-700/60 text-slate-800 dark:text-slate-100 active:bg-slate-100 dark:active:bg-slate-800'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {opt.code && (
                        <span
                          className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                            active
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-200/90 dark:bg-slate-700 text-slate-800 dark:text-slate-100'
                          }`}
                        >
                          {opt.code}
                        </span>
                      )}
                      {opt.meta && (
                        <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                          {opt.meta}
                        </span>
                      )}
                    </div>
                    <div
                      className={
                        mobile
                          ? `text-[13px] leading-snug ${active ? 'font-bold' : 'font-semibold'}`
                          : `text-xs leading-snug ${active ? 'font-bold' : 'font-medium'}`
                      }
                    >
                      {opt.label}
                    </div>
                    {opt.description && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug line-clamp-2">
                        {opt.description}
                      </p>
                    )}
                  </div>
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                      active
                        ? 'bg-indigo-600 text-white'
                        : mobile
                        ? 'border border-slate-300 dark:border-slate-600'
                        : 'opacity-0'
                    }`}
                  >
                    {active && <Check className="w-3 h-3 stroke-[3]" />}
                  </span>
                </button>
              );
            })}
          </div>
        ))
      )}
    </div>
  );

  const renderSearchBar = (mobile: boolean) =>
    shouldSearch ? (
      <div
        className={
          mobile
            ? 'px-3 pt-2.5 pb-1 shrink-0'
            : 'p-2 border-b border-slate-100 dark:border-slate-800 shrink-0'
        }
      >
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            className={`w-full pl-8 pr-8 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 ${
              mobile ? 'h-10 rounded-xl text-[13px]' : 'h-8 rounded-lg text-xs'
            }`}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Hapus pencarian"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    ) : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => !disabled && setIsOpen((v) => !v)}
        className={`inline-flex items-center justify-between gap-2 border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed min-w-0 ${sizeClass} ${
          isFiltered
            ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-200 font-bold'
            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold'
        } ${compactTrigger ? 'max-w-full' : ''} ${className}`}
      >
        <span className="flex items-center gap-1.5 min-w-0 flex-1">
          {icon && <span className="shrink-0 text-slate-400 dark:text-slate-400">{icon}</span>}
          {showCodeInTrigger && selectedOption?.code && (
            <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shrink-0">
              {selectedOption.code}
            </span>
          )}
          <span
            className={`truncate text-left ${
              !selectedOption ? 'text-slate-400 dark:text-slate-500 font-normal' : ''
            }`}
          >
            {triggerText}
          </span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 text-slate-400 transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-indigo-500' : ''
          }`}
        />
      </button>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          isMobile ? (
            <div
              className="fixed inset-0 z-[140] flex items-end justify-center bg-slate-950/55 backdrop-blur-[2px] animate-in fade-in duration-150 print:hidden"
              onClick={() => setIsOpen(false)}
              role="dialog"
              aria-modal="true"
              aria-label={title || ariaLabel}
            >
              <div
                ref={panelRef}
                onClick={(e) => e.stopPropagation()}
                className="w-full bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 rounded-t-3xl shadow-2xl max-h-[82dvh] flex flex-col overflow-hidden animate-in slide-in-from-bottom-6 duration-200"
              >
                {/* Grab Handle */}
                <div className="flex justify-center pt-2.5 pb-1 shrink-0">
                  <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
                </div>
                {/* Sheet Header */}
                <div className="flex items-center justify-between gap-3 px-4 pt-1 pb-2.5 border-b border-slate-100 dark:border-slate-800 shrink-0">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {title || ariaLabel}
                    </h3>
                    {subtitle && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {subtitle}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    aria-label="Tutup pilihan"
                    className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {renderSearchBar(true)}
                {renderOptionsList(true)}
              </div>
            </div>
          ) : (
            <div className="print:hidden">
              <div
                className="fixed inset-0 z-[135]"
                onClick={() => setIsOpen(false)}
                aria-hidden="true"
              />
              <div
                ref={panelRef}
                role="listbox"
                aria-label={title || ariaLabel}
                style={{
                  position: 'fixed',
                  top: coords.top,
                  left: coords.left,
                  width: coords.width,
                  maxHeight: coords.maxHeight,
                  visibility: coords.ready ? 'visible' : 'hidden',
                }}
                className="z-[140] flex flex-col overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl animate-in fade-in zoom-in-95 duration-100"
              >
                {renderSearchBar(false)}
                {renderOptionsList(false)}
              </div>
            </div>
          ),
          document.body
        )}
    </>
  );
};

export default ResponsiveSelect;
