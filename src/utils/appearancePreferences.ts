/**
 * Appearance & Theme Preferences (Zero-Egress Local Engine)
 * Single Source of Truth for minimalist theme presets, mode, typography,
 * text scale, table density, colorblind chart palette, motion & icon weight.
 */

export type ThemePresetId = 'modern' | 'vintage' | 'monokrom' | 'ceria' | 'warna';
export type ThemeModeId = 'system' | 'light' | 'dark';
export type ThemeFontSizeId = 'compact' | 'normal' | 'large';
export type TableDensityId = 'compact' | 'normal' | 'relaxed';
export type ChartPaletteId = 'normal' | 'colorblind';
export type IconWeightId = 'light' | 'regular' | 'bold';
export type SeasonalEffectPrefId =
  | 'auto'
  | 'off'
  | 'christmas'
  | 'imlek'
  | 'ramadan'
  | 'independence'
  | 'sakura';
export type ActiveSeasonalEffectId = Exclude<SeasonalEffectPrefId, 'auto' | 'off'>;

export interface ThemePresetDefinition {
  id: ThemePresetId;
  label: string;
  caption: string;
  color: string;
  darkVariant: string;
}

export const THEME_PRESETS: ThemePresetDefinition[] = [
  {
    id: 'modern',
    label: 'Modern',
    caption: 'Tampilan sekarang — netral hangat',
    color: 'indigo',
    darkVariant: 'soft',
  },
  {
    id: 'vintage',
    label: 'Vintage',
    caption: 'Klasik hangat — nyaman di mata',
    color: 'amber',
    darkVariant: 'warm',
  },
  {
    id: 'monokrom',
    label: 'Monokrom',
    caption: 'Bersih netral — fokus ke data',
    color: 'grey',
    darkVariant: 'zinc',
  },
  {
    id: 'ceria',
    label: 'Ceria',
    caption: 'Segar & sejuk — kontras lembut',
    color: 'teal',
    darkVariant: 'sage',
  },
  {
    id: 'warna',
    label: 'Penuh Warna',
    caption: 'Tegas & hidup — aksen cerah',
    color: 'rose',
    darkVariant: 'dim',
  },
];

export const THEME_MODES: Array<{ id: ThemeModeId; label: string; caption: string }> = [
  { id: 'system', label: 'Ikut perangkat', caption: 'Mengikuti setelan HP/laptop' },
  { id: 'light', label: 'Terang', caption: 'Selalu tampilan terang' },
  { id: 'dark', label: 'Gelap', caption: 'Selalu tampilan gelap' },
];

export const PRIMARY_THEME_FONTS: Array<{
  id: string;
  label: string;
  caption: string;
  fontClass: string;
}> = [
  { id: 'system', label: 'Bawaan', caption: 'Font perangkat — paling ringan', fontClass: 'font-system' },
  { id: 'sans', label: 'Modern', caption: 'Google Sans — bersih & rapi', fontClass: 'font-sans' },
  { id: 'serif', label: 'Serif', caption: 'Gaya editorial — nyaman dibaca', fontClass: 'font-serif' },
  { id: 'mono', label: 'Monospace', caption: 'Lebar tetap — cocok untuk SKU', fontClass: 'font-mono' },
];

export const EXTRA_THEME_FONTS: Array<{
  id: string;
  label: string;
  caption: string;
  fontClass: string;
}> = [
  { id: 'inter', label: 'Inter', caption: 'Inter — netral modern', fontClass: 'font-inter' },
  { id: 'ios', label: 'iPhone', caption: 'SF Pro — gaya Apple', fontClass: 'font-ios' },
  { id: 'samsung', label: 'Samsung', caption: 'Samsung Sans — ringkas', fontClass: 'font-samsung' },
  { id: 'rounded', label: 'Rounded', caption: 'Quicksand — sudut membulat', fontClass: 'font-rounded' },
];

export const ALL_THEME_FONTS = [...PRIMARY_THEME_FONTS, ...EXTRA_THEME_FONTS];

export const FONT_SIZE_OPTIONS: Array<{ id: ThemeFontSizeId; label: string; caption: string }> = [
  { id: 'compact', label: 'Kecil', caption: 'Lebih banyak data di layar' },
  { id: 'normal', label: 'Normal', caption: 'Ukuran standar WMS' },
  { id: 'large', label: 'Besar', caption: 'Lebih lega & mudah dibaca' },
];

