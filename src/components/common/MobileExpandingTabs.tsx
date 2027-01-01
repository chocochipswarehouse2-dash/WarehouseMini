import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface ExpandingTabItem<T extends string = string> {
  id: T;
  label: string;
  shortLabel?: string;
  desktopLabel?: string;
  xlLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string | number | null;
  badgeVariant?: 'default' | 'amber';
  badgeDot?: boolean;
  /** Optional custom pill background class when active (e.g. marketplace brand color). */
  activePillClassName?: string;
  /** Optional custom active text color class when activePillClassName is set. */
  activeTextClassName?: string;
  /** Legacy alias kept for compatibility. */
  activeClassName?: string;
  inactiveClassName?: string;
  buttonId?: string;
  isComingSoon?: boolean;
}

interface MobileExpandingTabsProps<T extends string = string> {
  items: ExpandingTabItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
  ariaLabel?: string;
  /** 'pill' = high-contrast sliding pill (dark in light mode, pearl in dark mode); 'lens' = light elevated lens. */
  variant?: 'pill' | 'lens';
  /** Expand only active tab label on mobile (< 640px), always full labels on desktop (>= 640px). */
  expandOnMobile?: boolean;
  /** Allow grabbing the active pill and dragging smoothly across tabs. */
  draggable?: boolean;
  /** Stretch tabs evenly across container width (best for 2-4 tabs). */
  fullWidth?: boolean;
  containerClassName?: string;
  trackClassName?: string;
}

/**
 * Unified Frosted Capsule Sliding-Pill & Mobile Expanding Tab Bar (v2.52.0).
 * - Standardized tab design across all WMS modules.
 * - Compositor-only sliding pill (180ms cubic-bezier), zero forced reflows, zero 3D flip jank.
 * - Mobile (< 640px): crisp 11px-11.5px typography with truncation safety & non-clipping badges.
 * - Desktop (>= 640px): full labels with crisp sliding pill behind active tab.
 */
