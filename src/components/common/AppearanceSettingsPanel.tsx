import React, { useState, useMemo } from 'react';
import {
  THEME_PRESETS,
  THEME_MODES,
  PRIMARY_THEME_FONTS,
  EXTRA_THEME_FONTS,
  FONT_SIZE_OPTIONS,
  TABLE_DENSITY_OPTIONS,
  CHART_PALETTE_OPTIONS,
  ANIMATION_OPTIONS,
  ICON_WEIGHT_OPTIONS,
  SEASONAL_EFFECT_OPTIONS,
  detectCalendarSeasonalEffect,
  getSeasonalEffectLabel,
  ACCENT_COLORS,
  DARK_SURFACE_VARIANTS,
  normalizeFontSize,
  type ThemePresetId,
  type ThemeModeId,
  type TableDensityId,
  type ChartPaletteId,
  type IconWeightId,
  type SeasonalEffectPrefId,
} from '../../utils/appearancePreferences';

export interface AppearanceSettingsPanelProps {
  themePreset: ThemePresetId;
  onSelectPreset: (preset: ThemePresetId) => void;
  themeMode: ThemeModeId;
  onSelectMode: (mode: ThemeModeId) => void;
  themeColor: string;
  onSelectColor: (color: string) => void;
  darkVariant: string;
  onSelectDarkVariant: (variant: string) => void;
  themeFont: string;
  onSelectFont: (font: string) => void;
  themeFontSize: string;
  onSelectFontSize: (size: string) => void;
  tableDensity: TableDensityId;
  onSelectTableDensity: (density: TableDensityId) => void;
  chartPalette: ChartPaletteId;
  onSelectChartPalette: (palette: ChartPaletteId) => void;
  reducedMotion: boolean;
  onSelectReducedMotion: (reduced: boolean) => void;
  seasonalEffect?: SeasonalEffectPrefId;
  onSelectSeasonalEffect?: (effect: SeasonalEffectPrefId) => void;
  themeIconStyle: string;
  onSelectIconStyle: (style: IconWeightId) => void;
  onResetDefaults?: () => void;
}

const CHIP_BASE =
  'px-3.5 py-1.5 min-h-[34px] rounded-lg text-xs border transition-colors cursor-pointer whitespace-nowrap select-none';
const CHIP_ACTIVE =
  'bg-primary-600 text-white border-primary-600 font-semibold shadow-2xs';
const CHIP_INACTIVE =
  'bg-transparent border-slate-200 dark:border-slate-700/85 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-white/[0.06] hover:border-slate-300 dark:hover:border-slate-600 font-medium';

function SectionHeader({ label, caption }: { label: string; caption?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 mb-2">
      <span className="text-[11px] font-semibold tracking-[0.06em] uppercase text-slate-500 dark:text-slate-400 shrink-0">
        {label}
      </span>
      {caption ? (
        <span className="text-[11px] text-slate-400 dark:text-slate-400/80 truncate text-right min-w-0">
          {caption}
        </span>
      ) : null}
    </div>
  );
}

