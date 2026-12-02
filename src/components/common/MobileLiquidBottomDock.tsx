import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LayoutGrid } from 'lucide-react';

export interface MobileDockTabItem {
  id: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeCount?: string | null;
  showAlertDot?: boolean;
}

interface MobileLiquidBottomDockProps {
  tabs: MobileDockTabItem[];
  activePage: string;
  isMobileOpen: boolean;
  isCurrentPageInLauncherOnly: boolean;
  activeLauncherIcon?: React.ComponentType<{ className?: string }> | null;
  activeLauncherLabel?: string;
  menuBadgeCount?: string | null;
  showMenuDot?: boolean;
  onSelectTab: (id: string) => void;
  onToggleMenu: () => void;
}

/**
 * Floating Liquid Glass Mobile Bottom Dock (< 1024px)
 * Inspired by iOS/glassmorphism tactile bottom navigation:
 * - Left: Floating frosted glass capsule housing 4 expanding quick tabs + draggable 3D liquid glass lens.
 * - Active tab smoothly expands to show icon + label; inactive tabs sit as compact icons.
 * - Press & drag thumb across the glass capsule to scrub the liquid lens smoothly across icons.
 * - Right: Detached circular floating Liquid Glass Orb for "Semua Menu" App Launcher (with notification badge).
 */
