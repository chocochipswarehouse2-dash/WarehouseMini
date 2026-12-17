/**
 * Smart Location & Block Filter Engine (100% Client-Side — 0 Byte Supabase Egress)
 * -------------------------------------------------------------------------------
 * Mendukung ekspresi filter fleksibel:
 * - Rentang lokasi: "A001-005", "A001-A005", "B1-10", "R01-R15"
 * - Blok huruf tunggal / multi-blok: "C", "B", "B, C", "B dan C", "B & C"
 * - Prefix khusus: "CC", "PMK", "DF", "STUDIO", "SHOPEE", "TIKTOK", "IGLIVE"
 * - Gabungan bebas: "A001-005, B010, C"
 */

export interface LocationBlockOption {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  prefixes: string[];
  /** Jika true, cocok dengan huruf awal + digit (mis. A001, A12) agar "A" tidak menangkap "AKSESORIS" */
  alphaNumericPrefix?: boolean;
}

export const LOCATION_BLOCK_OPTIONS: readonly LocationBlockOption[] = [
  { id: 'A', label: 'Blok A', shortLabel: 'A', description: 'Rak A (A001–A100)', prefixes: ['A'], alphaNumericPrefix: true },
  { id: 'B', label: 'Blok B', shortLabel: 'B', description: 'Rak B (B001–B100)', prefixes: ['B'], alphaNumericPrefix: true },
  { id: 'C', label: 'Blok C', shortLabel: 'C', description: 'Rak C (C001–C100)', prefixes: ['C'], alphaNumericPrefix: true },
  { id: 'D', label: 'Blok D', shortLabel: 'D', description: 'Rak D (D001–D100)', prefixes: ['D'], alphaNumericPrefix: true },
  { id: 'E', label: 'Blok E', shortLabel: 'E', description: 'Rak E (E001–E100)', prefixes: ['E'], alphaNumericPrefix: true },
  { id: 'R', label: 'Kolian R', shortLabel: 'R', description: 'Kolian R (R001–R060)', prefixes: ['R'], alphaNumericPrefix: true },
  { id: 'V', label: 'Kolian V', shortLabel: 'V', description: 'Kolian V (V001–V060)', prefixes: ['V'], alphaNumericPrefix: true },
  { id: 'Z', label: 'Kolian Z', shortLabel: 'Z', description: 'Kolian Z (Z001–Z060)', prefixes: ['Z'], alphaNumericPrefix: true },
  {
    id: 'BLOK_F',
    label: 'Blok F',
    shortLabel: 'Blok F',
    description: 'STUDIO, SHOPEE, TIKTOK, IGLIVE',
    prefixes: ['STUDIO', 'SHOPEE', 'TIKTOK', 'IGLIVE', 'F'],
    alphaNumericPrefix: false,
  },
  {
    id: 'ON_PROGRESS',
    label: 'OnProgress',
    shortLabel: 'OnProgress',
    description: 'Stok Virtual (NEW001–999, BIS001–999)',
    prefixes: ['NEW', 'BIS'],
    alphaNumericPrefix: false,
  },
  {
    id: 'PERBAIKAN',
    label: 'CC / PMK / DF',
    shortLabel: 'Reparasi',
    description: 'Cuci (CC), Permak (PMK), Defect (DF), Sortir',
    prefixes: ['CC', 'PMK', 'DF', 'SORTIR'],
    alphaNumericPrefix: false,
  },
  {
    id: 'TRANSIT_AKS',
    label: 'Transit / Aks',
    shortLabel: 'Transit',
    description: 'Transit, X, Belt, Card, Gift, Box',
    prefixes: ['TRANSIT', 'X', 'BELT', 'CARD', 'GIFT', 'BOX', 'AKS'],
    alphaNumericPrefix: false,
  },
];

interface ParsedRangeRule {
  prefix: string;
  start: number;
  end: number;
}

interface ParsedAlphaBlockRule {
  letter: string; // e.g. 'A', 'B', 'C'
}

