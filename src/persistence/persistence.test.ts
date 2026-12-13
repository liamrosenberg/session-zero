import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CharacterState } from '../types/character';
import type { MonsterIndexEntry } from '../types/monster';
import {
  dedupeFamiliarMonstersByEdition,
  getEligibleFamiliarPresetForms,
  isMonsterEligibleForFindFamiliar,
} from '../rules/companions';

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
const mockChannel = vi.fn();
const mockRemoveChannel = vi.fn();

vi.mock('./supabaseClient', () => ({
  isSupabaseConfigured: true,
  supabase: {
    from: (...args: unknown[]) => mockFrom(...args),
    channel: (...args: unknown[]) => mockChannel(...args),
    removeChannel: (...args: unknown[]) => mockRemoveChannel(...args),
  },
}));

import {
  REALTIME_BACKOFF_STEPS_MS,
  acceptCharacterTransfer,
  canEditCharacter,
  canManageCharacterEditors,
  cancelCharacterTransfer,
  clearLocalCharacterCache,
  computeRealtimeBackoffMs,
  denyCharacterTransfer,
  forceReconnectRealtime,
  getRealtimeConnectionState,
  getUserCharacterCampaignIds,
  isCampaignForeignKeyError,
  isEditingViaCharacterShare,
  isPendingTransferRecipient,
  isRemoteTimestampNewer,
  isVisibleStandaloneCharacter,
  listCharacters,
  markCharacterRealtimeEventSeen,
  normalizeCampaignId,
  normalizeCharacterEditors,
  requestCharacterTransfer,
  resetSharedCharactersRealtimeForTests,
  resetSupabaseSchemaProbe,
  saveCharacter,
  setRealtimeBrowserOnline,
  shouldApplyWakeupCharacterRefresh,
  subscribeToCampaignSync,
  subscribeToRealtimeConnectionState,
  subscribeToUserCharacters,
  updateCharacterEditors,
  type RealtimeConnectionState,
  type StoredCharacterRecord,
} from './storage';
import {
  CHARACTER_EXPORT_FORMAT,
  MAX_IMPORT_FILE_BYTES,
  buildCharacterExportPayload,
  parseImportedCharacterJson,
  sanitizeCharacterFilename,
} from './exportImport';
import {
  CAMPAIGN_BACKUP_FORMAT,
  CAMPAIGN_BACKUP_VERSION,
  buildCampaignBackupBundle,
  parseCampaignBackupJson,
  prepareImportedCampaign,
  prepareRestoredSharedData,
  sanitizeCampaignBackupFilename,
} from './campaignBackup';
import {
  getCompendiumSnapshot,
  loadCompendiumData,
  resetCompendiumLoaderForTests,
} from '../data/loader';
import { normalizeCharacterState } from './normalizer';
import {
  duplicateEncounterPreset,
  renameEncounterPreset,
  snapshotMonstersToPreset,
} from '../utils/initiativeHelpers';
import {
  isSourceAllowed,
  normalizeAllowedSources,
  resolveEffectiveSourceSet,
} from '../data/sources';
import {
  addCampaignMembers,
  canEditCampaign,
  clearLocalCampaignCache,
  collectCampaignMembers,
  createCampaign,
  createEmptySharedData,
  deleteCampaign,
  escapeLikePattern,
  fetchCampaignByIdWithStatus,
  isCampaignEditor,
  isCampaignMember,
  isPrimaryDm,
  joinCampaignByCode,
  leaveCampaign,
  listUserCampaigns,
  normalizeCampaignSharedData,
  normalizeEditorUsernames,
  normalizeInitiativeState,
  readJoinedCampaignIds,
  regenerateCampaignJoinCode,
  rememberJoinedCampaign,
  removeCampaignMember,
  sanitizeCampaignForUser,
  saveCampaignSharedData,
  updateCampaignAllowedSources,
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

    rememberJoinedCampaign(validId, 'liam');
    rememberJoinedCampaign(staleId, 'liam');
    window.localStorage.setItem(
      'session-zero.campaigns.v1',
      JSON.stringify([
        {
          id: validId,
          name: 'Active Table',
          join_code: 'ABC123',
          dm_username: 'otherdm',
          editor_usernames: [],
          member_usernames: ['liam'],
          initiative_state: { round: 1, activeIndex: 0, combatants: [] },
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-01T00:00:00.000Z',
        },
        {
          id: staleId,
          name: 'Ghost Campaign',
          join_code: 'GHOST1',
          dm_username: 'liam',
          editor_usernames: [],
          member_usernames: [],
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
          editor_usernames: [],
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
        neq: () => ({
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
                editor_usernames: [],
                member_usernames: ['liam'],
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
    expect(readJoinedCampaignIds('liam')).toEqual([validId]);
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
      member_usernames: [] as string[],
      allowed_sources: null as string[] | null,
      shared_data: createEmptySharedData(),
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

  it('strictly restricts campaign visibility via isCampaignMember, per-user storage, and persists Join/Leave', async () => {
    const campA = {
      id: 'aaaa1111-1111-4111-8111-111111111111',
      name: 'Liam Secret Game',
      join_code: 'SECR3T',
      dm_username: 'Liam',
      editor_usernames: ['CoDM'],
      member_usernames: ['JoinedPlayer'],
      allowed_sources: null as string[] | null,
      shared_data: createEmptySharedData(),
      initiative_state: { round: 1, activeIndex: 0, combatants: [] },
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    };

    // isCampaignMember checks
    expect(isCampaignMember(campA, 'liam', [])).toBe(true);
    expect(isCampaignMember(campA, 'codm', [])).toBe(true);
    expect(isCampaignMember(campA, 'joinedplayer', [])).toBe(true);
    expect(isCampaignMember(campA, 'outsider', [campA.id])).toBe(true);
    expect(isCampaignMember(campA, 'outsider', [])).toBe(false);

    // getUserCharacterCampaignIds only returns campaigns where user owns or edits a character
    const allChars: StoredCharacterRecord[] = [
      {
        id: 'c1',
        name: 'Liam PC',
        campaign_id: campA.id,
        username: 'Liam',
        editor_usernames: ['SharedHelper'],
        data: makeTestCharacter({ id: 'c1', campaignId: campA.id, ownerUsername: 'Liam' }),
        updated_at: '2026-01-01T00:00:00.000Z',
      },
    ];
    expect(getUserCharacterCampaignIds(allChars, 'liam')).toEqual([campA.id]);
    expect(getUserCharacterCampaignIds(allChars, 'sharedhelper')).toEqual([campA.id]);
    expect(getUserCharacterCampaignIds(allChars, 'outsider')).toEqual([]);

    // Per-user localStorage isolation: Liam's joined cache and legacy global key must NOT leak to outsider
    window.localStorage.setItem('session-zero.joined-campaigns.v1', JSON.stringify([campA.id]));
    rememberJoinedCampaign(campA.id, 'Liam');
    window.localStorage.setItem('session-zero.campaigns.v1', JSON.stringify([campA]));

    mockFrom.mockReturnValue({
      select: () => ({
        ilike: () => ({ order: async () => ({ data: [], error: null }) }),
        neq: () => ({ order: async () => ({ data: [campA], error: null }) }),
        in: () => ({ order: async () => ({ data: [campA], error: null }) }),
      }),
    });

    const outsiderRes = await listUserCampaigns('outsider', []);
    expect(outsiderRes.campaigns).toEqual([]);
    expect(window.localStorage.getItem('session-zero.joined-campaigns.v1')).toBeNull();

    // Join Campaign appends username to member_usernames in Supabase and scopes localStorage per user
    let lastMemberUpdate: string[] | null = null;
    mockFrom.mockReturnValue({
      select: () => ({
        ilike: () => ({
          maybeSingle: async () => ({ data: campA, error: null }),
        }),
      }),
      update: (payload: { member_usernames?: string[] }) => {
        lastMemberUpdate = payload.member_usernames ?? null;
        return {
          eq: () => ({
            select: () => ({
              single: async () => ({
                data: { ...campA, member_usernames: payload.member_usernames ?? [] },
                error: null,
              }),
            }),
          }),
        };
      },
    });

    const joinRes = await joinCampaignByCode('secr3t', 'NewPlayer');
    expect(joinRes.campaign).not.toBeNull();
    expect(lastMemberUpdate).toEqual(['JoinedPlayer', 'NewPlayer']);
    expect(readJoinedCampaignIds('NewPlayer')).toEqual([campA.id]);
    expect(readJoinedCampaignIds('outsider')).toEqual([]);

    // Leave Campaign removes username from member_usernames in Supabase and user's localStorage
    const leaveRes = await leaveCampaign(joinRes.campaign!, 'newplayer');
    expect(leaveRes.campaign?.member_usernames).toEqual(['JoinedPlayer']);
    expect(lastMemberUpdate).toEqual(['JoinedPlayer']);
    expect(readJoinedCampaignIds('NewPlayer')).toEqual([]);
  });

  it('builds formatted JSON export envelopes and imports wrapped, raw, and legacy character JSON safely', () => {
    expect(sanitizeCharacterFilename('Aelindra "Star" Vance / Lv 5!')).toBe(
      'aelindra-star-vance-lv-5.json'
    );
    expect(sanitizeCharacterFilename('   !!!   ')).toBe('character.json');

    const original = makeTestCharacter({
      id: 'orig-id-1234',
      name: 'Aelindra Vance',
      ownerUsername: 'OldOwner',
      editorUsernames: ['OldHelper'],
      campaignId: 'old-campaign-id',
      classes: [{ classId: 'wizard-xphb', subclassId: null, level: 5 }],
    });

    const envelope = buildCharacterExportPayload(original);
    expect(envelope.format).toBe(CHARACTER_EXPORT_FORMAT);
    expect(envelope.name).toBe('Aelindra Vance');
    expect(typeof envelope.exportedAt).toBe('string');
    expect(envelope.data.classes[0].classId).toBe('wizard-xphb');

    // 1. Import wrapped export into a campaign -> fresh UUID, current user owner, reset editors, target campaign
    const wrappedRes = parseImportedCharacterJson(JSON.stringify(envelope), {
      currentUsername: 'NewPlayer',
      campaignId: 'target-camp-99',
    });
    expect('character' in wrappedRes).toBe(true);
    if ('character' in wrappedRes) {
      expect(wrappedRes.character.id).not.toBe('orig-id-1234');
      expect(wrappedRes.character.name).toBe('Aelindra Vance');
      expect(wrappedRes.character.ownerUsername).toBe('NewPlayer');
      expect(wrappedRes.character.editorUsernames).toEqual([]);
      expect(wrappedRes.character.campaignId).toBe('target-camp-99');
      expect(wrappedRes.character.classes[0].level).toBe(5);
    }

    // 2. Import raw legacy single-class CharacterState into Standalone -> normalizes cleanly
    const legacyRaw = JSON.stringify({
      id: 'legacy-1',
      name: 'Old Fighter',
      ruleset: '2014',
      classId: 'fighter-phb',
      level: 3,
      baseAbilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
    });
    const rawRes = parseImportedCharacterJson(legacyRaw, {
      currentUsername: 'SoloUser',
      campaignId: null,
    });
    expect('character' in rawRes).toBe(true);
    if ('character' in rawRes) {
      expect(rawRes.character.id).not.toBe('legacy-1');
      expect(rawRes.character.classes).toEqual([
        { classId: 'fighter-phb', subclassId: null, level: 3 },
      ]);
      expect(rawRes.character.ownerUsername).toBe('SoloUser');
      expect(rawRes.character.campaignId).toBeNull();
      expect(rawRes.character.editorUsernames).toEqual([]);
    }

    // 3. Invalid inputs return clear non-crashing errors
    expect('error' in parseImportedCharacterJson('{not valid json', { currentUsername: 'a', campaignId: null })).toBe(true);
    expect('error' in parseImportedCharacterJson('{"foo":"bar"}', { currentUsername: 'a', campaignId: null })).toBe(true);
    expect('error' in parseImportedCharacterJson('[]', { currentUsername: 'a', campaignId: null })).toBe(true);
  });

  it('enforces campaign sourcebook restrictions, normalizes shared_data, kicks members, and regenerates join codes', async () => {
    const allSources = ['XPHB', 'PHB', 'XDMG', 'TCE', 'XGE'];

    // 1. Sourcebook resolution: campaign restriction prevents enabling disallowed sources
    expect(normalizeAllowedSources(null)).toBeNull();
    expect(normalizeAllowedSources([' XPHB ', 'xphb', 'XDMG'])).toEqual(['XPHB', 'XDMG']);

    const restricted = resolveEffectiveSourceSet(
      allSources,
      ['XPHB', 'XDMG'],
      ['XPHB', 'TCE'] // player tries to include TCE, which campaign disallowed
    );
    expect(restricted.isCampaignRestricted).toBe(true);
    expect(isSourceAllowed('XPHB', restricted.effectiveSet)).toBe(true);
    expect(isSourceAllowed('XDMG', restricted.effectiveSet)).toBe(false); // narrowed personally
    expect(isSourceAllowed('TCE', restricted.effectiveSet)).toBe(false); // blocked by campaign

    // 2. Shared data normalization defaults cleanly for legacy campaigns
    const normShared = normalizeCampaignSharedData({
      recaps: [{ title: 'Session 1', date: '2026-05-01', body: 'Met in a tavern' }],
      handouts: [{ title: 'Secret Map', body: 'X marks the spot', visibleToPlayers: false }],
      partyCurrency: { gp: 150, sp: -5 },
      partyStash: [{ name: 'Bag of Holding', quantity: 1, claimedBy: 'Lyra' }],
      dmNotes: 'BBEG is the mayor',
    });
    expect(normShared.recaps).toHaveLength(1);
    expect(normShared.handouts[0].visibleToPlayers).toBe(false);
    expect(normShared.partyCurrency.gp).toBe(150);
    expect(normShared.partyCurrency.sp).toBe(0);
    expect(normShared.partyStash[0].claimedBy).toBe('Lyra');
    expect(normShared.dmNotes).toBe('BBEG is the mayor');

    // 3. Persistence: updateCampaignAllowedSources, saveCampaignSharedData, removeCampaignMember, regenerateCampaignJoinCode
    const camp = {
      id: 'cccc1111-1111-4111-8111-111111111111',
      name: 'Ravenloft',
      join_code: 'OLD123',
      dm_username: 'Liam',
      editor_usernames: ['Alex'],
      member_usernames: ['Alex', 'Sam'],
      allowed_sources: null as string[] | null,
      shared_data: createEmptySharedData(),
      initiative_state: { round: 1, activeIndex: 0, combatants: [] },
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    };

    const updatePayloads: Record<string, unknown>[] = [];
    mockFrom.mockReturnValue({
      update: (payload: Record<string, unknown>) => {
        updatePayloads.push(payload);
        return {
          eq: () => ({
            select: () => ({
              single: async () => ({
                data: { ...camp, ...payload },
                error: null,
              }),
            }),
          }),
        };
      },
    });

    const srcRes = await updateCampaignAllowedSources(camp, ['XPHB', 'XDMG', 'XMM']);
    expect(srcRes.campaign?.allowed_sources).toEqual(['XPHB', 'XDMG', 'XMM']);
    expect(updatePayloads[0]).toHaveProperty('allowed_sources', ['XPHB', 'XDMG', 'XMM']);
    // Sanitized view for players preserves allowed_sources during Realtime sync
    expect(sanitizeCampaignForUser(srcRes.campaign!, 'Sam').allowed_sources).toEqual([
      'XPHB',
      'XDMG',
      'XMM',
    ]);

    const allSrcRes = await updateCampaignAllowedSources(srcRes.campaign!, null);
    expect(allSrcRes.campaign?.allowed_sources).toBeNull();
    expect(updatePayloads[1]).toHaveProperty('allowed_sources', null);

    const sharedRes = await saveCampaignSharedData(camp, normShared);
    expect(sharedRes.campaign?.shared_data.dmNotes).toBe('BBEG is the mayor');
    expect(sharedRes.campaign?.shared_data.partyCurrency.gp).toBe(150);

    const kickRes = await removeCampaignMember(camp, 'alex', false);
    expect(kickRes.campaign?.member_usernames).toEqual(['Sam']);
    expect(kickRes.campaign?.editor_usernames).toEqual([]);

    const codeRes = await regenerateCampaignJoinCode(camp);
    expect(codeRes.campaign?.join_code).toMatch(/^[A-Z0-9]{6}$/);
    expect(codeRes.campaign?.join_code).not.toBe('OLD123');
  });

  it('enforces B1/B3/B6/B7/B8/B13 security, sanitization, section-merged shared_data, and offline dirty preservation', async () => {
    // B1: escapeLikePattern neutralizes %, _, and \ wildcards
    expect(escapeLikePattern('%_admin\\test')).toBe('\\%\\_admin\\\\test');

    // B1: sanitizeCampaignForUser strips dmNotes and hidden handouts for non-DMs, preserves for DM/Co-DM
    const privateShared = normalizeCampaignSharedData({
      dmNotes: 'Top secret BBEG stats',
      handouts: [
        { id: 'h1', title: 'Public Map', body: 'Town', visibleToPlayers: true, updatedAt: '2026-01-01' },
        { id: 'h2', title: 'DM Trap Key', body: 'DC 20', visibleToPlayers: false, updatedAt: '2026-01-01' },
      ],
      partyCurrency: { cp: 0, sp: 0, ep: 0, gp: 50, pp: 0 },
    });
    const secretCamp = {
      id: 'dddd1111-1111-4111-8111-111111111111',
      name: 'Secret Campaign',
      join_code: 'SEC123',
      dm_username: 'Liam',
      editor_usernames: ['CoDM'],
      member_usernames: ['Player1'],
      allowed_sources: null as string[] | null,
      shared_data: privateShared,
      initiative_state: { round: 1, activeIndex: 0, combatants: [] },
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    };
    const forPlayer = sanitizeCampaignForUser(secretCamp, 'Player1');
    expect(forPlayer.shared_data.dmNotes).toBe('');
    expect(forPlayer.shared_data.handouts.map((h) => h.id)).toEqual(['h1']);
    const forCoDm = sanitizeCampaignForUser(secretCamp, 'CoDM');
    expect(forCoDm.shared_data.dmNotes).toBe('Top secret BBEG stats');
    expect(forCoDm.shared_data.handouts).toHaveLength(2);

    // B1: clearLocalCampaignCache / clearLocalCharacterCache remove cached localStorage entries
    window.localStorage.setItem('session-zero.campaigns.v1', JSON.stringify([secretCamp]));
    window.localStorage.setItem('session-zero.characters.v1', JSON.stringify([{ id: 'c1' }]));
    clearLocalCampaignCache();
    clearLocalCharacterCache();
    expect(window.localStorage.getItem('session-zero.campaigns.v1')).toBeNull();
    expect(window.localStorage.getItem('session-zero.characters.v1')).toBeNull();

    // B3: leaveCampaign removes a Co-DM from BOTH member_usernames and editor_usernames
    mockFrom.mockReturnValue({
      update: (payload: Record<string, unknown>) => ({
        eq: () => ({
          select: () => ({
            single: async () => ({
              data: { ...secretCamp, ...payload },
              error: null,
            }),
          }),
        }),
      }),
    });
    const leaveRes = await leaveCampaign(secretCamp, 'CoDM');
    expect(leaveRes.campaign?.editor_usernames).toEqual([]);
    expect(leaveRes.campaign?.member_usernames).toEqual(['Player1']);

    // B8: saveCampaignSharedData merges only changedKeys onto latest remote shared_data
    // so a Player1 currency edit never wipes Liam's DM notes or hidden handouts!
    let writtenSharedData: unknown = null;
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { shared_data: privateShared },
            error: null,
          }),
        }),
      }),
      update: (payload: Record<string, unknown>) => {
        writtenSharedData = payload.shared_data;
        return {
          eq: () => ({
            select: () => ({
              single: async () => ({
                data: { ...secretCamp, ...payload },
                error: null,
              }),
            }),
          }),
        };
      },
    });
    const playerCurrencyEdit = {
      ...forPlayer.shared_data,
      dmNotes: 'HACKED BY PLAYER', // Must be ignored for non-DM!
      partyCurrency: { cp: 0, sp: 0, ep: 0, gp: 99, pp: 0 },
    };
    const mergedRes = await saveCampaignSharedData(forPlayer, playerCurrencyEdit, {
      changedKeys: ['partyCurrency', 'dmNotes'],
      currentUsername: 'Player1',
    });
    // Written payload on server preserves DM's notes and hidden handout while updating gp -> 99
    expect((writtenSharedData as { dmNotes: string }).dmNotes).toBe('Top secret BBEG stats');
    expect((writtenSharedData as { handouts: unknown[] }).handouts).toHaveLength(2);
    expect((writtenSharedData as { partyCurrency: { gp: number } }).partyCurrency.gp).toBe(99);
    // Returned sanitized campaign for Player1 still hides DM notes & hidden handouts
    expect(mergedRes.campaign?.shared_data.dmNotes).toBe('');
    expect(mergedRes.campaign?.shared_data.handouts).toHaveLength(1);
    expect(mergedRes.campaign?.shared_data.partyCurrency.gp).toBe(99);

    // B6: normalizer sanitizes malformed arrays, NaN/Infinity numbers, and duplicate IDs
    const malformed = normalizeCharacterState({
      id: 'mal-1',
      name: 'Broken JSON',
      baseAbilities: { str: Number.NaN, dex: Infinity, con: -5, int: 14, wis: 12, cha: 10 },
      currency: { cp: Number.NaN, sp: -10, ep: 0, gp: Infinity, pp: 5 },
      choices: {
        selections: {},
        asiChoices: {},
        backgroundAbilityBonus: { mode: '+1/+1/+1', threeOnes: 'not-an-array' },
      },
      customItems: [
        { id: 'ci-1', name: 'Sword', category: 'weapon', properties: 'Finesse' },
        { id: 'ci-1', name: 'Duplicate ID Sword', category: 'weapon' },
      ],
      inventory: [
        { instanceId: 'inv-1', itemId: 'ci-1', quantity: Number.NaN, equipped: true },
        { instanceId: 'inv-1', itemId: 'ci-1', quantity: 2, equipped: false },
      ],
      customResources: [
        { id: 'res-1', name: 'Luck', max: 'abc', current: Infinity, recharge: 'long' },
        { id: 'res-1', name: 'Dup Res', max: 3, current: 3, recharge: 'short' },
      ],
    });
    expect(Number.isFinite(malformed.baseAbilities.str)).toBe(true);
    expect(malformed.baseAbilities.dex).toBeLessThanOrEqual(30);
    expect(malformed.baseAbilities.con).toBeGreaterThanOrEqual(1);
    expect(malformed.currency.gp).toBe(0);
    expect(malformed.currency.pp).toBe(5);
    expect(malformed.choices.backgroundAbilityBonus?.threeOnes).toBeUndefined();
    expect(malformed.customItems).toHaveLength(1);
    expect(malformed.customItems[0].properties).toBeUndefined();
    expect(malformed.inventory).toHaveLength(2);
    expect(malformed.inventory[0].instanceId).not.toBe(malformed.inventory[1].instanceId);
    expect(malformed.inventory[0].quantity).toBe(1);
    expect(malformed.customResources).toHaveLength(2);
    expect(malformed.customResources[0].id).not.toBe(malformed.customResources[1].id);
    expect(malformed.customResources[0].max).toBe(1);
    expect(malformed.customResources[0].current).toBe(1);

    // B6: parseImportedCharacterJson rejects > 5 MB payloads
    const oversized = ' '.repeat(MAX_IMPORT_FILE_BYTES + 16);
    const sizeRes = parseImportedCharacterJson(oversized, {
      currentUsername: 'liam',
      campaignId: null,
    });
    expect('error' in sizeRes).toBe(true);

    // B7: localStorage cache with `username` does NOT poison supabaseHasUsernameColumn back to true
    resetSupabaseSchemaProbe();
    // 1. Supabase returns a row WITHOUT a `username` column -> probe learns supabaseHasUsernameColumn = false
    mockFrom.mockReturnValue({
      select: () => ({
        order: async () => ({
          data: [
            {
              id: 'c-b7',
              name: 'Legacy DB Hero',
              campaign_id: null,
              data: makeTestCharacter({ id: 'c-b7', name: 'Legacy DB Hero' }),
              updated_at: '2026-01-01T00:00:00.000Z',
            },
          ],
          error: null,
        }),
      }),
    });
    await listCharacters('liam');
    // 2. Subsequent offline listCharacters reads localStorage (whose StoredCharacterRecord ALWAYS has `username`)
    mockFrom.mockReturnValue({
      select: () => ({
        order: async () => ({
          data: null,
          error: { message: 'temporary offline' },
        }),
      }),
    });
    await listCharacters('liam');
    // 3. Next saveCharacter must STILL omit `username` (probe was NOT poisoned by localStorage)
    const upsertPayloads: Record<string, unknown>[] = [];
    mockFrom.mockReturnValue({
      upsert: (payload: Record<string, unknown>) => {
        upsertPayloads.push(payload);
        return {
          select: () => ({
            single: async () => ({
              data: {
                id: 'c-b7',
                name: 'Legacy DB Hero',
                campaign_id: null,
                data: payload.data,
                updated_at: '2026-01-02T00:00:00.000Z',
              },
              error: null,
            }),
          }),
        };
      },
    });
    await saveCharacter(makeTestCharacter({ id: 'c-b7', name: 'Legacy DB Hero' }), 'liam');
    expect(upsertPayloads).toHaveLength(1);
    expect('username' in upsertPayloads[0]).toBe(false);

    // B13: listCharacters preserves dirty offline local edits newer than remote server row
    const offlineChar = makeTestCharacter({ id: 'c-dirty', name: 'Offline Newer Hero' });
    // Simulate failed Supabase save -> writes to localStorage and marks dirty
    mockFrom.mockReturnValue({
      upsert: () => ({
        select: () => ({
          single: async () => ({
            data: null,
            error: { message: 'network offline' },
          }),
        }),
      }),
    });
    const offlineSave = await saveCharacter(offlineChar, 'liam');
    expect(offlineSave.backend).toBe('local');

    // Now reconnect: remote returns an OLDER copy of c-dirty
    mockFrom.mockReturnValue({
      select: () => ({
        order: async () => ({
          data: [
            {
              id: 'c-dirty',
              name: 'Stale Server Hero',
              campaign_id: null,
              data: makeTestCharacter({ id: 'c-dirty', name: 'Stale Server Hero' }),
              updated_at: '2020-01-01T00:00:00.000Z',
            },
          ],
          error: null,
        }),
      }),
    });
    const listRes = await listCharacters('liam');
    expect(listRes.records.find((r) => r.id === 'c-dirty')?.name).toBe('Offline Newer Hero');
  });

  it('enforces U5 atomic campaign delete ordering and explicit fetchCampaignByIdWithStatus offline warnings', async () => {
    const campId = 'eeee1111-1111-4111-8111-111111111111';
    const camp = {
      id: campId,
      name: 'Strahd',
      join_code: 'STR123',
      dm_username: 'Liam',
      editor_usernames: [],
      member_usernames: [],
      allowed_sources: null as string[] | null,
      shared_data: createEmptySharedData(),
      initiative_state: { round: 1, activeIndex: 0, combatants: [] },
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    };
    window.localStorage.setItem('session-zero.campaigns.v1', JSON.stringify([camp]));

    // U5: When Supabase delete fails, deleteCampaign returns deleted: false and does NOT wipe local cache
    mockFrom.mockReturnValue({
      delete: () => ({
        eq: async () => ({ error: { message: 'permission denied' } }),
      }),
    });
    const delFail = await deleteCampaign(campId);
    expect(delFail.deleted).toBe(false);
    expect(delFail.error).toContain('permission denied');
    expect(JSON.parse(window.localStorage.getItem('session-zero.campaigns.v1') || '[]')).toHaveLength(1);

    // U5: fetchCampaignByIdWithStatus surfaces warning when Supabase is unreachable (never marks deletedRemotely)
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: null,
            error: { message: 'network timeout' },
          }),
        }),
      }),
    });
    const offlineFetch = await fetchCampaignByIdWithStatus(campId, 'Liam');
    expect(offlineFetch.deletedRemotely).toBeUndefined();
    expect(offlineFetch.warning).toContain('network timeout');
    expect(offlineFetch.campaign?.id).toBe(campId);

    // When Supabase confirms absence (data: null, error: null), deletedRemotely is true and cache is pruned
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: null,
            error: null,
          }),
        }),
      }),
    });
    const deletedFetch = await fetchCampaignByIdWithStatus(campId, 'Liam');
    expect(deletedFetch.deletedRemotely).toBe(true);
    expect(deletedFetch.campaign).toBeNull();
  });

  it('includes shared character editors in campaign members, auto-syncs member_usernames, and strips them cleanly on kick', async () => {
    const campId = 'ffff1111-1111-4111-8111-111111111111';
    const baseCampaign = {
      id: campId,
      name: 'Icewind Dale',
      join_code: 'ICE123',
      dm_username: 'DM_Liam',
      editor_usernames: ['CoDM_Sam'],
      member_usernames: ['Joined_Alex'],
      allowed_sources: null as string[] | null,
      shared_data: {
        ...createEmptySharedData(),
        dmNotes: 'Secret Auril plot',
      },
      initiative_state: { round: 1, activeIndex: 0, combatants: [] },
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    };

    // DM created 2 characters and shared them to players via editor_usernames (not yet in member_usernames)
    const chars: StoredCharacterRecord[] = [
      {
        id: 'char-1',
        name: 'Kaelen',
        campaign_id: campId,
        username: 'DM_Liam',
        editor_usernames: ['Shared_Maya', 'joined_alex'], // joined_alex duplicates member_usernames case-insensitively
        data: makeTestCharacter({
          id: 'char-1',
          name: 'Kaelen',
          campaignId: campId,
          ownerUsername: 'DM_Liam',
          editorUsernames: ['Shared_Maya', 'joined_alex'],
        }),
        updated_at: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'char-2',
        name: 'Bryn',
        campaign_id: campId,
        username: 'Owner_Noah',
        editor_usernames: ['shared_maya'], // case-insensitive duplicate across second character
        data: makeTestCharacter({
          id: 'char-2',
          name: 'Bryn',
          campaignId: campId,
          ownerUsername: 'Owner_Noah',
          editorUsernames: ['shared_maya'],
        }),
        updated_at: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'char-other',
        name: 'Other Table',
        campaign_id: 'other-camp',
        username: 'Outsider',
        editor_usernames: ['Outsider_Editor'],
        data: makeTestCharacter({ id: 'char-other', campaignId: 'other-camp' }),
        updated_at: '2026-01-01T00:00:00.000Z',
      },
    ];

    // 1. collectCampaignMembers collects all 4 sources, deduplicates case-insensitively, and excludes primary DM
    const members = collectCampaignMembers(baseCampaign, chars);
    expect(members.map((m) => m.username)).toEqual([
      'CoDM_Sam',
      'Joined_Alex',
      'Owner_Noah',
      'Shared_Maya',
    ]);
    const maya = members.find((m) => m.username === 'Shared_Maya')!;
    expect(maya.characterCount).toBe(0);
    expect(maya.sharedCharacterCount).toBe(2);
    expect(maya.isEditor).toBe(false);
    const noah = members.find((m) => m.username === 'Owner_Noah')!;
    expect(noah.characterCount).toBe(1);
    expect(noah.sharedCharacterCount).toBe(0);
    const sam = members.find((m) => m.username === 'CoDM_Sam')!;
    expect(sam.isEditor).toBe(true);

    // 2. addCampaignMembers merges against remote member_usernames, deduplicates case-insensitively,
    // excludes dm_username, and sanitizes dmNotes for non-DM callers
    let writtenMembers: string[] = [];
    mockFrom.mockImplementation((table: string) => {
      if (table === 'campaigns') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  dm_username: 'DM_Liam',
                  member_usernames: ['Joined_Alex', 'Concurrent_Joinee'],
                },
                error: null,
              }),
            }),
          }),
          update: (payload: { member_usernames: string[]; updated_at: string }) => {
            writtenMembers = payload.member_usernames;
            return {
              eq: () => ({
                select: () => ({
                  single: async () => ({
                    data: {
                      ...baseCampaign,
                      member_usernames: payload.member_usernames,
                      updated_at: payload.updated_at,
                    },
                    error: null,
                  }),
                }),
              }),
            };
          },
        };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    const addRes = await addCampaignMembers(
      baseCampaign,
      ['Shared_Maya', 'joined_alex', 'DM_Liam', 'shared_maya'],
      'Owner_Noah'
    );
    expect(addRes.added).toEqual(['Shared_Maya']);
    expect(writtenMembers).toEqual(['Joined_Alex', 'Concurrent_Joinee', 'Shared_Maya']);
    expect(addRes.campaign?.member_usernames).toEqual([
      'Joined_Alex',
      'Concurrent_Joinee',
      'Shared_Maya',
    ]);
    // Non-DM caller receives sanitized campaign (dmNotes hidden)
    expect(addRes.campaign?.shared_data.dmNotes).toBe('');

    // 3. Kicking Shared_Maya removes them from campaigns.member_usernames, campaigns.editor_usernames,
    // AND characters.editor_usernames on all characters in the campaign so they never reappear
    const syncedCampaign = {
      ...baseCampaign,
      member_usernames: ['Joined_Alex', 'Shared_Maya'],
      editor_usernames: ['CoDM_Sam', 'Shared_Maya'],
    };
    window.localStorage.setItem('session-zero.characters.v1', JSON.stringify(chars));

    const updatedCharacterEditors: Record<string, string[]> = {};
    let kickedCampaignPayload: { member_usernames: string[]; editor_usernames: string[] } | null = null;
    mockFrom.mockImplementation((table: string) => {
      if (table === 'campaigns') {
        return {
          update: (payload: { member_usernames: string[]; editor_usernames: string[]; updated_at: string }) => {
            kickedCampaignPayload = {
              member_usernames: payload.member_usernames,
              editor_usernames: payload.editor_usernames,
            };
            return {
              eq: () => ({
                select: () => ({
                  single: async () => ({
                    data: {
                      ...syncedCampaign,
                      member_usernames: payload.member_usernames,
                      editor_usernames: payload.editor_usernames,
                      updated_at: payload.updated_at,
                    },
                    error: null,
                  }),
                }),
              }),
            };
          },
        };
      }
      if (table === 'characters') {
        return {
          select: () => ({
            eq: async () => ({ data: chars.filter((c) => c.campaign_id === campId), error: null }),
          }),
          update: (payload: { editor_usernames?: string[] }) => ({
            eq: async (_col: string, id: string) => {
              if (payload.editor_usernames) {
                updatedCharacterEditors[id] = payload.editor_usernames;
              }
              return { error: null };
            },
          }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    const kickRes = await removeCampaignMember(syncedCampaign, 'Shared_Maya', false);
    expect(kickRes.campaign).not.toBeNull();
    expect(kickedCampaignPayload).toEqual({
      member_usernames: ['Joined_Alex'],
      editor_usernames: ['CoDM_Sam'],
    });
    expect(kickRes.strippedEditorCharacterIds).toEqual(['char-1', 'char-2']);
    expect(updatedCharacterEditors['char-1']).toEqual(['joined_alex']);
    expect(updatedCharacterEditors['char-2']).toEqual([]);

    // Verify Shared_Maya no longer appears in collectCampaignMembers after kick
    const updatedChars = chars.map((c) =>
      kickRes.strippedEditorCharacterIds.includes(c.id)
        ? {
            ...c,
            editor_usernames: updatedCharacterEditors[c.id],
            data: { ...c.data, editorUsernames: updatedCharacterEditors[c.id] },
          }
        : c
    );
    const remainingMembers = collectCampaignMembers(kickRes.campaign!, updatedChars);
    expect(remainingMembers.some((m) => m.username.toLowerCase() === 'shared_maya')).toBe(false);
  });

  it('preserves InitiativeState.visibleToPlayers and scrubs hidden combatant data for non-DM users', () => {
    const visibleDefault = normalizeInitiativeState({
      round: 2,
      activeIndex: 0,
      combatants: [{ id: 'c1', name: 'Goblin', initiative: 14, type: 'monster' }],
    });
    expect(visibleDefault.visibleToPlayers).toBeUndefined();
    expect(visibleDefault.combatants).toHaveLength(1);

    const hiddenInit = normalizeInitiativeState({
      round: 3,
      activeIndex: 0,
      visibleToPlayers: false,
      combatants: [
        { id: 'c1', name: 'Secret Boss', initiative: 20, type: 'monster', maxHp: 200, currentHp: 200 },
      ],
    });
    expect(hiddenInit.visibleToPlayers).toBe(false);
    expect(hiddenInit.combatants).toHaveLength(1);

    const camp = {
      id: 'aaaa2222-2222-4222-8222-222222222222',
      name: 'Hidden Fight',
      join_code: 'HID123',
      dm_username: 'DM_Liam',
      editor_usernames: ['CoDM_Sam'],
      member_usernames: ['Player_Bob'],
      allowed_sources: null as string[] | null,
      shared_data: createEmptySharedData(),
      initiative_state: hiddenInit,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    };

    const forDm = sanitizeCampaignForUser(camp, 'DM_Liam');
    const forCoDm = sanitizeCampaignForUser(camp, 'CoDM_Sam');
    const forPlayer = sanitizeCampaignForUser(camp, 'Player_Bob');

    expect(forDm.initiative_state.combatants).toHaveLength(1);
    expect(forCoDm.initiative_state.combatants).toHaveLength(1);
    expect(forPlayer.initiative_state.visibleToPlayers).toBe(false);
    expect(forPlayer.initiative_state.combatants).toEqual([]);
  });

  it('normalizes combatant duration tags and strictly restricts encounterPresets to DM/Co-DM', async () => {
    const normInit = normalizeInitiativeState({
      round: 2,
      activeIndex: 0,
      combatants: [
        {
          id: 'c-tag',
          name: 'Kaelen',
          initiative: 18,
          type: 'pc',
          tags: [
            { id: 't1', label: 'Bless', roundsRemaining: 10 },
            { id: 't2', label: 'Concentrating', roundsRemaining: null },
            { id: 't3', label: '   ', roundsRemaining: 2 },
          ],
        },
      ],
    });
    expect(normInit.combatants[0].tags).toEqual([
      { id: 't1', label: 'Bless', roundsRemaining: 10 },
      { id: 't2', label: 'Concentrating', roundsRemaining: null },
    ]);

    const shared = normalizeCampaignSharedData({
      ...createEmptySharedData(),
      encounterPresets: [
        {
          id: 'preset-1',
          name: 'Road Ambush',
          notes: 'From the ridge',
          combatants: [
            { name: 'Goblin', count: 4, initiativeBonus: 2, maxHp: 7, ac: 15 },
            { name: 'Hobgoblin', count: 1, initiativeBonus: 1, maxHp: 11, ac: 18 },
          ],
        },
      ],
    });
    expect(shared.encounterPresets).toHaveLength(1);
    expect(shared.encounterPresets?.[0].combatants).toHaveLength(2);

    const camp = {
      id: 'bbbb3333-3333-4333-8333-333333333333',
      name: 'Phandalin',
      join_code: 'PHA123',
      dm_username: 'DM_Liam',
      editor_usernames: ['CoDM_Sam'],
      member_usernames: ['Player_Bob'],
      allowed_sources: null as string[] | null,
      shared_data: shared,
      initiative_state: normInit,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    };

    // Regular players never see DM encounterPresets
    expect(sanitizeCampaignForUser(camp, 'DM_Liam').shared_data.encounterPresets).toHaveLength(1);
    expect(sanitizeCampaignForUser(camp, 'CoDM_Sam').shared_data.encounterPresets).toHaveLength(1);
    expect(sanitizeCampaignForUser(camp, 'Player_Bob').shared_data.encounterPresets).toEqual([]);

    // Non-DM saveCampaignSharedData cannot overwrite encounterPresets on server
    let writtenShared: unknown = null;
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { shared_data: shared }, error: null }),
        }),
      }),
      update: (payload: { shared_data: unknown; updated_at: string }) => {
        writtenShared = payload.shared_data;
        return {
          eq: () => ({
            select: () => ({
              single: async () => ({
                data: { ...camp, shared_data: payload.shared_data, updated_at: payload.updated_at },
                error: null,
              }),
            }),
          }),
        };
      },
    });

    const playerRes = await saveCampaignSharedData(
      sanitizeCampaignForUser(camp, 'Player_Bob'),
      {
        ...createEmptySharedData(),
        partyCurrency: { pp: 0, gp: 50, ep: 0, sp: 0, cp: 0 },
        encounterPresets: [],
      },
      { changedKeys: ['partyCurrency', 'encounterPresets'], currentUsername: 'Player_Bob' }
    );
    expect((writtenShared as { encounterPresets?: unknown[] }).encounterPresets).toHaveLength(1);
    expect((writtenShared as { partyCurrency: { gp: number } }).partyCurrency.gp).toBe(50);
    expect(playerRes.campaign?.shared_data.encounterPresets).toEqual([]);
  });

  it('enforces two-step character ownership transfer permissions, visibility, accept, deny, and cancel', async () => {
    // 1. Normalizer sanitization for pendingTransfer
    const validNorm = normalizeCharacterState({
      id: 'char-tr-1',
      name: 'Kaelen',
      ownerUsername: 'DM_Liam',
      pendingTransfer: {
        fromUsername: ' @DM_Liam ',
        toUsername: ' @Player_Maya ',
        requestedAt: '2026-01-01T12:00:00.000Z',
      },
    });
    expect(validNorm.pendingTransfer).toEqual({
      fromUsername: 'DM_Liam',
      toUsername: 'Player_Maya',
      requestedAt: '2026-01-01T12:00:00.000Z',
    });

    const invalidSelf = normalizeCharacterState({
      id: 'char-tr-2',
      name: 'Self',
      pendingTransfer: { fromUsername: 'Liam', toUsername: 'liam', requestedAt: '2026-01-01' },
    });
    expect(invalidSelf.pendingTransfer).toBeNull();

    const invalidEmpty = normalizeCharacterState({
      id: 'char-tr-3',
      name: 'Blank',
      pendingTransfer: { fromUsername: 'Liam', toUsername: '   ', requestedAt: '2026-01-01' },
    });
    expect(invalidEmpty.pendingTransfer).toBeNull();

    const baseRecord: StoredCharacterRecord = {
      id: 'char-tr-1',
      name: 'Kaelen',
      campaign_id: null,
      username: 'DM_Liam',
      editor_usernames: ['Player_Maya', 'Other_Editor'],
      data: makeTestCharacter({
        id: 'char-tr-1',
        name: 'Kaelen',
        ownerUsername: 'DM_Liam',
        editorUsernames: ['Player_Maya', 'Other_Editor'],
      }),
      updated_at: '2026-01-01T00:00:00.000Z',
    };

    // 2. Non-owner cannot initiate transfer; owner cannot transfer to self
    const unauthReq = await requestCharacterTransfer(baseRecord, 'Player_Maya', 'SomeoneElse');
    expect(unauthReq.record).toBeNull();
    expect(unauthReq.error).toContain('Only the current character owner');

    const selfReq = await requestCharacterTransfer(baseRecord, 'DM_Liam', 'dm_liam');
    expect(selfReq.record).toBeNull();
    expect(selfReq.error).toContain('already own');

    // Mock Supabase update returning the updated character row
    let lastUpdatePayload: Record<string, unknown> | null = null;
    mockFrom.mockReturnValue({
      update: (payload: Record<string, unknown>) => {
        lastUpdatePayload = payload;
        return {
          eq: () => ({
            select: () => ({
              single: async () => ({
                data: {
                  id: baseRecord.id,
                  name: baseRecord.name,
                  campaign_id: baseRecord.campaign_id,
                  username: (payload.username as string | undefined) ?? baseRecord.username,
                  editor_usernames:
                    (payload.editor_usernames as string[] | undefined) ??
                    baseRecord.editor_usernames,
                  data: payload.data,
                  updated_at: payload.updated_at,
                },
                error: null,
              }),
            }),
          }),
        };
      },
    });

    // 3. Owner initiates transfer -> sets pendingTransfer
    const reqRes = await requestCharacterTransfer(baseRecord, 'DM_Liam', '@Player_Maya');
    expect(reqRes.record).not.toBeNull();
    expect(reqRes.record?.data.pendingTransfer?.fromUsername).toBe('DM_Liam');
    expect(reqRes.record?.data.pendingTransfer?.toUsername).toBe('Player_Maya');
    expect(isPendingTransferRecipient(reqRes.record!, 'player_maya')).toBe(true);
    expect(isPendingTransferRecipient(reqRes.record!, 'DM_Liam')).toBe(false);

    // 4. listCharacters includes incoming transfer for recipient even when not an editor
    const nonEditorPendingRow = {
      id: 'char-tr-direct',
      name: 'Direct Hero',
      campaign_id: null,
      username: 'DM_Liam',
      editor_usernames: [],
      data: makeTestCharacter({
        id: 'char-tr-direct',
        name: 'Direct Hero',
        ownerUsername: 'DM_Liam',
        editorUsernames: [],
        pendingTransfer: {
          fromUsername: 'DM_Liam',
          toUsername: 'New_Player',
          requestedAt: '2026-01-01T12:00:00.000Z',
        },
      }),
      updated_at: '2026-01-02T00:00:00.000Z',
    };
    mockFrom.mockReturnValueOnce({
      select: () => ({
        order: async () => ({ data: [nonEditorPendingRow], error: null }),
      }),
    });
    const listed = await listCharacters('new_player');
    expect(listed.records.some((r) => r.id === 'char-tr-direct')).toBe(true);
    const cachedForRecipient = JSON.parse(
      window.localStorage.getItem('session-zero.characters.v1') || '[]'
    ) as StoredCharacterRecord[];
    expect(cachedForRecipient.some((r) => r.id === 'char-tr-direct')).toBe(true);

    // 5. Wrong user cannot accept, deny, or cancel
    const pendingRec = reqRes.record!;
    expect((await acceptCharacterTransfer(pendingRec, 'Other_Editor')).record).toBeNull();
    expect((await denyCharacterTransfer(pendingRec, 'DM_Liam')).record).toBeNull();
    expect((await cancelCharacterTransfer(pendingRec, 'Player_Maya')).record).toBeNull();

    // 6. Recipient declines -> clears pendingTransfer without changing owner
    const denyRes = await denyCharacterTransfer(pendingRec, 'player_maya');
    expect(denyRes.record?.data.pendingTransfer).toBeNull();
    expect(denyRes.record?.username).toBe('DM_Liam');

    // 7. Owner cancels an active transfer -> clears pendingTransfer
    const cancelRes = await cancelCharacterTransfer(pendingRec, 'dm_liam');
    expect(cancelRes.record?.data.pendingTransfer).toBeNull();

    // 8. Recipient accepts -> updates owner, strips recipient from editor_usernames, clears pendingTransfer
    const acceptRes = await acceptCharacterTransfer(pendingRec, 'Player_Maya');
    expect(acceptRes.record).not.toBeNull();
    expect(acceptRes.record?.username).toBe('Player_Maya');
    expect(acceptRes.record?.data.ownerUsername).toBe('Player_Maya');
    expect(acceptRes.record?.editor_usernames).toEqual(['Other_Editor']);
    expect(acceptRes.record?.data.pendingTransfer).toBeNull();
    expect((lastUpdatePayload as Record<string, unknown> | null)?.username).toBe('Player_Maya');
  });

  it('preserves monsterId for DM/Co-DM and strips monster stat blocks, HP, and AC for non-DM players', () => {
    const init = normalizeInitiativeState({
      round: 2,
      activeIndex: 0,
      visibleToPlayers: true,
      combatants: [
        {
          id: 'm1',
          name: 'Goblin 1',
          initiative: 14,
          type: 'monster',
          monsterId: 'Goblin|MM',
          maxHp: 7,
          currentHp: 4,
          ac: 15,
        },
        {
          id: 'p1',
          name: 'John Dungeon',
          initiative: 18,
          type: 'pc',
          characterId: 'char-pc-1',
          maxHp: 20,
          currentHp: 18,
          ac: 16,
        },
      ],
    });

    expect(init.combatants[0].monsterId).toBe('Goblin|MM');

    const camp = {
      id: 'camp-monster-priv',
      name: 'Cave',
      join_code: 'CAV123',
      dm_username: 'DM_Liam',
      editor_usernames: ['CoDM_Sam'],
      member_usernames: ['Player_Bob'],
      allowed_sources: null as string[] | null,
      shared_data: createEmptySharedData(),
      initiative_state: init,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    };

    const forDm = sanitizeCampaignForUser(camp, 'DM_Liam');
    expect(forDm.initiative_state.combatants[0].monsterId).toBe('Goblin|MM');
    expect(forDm.initiative_state.combatants[0].maxHp).toBe(7);
    expect(forDm.initiative_state.combatants[0].ac).toBe(15);

    const forPlayer = sanitizeCampaignForUser(camp, 'Player_Bob');
    const playerMonster = forPlayer.initiative_state.combatants[0];
    expect(playerMonster.name).toBe('Goblin 1');
    expect(playerMonster.monsterId).toBeUndefined();
    expect(playerMonster.maxHp).toBeUndefined();
    expect(playerMonster.currentHp).toBeUndefined();
    expect(playerMonster.ac).toBeUndefined();
    // PC entries remain intact
    expect(forPlayer.initiative_state.combatants[1].characterId).toBe('char-pc-1');
  });

  it('normalizes and filters campaign companions by visibleToPlayers and sanitizes character companions', () => {
    const shared = normalizeCampaignSharedData({
      companions: [
        {
          id: 'ally-1',
          name: 'Sildar Hallwinter',
          monsterId: 'Knight|MM',
          currentHp: 45,
          maxHp: 52,
          tempHp: 5,
          ac: 18,
          visibleToPlayers: true,
        },
        {
          id: 'ally-shared-stat',
          name: 'Droop',
          monsterId: 'Goblin|MM',
          currentHp: 7,
          maxHp: 7,
          tempHp: 0,
          ac: 15,
          visibleToPlayers: true,
          statBlockVisibleToPlayers: true,
        },
        {
          id: 'ally-secret',
          name: 'Hidden Spy',
          monsterId: 'Spy|MM',
          customNotes: 'Secretly works for the Zhentarim',
          currentHp: 27,
          maxHp: 27,
          tempHp: 0,
          ac: 12,
          visibleToPlayers: false,
          statBlockVisibleToPlayers: true,
        },
      ],
    });
    expect(shared.companions).toHaveLength(3);
    expect(shared.companions?.[0].monsterId).toBe('Knight|MM');
    expect(shared.companions?.[1].statBlockVisibleToPlayers).toBe(true);

    const camp = {
      id: 'camp-comp-1',
      name: 'Phandalin',
      join_code: 'PHA123',
      dm_username: 'DM_Liam',
      editor_usernames: ['CoDM_Sam'],
      member_usernames: ['Player_Bob'],
      allowed_sources: null as string[] | null,
      shared_data: shared,
      initiative_state: normalizeInitiativeState({
        round: 1,
        activeIndex: 0,
        visibleToPlayers: true,
        combatants: [
          {
            id: 'init-droop',
            name: 'Droop',
            initiative: 15,
            type: 'pc',
            companionId: 'ally-shared-stat',
            monsterId: 'Goblin|MM',
            maxHp: 7,
            currentHp: 7,
            tempHp: 3,
            ac: 15,
          },
          {
            id: 'init-sildar',
            name: 'Sildar Hallwinter',
            initiative: 12,
            type: 'pc',
            companionId: 'ally-1',
            monsterId: 'Knight|MM',
            maxHp: 52,
            currentHp: 45,
            ac: 18,
          },
          {
            id: 'init-hidden-spy',
            name: 'Hidden Spy',
            initiative: 11,
            type: 'pc',
            companionId: 'ally-secret',
            monsterId: 'Spy|MM',
            maxHp: 27,
            currentHp: 27,
            ac: 12,
          },
          {
            id: 'init-enemy-goblin',
            name: 'Enemy Goblin',
            initiative: 10,
            type: 'monster',
            monsterId: 'Goblin|MM',
            maxHp: 7,
            currentHp: 7,
            ac: 15,
          },
        ],
      }),
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    };

    // DM and Co-DM see all companions including underlying monsterId
    const dmCompanions = sanitizeCampaignForUser(camp, 'DM_Liam').shared_data.companions;
    expect(dmCompanions).toHaveLength(3);
    expect(dmCompanions?.[0].monsterId).toBe('Knight|MM');
    expect(sanitizeCampaignForUser(camp, 'CoDM_Sam').shared_data.companions).toHaveLength(3);

    // Players only see visible companions; monsterId is stripped unless statBlockVisibleToPlayers === true
    const playerView = sanitizeCampaignForUser(camp, 'Player_Bob');
    expect(playerView.shared_data.companions).toHaveLength(2);
    expect(playerView.shared_data.companions?.[0].id).toBe('ally-1');
    expect(playerView.shared_data.companions?.[0].name).toBe('Sildar Hallwinter');
    expect(playerView.shared_data.companions?.[0].monsterId).toBeUndefined();
    expect(playerView.shared_data.companions?.[1].id).toBe('ally-shared-stat');
    expect(playerView.shared_data.companions?.[1].monsterId).toBe('Goblin|MM');
    expect(playerView.shared_data.companions?.[1].statBlockVisibleToPlayers).toBe(true);

    // In Initiative: visible companions keep companionId (and shared companion keeps monsterId);
    // hidden companion & enemy monster have companionId/monsterId stripped
    const initDroop = playerView.initiative_state.combatants.find((c) => c.id === 'init-droop');
    const initSildar = playerView.initiative_state.combatants.find((c) => c.id === 'init-sildar');
    const initHidden = playerView.initiative_state.combatants.find((c) => c.id === 'init-hidden-spy');
    const initEnemy = playerView.initiative_state.combatants.find((c) => c.id === 'init-enemy-goblin');
    expect(initDroop?.type).toBe('companion');
    expect(initDroop?.isPc).toBe(false);
    expect(initDroop?.companionId).toBe('ally-shared-stat');
    expect(initDroop?.monsterId).toBe('Goblin|MM');
    expect(initDroop?.tempHp).toBe(3);
    expect(initSildar?.type).toBe('companion');
    expect(initSildar?.isPc).toBe(false);
    expect(initSildar?.companionId).toBe('ally-1');
    expect(initSildar?.monsterId).toBeUndefined();
    expect(initHidden?.type).toBe('companion');
    expect(initHidden?.isPc).toBe(false);
    expect(initHidden?.companionId).toBeUndefined();
    expect(initHidden?.monsterId).toBeUndefined();
    expect(initHidden?.maxHp).toBeUndefined();
    expect(initEnemy?.type).toBe('monster');
    expect(initEnemy?.isPc).toBe(false);
    expect(initEnemy?.monsterId).toBeUndefined();
    expect(initEnemy?.maxHp).toBeUndefined();
    expect(initEnemy?.ac).toBeUndefined();

    // Backward-compatible CharacterState.companions normalization
    const legacyNormalized = normalizeCharacterState({ id: 'legacy-char', name: 'Old Hero' });
    expect(legacyNormalized.companions).toEqual([]);

    const withPets = normalizeCharacterState({
      id: 'pet-char',
      name: 'Ranger',
      companions: [
        {
          id: 'pet-1',
          kind: 'subclass_pet',
          templateId: 'drake_companion',
          name: 'Cinder',
          essence: 'Fire',
          currentHp: 25,
          maxHp: 30,
          tempHp: 4,
          ac: 16,
          active: true,
        },
        {
          id: 'pet-1', // duplicate id should be deduplicated cleanly
          kind: 'familiar',
          templateId: 'find_familiar',
          name: 'Hoot',
          form: 'owl',
          creatureType: 'Fey',
          monsterId: 'Owl|XMM',
          currentHp: 1,
          maxHp: 1,
          tempHp: -5,
          ac: 11,
          active: true,
        },
      ],
    });
    expect(withPets.companions).toHaveLength(2);
    expect(withPets.companions?.[0].id).not.toBe(withPets.companions?.[1].id);
    expect(withPets.companions?.[0].essence).toBe('Fire');
    expect(withPets.companions?.[1].monsterId).toBe('Owl|XMM');
    expect(withPets.companions?.[1].tempHp).toBe(0);
  });

  it('round-trips 2024 Druid Wild Shape known forms, active form, and Wild Companion summonSource via normalizer', () => {
    // Legacy save without Wild Shape fields defaults cleanly
    const legacy = normalizeCharacterState({ id: 'legacy-druid', name: 'Old Druid' });
    expect(legacy.wildShapeKnownForms).toEqual([]);
    expect(legacy.activeWildShapeFormId).toBeNull();

    // Populated Wild Shape known forms + duplicate dedupe + activeWildShapeFormId + Wild Companion summonSource
    const normalized = normalizeCharacterState({
      id: 'druid-2024',
      name: 'Sylva',
      ruleset: '2024',
      wildShapeKnownForms: [
        {
          monsterId: 'Wolf|XMM',
          name: 'Wolf',
          source: 'XMM',
          cr: '1/4',
          size: 'Medium',
          speed: '40 ft.',
          ac: 13,
        },
        {
          monsterId: 'Wolf|XMM', // duplicate should be deduped
          name: 'Wolf Duplicate',
          source: 'XMM',
          cr: '1/4',
        },
        {
          monsterId: 'Spider|XMM',
          name: 'Spider',
          source: 'XMM',
          cr: '0',
        },
      ],
      activeWildShapeFormId: 'Wolf|XMM',
      companions: [
        {
          id: 'wc-1',
          kind: 'familiar',
          templateId: 'wild-companion',
          summonSource: 'wild-companion',
          name: 'Pip',
          creatureType: 'Fey',
          monsterId: 'Owl|XMM',
          currentHp: 1,
          maxHp: 1,
          tempHp: 0,
          ac: 11,
          active: true,
        },
      ],
    });

    expect(normalized.wildShapeKnownForms).toHaveLength(2);
    expect(normalized.wildShapeKnownForms?.[0]).toEqual({
      monsterId: 'Wolf|XMM',
      name: 'Wolf',
      source: 'XMM',
      cr: '1/4',
      size: 'Medium',
      speed: '40 ft.',
      ac: 13,
    });
    expect(normalized.wildShapeKnownForms?.[1].monsterId).toBe('Spider|XMM');
    expect(normalized.activeWildShapeFormId).toBe('Wolf|XMM');
    expect(normalized.companions?.[0].summonSource).toBe('wild-companion');
    expect(normalized.companions?.[0].creatureType).toBe('Fey');

    // Relentless Rage DC normalization (defaults to 10, clamps low/high/invalid values)
    expect(legacy.relentlessRageDc).toBe(10);
    expect(normalizeCharacterState({ id: 'b1', name: 'Grog', relentlessRageDc: 15 }).relentlessRageDc).toBe(15);
    expect(normalizeCharacterState({ id: 'b2', name: 'Grog', relentlessRageDc: 5 }).relentlessRageDc).toBe(10);
    expect(normalizeCharacterState({ id: 'b3', name: 'Grog', relentlessRageDc: 999 }).relentlessRageDc).toBe(50);

    // Split Wizard Spellbook normalization: overflow migration, cross-bucket deduping & export/import round-trip
    expect(legacy.copiedSpells).toEqual([]);
    const overflowWiz = normalizeCharacterState({
      id: 'wiz-overflow',
      name: 'Mordenkainen',
      ruleset: '2024',
      classes: [{ classId: 'wizard-xphb', subclassId: null, level: 1 }], // Lv 1 cap = 6
      wizardSpellbook: ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9'],
      copiedSpells: ['s2', 's10', 's8'], // s2 overlaps level-up, s8 overlaps overflow
    });
    expect(overflowWiz.wizardSpellbook).toEqual(['s1', 's2', 's3', 's4', 's5', 's6']);
    expect(overflowWiz.copiedSpells).toEqual(['s7', 's8', 's9', 's10']);

    const exported = buildCharacterExportPayload(overflowWiz);
    expect(exported.data.copiedSpells).toEqual(['s7', 's8', 's9', 's10']);
    const imported = parseImportedCharacterJson(JSON.stringify(exported), {
      currentUsername: 'liam',
      campaignId: null,
    });
    expect('character' in imported).toBe(true);
    if ('character' in imported) {
      expect(imported.character.wizardSpellbook).toEqual(['s1', 's2', 's3', 's4', 's5', 's6']);
      expect(imported.character.copiedSpells).toEqual(['s7', 's8', 's9', 's10']);
    }

    // Tier-aware overflow migration: Wizard 4 (12 total, max 4 Lv 2) with 6 Lv 2 + 6 Lv 1 spells
    // keeps 4 Lv 2 + 6 Lv 1 in Level-Up and moves the 2 excess Lv 2 spells to copiedSpells
    const spellLevels: Record<string, number> = {
      l2_1: 2,
      l2_2: 2,
      l2_3: 2,
      l2_4: 2,
      l2_5: 2,
      l2_6: 2,
      l1_1: 1,
      l1_2: 1,
      l1_3: 1,
      l1_4: 1,
      l1_5: 1,
      l1_6: 1,
      l3_illegal: 3,
    };
    const tierOverflowWiz = normalizeCharacterState(
      {
        id: 'wiz4-tier-overflow',
        name: 'Alustriel',
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: null, level: 4 }],
        wizardSpellbook: [
          'l2_1',
          'l2_2',
          'l2_3',
          'l2_4',
          'l2_5',
          'l2_6',
          'l1_1',
          'l1_2',
          'l1_3',
          'l1_4',
          'l1_5',
          'l1_6',
          'l3_illegal',
        ],
        copiedSpells: [],
      },
      undefined,
      { spellLevelById: spellLevels }
    );
    expect(tierOverflowWiz.wizardSpellbook).toEqual([
      'l2_1',
      'l2_2',
      'l2_3',
      'l2_4',
      'l1_1',
      'l1_2',
      'l1_3',
      'l1_4',
      'l1_5',
      'l1_6',
    ]);
    expect(tierOverflowWiz.copiedSpells).toEqual(['l2_5', 'l2_6', 'l3_illegal']);
  });

  it('rejects Infinity / -Infinity in normalizer numeric fields (moonBeastHp, companionHp, companionHpById, portentDice)', () => {
    const normalized = normalizeCharacterState({
      ...makeTestCharacter(),
      subclassTrackers: {
        moonBeastHpCurrent: Infinity,
        moonBeastHpMax: -Infinity,
        companionHp: Infinity,
        companionHpById: {
          'steel-defender': Infinity,
          'wildfire-spirit': -Infinity,
          'drake-companion': 25,
        },
        portentDice: [
          { roll: Infinity, used: false },
          { roll: -Infinity, used: true },
          { roll: 17, used: false },
        ],
      },
    });

    expect(normalized.subclassTrackers?.moonBeastHpCurrent).toBeUndefined();
    expect(normalized.subclassTrackers?.moonBeastHpMax).toBeUndefined();
    expect(normalized.subclassTrackers?.companionHp).toBeUndefined();
    expect(normalized.subclassTrackers?.companionHpById).toEqual({
      'drake-companion': 25,
    });
    expect(normalized.subclassTrackers?.portentDice).toEqual([
      { roll: null, used: false },
      { roll: null, used: true },
      { roll: 17, used: false },
    ]);
  });

  it('consolidates public.characters Realtime into one shared subscription with fan-out and (id, updated_at) deduplication', () => {
    resetSharedCharactersRealtimeForTests();

    type FakeChannel = {
      name: string;
      pgHandlers: Array<(payload: Record<string, unknown>) => void>;
      on: (
        kind: string,
        filter: Record<string, unknown>,
        cb: (payload: Record<string, unknown>) => void
      ) => FakeChannel;
      subscribe: (cb?: (status: string) => void) => FakeChannel;
      send: ReturnType<typeof vi.fn>;
    };

    const createdChannels: FakeChannel[] = [];
    mockChannel.mockImplementation((name: string) => {
      const ch: FakeChannel = {
        name,
        pgHandlers: [],
        on(kind, _filter, cb) {
          if (kind === 'postgres_changes') this.pgHandlers.push(cb);
          return this;
        },
        subscribe(cb) {
          cb?.('SUBSCRIBED');
          return this;
        },
        send: vi.fn().mockResolvedValue('ok'),
      };
      createdChannels.push(ch);
      return ch;
    });

    const campaignUpserts: StoredCharacterRecord[] = [];
    const userUpserts: StoredCharacterRecord[] = [];
    const campaignDeletes: string[] = [];
    const userDeletes: string[] = [];

    const campHandle = subscribeToCampaignSync('camp-rt-1', {
      onUpsert: (rec) => campaignUpserts.push(rec),
      onDelete: (id) => campaignDeletes.push(id),
      onVitalsBroadcast: () => {},
    });
    const unsubUser = subscribeToUserCharacters('liam', {
      onUpsert: (rec) => userUpserts.push(rec),
      onDelete: (id) => userDeletes.push(id),
    });

    try {
      // Only ONE postgres_changes channel should exist on public.characters
      const sharedChannels = createdChannels.filter((c) => c.name === 'characters-shared-sync');
      expect(sharedChannels).toHaveLength(1);
      expect(sharedChannels[0].pgHandlers).toHaveLength(1);

      const emitPg = (payload: Record<string, unknown>) => {
        for (const h of sharedChannels[0].pgHandlers) h(payload);
      };

      const rowV1 = {
        id: 'char-rt-1',
        name: 'Lyra',
        campaign_id: 'camp-rt-1',
        username: 'liam',
        editor_usernames: [],
        data: makeTestCharacter({ id: 'char-rt-1', campaignId: 'camp-rt-1', currentHp: 18 }),
        updated_at: '2026-06-01T10:00:00.000Z',
      };

      // 1. Single event fans out to BOTH campaign and user subscribers
      emitPg({ eventType: 'UPDATE', new: rowV1, old: { id: 'char-rt-1', campaign_id: 'camp-rt-1' } });
      expect(campaignUpserts).toHaveLength(1);
      expect(userUpserts).toHaveLength(1);

      // 2. Duplicate delivery with identical (id, updated_at) is dropped immediately
      emitPg({ eventType: 'UPDATE', new: rowV1, old: { id: 'char-rt-1', campaign_id: 'camp-rt-1' } });
      expect(campaignUpserts).toHaveLength(1);
      expect(userUpserts).toHaveLength(1);

      // 3. Pre-marked local save signature suppresses the delayed Postgres WAL self-echo
      const rowV2 = {
        ...rowV1,
        data: makeTestCharacter({ id: 'char-rt-1', campaignId: 'camp-rt-1', currentHp: 12 }),
        updated_at: '2026-06-01T10:00:05.000Z',
      };
      markCharacterRealtimeEventSeen(rowV2.id, rowV2.updated_at);
      emitPg({ eventType: 'UPDATE', new: rowV2, old: { id: 'char-rt-1', campaign_id: 'camp-rt-1' } });
      expect(campaignUpserts).toHaveLength(1);
      expect(userUpserts).toHaveLength(1);

      // 4. Genuine remote update with newer updated_at is delivered to both subscribers
      const rowV3 = {
        ...rowV1,
        data: makeTestCharacter({ id: 'char-rt-1', campaignId: 'camp-rt-1', currentHp: 9 }),
        updated_at: '2026-06-01T10:00:10.000Z',
      };
      emitPg({ eventType: 'UPDATE', new: rowV3, old: { id: 'char-rt-1', campaign_id: 'camp-rt-1' } });
      expect(campaignUpserts).toHaveLength(2);
      expect(userUpserts).toHaveLength(2);
      expect(campaignUpserts[1].data.currentHp).toBe(9);

      // 5. Unsubscribing one subscriber keeps the shared channel alive; unsubscribing both removes it
      unsubUser();
      expect(mockRemoveChannel).not.toHaveBeenCalledWith(sharedChannels[0]);
      campHandle.unsubscribe();
      expect(mockRemoveChannel).toHaveBeenCalledWith(sharedChannels[0]);
    } finally {
      resetSharedCharactersRealtimeForTests();
    }
  });

  it('sanitizes homebrew overrides, features, and spells in normalizer and round-trips through JSON export/import (3c)', () => {
    const rawWithDirtyHomebrew = {
      ...makeTestCharacter({ name: 'Homebrew Hero' }),
      homebrew: {
        overrides: {
          acOverride: 99, // clamps to 40
          acBonus: Number.POSITIVE_INFINITY, // dropped
          maxHpBonus: -9999, // clamps to -500
          speedBonus: Number.NaN, // dropped
          initiativeBonus: 45, // clamps to 30
          allSavesBonus: -45, // clamps to -30
          spellAttackBonus: 0, // zero omitted
          spellSaveDcBonus: 2,
          customResistances: [' Fire ', 'fire', '', 'Radiant'],
          customImmunities: ['Poison', 'POISON'],
          customLanguages: ['Qualith', 'qualith'],
          customProficiencies: ['Airships', '  ', 'airships'],
        },
        customFeatures: [
          {
            id: 'feat-1',
            name: '  Fey Blink  ',
            sourceLabel: 'Boon',
            description: 'Teleport 15 ft.',
            actionType: 'bonus',
            maxUses: 250, // clamps to 99
            recharge: 'short',
          },
          {
            id: 'feat-blank',
            name: '   ', // dropped
            description: 'Should be ignored',
          },
          {
            id: 'feat-bad-type',
            name: 'Weird Trait',
            description: 'Falls back to passive',
            actionType: 'free-action',
            maxUses: Number.POSITIVE_INFINITY,
          },
        ],
        customSpells: [
          {
            id: 'spell-1',
            name: 'Starbolt',
            level: 15, // clamps to 9
            school: 'Evocation',
            castingTime: '1 Action',
            range: '120 ft',
            components: 'V, S',
            duration: 'Instantaneous',
            concentration: true,
            ritual: false,
            alwaysPrepared: true,
            damageOrEffect: '4d8 Radiant',
            description: 'A bolt of starlight.',
          },
          {
            id: 'spell-blank',
            name: '',
            level: 1,
            castingTime: '1 Action',
            range: 'Self',
            components: 'V',
            duration: 'Instantaneous',
            description: 'Dropped',
          },
        ],
      },
    };

    const normalized = normalizeCharacterState(rawWithDirtyHomebrew);
    expect(normalized.homebrew).toBeDefined();
    expect(normalized.homebrew?.overrides).toEqual({
      acOverride: 40,
      maxHpBonus: -500,
      initiativeBonus: 30,
      allSavesBonus: -30,
      spellSaveDcBonus: 2,
      customResistances: ['Fire', 'Radiant'],
      customImmunities: ['Poison'],
      customLanguages: ['Qualith'],
      customProficiencies: ['Airships'],
    });
    expect(normalized.homebrew?.customFeatures).toEqual([
      {
        id: 'feat-1',
        name: 'Fey Blink',
        sourceLabel: 'Boon',
        description: 'Teleport 15 ft.',
        actionType: 'bonus',
        maxUses: 99,
        recharge: 'short',
      },
      {
        id: 'feat-bad-type',
        name: 'Weird Trait',
        description: 'Falls back to passive',
        actionType: 'passive',
      },
    ]);
    expect(normalized.homebrew?.customSpells).toEqual([
      {
        id: 'spell-1',
        name: 'Starbolt',
        level: 9,
        school: 'Evocation',
        castingTime: '1 Action',
        range: '120 ft',
        components: 'V, S',
        duration: 'Instantaneous',
        concentration: true,
        alwaysPrepared: true,
        damageOrEffect: '4d8 Radiant',
        description: 'A bolt of starlight.',
      },
    ]);

    // Empty homebrew collapses to undefined
    const emptyNorm = normalizeCharacterState({
      ...makeTestCharacter(),
      homebrew: { overrides: { acBonus: 0 }, customFeatures: [], customSpells: [] },
    });
    expect(emptyNorm.homebrew).toBeUndefined();

    // JSON Export -> Import round-trip preserves all homebrew data cleanly
    const envelope = buildCharacterExportPayload(normalized);
    const parsed = parseImportedCharacterJson(JSON.stringify(envelope), {
      currentUsername: 'PlayerTwo',
      campaignId: null,
    });
    expect('character' in parsed).toBe(true);
    if ('character' in parsed) {
      expect(parsed.character.homebrew).toEqual(normalized.homebrew);
    }
  });

  it('snapshots, renames, duplicates, and sanitizes encounter presets and combatant concentration state (3b)', () => {
    const preset = snapshotMonstersToPreset(
      '  Goblin Ambush  ',
      [
        {
          id: 'pc-1',
          name: 'Bram Shield',
          initiative: 15,
          type: 'pc',
          isPc: true,
          characterId: 'char-bram',
          maxHp: 22,
          currentHp: 22,
          ac: 18,
          conditions: [],
        },
        {
          id: 'comp-1',
          name: 'Sildar',
          initiative: 12,
          type: 'companion',
          isPc: false,
          companionId: 'camp-comp-1',
          maxHp: 27,
          currentHp: 27,
          ac: 16,
          conditions: [],
        },
        {
          id: 'm-1',
          name: 'Goblin 1',
          initiative: 14,
          initModifier: 2,
          type: 'monster',
          isPc: false,
          monsterId: 'Goblin|MM',
          maxHp: 7,
          currentHp: 3,
          ac: 15,
          conditions: ['Prone'],
          concentrating: true,
        },
        {
          id: 'm-2',
          name: 'Goblin 2',
          initiative: 9,
          initModifier: 2,
          type: 'monster',
          isPc: false,
          monsterId: 'Goblin|MM',
          maxHp: 7,
          currentHp: 7,
          ac: 15,
          conditions: [],
        },
        {
          id: 'm-3',
          name: 'Hobgoblin Captain',
          initiative: 11,
          initModifier: 1,
          type: 'monster',
          isPc: false,
          maxHp: 39,
          currentHp: 39,
          ac: 17,
          notes: 'Leads patrol',
          conditions: [],
        },
      ],
      'preset-1'
    );

    expect(preset).toEqual({
      id: 'preset-1',
      name: 'Goblin Ambush',
      combatants: [
        {
          name: 'Goblin',
          monsterId: 'Goblin|MM',
          initiativeBonus: 2,
          maxHp: 7,
          ac: 15,
          notes: undefined,
          count: 2,
        },
        {
          name: 'Hobgoblin Captain',
          initiativeBonus: 1,
          maxHp: 39,
          ac: 17,
          notes: 'Leads patrol',
          count: 1,
        },
      ],
    });

    // Rename & Duplicate helpers
    const renamed = renameEncounterPreset([preset!], 'preset-1', '  Cragmaw Patrol  ');
    expect(renamed?.[0].name).toBe('Cragmaw Patrol');
    expect(renameEncounterPreset([preset!], 'preset-1', '   ')).toBeNull();

    const copy1 = duplicateEncounterPreset(renamed![0], renamed!, 'preset-2');
    expect(copy1.name).toBe('Cragmaw Patrol (Copy)');
    expect(copy1.combatants).toEqual(renamed![0].combatants);
    const copy2 = duplicateEncounterPreset(renamed![0], [...renamed!, copy1], 'preset-3');
    expect(copy2.name).toBe('Cragmaw Patrol (Copy 2)');

    // normalizeCampaignSharedData sanitizes dirty/out-of-bounds preset fields
    const sanitizedShared = normalizeCampaignSharedData({
      encounterPresets: [
        {
          id: 'p-dirty',
          name: '   ',
          notes: '  Ambush notes  ',
          combatants: [
            {
              name: '  Wolf  ',
              monsterId: ' Wolf|MM ',
              count: 99, // clamps to 20
              initiativeBonus: Number.POSITIVE_INFINITY, // dropped
              maxHp: -5, // clamps to 1
              ac: -2, // clamps to 0
              notes: '  Pack Tactics  ',
            },
          ],
        },
      ],
    });
    expect(sanitizedShared.encounterPresets).toEqual([
      {
        id: 'p-dirty',
        name: 'Unnamed Encounter',
        notes: 'Ambush notes',
        combatants: [
          {
            name: 'Wolf',
            monsterId: 'Wolf|MM',
            count: 20,
            initiativeBonus: undefined,
            maxHp: 1,
            ac: 0,
            notes: 'Pack Tactics',
          },
        ],
      },
    ]);

    // normalizeInitiativeState preserves `concentrating: true` and omits when false
    const normInit = normalizeInitiativeState({
      round: 2,
      activeIndex: 0,
      combatants: [
        { id: 'c1', name: 'Mage', initiative: 12, type: 'monster', concentrating: true },
        { id: 'c2', name: 'Guard', initiative: 8, type: 'monster', concentrating: false },
      ],
    });
    expect(normInit.combatants[0].concentrating).toBe(true);
    expect(normInit.combatants[1].concentrating).toBeUndefined();
  });

  it('enforces bounded Realtime reconnect backoff, clean teardown, and single-channel guard across repeated forceReconnectRealtime calls', () => {
    vi.useFakeTimers();
    try {
      resetSharedCharactersRealtimeForTests();

      // Verify bounded exponential backoff schedule: 1s -> 2s -> 4s -> 8s -> 16s -> max 30s
      expect(REALTIME_BACKOFF_STEPS_MS).toEqual([1000, 2000, 4000, 8000, 16000, 30000]);
      expect(computeRealtimeBackoffMs(0)).toBe(1000);
      expect(computeRealtimeBackoffMs(1)).toBe(2000);
      expect(computeRealtimeBackoffMs(2)).toBe(4000);
      expect(computeRealtimeBackoffMs(3)).toBe(8000);
      expect(computeRealtimeBackoffMs(4)).toBe(16000);
      expect(computeRealtimeBackoffMs(5)).toBe(30000);
      expect(computeRealtimeBackoffMs(12)).toBe(30000);

      interface MockChanInstance {
        topic: string;
        postgresHandlers: Array<(payload: unknown) => void>;
        statusCb?: (status: string, err?: unknown) => void;
      }
      const createdChannels: MockChanInstance[] = [];

      mockChannel.mockImplementation((topic: string) => {
        const entry: MockChanInstance = { topic, postgresHandlers: [] };
        createdChannels.push(entry);
        const chan = {
          topic,
          on: vi.fn((eventType: string, _filter: unknown, cb: (payload: unknown) => void) => {
            if (eventType === 'postgres_changes') {
              entry.postgresHandlers.push(cb);
            }
            return chan;
          }),
          subscribe: vi.fn((cb?: (status: string, err?: unknown) => void) => {
            entry.statusCb = cb;
            return chan;
          }),
          send: vi.fn().mockResolvedValue('ok'),
        };
        return chan;
      });

      const observedStates: RealtimeConnectionState[] = [];
      const unsubState = subscribeToRealtimeConnectionState((s) => observedStates.push(s));

      const campaignUpserts: StoredCharacterRecord[] = [];
      const userUpserts: StoredCharacterRecord[] = [];

      const campSync = subscribeToCampaignSync('camp-sleep-1', {
        onUpsert: (r) => campaignUpserts.push(r),
        onDelete: () => {},
        onVitalsBroadcast: () => {},
      });
      const unsubUser = subscribeToUserCharacters('liam', {
        onUpsert: (r) => userUpserts.push(r),
        onDelete: () => {},
      });

      // Exactly 1 shared postgres_changes channel + 1 broadcast channel created initially
      expect(createdChannels.filter((c) => c.topic === 'characters-shared-sync')).toHaveLength(1);
      expect(createdChannels.filter((c) => c.topic === 'campaign-sync-camp-sleep-1')).toHaveLength(1);

      const initialShared = createdChannels.find((c) => c.topic === 'characters-shared-sync')!;
      const initialBroadcast = createdChannels.find((c) => c.topic === 'campaign-sync-camp-sleep-1')!;
      initialShared.statusCb?.('SUBSCRIBED');
      initialBroadcast.statusCb?.('SUBSCRIBED');
      expect(getRealtimeConnectionState()).toBe('connected');

      // Trigger CHANNEL_ERROR -> enters 'reconnecting' and schedules 1s backoff
      initialShared.statusCb?.('CHANNEL_ERROR', { message: 'socket closed' });
      expect(getRealtimeConnectionState()).toBe('reconnecting');

      // Advance 999ms: still waiting
      vi.advanceTimersByTime(999);
      expect(createdChannels.filter((c) => c.topic === 'characters-shared-sync')).toHaveLength(1);

      // Advance 1ms (1s total): old channel cleanly removed and replaced once
      vi.advanceTimersByTime(1);
      expect(mockRemoveChannel).toHaveBeenCalledTimes(1);
      expect(createdChannels.filter((c) => c.topic === 'characters-shared-sync')).toHaveLength(2);

      // Trigger TIMED_OUT on second attempt -> next backoff is 2s
      const retryShared1 = createdChannels.filter((c) => c.topic === 'characters-shared-sync')[1];
      retryShared1.statusCb?.('TIMED_OUT');
      vi.advanceTimersByTime(1999);
      expect(createdChannels.filter((c) => c.topic === 'characters-shared-sync')).toHaveLength(2);
      vi.advanceTimersByTime(1);
      expect(createdChannels.filter((c) => c.topic === 'characters-shared-sync')).toHaveLength(3);

      // Subscribe succeeds -> resets backoff and returns to 'connected'
      const retryShared2 = createdChannels.filter((c) => c.topic === 'characters-shared-sync')[2];
      retryShared2.statusCb?.('SUBSCRIBED');
      expect(getRealtimeConnectionState()).toBe('connected');

      // Offline indicator transitions cleanly without spawning channels
      setRealtimeBrowserOnline(false);
      expect(getRealtimeConnectionState()).toBe('offline');
      expect(forceReconnectRealtime({ forceAll: true })).toBe(false);
      setRealtimeBrowserOnline(true);
      expect(getRealtimeConnectionState()).toBe('connected');

      // Repeated rapid forceReconnectRealtime({ forceAll: true }) calls:
      // 1st call reconnects both channels cleanly; immediate 2nd burst call is debounced once healthy
      vi.advanceTimersByTime(5000);
      const countBeforeForce = createdChannels.length;
      expect(forceReconnectRealtime({ forceAll: true })).toBe(true);
      expect(createdChannels.length).toBe(countBeforeForce + 2);

      const latestShared = createdChannels
        .filter((c) => c.topic === 'characters-shared-sync')
        .at(-1)!;
      const latestBroadcast = createdChannels
        .filter((c) => c.topic === 'campaign-sync-camp-sleep-1')
        .at(-1)!;
      latestShared.statusCb?.('SUBSCRIBED');
      latestBroadcast.statusCb?.('SUBSCRIBED');
      expect(getRealtimeConnectionState()).toBe('connected');

      // Immediate burst call within 1500ms debounce window while healthy is a no-op
      expect(forceReconnectRealtime({ forceAll: true })).toBe(false);
      expect(createdChannels.length).toBe(countBeforeForce + 2);

      // Deliver a single character UPDATE on the reconnected shared channel:
      // Each subscriber (campaign + user) receives it EXACTLY ONCE (no duplicate listeners!)
      const charData = makeTestCharacter({
        id: 'char-wake-1',
        name: 'Kael',
        campaignId: 'camp-sleep-1',
        ownerUsername: 'liam',
        currentHp: 19,
      });
      latestShared.postgresHandlers[0]({
        eventType: 'UPDATE',
        new: {
          id: 'char-wake-1',
          name: 'Kael',
          campaign_id: 'camp-sleep-1',
          owner_username: 'liam',
          editor_usernames: [],
          updated_at: '2026-12-13T05:00:00.000Z',
          data: charData,
        },
        old: { id: 'char-wake-1', campaign_id: 'camp-sleep-1' },
      });

      expect(campaignUpserts).toHaveLength(1);
      expect(userUpserts).toHaveLength(1);
      expect(campaignUpserts[0].data.currentHp).toBe(19);
      expect(observedStates).toContain('reconnecting');
      expect(observedStates).toContain('offline');

      campSync.unsubscribe();
      unsubUser();
      unsubState();
      resetSharedCharactersRealtimeForTests();
    } finally {
      vi.useRealTimers();
    }
  });

  it('guards wake-up catch-up refresh so newer remote updates apply only when clean and never clobber unsaved local edits', () => {
    // Timestamp comparator edge cases
    expect(
      isRemoteTimestampNewer('2026-12-13T05:10:00.000Z', '2026-12-13T05:05:00.000Z')
    ).toBe(true);
    expect(
      isRemoteTimestampNewer('2026-12-13T05:05:00.000Z', '2026-12-13T05:05:00.000Z')
    ).toBe(false);
    expect(
      isRemoteTimestampNewer('2026-12-13T05:00:00.000Z', '2026-12-13T05:05:00.000Z')
    ).toBe(false);
    expect(isRemoteTimestampNewer(null, '2026-12-13T05:05:00.000Z')).toBe(false);
    expect(isRemoteTimestampNewer('2026-12-13T05:05:00.000Z', null)).toBe(true);

    // 1. Clean local state + strictly newer remote updated_at -> apply cleanly
    expect(
      shouldApplyWakeupCharacterRefresh({
        remoteUpdatedAt: '2026-12-13T05:10:00.000Z',
        lastAppliedUpdatedAt: '2026-12-13T05:05:00.000Z',
        hasUnsavedLocalEdits: false,
      })
    ).toBe('apply');

    // 2. Clean local state + equal or older remote updated_at -> skip (no redundant state reset)
    expect(
      shouldApplyWakeupCharacterRefresh({
        remoteUpdatedAt: '2026-12-13T05:05:00.000Z',
        lastAppliedUpdatedAt: '2026-12-13T05:05:00.000Z',
        hasUnsavedLocalEdits: false,
      })
    ).toBe('skip');
    expect(
      shouldApplyWakeupCharacterRefresh({
        remoteUpdatedAt: '2026-12-13T04:59:00.000Z',
        lastAppliedUpdatedAt: '2026-12-13T05:05:00.000Z',
        hasUnsavedLocalEdits: false,
      })
    ).toBe('skip');

    // 3. Unsaved local edits present -> NEVER apply remote refresh (even if remote is newer);
    //    signal caller to flush pending local changes instead
    expect(
      shouldApplyWakeupCharacterRefresh({
        remoteUpdatedAt: '2026-12-13T05:15:00.000Z',
        lastAppliedUpdatedAt: '2026-12-13T05:05:00.000Z',
        hasUnsavedLocalEdits: true,
      })
    ).toBe('flush_local');
  });

  it('deduplicates concurrent loadCompendiumData calls and recovers cleanly on retry after transient failure', async () => {
    resetCompendiumLoaderForTests();
    const originalFetch = globalThis.fetch;

    try {
      let shouldFail = true;
      const fetchSpy = vi.fn(async (url: string) => {
        if (shouldFail) {
          return { ok: false, status: 503, json: async () => ({}) } as Response;
        }
        if (url.endsWith('/manifest.json')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              generatedAt: '2026-12-13T00:00:00.000Z',
              sourceType: '5etools-src',
              counts: { classes: 0, races: 0, backgrounds: 0, feats: 0, spells: 0, optionalFeatures: 0, items: 0 },
              sourceLabels: { XPHB: "Player's Handbook (2024)" },
              sources2024: ['XPHB'],
            }),
          } as Response;
        }
        return {
          ok: true,
          status: 200,
          json: async () => [],
        } as Response;
      });
      vi.stubGlobal('fetch', fetchSpy);

      // Two concurrent calls share one in-flight fetch (9 split files total, NOT 18) and reject cleanly
      const [r1, r2] = await Promise.allSettled([loadCompendiumData(), loadCompendiumData()]);
      expect(r1.status).toBe('rejected');
      expect(r2.status).toBe('rejected');
      expect(fetchSpy).toHaveBeenCalledTimes(9);
      expect(getCompendiumSnapshot().status).toBe('error');
      expect(getCompendiumSnapshot().data).toBeNull();

      // Retry after transient failure succeeds and deduplicates concurrent callers
      shouldFail = false;
      const [ok1, ok2] = await Promise.all([loadCompendiumData(), loadCompendiumData()]);
      expect(ok1).toBe(ok2);
      expect(fetchSpy).toHaveBeenCalledTimes(18);
      expect(getCompendiumSnapshot().status).toBe('ready');
      expect(getCompendiumSnapshot().data).toBe(ok1);

      // Cached result returns immediately with zero additional fetches
      const ok3 = await loadCompendiumData();
      expect(ok3).toBe(ok1);
      expect(fetchSpy).toHaveBeenCalledTimes(18);
    } finally {
      vi.stubGlobal('fetch', originalFetch);
      resetCompendiumLoaderForTests();
    }
  });

  it('exports portable campaign backups without sensitive fields, rejects invalid JSON, sanitizes payloads, and remaps IDs on import', () => {
    const campaign = {
      id: 'camp-secret-uuid',
      name: 'Curse of Strahd!!',
      join_code: 'LIVE99',
      dm_username: 'secret_dm',
      editor_usernames: ['co_dm'],
      member_usernames: ['player_one'],
      allowed_sources: ['XPHB', 'MM'],
      shared_data: {
        ...createEmptySharedData(),
        dmNotes: 'Meet at Blood of the Vine.',
        partyStash: [{ id: 'loot-1', name: 'Sunsword Hilt', quantity: 1, notes: 'Glowing' }],
        companions: [
          {
            id: 'comp-1',
            name: 'Ireena',
            ac: 14,
            maxHp: 22,
            currentHp: 18,
            tempHp: 0,
            visibleToPlayers: true,
          },
        ],
        encounterPresets: [
          {
            id: 'preset-1',
            name: 'Wolf Pack',
            combatants: [{ name: 'Dire Wolf', count: 2, maxHp: 37, ac: 14 }],
          },
        ],
      },
      initiative_state: {
        round: 2,
        activeIndex: 0,
        visibleToPlayers: true,
        combatants: [
          {
            id: 'comb-pc-1',
            name: 'Lyra',
            initiative: 17,
            type: 'pc' as const,
            isPc: true,
            characterId: 'old-char-1',
            maxHp: 24,
            currentHp: 20,
            ac: 16,
            conditions: [],
          },
          {
            id: 'comb-m-1',
            name: 'Strahd Zombie',
            initiative: 8,
            type: 'monster' as const,
            isPc: false,
            maxHp: 30,
            currentHp: 30,
            ac: 8,
            conditions: [],
          },
        ],
      },
      created_at: '2026-12-01T00:00:00.000Z',
      updated_at: '2026-12-12T00:00:00.000Z',
    };

    const charRec: StoredCharacterRecord = {
      id: 'old-char-1',
      name: 'Lyra',
      campaign_id: 'camp-secret-uuid',
      username: 'player_one',
      editor_usernames: ['co_dm'],
      updated_at: '2026-12-12T00:00:00.000Z',
      data: makeTestCharacter({
        id: 'old-char-1',
        name: 'Lyra',
        campaignId: 'camp-secret-uuid',
        ownerUsername: 'player_one',
        editorUsernames: ['co_dm'],
        pendingTransfer: {
          fromUsername: 'player_one',
          toUsername: 'other_user',
          requestedAt: '2026-12-12T00:00:00.000Z',
        },
      }),
    };

    // Filename formatting
    expect(sanitizeCampaignBackupFilename('Curse of Strahd!!', new Date(2026, 11, 12))).toBe(
      'curse-of-strahd-backup-2026-12-12.json'
    );

    // Build portable bundle and confirm sensitive/environment fields are stripped
    const bundle = buildCampaignBackupBundle(campaign, [charRec], { includeCharacters: true });
    expect(bundle.format).toBe(CAMPAIGN_BACKUP_FORMAT);
    expect(bundle.version).toBe(CAMPAIGN_BACKUP_VERSION);
    expect('id' in bundle.campaign).toBe(false);
    expect('join_code' in bundle.campaign).toBe(false);
    expect('dm_username' in bundle.campaign).toBe(false);
    expect('editor_usernames' in bundle.campaign).toBe(false);
    expect('member_usernames' in bundle.campaign).toBe(false);
    expect(bundle.characters).toHaveLength(1);
    expect(bundle.characters![0].data.ownerUsername).toBeNull();
    expect(bundle.characters![0].data.editorUsernames).toEqual([]);
    expect(bundle.characters![0].data.pendingTransfer).toBeNull();
    expect(bundle.characters![0].data.campaignId).toBeNull();

    // Validation rejects empty, corrupt, unrecognized format, wrong version, and missing name
    expect('error' in parseCampaignBackupJson('')).toBe(true);
    expect('error' in parseCampaignBackupJson('{not json')).toBe(true);
    expect('error' in parseCampaignBackupJson(JSON.stringify({ format: 'wrong', version: 1 }))).toBe(true);
    expect(
      'error' in
        parseCampaignBackupJson(
          JSON.stringify({ format: CAMPAIGN_BACKUP_FORMAT, version: 99, campaign: { name: 'X' } })
        )
    ).toBe(true);
    expect(
      'error' in
        parseCampaignBackupJson(
          JSON.stringify({ format: CAMPAIGN_BACKUP_FORMAT, version: 1, campaign: { name: '   ' } })
        )
    ).toBe(true);

    // Parse & sanitize malformed values
    const tampered = JSON.parse(JSON.stringify(bundle));
    tampered.campaign.shared_data.encounterPresets[0].combatants[0].count = 999; // clamps to 20
    const parsed = parseCampaignBackupJson(JSON.stringify(tampered));
    expect('backup' in parsed).toBe(true);
    if (!('backup' in parsed)) return;

    expect(parsed.backup.sharedData.encounterPresets?.[0].combatants[0].count).toBe(20);
    expect(parsed.backup.summary).toEqual({
      encounterPresetCount: 1,
      sharedNoteCount: 1,
      lootCount: 1,
      companionCount: 1,
      initiativeCombatantCount: 2,
      characterCount: 1,
    });

    // Import WITH characters -> fresh character UUID & remapped initiative characterId
    const importedWithChars = prepareImportedCampaign(parsed.backup, {
      campaignName: 'Strahd Imported',
      currentUsername: 'new_dm',
      includeCharacters: true,
    });
    expect(importedWithChars.campaignName).toBe('Strahd Imported');
    expect(importedWithChars.characters).toHaveLength(1);
    const newCharId = importedWithChars.characters[0].id;
    expect(newCharId).not.toBe('old-char-1');
    expect(importedWithChars.characters[0].ownerUsername).toBe('new_dm');
    expect(importedWithChars.initiativeState.combatants[0].characterId).toBe(newCharId);

    // Import WITHOUT characters -> stale characterId cleared safely
    const importedNoChars = prepareImportedCampaign(parsed.backup, {
      campaignName: 'Strahd Clean',
      currentUsername: 'new_dm',
      includeCharacters: false,
    });
    expect(importedNoChars.characters).toHaveLength(0);
    expect(importedNoChars.initiativeState.combatants[0].characterId).toBeUndefined();

    // Restore into active campaign -> clears unmatched characterId while preserving live match
    const restoredEmptyParty = prepareRestoredSharedData(parsed.backup, []);
    expect(restoredEmptyParty.initiativeState.combatants[0].characterId).toBeUndefined();
    const restoredMatchingParty = prepareRestoredSharedData(parsed.backup, [charRec]);
    expect(restoredMatchingParty.initiativeState.combatants[0].characterId).toBe('old-char-1');
  });

  it('normalizes hiddenFromPlayers and initiativeSettings, redacts hidden foes in sanitizeCampaignForUser, and round-trips through Campaign Backup', () => {
    const rawShared = normalizeCampaignSharedData({
      initiativeSettings: {
        showMonsterHealthStatus: false,
        showPartyExactHp: false,
      },
    });
    expect(rawShared.initiativeSettings).toEqual({
      showMonsterHealthStatus: false,
      showPartyExactHp: false,
    });

    const rawInit = normalizeInitiativeState({
      round: 2,
      activeIndex: 0,
      combatants: [
        {
          id: 'm-1',
          name: 'Goblin Boss',
          initiative: 14,
          type: 'monster',
          currentHp: 10,
          maxHp: 21,
          ac: 17,
          notes: 'Carries the dungeon key',
          monsterId: 'Goblin Boss|MM',
        },
        {
          id: 'm-2',
          name: 'Ambush Bugbear',
          initiative: 11,
          type: 'monster',
          currentHp: 27,
          maxHp: 27,
          ac: 16,
          notes: 'Hiding behind pillar',
          hiddenFromPlayers: true,
        },
      ],
    });
    expect(rawInit.combatants[0].hiddenFromPlayers).toBeUndefined();
    expect(rawInit.combatants[1].hiddenFromPlayers).toBe(true);

    // sanitizeCampaignForUser masks hidden monster identity & computes qualitative health for visible monsters
    const camp = {
      id: 'camp-fog-1',
      name: 'Cragmaw Cave',
      join_code: 'FOG123',
      dm_username: 'DM_Liam',
      editor_usernames: [],
      member_usernames: ['Player_Bob'],
      allowed_sources: null as string[] | null,
      shared_data: {
        ...createEmptySharedData(),
        initiativeSettings: { showMonsterHealthStatus: true, showPartyExactHp: false },
      },
      initiative_state: rawInit,
      created_at: '2026-12-01T00:00:00.000Z',
      updated_at: '2026-12-12T00:00:00.000Z',
    };

    const forPlayer = sanitizeCampaignForUser(camp, 'Player_Bob');
    expect(forPlayer.shared_data.initiativeSettings).toEqual({
      showMonsterHealthStatus: true,
      showPartyExactHp: false,
    });
    const visibleFoe = forPlayer.initiative_state.combatants[0];
    expect(visibleFoe.name).toBe('Goblin Boss');
    expect(visibleFoe.healthStatus).toBe('Bloodied'); // 10/21 <= 50%
    expect(visibleFoe.currentHp).toBeUndefined();
    expect(visibleFoe.maxHp).toBeUndefined();
    expect(visibleFoe.ac).toBeUndefined();
    expect(visibleFoe.notes).toBeUndefined();
    expect(visibleFoe.monsterId).toBeUndefined();

    const hiddenFoe = forPlayer.initiative_state.combatants[1];
    expect(hiddenFoe.hiddenFromPlayers).toBe(true);
    expect(hiddenFoe.name).toBe('Hidden Combatant');
    expect(hiddenFoe.notes).toBeUndefined();

    // Round-trip through Campaign Backup JSON export & import preserves both fields
    const bundle = buildCampaignBackupBundle(camp, [], { includeCharacters: false });
    const parsed = parseCampaignBackupJson(JSON.stringify(bundle));
    expect('backup' in parsed).toBe(true);
    if (!('backup' in parsed)) return;
    expect(parsed.backup.sharedData.initiativeSettings).toEqual({
      showMonsterHealthStatus: true,
      showPartyExactHp: false,
    });
    expect(parsed.backup.initiativeState.combatants[1].hiddenFromPlayers).toBe(true);
  });

  it('enforces 2014 vs 2024 Find Familiar & Pact of the Chain monster eligibility and deduplication', () => {
    const mk = (
      id: string,
      name: string,
      source: string,
      edition: '2014' | '2024',
      cr: string,
      type: string
    ): MonsterIndexEntry => ({
      id,
      name,
      source,
      edition,
      cr,
      type,
      size: 'Tiny',
      ac: 11,
      hp: 1,
      dexMod: 1,
    });

    const owl2014 = mk('Owl|MM', 'Owl', 'MM', '2014', '0', 'Beast');
    const owl2024 = mk('Owl|XMM', 'Owl', 'XMM', '2024', '0', 'Beast');
    const badger2014 = mk('Badger|MM', 'Badger', 'MM', '2014', '0', 'Beast');
    const badger2024 = mk('Badger|XMM', 'Badger', 'XMM', '2024', '0', 'Beast');
    const swarm2024 = mk('Swarm of Rats|XMM', 'Swarm of Rats', 'XMM', '2024', '0', 'Swarm of Tiny Beasts');
    const poisonousSnake = mk('Poisonous Snake|MM', 'Poisonous Snake', 'MM', '2014', '1/8', 'Beast');
    const venomousSnake = mk('Venomous Snake|XMM', 'Venomous Snake', 'XMM', '2024', '1/8', 'Beast');
    const imp2014 = mk('Imp|MM', 'Imp', 'MM', '2014', '1', 'Fiend');
    const imp2024 = mk('Imp|XMM', 'Imp', 'XMM', '2024', '1', 'Fiend');
    const sphinx2024 = mk('Sphinx of Wonder|XMM', 'Sphinx of Wonder', 'XMM', '2024', '1', 'Celestial');
    const skeleton2014 = mk('Skeleton|MM', 'Skeleton', 'MM', '2014', '1/4', 'Undead');
    const skeleton2024 = mk('Skeleton|XMM', 'Skeleton', 'XMM', '2024', '1/4', 'Undead');

    // 2014 non-Chain: classic 15 PHB forms only, excludes non-PHB CR 0 beasts, 2024 stat blocks, and Chain forms
    expect(isMonsterEligibleForFindFamiliar(owl2014, '2014', false)).toBe(true);
    expect(isMonsterEligibleForFindFamiliar(poisonousSnake, '2014', false)).toBe(true);
    expect(isMonsterEligibleForFindFamiliar(owl2024, '2014', false)).toBe(false);
    expect(isMonsterEligibleForFindFamiliar(badger2014, '2014', false)).toBe(false);
    expect(isMonsterEligibleForFindFamiliar(imp2014, '2014', false)).toBe(false);

    // 2014 Pact of the Chain: adds the 4 classic Chain forms, excludes 2024-only Chain forms
    expect(isMonsterEligibleForFindFamiliar(imp2014, '2014', true)).toBe(true);
    expect(isMonsterEligibleForFindFamiliar(sphinx2024, '2014', true)).toBe(false);
    expect(isMonsterEligibleForFindFamiliar(skeleton2014, '2014', true)).toBe(false);
    expect(getEligibleFamiliarPresetForms('2014', true).some((f) => f.id === 'sphinx-of-wonder')).toBe(false);

    // 2024 non-Chain: any non-swarm CR 0 Beast, blocks swarms and CR 1/8+ / Chain forms
    expect(isMonsterEligibleForFindFamiliar(owl2024, '2024', false)).toBe(true);
    expect(isMonsterEligibleForFindFamiliar(badger2024, '2024', false)).toBe(true);
    expect(isMonsterEligibleForFindFamiliar(swarm2024, '2024', false)).toBe(false);
    expect(isMonsterEligibleForFindFamiliar(venomousSnake, '2024', false)).toBe(false);
    expect(isMonsterEligibleForFindFamiliar(imp2024, '2024', false)).toBe(false);

    // 2024 Pact of the Chain: adds all 8 2024 Chain forms including Sphinx of Wonder, Skeleton & Venomous Snake
    expect(isMonsterEligibleForFindFamiliar(imp2024, '2024', true)).toBe(true);
    expect(isMonsterEligibleForFindFamiliar(sphinx2024, '2024', true)).toBe(true);
    expect(isMonsterEligibleForFindFamiliar(skeleton2024, '2024', true)).toBe(true);
    expect(isMonsterEligibleForFindFamiliar(venomousSnake, '2024', true)).toBe(true);

    // Deduplication prefers active edition (XMM over MM for 2024)
    const deduped = dedupeFamiliarMonstersByEdition([owl2014, owl2024, badger2024], '2024');
    expect(deduped.map((m) => m.id)).toEqual(['Owl|XMM', 'Badger|XMM']);
  });

  it('sanitizes CharacterState.familiar and keeps it bidirectionally synced with companions', () => {
    const fromFamiliar = normalizeCharacterState({
      name: 'Milo',
      ruleset: '2024',
      familiar: {
        monsterId: 'Sphinx of Wonder|XMM',
        monsterSource: 'XMM',
        monsterName: 'Sphinx of Wonder',
        customName: 'Pip',
        creatureType: 'Celestial',
        currentHp: 19,
        maxHp: 24,
        tempHp: 4,
        ac: 13,
        dismissed: true,
      },
    });
    expect(fromFamiliar.familiar).toEqual({
      monsterId: 'Sphinx of Wonder|XMM',
      monsterSource: 'XMM',
      monsterName: 'Sphinx of Wonder',
      customName: 'Pip',
      creatureType: 'Celestial',
      currentHp: 19,
      maxHp: 24,
      tempHp: 4,
      ac: 13,
      dismissed: true,
    });
    expect(fromFamiliar.companions).toHaveLength(1);
    expect(fromFamiliar.companions?.[0]).toMatchObject({
      kind: 'familiar',
      templateId: 'find-familiar',
      name: 'Pip',
      monsterId: 'Sphinx of Wonder|XMM',
      creatureType: 'Celestial',
      currentHp: 19,
      maxHp: 24,
      tempHp: 4,
      ac: 13,
      active: false,
    });

    // Legacy save with Find Familiar only in companions auto-populates state.familiar
    const fromLegacy = normalizeCharacterState({
      name: 'Vex',
      ruleset: '2014',
      companions: [
        {
          id: 'fam-legacy',
          kind: 'familiar',
          templateId: 'find-familiar',
          name: 'Hoot',
          form: 'owl',
          creatureType: 'Fey',
          monsterId: 'Owl|MM',
          currentHp: 1,
          maxHp: 1,
          tempHp: 2,
          ac: 11,
          active: true,
        },
      ],
    });
    expect(fromLegacy.familiar).toMatchObject({
      monsterId: 'Owl|MM',
      monsterSource: 'MM',
      monsterName: 'Owl',
      customName: 'Hoot',
      creatureType: 'Fey',
      currentHp: 1,
      maxHp: 1,
      tempHp: 2,
      ac: 11,
      dismissed: false,
    });
  });
});
