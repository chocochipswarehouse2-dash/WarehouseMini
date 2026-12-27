import React, { useEffect, useCallback } from 'react';
import { X } from 'lucide-react';
import { AppearanceSettingsPanel } from './common/AppearanceSettingsPanel';
import {
  DARK_SURFACE_VARIANTS,
  THEME_PRESETS,
  inferThemePreset,
  type ThemePresetId,
  type ThemeModeId,
  type TableDensityId,
  type ChartPaletteId,
  type IconWeightId,
  type SeasonalEffectPrefId,
} from '../utils/appearancePreferences';

export const DARK_MODE_VARIANTS = DARK_SURFACE_VARIANTS;

interface ThemePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  darkMode: boolean;
  setDarkMode?: (dark: boolean) => void;
  onToggleDarkMode?: () => void;
  darkVariant?: string;
  setDarkVariant?: (variant: string) => void;
  themeColor: string;
  setThemeColor: (color: string) => void;
  themeFont?: string;
  setThemeFont?: (font: string) => void;
  themeFontSize?: string;
  setThemeFontSize?: (size: string) => void;
  themeIconStyle?: string;
  setThemeIconStyle?: (style: string) => void;
  themePreset?: ThemePresetId;
  setThemePreset?: (preset: ThemePresetId) => void;
  themeMode?: ThemeModeId;
  setThemeMode?: (mode: ThemeModeId) => void;
  tableDensity?: TableDensityId;
  setTableDensity?: (density: TableDensityId) => void;
  chartPalette?: ChartPaletteId;
  setChartPalette?: (palette: ChartPaletteId) => void;
  reducedMotion?: boolean;
  setReducedMotion?: (reduced: boolean) => void;
  seasonalEffect?: SeasonalEffectPrefId;
  setSeasonalEffect?: (effect: SeasonalEffectPrefId) => void;
  onResetAppearance?: () => void;
}

export const ThemePickerModal: React.FC<ThemePickerModalProps> = ({
  isOpen,
  onClose,
  darkMode,
  setDarkMode,
  onToggleDarkMode = () => {},
  darkVariant = 'soft',
  setDarkVariant = () => {},
  themeColor,
  setThemeColor,
  themeFont = 'sans',
  setThemeFont = () => {},
  themeFontSize = 'normal',
  setThemeFontSize = () => {},
  themeIconStyle = 'regular',
  setThemeIconStyle = () => {},
  themePreset,
  setThemePreset,
  themeMode,
  setThemeMode,
  tableDensity = 'normal',
  setTableDensity,
  chartPalette = 'normal',
  setChartPalette,
  reducedMotion = false,
  setReducedMotion,
  seasonalEffect = 'auto',
  setSeasonalEffect,
  onResetAppearance,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const resolvedPreset = themePreset || inferThemePreset(null, themeColor, darkVariant);
  const resolvedMode: ThemeModeId = themeMode || (darkMode ? 'dark' : 'light');

  const handleSelectPreset = useCallback(
    (presetId: ThemePresetId) => {
      const def = THEME_PRESETS.find((p) => p.id === presetId);
      if (setThemePreset) setThemePreset(presetId);
      if (def) {
        setThemeColor(def.color);
        setDarkVariant(def.darkVariant);
      }
    },
    [setThemePreset, setThemeColor, setDarkVariant]
  );

  const handleSelectMode = useCallback(
    (mode: ThemeModeId) => {
      if (setThemeMode) {
        setThemeMode(mode);
        return;
      }
      const nextDark =
        mode === 'dark'
          ? true
          : mode === 'light'
          ? false
          : typeof window !== 'undefined' &&
            window.matchMedia('(prefers-color-scheme: dark)').matches;
      if (setDarkMode) setDarkMode(nextDark);
      else if (nextDark !== darkMode) onToggleDarkMode();
    },
    [setThemeMode, setDarkMode, darkMode, onToggleDarkMode]
  );

  const handleSelectDarkVariant = useCallback(
    (variant: string) => {
      setDarkVariant(variant);
      if (!darkMode) {
        handleSelectMode('dark');
      }
    },
    [setDarkVariant, darkMode, handleSelectMode]
  );

  const handleSelectIconStyle = useCallback(
    (style: IconWeightId) => {
      document.documentElement.setAttribute('data-theme-icon', style);
      try {
        localStorage.setItem('wms_theme_icon', style);
      } catch {}
      setThemeIconStyle(style);
    },
    [setThemeIconStyle]
  );

  const handleSelectTableDensity = useCallback(
    (density: TableDensityId) => {
      if (setTableDensity) setTableDensity(density);
    },
    [setTableDensity]
  );

  const handleSelectChartPalette = useCallback(
    (palette: ChartPaletteId) => {
      if (setChartPalette) setChartPalette(palette);
    },
    [setChartPalette]
  );

  const handleSelectReducedMotion = useCallback(
    (reduced: boolean) => {
      if (setReducedMotion) setReducedMotion(reduced);
    },
    [setReducedMotion]
  );

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="theme-picker-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[400px] max-h-[88vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 shadow-xl"
      >
        <div className="shrink-0 flex items-center justify-between px-5 pt-4 pb-3 border-b border-slate-200/70 dark:border-slate-800">
          <h3
            id="theme-picker-title"
            className="text-sm font-bold text-slate-900 dark:text-slate-100"
          >
            Tampilan
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan tampilan"
            className="p-1.5 -mr-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <AppearanceSettingsPanel
            themePreset={resolvedPreset}
            onSelectPreset={handleSelectPreset}
            themeMode={resolvedMode}
            onSelectMode={handleSelectMode}
            themeColor={themeColor}
            onSelectColor={setThemeColor}
            darkVariant={darkVariant}
            onSelectDarkVariant={handleSelectDarkVariant}
            themeFont={themeFont}
            onSelectFont={setThemeFont}
            themeFontSize={themeFontSize}
            onSelectFontSize={setThemeFontSize}
            tableDensity={tableDensity}
            onSelectTableDensity={handleSelectTableDensity}
            chartPalette={chartPalette}
            onSelectChartPalette={handleSelectChartPalette}
            reducedMotion={reducedMotion}
            onSelectReducedMotion={handleSelectReducedMotion}
            seasonalEffect={seasonalEffect}
            onSelectSeasonalEffect={setSeasonalEffect}
            themeIconStyle={themeIconStyle}
            onSelectIconStyle={handleSelectIconStyle}
            onResetDefaults={onResetAppearance}
          />
        </div>
      </div>
    </div>
  );
};
