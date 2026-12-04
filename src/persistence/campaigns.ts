import type {
  CampaignRecord,
  InitiativeCombatant,
  InitiativeState,
} from '../types/campaign';
import { generateCharacterId } from '../data/defaultCharacter';
import { supabase } from './supabaseClient';
import { detachCampaignCharacters, type StorageBackendMode } from './storage';

const LOCAL_CAMPAIGNS_KEY = 'session-zero.campaigns.v1';
const LOCAL_JOINED_IDS_KEY = 'session-zero.joined-campaigns.v1';
const LOCAL_USERNAME_KEY = 'session-zero.username.v1';

const JOIN_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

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
    .map((c) => ({
      id: typeof c.id === 'string' && c.id ? c.id : generateCharacterId(),
      name: typeof c.name === 'string' && c.name.trim() ? c.name.trim() : 'Combatant',
      initiative: Number.isFinite(Number(c.initiative)) ? Number(c.initiative) : 0,
      initModifier:
        typeof c.initModifier === 'number' && !Number.isNaN(c.initModifier)
          ? c.initModifier
          : undefined,
      type: c.type === 'pc' ? 'pc' : 'monster',
      characterId: typeof c.characterId === 'string' && c.characterId ? c.characterId : undefined,
      maxHp:
        typeof c.maxHp === 'number' && !Number.isNaN(c.maxHp)
          ? Math.max(1, Math.floor(c.maxHp))
          : undefined,
      currentHp:
        typeof c.currentHp === 'number' && !Number.isNaN(c.currentHp)
          ? Math.max(0, Math.floor(c.currentHp))
          : undefined,
      ac:
        typeof c.ac === 'number' && !Number.isNaN(c.ac)
          ? Math.max(0, Math.floor(c.ac))
          : undefined,
      conditions: Array.isArray(c.conditions)
        ? c.conditions.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        : [],
      notes: typeof c.notes === 'string' ? c.notes : undefined,
    }));

  const round = Math.max(1, Math.floor(Number(rec.round) || 1));
  const rawIdx = Math.floor(Number(rec.activeIndex) || 0);
  const activeIndex =
    combatants.length > 0 ? Math.max(0, Math.min(combatants.length - 1, rawIdx)) : 0;

  return { round, activeIndex, combatants };
}

function normalizeCampaignRecord(raw: unknown): CampaignRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.id !== 'string' || !rec.id) return null;
  const now = new Date().toISOString();
  return {
    id: rec.id,
    name: typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : 'Untitled Campaign',
    join_code:
      typeof rec.join_code === 'string' && rec.join_code.trim()
        ? rec.join_code.trim().toUpperCase()
        : generateJoinCode(),
    dm_username:
      typeof rec.dm_username === 'string' && rec.dm_username.trim()
        ? rec.dm_username.trim()
        : 'DM',
    initiative_state: normalizeInitiativeState(rec.initiative_state),
    created_at: typeof rec.created_at === 'string' ? rec.created_at : now,
    updated_at: typeof rec.updated_at === 'string' ? rec.updated_at : now,
  };
}

function readLocalCampaigns(): CampaignRecord[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_CAMPAIGNS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeCampaignRecord)
      .filter((c): c is CampaignRecord => c !== null)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  } catch {
    return [];
  }
}

function writeLocalCampaigns(campaigns: CampaignRecord[]): void {
  try {
    window.localStorage.setItem(LOCAL_CAMPAIGNS_KEY, JSON.stringify(campaigns));
  } catch {
    // ignore
  }
}

function upsertLocalCampaign(campaign: CampaignRecord): void {
  const existing = readLocalCampaigns().filter((c) => c.id !== campaign.id);
  writeLocalCampaigns([campaign, ...existing]);
}

export function readJoinedCampaignIds(): string[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_JOINED_IDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((x): x is string => typeof x === 'string' && x.length > 0))];
  } catch {
    return [];
  }
}

export function rememberJoinedCampaign(campaignId: string): void {
  const existing = readJoinedCampaignIds();
  if (existing.includes(campaignId)) return;
  try {
    window.localStorage.setItem(LOCAL_JOINED_IDS_KEY, JSON.stringify([campaignId, ...existing]));
  } catch {
    // ignore
  }
}

