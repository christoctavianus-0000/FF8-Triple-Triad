import {
  buildTripleTriadSummary,
  isDefaultStarterProfile,
  sanitizeProfile,
  type TripleTriadSaveSummary,
} from './profileStore';
import type { ProfileState } from '../types/tripleTriad';

export const AUTH_TOKEN_KEY = 'mini_game_auth_token_v1';
export const AUTH_USER_KEY = 'mini_game_auth_user_v1';
export const API_URL_OVERRIDE_KEY = 'mini_game_api_url_override';
export const FF8_SYNC_META_KEY = 'ff8_tt_cloud_sync_meta_v1';

export interface ArcadeUser {
  id: string;
  name: string;
  email: string;
}

export interface AuthProviders {
  emailPassword: boolean;
  github: boolean;
  google: boolean;
}

export interface TripleTriadSyncMeta {
  syncedRevision: number | null;
  lastSyncedAt: string | null;
  localDirty: boolean;
  localUpdatedAt: string | null;
  userId: string | null;
}

export interface TripleTriadCloudSaveSnapshot {
  revision: number;
  schemaVersion: number;
  profile: ProfileState;
  summary: TripleTriadSaveSummary;
  updatedAt: string;
}

export interface TripleTriadSyncConflict {
  localProfile: ProfileState;
  localSummary: TripleTriadSaveSummary;
  localUpdatedAt: string | null;
  serverSave: TripleTriadCloudSaveSnapshot;
}

export type SyncStatus =
  | 'signed_out'
  | 'unconfigured'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'conflict';

export type ReconcileResult =
  | {
      outcome: 'synced';
      action: 'uploaded_initial' | 'pulled_cloud' | 'pushed_local' | 'unchanged';
      profile: ProfileState;
      meta: TripleTriadSyncMeta;
    }
  | {
      outcome: 'conflict';
      conflict: TripleTriadSyncConflict;
      meta: TripleTriadSyncMeta;
    }
  | {
      outcome: 'unauthorized';
    }
  | {
      outcome: 'offline';
      error: string;
    };

export function createDefaultSyncMeta(): TripleTriadSyncMeta {
  return {
    syncedRevision: null,
    lastSyncedAt: null,
    localDirty: false,
    localUpdatedAt: null,
    userId: null,
  };
}

function normalizeUrl(raw: string | undefined | null): string {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function resolveApiBaseUrl(options?: {
  overrideUrl?: string | null;
  envUrl?: string | null;
  hostname?: string | null;
}): string {
  const override = normalizeUrl(options?.overrideUrl);
  if (override) return override;

  const envUrl = normalizeUrl(options?.envUrl);
  if (envUrl) return envUrl;

  const hostname = String(options?.hostname || '').toLowerCase();
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]') {
    return 'http://127.0.0.1:3001';
  }
  return '';
}

