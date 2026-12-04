import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CharacterState } from '../types/character';

// Mock localStorage in Node test environment
class MemoryStorage implements Storage {
  private store = new Map<string, string>();
  get length() {
    return this.store.size;
  }
  clear() {
    this.store.clear();
  }
  getItem(key: string) {
    return this.store.has(key) ? this.store.get(key)! : null;
  }
  key(index: number) {
    return [...this.store.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.store.delete(key);
  }
  setItem(key: string, value: string) {
    this.store.set(key, value);
  }
}

const mockFrom = vi.fn();

vi.mock('./supabaseClient', () => ({
  isSupabaseConfigured: true,
  supabase: {
    from: (...args: unknown[]) => mockFrom(...args),
  },
}));

import {
  isCampaignForeignKeyError,
  normalizeCampaignId,
  saveCharacter,
} from './storage';
import {
  createCampaign,
  listUserCampaigns,
  readJoinedCampaignIds,
  rememberJoinedCampaign,
} from './campaigns';

function makeTestCharacter(overrides: Partial<CharacterState> = {}): CharacterState {
  return {
    id: 'char-1',
    name: 'Lyra',
    campaignId: null,
    ownerUsername: 'liam',
    ruleset: '2024',
    speciesId: 'human-xphb',
    speciesSubOptionId: null,
    classes: [{ classId: 'fighter-xphb', subclassId: null, level: 1 }],
    backgroundId: 'soldier-xphb',
    baseAbilities: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 },
    armorId: 'none',
    hasShield: false,
    inventory: [],
    customItems: [],
    currency: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 },
    hpMethod: 'average',
    hpRolls: [],
    customBaseHp: null,
    currentHp: null,
    tempHp: 0,
    deathSaves: { successes: 0, failures: 0 },
    conditions: [],
    exhaustion: 0,
    heroicInspiration: false,
    activeBuffs: [],
    concentratingSpell: null,
    expendedSpellSlots: {},
    expendedPactSlots: 0,
    expendedMysticArcanum: [],
    expendedResources: {},
    expendedHitDice: {},
    wizardSpellbook: [],
    customResources: [],
    notes: '',
    choices: { selections: {}, asiChoices: {} },
    ...overrides,
  };
}

