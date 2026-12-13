import type {
  CampaignCompanion,
  CampaignHandout,
  CampaignInitiativeSettings,
  CampaignRecapEntry,
  CampaignRecord,
  CampaignSharedData,
  EncounterPreset,
  EncounterPresetCombatant,
  InitiativeCombatant,
  InitiativeCombatantTag,
  InitiativeState,
  PartyStashItem,
  QualitativeHealthStatus,
} from '../types/campaign';
import { getQualitativeHealthStatus } from '../utils/initiativePrivacy';
import { generateCharacterId } from '../data/defaultCharacter';
import { normalizeAllowedSources } from '../data/sources';
import { normalizeUsernameList } from './sanitize';
import { supabase } from './supabaseClient';
import {
  detachCampaignCharacters,
  detachUserCampaignCharacters,
  pruneLocalCharacterCampaignIds,
  registerManagedRealtimeChannel,
  stripUserFromCampaignCharacterEditors,
  transferUserCampaignCharactersToDm,
  type StorageBackendMode,
} from './storage';

const LOCAL_CAMPAIGNS_KEY = 'session-zero.campaigns.v1';
const LEGACY_JOINED_IDS_KEY = 'session-zero.joined-campaigns.v1';
const JOINED_KEY_PREFIX = 'joined_campaigns_';
const LOCAL_USERNAME_KEY = 'session-zero.username.v1';

function getJoinedCampaignsKey(username: string): string {
  const clean = username.trim().toLowerCase() || 'adventurer';
  return `${JOINED_KEY_PREFIX}${clean}`;
}

function clearLegacyGlobalJoinedKey(): void {
  try {
    window.localStorage.removeItem(LEGACY_JOINED_IDS_KEY);
  } catch {
    // ignore
  }
}