export const MobileLiquidBottomDock: React.FC<MobileLiquidBottomDockProps> = ({
  tabs,
  activePage,
  isMobileOpen,
  isCurrentPageInLauncherOnly,
  activeLauncherIcon: ActiveLauncherIcon,
  activeLauncherLabel,
  menuBadgeCount,
  showMenuDot,
  onSelectTab,
  onToggleMenu,
}) => {
  const barRef = useRef<HTMLDivElement | null>(null);
  const flipRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const activeDockTabId = !isMobileOpen && !isCurrentPageInLauncherOnly ? activePage : null;
  const isMenuOrbActive = isMobileOpen || isCurrentPageInLauncherOnly;

  const [lensRect, setLensRect] = useState<{ left: number; width: number; visible: boolean }>({
    left: 0,
    width: 0,
    visible: false,
  });

  // Directional tactile landing nudge & 3D flip
  const prevIdxRef = useRef<number>(
    activeDockTabId ? tabs.findIndex((t) => t.id === activeDockTabId) : -1
  );
  const [motionTick, setMotionTick] = useState<{ dir: 'left' | 'right' | null; key: number }>({
    dir: null,
    key: 0,
  });

  // Thumb-drag liquid lens scrub state
  const dragRef = useRef<{
    pointerId: number | null;
    startX: number;
    startLensLeft: number;
    lensWidth: number;
    hasMoved: boolean;
  }>({
    pointerId: null,
    startX: 0,
    startLensLeft: 0,
    lensWidth: 0,
    hasMoved: false,
  });
  const [isDragging, setIsDragging] = useState(false);
  const [dragLeft, setDragLeft] = useState<number | null>(null);
  const [dragHoverId, setDragHoverId] = useState<string | null>(null);

  const effectiveTabId = isDragging && dragHoverId ? dragHoverId : activeDockTabId;

  const measureLens = useCallback(() => {
    if (!activeDockTabId) {
      setLensRect((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    const btn = btnRefs.current[activeDockTabId];
    if (!btn) return;
    const left = btn.offsetLeft;
    const width = btn.offsetWidth;
    if (width <= 0) return;
    setLensRect((prev) => {
      if (
        prev.visible &&
        Math.abs(prev.left - left) < 0.5 &&
        Math.abs(prev.width - width) < 0.5
      ) {
        return prev;
      }
      return { left, width, visible: true };
    });
  }, [activeDockTabId]);

  useLayoutEffect(() => {
    measureLens();
    let raf1 = 0;
    let raf2 = 0;
    raf1 = requestAnimationFrame(() => {
      measureLens();
      raf2 = requestAnimationFrame(measureLens);
    });
    const t1 = window.setTimeout(measureLens, 130);
    const t2 = window.setTimeout(measureLens, 320);
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [measureLens, tabs.length]);

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measureLens());
    if (trackRef.current) ro.observe(trackRef.current);
    tabs.forEach((t) => {
      const el = btnRefs.current[t.id];
      if (el) ro.observe(el);
    });
    return () => ro.disconnect();
  }, [tabs, measureLens]);

  useEffect(() => {
    const nextIdx = activeDockTabId ? tabs.findIndex((t) => t.id === activeDockTabId) : -1;
    const prevIdx = prevIdxRef.current;
    if (prevIdx !== -1 && nextIdx !== -1 && nextIdx !== prevIdx) {
      const dir: 'left' | 'right' = nextIdx > prevIdx ? 'right' : 'left';
      setMotionTick((prev) => ({ dir, key: prev.key + 1 }));

      const barEl = barRef.current;
      if (barEl) {
        barEl.classList.remove('wms-animate-nudge-right', 'wms-animate-nudge-left');
        void barEl.offsetWidth;
        barEl.classList.add(dir === 'right' ? 'wms-animate-nudge-right' : 'wms-animate-nudge-left');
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
    prevIdxRef.current = nextIdx;
  }, [activeDockTabId, tabs]);

  const findNearestTab = useCallback(
    (centerX: number): string | null => {
      let bestId: string | null = null;
      let bestDist = Infinity;
      for (const tab of tabs) {
        const el = btnRefs.current[tab.id];
        if (!el) continue;
        const c = el.offsetLeft + el.offsetWidth / 2;
        const d = Math.abs(centerX - c);
        if (d < bestDist) {
          bestDist = d;
          bestId = tab.id;
        }
      }
      return bestId;
    },
    [tabs]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button > 0) return;
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const activeBtn = activeDockTabId ? btnRefs.current[activeDockTabId] : null;
    const fallbackWidth = Math.max(54, rect.width / Math.max(tabs.length, 1));
    const lensWidth = activeBtn ? activeBtn.offsetWidth : fallbackWidth;
    const startLensLeft = activeBtn
      ? activeBtn.offsetLeft
      : Math.min(Math.max(0, localX - lensWidth / 2), Math.max(0, rect.width - lensWidth));

    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startLensLeft,
      lensWidth,
      hasMoved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (st.pointerId !== e.pointerId) return;
    const track = trackRef.current;
    if (!track) return;

    const dx = e.clientX - st.startX;
    if (!st.hasMoved) {
      if (Math.abs(dx) < 7) return;
      st.hasMoved = true;
      setIsDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }

    const trackWidth = track.clientWidth;
    const maxLeft = Math.max(0, trackWidth - st.lensWidth);
    const nextLeft = Math.min(Math.max(0, st.startLensLeft + dx), maxLeft);
    setDragLeft(nextLeft);

    const hovered = findNearestTab(nextLeft + st.lensWidth / 2);
    if (hovered) {
      setDragHoverId((prev) => (prev === hovered ? prev : hovered));
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>, commit: boolean) => {
    const st = dragRef.current;
    if (st.pointerId !== e.pointerId) return;
    const moved = st.hasMoved;
    st.pointerId = null;
    st.hasMoved = false;

    if (moved) {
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
      if (targetId) {
        onSelectTab(targetId);
      }
    }
  };

  const currentLeft = isDragging && dragLeft !== null ? dragLeft : lensRect.left;
  const currentWidth = isDragging ? dragRef.current.lensWidth || lensRect.width : lensRect.width;
  const showLens = (lensRect.visible || isDragging) && currentWidth > 0;

  const OrbIcon = !isMobileOpen && isCurrentPageInLauncherOnly && ActiveLauncherIcon
    ? ActiveLauncherIcon
    : LayoutGrid;

  return (
    <nav
      aria-label="Navigasi Utama Aplikasi"
      className="fixed bottom-0 left-0 right-0 z-40 lg:hidden print:hidden px-3 pt-1 pb-[calc(0.65rem+env(safe-area-inset-bottom))] pointer-events-none"
    >
      <div className="max-w-[440px] mx-auto flex items-center justify-center gap-2.5 pointer-events-auto">
        {/* LEFT: Floating Liquid Glass Expanding Capsule (4 Quick Tabs + Draggable Liquid Lens) */}
        <div
          ref={barRef}
          className="flex-1 min-w-0 h-[56px] p-1.5 rounded-full wms-liquid-glass-bar"
        >
          <div
            ref={trackRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={(e) => finishDrag(e, true)}
            onPointerCancel={(e) => finishDrag(e, false)}
            className={`relative flex items-center justify-between w-full h-full select-none ${
              isDragging ? 'cursor-grabbing touch-none' : 'touch-pan-y'
            }`}
          >
            {/* 3D Sliding Liquid Glass Lens */}
            {showLens && (
              <div
                aria-hidden="true"
                style={{
                  width: `${currentWidth}px`,
                  transform: `translate3d(${currentLeft}px, 0, 0)${isDragging ? ' scale(1.06)' : ''}`,
                  transition: isDragging
                    ? 'transform 40ms linear, width 180ms ease-out'
                    : 'transform 340ms cubic-bezier(0.26, 1.14, 0.36, 1), width 300ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                className="pointer-events-none absolute top-0 bottom-0 left-0 z-0 will-change-transform"
              >
                <div
                  ref={flipRef}
                  data-dragging={isDragging ? 'true' : 'false'}
                  className="w-full h-full rounded-full wms-liquid-glass-lens"
                />
              </div>
            )}

            {tabs.map((item) => {
              const Icon = item.icon;
              const isActive = activeDockTabId === item.id;
              const isHighlighted = effectiveTabId === item.id;

              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    btnRefs.current[item.id] = el;
                  }}
                  type="button"
                  aria-label={item.label}
                  aria-current={isActive ? 'page' : undefined}
                  title={item.label}
                  onClick={() => {
                    if (isDragging) return;
                    onSelectTab(item.id);
                  }}
                  className={`relative z-10 flex items-center justify-center h-full min-w-[44px] rounded-full cursor-pointer transition-[flex-grow,color,padding,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none active:scale-[0.94] ${
                    isActive
                      ? 'flex-[1.95] px-3.5 text-slate-950 dark:text-white'
                      : isHighlighted
                      ? 'flex-1 px-2 text-slate-950 dark:text-white'
                      : 'flex-1 px-2 text-slate-600/90 dark:text-slate-300/80'
                  }`}
                >
                  <span className="relative flex items-center justify-center shrink-0">
                    <Icon
                      key={isActive ? `dock-ic-${motionTick.key}` : 'dock-ic-idle'}
                      className={`w-[20px] h-[20px] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                        isActive ? 'wms-animate-icon-land' : isHighlighted ? 'scale-[1.1]' : 'scale-100'
                      }`}
                    />
                    {item.badgeCount && (
                      <span className="absolute -top-1.5 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-black font-mono tabular-nums flex items-center justify-center shadow-xs ring-2 ring-white/90 dark:ring-[#262b34]">
                        {item.badgeCount}
                      </span>
                    )}
                    {!item.badgeCount && item.showAlertDot && (
                      <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white/90 dark:ring-[#262b34]" />
                    )}
                  </span>

                  <span
                    className={`grid transition-[grid-template-columns,opacity,margin] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                      isActive
                        ? 'grid-cols-[1fr] opacity-100 ml-2'
                        : 'grid-cols-[0fr] opacity-0 ml-0'
                    }`}
                  >
                    <span className="overflow-hidden whitespace-nowrap text-xs font-extrabold tracking-tight">
                      {item.shortLabel}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* RIGHT: Detached Circular Liquid Glass Orb (Semua Menu / App Launcher) */}
        <button
          type="button"
          onClick={onToggleMenu}
          aria-expanded={isMobileOpen}
          aria-label={activeLauncherLabel ? `Menu (${activeLauncherLabel})` : 'Buka Semua Menu Aplikasi'}
          title={activeLauncherLabel ? `Menu • ${activeLauncherLabel}` : 'Semua Menu'}
          className={`relative shrink-0 w-[56px] h-[56px] rounded-full flex items-center justify-center cursor-pointer select-none transition-[transform,background-color,color,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none active:scale-[0.92] ${
            isMenuOrbActive
              ? 'wms-liquid-glass-pill text-white dark:text-slate-950'
              : 'wms-liquid-glass-orb text-slate-800 dark:text-slate-100'
          }`}
        >
          <OrbIcon
            className={`w-[21px] h-[21px] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
              isMobileOpen ? 'rotate-45 scale-105' : isMenuOrbActive ? 'scale-105' : 'scale-100'
            }`}
          />
          {menuBadgeCount ? (
            <span className="absolute -top-0.5 -right-0.5 min-w-[20px] h-[20px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-black font-mono tabular-nums flex items-center justify-center shadow-md ring-2 ring-white dark:ring-[#1f232b]">
              {menuBadgeCount}
            </span>
          ) : showMenuDot ? (
            <span className="absolute top-0.5 right-0.5 w-3 h-3 rounded-full bg-rose-500 shadow-xs ring-2 ring-white dark:ring-[#1f232b]" />
          ) : null}
        </button>
      </div>
    </nav>
  );
};
