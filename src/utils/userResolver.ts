/**
 * Centralized User & Employee Real-Name Resolver
 * Ensures all UI displays and logs use the person's real name (e.g. "Yesinta Agistisari")
 * instead of login usernames or NIKs (e.g. "wh0004").
 */

// Initial baseline dictionary from database wms_users and karyawan
const BASELINE_USER_NAMES: Record<string, string> = {
  wh0001: 'Warehouse Admin',
  wh0002: 'Sasi Novita',
  wh0003: 'Irma',
  wh0004: 'Yesinta Agistisari',
  wh0005: 'Nur Halimah',
  wh0006: 'Vina Kharisma',
  wh0007: 'Novi Fatihatul',
  wh0008: 'Navi Ilyah',
  wh0009: 'Ria Nur Fiana',
  wh0010: 'Nanang',
  admin: 'Warehouse Admin',
  admin2: 'Warehouse Admin',
  chocoadm: 'Warehouse Admin',
  chococpj: 'Central Park Jakarta',
  chocogaia: 'Gaia Pontianak',
  chocobts: 'By The Sea PIK',
  chococws: 'Ciputra World Surabaya',
  chocodpm: 'Deli Park Medan',
  chocogst: 'Gading Serpong Tangerang',
  chocolmp: 'Lippo Mall Puri',
  chocolvl: 'La Vela Tangerang',
  chocolws: 'Living World Tangerang',
  chocolwt: 'Living World Tangerang',
  chocoblws: 'Bazaar Living World Tangerang',
  chocomkg: 'Mall Kelapa Gading',
  choconsj: 'Neo Soho Jakarta',
  chocophb: 'Paskal Hyper Square Bandung',
  chocopim: 'Pondok Indah Mall',
  chocopms: 'Pakuwon Mall Surabaya',
  chocobpms: 'Bazaar Pakuwon Mall Surabaya',
  chocospm: 'Sun Plaza Medan',
  chocotp: 'Tunjungan Plaza Surabaya',
  chocoepm: 'Bazaar Emporium Pluit Mall',
  chocosms: 'Bazaar Summarecon Mall Serpong',
  chocostyling: 'Chocostyling',
  chocolive: 'chocoLIVE',
  chococs1: 'CS 1 (Customer Service)',
  chococs2: 'CS 2 (Customer Service)',
  cs1: 'CS 1 (Customer Service)',
  cs2: 'CS 2 (Customer Service)',
  yesinta: 'Yesinta Agistisari',
  userqc1: 'Warehouse Admin',
  userqc2: 'Irma',
  userqc3: 'Yesinta Agistisari',
  userqc4: 'Nur Halimah',
  userqc5: 'Vina Kharisma',
  userqc6: 'Novi Fatihatul',
  userqc7: 'Navi Ilyah',
  userqc8: 'Ria Nur Fiana',
  userqc9: 'Nanang',
};

// In-memory cache loaded with baseline + persisted custom mappings
let inMemoryUserMap: Record<string, string> = { ...BASELINE_USER_NAMES };

export interface WaOperatorAliasRule {
  id: string;
  matchKey: string;
  targetUsername: string;
  targetName?: string;
  note?: string;
  updatedAt: string;
}

const WA_OPERATOR_ALIASES_STORAGE_KEY = 'wms_wa_operator_aliases_v1';

let waOperatorAliasRules: WaOperatorAliasRule[] = [];
let waAliasExactMap = new Map<string, WaOperatorAliasRule>();
let waAliasPhoneMap = new Map<string, WaOperatorAliasRule>();
let waAliasPushnameMap = new Map<string, WaOperatorAliasRule>();

