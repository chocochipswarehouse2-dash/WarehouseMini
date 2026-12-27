import React, { useEffect, useState } from 'react';
import {
  resolveActiveSeasonalEffect,
  type SeasonalEffectPrefId,
  type ActiveSeasonalEffectId,
} from '../../utils/appearancePreferences';

interface SeasonalEffectLayerProps {
  pref: SeasonalEffectPrefId;
  reducedMotion?: boolean;
}

interface ParticleSpec {
  id: number;
  leftPct: number;
  size: number;
  durationSec: number;
  delaySec: number;
  swayPx: number;
  opacity: number;
  variant: 0 | 1 | 2;
  desktopOnly?: boolean;
}

// Deterministic specs so re-renders never jump particles
const PARTICLES: ParticleSpec[] = [
  { id: 0, leftPct: 4, size: 10, durationSec: 15, delaySec: -2, swayPx: 22, opacity: 0.44, variant: 0 },
  { id: 1, leftPct: 11, size: 5, durationSec: 19, delaySec: -8, swayPx: -18, opacity: 0.34, variant: 1, desktopOnly: true },
  { id: 2, leftPct: 18, size: 8, durationSec: 16, delaySec: -11, swayPx: 26, opacity: 0.4, variant: 2 },
  { id: 3, leftPct: 26, size: 6, durationSec: 21, delaySec: -4, swayPx: -20, opacity: 0.3, variant: 1, desktopOnly: true },
  { id: 4, leftPct: 34, size: 11, durationSec: 17, delaySec: -14, swayPx: 18, opacity: 0.42, variant: 0 },
  { id: 5, leftPct: 42, size: 5, durationSec: 20, delaySec: -6, swayPx: -24, opacity: 0.28, variant: 2, desktopOnly: true },
  { id: 6, leftPct: 49, size: 9, durationSec: 14, delaySec: -9, swayPx: 16, opacity: 0.36, variant: 1 },
  { id: 7, leftPct: 57, size: 6, durationSec: 18, delaySec: -1, swayPx: -18, opacity: 0.34, variant: 0, desktopOnly: true },
  { id: 8, leftPct: 64, size: 10, durationSec: 22, delaySec: -15, swayPx: 24, opacity: 0.42, variant: 2 },
  { id: 9, leftPct: 71, size: 5, durationSec: 16, delaySec: -7, swayPx: -16, opacity: 0.32, variant: 1, desktopOnly: true },
  { id: 10, leftPct: 78, size: 11, durationSec: 18, delaySec: -3, swayPx: 20, opacity: 0.44, variant: 0 },
  { id: 11, leftPct: 85, size: 6, durationSec: 20, delaySec: -12, swayPx: -22, opacity: 0.32, variant: 2 },
  { id: 12, leftPct: 92, size: 9, durationSec: 15, delaySec: -5, swayPx: 16, opacity: 0.4, variant: 1 },
  { id: 13, leftPct: 22, size: 7, durationSec: 23, delaySec: -17, swayPx: 14, opacity: 0.28, variant: 0, desktopOnly: true },
  { id: 14, leftPct: 53, size: 8, durationSec: 19, delaySec: -13, swayPx: -15, opacity: 0.32, variant: 2, desktopOnly: true },
  { id: 15, leftPct: 96, size: 6, durationSec: 17, delaySec: -10, swayPx: -18, opacity: 0.36, variant: 1 },
];

const SnowflakeIcon: React.FC<{ size: number }> = ({ size }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9L4.9 19.1"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
  </svg>
);