export function forgetJoinedCampaign(campaignId: string): void {
  const next = readJoinedCampaignIds().filter((id) => id !== campaignId);
  try {
    window.localStorage.setItem(LOCAL_JOINED_IDS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

/** List all campaigns the current user DMs, joined via code, or has a character in */
export async function listUserCampaigns(
  currentUsername: string,
  characterCampaignIds: string[]
): Promise<{
  campaigns: CampaignRecord[];
  backend: StorageBackendMode;
  warning?: string;
}> {
  const joinedIds = readJoinedCampaignIds();
  const knownIds = [...new Set([...joinedIds, ...characterCampaignIds].filter(Boolean))];
  const lowerUser = currentUsername.trim().toLowerCase();

  if (supabase) {
    const results = new Map<string, CampaignRecord>();

    // Fetch campaigns DM'd by this user
    const dmRes = await supabase
      .from('campaigns')
      .select('*')
      .ilike('dm_username', currentUsername.trim())
      .order('updated_at', { ascending: false });

    if (dmRes.error) {
      const local = readLocalCampaigns().filter(
        (c) => c.dm_username.toLowerCase() === lowerUser || knownIds.includes(c.id)
      );
      return {
        campaigns: local,
        backend: 'local',
        warning: `Failed to load campaigns from Supabase (${dmRes.error.message}). Showing local cache.`,
      };
    }

    for (const row of dmRes.data ?? []) {
      const norm = normalizeCampaignRecord(row);
      if (norm) results.set(norm.id, norm);
    }

    // Fetch campaigns joined by ID or linked via characters
    if (knownIds.length > 0) {
      const joinedRes = await supabase
        .from('campaigns')
        .select('*')
        .in('id', knownIds)
        .order('updated_at', { ascending: false });

      if (!joinedRes.error && Array.isArray(joinedRes.data)) {
        for (const row of joinedRes.data) {
          const norm = normalizeCampaignRecord(row);
          if (norm) results.set(norm.id, norm);
        }
      }
    }

    const list = [...results.values()].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    for (const c of list) upsertLocalCampaign(c);
    return { campaigns: list, backend: 'supabase' };
  }

  const local = readLocalCampaigns().filter(
    (c) => c.dm_username.toLowerCase() === lowerUser || knownIds.includes(c.id)
  );
  return { campaigns: local, backend: 'local' };
}

/** Create a new campaign (DM = currentUsername) with an auto-generated 6-char join code */
export async function createCampaign(
  name: string,
  dmUsername: string
): Promise<{
  campaign: CampaignRecord;
  backend: StorageBackendMode;
  warning?: string;
}> {
  const cleanName = name.trim() || 'New Campaign';
  const cleanDm = dmUsername.trim() || 'DM';
  const now = new Date().toISOString();
  const initial: CampaignRecord = {
    id: generateCharacterId(),
    name: cleanName,
    join_code: generateJoinCode(6),
    dm_username: cleanDm,
    initiative_state: createEmptyInitiativeState(),
    created_at: now,
    updated_at: now,
  };

  upsertLocalCampaign(initial);
  rememberJoinedCampaign(initial.id);

  if (supabase) {
    const { data, error } = await supabase
      .from('campaigns')
      .insert({
        id: initial.id,
        name: initial.name,
        join_code: initial.join_code,
        dm_username: initial.dm_username,
        initiative_state: initial.initiative_state,
      })
      .select('*')
      .single();

    if (!error && data) {
      const saved = normalizeCampaignRecord(data) ?? initial;
      upsertLocalCampaign(saved);
      rememberJoinedCampaign(saved.id);
      return { campaign: saved, backend: 'supabase' };
    }

    return {
      campaign: initial,
      backend: 'local',
      warning: `Supabase campaign creation failed (${error?.message ?? 'unknown error'}). Saved locally.`,
    };
  }

  return { campaign: initial, backend: 'local' };
}

/** Join an existing campaign by its 6-char Join Code */
export async function joinCampaignByCode(joinCode: string): Promise<{
  campaign: CampaignRecord | null;
  backend: StorageBackendMode;
  error?: string;
}> {
  const code = joinCode.trim().toUpperCase();
  if (!code) return { campaign: null, backend: supabase ? 'supabase' : 'local', error: 'Enter a join code.' };

  if (supabase) {
    const { data, error } = await supabase
      .from('campaigns')
      .select('*')
      .ilike('join_code', code)
      .maybeSingle();

    if (error) {
      return {
        campaign: null,
        backend: 'supabase',
        error: `Lookup failed: ${error.message}`,
      };
    }

    if (data) {
      const norm = normalizeCampaignRecord(data);
      if (norm) {
        upsertLocalCampaign(norm);
        rememberJoinedCampaign(norm.id);
        return { campaign: norm, backend: 'supabase' };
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
    rememberJoinedCampaign(localMatch.id);
    return { campaign: localMatch, backend: 'local' };
  }

  return {
    campaign: null,
    backend: 'local',
    error: `No local campaign found with join code "${code}".`,
  };
}

/** Rename a campaign (DM only) */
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

/** Delete a campaign (DM only) — detaches linked characters instead of deleting them */
export async function deleteCampaign(campaignId: string): Promise<{
  backend: StorageBackendMode;
  warning?: string;
}> {
  await detachCampaignCharacters(campaignId);
  forgetJoinedCampaign(campaignId);
  writeLocalCampaigns(readLocalCampaigns().filter((c) => c.id !== campaignId));

  if (supabase) {
    const { error } = await supabase.from('campaigns').delete().eq('id', campaignId);
    if (error) {
      return {
        backend: 'local',
        warning: `Removed locally, but Supabase delete failed (${error.message}).`,
      };
    }
    return { backend: 'supabase' };
  }

  return { backend: 'local' };
}

/** Fetch the latest campaign record (used for manual Refresh fallback) */
export async function fetchCampaignById(campaignId: string): Promise<CampaignRecord | null> {
  if (supabase) {
    const { data, error } = await supabase
      .from('campaigns')
      .select('*')
      .eq('id', campaignId)
      .maybeSingle();
    if (!error && data) {
      const norm = normalizeCampaignRecord(data);
      if (norm) {
        upsertLocalCampaign(norm);
        return norm;
      }
    }
  }
  return readLocalCampaigns().find((c) => c.id === campaignId) ?? null;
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
    return {
      campaign: updated,
      backend: 'local',
      warning: `Initiative saved locally, but Supabase sync failed (${error?.message ?? 'unknown'}).`,
    };
  }

  return { campaign: updated, backend: 'local' };
}

/** Subscribe to Supabase Realtime updates on a single campaign row */
export function subscribeToCampaign(
  campaignId: string,
  onUpdate: (updated: CampaignRecord) => void
): () => void {
  if (!supabase) return () => {};

  const channel = supabase
    .channel(`campaign-live-${campaignId}`)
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
          upsertLocalCampaign(norm);
          onUpdate(norm);
        }
      }
    )
    .subscribe();

  return () => {
    supabase?.removeChannel(channel);
  };
}