export interface CompiledLocationMatcher {
  isActive: boolean;
  summaryLabel: string;
  matches: (rawLokasi: string) => boolean;
}

const SINGLE_LETTER_RE = /^[A-Z]$/;
const RANGE_RE = /^([A-Z]+)(\d+)\s*[-–]\s*([A-Z]+)?(\d+)$/;
const CODE_WITH_NUM_RE = /^([A-Z]+)(\d+)$/;

function normalizeLocCode(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .split(':')[0]
    .trim();
}

export interface DynamicZoneBlockSource {
  id: string;
  prefix: string;
  zoneName?: string;
  area?: string;
  staticLocations?: string[];
  startNum?: number;
  endNum?: number;
}

/**
 * Gabungkan blok filter lokasi standar dengan prefix / zona kustom dari Setup Area & Lokasi (0 byte egress).
 */
export function buildDynamicLocationBlockOptions(
  zones: readonly DynamicZoneBlockSource[] = []
): LocationBlockOption[] {
  const base: LocationBlockOption[] = [...LOCATION_BLOCK_OPTIONS];
  const coveredPrefixes = new Set<string>();
  const usedIds = new Set<string>();

  for (const opt of base) {
    usedIds.add(opt.id.toUpperCase());
    for (const p of opt.prefixes) {
      coveredPrefixes.add(p.toUpperCase());
    }
  }

  for (const z of zones) {
    const statics = (z.staticLocations || [])
      .map((s) => String(s || '').trim().toUpperCase())
      .filter(Boolean);
    const pref = String(z.prefix || '').trim().toUpperCase();

    if (statics.length > 0) {
      const uncovered = statics.filter((s) => !coveredPrefixes.has(s));
      if (uncovered.length === 0) continue;
      const rawId = `CUSTOM_${(pref || z.id || uncovered[0]).replace(/[^A-Z0-9_]/gi, '_').toUpperCase()}`;
      if (usedIds.has(rawId)) continue;
      usedIds.add(rawId);
      uncovered.forEach((s) => coveredPrefixes.add(s));
      const rawZone = String(z.zoneName || pref || uncovered[0] || '')
        .replace(/\s*\([^)]*\)/g, '')
        .replace(/^Area\s+/i, '')
        .trim();
      const short = (rawZone || pref || uncovered[0]).slice(0, 14);
      base.push({
        id: rawId,
        label: rawZone || z.zoneName || short,
        shortLabel: short,
        description: `${z.area || 'Kustom'}: ${uncovered.slice(0, 4).join(', ')}${uncovered.length > 4 ? '…' : ''}`,
        prefixes: uncovered,
        alphaNumericPrefix: false,
      });
      continue;
    }

    if (!pref || coveredPrefixes.has(pref)) continue;
    const rawId = `CUSTOM_${pref.replace(/[^A-Z0-9_]/gi, '_')}`;
    if (usedIds.has(rawId)) continue;
    usedIds.add(rawId);
    coveredPrefixes.add(pref);

    base.push({
      id: rawId,
      label: z.zoneName || `Blok ${pref}`,
      shortLabel: pref.length <= 8 ? pref : pref.slice(0, 8),
      description: `${z.area || 'Kustom'} (${pref}${z.startNum && z.endNum ? ` ${z.startNum}–${z.endNum}` : ''})`,
      prefixes: [pref],
      alphaNumericPrefix: pref.length === 1,
    });
  }

  return base;
}