function readStorage(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (value === null || value === '') {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function loadStoredToken(): string | null {
  return readStorage(AUTH_TOKEN_KEY);
}

export function loadStoredUser(): ArcadeUser | null {
  const raw = readStorage(AUTH_USER_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ArcadeUser>;
    if (typeof parsed.id === 'string' && typeof parsed.email === 'string') {
      return {
        id: parsed.id,
        name: typeof parsed.name === 'string' ? parsed.name : parsed.email,
        email: parsed.email,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveAuthSession(token: string, user: ArcadeUser): void {
  writeStorage(AUTH_TOKEN_KEY, token);
  writeStorage(AUTH_USER_KEY, JSON.stringify(user));
}

export function clearAuthSession(): void {
  writeStorage(AUTH_TOKEN_KEY, null);
  writeStorage(AUTH_USER_KEY, null);
}

export function loadApiUrlOverride(): string {
  return readStorage(API_URL_OVERRIDE_KEY) || '';
}

export function saveApiUrlOverride(url: string | null): string {
  const normalized = normalizeUrl(url);
  writeStorage(API_URL_OVERRIDE_KEY, normalized || null);
  return normalized;
}

export function loadSyncMeta(): TripleTriadSyncMeta {
  const raw = readStorage(FF8_SYNC_META_KEY);
  if (!raw) return createDefaultSyncMeta();
  try {
    const parsed = JSON.parse(raw) as Partial<TripleTriadSyncMeta>;
    return {
      syncedRevision:
        typeof parsed.syncedRevision === 'number' && Number.isInteger(parsed.syncedRevision)
          ? parsed.syncedRevision
          : null,
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
      localDirty: Boolean(parsed.localDirty),
      localUpdatedAt: typeof parsed.localUpdatedAt === 'string' ? parsed.localUpdatedAt : null,
      userId: typeof parsed.userId === 'string' ? parsed.userId : null,
    };
  } catch {
    return createDefaultSyncMeta();
  }
}

export function saveSyncMeta(meta: TripleTriadSyncMeta): void {
  writeStorage(FF8_SYNC_META_KEY, JSON.stringify(meta));
}

export function markLocalProfileDirty(): TripleTriadSyncMeta {
  const prev = loadSyncMeta();
  const next: TripleTriadSyncMeta = {
    ...prev,
    localDirty: true,
    localUpdatedAt: new Date().toISOString(),
  };
  saveSyncMeta(next);
  return next;
}

export async function fetchAuthProviders(
  apiBaseUrl: string,
  fetchImpl: typeof fetch = fetch
): Promise<AuthProviders> {
  if (!apiBaseUrl) {
    return { emailPassword: true, github: false, google: false };
  }
  try {
    const res = await fetchImpl(`${apiBaseUrl}/api/auth/providers`);
    if (!res.ok) return { emailPassword: true, github: false, google: false };
    const data = (await res.json()) as Partial<AuthProviders>;
    return {
      emailPassword: true,
      github: Boolean(data.github),
      google: Boolean(data.google),
    };
  } catch {
    return { emailPassword: true, github: false, google: false };
  }
}

export async function signInWithEmail(
  apiBaseUrl: string,
  email: string,
  password: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ token: string; user: ArcadeUser }> {
  const res = await fetchImpl(`${apiBaseUrl}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email.trim(), password }),
  });

  const headerToken = res.headers.get('set-auth-token');
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    user?: ArcadeUser;
    message?: string;
    error?: string;
  };

  if (!res.ok) {
    throw new Error(data.message || data.error || 'Invalid email or password.');
  }
  const token = headerToken || data.token;
  if (!token || !data.user) {
    throw new Error('Server did not return a valid session token.');
  }
  return { token, user: data.user };
}

export async function signUpWithEmail(
  apiBaseUrl: string,
  name: string,
  email: string,
  password: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ token: string; user: ArcadeUser }> {
  const cleanEmail = email.trim();
  const displayName = name.trim() || cleanEmail.split('@')[0] || 'SeeD Cadet';
  const res = await fetchImpl(`${apiBaseUrl}/api/auth/sign-up/email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: displayName, email: cleanEmail, password }),
  });

  const headerToken = res.headers.get('set-auth-token');
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    user?: ArcadeUser;
    message?: string;
    error?: string;
  };

  if (!res.ok) {
    throw new Error(data.message || data.error || 'Could not create account.');
  }
  const token = headerToken || data.token;
  if (!token || !data.user) {
    throw new Error('Server did not return a valid session token.');
  }
  return { token, user: data.user };
}

export async function exchangeOAuthCode(
  apiBaseUrl: string,
  code: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ token: string; user: ArcadeUser } | null> {
  try {
    const res = await fetchImpl(`${apiBaseUrl}/api/oauth/exchange`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { token?: string; user?: ArcadeUser };
    if (!data.token || !data.user) return null;
    return { token: data.token, user: data.user };
  } catch {
    return null;
  }
}

export async function signOutFromServer(
  apiBaseUrl: string,
  token: string,
  fetchImpl: typeof fetch = fetch
): Promise<void> {
  if (!apiBaseUrl || !token) return;
  try {
    await fetchImpl(`${apiBaseUrl}/api/auth/sign-out`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // Ignore network failures during sign-out
  }
}

async function fetchRemoteTripleTriadSave(
  apiBaseUrl: string,
  token: string,
  fetchImpl: typeof fetch
): Promise<
  | { status: 'empty' }
  | { status: 'found'; save: TripleTriadCloudSaveSnapshot }
  | { status: 'unauthorized' }
> {
  const res = await fetchImpl(`${apiBaseUrl}/api/saves/ff8-tt`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) return { status: 'unauthorized' };
  if (!res.ok) throw new Error(`Cloud save fetch failed (${res.status}).`);

  const data = (await res.json()) as {
    exists?: boolean;
    revision?: number;
    schemaVersion?: number;
    state?: unknown;
    updatedAt?: string;
  };
  if (!data.exists) return { status: 'empty' };

  const sanitized = sanitizeProfile(data.state);
  return {
    status: 'found',
    save: {
      revision: typeof data.revision === 'number' ? data.revision : 1,
      schemaVersion: typeof data.schemaVersion === 'number' ? data.schemaVersion : 1,
      profile: sanitized,
      summary: buildTripleTriadSummary(sanitized),
      updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : new Date().toISOString(),
    },
  };
}

export async function putRemoteTripleTriadSave(params: {
  apiBaseUrl: string;
  token: string;
  profile: ProfileState;
  expectedRevision: number | null;
  force?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<
  | { ok: true; revision: number; updatedAt: string }
  | { ok: false; conflict: TripleTriadCloudSaveSnapshot }
  | { ok: false; unauthorized: true }
> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const res = await fetchImpl(`${params.apiBaseUrl}/api/saves/ff8-tt`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.token}`,
    },
    body: JSON.stringify({
      schemaVersion: 1,
      expectedRevision: params.expectedRevision,
      force: Boolean(params.force),
      state: params.profile,
    }),
  });

  if (res.status === 401) {
    return { ok: false, unauthorized: true };
  }

  if (res.status === 409) {
    const body = (await res.json()) as {
      serverSave?: {
        revision?: number;
        schemaVersion?: number;
        state?: unknown;
        updatedAt?: string;
      };
    };
    const sanitized = sanitizeProfile(body.serverSave?.state);
    return {
      ok: false,
      conflict: {
        revision: typeof body.serverSave?.revision === 'number' ? body.serverSave.revision : 1,
        schemaVersion:
          typeof body.serverSave?.schemaVersion === 'number' ? body.serverSave.schemaVersion : 1,
        profile: sanitized,
        summary: buildTripleTriadSummary(sanitized),
        updatedAt:
          typeof body.serverSave?.updatedAt === 'string'
            ? body.serverSave.updatedAt
            : new Date().toISOString(),
      },
    };
  }

  if (!res.ok) {
    throw new Error(`Cloud save upload failed (${res.status}).`);
  }

  const data = (await res.json()) as { revision: number; updatedAt: string };
  return {
    ok: true,
    revision: data.revision,
    updatedAt: data.updatedAt,
  };
}

export async function reconcileTripleTriadSave(params: {
  apiBaseUrl: string;
  token: string;
  userId: string;
  localProfile: ProfileState;
  meta: TripleTriadSyncMeta;
  fetchImpl?: typeof fetch;
}): Promise<ReconcileResult> {
  const fetchImpl = params.fetchImpl ?? fetch;
  try {
    const remote = await fetchRemoteTripleTriadSave(params.apiBaseUrl, params.token, fetchImpl);
    if (remote.status === 'unauthorized') {
      return { outcome: 'unauthorized' };
    }

    const switchingUser =
      params.meta.userId !== null && params.meta.userId !== params.userId;
    const effectiveMeta: TripleTriadSyncMeta = switchingUser
      ? {
          syncedRevision: null,
          lastSyncedAt: null,
          localDirty: !isDefaultStarterProfile(params.localProfile),
          localUpdatedAt: params.meta.localUpdatedAt,
          userId: params.userId,
        }
      : { ...params.meta, userId: params.userId };

    if (remote.status === 'empty') {
      const pushed = await putRemoteTripleTriadSave({
        apiBaseUrl: params.apiBaseUrl,
        token: params.token,
        profile: params.localProfile,
        expectedRevision: null,
        fetchImpl,
      });
      if ('unauthorized' in pushed) return { outcome: 'unauthorized' };
      if (!pushed.ok) {
        return {
          outcome: 'conflict',
          conflict: {
            localProfile: params.localProfile,
            localSummary: buildTripleTriadSummary(params.localProfile),
            localUpdatedAt: effectiveMeta.localUpdatedAt,
            serverSave: pushed.conflict,
          },
          meta: effectiveMeta,
        };
      }
      return {
        outcome: 'synced',
        action: 'uploaded_initial',
        profile: params.localProfile,
        meta: {
          syncedRevision: pushed.revision,
          lastSyncedAt: pushed.updatedAt,
          localDirty: false,
          localUpdatedAt: pushed.updatedAt,
          userId: params.userId,
        },
      };
    }

    const serverSave = remote.save;

    if (
      isDefaultStarterProfile(params.localProfile) ||
      (!effectiveMeta.localDirty && effectiveMeta.syncedRevision !== null)
    ) {
      const unchanged =
        effectiveMeta.syncedRevision === serverSave.revision &&
        JSON.stringify(params.localProfile) === JSON.stringify(serverSave.profile);
      return {
        outcome: 'synced',
        action: unchanged ? 'unchanged' : 'pulled_cloud',
        profile: serverSave.profile,
        meta: {
          syncedRevision: serverSave.revision,
          lastSyncedAt: serverSave.updatedAt,
          localDirty: false,
          localUpdatedAt: serverSave.updatedAt,
          userId: params.userId,
        },
      };
    }

    if (effectiveMeta.syncedRevision === serverSave.revision) {
      const pushed = await putRemoteTripleTriadSave({
        apiBaseUrl: params.apiBaseUrl,
        token: params.token,
        profile: params.localProfile,
        expectedRevision: effectiveMeta.syncedRevision,
        fetchImpl,
      });
      if ('unauthorized' in pushed) return { outcome: 'unauthorized' };
      if (pushed.ok) {
        return {
          outcome: 'synced',
          action: 'pushed_local',
          profile: params.localProfile,
          meta: {
            syncedRevision: pushed.revision,
            lastSyncedAt: pushed.updatedAt,
            localDirty: false,
            localUpdatedAt: pushed.updatedAt,
            userId: params.userId,
          },
        };
      }
      return {
        outcome: 'conflict',
        conflict: {
          localProfile: params.localProfile,
          localSummary: buildTripleTriadSummary(params.localProfile),
          localUpdatedAt: effectiveMeta.localUpdatedAt,
          serverSave: pushed.conflict,
        },
        meta: effectiveMeta,
      };
    }

    if (JSON.stringify(params.localProfile) === JSON.stringify(serverSave.profile)) {
      return {
        outcome: 'synced',
        action: 'unchanged',
        profile: serverSave.profile,
        meta: {
          syncedRevision: serverSave.revision,
          lastSyncedAt: serverSave.updatedAt,
          localDirty: false,
          localUpdatedAt: serverSave.updatedAt,
          userId: params.userId,
        },
      };
    }

    return {
      outcome: 'conflict',
      conflict: {
        localProfile: params.localProfile,
        localSummary: buildTripleTriadSummary(params.localProfile),
        localUpdatedAt: effectiveMeta.localUpdatedAt,
        serverSave,
      },
      meta: effectiveMeta,
    };
  } catch (err) {
    return {
      outcome: 'offline',
      error: err instanceof Error ? err.message : 'Unable to reach cloud save server.',
    };
  }
}

export async function resolveTripleTriadConflict(params: {
  choice: 'keep_cloud' | 'use_local';
  apiBaseUrl: string;
  token: string;
  userId: string;
  conflict: TripleTriadSyncConflict;
  fetchImpl?: typeof fetch;
}): Promise<ReconcileResult> {
  const fetchImpl = params.fetchImpl ?? fetch;
  if (params.choice === 'keep_cloud') {
    return {
      outcome: 'synced',
      action: 'pulled_cloud',
      profile: params.conflict.serverSave.profile,
      meta: {
        syncedRevision: params.conflict.serverSave.revision,
        lastSyncedAt: params.conflict.serverSave.updatedAt,
        localDirty: false,
        localUpdatedAt: params.conflict.serverSave.updatedAt,
        userId: params.userId,
      },
    };
  }

  try {
    const pushed = await putRemoteTripleTriadSave({
      apiBaseUrl: params.apiBaseUrl,
      token: params.token,
      profile: params.conflict.localProfile,
      expectedRevision: params.conflict.serverSave.revision,
      force: true,
      fetchImpl,
    });
    if ('unauthorized' in pushed) return { outcome: 'unauthorized' };
    if (!pushed.ok) {
      return {
        outcome: 'conflict',
        conflict: {
          ...params.conflict,
          serverSave: pushed.conflict,
        },
        meta: loadSyncMeta(),
      };
    }
    return {
      outcome: 'synced',
      action: 'pushed_local',
      profile: params.conflict.localProfile,
      meta: {
        syncedRevision: pushed.revision,
        lastSyncedAt: pushed.updatedAt,
        localDirty: false,
        localUpdatedAt: pushed.updatedAt,
        userId: params.userId,
      },
    };
  } catch (err) {
    return {
      outcome: 'offline',
      error: err instanceof Error ? err.message : 'Unable to reach cloud save server.',
    };
  }
}