function rebuildWaOperatorAliasMaps(rules: WaOperatorAliasRule[]): void {
  const exactMap = new Map<string, WaOperatorAliasRule>();
  const phoneMap = new Map<string, WaOperatorAliasRule>();
  const pushnameMap = new Map<string, WaOperatorAliasRule>();

  for (const rawRule of Array.isArray(rules) ? rules : []) {
    const cleanKey = String(rawRule?.matchKey || '').trim().toLowerCase();
    const cleanTarget = String(rawRule?.targetUsername || '').trim().toLowerCase();
    if (!cleanKey || !cleanTarget) continue;

    const rule: WaOperatorAliasRule = {
      id: String(rawRule.id || `${cleanKey}__${cleanTarget}`),
      matchKey: String(rawRule.matchKey || '').trim(),
      targetUsername: cleanTarget,
      targetName: rawRule.targetName ? String(rawRule.targetName).trim() : undefined,
      note: rawRule.note ? String(rawRule.note).trim() : undefined,
      updatedAt: rawRule.updatedAt || new Date().toISOString(),
    };

    // Always index full exact key (e.g. ". | 120363410159735625@g.us")
    exactMap.set(cleanKey, rule);

    // If bare phone number / digits-only (not a group ID)
    if (!cleanKey.includes('|') && !cleanKey.endsWith('@g.us')) {
      const digits = cleanKey.replace(/[^\d]/g, '');
      if (digits.length >= 8 && digits.length === cleanKey.replace(/[\s+\-()]/g, '').length) {
        phoneMap.set(digits, rule);
      } else if (cleanKey.length >= 2 && /[a-z0-9]/i.test(cleanKey)) {
        pushnameMap.set(cleanKey, rule);
      }
    }
  }

  waOperatorAliasRules = Array.isArray(rules) ? rules.slice() : [];
  waAliasExactMap = exactMap;
  waAliasPhoneMap = phoneMap;
  waAliasPushnameMap = pushnameMap;
}

/**
 * Register WA Operator -> WMS Account alias rules in memory (0ms lookup).
 */
export function registerWaOperatorAliases(rules: WaOperatorAliasRule[]): void {
  rebuildWaOperatorAliasMaps(rules);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(WA_OPERATOR_ALIASES_STORAGE_KEY, JSON.stringify(waOperatorAliasRules));
    } catch {
      // Ignore storage errors
    }
  }
}

export function getRegisteredWaOperatorAliases(): WaOperatorAliasRule[] {
  return waOperatorAliasRules;
}

/**
 * Resolve a raw operator string from WA scans to a mapped WMS account.
 * Precedence:
 * 1. Exact full trimmed lowercase match (e.g. ". | 120363410159735625@g.us")
 * 2. Phone/ID part after `|` (ONLY when not ending with `@g.us`, digits normalized)
 * 3. Pushname before `|` (only if length >= 2 and contains alphanumeric characters)
 */
export function resolveWaOperatorAlias(
  rawOperator?: string | null
): { targetUsername: string; targetName: string; rule: WaOperatorAliasRule } | null {
  if (!rawOperator || typeof rawOperator !== 'string') return null;
  if (waOperatorAliasRules.length === 0) return null;

  const trimmed = rawOperator.trim();
  if (!trimmed || trimmed === '-') return null;
  const lower = trimmed.toLowerCase();

  let matched: WaOperatorAliasRule | undefined = waAliasExactMap.get(lower);

  if (!matched && trimmed.includes('|')) {
    const parts = trimmed.split('|');
    const pushPart = parts[0].trim().toLowerCase();
    const idPart = parts.slice(1).join('|').trim().toLowerCase();

    if (idPart && !idPart.endsWith('@g.us')) {
      const digits = idPart.replace(/[^\d]/g, '');
      if (digits.length >= 8) {
        matched = waAliasPhoneMap.get(digits) || waAliasExactMap.get(idPart);
      }
    }

    if (!matched && pushPart.length >= 2 && /[a-z0-9]/i.test(pushPart)) {
      matched = waAliasPushnameMap.get(pushPart);
    }
  } else if (!matched && !lower.endsWith('@g.us')) {
    const digits = lower.replace(/[^\d]/g, '');
    if (digits.length >= 8 && digits.length === lower.replace(/[\s+\-()]/g, '').length) {
      matched = waAliasPhoneMap.get(digits);
    } else if (lower.length >= 2 && /[a-z0-9]/i.test(lower)) {
      matched = waAliasPushnameMap.get(lower);
    }
  }

  if (!matched) return null;
  const targetUsername = matched.targetUsername;
  const resolvedName =
    (matched.targetName && matched.targetName.trim()) ||
    getUserPersonName(targetUsername, targetUsername.toUpperCase());

  return {
    targetUsername,
    targetName: resolvedName,
    rule: matched,
  };
}