export const AppearanceSettingsPanel: React.FC<AppearanceSettingsPanelProps> = React.memo(
  ({
    themePreset,
    onSelectPreset,
    themeMode,
    onSelectMode,
    themeColor,
    onSelectColor,
    darkVariant,
    onSelectDarkVariant,
    themeFont,
    onSelectFont,
    themeFontSize,
    onSelectFontSize,
    tableDensity,
    onSelectTableDensity,
    chartPalette,
    onSelectChartPalette,
    reducedMotion,
    onSelectReducedMotion,
    seasonalEffect = 'auto',
    onSelectSeasonalEffect,
    themeIconStyle,
    onSelectIconStyle,
    onResetDefaults,
  }) => {
    const [showCustomPalette, setShowCustomPalette] = useState(false);
    const isExtraFontActive = useMemo(
      () => EXTRA_THEME_FONTS.some((f) => f.id === themeFont),
      [themeFont]
    );
    const [showExtraFonts, setShowExtraFonts] = useState(isExtraFontActive);

    const normalizedSize = normalizeFontSize(themeFontSize);
    const activePreset = useMemo(
      () => THEME_PRESETS.find((p) => p.id === themePreset) || THEME_PRESETS[0],
      [themePreset]
    );
    const activeMode = useMemo(
      () => THEME_MODES.find((m) => m.id === themeMode) || THEME_MODES[1],
      [themeMode]
    );
    const activeFont = useMemo(
      () =>
        PRIMARY_THEME_FONTS.find((f) => f.id === themeFont) ||
        EXTRA_THEME_FONTS.find((f) => f.id === themeFont) ||
        PRIMARY_THEME_FONTS[1],
      [themeFont]
    );
    const activeDensity = useMemo(
      () => TABLE_DENSITY_OPTIONS.find((d) => d.id === tableDensity) || TABLE_DENSITY_OPTIONS[1],
      [tableDensity]
    );
    const activeChart = useMemo(
      () => CHART_PALETTE_OPTIONS.find((c) => c.id === chartPalette) || CHART_PALETTE_OPTIONS[0],
      [chartPalette]
    );
    const activeMotion = useMemo(
      () => ANIMATION_OPTIONS.find((a) => a.id === reducedMotion) || ANIMATION_OPTIONS[0],
      [reducedMotion]
    );
    const activeIcon = useMemo(
      () => ICON_WEIGHT_OPTIONS.find((i) => i.id === themeIconStyle) || ICON_WEIGHT_OPTIONS[1],
      [themeIconStyle]
    );
    const activeSeasonalOption = useMemo(
      () => SEASONAL_EFFECT_OPTIONS.find((s) => s.id === seasonalEffect) || SEASONAL_EFFECT_OPTIONS[0],
      [seasonalEffect]
    );
    const seasonalCaption = useMemo(() => {
      if (seasonalEffect === 'auto') {
        const detected = detectCalendarSeasonalEffect();
        return detected
          ? `Otomatis · Aktif: ${getSeasonalEffectLabel(detected)}`
          : 'Otomatis · Normal hari ini';
      }
      return activeSeasonalOption.caption;
    }, [seasonalEffect, activeSeasonalOption]);

    const visibleFonts = showExtraFonts
      ? [...PRIMARY_THEME_FONTS, ...EXTRA_THEME_FONTS]
      : PRIMARY_THEME_FONTS;

    return (
      <div className="space-y-5">
        {/* TEMA */}
        <div>
          <SectionHeader label="Tema" caption={activePreset.caption} />
          <div className="flex flex-wrap gap-2">
            {THEME_PRESETS.map((preset) => {
              const active = themePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectPreset(preset.id)}
                  className={`${CHIP_BASE} ${active ? CHIP_ACTIVE : CHIP_INACTIVE}`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
          <div className="mt-2">
            <button
              type="button"
              onClick={() => setShowCustomPalette((prev) => !prev)}
              className="text-[11px] font-medium text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 transition-colors cursor-pointer"
            >
              {showCustomPalette
                ? 'Sembunyikan warna aksen & nuansa gelap'
                : 'Warna aksen & nuansa gelap ▾'}
            </button>
            {showCustomPalette && (
              <div className="mt-2.5 pt-2.5 border-t border-slate-200/70 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  {ACCENT_COLORS.map((c) => {
                    const selected = themeColor === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        title={c.name}
                        aria-label={`Aksen ${c.name}`}
                        aria-pressed={selected}
                        onClick={() => onSelectColor(c.id)}
                        className={`w-6 h-6 rounded-full ${c.colorClass} transition-transform cursor-pointer ${
                          selected
                            ? 'ring-2 ring-offset-2 ring-primary-500 dark:ring-offset-slate-900 scale-110'
                            : 'opacity-80 hover:opacity-100 hover:scale-105'
                        }`}
                      />
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {DARK_SURFACE_VARIANTS.map((dv) => {
                    const selected = darkVariant === dv.id;
                    return (
                      <button
                        key={dv.id}
                        type="button"
                        title={dv.desc}
                        aria-pressed={selected}
                        onClick={() => onSelectDarkVariant(dv.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] border transition-colors cursor-pointer ${
                          selected
                            ? 'border-primary-500 bg-primary-50/70 dark:bg-primary-950/40 text-primary-700 dark:text-primary-300 font-semibold'
                            : 'border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-white/20 shrink-0"
                          style={{ backgroundColor: dv.card }}
                        />
                        <span>{dv.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* MODE */}
        <div>
          <SectionHeader label="Mode" caption={activeMode.caption} />
          <div className="flex flex-wrap gap-2">
            {THEME_MODES.map((m) => {
              const active = themeMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectMode(m.id)}
                  className={`${CHIP_BASE} ${active ? CHIP_ACTIVE : CHIP_INACTIVE}`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* HURUF */}
        <div>
          <SectionHeader label="Huruf" caption={activeFont.caption} />
          <div className="flex flex-wrap gap-2">
            {visibleFonts.map((f) => {
              const active = themeFont === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectFont(f.id)}
                  className={`${CHIP_BASE} ${f.fontClass} ${active ? CHIP_ACTIVE : CHIP_INACTIVE}`}
                >
                  {f.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setShowExtraFonts((prev) => !prev)}
              className="px-2.5 py-1.5 min-h-[34px] rounded-lg text-[11px] font-medium text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 transition-colors cursor-pointer"
            >
              {showExtraFonts ? 'Ringkas' : '+ Lainnya'}
            </button>
          </div>
        </div>

        {/* UKURAN TEKS */}
        <div>
          <SectionHeader
            label="Ukuran Teks"
            caption={FONT_SIZE_OPTIONS.find((s) => s.id === normalizedSize)?.caption}
          />
          <div className="flex flex-wrap gap-2">
            {FONT_SIZE_OPTIONS.map((s) => {
              const active = normalizedSize === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectFontSize(s.id)}
                  className={`${CHIP_BASE} ${active ? CHIP_ACTIVE : CHIP_INACTIVE}`}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* KEPADATAN TABEL */}
        <div>
          <SectionHeader label="Kepadatan Tabel" caption={activeDensity.caption} />
          <div className="flex flex-wrap gap-2">
            {TABLE_DENSITY_OPTIONS.map((d) => {
              const active = tableDensity === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectTableDensity(d.id)}
                  className={`${CHIP_BASE} ${active ? CHIP_ACTIVE : CHIP_INACTIVE}`}
                >
                  {d.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* WARNA GRAFIK */}
        <div>
          <SectionHeader label="Warna Grafik" caption={activeChart.caption} />
          <div className="flex flex-wrap gap-2">
            {CHART_PALETTE_OPTIONS.map((c) => {
              const active = chartPalette === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectChartPalette(c.id)}
                  className={`${CHIP_BASE} ${active ? CHIP_ACTIVE : CHIP_INACTIVE}`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* ANIMASI */}
        <div>
          <SectionHeader label="Animasi" caption={activeMotion.caption} />
          <div className="flex flex-wrap gap-2">
            {ANIMATION_OPTIONS.map((a) => {
              const active = reducedMotion === a.id;
              return (
                <button
                  key={String(a.id)}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectReducedMotion(a.id)}
                  className={`${CHIP_BASE} ${active ? CHIP_ACTIVE : CHIP_INACTIVE}`}
                >
                  {a.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* EFEK MUSIMAN */}
        {onSelectSeasonalEffect && (
          <div>
            <SectionHeader label="Efek Musiman" caption={seasonalCaption} />
            <div className="flex flex-wrap gap-2">
              {SEASONAL_EFFECT_OPTIONS.map((opt) => {
                const active = seasonalEffect === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSelectSeasonalEffect(opt.id)}
                    className={`${CHIP_BASE} ${active ? CHIP_ACTIVE : CHIP_INACTIVE}`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            {reducedMotion && seasonalEffect !== 'off' && (
              <p className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-300/90">
                Dijeda sementara karena Animasi disetel ke Dikurangi.
              </p>
            )}
          </div>
        )}

        {/* IKON */}
        <div>
          <SectionHeader label="Ikon" caption={activeIcon.caption} />
          <div className="flex flex-wrap gap-2">
            {ICON_WEIGHT_OPTIONS.map((ic) => {
              const active = themeIconStyle === ic.id;
              return (
                <button
                  key={ic.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectIconStyle(ic.id)}
                  className={`${CHIP_BASE} ${active ? CHIP_ACTIVE : CHIP_INACTIVE}`}
                >
                  {ic.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-slate-200/70 dark:border-slate-800 pt-3 flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-400 dark:text-slate-500">
            Tersimpan khusus di perangkat ini.
          </span>
          {onResetDefaults && (
            <button
              type="button"
              onClick={onResetDefaults}
              className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 underline-offset-2 hover:underline transition-colors cursor-pointer shrink-0"
            >
              Reset bawaan
            </button>
          )}
        </div>
      </div>
    );
  }
);

AppearanceSettingsPanel.displayName = 'AppearanceSettingsPanel';