export const TABLE_DENSITY_OPTIONS: Array<{ id: TableDensityId; label: string; caption: string }> = [
  { id: 'compact', label: 'Rapat', caption: 'Baris padat — ideal monitor & audit' },
  { id: 'normal', label: 'Normal', caption: 'Jarak baris seimbang' },
  { id: 'relaxed', label: 'Longgar', caption: 'Lebih lega — nyaman di layar sentuh' },
];

export const CHART_PALETTE_OPTIONS: Array<{ id: ChartPaletteId; label: string; caption: string }> = [
  { id: 'normal', label: 'Normal', caption: 'Palet warna standar WMS' },
  { id: 'colorblind', label: 'Ramah buta warna', caption: 'Palet kontras tinggi (Okabe-Ito)' },
];

export const ANIMATION_OPTIONS: Array<{ id: boolean; label: string; caption: string }> = [
  { id: false, label: 'Normal', caption: 'Transisi halus standar' },
  { id: true, label: 'Dikurangi', caption: 'Instan tanpa animasi — lebih ringan' },
];

export const ICON_WEIGHT_OPTIONS: Array<{ id: IconWeightId; label: string; caption: string }> = [
  { id: 'light', label: 'Tipis', caption: 'Garis halus (1.25px)' },
  { id: 'regular', label: 'Normal', caption: 'Standar WMS (2.0px)' },
  { id: 'bold', label: 'Tebal', caption: 'Garis tegas (2.75px)' },
];

export const SEASONAL_EFFECT_OPTIONS: Array<{
  id: SeasonalEffectPrefId;
  label: string;
  caption: string;
}> = [
  { id: 'auto', label: 'Otomatis', caption: 'Aktif otomatis saat Natal, Imlek, Lebaran & 17 Agt' },
  { id: 'christmas', label: 'Natal', caption: 'Salju lembut & kilau bintang akhir tahun' },
  { id: 'imlek', label: 'Imlek', caption: 'Lentera hangat & kelopak emas-merah halus' },
  { id: 'ramadan', label: 'Ramadan', caption: 'Bulan sabit & bintang berkilau lembut' },
  { id: 'independence', label: '17 Agt', caption: 'Pita merah-putih minimalis' },
  { id: 'sakura', label: 'Sakura', caption: 'Kelopak bunga gugur tenang' },
  { id: 'off', label: 'Mati', caption: 'Nonaktifkan efek musiman' },
];

const IMLEK_DATES_BY_YEAR: Record<number, string> = {
  2025: '2025-01-29',
  2026: '2026-02-17',
  2027: '2027-02-06',
  2028: '2028-01-26',
  2029: '2029-02-13',
  2030: '2030-02-03',
  2031: '2031-01-23',
  2032: '2032-02-11',
};

const EID_DATES_BY_YEAR: Record<number, string> = {
  2025: '2025-03-31',
  2026: '2026-03-20',
  2027: '2027-03-10',
  2028: '2028-02-27',
  2029: '2029-02-15',
  2030: '2030-02-05',
  2031: '2031-01-25',
  2032: '2032-01-14',
};

function localDayNumber(year: number, month1To12: number, day: number): number {
  return Math.floor(Date.UTC(year, month1To12 - 1, day) / 86400000);
}

function parseIsoDayNumber(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return localDayNumber(y, m, d);
}

export function normalizeSeasonalEffect(raw: string | null | undefined): SeasonalEffectPrefId {
  if (
    raw === 'auto' ||
    raw === 'off' ||
    raw === 'christmas' ||
    raw === 'imlek' ||
    raw === 'ramadan' ||
    raw === 'independence' ||
    raw === 'sakura'
  ) {
    return raw;
  }
  return 'auto';
}