const FourPointStar: React.FC<{ size: number; className?: string }> = ({ size, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12 1.5l2.2 7.3 7.3 2.2-7.3 2.2L12 20.5l-2.2-7.3-7.3-2.2 7.3-2.2L12 1.5z" />
  </svg>
);

const SakuraPetal: React.FC<{ size: number }> = ({ size }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 2C8.5 5 5 10.2 5 14.8 5 19.2 8.2 22 12 20c3.8 2 7-0.8 7-5.2C19 10.2 15.5 5 12 2z" />
  </svg>
);

const ImlekCornerOrnaments: React.FC = () => (
  <div className="hidden sm:flex items-start gap-2.5 fixed top-11 right-5 z-[25] pointer-events-none select-none opacity-65 print:hidden">
    <div className="wms-seasonal-swing origin-top" style={{ animationDuration: '5.5s' }}>
      <svg width="26" height="58" viewBox="0 0 26 58" fill="none" aria-hidden="true">
        <line x1="13" y1="0" x2="13" y2="11" stroke="#c59436" strokeWidth="1.2" />
        <rect x="9" y="11" width="8" height="3" rx="1" fill="#d4a03a" />
        <ellipse cx="13" cy="25" rx="10" ry="12" fill="#c93636" fillOpacity="0.88" />
        <ellipse cx="13" cy="25" rx="5.5" ry="12" stroke="#e5b858" strokeOpacity="0.55" strokeWidth="0.9" />
        <rect x="9" y="36" width="8" height="3" rx="1" fill="#d4a03a" />
        <line x1="13" y1="39" x2="13" y2="52" stroke="#c93636" strokeWidth="1.4" strokeLinecap="round" />
        <circle cx="13" cy="53" r="1.6" fill="#d4a03a" />
      </svg>
    </div>
    <div className="wms-seasonal-swing origin-top" style={{ animationDuration: '6.8s', animationDelay: '-2.1s' }}>
      <svg width="20" height="44" viewBox="0 0 26 58" fill="none" aria-hidden="true">
        <line x1="13" y1="0" x2="13" y2="16" stroke="#c59436" strokeWidth="1.2" />
        <rect x="9" y="16" width="8" height="3" rx="1" fill="#d4a03a" />
        <ellipse cx="13" cy="29" rx="9" ry="10.5" fill="#d14242" fillOpacity="0.82" />
        <ellipse cx="13" cy="29" rx="4.8" ry="10.5" stroke="#e5b858" strokeOpacity="0.5" strokeWidth="0.9" />
        <rect x="9" y="39" width="8" height="2.6" rx="1" fill="#d4a03a" />
        <line x1="13" y1="41.6" x2="13" y2="52" stroke="#c93636" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    </div>
  </div>
);

const RamadanCornerOrnaments: React.FC = () => (
  <div className="hidden sm:flex items-start gap-2 fixed top-11 right-5 z-[25] pointer-events-none select-none opacity-65 print:hidden">
    <div className="wms-seasonal-swing origin-top" style={{ animationDuration: '6.4s' }}>
      <svg width="24" height="54" viewBox="0 0 24 54" fill="none" aria-hidden="true">
        <line x1="12" y1="0" x2="12" y2="18" stroke="#c89d3c" strokeWidth="1" strokeDasharray="2 2" />
        <path
          d="M14.8 19.5a8 8 0 1 0 3.7 13.8 6.5 6.5 0 1 1-3.7-13.8z"
          fill="#d4a644"
          fillOpacity="0.9"
        />
      </svg>
    </div>
    <div className="wms-seasonal-swing origin-top" style={{ animationDuration: '5.2s', animationDelay: '-1.6s' }}>
      <svg width="16" height="40" viewBox="0 0 16 40" fill="none" aria-hidden="true">
        <line x1="8" y1="0" x2="8" y2="22" stroke="#c89d3c" strokeWidth="1" />
        <path d="M8 21l1.8 4.2 4.2 1.8-4.2 1.8L8 33l-1.8-4.2L2 27l4.2-1.8L8 21z" fill="#d4a644" />
      </svg>
    </div>
  </div>
);

const ChristmasCornerSparkle: React.FC = () => (
  <div className="hidden sm:flex items-start gap-1.5 fixed top-12 right-5 z-[25] pointer-events-none select-none print:hidden">
    <FourPointStar
      size={14}
      className="wms-seasonal-twinkle text-amber-400/70 dark:text-amber-200/70"
    />
    <span className="mt-2.5">
      <FourPointStar
        size={9}
        className="wms-seasonal-twinkle text-sky-400/55 dark:text-slate-200/60"
      />
    </span>
  </div>
);

function renderParticleContent(effect: ActiveSeasonalEffectId, spec: ParticleSpec) {
  switch (effect) {
    case 'christmas':
      if (spec.variant === 0) {
        return (
          <span className="wms-snow-crystal inline-flex">
            <SnowflakeIcon size={spec.size + 3} />
          </span>
        );
      }
      return (
        <span
          className="wms-snow-dot block rounded-full"
          style={{ width: spec.size * 0.65, height: spec.size * 0.65 }}
        />
      );
    case 'imlek':
      if (spec.variant === 0) {
        return (
          <span className="text-amber-500/75 dark:text-amber-300/75 inline-flex">
            <FourPointStar size={spec.size} />
          </span>
        );
      }
      return (
        <span
          className="block rounded-full bg-rose-500/55 dark:bg-rose-400/50"
          style={{ width: spec.size * 0.72, height: spec.size * 0.46 }}
        />
      );
    case 'ramadan':
      return (
        <span className="text-amber-500/65 dark:text-amber-200/65 inline-flex">
          <FourPointStar size={spec.size} />
        </span>
      );
    case 'independence':
      return (
        <span
          className={`block rounded-[1px] ${
            spec.variant === 1
              ? 'bg-slate-200/90 dark:bg-white/75 border border-slate-300/60 dark:border-white/30'
              : 'bg-rose-600/60 dark:bg-rose-500/65'
          }`}
          style={{ width: spec.size * 0.45, height: spec.size * 1.15 }}
        />
      );
    case 'sakura':
      return (
        <span
          className={`inline-flex ${
            spec.variant === 0
              ? 'text-rose-300/80 dark:text-rose-200/60'
              : 'text-pink-300/75 dark:text-pink-200/55'
          }`}
        >
          <SakuraPetal size={spec.size + 2} />
        </span>
      );
  }
}

export const SeasonalEffectLayer: React.FC<SeasonalEffectLayerProps> = React.memo(
  ({ pref, reducedMotion = false }) => {
    const [systemReduced, setSystemReduced] = useState<boolean>(() => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    });
    const [isPageHidden, setIsPageHidden] = useState<boolean>(() =>
      typeof document !== 'undefined' ? document.hidden : false
    );

    useEffect(() => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      const onChange = (e: MediaQueryListEvent) => setSystemReduced(e.matches);
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', onChange);
        return () => mq.removeEventListener('change', onChange);
      }
      return undefined;
    }, []);

    useEffect(() => {
      if (typeof document === 'undefined') return;
      const onVis = () => setIsPageHidden(document.hidden);
      document.addEventListener('visibilitychange', onVis);
      return () => document.removeEventListener('visibilitychange', onVis);
    }, []);

    const activeEffect = resolveActiveSeasonalEffect(pref);
    if (!activeEffect || reducedMotion || systemReduced) {
      return null;
    }

    return (
      <div
        aria-hidden="true"
        data-seasonal-active={activeEffect}
        className={`wms-seasonal-layer fixed inset-0 z-[25] pointer-events-none overflow-hidden select-none print:hidden ${
          isPageHidden ? 'wms-seasonal-paused' : ''
        }`}
      >
        {activeEffect === 'imlek' && <ImlekCornerOrnaments />}
        {activeEffect === 'ramadan' && <RamadanCornerOrnaments />}
        {activeEffect === 'christmas' && <ChristmasCornerSparkle />}

        {PARTICLES.map((p) => {
          const driftStyle = {
            left: `${p.leftPct}%`,
            opacity: p.opacity,
            animationDuration: `${p.durationSec}s`,
            animationDelay: `${p.delaySec}s`,
            ['--wms-sway' as string]: `${p.swayPx}px`,
          } as React.CSSProperties;

          return (
            <span
              key={p.id}
              style={driftStyle}
              className={`wms-seasonal-particle absolute -top-6 will-change-transform ${
                p.desktopOnly ? 'hidden md:inline-flex' : 'inline-flex'
              }`}
            >
              {renderParticleContent(activeEffect, p)}
            </span>
          );
        })}
      </div>
    );
  }
);

SeasonalEffectLayer.displayName = 'SeasonalEffectLayer';