/**
 * Returns selectable WMS account options for UI mapping dropdowns.
 */
export function getKnownUserOptions(): Array<{ username: string; name: string }> {
  const byUsername = new Map<string, string>();
  const addEntry = (rawKey: string, rawName: string) => {
    const key = String(rawKey || '').trim().toLowerCase();
    const name = String(rawName || '').trim();
    if (!key || !name) return;
    if (!byUsername.has(key) || byUsername.get(key)!.toLowerCase() === key) {
      byUsername.set(key, name);
    }
  };

  for (const [k, v] of Object.entries(BASELINE_USER_NAMES)) {
    addEntry(k, v);
  }
  for (const [k, v] of Object.entries(inMemoryUserMap)) {
    addEntry(k, v);
  }

  return Array.from(byUsername.entries())
    .map(([username, name]) => ({ username, name }))
    .sort((a, b) => a.username.localeCompare(b.username, 'id'));
}

// Initialize from localStorage if available
try {
  if (typeof window !== 'undefined') {
    const saved = localStorage.getItem('wms_user_name_map');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          const cleanK = k.trim().toLowerCase();
          const cleanV = String(v || '').trim();
          if (!cleanK || !cleanV) continue;
          // Do not let raw login username overwrite a friendly baseline display name
          if (BASELINE_USER_NAMES[cleanK] && cleanV.toLowerCase() === cleanK) {
            continue;
          }
          inMemoryUserMap[cleanK] = cleanV;
        }
      }
    }
    const savedWaAliases = localStorage.getItem(WA_OPERATOR_ALIASES_STORAGE_KEY);
    if (savedWaAliases) {
      const parsedAliases = JSON.parse(savedWaAliases);
      if (Array.isArray(parsedAliases)) {
        rebuildWaOperatorAliasMaps(parsedAliases);
      }
    }
  }
} catch {
  // Ignore storage errors
}

/**
 * Register dynamic users and employees from database queries
 */
export function registerUserNames(
  users: Array<{ username?: string | null; name?: string | null; nama?: string | null; nik?: string | null }>
): void {
  if (!Array.isArray(users) || users.length === 0) return;

  let hasUpdates = false;

  users.forEach((u) => {
    const fullName = (u.nama || u.name || '').trim();
    if (!fullName) return;

    if (u.username) {
      const cleanU = u.username.trim().toLowerCase();
      // Preserve friendly baseline display name if DB name is just the raw username
      const effectiveName =
        BASELINE_USER_NAMES[cleanU] && fullName.toLowerCase() === cleanU
          ? BASELINE_USER_NAMES[cleanU]
          : fullName;
      if (cleanU && (!inMemoryUserMap[cleanU] || inMemoryUserMap[cleanU] !== effectiveName)) {
        inMemoryUserMap[cleanU] = effectiveName;
        hasUpdates = true;
      }
    }

    if (u.nik) {
      const cleanNik = u.nik.trim().toLowerCase();
      if (cleanNik && (!inMemoryUserMap[cleanNik] || inMemoryUserMap[cleanNik] !== fullName)) {
        inMemoryUserMap[cleanNik] = fullName;
        hasUpdates = true;
      }
    }
  });

  if (hasUpdates && typeof window !== 'undefined') {
    try {
      localStorage.setItem('wms_user_name_map', JSON.stringify(inMemoryUserMap));
    } catch {
      // Ignore storage errors
    }
  }
}

/**
 * Resolve any username, nik, or identifier to the person's real full name.
 * If not recognized, returns a clean capitalized display name or fallback.
 */