describe('Campaign & Character Supabase Persistence Safeguards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const mem = new MemoryStorage();
    vi.stubGlobal('window', { localStorage: mem });
  });

  it('normalizes empty strings and undefined campaign IDs to null and detects 23503 FK errors', () => {
    expect(normalizeCampaignId('')).toBeNull();
    expect(normalizeCampaignId('   ')).toBeNull();
    expect(normalizeCampaignId(undefined)).toBeNull();
    expect(normalizeCampaignId(null)).toBeNull();
    expect(normalizeCampaignId('  camp-123  ')).toBe('camp-123');

    expect(
      isCampaignForeignKeyError({
        code: '23503',
        message: 'insert or update on table "characters" violates foreign key constraint "characters_campaign_id_fkey"',
      })
    ).toBe(true);
    expect(
      isCampaignForeignKeyError({
        code: '42501',
        message: 'permission denied',
      })
    ).toBe(false);
  });

  it('surfaces Supabase error on createCampaign failure without falling back to a fake local campaign_id', async () => {
    mockFrom.mockReturnValue({
      insert: () => ({
        select: () => ({
          single: async () => ({
            data: null,
            error: {
              code: '42501',
              message: 'new row violates row-level security policy for table "campaigns"',
            },
          }),
        }),
      }),
    });

    const res = await createCampaign('Curse of Strahd', 'liam');

    expect(res.campaign).toBeNull();
    expect(res.backend).toBe('supabase');
    expect(res.error).toContain('row-level security policy');
    expect(res.error).toContain('42501');
    // Must NOT have stored a fake local campaign or joined ID
    expect(readJoinedCampaignIds()).toEqual([]);
    expect(window.localStorage.getItem('session-zero.campaigns.v1')).toBeNull();
  });

  it('normalizes empty campaignId to null and retries with campaign_id: null on 23503 FK violation', async () => {
    const upsertPayloads: Array<Record<string, unknown>> = [];

    // 1. Test empty string normalization -> sends campaign_id: null directly
    mockFrom.mockReturnValue({
      upsert: (payload: Record<string, unknown>) => {
        upsertPayloads.push(payload);
        return {
          select: () => ({
            single: async () => ({
              data: {
                id: payload.id,
                name: payload.name,
                campaign_id: payload.campaign_id,
                username: payload.username ?? null,
                data: payload.data,
                updated_at: payload.updated_at,
              },
              error: null,
            }),
          }),
        };
      },
    });

    const emptyRes = await saveCharacter(makeTestCharacter({ campaignId: '' }), 'liam');
    expect(upsertPayloads[0].campaign_id).toBeNull();
    expect(emptyRes.record.campaign_id).toBeNull();
    expect(emptyRes.detachedFromMissingCampaign).toBeUndefined();

    // 2. Test 23503 FK violation -> retries automatically with campaign_id: null and returns notice
    upsertPayloads.length = 0;
    let attempt = 0;
    mockFrom.mockReturnValue({
      upsert: (payload: Record<string, unknown>) => {
        upsertPayloads.push(payload);
        attempt += 1;
        return {
          select: () => ({
            single: async () => {
              if (attempt === 1) {
                return {
                  data: null,
                  error: {
                    code: '23503',
                    message:
                      'insert or update on table "characters" violates foreign key constraint "characters_campaign_id_fkey"',
                  },
                };
              }
              return {
                data: {
                  id: payload.id,
                  name: payload.name,
                  campaign_id: payload.campaign_id,
                  username: payload.username ?? null,
                  data: payload.data,
                  updated_at: payload.updated_at,
                },
                error: null,
              };
            },
          }),
        };
      },
    });

    const fkRes = await saveCharacter(
      makeTestCharacter({ campaignId: 'deleted-camp-uuid' }),
      'liam'
    );

    expect(upsertPayloads).toHaveLength(2);
    expect(upsertPayloads[0].campaign_id).toBe('deleted-camp-uuid');
    expect(upsertPayloads[1].campaign_id).toBeNull();
    expect((upsertPayloads[1].data as CharacterState).campaignId).toBeNull();
    expect(fkRes.backend).toBe('supabase');
    expect(fkRes.record.campaign_id).toBeNull();
    expect(fkRes.detachedFromMissingCampaign).toBe(true);
    expect(fkRes.detachedCampaignId).toBe('deleted-camp-uuid');
    expect(fkRes.notice).toContain('standalone');
  });

  it('prunes non-existent campaign IDs from localStorage on campaign sync', async () => {
    const validId = '11111111-1111-4111-8111-111111111111';
    const staleId = '22222222-2222-4222-8222-222222222222';

    rememberJoinedCampaign(validId);
    rememberJoinedCampaign(staleId);
    window.localStorage.setItem(
      'session-zero.campaigns.v1',
      JSON.stringify([
        {
          id: validId,
          name: 'Active Table',
          join_code: 'ABC123',
          dm_username: 'otherdm',
          initiative_state: { round: 1, activeIndex: 0, combatants: [] },
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-01T00:00:00.000Z',
        },
        {
          id: staleId,
          name: 'Ghost Campaign',
          join_code: 'GHOST1',
          dm_username: 'liam',
          initiative_state: { round: 1, activeIndex: 0, combatants: [] },
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-01T00:00:00.000Z',
        },
      ])
    );
    window.localStorage.setItem(
      'session-zero.characters.v1',
      JSON.stringify([
        {
          id: 'char-stale',
          name: 'Orphan Hero',
          campaign_id: staleId,
          username: 'liam',
          data: makeTestCharacter({ id: 'char-stale', name: 'Orphan Hero', campaignId: staleId }),
          updated_at: '2026-01-01T00:00:00.000Z',
        },
      ])
    );

    mockFrom.mockReturnValue({
      select: () => ({
        ilike: () => ({
          order: async () => ({ data: [], error: null }),
        }),
        in: () => ({
          order: async () => ({
            data: [
              {
                id: validId,
                name: 'Active Table',
                join_code: 'ABC123',
                dm_username: 'otherdm',
                initiative_state: { round: 1, activeIndex: 0, combatants: [] },
                created_at: '2026-01-01T00:00:00.000Z',
                updated_at: '2026-01-02T00:00:00.000Z',
              },
            ],
            error: null,
          }),
        }),
      }),
    });

    const res = await listUserCampaigns('liam', [staleId]);

    expect(res.backend).toBe('supabase');
    expect(res.campaigns.map((c) => c.id)).toEqual([validId]);
    expect(res.prunedCampaignIds).toEqual([staleId]);

    // Verify all 3 localStorage stores pruned the missing campaign ID
    expect(readJoinedCampaignIds()).toEqual([validId]);
    const cachedCamps = JSON.parse(window.localStorage.getItem('session-zero.campaigns.v1') || '[]');
    expect(cachedCamps.map((c: { id: string }) => c.id)).toEqual([validId]);
    const cachedChars = JSON.parse(
      window.localStorage.getItem('session-zero.characters.v1') || '[]'
    );
    expect(cachedChars[0].campaign_id).toBeNull();
    expect(cachedChars[0].data.campaignId).toBeNull();
  });
});