function matchesBlockId(
  loc: string,
  blockId: string,
  extraBlocks: readonly LocationBlockOption[] = []
): boolean {
  const opt =
    extraBlocks.find((b) => b.id === blockId) ||
    LOCATION_BLOCK_OPTIONS.find((b) => b.id === blockId);
  if (!opt) return false;
  if (opt.alphaNumericPrefix) {
    // Cocokkan pola <HURUF><ANGKA>, mis. A001, A12, B005 (atau exact huruf)
    return opt.prefixes.some((p) => loc === p || (loc.startsWith(p) && /^\d/.test(loc.slice(p.length))));
  }
  if (blockId === 'BLOK_F') {
    return (
      loc.startsWith('STUDIO') ||
      loc.startsWith('SHOPEE') ||
      loc.startsWith('TIKTOK') ||
      loc.startsWith('IGLIVE') ||
      (loc.startsWith('F') && /^\d/.test(loc.slice(1)))
    );
  }
  if (blockId === 'ON_PROGRESS') {
    return /^(NEW|BIS)\d{3}$/.test(loc);
  }
  if (blockId === 'TRANSIT_AKS') {
    return (
      loc === 'X' ||
      (loc.startsWith('X') && /^\d/.test(loc.slice(1))) ||
      loc.startsWith('TRANSIT') ||
      loc.startsWith('BELT') ||
      loc.startsWith('CARD') ||
      loc.startsWith('GIFT') ||
      loc.startsWith('BOX') ||
      loc.startsWith('AKS')
    );
  }
  return opt.prefixes.some((p) => loc === p || loc.startsWith(p));
}

/**
 * Compile kombinasi tombol blok terpilih + teks ekspresi lokasi (mis. "A001-005, B, C").
 */