export function getUserPersonName(identifier?: string | null, fallback?: string): string {
  if (!identifier || typeof identifier !== 'string') {
    return fallback || 'Petugas';
  }

  const raw = identifier.trim();
  if (!raw) return fallback || 'Petugas';

  const clean = raw.toLowerCase();

  // Check direct match in dictionary
  if (inMemoryUserMap[clean]) {
    return inMemoryUserMap[clean];
  }

  // Check NIK format (e.g. WH0004 or wh0004)
  const nikMatch = clean.match(/^(wh\d{4})/i);
  if (nikMatch && inMemoryUserMap[nikMatch[1].toLowerCase()]) {
    return inMemoryUserMap[nikMatch[1].toLowerCase()];
  }

  // If identifier contains 'yesinta'
  if (clean.includes('yesinta')) {
    return 'Yesinta Agistisari';
  }

  // If already looks like a real full name (has spaces or capital letters)
  if (raw.includes(' ') || (raw !== raw.toLowerCase() && raw !== raw.toUpperCase())) {
    return raw;
  }

  return fallback || raw;
}

/**
 * Format operator strings (such as "wh0004 | Staging", "admin | Staging", "wh0004")
 * into human-readable real person's name (e.g. "Yesinta Agistisari | Staging").
 */
export function formatOperatorWithPersonName(rawOperator?: string | null): string {
  if (!rawOperator || typeof rawOperator !== 'string') {
    return '-';
  }

  const trimmed = rawOperator.trim();
  if (!trimmed || trimmed === '-') return '-';

  // Check WA Operator -> WMS Account alias mapping first
  const aliasMatch = resolveWaOperatorAlias(trimmed);
  if (aliasMatch) {
    return `${aliasMatch.targetName} (${aliasMatch.targetUsername.toUpperCase()} · WA)`;
  }

  // Handle pipe separated strings: "wh0004 | Staging"
  if (trimmed.includes('|')) {
    const parts = trimmed.split('|');
    const userPart = parts[0].trim();
    const rest = parts.slice(1).join('|').trim();

    const personName = getUserPersonName(userPart);
    return `${personName} | ${rest}`;
  }

  // Handle space separated "wh0004 staging"
  const spaceMatch = trimmed.match(/^([a-z0-9_]+)\s+(staging.*)$/i);
  if (spaceMatch) {
    const personName = getUserPersonName(spaceMatch[1]);
    return `${personName} | ${spaceMatch[2]}`;
  }

  // Direct lookup
  return getUserPersonName(trimmed);
}

const NON_EMPLOYEE_SYSTEM_USERNAMES = new Set([
  'warehouse',
  'admin',
  'admin2',
  'superadmin',
  'chocoadm',
  'system',
  'chocolive',
  'chocostyling',
  'chocofd',
  'cs1',
  'cs2',
  'chococs',
  'chococs1',
  'chococs2',
]);

const NON_STORE_RESOLVER_ROLES = new Set([
  'superadmin',
  'admin',
  'manager',
  'operator',
  'customer service',
  'cs',
  'peminjaman',
  'fulfillment',
  'hr',
  'hr & admin',
  'qc/repair',
  'perbaikan',
  'tugas picking',
  'picker',
  'produk',
  'inventory',
  'stock opname',
  'mutasi',
  'scanner barcode',
  'produksi',
]);

function isNonStoreChocoUsernameOrRole(u: string, role?: string | null): boolean {
  if (
    u === 'chocoadm' ||
    u === 'chocostyling' ||
    u === 'chocolive' ||
    u === 'chocofd' ||
    u === 'chococs' ||
    u.startsWith('chococs')
  ) {
    return true;
  }
  const r = String(role || '').trim().toLowerCase();
  if (r && (NON_STORE_RESOLVER_ROLES.has(r) || r.includes('customer service'))) {
    return true;
  }
  return false;
}

function isStoreLikeSessionOrUser(
  sessionOrUser?: { nik?: string | null; username?: string | null; role?: string | null; store_code?: string | null; store_name?: string | null } | string | null
): boolean {
  if (!sessionOrUser) return false;
  if (typeof sessionOrUser === 'string') {
    const clean = sessionOrUser.trim().toLowerCase();
    if (isNonStoreChocoUsernameOrRole(clean)) return false;
    return clean.startsWith('choco');
  }
  const u = (sessionOrUser.username || '').trim().toLowerCase();
  const role = (sessionOrUser.role || '').trim().toLowerCase();
  if (isNonStoreChocoUsernameOrRole(u, role)) return false;
  if (u.startsWith('choco')) return true;
  if (role === 'store' || role === 'outlet' || role === 'toko') return true;
  if ((sessionOrUser.store_code || '').trim() || (sessionOrUser.store_name || '').trim()) return true;
  return false;
}