export function detectCalendarSeasonalEffect(date: Date = new Date()): ActiveSeasonalEffectId | null {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();

  if ((month === 12 && day >= 15) || (month === 1 && day <= 5)) {
    return 'christmas';
  }

  const todayNum = localDayNumber(year, month, day);

  for (const y of [year - 1, year, year + 1]) {
    const imlekIso = IMLEK_DATES_BY_YEAR[y];
    if (imlekIso) {
      const diff = todayNum - parseIsoDayNumber(imlekIso);
      if (diff >= -10 && diff <= 10) return 'imlek';
    }
  }

  for (const y of [year - 1, year, year + 1]) {
    const eidIso = EID_DATES_BY_YEAR[y];
    if (eidIso) {
      const diff = todayNum - parseIsoDayNumber(eidIso);
      if (diff >= -21 && diff <= 7) return 'ramadan';
    }
  }

  if (month === 8 && day >= 10 && day <= 20) {
    return 'independence';
  }

  return null;
}

export function resolveActiveSeasonalEffect(
  pref: SeasonalEffectPrefId,
  date: Date = new Date()
): ActiveSeasonalEffectId | null {
  if (pref === 'off') return null;
  if (pref === 'auto') return detectCalendarSeasonalEffect(date);
  return pref;
}

export function getSeasonalEffectLabel(id: ActiveSeasonalEffectId | null): string {
  switch (id) {
    case 'christmas':
      return 'Natal & Tahun Baru';
    case 'imlek':
      return 'Imlek';
    case 'ramadan':
      return 'Ramadan & Lebaran';
    case 'independence':
      return 'Kemerdekaan RI';
    case 'sakura':
      return 'Sakura';
    default:
      return '';
  }
}

export const ACCENT_COLORS: Array<{ id: string; name: string; colorClass: string }> = [
  { id: 'rose', name: 'Rose', colorClass: 'bg-rose-500' },
  { id: 'pink', name: 'Pink', colorClass: 'bg-pink-400' },
  { id: 'fuchsia', name: 'Fuchsia', colorClass: 'bg-fuchsia-400' },
  { id: 'purple', name: 'Purple', colorClass: 'bg-purple-500' },
  { id: 'indigo', name: 'Indigo', colorClass: 'bg-indigo-500' },
  { id: 'blue', name: 'Blue', colorClass: 'bg-blue-500' },
  { id: 'sky', name: 'Sky', colorClass: 'bg-sky-400' },
  { id: 'cyan', name: 'Cyan', colorClass: 'bg-cyan-400' },
  { id: 'teal', name: 'Teal', colorClass: 'bg-teal-500' },
  { id: 'emerald', name: 'Emerald', colorClass: 'bg-emerald-500' },
  { id: 'lime', name: 'Lime', colorClass: 'bg-lime-400' },
  { id: 'orange', name: 'Orange', colorClass: 'bg-orange-500' },
  { id: 'amber', name: 'Amber', colorClass: 'bg-amber-500' },
  { id: 'grey', name: 'Grey', colorClass: 'bg-slate-500' },
];

export const DARK_SURFACE_VARIANTS = [
  {
    id: 'soft',
    name: 'Soft Charcoal',
    desc: 'Abu Lembut (Default)',
    canvas: '#22252a',
    surface: '#282c33',
    card: '#30353e',
  },
  {
    id: 'dim',
    name: 'Twilight Dim',
    desc: 'Paling Terang & Kalem',
    canvas: '#2a3038',
    surface: '#313842',
    card: '#3a424e',
  },
  {
    id: 'warm',
    name: 'Warm Stone',
    desc: 'Hangat (Bebas Biru)',
    canvas: '#252220',
    surface: '#2d2926',
    card: '#36312d',
  },
  {
    id: 'sage',
    name: 'Sage Mist',
    desc: 'Hijau Abu Sejuk',
    canvas: '#212826',
    surface: '#28312e',
    card: '#303b37',
  },
  {
    id: 'zinc',
    name: 'Modern Zinc',
    desc: 'Monokrom Netral',
    canvas: '#18181b',
    surface: '#202024',
    card: '#27272a',
  },
];

export const STANDARD_CHART_COLORS = [
  '#4f46e5', // indigo-600
  '#10b981', // emerald-500
  '#f59e0b', // amber-500
  '#f43f5e', // rose-500
  '#0ea5e9', // sky-500
  '#8b5cf6', // violet-500
];

