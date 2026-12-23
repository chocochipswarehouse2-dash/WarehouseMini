import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Info, X } from 'lucide-react';

export interface PageInfoButtonProps {
  title?: string;
  children: React.ReactNode;
  ariaLabel?: string;
  className?: string;
}

interface PopoverCoords {
  top?: number;
  bottom?: number;
  left: number;
}

export const PageInfoButton: React.FC<PageInfoButtonProps> = ({
  title,
  children,
  ariaLabel,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<PopoverCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const updatePosition = () => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const maxWidth = Math.min(360, window.innerWidth - 24);
    const idealLeft = rect.left;
    const clampedLeft = Math.max(12, Math.min(idealLeft, window.innerWidth - maxWidth - 12));
    const spaceBelow = window.innerHeight - rect.bottom;
    const flipUp = spaceBelow < 160 && rect.top > spaceBelow;

    if (flipUp) {
      setCoords({
        bottom: Math.max(12, window.innerHeight - rect.top + 8),
        left: clampedLeft,
      });
    } else {
      setCoords({
        top: Math.max(12, rect.bottom + 8),
        left: clampedLeft,
      });
    }
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleScrollOrResize = () => {
      setOpen(false);
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [open]);

  const label = ariaLabel || title || 'Informasi halaman';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        title={label}
        aria-label={label}
        aria-expanded={open}
        className={`w-6 h-6 rounded-full inline-flex items-center justify-center text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0 ${
          open ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60' : ''
        } ${className}`}
      >
        <Info className="w-3.5 h-3.5" />
      </button>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={label}
            style={{
              position: 'fixed',
              top: coords.top,
              bottom: coords.bottom,
              left: coords.left,
              width: 'min(360px, calc(100vw - 24px))',
            }}
            onClick={(e) => e.stopPropagation()}
            className="z-[140] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl p-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed animate-in fade-in zoom-in-95 duration-150"
          >
            {title && (
              <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                  <span>{title}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Tutup info"
                  className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            <div className="space-y-1">{children}</div>
          </div>,
          document.body
        )}
    </>
  );
};