/**
 * Strict personal employee NIK resolver for Profile & KPI gating.
 * NEVER falls back to 'WH0001' for Store accounts, system/shared accounts, or non-employees.
 */
export function resolveStrictEmployeeNik(
  sessionOrUser?: { nik?: string | null; username?: string | null; role?: string | null; store_code?: string | null; store_name?: string | null } | string | null
): string {
  if (!sessionOrUser) return '';
  if (isStoreLikeSessionOrUser(sessionOrUser)) return '';

  const rawUsername = typeof sessionOrUser === 'string' ? sessionOrUser : (sessionOrUser.username || '');
  const u = rawUsername.trim().toLowerCase();
  if (NON_EMPLOYEE_SYSTEM_USERNAMES.has(u)) return '';

  if (typeof sessionOrUser === 'object' && sessionOrUser.nik && sessionOrUser.nik.trim()) {
    const cleanNik = sessionOrUser.nik.trim().toUpperCase();
    if (cleanNik !== 'WH0001' || u === 'wh0001') {
      return cleanNik;
    }
    return '';
  }

  if (/^wh\d+$/i.test(u)) {
    const num = u.replace(/\D/g, '');
    if (num) {
      return `WH${num.padStart(4, '0')}`;
    }
    return u.toUpperCase();
  }
  if (u === 'yesinta') return 'WH0004';
  if (u === 'sasi') return 'WH0002';
  if (u === 'irma') return 'WH0003';
  if (u === 'nanang') return 'WH0010';
  return '';
}

/**
 * Resolves a UserSession, username, or identifier to a standardized NIK when applicable.
 * Never returns 'WH0001' for Store or unrecognized non-employee accounts.
 */
export function getUserNik(
  sessionOrUser?: { nik?: string | null; username?: string | null; role?: string | null; store_code?: string | null; store_name?: string | null } | string | null
): string {
  if (!sessionOrUser) return '';
  if (isStoreLikeSessionOrUser(sessionOrUser)) return '';

  if (typeof sessionOrUser === 'object') {
    const u = (sessionOrUser.username || '').trim().toLowerCase();
    if (sessionOrUser.nik && sessionOrUser.nik.trim()) {
      const cleanNik = sessionOrUser.nik.trim().toUpperCase();
      if (cleanNik !== 'WH0001' || ['wh0001', 'warehouse', 'admin', 'admin2', 'chocoadm'].includes(u)) {
        return cleanNik;
      }
    }
    if (/^wh\d+$/i.test(u)) {
      const num = u.replace(/\D/g, '');
      if (num) {
        return `WH${num.padStart(4, '0')}`;
      }
      return u.toUpperCase();
    }
    if (u === 'yesinta') return 'WH0004';
    if (u === 'sasi') return 'WH0002';
    if (u === 'irma') return 'WH0003';
    if (u === 'nanang') return 'WH0010';
    if (['warehouse', 'admin', 'admin2', 'chocoadm'].includes(u)) return 'WH0001';
    return '';
  }

  const clean = String(sessionOrUser).trim().toLowerCase();
  if (/^wh\d+$/i.test(clean)) {
    const num = clean.replace(/\D/g, '');
    if (num) {
      return `WH${num.padStart(4, '0')}`;
    }
    return clean.toUpperCase();
  }
  if (clean === 'yesinta') return 'WH0004';
  if (clean === 'sasi') return 'WH0002';
  if (clean === 'irma') return 'WH0003';
  if (clean === 'nanang') return 'WH0010';
  if (['warehouse', 'admin', 'admin2', 'chocoadm'].includes(clean)) return 'WH0001';
  return '';
}