// Okabe-Ito colorblind-safe categorical palette
export const COLORBLIND_CHART_COLORS = [
  '#0072B2', // Blue
  '#E69F00', // Orange
  '#009E73', // Bluish green
  '#CC79A7', // Reddish purple
  '#56B4E9', // Sky blue
  '#D55E00', // Vermilion
];

export const DEFAULT_APPEARANCE_PREFS = {
  themePreset: 'modern' as ThemePresetId,
  themeMode: 'light' as ThemeModeId,
  themeColor: 'indigo',
  darkVariant: 'soft',
  themeFont: 'sans',
  themeFontSize: 'normal' as ThemeFontSizeId,
  tableDensity: 'normal' as TableDensityId,
  chartPalette: 'normal' as ChartPaletteId,
  reducedMotion: false,
  themeIconStyle: 'regular' as IconWeightId,
  seasonalEffect: 'auto' as SeasonalEffectPrefId,
};

export function normalizeFontSize(raw: string | null | undefined): ThemeFontSizeId {
  if (raw === 'compact' || raw === 'small') return 'compact';
  if (raw === 'large') return 'large';
  return 'normal';
}

export function normalizeTableDensity(raw: string | null | undefined): TableDensityId {
  if (raw === 'compact' || raw === 'relaxed') return raw;
  return 'normal';
}

export function normalizeChartPalette(raw: string | null | undefined): ChartPaletteId {
  if (raw === 'colorblind') return 'colorblind';
  return 'normal';
}

export function normalizeThemeMode(raw: string | null | undefined): ThemeModeId | null {
  if (raw === 'system' || raw === 'light' || raw === 'dark') return raw;
  return null;
}

export function readInitialThemeMode(): ThemeModeId {
  try {
    const savedMode = normalizeThemeMode(localStorage.getItem('wms_theme_mode'));
    if (savedMode) return savedMode;
    const legacyDark = localStorage.getItem('wms_dark_mode');
    if (legacyDark === 'true') return 'dark';
    if (legacyDark === 'false') return 'light';
  } catch {}
  return 'light';
}

export function resolveEffectiveDarkMode(mode: ThemeModeId): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return false;
}

export function inferThemePreset(
  savedPreset: string | null | undefined,
  themeColor: string | null | undefined,
  _darkVariant?: string | null | undefined
): ThemePresetId {
  if (
    savedPreset === 'modern' ||
    savedPreset === 'vintage' ||
    savedPreset === 'monokrom' ||
    savedPreset === 'ceria' ||
    savedPreset === 'warna'
  ) {
    return savedPreset;
  }
  if (themeColor === 'amber' || themeColor === 'orange') return 'vintage';
  if (themeColor === 'grey') return 'monokrom';
  if (themeColor === 'teal' || themeColor === 'emerald' || themeColor === 'cyan') return 'ceria';
  if (
    themeColor === 'rose' ||
    themeColor === 'pink' ||
    themeColor === 'fuchsia' ||
    themeColor === 'blue' ||
    themeColor === 'purple'
  ) {
    return 'warna';
  }
  return 'modern';
}

/**
 * Migrasi sekali jalan v4.0.1: aksen bawaan lama `rose` (yang tidak pernah dipilih
 * sadar oleh user) dikembalikan ke `indigo` agar tampilan aplikasi tetap sama,
 * dan preset `Penuh Warna` lama (indigo) diselaraskan ke definisi barunya (rose).
 */
export function migrateAppearanceV401(): void {
  try {
    if (localStorage.getItem('wms_theme_migrated_v401') === '1') return;
    const color = localStorage.getItem('wms_theme_color');
    const preset = localStorage.getItem('wms_theme_preset');
    if (color === 'rose' && (!preset || preset === 'modern')) {
      localStorage.setItem('wms_theme_color', 'indigo');
    } else if (preset === 'warna' && color === 'indigo') {
      localStorage.setItem('wms_theme_color', 'rose');
    }
    localStorage.setItem('wms_theme_migrated_v401', '1');
  } catch {}
}

export function getChartColors(palette?: ChartPaletteId): string[] {
  const active =
    palette ||
    (typeof document !== 'undefined'
      ? normalizeChartPalette(document.documentElement.getAttribute('data-chart-palette'))
      : 'normal');
  return active === 'colorblind' ? COLORBLIND_CHART_COLORS : STANDARD_CHART_COLORS;
}