export function compileLocationFilter(
  expression: string = '',
  selectedBlocks: string[] = [],
  extraBlocks: readonly LocationBlockOption[] = []
): CompiledLocationMatcher {
  const cleanExpr = String(expression || '').trim();
  const blocks = Array.isArray(selectedBlocks) ? selectedBlocks.filter(Boolean) : [];

  if (!cleanExpr && blocks.length === 0) {
    return {
      isActive: false,
      summaryLabel: '',
      matches: () => true,
    };
  }

  const rangeRules: ParsedRangeRule[] = [];
  const alphaBlocks: ParsedAlphaBlockRule[] = [];
  const exactNumRules: Array<{ prefix: string; num: number; raw: string }> = [];
  const prefixTokens: string[] = [];

  if (cleanExpr) {
    // Ganti kata penghubung "dan" / "&" / "+" dengan koma, pertahankan tanda hubung rentang "-"
    const normalized = cleanExpr
      .toUpperCase()
      .replace(/\s+(?:DAN|AND)\s+/g, ',')
      .replace(/[;&+]+/g, ',')
      // Gabungkan spasi di sekitar tanda hubung rentang agar "A001 - 005" jadi "A001-005"
      .replace(/\s*[-–]\s*/g, '-');

    const tokens = normalized
      .split(/[,\s]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    for (const token of tokens) {
      const rangeMatch = token.match(RANGE_RE);
      if (rangeMatch) {
        const pref = rangeMatch[1];
        const endPref = rangeMatch[3];
        if (!endPref || endPref === pref) {
          const n1 = parseInt(rangeMatch[2], 10);
          const n2 = parseInt(rangeMatch[4], 10);
          if (!Number.isNaN(n1) && !Number.isNaN(n2)) {
            rangeRules.push({
              prefix: pref,
              start: Math.min(n1, n2),
              end: Math.max(n1, n2),
            });
            continue;
          }
        }
      }

      if (SINGLE_LETTER_RE.test(token)) {
        alphaBlocks.push({ letter: token });
        continue;
      }

      const codeMatch = token.match(CODE_WITH_NUM_RE);
      if (codeMatch) {
        exactNumRules.push({
          prefix: codeMatch[1],
          num: parseInt(codeMatch[2], 10),
          raw: token,
        });
        continue;
      }

      prefixTokens.push(token);
    }
  }

  const hasExprRules =
    rangeRules.length > 0 ||
    alphaBlocks.length > 0 ||
    exactNumRules.length > 0 ||
    prefixTokens.length > 0;

  if (!hasExprRules && blocks.length === 0) {
    return {
      isActive: false,
      summaryLabel: '',
      matches: () => true,
    };
  }

  const matches = (rawLokasi: string): boolean => {
    const loc = normalizeLocCode(rawLokasi);
    if (!loc || loc === '-') return false;

    // 1. Cek tombol blok
    for (let i = 0; i < blocks.length; i++) {
      if (matchesBlockId(loc, blocks[i], extraBlocks)) return true;
    }

    if (!hasExprRules) return false;

    // Parse prefix+angka dari lokasi sekali saja jika diperlukan
    const parsedLoc = loc.match(CODE_WITH_NUM_RE);
    const locPref = parsedLoc ? parsedLoc[1] : '';
    const locNum = parsedLoc ? parseInt(parsedLoc[2], 10) : NaN;

    // 2. Cek rentang (mis. A001-005 -> pref=A, 1..5)
    for (let i = 0; i < rangeRules.length; i++) {
      const r = rangeRules[i];
      if (parsedLoc && locPref === r.prefix && locNum >= r.start && locNum <= r.end) {
        return true;
      }
    }

    // 3. Cek blok huruf tunggal (mis. "C" atau "B" -> C001..C999)
    for (let i = 0; i < alphaBlocks.length; i++) {
      const letter = alphaBlocks[i].letter;
      if (loc === letter || (loc.startsWith(letter) && /^\d/.test(loc.slice(1)))) {
        return true;
      }
    }

    // 4. Cek kode dengan angka eksak (mis. "A005" cocok "A005" dan "A05")
    for (let i = 0; i < exactNumRules.length; i++) {
      const r = exactNumRules[i];
      if (loc === r.raw) return true;
      if (parsedLoc && locPref === r.prefix && locNum === r.num) return true;
    }

    // 5. Cek prefix/substring teks umum (mis. "CC", "PMK", "STUDIO", "SHOPEE")
    for (let i = 0; i < prefixTokens.length; i++) {
      const t = prefixTokens[i];
      if (loc === t || loc.startsWith(t) || loc.includes(t)) {
        return true;
      }
    }

    return false;
  };

  // Ringkasan label pendek untuk badge & nama file CSV
  const parts: string[] = [];
  if (blocks.length > 0) {
    const labels = blocks.map(
      (b) =>
        extraBlocks.find((o) => o.id === b)?.shortLabel ||
        LOCATION_BLOCK_OPTIONS.find((o) => o.id === b)?.shortLabel ||
        b
    );
    parts.push(`Blok ${labels.join('+')}`);
  }
  if (cleanExpr) {
    parts.push(cleanExpr.toUpperCase());
  }

  return {
    isActive: true,
    summaryLabel: parts.join(' · '),
    matches,
  };
}

/**
 * Filter array daftar lokasi yang tersedia di gudang menggunakan ekspresi / blok.
 */
export function selectMatchingLocations(
  allLocations: string[],
  expression: string,
  selectedBlocks: string[] = [],
  extraBlocks: readonly LocationBlockOption[] = []
): string[] {
  const matcher = compileLocationFilter(expression, selectedBlocks, extraBlocks);
  if (!matcher.isActive) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const loc of allLocations) {
    const clean = normalizeLocCode(loc);
    if (!clean || seen.has(clean)) continue;
    if (matcher.matches(clean)) {
      seen.add(clean);
      out.push(loc);
    }
  }
  return out;
}

/**
 * Bangun suffix nama file ekspor yang aman & ringkas agar tidak melampaui batas panjang OS.
 */
export function buildSafeLocationFileSlug(selectedLocations: string[], summaryLabel?: string): string {
  if (summaryLabel && summaryLabel.trim()) {
    return summaryLabel
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48);
  }
  if (!selectedLocations.length) return 'LOKASI';
  if (selectedLocations.length <= 4) {
    return selectedLocations
      .join('_')
      .replace(/[^A-Za-z0-9_-]/g, '_')
      .slice(0, 48);
  }
  const first = selectedLocations[0].replace(/[^A-Za-z0-9]/g, '');
  const last = selectedLocations[selectedLocations.length - 1].replace(/[^A-Za-z0-9]/g, '');
  return `${first}_sd_${last}_${selectedLocations.length}lok`.slice(0, 48);
}
