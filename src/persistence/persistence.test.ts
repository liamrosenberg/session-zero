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
  canEditCharacter,
  canManageCharacterEditors,
  isCampaignForeignKeyError,
  isEditingViaCharacterShare,
  isVisibleStandaloneCharacter,
  normalizeCampaignId,
  normalizeCharacterEditors,
  saveCharacter,
  updateCharacterEditors,
  type StoredCharacterRecord,
} from './storage';
import {
  canEditCampaign,
  createCampaign,
  isCampaignEditor,
  isPrimaryDm,
  listUserCampaigns,
  normalizeEditorUsernames,
  readJoinedCampaignIds,
  rememberJoinedCampaign,
  updateCampaignEditors,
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

  it('evaluates case-insensitive DM/Editor permissions and normalizes editor_usernames', () => {
    const campaign = {
      dm_username: 'LiamDM',
      editor_usernames: ['Alex', 'CoDM_Sam'],
    };

    expect(isPrimaryDm(campaign, 'liamdm')).toBe(true);
    expect(isPrimaryDm(campaign, 'Alex')).toBe(false);
    expect(isCampaignEditor(campaign, 'liamdm')).toBe(false);
    expect(isCampaignEditor(campaign, 'alex')).toBe(true);
    expect(isCampaignEditor(campaign, 'codm_sam')).toBe(true);
    expect(isCampaignEditor(campaign, 'randomPlayer')).toBe(false);

    expect(canEditCampaign(campaign, 'LIAMDM')).toBe(true);
    expect(canEditCampaign(campaign, 'ALEX')).toBe(true);
    expect(canEditCampaign(campaign, 'randomPlayer')).toBe(false);

    expect(
      normalizeEditorUsernames([' @Alex ', 'alex', 'LiamDM', '', '  @Jordan  '], 'LiamDM')
    ).toEqual(['Alex', 'Jordan']);
  });

  it('persists editor_usernames via updateCampaignEditors and shows editor campaigns in listUserCampaigns', async () => {
    const campId = '33333333-3333-4333-8333-333333333333';
    const baseCampaign = {
      id: campId,
      name: 'Co-DM Table',
      join_code: 'CODM99',
      dm_username: 'Liam',
      editor_usernames: [] as string[],
      initiative_state: { round: 1, activeIndex: 0, combatants: [] },
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    };

    let updatedPayload: Record<string, unknown> | null = null;
    mockFrom.mockReturnValue({
      update: (payload: Record<string, unknown>) => {
        updatedPayload = payload;
        return {
          eq: () => ({
            select: () => ({
              single: async () => ({
                data: { ...baseCampaign, ...payload },
                error: null,
              }),
            }),
          }),
        };
      },
    });

    const editRes = await updateCampaignEditors(baseCampaign, [' @Alice ', 'alice', 'Liam']);
    expect(editRes.backend).toBe('supabase');
    expect(editRes.campaign?.editor_usernames).toEqual(['Alice']);
    expect((updatedPayload as Record<string, unknown> | null)?.editor_usernames).toEqual(['Alice']);

    // Now simulate "alice" (lowercase, no characters, no localStorage joined IDs) loading campaigns
    window.localStorage.clear();
    mockFrom.mockReturnValue({
      select: () => ({
        ilike: () => ({
          order: async () => ({ data: [], error: null }),
        }),
        neq: () => ({
          order: async () => ({
            data: [
              { ...baseCampaign, editor_usernames: ['Alice'] },
              {
                ...baseCampaign,
                id: '44444444-4444-4444-8444-444444444444',
                name: 'Other Table',
                editor_usernames: ['SomeoneElse'],
              },
            ],
            error: null,
          }),
        }),
        in: () => ({
          order: async () => ({ data: [], error: null }),
        }),
      }),
    });

    const listRes = await listUserCampaigns('alice', []);
    expect(listRes.campaigns.map((c) => c.id)).toEqual([campId]);
    expect(listRes.campaigns[0].editor_usernames).toEqual(['Alice']);
  });

  it('enforces per-character editor_usernames permissions without granting campaign-wide rights', () => {
    const campaign = {
      dm_username: 'LiamDM',
      editor_usernames: ['CoDM'],
    };

    const charRec: StoredCharacterRecord = {
      id: 'char-shared-1',
      name: 'Bram',
      campaign_id: 'camp-1',
      username: 'PlayerOne',
      editor_usernames: ['HelperTwo'],
      data: makeTestCharacter({
        id: 'char-shared-1',
        name: 'Bram',
        campaignId: 'camp-1',
        ownerUsername: 'PlayerOne',
        editorUsernames: ['HelperTwo'],
      }),
      updated_at: '2026-01-01T00:00:00.000Z',
    };

    // Owner, per-character editor, DM, and Co-DM can edit the sheet; unrelated player cannot
    expect(canEditCharacter(charRec, campaign, 'playerone')).toBe(true);
    expect(canEditCharacter(charRec, campaign, 'helpertwo')).toBe(true);
    expect(canEditCharacter(charRec, campaign, 'liamdm')).toBe(true);
    expect(canEditCharacter(charRec, campaign, 'codm')).toBe(true);
    expect(canEditCharacter(charRec, campaign, 'otherplayer')).toBe(false);

    // Per-character editor does NOT gain campaign-wide (Initiative / Co-DM) rights
    expect(canEditCampaign(campaign, 'helpertwo')).toBe(false);

    // Only owner and DM/Co-DM manage per-character editors; per-character editor sees Shared badge
    expect(canManageCharacterEditors(charRec, campaign, 'playerone')).toBe(true);
    expect(canManageCharacterEditors(charRec, campaign, 'liamdm')).toBe(true);
    expect(canManageCharacterEditors(charRec, campaign, 'codm')).toBe(true);
    expect(canManageCharacterEditors(charRec, campaign, 'helpertwo')).toBe(false);

    expect(isEditingViaCharacterShare(charRec, campaign, 'helpertwo')).toBe(true);
    expect(isEditingViaCharacterShare(charRec, campaign, 'playerone')).toBe(false);
    expect(isEditingViaCharacterShare(charRec, campaign, 'liamdm')).toBe(false);
    expect(isEditingViaCharacterShare(charRec, campaign, 'codm')).toBe(false);

    expect(
      normalizeCharacterEditors([' @HelperTwo ', 'helpertwo', 'PlayerOne', ''], 'PlayerOne')
    ).toEqual(['HelperTwo']);
  });

  it('shows shared standalone characters in granted user list and persists updateCharacterEditors', async () => {
    const standaloneRec: StoredCharacterRecord = {
      id: 'char-standalone-1',
      name: 'Shared Hero',
      campaign_id: null,
      username: 'Liam',
      editor_usernames: ['Alex'],
      data: makeTestCharacter({
        id: 'char-standalone-1',
        name: 'Shared Hero',
        campaignId: null,
        ownerUsername: 'Liam',
        editorUsernames: ['Alex'],
      }),
      updated_at: '2026-01-01T00:00:00.000Z',
    };
    const legacyRec: StoredCharacterRecord = {
      ...standaloneRec,
      id: 'char-legacy-1',
      username: null,
      editor_usernames: [],
      data: makeTestCharacter({ id: 'char-legacy-1', ownerUsername: null, editorUsernames: [] }),
    };

    expect(isVisibleStandaloneCharacter(standaloneRec, 'liam')).toBe(true);
    expect(isVisibleStandaloneCharacter(standaloneRec, 'alex')).toBe(true);
    expect(isVisibleStandaloneCharacter(standaloneRec, 'stranger')).toBe(false);
    expect(isVisibleStandaloneCharacter(legacyRec, 'stranger')).toBe(true);

    let updatePayload: Record<string, unknown> | null = null;
    mockFrom.mockReturnValue({
      update: (payload: Record<string, unknown>) => {
        updatePayload = payload;
        return {
          eq: () => ({
            select: () => ({
              single: async () => ({
                data: { ...standaloneRec, ...payload },
                error: null,
              }),
            }),
          }),
        };
      },
    });

    const res = await updateCharacterEditors(standaloneRec, [' @Alex ', 'alex', 'Sam', 'Liam']);
    expect(res.backend).toBe('supabase');
    expect(res.record?.editor_usernames).toEqual(['Alex', 'Sam']);
    expect((updatePayload as Record<string, unknown> | null)?.editor_usernames).toEqual([
      'Alex',
      'Sam',
    ]);
  });
});