export function MobileExpandingTabs<T extends string = string>({
  items,
  activeId,
  onChange,
  ariaLabel = 'Tab Navigasi',
  variant = 'pill',
  expandOnMobile = true,
  draggable = true,
  fullWidth = false,
  containerClassName = '',
  trackClassName = '',
}: MobileExpandingTabsProps<T>) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [pillRect, setPillRect] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  // Drag-to-scrub state
  const dragStateRef = useRef<{
    pointerId: number | null;
    startX: number;
    startPillLeft: number;
    pillWidth: number;
    hasMoved: boolean;
  }>({
    pointerId: null,
    startX: 0,
    startPillLeft: 0,
    pillWidth: 0,
    hasMoved: false,
  });
  const [isDragging, setIsDragging] = useState(false);
  const [dragLeft, setDragLeft] = useState<number | null>(null);
  const [dragHoverId, setDragHoverId] = useState<T | null>(null);

  const effectiveId = isDragging && dragHoverId ? dragHoverId : activeId;
  const activeItem = items.find((i) => i.id === effectiveId) || items[0];

  const measureActivePill = useCallback(() => {
    const inner = innerRef.current;
    const btn = btnRefs.current[activeId];
    if (!inner || !btn) return;
    const left = btn.offsetLeft;
    const width = btn.offsetWidth;
    if (width <= 0) return;
    setPillRect((prev) => {
      if (prev.ready && Math.abs(prev.left - left) < 0.5 && Math.abs(prev.width - width) < 0.5) {
        return prev;
      }
      return { left, width, ready: true };
    });
  }, [activeId]);

  // Measure immediately on activeId/items change (no heavy layout loops)
  useLayoutEffect(() => {
    measureActivePill();
    const raf = requestAnimationFrame(measureActivePill);
    const t1 = window.setTimeout(measureActivePill, 180);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t1);
    };
  }, [measureActivePill, items.length]);

  // Observe container resize only (avoids per-frame layout thrash)
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined' || !innerRef.current) return;
    const ro = new ResizeObserver(() => measureActivePill());
    ro.observe(innerRef.current);
    return () => ro.disconnect();
  }, [measureActivePill]);

  // Auto-center active tab smoothly on narrow mobile viewports when horizontally scrollable
  useEffect(() => {
    const btn = btnRefs.current[activeId];
    const scrollEl = scrollRef.current;
    if (!btn || !scrollEl || typeof window === 'undefined' || window.innerWidth >= 640) return;
    if (scrollEl.scrollWidth <= scrollEl.clientWidth + 4) return;
    const targetScrollLeft = btn.offsetLeft - (scrollEl.clientWidth - btn.offsetWidth) / 2;
    scrollEl.scrollTo({ left: Math.max(0, targetScrollLeft), behavior: 'smooth' });
  }, [activeId]);

  const findTabIdAtX = useCallback(
    (centerX: number): T | null => {
      let bestId: T | null = null;
      let bestDist = Infinity;
      for (const tab of items) {
        const el = btnRefs.current[tab.id];
        if (!el) continue;
        const tabCenter = el.offsetLeft + el.offsetWidth / 2;
        const dist = Math.abs(centerX - tabCenter);
        if (dist < bestDist) {
          bestDist = dist;
          bestId = tab.id;
        }
      }
      return bestId;
    },
    [items]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggable || e.button > 0) return;
    const inner = innerRef.current;
    const scrollEl = scrollRef.current;
    const activeBtn = btnRefs.current[activeId];
    if (!inner || !activeBtn) return;

    const innerRect = inner.getBoundingClientRect();
    const pointerLocalX = e.clientX - innerRect.left;
    const isScrollable = scrollEl ? scrollEl.scrollWidth > scrollEl.clientWidth + 6 : false;
    const startedOnActive =
      pointerLocalX >= activeBtn.offsetLeft - 4 &&
      pointerLocalX <= activeBtn.offsetLeft + activeBtn.offsetWidth + 4;

    if (isScrollable && !startedOnActive) return;

    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startPillLeft: activeBtn.offsetLeft,
      pillWidth: activeBtn.offsetWidth,
      hasMoved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (st.pointerId !== e.pointerId) return;
    const inner = innerRef.current;
    if (!inner) return;

    const deltaX = e.clientX - st.startX;
    if (!st.hasMoved) {
      if (Math.abs(deltaX) < 8) return;
      st.hasMoved = true;
      setIsDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }

    const maxLeft = Math.max(0, inner.scrollWidth - st.pillWidth);
    const nextLeft = Math.min(Math.max(0, st.startPillLeft + deltaX), maxLeft);
    setDragLeft(nextLeft);

    const hovered = findTabIdAtX(nextLeft + st.pillWidth / 2);
    if (hovered) {
      setDragHoverId((prev) => (prev === hovered ? prev : hovered));
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>, commit: boolean) => {
    const st = dragStateRef.current;
    if (st.pointerId !== e.pointerId) return;
    const wasDragging = st.hasMoved;
    st.pointerId = null;
    st.hasMoved = false;

    if (wasDragging) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
      const targetId = commit ? dragHoverId : null;
      setIsDragging(false);
      setDragLeft(null);
      setDragHoverId(null);
      if (targetId && targetId !== activeId) {
        onChange(targetId);
      }
    }
  };

  const customPillBg = activeItem?.activePillClassName || activeItem?.activeClassName || '';
  const pillSurfaceClass = customPillBg
    ? `${customPillBg} border border-white/20 shadow-xs`
    : variant === 'lens'
    ? 'wms-liquid-glass-lens'
    : 'wms-liquid-glass-pill';

  const currentLeft = isDragging && dragLeft !== null ? dragLeft : pillRect.left;
  const currentWidth = isDragging ? dragStateRef.current.pillWidth || pillRect.width : pillRect.width;

  return (
    <div className={`${fullWidth ? 'w-full' : 'max-w-full'} ${containerClassName}`}>
      <div
        ref={scrollRef}
        className={`wms-liquid-glass-track rounded-full p-1 overflow-x-auto no-scrollbar ${
          fullWidth ? 'w-full' : 'inline-flex max-w-full'
        } ${trackClassName}`}
      >
        <div
          ref={innerRef}
          role="tablist"
          aria-label={ariaLabel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => finishDrag(e, true)}
          onPointerCancel={(e) => finishDrag(e, false)}
          className={`relative flex items-center gap-0.5 sm:gap-1 select-none ${
            fullWidth ? 'w-full' : 'w-max'
          } ${isDragging ? 'cursor-grabbing touch-none' : ''}`}
        >
          {/* Compositor-Only Sliding Pill */}
          {pillRect.ready && currentWidth > 0 && (
            <div
              aria-hidden="true"
              style={{
                width: `${currentWidth}px`,
                transform: `translate3d(${currentLeft}px, 0, 0)${isDragging ? ' scale(1.02)' : ''}`,
                transition: isDragging
                  ? 'transform 32ms linear'
                  : 'transform 180ms cubic-bezier(0.2, 0.9, 0.3, 1), width 180ms cubic-bezier(0.2, 0.9, 0.3, 1)',
              }}
              className="pointer-events-none absolute top-0 bottom-0 left-0 z-0 will-change-transform"
            >
              <div
                data-dragging={isDragging ? 'true' : 'false'}
                className={`w-full h-full rounded-full ${pillSurfaceClass}`}
              />
            </div>
          )}

          {items.map((tab) => {
            const Icon = tab.icon;
            const isActive = tab.id === activeId;
            const isHighlighted = tab.id === effectiveId;
            const mobileLabel = tab.shortLabel || tab.label;
            const desktopLabel = tab.desktopLabel || tab.label;
            const xlLabel = tab.xlLabel;
            const hasBadge =
              tab.badge !== undefined && tab.badge !== null && tab.badge !== '' && tab.badge !== 0;

            const activeTextClass = tab.activeTextClassName
              ? tab.activeTextClassName
              : customPillBg
              ? 'text-white'
              : variant === 'lens'
              ? 'text-slate-900 dark:text-white'
              : 'text-white dark:text-slate-950';

            const inactiveTextClass =
              tab.inactiveClassName ||
              'text-slate-600 dark:text-slate-300/85 hover:text-slate-950 dark:hover:text-white';

            const showMobileLabel = !expandOnMobile || isActive;

            return (
              <button
                key={tab.id}
                ref={(el) => {
                  btnRefs.current[tab.id] = el;
                }}
                id={tab.buttonId}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={tab.label}
                title={tab.label}
                onClick={() => {
                  if (isDragging) return;
                  if (tab.id !== activeId) onChange(tab.id);
                }}
                className={`relative z-10 flex items-center justify-center min-h-[36px] sm:min-h-[36px] rounded-full font-bold text-[11px] sm:text-[12.5px] leading-none whitespace-nowrap cursor-pointer transition-colors duration-150 active:scale-[0.97] ${
                  fullWidth
                    ? showMobileLabel
                      ? 'flex-[1.5] sm:flex-1 min-w-0'
                      : 'flex-1 min-w-[40px] sm:min-w-0'
                    : 'shrink-0 min-w-[40px] sm:min-w-0'
                } ${
                  isHighlighted
                    ? `px-2.5 sm:px-3.5 py-1.5 ${activeTextClass}`
                    : `${expandOnMobile ? 'px-2 sm:px-3' : 'px-2.5 sm:px-3'} py-1.5 ${inactiveTextClass}`
                }`}
              >
                <span className="relative flex items-center justify-center shrink-0">
                  <Icon className="w-[15px] h-[15px] sm:w-4 sm:h-4 shrink-0" />
                  {/* Compact inline indicator for collapsed mobile tabs — positioned safely inside button bounds so overflow-x-auto never clips */}
                  {expandOnMobile && !isActive && hasBadge && (
                    <span className="sm:hidden ml-1 px-1 py-0.5 min-w-[15px] rounded-full bg-rose-500 text-white text-[9px] leading-none font-bold font-mono tabular-nums">
                      {tab.badge}
                    </span>
                  )}
                  {expandOnMobile && !isActive && !hasBadge && tab.badgeDot && (
                    <span className="sm:hidden ml-1 w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                  )}
                </span>

                {/* Label: always visible on desktop (>= 640px); on mobile shown when active or !expandOnMobile */}
                <span
                  className={`${
                    showMobileLabel ? 'inline-flex ml-1.5' : 'hidden sm:inline-flex sm:ml-1.5'
                  } items-center gap-1 min-w-0`}
                >
                  <span className="sm:hidden truncate max-w-[126px]">{mobileLabel}</span>
                  {xlLabel ? (
                    <>
                      <span className="hidden sm:inline xl:hidden">{desktopLabel}</span>
                      <span className="hidden xl:inline">{xlLabel}</span>
                    </>
                  ) : (
                    <span className="hidden sm:inline">{desktopLabel}</span>
                  )}
                  {hasBadge && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[9.5px] leading-none font-bold shrink-0 ${
                        typeof tab.badge === 'number' ? 'font-mono tabular-nums' : 'font-sans'
                      } ${
                        isHighlighted
                          ? variant === 'lens' && !customPillBg
                            ? 'bg-slate-900/10 text-slate-900 dark:bg-white/20 dark:text-white'
                            : 'bg-white/22 text-current dark:bg-slate-950/15'
                          : tab.badgeVariant === 'amber'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                          : 'bg-slate-900/10 text-slate-700 dark:bg-white/12 dark:text-slate-200'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                  {!hasBadge && tab.badgeDot && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                  )}
                  {tab.isComingSoon && (
                    <span
                      className={`text-[9px] leading-none px-1.5 py-0.5 rounded-full font-mono font-bold shrink-0 ${
                        isHighlighted
                          ? 'bg-white/25 text-current'
                          : 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300'
                      }`}
                    >
                      Soon
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