const JOIN_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Escape Postgres LIKE/ILIKE wildcards (`%`, `_`, `\`) so user input matches literally (B1) */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

/** Clear localStorage campaign cache when switching @Username so prior user's campaigns/DM notes never leak (B1) */
export function clearLocalCampaignCache(): void {
  try {
    window.localStorage.removeItem(LOCAL_CAMPAIGNS_KEY);
  } catch {
    // ignore
  }
}

/** Strip private DM data (`dmNotes`, hidden handouts, and hidden initiative state) for non-DM users (B1) */
export function sanitizeCampaignForUser(
  campaign: CampaignRecord,
  currentUsername: string
): CampaignRecord {
  if (canEditCampaign(campaign, currentUsername)) {
    return campaign;
  }
  const shared = normalizeCampaignSharedData(campaign.shared_data);
  const initState = normalizeInitiativeState(campaign.initiative_state);
  const hiddenInitiative = initState.visibleToPlayers === false;
  const visibleCompanionIds = new Set<string>(
    (shared.companions ?? []).filter((c) => c.visibleToPlayers).map((c) => c.id)
  );
  const sharedCompanionMonsterIds = new Set<string>(
    (shared.companions ?? [])
      .filter((c) => c.visibleToPlayers && c.statBlockVisibleToPlayers && c.monsterId)
      .map((c) => c.monsterId as string)
  );
  return {
    ...campaign,
    shared_data: {
      ...shared,
      dmNotes: '',
      handouts: shared.handouts.filter((h) => h.visibleToPlayers),
      encounterPresets: [],
      ...(shared.companions
        ? {
            companions: shared.companions
              .filter((c) => c.visibleToPlayers)
              .map((c) => {
                if (c.statBlockVisibleToPlayers && c.monsterId) {
                  return c;
                }
                const {
                  monsterId: _mid,
                  statBlockVisibleToPlayers: _sbv,
                  ...safeCompanion
                } = c;
                return safeCompanion;
              }),
          }
        : {}),
    },
    initiative_state: hiddenInitiative
      ? { round: 1, activeIndex: 0, combatants: [], visibleToPlayers: false }
      : {
          ...initState,
          // Never expose enemy monster stat blocks, HP, AC, DM notes, or hidden ambush identities to non-DM players;
          // compute qualitative healthStatus before stripping exact monster HP so Player View remains accurate.
          combatants: initState.combatants.map((c) => {
            if (c.hiddenFromPlayers === true) {
              return {
                id: c.id,
                name: 'Hidden Combatant',
                initiative: c.initiative,
                type: 'monster' as const,
                isPc: false,
                conditions: [],
                hiddenFromPlayers: true,
              };
            }
            if (c.type !== 'monster') {
              let next = c;
              if (next.companionId && !visibleCompanionIds.has(next.companionId)) {
                const {
                  companionId: _cid,
                  monsterId: _mid,
                  maxHp: _mhp,
                  currentHp: _chp,
                  tempHp: _thp,
                  ac: _ac,
                  notes: _notes,
                  ...safeHiddenAlly
                } = next;
                return { ...safeHiddenAlly, type: 'companion' as const, isPc: false };
              }
              if (next.monsterId && !sharedCompanionMonsterIds.has(next.monsterId)) {
                const { monsterId: _mid, ...safeAlly } = next;
                next = safeAlly;
              }
              return next;
            }
            const computedHealthStatus: QualitativeHealthStatus | undefined =
              shared.initiativeSettings?.showMonsterHealthStatus !== false
                ? typeof c.currentHp === 'number' && typeof c.maxHp === 'number'
                  ? getQualitativeHealthStatus(c.currentHp, c.maxHp)
                  : c.healthStatus
                : undefined;
            const {
              monsterId: _mid,
              companionId: _cid,
              maxHp: _mhp,
              currentHp: _chp,
              tempHp: _thp,
              ac: _ac,
              notes: _notes,
              healthStatus: _hs,
              ...safeMonster
            } = c;
            return {
              ...safeMonster,
              ...(computedHealthStatus ? { healthStatus: computedHealthStatus } : {}),
            };
          }),
        },
  };
}

function formatSupabaseError(
  error:
    | { code?: string | null; message?: string | null; details?: string | null; hint?: string | null }
    | null
    | undefined
): string {
  if (!error) return 'Unknown Supabase error';
  const parts: string[] = [];
  if (error.message) parts.push(error.message);
  if (error.details && error.details !== error.message) parts.push(error.details);
  if (error.hint) parts.push(`Hint: ${error.hint}`);
  const body = parts.join(' — ') || 'Unknown Supabase error';
  return error.code ? `${body} (code: ${error.code})` : body;
}

export function getStoredUsername(): string {
  try {
    const val = window.localStorage.getItem(LOCAL_USERNAME_KEY)?.trim();
    if (val) return val;
  } catch {
    // ignore
  }
  return 'Adventurer';
}

export function setStoredUsername(username: string): string {
  const cleaned = username.trim() || 'Adventurer';
  try {
    window.localStorage.setItem(LOCAL_USERNAME_KEY, cleaned);
  } catch {
    // ignore
  }
  return cleaned;
}

export function generateJoinCode(length = 6): string {
  let code = '';
  for (let i = 0; i < length; i++) {
    const idx = Math.floor(Math.random() * JOIN_CODE_ALPHABET.length);
    code += JOIN_CODE_ALPHABET[idx];
  }
  return code;
}

export function createEmptyInitiativeState(): InitiativeState {
  return {
    round: 1,
    activeIndex: 0,
    combatants: [],
  };
}

export function createEmptySharedData(): CampaignSharedData {
  return {
    recaps: [],
    handouts: [],
    partyCurrency: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 },
    partyStash: [],
    dmNotes: '',
  };
}

export function normalizeCampaignSharedData(raw: unknown): CampaignSharedData {
  if (!raw || typeof raw !== 'object') return createEmptySharedData();
  const rec = raw as Record<string, unknown>;
  const now = new Date().toISOString();

  const recaps: CampaignRecapEntry[] = Array.isArray(rec.recaps)
    ? rec.recaps
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
        .map((r) => ({
          id: typeof r.id === 'string' && r.id ? r.id : generateCharacterId(),
          title:
            typeof r.title === 'string' && r.title.trim() ? r.title.trim() : 'Session Recap',
          date:
            typeof r.date === 'string' && r.date.trim()
              ? r.date.trim()
              : now.slice(0, 10),
          body: typeof r.body === 'string' ? r.body : '',
          author:
            typeof r.author === 'string' && r.author.trim() ? r.author.trim() : undefined,
          updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : now,
        }))
    : [];

  const handouts: CampaignHandout[] = Array.isArray(rec.handouts)
    ? rec.handouts
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
        .map((h) => ({
          id: typeof h.id === 'string' && h.id ? h.id : generateCharacterId(),
          title: typeof h.title === 'string' && h.title.trim() ? h.title.trim() : 'Handout',
          body: typeof h.body === 'string' ? h.body : '',
          imageUrl:
            typeof h.imageUrl === 'string' && h.imageUrl.trim() ? h.imageUrl.trim() : undefined,
          visibleToPlayers: Boolean(h.visibleToPlayers),
          updatedAt: typeof h.updatedAt === 'string' ? h.updatedAt : now,
        }))
    : [];

  const rawCurr =
    rec.partyCurrency && typeof rec.partyCurrency === 'object'
      ? (rec.partyCurrency as Record<string, unknown>)
      : {};
  const partyCurrency = {
    pp: Math.max(0, Math.floor(Number(rawCurr.pp) || 0)),
    gp: Math.max(0, Math.floor(Number(rawCurr.gp) || 0)),
    ep: Math.max(0, Math.floor(Number(rawCurr.ep) || 0)),
    sp: Math.max(0, Math.floor(Number(rawCurr.sp) || 0)),
    cp: Math.max(0, Math.floor(Number(rawCurr.cp) || 0)),
  };

  const partyStash: PartyStashItem[] = Array.isArray(rec.partyStash)
    ? rec.partyStash
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
        .map((item) => ({
          id: typeof item.id === 'string' && item.id ? item.id : generateCharacterId(),
          name:
            typeof item.name === 'string' && item.name.trim() ? item.name.trim() : 'Unnamed Item',
          quantity: Math.max(1, Math.floor(Number(item.quantity) || 1)),
          notes:
            typeof item.notes === 'string' && item.notes.trim() ? item.notes.trim() : undefined,
          claimedBy:
            typeof item.claimedBy === 'string' && item.claimedBy.trim()
              ? item.claimedBy.trim()
              : undefined,
        }))
    : [];

  const encounterPresets: EncounterPreset[] = Array.isArray(rec.encounterPresets)
    ? rec.encounterPresets
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
        .map((p) => {
          const rawList = Array.isArray(p.combatants) ? p.combatants : [];
          const combatants: EncounterPresetCombatant[] = rawList
            .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
            .map((c) => {
              const rawInit = c.initiativeBonus;
              const rawMaxHp = c.maxHp;
              const rawAc = c.ac;
              const rawCount = Number(c.count);
              return {
                name:
                  typeof c.name === 'string' && c.name.trim() ? c.name.trim() : 'Monster',
                ...(typeof c.monsterId === 'string' && c.monsterId.trim()
                  ? { monsterId: c.monsterId.trim() }
                  : {}),
                initiativeBonus:
                  typeof rawInit === 'number' && Number.isFinite(rawInit)
                    ? Math.trunc(rawInit)
                    : undefined,
                maxHp:
                  typeof rawMaxHp === 'number' && Number.isFinite(rawMaxHp)
                    ? Math.max(1, Math.floor(rawMaxHp))
                    : undefined,
                ac:
                  typeof rawAc === 'number' && Number.isFinite(rawAc)
                    ? Math.max(0, Math.floor(rawAc))
                    : undefined,
                notes:
                  typeof c.notes === 'string' && c.notes.trim() ? c.notes.trim() : undefined,
                count: Number.isFinite(rawCount) ? Math.max(1, Math.min(20, Math.floor(rawCount))) : 1,
              };
            });
          return {
            id: typeof p.id === 'string' && p.id ? p.id : generateCharacterId(),
            name:
              typeof p.name === 'string' && p.name.trim() ? p.name.trim() : 'Unnamed Encounter',
            notes:
              typeof p.notes === 'string' && p.notes.trim() ? p.notes.trim() : undefined,
            combatants,
          };
        })
    : [];

  const companions: CampaignCompanion[] = Array.isArray(rec.companions)
    ? rec.companions
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
        .map((c) => {
          const maxHp = Math.max(1, Math.floor(Number(c.maxHp) || 1));
          const rawCurrent = Number(c.currentHp);
          const currentHp = Number.isFinite(rawCurrent)
            ? Math.max(0, Math.min(maxHp, Math.floor(rawCurrent)))
            : maxHp;
          const tempHp = Math.max(0, Math.floor(Number(c.tempHp) || 0));
          const ac = Math.max(0, Math.floor(Number(c.ac) || 10));
          return {
            id: typeof c.id === 'string' && c.id ? c.id : generateCharacterId(),
            name:
              typeof c.name === 'string' && c.name.trim() ? c.name.trim() : 'Companion',
            ...(typeof c.monsterId === 'string' && c.monsterId.trim()
              ? { monsterId: c.monsterId.trim() }
              : {}),
            ...(typeof c.customNotes === 'string' && c.customNotes.trim()
              ? { customNotes: c.customNotes.trim() }
              : {}),
            currentHp,
            maxHp,
            tempHp,
            ac,
            visibleToPlayers: Boolean(c.visibleToPlayers),
            ...(c.statBlockVisibleToPlayers === true ? { statBlockVisibleToPlayers: true } : {}),
          };
        })
    : [];

  let initiativeSettings: CampaignInitiativeSettings | undefined;
  if (rec.initiativeSettings && typeof rec.initiativeSettings === 'object') {
    const rawSettings = rec.initiativeSettings as Record<string, unknown>;
    const normalizedSettings: CampaignInitiativeSettings = {};
    if (typeof rawSettings.showMonsterHealthStatus === 'boolean') {
      normalizedSettings.showMonsterHealthStatus = rawSettings.showMonsterHealthStatus;
    }
    if (typeof rawSettings.showPartyExactHp === 'boolean') {
      normalizedSettings.showPartyExactHp = rawSettings.showPartyExactHp;
    }
    if (Object.keys(normalizedSettings).length > 0) {
      initiativeSettings = normalizedSettings;
    }
  }

  return {
    recaps,
    handouts,
    partyCurrency,
    partyStash,
    dmNotes: typeof rec.dmNotes === 'string' ? rec.dmNotes : '',
    ...(encounterPresets.length > 0 ? { encounterPresets } : {}),
    ...(companions.length > 0 ? { companions } : {}),
    ...(initiativeSettings ? { initiativeSettings } : {}),
  };
}

export function sortCombatants(combatants: InitiativeCombatant[]): InitiativeCombatant[] {
  return [...combatants].sort((a, b) => {
    if (b.initiative !== a.initiative) return b.initiative - a.initiative;
    const modDiff = (b.initModifier ?? 0) - (a.initModifier ?? 0);
    if (modDiff !== 0) return modDiff;
    return a.name.localeCompare(b.name);
  });
}

export function normalizeInitiativeState(raw: unknown): InitiativeState {
  if (!raw || typeof raw !== 'object') return createEmptyInitiativeState();
  const rec = raw as Record<string, unknown>;
  const rawCombatants = Array.isArray(rec.combatants) ? rec.combatants : [];
  const combatants: InitiativeCombatant[] = rawCombatants
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
    .map((c) => {
      const cleanCompanionId =
        typeof c.companionId === 'string' && c.companionId.trim()
          ? c.companionId.trim()
          : undefined;
      const cleanCharacterId =
        typeof c.characterId === 'string' && c.characterId ? c.characterId : undefined;
      const normalizedType: InitiativeCombatant['type'] =
        c.type === 'companion' || (cleanCompanionId && !cleanCharacterId)
          ? 'companion'
          : c.type === 'pc' && c.isPc !== false
            ? 'pc'
            : 'monster';
      const normalizedIsPc =
        normalizedType === 'companion'
          ? false
          : normalizedType === 'pc'
            ? true
            : false;

      return {
      id: typeof c.id === 'string' && c.id ? c.id : generateCharacterId(),
      name: typeof c.name === 'string' && c.name.trim() ? c.name.trim() : 'Combatant',
      initiative: Number.isFinite(Number(c.initiative)) ? Number(c.initiative) : 0,
      initModifier:
        typeof c.initModifier === 'number' && !Number.isNaN(c.initModifier)
          ? c.initModifier
          : undefined,
      type: normalizedType,
      isPc: normalizedIsPc,
      characterId: cleanCharacterId,
      ...(cleanCompanionId ? { companionId: cleanCompanionId } : {}),
      ...(typeof c.monsterId === 'string' && c.monsterId.trim()
        ? { monsterId: c.monsterId.trim() }
        : {}),
      maxHp:
        typeof c.maxHp === 'number' && !Number.isNaN(c.maxHp)
          ? Math.max(1, Math.floor(c.maxHp))
          : undefined,
      currentHp:
        typeof c.currentHp === 'number' && !Number.isNaN(c.currentHp)
          ? Math.max(0, Math.floor(c.currentHp))
          : undefined,
      ...(typeof c.tempHp === 'number' && !Number.isNaN(c.tempHp) && c.tempHp > 0
        ? { tempHp: Math.floor(c.tempHp) }
        : {}),
      ac:
        typeof c.ac === 'number' && !Number.isNaN(c.ac)
          ? Math.max(0, Math.floor(c.ac))
          : undefined,
      conditions: Array.isArray(c.conditions)
        ? c.conditions.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        : [],
      ...(c.concentrating === true ? { concentrating: true } : {}),
      ...(c.hiddenFromPlayers === true ? { hiddenFromPlayers: true } : {}),
      ...(c.healthStatus === 'Healthy' ||
      c.healthStatus === 'Bloodied' ||
      c.healthStatus === 'Critical' ||
      c.healthStatus === 'Down'
        ? { healthStatus: c.healthStatus }
        : {}),
      ...(Array.isArray(c.tags)
        ? {
            tags: c.tags
              .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
              .map((t): InitiativeCombatantTag | null => {
                const label = typeof t.label === 'string' ? t.label.trim() : '';
                if (!label) return null;
                const rawRounds = t.roundsRemaining;
                const roundsRemaining =
                  typeof rawRounds === 'number' && Number.isFinite(rawRounds)
                    ? Math.max(0, Math.floor(rawRounds))
                    : null;
                return {
                  id: typeof t.id === 'string' && t.id ? t.id : generateCharacterId(),
                  label,
                  roundsRemaining,
                };
              })
              .filter((t): t is InitiativeCombatantTag => t !== null),
          }
        : {}),
      notes: typeof c.notes === 'string' ? c.notes : undefined,
      };
    });

  const round = Math.max(1, Math.floor(Number(rec.round) || 1));
  const rawIdx = Math.floor(Number(rec.activeIndex) || 0);
  const activeIndex =
    combatants.length > 0 ? Math.max(0, Math.min(combatants.length - 1, rawIdx)) : 0;

  return {
    round,
    activeIndex,
    combatants,
    ...(rec.visibleToPlayers === false ? { visibleToPlayers: false } : {}),
  };
}

/** Clean, deduplicate (case-insensitive), and strip optional leading `@` from editor usernames */
export function normalizeEditorUsernames(raw: unknown, dmUsername?: string): string[] {
  return normalizeUsernameList(raw, dmUsername);
}

/** True if username matches the campaign's primary DM (case-insensitive) */
export function isPrimaryDm(
  campaign: Pick<CampaignRecord, 'dm_username'>,
  username: string
): boolean {
  const userLower = username.trim().toLowerCase();
  if (!userLower) return false;
  return campaign.dm_username.trim().toLowerCase() === userLower;
}

/** True if username is listed in campaign.editor_usernames (case-insensitive) and is not the primary DM */
export function isCampaignEditor(
  campaign: Pick<CampaignRecord, 'dm_username' | 'editor_usernames'>,
  username: string
): boolean {
  const userLower = username.trim().toLowerCase();
  if (!userLower || isPrimaryDm(campaign, username)) return false;
  return (campaign.editor_usernames ?? []).some(
    (entry) => entry.trim().toLowerCase() === userLower
  );
}

/** True if username is the primary DM OR listed in campaign.editor_usernames (case-insensitive) */
export function canEditCampaign(
  campaign: Pick<CampaignRecord, 'dm_username' | 'editor_usernames'>,
  username: string
): boolean {
  return isPrimaryDm(campaign, username) || isCampaignEditor(campaign, username);
}

/** True ONLY if username is an active member of this campaign (case-insensitive):
 *  - primary DM (`dm_username`), OR
 *  - Co-DM (`editor_usernames`), OR
 *  - joined member (`member_usernames`), OR
 *  - owns or edits at least one character in the campaign (`userCampaignIds`). */
export function isCampaignMember(
  campaign: Pick<CampaignRecord, 'id' | 'dm_username' | 'editor_usernames' | 'member_usernames'>,
  username: string,
  userCampaignIds: Iterable<string> = []
): boolean {
  const userLower = username.trim().toLowerCase();
  if (!userLower) return false;
  if (isPrimaryDm(campaign, username)) return true;
  if (isCampaignEditor(campaign, username)) return true;
  if (
    (campaign.member_usernames ?? []).some(
      (entry) => entry.trim().toLowerCase() === userLower
    )
  ) {
    return true;
  }
  const idSet = userCampaignIds instanceof Set ? userCampaignIds : new Set(userCampaignIds);
  return idSet.has(campaign.id);
}

export interface CampaignMemberCharacterRef {
  campaign_id: string | null;
  username?: string | null;
  editor_usernames?: string[] | null;
  data?: {
    ownerUsername?: string | null;
    editorUsernames?: string[] | null;
  } | null;
}

export interface CampaignMemberSummary {
  username: string;
  isEditor: boolean;
  isExplicitMember: boolean;
  /** Number of characters in the campaign owned by this user */
  characterCount: number;
  /** Number of characters in the campaign shared to this user via editor_usernames */
  sharedCharacterCount: number;
}

/**
 * Collect all non-DM party members for a campaign from ALL 4 sources:
 * 1. `campaign.member_usernames`
 * 2. `campaign.editor_usernames` (Co-DMs)
 * 3. `character.username` / `character.data.ownerUsername` (character owners in the campaign)
 * 4. `character.editor_usernames` / `character.data.editorUsernames` (players shared onto characters in the campaign)
 * Deduplicated case-insensitively and excluding `campaign.dm_username`.
 */
export function collectCampaignMembers(
  campaign: Pick<CampaignRecord, 'id' | 'dm_username' | 'editor_usernames' | 'member_usernames'>,
  characters: CampaignMemberCharacterRef[]
): CampaignMemberSummary[] {
  const dmLower = campaign.dm_username.trim().toLowerCase();
  const normalizedEditors = normalizeEditorUsernames(
    campaign.editor_usernames,
    campaign.dm_username
  );
  const editorSet = new Set(normalizedEditors.map((u) => u.trim().toLowerCase()));
  const memberSet = new Set(
    (campaign.member_usernames ?? []).map((u) => u.trim().toLowerCase()).filter(Boolean)
  );
  const map = new Map<string, CampaignMemberSummary>();

  const register = (rawName: string, ownedAdd = 0, sharedAdd = 0) => {
    const cleaned = rawName.trim();
    if (!cleaned) return;
    const lower = cleaned.toLowerCase();
    if (lower === dmLower) return;
    const existing = map.get(lower);
    if (existing) {
      existing.characterCount += ownedAdd;
      existing.sharedCharacterCount += sharedAdd;
    } else {
      map.set(lower, {
        username: cleaned,
        isEditor: editorSet.has(lower),
        isExplicitMember: memberSet.has(lower),
        characterCount: ownedAdd,
        sharedCharacterCount: sharedAdd,
      });
    }
  };

  for (const u of campaign.member_usernames ?? []) register(u);
  for (const u of normalizedEditors) register(u);
  for (const rec of characters) {
    if (rec.campaign_id !== campaign.id) continue;
    const owner = (rec.username ?? rec.data?.ownerUsername ?? '').trim();
    const ownerLower = owner.toLowerCase();
    if (owner) register(owner, 1, 0);

    const seenCharEditors = new Set<string>();
    const rawEditorList = [
      ...(Array.isArray(rec.editor_usernames) ? rec.editor_usernames : []),
      ...(Array.isArray(rec.data?.editorUsernames) ? rec.data.editorUsernames : []),
    ];
    for (const rawEd of rawEditorList) {
      const cleaned = typeof rawEd === 'string' ? rawEd.trim() : '';
      if (!cleaned) continue;
      const lower = cleaned.toLowerCase();
      if (lower === ownerLower || seenCharEditors.has(lower)) continue;
      seenCharEditors.add(lower);
      register(cleaned, 0, 1);
    }
  }

  return [...map.values()].sort((a, b) => a.username.localeCompare(b.username));
}

function normalizeCampaignRecord(raw: unknown): CampaignRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.id !== 'string' || !rec.id) return null;
  const now = new Date().toISOString();
  const dmUsername =
    typeof rec.dm_username === 'string' && rec.dm_username.trim()
      ? rec.dm_username.trim()
      : 'DM';
  return {
    id: rec.id,
    name: typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : 'Untitled Campaign',
    join_code:
      typeof rec.join_code === 'string' && rec.join_code.trim()
        ? rec.join_code.trim().toUpperCase()
        : generateJoinCode(),
    dm_username: dmUsername,
    editor_usernames: normalizeEditorUsernames(rec.editor_usernames, dmUsername),
    member_usernames: normalizeEditorUsernames(rec.member_usernames, dmUsername),
    allowed_sources: normalizeAllowedSources(rec.allowed_sources),
    shared_data: normalizeCampaignSharedData(rec.shared_data),
    initiative_state: normalizeInitiativeState(rec.initiative_state),
    created_at: typeof rec.created_at === 'string' ? rec.created_at : now,
    updated_at: typeof rec.updated_at === 'string' ? rec.updated_at : now,
  };
}

function readRawLocalCampaigns(): unknown[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_CAMPAIGNS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readLocalCampaigns(): CampaignRecord[] {
  return readRawLocalCampaigns()
    .map(normalizeCampaignRecord)
    .filter((c): c is CampaignRecord => c !== null)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

function writeLocalCampaigns(campaigns: unknown[]): void {
  try {
    window.localStorage.setItem(LOCAL_CAMPAIGNS_KEY, JSON.stringify(campaigns));
  } catch {
    // ignore
  }
}

function upsertLocalCampaign(campaign: CampaignRecord): void {
  const existing = readRawLocalCampaigns().filter(
    (c) => !(c && typeof c === 'object' && (c as { id?: unknown }).id === campaign.id)
  );
  writeLocalCampaigns([campaign, ...existing]);
}

export function readJoinedCampaignIds(username?: string): string[] {
  const user = username?.trim() || getStoredUsername();
  try {
    const raw = window.localStorage.getItem(getJoinedCampaignsKey(user));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((x): x is string => typeof x === 'string' && x.length > 0))];
  } catch {
    return [];
  }
}

export function rememberJoinedCampaign(campaignId: string, username?: string): void {
  const user = username?.trim() || getStoredUsername();
  const existing = readJoinedCampaignIds(user);
  if (existing.includes(campaignId)) return;
  try {
    window.localStorage.setItem(
      getJoinedCampaignsKey(user),
      JSON.stringify([campaignId, ...existing])
    );
  } catch {
    // ignore
  }
}

export function forgetJoinedCampaign(campaignId: string, username?: string): void {
  const user = username?.trim() || getStoredUsername();
  const next = readJoinedCampaignIds(user).filter((id) => id !== campaignId);
  try {
    window.localStorage.setItem(getJoinedCampaignsKey(user), JSON.stringify(next));
  } catch {
    // ignore
  }
}

function writeJoinedCampaignIds(ids: string[], username: string): void {
  try {
    const deduped = [...new Set(ids.filter((id) => typeof id === 'string' && id.trim().length > 0))];
    window.localStorage.setItem(getJoinedCampaignsKey(username), JSON.stringify(deduped));
  } catch {
    // ignore
  }
}

/** Remove non-existent/deleted campaign IDs from all per-user localStorage caches */
export function pruneLocalCampaignIds(invalidCampaignIds: string[]): void {
  if (invalidCampaignIds.length === 0) return;
  const invalidSet = new Set(invalidCampaignIds);
  clearLegacyGlobalJoinedKey();
  try {
    const keysToUpdate: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(JOINED_KEY_PREFIX)) {
        keysToUpdate.push(k);
      }
    }
    for (const key of keysToUpdate) {
      try {
        const raw = window.localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const next = parsed.filter(
            (id): id is string => typeof id === 'string' && id.length > 0 && !invalidSet.has(id)
          );
          window.localStorage.setItem(key, JSON.stringify(next));
        }
      } catch {
        // Skip corrupt per-user key without aborting remaining keys
      }
    }
  } catch {
    // ignore
  }
  writeLocalCampaigns(readLocalCampaigns().filter((c) => !invalidSet.has(c.id)));
  pruneLocalCharacterCampaignIds(invalidCampaignIds);
}

/** List ONLY campaigns where currentUsername is an active member (DM, Editor, Member, or owns/edits a character).
 *  When connected to Supabase, prunes any localStorage campaign IDs that no longer exist in `campaigns`. */
export async function listUserCampaigns(
  currentUsername: string,
  userCampaignIds: string[]
): Promise<{
  campaigns: CampaignRecord[];
  backend: StorageBackendMode;
  prunedCampaignIds: string[];
  warning?: string;
}> {
  clearLegacyGlobalJoinedKey();
  const joinedIds = readJoinedCampaignIds(currentUsername);
  const localCampaigns = readLocalCampaigns();
  const localCampaignIds = localCampaigns.map((c) => c.id);
  const userCharCampSet = new Set(userCampaignIds.filter(Boolean));
  const allCandidateIds = [
    ...new Set([...joinedIds, ...userCharCampSet, ...localCampaignIds].filter(Boolean)),
  ];
  const lowerUser = currentUsername.trim().toLowerCase();

  if (supabase) {
    const existingMap = new Map<string, CampaignRecord>();

    // Run independent DM, Co-DM editor, and member queries concurrently via Promise.all
    const dmQuery = supabase
      .from('campaigns')
      .select('*')
      .ilike('dm_username', escapeLikePattern(currentUsername.trim()))
      .order('updated_at', { ascending: false });

    const editorQuery = (() => {
      if (!lowerUser) return Promise.resolve(null);
      const sel = supabase.from('campaigns').select('*');
      if (typeof sel.neq !== 'function') return Promise.resolve(null);
      return sel.neq('editor_usernames', '{}').order('updated_at', { ascending: false });
    })();

    const memberQuery = (() => {
      if (!lowerUser) return Promise.resolve(null);
      const sel = supabase.from('campaigns').select('*');
      if (typeof sel.neq !== 'function') return Promise.resolve(null);
      return sel.neq('member_usernames', '{}').order('updated_at', { ascending: false });
    })();

    const [dmRes, editorRes, memberRes] = await Promise.all([dmQuery, editorQuery, memberQuery]);

    if (dmRes.error) {
      const local = localCampaigns
        .filter((c) => isCampaignMember(c, currentUsername, userCharCampSet))
        .map((c) => sanitizeCampaignForUser(c, currentUsername));
      return {
        campaigns: local,
        backend: 'local',
        prunedCampaignIds: [],
        warning: `Failed to load campaigns from Supabase (${formatSupabaseError(dmRes.error)}). Showing local cache.`,
      };
    }

    for (const row of dmRes.data ?? []) {
      const norm = normalizeCampaignRecord(row);
      if (norm) existingMap.set(norm.id, norm);
    }

    if (editorRes && !editorRes.error && Array.isArray(editorRes.data)) {
      for (const row of editorRes.data) {
        const norm = normalizeCampaignRecord(row);
        if (norm && isCampaignEditor(norm, currentUsername)) {
          existingMap.set(norm.id, norm);
        }
      }
    }

    if (memberRes && !memberRes.error && Array.isArray(memberRes.data)) {
      for (const row of memberRes.data) {
        const norm = normalizeCampaignRecord(row);
        if (
          norm &&
          norm.member_usernames.some((u) => u.trim().toLowerCase() === lowerUser)
        ) {
          existingMap.set(norm.id, norm);
        }
      }
    }

    // 4. Verify candidate IDs (user's characters, per-user joined cache, local cache) against Supabase for pruning
    let candidateSyncSucceeded = true;
    let candidateWarning: string | undefined;

    if (allCandidateIds.length > 0) {
      let queryIds = allCandidateIds;
      let joinedRes = await supabase
        .from('campaigns')
        .select('*')
        .in('id', queryIds)
        .order('updated_at', { ascending: false });

      let joinedError = joinedRes.error;
      let joinedRows: unknown[] = Array.isArray(joinedRes.data) ? joinedRes.data : [];

      // If `campaigns.id` is uuid and a non-UUID id exists in localStorage, retry with valid UUIDs so bad IDs get pruned
      if (joinedError?.code === '22P02') {
        queryIds = allCandidateIds.filter((id) => UUID_PATTERN.test(id));
        if (queryIds.length > 0) {
          joinedRes = await supabase
            .from('campaigns')
            .select('*')
            .in('id', queryIds)
            .order('updated_at', { ascending: false });
          joinedError = joinedRes.error;
          joinedRows = Array.isArray(joinedRes.data) ? joinedRes.data : [];
        } else {
          joinedError = null;
          joinedRows = [];
        }
      }

      if (joinedError) {
        candidateSyncSucceeded = false;
        candidateWarning = `Some campaigns could not be verified (${formatSupabaseError(joinedError)}).`;
      } else {
        for (const row of joinedRows) {
          const norm = normalizeCampaignRecord(row);
          if (norm) existingMap.set(norm.id, norm);
        }
      }
    }

    // Strict visibility filtering & DM secret sanitization: NEVER expose or cache non-member campaigns or DM secrets (B1)
    const userList = [...existingMap.values()]
      .filter((c) => isCampaignMember(c, currentUsername, userCharCampSet))
      .map((c) => sanitizeCampaignForUser(c, currentUsername))
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    const visibleIdSet = new Set(userList.map((c) => c.id));

    let prunedCampaignIds: string[] = [];
    if (candidateSyncSucceeded) {
      prunedCampaignIds = allCandidateIds.filter((id) => !existingMap.has(id));
      // Keep only valid member campaigns in this user's joined cache
      writeJoinedCampaignIds(
        joinedIds.filter((id) => visibleIdSet.has(id)),
        currentUsername
      );
      // B1: Cache ONLY the active user's sanitized visible campaigns (never other users' campaigns)
      writeLocalCampaigns(userList);
      if (prunedCampaignIds.length > 0) {
        pruneLocalCharacterCampaignIds(prunedCampaignIds);
      }
    } else {
      for (const c of userList) upsertLocalCampaign(c);
    }

    return {
      campaigns: userList,
      backend: 'supabase',
      prunedCampaignIds,
      warning: candidateWarning,
    };
  }

  const local = localCampaigns
    .filter((c) => isCampaignMember(c, currentUsername, userCharCampSet))
    .map((c) => sanitizeCampaignForUser(c, currentUsername));
  return { campaigns: local, backend: 'local', prunedCampaignIds: [] };
}

/** Create a new campaign (DM = currentUsername) with an auto-generated 6-char join code.
 *  When Supabase is configured, never falls back silently to a local-only campaign_id on failure. */
export async function createCampaign(
  name: string,
  dmUsername: string
): Promise<{
  campaign: CampaignRecord | null;
  backend: StorageBackendMode;
  error?: string;
}> {
  const cleanName = name.trim() || 'New Campaign';
  const cleanDm = dmUsername.trim() || 'DM';
  const now = new Date().toISOString();
  const initial: CampaignRecord = {
    id: generateCharacterId(),
    name: cleanName,
    join_code: generateJoinCode(6),
    dm_username: cleanDm,
    editor_usernames: [],
    member_usernames: [],
    allowed_sources: null,
    shared_data: createEmptySharedData(),
    initiative_state: createEmptyInitiativeState(),
    created_at: now,
    updated_at: now,
  };

  if (supabase) {
    const { data, error } = await supabase
      .from('campaigns')
      .insert({
        id: initial.id,
        name: initial.name,
        join_code: initial.join_code,
        dm_username: initial.dm_username,
        editor_usernames: [],
        member_usernames: [],
        allowed_sources: null,
        shared_data: initial.shared_data,
        initiative_state: initial.initiative_state,
      })
      .select('*')
      .single();

    if (error || !data) {
      return {
        campaign: null,
        backend: 'supabase',
        error: `Failed to create campaign in Supabase: ${formatSupabaseError(error)}`,
      };
    }

    const saved = normalizeCampaignRecord(data) ?? initial;
    upsertLocalCampaign(saved);
    rememberJoinedCampaign(saved.id, cleanDm);
    return { campaign: saved, backend: 'supabase' };
  }

  upsertLocalCampaign(initial);
  rememberJoinedCampaign(initial.id, cleanDm);
  return { campaign: initial, backend: 'local' };
}

/** Create a brand-new campaign pre-populated with sanitized backup data (fresh ID & join code, owned by current DM). */
export async function createCampaignFromBackup(
  input: {
    name: string;
    allowedSources: string[] | null;
    sharedData: CampaignSharedData;
    initiativeState: InitiativeState;
  },
  dmUsername: string
): Promise<{
  campaign: CampaignRecord | null;
  backend: StorageBackendMode;
  error?: string;
}> {
  const cleanName = input.name.trim() || 'Imported Campaign';
  const cleanDm = dmUsername.trim() || 'DM';
  const now = new Date().toISOString();
  const initial: CampaignRecord = {
    id: generateCharacterId(),
    name: cleanName,
    join_code: generateJoinCode(6),
    dm_username: cleanDm,
    editor_usernames: [],
    member_usernames: [],
    allowed_sources: normalizeAllowedSources(input.allowedSources),
    shared_data: normalizeCampaignSharedData(input.sharedData),
    initiative_state: normalizeInitiativeState(input.initiativeState),
    created_at: now,
    updated_at: now,
  };

  if (supabase) {
    const { data, error } = await supabase
      .from('campaigns')
      .insert({
        id: initial.id,
        name: initial.name,
        join_code: initial.join_code,
        dm_username: initial.dm_username,
        editor_usernames: [],
        member_usernames: [],
        allowed_sources: initial.allowed_sources,
        shared_data: initial.shared_data,
        initiative_state: initial.initiative_state,
      })
      .select('*')
      .single();

    if (error || !data) {
      return {
        campaign: null,
        backend: 'supabase',
        error: `Failed to import campaign into Supabase: ${formatSupabaseError(error)}`,
      };
    }

    const saved = normalizeCampaignRecord(data) ?? initial;
    upsertLocalCampaign(saved);
    rememberJoinedCampaign(saved.id, cleanDm);
    return { campaign: saved, backend: 'supabase' };
  }

  upsertLocalCampaign(initial);
  rememberJoinedCampaign(initial.id, cleanDm);
  return { campaign: initial, backend: 'local' };
}

/** DM-only restore of sanitized `shared_data` + `initiative_state` from a backup without touching membership/ownership. */
export async function restoreCampaignBackupData(
  campaign: CampaignRecord,
  patch: {
    sharedData: CampaignSharedData;
    initiativeState: InitiativeState;
  }
): Promise<{
  campaign: CampaignRecord;
  backend: StorageBackendMode;
  warning?: string;
}> {
  const now = new Date().toISOString();
  const normalizedShared = normalizeCampaignSharedData(patch.sharedData);
  const normalizedInit = normalizeInitiativeState(patch.initiativeState);
  const updated: CampaignRecord = {
    ...campaign,
    shared_data: normalizedShared,
    initiative_state: normalizedInit,
    updated_at: now,
  };
  upsertLocalCampaign(updated);

  if (supabase) {
    const { data, error } = await supabase
      .from('campaigns')
      .update({
        shared_data: normalizedShared,
        initiative_state: normalizedInit,
        updated_at: now,
      })
      .eq('id', campaign.id)
      .select('*')
      .single();

    if (!error && data) {
      const saved = normalizeCampaignRecord(data) ?? updated;
      upsertLocalCampaign(saved);
      return { campaign: saved, backend: 'supabase' };
    }
    console.error('[Session Zero] Supabase restoreCampaignBackupData failed:', error);
    return {
      campaign: updated,
      backend: 'local',
      warning: `Restored locally, but Supabase sync failed (${error?.message ?? 'unknown'}).`,
    };
  }

  return { campaign: updated, backend: 'local' };
}

/** Join an existing campaign by exact Join Code (case-insensitive) and persist username to `member_usernames` */
export async function joinCampaignByCode(
  joinCode: string,
  currentUsername: string
): Promise<{
  campaign: CampaignRecord | null;
  backend: StorageBackendMode;
  error?: string;
}> {
  const code = joinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const cleanUser = currentUsername.trim();
  if (!code) {
    return {
      campaign: null,
      backend: supabase ? 'supabase' : 'local',
      error: 'Enter a valid alphanumeric join code.',
    };
  }
  if (!cleanUser) {
    return {
      campaign: null,
      backend: supabase ? 'supabase' : 'local',
      error: 'Set a username before joining a campaign.',
    };
  }

  if (supabase) {
    const { data, error } = await supabase
      .from('campaigns')
      .select('*')
      .ilike('join_code', escapeLikePattern(code))
      .maybeSingle();

    if (error) {
      return {
        campaign: null,
        backend: 'supabase',
        error: `Lookup failed: ${formatSupabaseError(error)}`,
      };
    }

    if (data) {
      const norm = normalizeCampaignRecord(data);
      if (norm) {
        const alreadyMember =
          isPrimaryDm(norm, cleanUser) ||
          norm.member_usernames.some((u) => u.trim().toLowerCase() === cleanUser.toLowerCase());

        if (!alreadyMember) {
          const nextMembers = normalizeEditorUsernames(
            [...norm.member_usernames, cleanUser],
            norm.dm_username
          );
          const now = new Date().toISOString();
          const updateRes = await supabase
            .from('campaigns')
            .update({
              member_usernames: nextMembers,
              updated_at: now,
            })
            .eq('id', norm.id)
            .select('*')
            .single();

          if (updateRes.error || !updateRes.data) {
            return {
              campaign: null,
              backend: 'supabase',
              error: `Found "${norm.name}", but failed to save membership: ${formatSupabaseError(updateRes.error)}`,
            };
          }

          const saved = sanitizeCampaignForUser(
            normalizeCampaignRecord(updateRes.data) ?? {
              ...norm,
              member_usernames: nextMembers,
              updated_at: now,
            },
            cleanUser
          );
          upsertLocalCampaign(saved);
          rememberJoinedCampaign(saved.id, cleanUser);
          return { campaign: saved, backend: 'supabase' };
        }

        const sanitizedNorm = sanitizeCampaignForUser(norm, cleanUser);
        upsertLocalCampaign(sanitizedNorm);
        rememberJoinedCampaign(sanitizedNorm.id, cleanUser);
        return { campaign: sanitizedNorm, backend: 'supabase' };
      }
    }
    return {
      campaign: null,
      backend: 'supabase',
      error: `No campaign found with join code "${code}".`,
    };
  }

  const localMatch = readLocalCampaigns().find((c) => c.join_code.toUpperCase() === code) ?? null;
  if (localMatch) {
    const nextMembers = normalizeEditorUsernames(
      [...localMatch.member_usernames, cleanUser],
      localMatch.dm_username
    );
    const updated: CampaignRecord = {
      ...localMatch,
      member_usernames: nextMembers,
      updated_at: new Date().toISOString(),
    };
    upsertLocalCampaign(updated);
    rememberJoinedCampaign(updated.id, cleanUser);
    return { campaign: updated, backend: 'local' };
  }

  return {
    campaign: null,
    backend: 'local',
    error: `No local campaign found with join code "${code}".`,
  };
}

/** Leave a campaign (non-Primary DM): removes currentUsername from BOTH `member_usernames` and `editor_usernames` (B3) */
export async function leaveCampaign(
  campaign: CampaignRecord,
  currentUsername: string
): Promise<{
  campaign: CampaignRecord | null;
  backend: StorageBackendMode;
  error?: string;
}> {
  const userLower = currentUsername.trim().toLowerCase();
  const nextMembers = (campaign.member_usernames ?? []).filter(
    (u) => u.trim().toLowerCase() !== userLower
  );
  const nextEditors = (campaign.editor_usernames ?? []).filter(
    (u) => u.trim().toLowerCase() !== userLower
  );
  const now = new Date().toISOString();
  const updated: CampaignRecord = {
    ...campaign,
    member_usernames: nextMembers,
    editor_usernames: nextEditors,
    updated_at: now,
  };

  if (supabase) {
    const { data, error } = await supabase
      .from('campaigns')
      .update({
        member_usernames: nextMembers,
        editor_usernames: nextEditors,
        updated_at: now,
      })
      .eq('id', campaign.id)
      .select('*')
      .single();

    if (error || !data) {
      return {
        campaign: null,
        backend: 'supabase',
        error: `Failed to leave campaign in Supabase: ${formatSupabaseError(error)}`,
      };
    }

    const saved = normalizeCampaignRecord(data) ?? updated;
    forgetJoinedCampaign(campaign.id, currentUsername);
    writeLocalCampaigns(readLocalCampaigns().filter((c) => c.id !== campaign.id));
    return { campaign: saved, backend: 'supabase' };
  }

  forgetJoinedCampaign(campaign.id, currentUsername);
  writeLocalCampaigns(readLocalCampaigns().filter((c) => c.id !== campaign.id));
  return { campaign: updated, backend: 'local' };
}

/** Rename a campaign (Primary DM only) */
export async function renameCampaign(
  campaign: CampaignRecord,
  newName: string
): Promise<{
  campaign: CampaignRecord;
  backend: StorageBackendMode;
  warning?: string;
}> {
  const cleanName = newName.trim() || campaign.name;
  const now = new Date().toISOString();
  const updated: CampaignRecord = { ...campaign, name: cleanName, updated_at: now };
  upsertLocalCampaign(updated);

  if (supabase) {
    const { data, error } = await supabase
      .from('campaigns')
      .update({ name: cleanName, updated_at: now })
      .eq('id', campaign.id)
      .select('*')
      .single();

    if (!error && data) {
      const saved = normalizeCampaignRecord(data) ?? updated;
      upsertLocalCampaign(saved);
      return { campaign: saved, backend: 'supabase' };
    }
    return {
      campaign: updated,
      backend: 'local',
      warning: `Renamed locally, but Supabase update failed (${error?.message ?? 'unknown'}).`,
    };
  }

  return { campaign: updated, backend: 'local' };
}

/** Update campaign editor_usernames (Primary DM only) */
export async function updateCampaignEditors(
  campaign: CampaignRecord,
  editorUsernames: string[]
): Promise<{
  campaign: CampaignRecord | null;
  backend: StorageBackendMode;
  error?: string;
}> {
  const normalizedEditors = normalizeEditorUsernames(editorUsernames, campaign.dm_username);
  const now = new Date().toISOString();
  const updated: CampaignRecord = {
    ...campaign,
    editor_usernames: normalizedEditors,
    updated_at: now,
  };

  if (supabase) {
    const { data, error } = await supabase
      .from('campaigns')
      .update({
        editor_usernames: normalizedEditors,
        updated_at: now,
      })
      .eq('id', campaign.id)
      .select('*')
      .single();

    if (error || !data) {
      return {
        campaign: null,
        backend: 'supabase',
        error: `Failed to update campaign editors in Supabase: ${formatSupabaseError(error)}`,
      };
    }

    const saved = normalizeCampaignRecord(data) ?? updated;
    upsertLocalCampaign(saved);
    return { campaign: saved, backend: 'supabase' };
  }

  upsertLocalCampaign(updated);
  return { campaign: updated, backend: 'local' };
}

/** Update campaign allowed_sources (DM / Co-DM). Pass `null` to allow all sourcebooks. */
export async function updateCampaignAllowedSources(
  campaign: CampaignRecord,
  allowedSources: string[] | null
): Promise<{
  campaign: CampaignRecord | null;
  backend: StorageBackendMode;
  error?: string;
}> {
  const normalizedSources = normalizeAllowedSources(allowedSources);
  const now = new Date().toISOString();
  const updated: CampaignRecord = {
    ...campaign,
    allowed_sources: normalizedSources,
    updated_at: now,
  };

  if (supabase) {
    const { data, error } = await supabase
      .from('campaigns')
      .update({
        allowed_sources: normalizedSources,
        updated_at: now,
      })
      .eq('id', campaign.id)
      .select('*')
      .single();

    if (error || !data) {
      return {
        campaign: null,
        backend: 'supabase',
        error: `Failed to update allowed sourcebooks in Supabase: ${formatSupabaseError(error)}`,
      };
    }

    const saved = normalizeCampaignRecord(data) ?? updated;
    upsertLocalCampaign(saved);
    return { campaign: saved, backend: 'supabase' };
  }

  upsertLocalCampaign(updated);
  return { campaign: updated, backend: 'local' };
}

/** Persist updated shared_data (Session Recaps, Handouts, Party Loot, DM Screen) to Supabase & local cache.
 *  When `changedKeys` is supplied, merges ONLY the modified top-level keys into the latest remote `shared_data`
 *  so concurrent player loot edits never overwrite DM notes or hidden handouts (B8). */
export async function saveCampaignSharedData(
  campaign: CampaignRecord,
  sharedData: CampaignSharedData,
  options?: {
    changedKeys?: Array<keyof CampaignSharedData>;
    currentUsername?: string;
  }
): Promise<{
  campaign: CampaignRecord | null;
  backend: StorageBackendMode;
  error?: string;
}> {
  const normalizedIncoming = normalizeCampaignSharedData(sharedData);
  const callerUsername = options?.currentUsername ?? '';
  const callerCanManageDm = callerUsername ? canEditCampaign(campaign, callerUsername) : true;
  const requestedKeys = options?.changedKeys;
  const now = new Date().toISOString();

  if (supabase) {
    let payloadToWrite = normalizedIncoming;

    if (requestedKeys && requestedKeys.length > 0) {
      const table = supabase.from('campaigns');
      let baseShared = normalizeCampaignSharedData(campaign.shared_data);
      if (typeof table.select === 'function') {
        const latestRes = await table
          .select('shared_data')
          .eq('id', campaign.id)
          .maybeSingle();
        if (!latestRes.error && latestRes.data && typeof latestRes.data === 'object') {
          const rawRemote = (latestRes.data as Record<string, unknown>).shared_data;
          if (rawRemote !== undefined) {
            baseShared = normalizeCampaignSharedData(rawRemote);
          }
        }
      }
      const merged: CampaignSharedData = { ...baseShared };
      for (const key of requestedKeys) {
        // Non-DM callers must never overwrite DM-private keys (`dmNotes`, `handouts`, `encounterPresets`, or `companions`)
        if (
          !callerCanManageDm &&
          (key === 'dmNotes' ||
            key === 'handouts' ||
            key === 'encounterPresets' ||
            key === 'companions')
        ) {
          continue;
        }
        if (key === 'recaps') merged.recaps = normalizedIncoming.recaps;
        else if (key === 'handouts') merged.handouts = normalizedIncoming.handouts;
        else if (key === 'partyCurrency') merged.partyCurrency = normalizedIncoming.partyCurrency;
        else if (key === 'partyStash') merged.partyStash = normalizedIncoming.partyStash;
        else if (key === 'dmNotes') merged.dmNotes = normalizedIncoming.dmNotes;
        else if (key === 'encounterPresets') {
          merged.encounterPresets = normalizedIncoming.encounterPresets ?? [];
        } else if (key === 'companions') {
          merged.companions = normalizedIncoming.companions ?? [];
        }
      }
      payloadToWrite = normalizeCampaignSharedData(merged);
    } else if (!callerCanManageDm) {
      // Safety guard: even without changedKeys, never let a non-DM overwrite dmNotes/handouts/encounterPresets/companions
      const table = supabase.from('campaigns');
      if (typeof table.select === 'function') {
        const latestRes = await table
          .select('shared_data')
          .eq('id', campaign.id)
          .maybeSingle();
        if (!latestRes.error && latestRes.data && typeof latestRes.data === 'object') {
          const rawRemote = (latestRes.data as Record<string, unknown>).shared_data;
          if (rawRemote !== undefined) {
            const remoteShared = normalizeCampaignSharedData(rawRemote);
            payloadToWrite = {
              ...normalizedIncoming,
              dmNotes: remoteShared.dmNotes,
              handouts: remoteShared.handouts,
              encounterPresets: remoteShared.encounterPresets,
              companions: remoteShared.companions,
            };
          }
        }
      }
    }

    const { data, error } = await supabase
      .from('campaigns')
      .update({
        shared_data: payloadToWrite,
        updated_at: now,
      })
      .eq('id', campaign.id)
      .select('*')
      .single();

    if (error || !data) {
      return {
        campaign: null,
        backend: 'supabase',
        error: `Failed to save campaign shared data in Supabase: ${formatSupabaseError(error)}`,
      };
    }

    const rawSaved = normalizeCampaignRecord(data) ?? {
      ...campaign,
      shared_data: payloadToWrite,
      updated_at: now,
    };
    const saved = callerUsername ? sanitizeCampaignForUser(rawSaved, callerUsername) : rawSaved;
    upsertLocalCampaign(saved);
    return { campaign: saved, backend: 'supabase' };
  }

  const updated: CampaignRecord = {
    ...campaign,
    shared_data: normalizedIncoming,
    updated_at: now,
  };
  const savedLocal = callerUsername ? sanitizeCampaignForUser(updated, callerUsername) : updated;
  upsertLocalCampaign(savedLocal);
  return { campaign: savedLocal, backend: 'local' };
}

/**
 * Append one or more usernames to `campaigns.member_usernames` (case-insensitive deduplication,
 * excluding `dm_username`), persisting to Supabase when configured and updating local cache.
 * No-ops cleanly if every provided username is already a member or is the primary DM.
 */
export async function addCampaignMembers(
  campaign: CampaignRecord,
  usernamesToAdd: string[],
  callerUsername?: string
): Promise<{
  campaign: CampaignRecord | null;
  added: string[];
  backend: StorageBackendMode;
  error?: string;
}> {
  const dmLower = campaign.dm_username.trim().toLowerCase();
  const existingLower = new Set(
    (campaign.member_usernames ?? []).map((u) => u.trim().toLowerCase()).filter(Boolean)
  );
  const toAdd: string[] = [];
  const addedLower = new Set<string>();
  for (const raw of usernamesToAdd) {
    const cleaned = raw.trim().replace(/^@+/, '').trim();
    if (!cleaned) continue;
    const lower = cleaned.toLowerCase();
    if (lower === dmLower || existingLower.has(lower) || addedLower.has(lower)) continue;
    addedLower.add(lower);
    toAdd.push(cleaned);
  }

  if (toAdd.length === 0) {
    return {
      campaign,
      added: [],
      backend: supabase ? 'supabase' : 'local',
    };
  }

  const now = new Date().toISOString();

  if (supabase) {
    // Merge against latest remote member_usernames when available so concurrent joins aren't overwritten
    let baseMembers = campaign.member_usernames ?? [];
    let dmName = campaign.dm_username;
    const table = supabase.from('campaigns');
    if (typeof table.select === 'function') {
      const { data: remoteRow } = await table
        .select('dm_username, member_usernames')
        .eq('id', campaign.id)
        .maybeSingle();
      if (remoteRow && typeof remoteRow === 'object') {
        const rr = remoteRow as Record<string, unknown>;
        if (typeof rr.dm_username === 'string' && rr.dm_username.trim()) {
          dmName = rr.dm_username.trim();
        }
        if (Array.isArray(rr.member_usernames)) {
          baseMembers = rr.member_usernames.filter((x): x is string => typeof x === 'string');
        }
      }
    }

    const mergedMembers = normalizeEditorUsernames([...baseMembers, ...toAdd], dmName);
    const { data, error } = await supabase
      .from('campaigns')
      .update({
        member_usernames: mergedMembers,
        updated_at: now,
      })
      .eq('id', campaign.id)
      .select('*')
      .single();

    if (error || !data) {
      return {
        campaign: null,
        added: [],
        backend: 'supabase',
        error: `Failed to sync campaign members in Supabase: ${formatSupabaseError(error)}`,
      };
    }

    const rawSaved = normalizeCampaignRecord(data) ?? {
      ...campaign,
      member_usernames: mergedMembers,
      updated_at: now,
    };
    const saved = callerUsername ? sanitizeCampaignForUser(rawSaved, callerUsername) : rawSaved;
    upsertLocalCampaign(saved);
    return { campaign: saved, added: toAdd, backend: 'supabase' };
  }

  const mergedMembers = normalizeEditorUsernames(
    [...(campaign.member_usernames ?? []), ...toAdd],
    campaign.dm_username
  );
  const updated: CampaignRecord = {
    ...campaign,
    member_usernames: mergedMembers,
    updated_at: now,
  };
  const savedLocal = callerUsername ? sanitizeCampaignForUser(updated, callerUsername) : updated;
  upsertLocalCampaign(savedLocal);
  return { campaign: savedLocal, added: toAdd, backend: 'local' };
}

/** Remove/kick a member from a campaign (Primary DM only): removes from member_usernames & editor_usernames,
 *  strips per-character editor access in this campaign, and either detaches their characters to Standalone
 *  or transfers retained roster characters to the DM so the kicked user loses all campaign access (B3). */
export async function removeCampaignMember(
  campaign: CampaignRecord,
  targetUsername: string,
  detachCharacters: boolean
): Promise<{
  campaign: CampaignRecord | null;
  detachedCharacterIds: string[];
  strippedEditorCharacterIds: string[];
  transferredCharacterIds: string[];
  backend: StorageBackendMode;
  error?: string;
}> {
  const targetLower = targetUsername.trim().toLowerCase();
  if (!targetLower || targetLower === campaign.dm_username.trim().toLowerCase()) {
    return {
      campaign: null,
      detachedCharacterIds: [],
      strippedEditorCharacterIds: [],
      transferredCharacterIds: [],
      backend: supabase ? 'supabase' : 'local',
      error: 'Cannot remove the primary DM from their own campaign.',
    };
  }

  const nextMembers = (campaign.member_usernames ?? []).filter(
    (u) => u.trim().toLowerCase() !== targetLower
  );
  const nextEditors = (campaign.editor_usernames ?? []).filter(
    (u) => u.trim().toLowerCase() !== targetLower
  );
  const now = new Date().toISOString();
  const updated: CampaignRecord = {
    ...campaign,
    member_usernames: nextMembers,
    editor_usernames: nextEditors,
    updated_at: now,
  };

  // Update campaign membership FIRST so failed DB writes don't prematurely detach characters
  if (supabase) {
    const { data, error } = await supabase
      .from('campaigns')
      .update({
        member_usernames: nextMembers,
        editor_usernames: nextEditors,
        updated_at: now,
      })
      .eq('id', campaign.id)
      .select('*')
      .single();

    if (error || !data) {
      return {
        campaign: null,
        detachedCharacterIds: [],
        strippedEditorCharacterIds: [],
        transferredCharacterIds: [],
        backend: 'supabase',
        error: `Failed to remove member in Supabase: ${formatSupabaseError(error)}`,
      };
    }

    const strippedEditorCharacterIds = await stripUserFromCampaignCharacterEditors(
      campaign.id,
      targetUsername
    );
    const detachedCharacterIds = detachCharacters
      ? await detachUserCampaignCharacters(campaign.id, targetUsername)
      : [];
    const transferredCharacterIds = !detachCharacters
      ? await transferUserCampaignCharactersToDm(campaign.id, targetUsername, campaign.dm_username)
      : [];

    const saved = normalizeCampaignRecord(data) ?? updated;
    upsertLocalCampaign(saved);
    forgetJoinedCampaign(campaign.id, targetUsername);
    return {
      campaign: saved,
      detachedCharacterIds,
      strippedEditorCharacterIds,
      transferredCharacterIds,
      backend: 'supabase',
    };
  }

  const strippedEditorCharacterIds = await stripUserFromCampaignCharacterEditors(
    campaign.id,
    targetUsername
  );
  const detachedCharacterIds = detachCharacters
    ? await detachUserCampaignCharacters(campaign.id, targetUsername)
    : [];
  const transferredCharacterIds = !detachCharacters
    ? await transferUserCampaignCharactersToDm(campaign.id, targetUsername, campaign.dm_username)
    : [];

  upsertLocalCampaign(updated);
  forgetJoinedCampaign(campaign.id, targetUsername);
  return {
    campaign: updated,
    detachedCharacterIds,
    strippedEditorCharacterIds,
    transferredCharacterIds,
    backend: 'local',
  };
}

/** Regenerate a campaign's 6-character unique Join Code (Primary DM only) */
export async function regenerateCampaignJoinCode(campaign: CampaignRecord): Promise<{
  campaign: CampaignRecord | null;
  backend: StorageBackendMode;
  error?: string;
}> {
  const makeFreshCode = () => {
    let code = generateJoinCode(6);
    for (let i = 0; i < 5 && code === campaign.join_code.toUpperCase(); i++) {
      code = generateJoinCode(6);
    }
    return code;
  };

  if (supabase) {
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      const nextCode = makeFreshCode();
      const now = new Date().toISOString();
      const { data, error } = await supabase
        .from('campaigns')
        .update({ join_code: nextCode, updated_at: now })
        .eq('id', campaign.id)
        .select('*')
        .single();

      if (!error && data) {
        const saved = normalizeCampaignRecord(data) ?? {
          ...campaign,
          join_code: nextCode,
          updated_at: now,
        };
        upsertLocalCampaign(saved);
        return { campaign: saved, backend: 'supabase' };
      }

      lastError = error;
      // Retry automatically if unique constraint collision (23505) on join_code
      if (error?.code !== '23505') break;
    }

    return {
      campaign: null,
      backend: 'supabase',
      error: `Failed to regenerate join code: ${formatSupabaseError(lastError as { code?: string; message?: string })}`,
    };
  }

  const nextCode = makeFreshCode();
  const updated: CampaignRecord = {
    ...campaign,
    join_code: nextCode,
    updated_at: new Date().toISOString(),
  };
  upsertLocalCampaign(updated);
  return { campaign: updated, backend: 'local' };
}

/** Delete a campaign (DM only) — deletes campaign row first (atomic FK ON DELETE SET NULL), then detaches JSONB/local links */
export async function deleteCampaign(campaignId: string): Promise<{
  deleted: boolean;
  backend: StorageBackendMode;
  warning?: string;
  error?: string;
}> {
  if (supabase) {
    const { error } = await supabase.from('campaigns').delete().eq('id', campaignId);
    if (error) {
      return {
        deleted: false,
        backend: 'supabase',
        error: `Failed to delete campaign in Supabase (${formatSupabaseError(error)}).`,
        warning: `Failed to delete campaign in Supabase (${formatSupabaseError(error)}).`,
      };
    }
    await detachCampaignCharacters(campaignId);
    pruneLocalCampaignIds([campaignId]);
    return { deleted: true, backend: 'supabase' };
  }

  await detachCampaignCharacters(campaignId);
  pruneLocalCampaignIds([campaignId]);
  return { deleted: true, backend: 'local' };
}

/** Fetch the latest campaign record with explicit error/offline status (used for manual Refresh).
 *  Prunes the campaign ID from localStorage only when Supabase confirms it no longer exists. */
export async function fetchCampaignByIdWithStatus(
  campaignId: string,
  currentUsername?: string
): Promise<{
  campaign: CampaignRecord | null;
  backend: StorageBackendMode;
  deletedRemotely?: boolean;
  warning?: string;
}> {
  if (supabase) {
    const { data, error } = await supabase
      .from('campaigns')
      .select('*')
      .eq('id', campaignId)
      .maybeSingle();
    if (!error) {
      if (data) {
        const norm = normalizeCampaignRecord(data);
        if (norm) {
          const sanitized = currentUsername ? sanitizeCampaignForUser(norm, currentUsername) : norm;
          upsertLocalCampaign(sanitized);
          return { campaign: sanitized, backend: 'supabase' };
        }
      }
      // Confirmed absent in Supabase `campaigns` table — prune stale localStorage entry
      pruneLocalCampaignIds([campaignId]);
      return { campaign: null, backend: 'supabase', deletedRemotely: true };
    }
    const localFound = readLocalCampaigns().find((c) => c.id === campaignId) ?? null;
    const sanitizedLocal =
      localFound && currentUsername ? sanitizeCampaignForUser(localFound, currentUsername) : localFound;
    return {
      campaign: sanitizedLocal,
      backend: 'local',
      warning: `Could not reach Supabase (${formatSupabaseError(error)}). Showing cached campaign.`,
    };
  }
  const found = readLocalCampaigns().find((c) => c.id === campaignId) ?? null;
  return {
    campaign: found && currentUsername ? sanitizeCampaignForUser(found, currentUsername) : found,
    backend: 'local',
  };
}

/** Persist updated initiative_state to Supabase campaigns row (and local cache) */
export async function saveCampaignInitiative(
  campaign: CampaignRecord,
  initiativeState: InitiativeState
): Promise<{
  campaign: CampaignRecord;
  backend: StorageBackendMode;
  warning?: string;
}> {
  const now = new Date().toISOString();
  const normalizedInit = normalizeInitiativeState(initiativeState);
  const updated: CampaignRecord = {
    ...campaign,
    initiative_state: normalizedInit,
    updated_at: now,
  };
  upsertLocalCampaign(updated);

  if (supabase) {
    const { data, error } = await supabase
      .from('campaigns')
      .update({
        initiative_state: normalizedInit,
        updated_at: now,
      })
      .eq('id', campaign.id)
      .select('*')
      .single();

    if (!error && data) {
      const saved = normalizeCampaignRecord(data) ?? updated;
      upsertLocalCampaign(saved);
      return { campaign: saved, backend: 'supabase' };
    }
    console.error('[Session Zero] Supabase saveCampaignInitiative failed:', error);
    return {
      campaign: updated,
      backend: 'local',
      warning: `Initiative saved locally, but Supabase sync failed (${error?.message ?? 'unknown'}).`,
    };
  }

  return { campaign: updated, backend: 'local' };
}

/** Subscribe to Supabase Realtime UPDATE and DELETE events on a single campaign row (sanitizes DM secrets for non-DMs).
 *  Managed via the shared Realtime registry for health tracking, bounded backoff, and wake-up reconnect. */
export function subscribeToCampaign(
  campaignId: string,
  onUpdate: (updated: CampaignRecord) => void,
  currentUsername?: string,
  onDelete?: (deletedCampaignId: string) => void
): () => void {
  if (!supabase || typeof supabase.channel !== 'function') return () => {};

  const reg = registerManagedRealtimeChannel(`campaign-live-${campaignId}`, (onStatus) => {
    if (!supabase || typeof supabase.channel !== 'function') return null;
    const channelName = `campaign-live-${campaignId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    return supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'campaigns',
          filter: `id=eq.${campaignId}`,
        },
        (payload) => {
          const norm = normalizeCampaignRecord(payload.new);
          if (norm) {
            const sanitized = currentUsername ? sanitizeCampaignForUser(norm, currentUsername) : norm;
            upsertLocalCampaign(sanitized);
            onUpdate(sanitized);
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'campaigns',
          filter: `id=eq.${campaignId}`,
        },
        () => {
          pruneLocalCampaignIds([campaignId]);
          onDelete?.(campaignId);
        }
      )
      .subscribe(onStatus);
  });

  return () => {
    reg.unsubscribe();
  };
}
