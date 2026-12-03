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
 * Floating Mobile Bottom Dock (< 1024px)
 * - Lightweight frosted capsule housing 4 quick tabs + smooth compositor-only sliding pill.
 * - Zero forced reflows, zero 3D flip jank, crisp anti-overlap typography across all font themes.
 * - Right detached circular orb for "Semua Menu" App Launcher.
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
  const trackRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const activeDockTabId = !isMobileOpen && !isCurrentPageInLauncherOnly ? activePage : null;
  const isMenuOrbActive = isMobileOpen || isCurrentPageInLauncherOnly;

  const [lensRect, setLensRect] = useState<{ left: number; width: number; visible: boolean }>({
    left: 0,
    width: 0,
    visible: false,
  });

  // Thumb-drag scrub state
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
    const raf = requestAnimationFrame(measureLens);
    const t1 = window.setTimeout(measureLens, 190);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t1);
    };
  }, [measureLens, tabs.length]);

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined' || !trackRef.current) return;
    const ro = new ResizeObserver(() => measureLens());
    ro.observe(trackRef.current);
    return () => ro.disconnect();
  }, [measureLens]);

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
    const fallbackWidth = Math.max(52, rect.width / Math.max(tabs.length, 1));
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
      if (Math.abs(dx) < 8) return;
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

  const OrbIcon =
    !isMobileOpen && isCurrentPageInLauncherOnly && ActiveLauncherIcon
      ? ActiveLauncherIcon
      : LayoutGrid;

  return (
    <nav
      aria-label="Navigasi Utama Aplikasi"
      className="fixed bottom-0 left-0 right-0 z-40 lg:hidden print:hidden px-3 pt-1 pb-[calc(0.55rem+env(safe-area-inset-bottom))] pointer-events-none"
    >
      <div className="max-w-[430px] mx-auto flex items-center justify-center gap-2 pointer-events-auto">
        {/* LEFT: Floating Capsule (4 Quick Tabs + Smooth Sliding Pill) */}
        <div className="flex-1 min-w-0 h-[52px] p-1 rounded-full wms-liquid-glass-bar">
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
            {/* Compositor-Only Sliding Pill */}
            {showLens && (
              <div
                aria-hidden="true"
                style={{
                  width: `${currentWidth}px`,
                  transform: `translate3d(${currentLeft}px, 0, 0)${isDragging ? ' scale(1.03)' : ''}`,
                  transition: isDragging
                    ? 'transform 32ms linear'
                    : 'transform 180ms cubic-bezier(0.2, 0.9, 0.3, 1), width 180ms cubic-bezier(0.2, 0.9, 0.3, 1)',
                }}
                className="pointer-events-none absolute top-0 bottom-0 left-0 z-0 will-change-transform"
              >
                <div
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
                  className={`relative z-10 flex items-center justify-center h-full min-w-[40px] rounded-full cursor-pointer transition-colors duration-150 active:scale-[0.96] ${
                    isActive
                      ? 'flex-[1.9] px-2.5 text-slate-950 dark:text-white'
                      : isHighlighted
                      ? 'flex-1 px-1.5 text-slate-950 dark:text-white'
                      : 'flex-1 px-1.5 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <span className="relative flex items-center justify-center shrink-0">
                    <Icon
                      className={`w-[19px] h-[19px] transition-transform duration-150 ${
                        isActive ? 'scale-[1.04]' : 'scale-100'
                      }`}
                    />
                    {item.badgeCount && (
                      <span className="absolute -top-1.5 -right-2 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold font-mono tabular-nums flex items-center justify-center ring-2 ring-white dark:ring-[#262b34]">
                        {item.badgeCount}
                      </span>
                    )}
                    {!item.badgeCount && item.showAlertDot && (
                      <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-[#262b34]" />
                    )}
                  </span>

                  {isActive && (
                    <span className="ml-1.5 text-[11px] leading-none font-bold tracking-tight whitespace-nowrap truncate max-w-[78px]">
                      {item.shortLabel}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* RIGHT: Detached Circular Orb (Semua Menu / App Launcher) */}
        <button
          type="button"
          onClick={onToggleMenu}
          aria-expanded={isMobileOpen}
          aria-label={activeLauncherLabel ? `Menu (${activeLauncherLabel})` : 'Buka Semua Menu Aplikasi'}
          title={activeLauncherLabel ? `Menu • ${activeLauncherLabel}` : 'Semua Menu'}
          className={`relative shrink-0 w-[52px] h-[52px] rounded-full flex items-center justify-center cursor-pointer select-none transition-transform duration-150 active:scale-[0.94] ${
            isMenuOrbActive
              ? 'wms-liquid-glass-pill text-white dark:text-slate-950'
              : 'wms-liquid-glass-orb text-slate-800 dark:text-slate-100'
          }`}
        >
          <OrbIcon
            className={`w-[20px] h-[20px] transition-transform duration-150 ${
              isMobileOpen ? 'rotate-45' : ''
            }`}
          />
          {menuBadgeCount ? (
            <span className="absolute -top-0.5 -right-0.5 min-w-[19px] h-[19px] px-1 rounded-full bg-rose-500 text-white text-[9.5px] font-bold font-mono tabular-nums flex items-center justify-center shadow-sm ring-2 ring-white dark:ring-[#1f232b]">
              {menuBadgeCount}
            </span>
          ) : showMenuDot ? (
            <span className="absolute top-0.5 right-0.5 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-white dark:ring-[#1f232b]" />
          ) : null}
        </button>
      </div>
    </nav>
  );
};
