import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export interface ResponsiveMenuPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  triggerRef: React.RefObject<HTMLElement | null>;
  title?: string;
  subtitle?: string;
  /** Desktop popover width in px (used for viewport clamping). Default: 240 (w-60). */
  desktopWidth?: number;
  /** Optional preferred horizontal alignment on desktop. Default: 'right'. */
  desktopAlign?: 'right' | 'left';
  children: React.ReactNode;
}

const MOBILE_BREAKPOINT = 640;
const VIEWPORT_MARGIN = 12;
const TRIGGER_GAP = 6;

export const ResponsiveMenuPopover: React.FC<ResponsiveMenuPopoverProps> = ({
  isOpen,
  onClose,
  triggerRef,
  title = 'Menu Lainnya',
  subtitle,
  desktopWidth = 240,
  desktopAlign = 'right',
  children,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < MOBILE_BREAKPOINT : false
  );
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    maxHeight: number;
    ready: boolean;
  }>({ top: 0, left: 0, maxHeight: 420, ready: false });

  useEffect(() => {
    if (!isOpen) return;
    const handleResize = () => {
      setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useLayoutEffect(() => {
    if (!isOpen || isMobile) return;

    const updatePosition = () => {
      const triggerEl = triggerRef.current;
      if (!triggerEl) return;

      const rect = triggerEl.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const actualWidth = Math.min(desktopWidth, vw - VIEWPORT_MARGIN * 2);
      const measuredHeight = menuRef.current?.offsetHeight || 280;

      // Preferred horizontal coordinate, strictly clamped within viewport edges
      let left =
        desktopAlign === 'right' ? rect.right - actualWidth : rect.left;
      if (left + actualWidth > vw - VIEWPORT_MARGIN) {
        left = vw - VIEWPORT_MARGIN - actualWidth;
      }
      if (left < VIEWPORT_MARGIN) {
        left = VIEWPORT_MARGIN;
      }

      // Vertical placement: prefer below trigger, auto-flip above if cramped
      const spaceBelow = vh - rect.bottom - VIEWPORT_MARGIN - TRIGGER_GAP;
      const spaceAbove = rect.top - VIEWPORT_MARGIN - TRIGGER_GAP;
      let top = rect.bottom + TRIGGER_GAP;
      let maxHeight = Math.max(180, Math.min(480, spaceBelow));

      if (spaceBelow < Math.min(measuredHeight, 260) && spaceAbove > spaceBelow) {
        maxHeight = Math.max(180, Math.min(480, spaceAbove));
        const usedHeight = Math.min(measuredHeight, maxHeight);
        top = Math.max(VIEWPORT_MARGIN, rect.top - usedHeight - TRIGGER_GAP);
      }

      setCoords({
        top: Math.round(top),
        left: Math.round(left),
        maxHeight: Math.round(maxHeight),
        ready: true,
      });
    };

    updatePosition();
    const rafId = window.requestAnimationFrame(updatePosition);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, isMobile, triggerRef, desktopWidth, desktopAlign]);

  if (!isOpen || typeof document === 'undefined') return null;

  // MOBILE (< 640px): Native Slide-Up Bottom Sheet — immune to edge clipping
  if (isMobile) {
    return createPortal(
      <div
        className="fixed inset-0 z-[135] flex items-end justify-center bg-slate-950/55 backdrop-blur-[2px] animate-in fade-in duration-150 print:hidden"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div
          ref={menuRef}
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
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                {title}
              </h3>
              {subtitle && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {subtitle}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              aria-label="Tutup menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Comfortable Native Touch List (46px rows + safe-area bottom) */}
          <div className="overflow-y-auto px-2 py-2 pb-[calc(1rem+env(safe-area-inset-bottom))] text-[13px] space-y-0.5 [&_button]:min-h-[46px] [&_button]:rounded-xl [&_button]:px-3.5 [&_button]:py-2.5 [&_button]:text-[13px] [&_button]:font-semibold [&_a]:min-h-[46px] [&_a]:rounded-xl [&_a]:px-3.5 [&_a]:py-2.5 [&_a]:text-[13px] [&_a]:font-semibold">
            {children}
          </div>
        </div>
      </div>,
      document.body
    );
  }

  // DESKTOP (>= 640px): Viewport-clamped & auto-flipping floating popover via Portal
  return createPortal(
    <div className="print:hidden">
      <div
        className="fixed inset-0 z-[125]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={menuRef}
        role="menu"
        style={{
          position: 'fixed',
          top: coords.top,
          left: coords.left,
          width: desktopWidth,
          maxHeight: coords.maxHeight,
          visibility: coords.ready ? 'visible' : 'hidden',
        }}
        className="z-[130] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1.5 text-xs animate-in fade-in zoom-in-95 duration-100"
      >
        {children}
      </div>
    </div>,
    document.body
  );
};
