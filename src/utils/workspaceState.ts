/**
 * Workspace State Persistence (Zero-Egress)
 * Preserves the user's active page, Desktop open multi-tabs, Desktop companion drawer,
 * and active module sub-tabs across OTA app updates and page reloads using localStorage/sessionStorage only.
 */

export const WMS_WORKSPACE_STATE_KEY = 'wms_workspace_state_v1';
export const WMS_POST_UPDATE_MARKER_KEY = 'wms_post_update_restored_v1';

const WORKSPACE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const POST_UPDATE_MARKER_TTL_MS = 60 * 1000;

export interface PersistedWorkspaceState {
  username: string;
  activePage: string;
  openDesktopTabs: string[];
  companionPage: string | null;
  subTabs: Record<string, string>;
  updatedAt: number;
}

export interface PostUpdateReloadMarker {
  fromVersion: string;
  toVersion: string;
  ts: number;
}

function resolveEffectiveUsername(explicitUsername?: string | null): string | null {
  if (explicitUsername && explicitUsername.trim()) {
    return explicitUsername.trim();
  }
  if (typeof window === 'undefined') return null;
  try {
    const stored = localStorage.getItem('wms_session_username');
    return stored && stored.trim() ? stored.trim() : null;
  } catch {
    return null;
  }
}

export function loadWorkspaceState(username?: string | null): PersistedWorkspaceState | null {
  if (typeof window === 'undefined') return null;
  try {
    const effectiveUsername = resolveEffectiveUsername(username);
    if (!effectiveUsername) return null;

    const raw = localStorage.getItem(WMS_WORKSPACE_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.username !== effectiveUsername) return null;
    if (typeof parsed.updatedAt === 'number' && Date.now() - parsed.updatedAt > WORKSPACE_TTL_MS) {
      return null;
    }

    return {
      username: effectiveUsername,
      activePage: typeof parsed.activePage === 'string' ? parsed.activePage : '',
      openDesktopTabs: Array.isArray(parsed.openDesktopTabs)
        ? parsed.openDesktopTabs.filter((p: unknown): p is string => typeof p === 'string' && p.length > 0)
        : [],
      companionPage: typeof parsed.companionPage === 'string' && parsed.companionPage.length > 0
        ? parsed.companionPage
        : null,
      subTabs:
        parsed.subTabs && typeof parsed.subTabs === 'object' && !Array.isArray(parsed.subTabs)
          ? { ...(parsed.subTabs as Record<string, string>) }
          : {},
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveWorkspaceLayout(
  username: string | null | undefined,
  layout: {
    activePage: string;
    openDesktopTabs: string[];
    companionPage: string | null;
  }
): void {
  if (typeof window === 'undefined') return;
  try {
    const effectiveUsername = resolveEffectiveUsername(username);
    if (!effectiveUsername) return;

    const existing = loadWorkspaceState(effectiveUsername);
    const nextState: PersistedWorkspaceState = {
      username: effectiveUsername,
      activePage: layout.activePage,
      openDesktopTabs: Array.isArray(layout.openDesktopTabs) ? layout.openDesktopTabs : [],
      companionPage: layout.companionPage || null,
      subTabs: existing?.subTabs ? { ...existing.subTabs } : {},
      updatedAt: Date.now(),
    };
    localStorage.setItem(WMS_WORKSPACE_STATE_KEY, JSON.stringify(nextState));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function getSavedModuleSubTab<T extends string>(
  moduleKey: string,
  allowed: readonly T[],
  username?: string | null
): T | null {
  try {
    const state = loadWorkspaceState(username);
    const saved = state?.subTabs?.[moduleKey];
    if (saved && (allowed as readonly string[]).includes(saved)) {
      return saved as T;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveModuleSubTab(
  moduleKey: string,
  tabValue: string,
  username?: string | null
): void {
  if (typeof window === 'undefined' || !moduleKey || !tabValue) return;
  try {
    const effectiveUsername = resolveEffectiveUsername(username);
    if (!effectiveUsername) return;

    const existing = loadWorkspaceState(effectiveUsername);
    const nextState: PersistedWorkspaceState = {
      username: effectiveUsername,
      activePage: existing?.activePage || localStorage.getItem('wms_last_active_page') || 'dashboard',
      openDesktopTabs: existing?.openDesktopTabs || [],
      companionPage: existing?.companionPage || null,
      subTabs: {
        ...(existing?.subTabs || {}),
        [moduleKey]: tabValue,
      },
      updatedAt: Date.now(),
    };
    localStorage.setItem(WMS_WORKSPACE_STATE_KEY, JSON.stringify(nextState));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function clearWorkspaceState(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(WMS_WORKSPACE_STATE_KEY);
    sessionStorage.removeItem(WMS_POST_UPDATE_MARKER_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function markPostUpdateReload(fromVersion: string, toVersion: string): void {
  if (typeof window === 'undefined') return;
  try {
    const marker: PostUpdateReloadMarker = {
      fromVersion,
      toVersion,
      ts: Date.now(),
    };
    sessionStorage.setItem(WMS_POST_UPDATE_MARKER_KEY, JSON.stringify(marker));
  } catch {
    // Ignore storage errors
  }
}

export function consumePostUpdateReloadMarker(): PostUpdateReloadMarker | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(WMS_POST_UPDATE_MARKER_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(WMS_POST_UPDATE_MARKER_KEY);
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (Date.now() - Number(parsed.ts || 0) > POST_UPDATE_MARKER_TTL_MS) {
      return null;
    }
    return {
      fromVersion: String(parsed.fromVersion || ''),
      toVersion: String(parsed.toVersion || ''),
      ts: Number(parsed.ts || 0),
    };
  } catch {
    return null;
  }
}
