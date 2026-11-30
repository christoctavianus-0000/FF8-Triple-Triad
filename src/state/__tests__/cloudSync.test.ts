import { describe, expect, it, vi } from 'vitest';
import {
  buildTripleTriadSummary,
  createDefaultProfile,
  isDefaultStarterProfile,
} from '../profileStore';
import {
  createDefaultSyncMeta,
  reconcileTripleTriadSave,
  resolveApiBaseUrl,
  resolveTripleTriadConflict,
} from '../cloudSync';

describe('FF8 Triple Triad Cloud Sync & Reconciliation', () => {
  it('resolves API URLs and detects default vs progressed profiles', () => {
    expect(resolveApiBaseUrl({ hostname: 'localhost' })).toBe('http://127.0.0.1:3001');
    expect(
      resolveApiBaseUrl({
        hostname: 'christoctavianus-0000.github.io',
        envUrl: 'https://mini-game-api.vercel.app/',
      })
    ).toBe('https://mini-game-api.vercel.app');

    const starter = createDefaultProfile();
    expect(isDefaultStarterProfile(starter)).toBe(true);

    const progressed = {
      ...starter,
      defeatedNpcIds: ['balamb-gatekeeper'],
      ccGroupStage: 1,
      stats: { ...starter.stats, wins: 1 },
    };
    expect(isDefaultStarterProfile(progressed)).toBe(false);
    expect(buildTripleTriadSummary(progressed)).toMatchObject({
      cardsCollected: 7,
      totalCards: 110,
      defeatedNpcs: 1,
      ccGroupStage: 1,
      wins: 1,
    });
  });

  it('uploads local save when cloud is empty and pulls cloud when local is starter', async () => {
    const localProgressed = {
      ...createDefaultProfile(),
      defeatedNpcIds: ['balamb-gatekeeper'],
      stats: { ...createDefaultProfile().stats, wins: 2 },
    };

    const uploadFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ exists: false, gameSlug: 'ff8-tt' }), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ gameSlug: 'ff8-tt', revision: 1, updatedAt: '2026-11-30T12:00:00.000Z' }),
          { status: 200 }
        )
      );

    const uploaded = await reconcileTripleTriadSave({
      apiBaseUrl: 'https://mini-game-api.vercel.app',
      token: 'tok-1',
      userId: 'user-1',
      localProfile: localProgressed,
      meta: createDefaultSyncMeta(),
      fetchImpl: uploadFetch as unknown as typeof fetch,
    });
    expect(uploaded.outcome).toBe('synced');
    if (uploaded.outcome === 'synced') {
      expect(uploaded.action).toBe('uploaded_initial');
      expect(uploaded.meta.syncedRevision).toBe(1);
    }

    const pullFetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          exists: true,
          gameSlug: 'ff8-tt',
          revision: 3,
          schemaVersion: 1,
          state: localProgressed,
          updatedAt: '2026-11-30T12:05:00.000Z',
        }),
        { status: 200 }
      )
    );
    const pulled = await reconcileTripleTriadSave({
      apiBaseUrl: 'https://mini-game-api.vercel.app',
      token: 'tok-1',
      userId: 'user-1',
      localProfile: createDefaultProfile(),
      meta: createDefaultSyncMeta(),
      fetchImpl: pullFetch as unknown as typeof fetch,
    });
    expect(pulled.outcome).toBe('synced');
    if (pulled.outcome === 'synced') {
      expect(pulled.action).toBe('pulled_cloud');
      expect(pulled.profile.defeatedNpcIds).toContain('balamb-gatekeeper');
    }
  });

  it('detects divergence conflicts and resolves both Keep Cloud and Use Local', async () => {
    const base = createDefaultProfile();
    const localProfile = {
      ...base,
      defeatedNpcIds: ['balamb-gatekeeper'],
      stats: { ...base.stats, wins: 1 },
    };
    const cloudProfile = {
      ...base,
      defeatedNpcIds: ['balamb-gatekeeper', 'ma-dincht'],
      ccGroupStage: 2,
      stats: { ...base.stats, wins: 4 },
    };

    const mockFetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          exists: true,
          gameSlug: 'ff8-tt',
          revision: 4,
          schemaVersion: 1,
          state: cloudProfile,
          updatedAt: '2026-11-30T12:15:00.000Z',
        }),
        { status: 200 }
      )
    );

    const res = await reconcileTripleTriadSave({
      apiBaseUrl: 'https://mini-game-api.vercel.app',
      token: 'tok-1',
      userId: 'user-1',
      localProfile,
      meta: { ...createDefaultSyncMeta(), syncedRevision: 1, localDirty: true, userId: 'user-1' },
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(res.outcome).toBe('conflict');
    if (res.outcome !== 'conflict') return;

    const keepCloud = await resolveTripleTriadConflict({
      choice: 'keep_cloud',
      apiBaseUrl: 'https://mini-game-api.vercel.app',
      token: 'tok-1',
      userId: 'user-1',
      conflict: res.conflict,
    });
    expect(keepCloud.outcome).toBe('synced');
    if (keepCloud.outcome === 'synced') {
      expect(keepCloud.profile.ccGroupStage).toBe(2);
    }

    const forceFetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ gameSlug: 'ff8-tt', revision: 5, updatedAt: '2026-11-30T12:20:00.000Z' }),
        { status: 200 }
      )
    );
    const useLocal = await resolveTripleTriadConflict({
      choice: 'use_local',
      apiBaseUrl: 'https://mini-game-api.vercel.app',
      token: 'tok-1',
      userId: 'user-1',
      conflict: res.conflict,
      fetchImpl: forceFetch as unknown as typeof fetch,
    });
    expect(useLocal.outcome).toBe('synced');
    if (useLocal.outcome === 'synced') {
      expect(useLocal.meta.syncedRevision).toBe(5);
      expect(useLocal.profile.stats.wins).toBe(1);
    }
  });
});
