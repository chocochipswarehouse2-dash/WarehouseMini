import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface ExpandingTabItem<T extends string = string> {
  id: T;
  label: string;
  shortLabel?: string;
  desktopLabel?: string;
  xlLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string | number | null;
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
  /** 'pill' = high-contrast sliding pill (dark in light mode, pearl in dark mode); 'lens' = frosted 3D liquid glass lens. */
  variant?: 'pill' | 'lens';
  /** Expand only active tab label on mobile (< 640px), always full labels on desktop (>= 640px). */
  expandOnMobile?: boolean;
  /** Allow grabbing the active pill/lens and dragging smoothly across tabs. */
  draggable?: boolean;
  /** Stretch tabs evenly across container width (best for 3-4 tabs). */
  fullWidth?: boolean;
  containerClassName?: string;
  trackClassName?: string;
}

/**
 * Liquid Glass Sliding-Pill & Mobile Expanding Tab Bar.
 * - Frosted glass capsule track with crisp specular rim.
 * - GPU-accelerated sliding pill / 3D frosted liquid lens with live text colour switching.
 * - Interactive drag-to-scrub: grab the active pill & slide across icons to switch tabs smoothly.
 * - Tactile landing micro-nudge & subtle 3D glass flip + icon spring settle.
 * - Mobile (< 640px): compact icons for inactive tabs, smoothly expanding label for active tab.
 * - Desktop (>= 640px): full web labels with silky sliding pill behind active tab.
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
  const outerRef = useRef<HTMLDivElement | null>(null);
  const flipRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [pillRect, setPillRect] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  // Direction & tactile micro-animation trigger
  const prevIndexRef = useRef<number>(items.findIndex((i) => i.id === activeId));
  const [motionTick, setMotionTick] = useState<{ dir: 'left' | 'right' | null; key: number }>({
    dir: null,
    key: 0,
  });

  // Drag-to-scrub liquid lens state
  const dragStateRef = useRef<{
    pointerId: number | null;
    startX: number;
    startPillLeft: number;
    pillWidth: number;
    hasMoved: boolean;
    startedOnActive: boolean;
  }>({
    pointerId: null,
    startX: 0,
    startPillLeft: 0,
    pillWidth: 0,
    hasMoved: false,
    startedOnActive: false,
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

  // Measure immediately on activeId/items change + during mobile expand transition
  useLayoutEffect(() => {
    measureActivePill();
    let raf1 = 0;
    let raf2 = 0;
    raf1 = requestAnimationFrame(() => {
      measureActivePill();
      raf2 = requestAnimationFrame(measureActivePill);
    });
    const t1 = window.setTimeout(measureActivePill, 140);
    const t2 = window.setTimeout(measureActivePill, 320);
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [measureActivePill, items.length]);

  // ResizeObserver keeps the sliding pill pixel-locked as mobile labels expand or window resizes
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      measureActivePill();
    });
    if (innerRef.current) ro.observe(innerRef.current);
    items.forEach((tab) => {
      const el = btnRefs.current[tab.id];
      if (el) ro.observe(el);
    });
    return () => ro.disconnect();
  }, [items, measureActivePill]);

  // Trigger subtle directional bar nudge + 3D lens flip cleanly without remounting DOM
  useEffect(() => {
    const nextIdx = items.findIndex((i) => i.id === activeId);
    const prevIdx = prevIndexRef.current;
    if (prevIdx !== -1 && nextIdx !== -1 && nextIdx !== prevIdx) {
      const dir: 'left' | 'right' = nextIdx > prevIdx ? 'right' : 'left';
      setMotionTick((prev) => ({ dir, key: prev.key + 1 }));

      const outerEl = outerRef.current;
      if (outerEl) {
        outerEl.classList.remove('wms-animate-nudge-right', 'wms-animate-nudge-left');
        void outerEl.offsetWidth;
        outerEl.classList.add(dir === 'right' ? 'wms-animate-nudge-right' : 'wms-animate-nudge-left');
      }
      const flipEl = flipRef.current;
      if (flipEl) {
        flipEl.classList.remove('wms-animate-lens-flip-right', 'wms-animate-lens-flip-left');
        void flipEl.offsetWidth;
        flipEl.classList.add(
          dir === 'right' ? 'wms-animate-lens-flip-right' : 'wms-animate-lens-flip-left'
        );
      }
    }
    prevIndexRef.current = nextIdx;
  }, [activeId, items]);

  // Auto-center active tab smoothly on narrow mobile viewports
  useEffect(() => {
    const btn = btnRefs.current[activeId];
    if (!btn || typeof window === 'undefined' || window.innerWidth >= 640) return;
    try {
      btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    } catch {
      // ignore older browsers
    }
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

    // On horizontally scrollable strips, require grabbing the active pill so normal swipe-scroll stays smooth.
    if (isScrollable && !startedOnActive) return;

    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startPillLeft: activeBtn.offsetLeft,
      pillWidth: activeBtn.offsetWidth,
      hasMoved: false,
      startedOnActive,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (st.pointerId !== e.pointerId) return;
    const inner = innerRef.current;
    if (!inner) return;

    const deltaX = e.clientX - st.startX;
    if (!st.hasMoved) {
      if (Math.abs(deltaX) < 7) return;
      st.hasMoved = true;
      setIsDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore if unsupported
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
    ? `${customPillBg} border border-white/25 shadow-[0_6px_18px_-4px_rgba(15,23,42,0.38),inset_0_1px_0.5px_rgba(255,255,255,0.32)]`
    : variant === 'lens'
    ? 'wms-liquid-glass-lens'
    : 'wms-liquid-glass-pill';

  const currentLeft = isDragging && dragLeft !== null ? dragLeft : pillRect.left;
  const currentWidth = isDragging ? dragStateRef.current.pillWidth || pillRect.width : pillRect.width;

  return (
    <div
      ref={outerRef}
      className={`${fullWidth ? 'w-full' : 'max-w-full'} ${containerClassName}`}
    >
      <div
        ref={scrollRef}
        className={`wms-liquid-glass-track rounded-full p-1 overflow-x-auto no-scrollbar scroll-smooth ${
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
          {/* GPU Sliding Pill / 3D Liquid Glass Lens */}
          {pillRect.ready && currentWidth > 0 && (
            <div
              aria-hidden="true"
              style={{
                width: `${currentWidth}px`,
                transform: `translate3d(${currentLeft}px, 0, 0)${isDragging ? ' scale(1.045)' : ''}`,
                transition: isDragging
                  ? 'transform 45ms linear, width 180ms ease-out'
                  : 'transform 340ms cubic-bezier(0.26, 1.12, 0.36, 1), width 300ms cubic-bezier(0.22, 1, 0.36, 1), background-color 220ms ease',
              }}
              className="pointer-events-none absolute top-0 bottom-0 left-0 z-0 will-change-transform"
            >
              <div
                ref={flipRef}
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
                className={`relative z-10 flex items-center justify-center min-h-[38px] sm:min-h-[36px] min-w-[44px] sm:min-w-0 rounded-full font-bold text-xs sm:text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-[color,padding,transform] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none active:scale-[0.96] ${
                  fullWidth ? 'flex-1' : ''
                } ${
                  isHighlighted
                    ? `px-3.5 sm:px-4 py-1.5 ${activeTextClass}`
                    : `${expandOnMobile ? 'px-2.5 sm:px-3.5' : 'px-3 sm:px-3.5'} py-1.5 ${inactiveTextClass}`
                }`}
              >
                <span className="relative flex items-center justify-center shrink-0">
                  <Icon
                    key={isActive ? `ic-${motionTick.key}` : 'ic-idle'}
                    className={`w-4 h-4 shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                      isActive ? 'wms-animate-icon-land' : isHighlighted ? 'scale-[1.06]' : 'scale-100'
                    }`}
                  />
                  {expandOnMobile && hasBadge && !isActive && (
                    <span className="sm:hidden absolute -top-1.5 -right-2 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-black font-mono tabular-nums flex items-center justify-center ring-2 ring-white/90 dark:ring-[#242830]">
                      {tab.badge}
                    </span>
                  )}
                  {expandOnMobile && !hasBadge && tab.badgeDot && !isActive && (
                    <span className="sm:hidden absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-amber-500 ring-2 ring-white/90 dark:ring-[#242830]" />
                  )}
                </span>

                {/* Expanding label on mobile (< 640px), always visible on desktop (>= 640px) */}
                <span
                  className={`grid transition-[grid-template-columns,opacity,margin] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none sm:grid-cols-[1fr] sm:opacity-100 sm:ml-2 ${
                    !expandOnMobile || isActive
                      ? 'grid-cols-[1fr] opacity-100 ml-1.5'
                      : 'grid-cols-[0fr] opacity-0 ml-0'
                  }`}
                >
                  <span className="overflow-hidden flex items-center gap-1.5">
                    <span className="sm:hidden">{mobileLabel}</span>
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
                        className={`px-1.5 py-0.2 rounded-full text-[10px] font-black font-mono tabular-nums transition-colors duration-200 ${
                          isHighlighted
                            ? variant === 'lens' && !customPillBg
                              ? 'bg-slate-900/12 text-slate-900 dark:bg-white/20 dark:text-white'
                              : 'bg-white/22 text-current dark:bg-slate-950/15'
                            : 'bg-slate-900/10 text-slate-700 dark:bg-white/12 dark:text-slate-200'
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                    {!hasBadge && tab.badgeDot && (
                      <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                    )}
                    {tab.isComingSoon && (
                      <span
                        className={`text-[9px] px-1.5 py-0.2 rounded-full font-mono font-bold ${
                          isHighlighted
                            ? 'bg-white/25 text-current'
                            : 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300'
                        }`}
                      >
                        Soon
                      </span>
                    )}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
