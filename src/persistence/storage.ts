import type { CharacterState } from '../types/character';
import { isSupabaseConfigured, supabase } from './supabaseClient';
import { normalizeCharacterState } from './normalizer';

const LOCAL_STORAGE_KEY = 'session-zero.characters.v1';

export interface StoredCharacterRecord {
  id: string;
  name: string;
  campaign_id: string | null;
  username: string | null;
  data: CharacterState;
  updated_at: string;
}

export type StorageBackendMode = 'supabase' | 'local';

export interface SaveCharacterResult {
  record: StoredCharacterRecord;
  backend: StorageBackendMode;
  warning?: string;
  notice?: string;
  detachedFromMissingCampaign?: boolean;
  detachedCampaignId?: string;
}

/** Normalize campaign_id: convert empty/whitespace strings or undefined to null */
export function normalizeCampaignId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Detect Postgres foreign key violation (23503) on characters.campaign_id */
export function isCampaignForeignKeyError(
  error: { code?: string | null; message?: string | null; details?: string | null } | null | undefined
): boolean {
  if (!error) return false;
  if (error.code === '23503') return true;
  const text = `${error.message ?? ''} ${error.details ?? ''}`;
  return /characters_campaign_id_fkey/i.test(text);
}

/** Tracks whether the Supabase `characters` table exposes a top-level `username` column */
let supabaseHasUsernameColumn: boolean | null = null;

export function getStorageMode(): StorageBackendMode {
  return isSupabaseConfigured && supabase ? 'supabase' : 'local';
}

function normalizeRecord(raw: unknown): StoredCharacterRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.id !== 'string' || !rec.data || typeof rec.data !== 'object') return null;

  if ('username' in rec) {
    supabaseHasUsernameColumn = true;
  }

  const normalizedData = normalizeCharacterState(rec.data, rec.id);
  const name =
    typeof rec.name === 'string' && rec.name.trim()
      ? rec.name.trim()
      : normalizedData.name || 'Unnamed Character';

  const campaign_id =
    'campaign_id' in rec
      ? normalizeCampaignId(rec.campaign_id)
      : normalizeCampaignId(normalizedData.campaignId);

  const username =
    typeof rec.username === 'string' && rec.username.trim()
      ? rec.username.trim()
      : normalizedData.ownerUsername ?? null;

  return {
    id: rec.id,
    name,
    campaign_id,
    username,
    data: {
      ...normalizedData,
      id: rec.id,
      name,
      campaignId: campaign_id,
      ownerUsername: username,
    },
    updated_at:
      typeof rec.updated_at === 'string' ? rec.updated_at : new Date().toISOString(),
  };
}

function readLocalRecords(): StoredCharacterRecord[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeRecord)
      .filter((r): r is StoredCharacterRecord => r !== null)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  } catch {
    return [];
  }
}

function writeLocalRecords(records: StoredCharacterRecord[]): void {
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function upsertLocalRecord(character: CharacterState): StoredCharacterRecord {
  const now = new Date().toISOString();
  const normalized = normalizeCharacterState(character, character.id);
  const campaign_id = normalizeCampaignId(normalized.campaignId);
  const username = normalized.ownerUsername ?? null;
  const record: StoredCharacterRecord = {
    id: normalized.id,
    name: normalized.name.trim() || 'Unnamed Character',
    campaign_id,
    username,
    data: { ...normalized, campaignId: campaign_id, ownerUsername: username },
    updated_at: now,
  };
  const existing = readLocalRecords().filter((r) => r.id !== normalized.id);
  writeLocalRecords([record, ...existing]);
  return record;
}

function deleteLocalRecord(id: string): void {
  const remaining = readLocalRecords().filter((r) => r.id !== id);
  writeLocalRecords(remaining);
}

/** Detach any locally cached characters pointing to deleted/non-existent campaign IDs */
export function pruneLocalCharacterCampaignIds(invalidCampaignIds: string[]): void {
  if (invalidCampaignIds.length === 0) return;
  const invalidSet = new Set(invalidCampaignIds);
  const local = readLocalRecords();
  let changed = false;
  const next = local.map((rec) => {
    const recCampId = normalizeCampaignId(rec.campaign_id);
    const dataCampId = normalizeCampaignId(rec.data.campaignId);
    if (
      (recCampId && invalidSet.has(recCampId)) ||
      (dataCampId && invalidSet.has(dataCampId))
    ) {
      changed = true;
      return {
        ...rec,
        campaign_id: null,
        data: { ...rec.data, campaignId: null },
      };
    }
    return rec;
  });
  if (changed) {
    writeLocalRecords(next);
  }
}

/** List all saved characters from Supabase (when configured) or localStorage fallback */
export async function listCharacters(): Promise<{
  records: StoredCharacterRecord[];
  backend: StorageBackendMode;
  warning?: string;
}> {
  if (supabase) {
    const { data, error } = await supabase
      .from('characters')
      .select('*')
      .order('updated_at', { ascending: false });

    if (!error && Array.isArray(data)) {
      const records = data
        .map(normalizeRecord)
        .filter((r): r is StoredCharacterRecord => r !== null);
      writeLocalRecords(records);
      return { records, backend: 'supabase' };
    }

    return {
      records: readLocalRecords(),
      backend: 'local',
      warning: `Supabase load failed (${error?.message ?? 'unknown error'}). Showing local backup.`,
    };
  }

  return { records: readLocalRecords(), backend: 'local' };
}

/** Save (upsert) a character to Supabase `characters` table or localStorage */
export async function saveCharacter(
  character: CharacterState,
  currentUsername?: string
): Promise<SaveCharacterResult> {
  const cleanName = character.name.trim() || 'Unnamed Character';
  const ownerUsername =
    character.ownerUsername?.trim() || currentUsername?.trim() || null;
  const campaignId = normalizeCampaignId(character.campaignId);
  const normalized = normalizeCharacterState(
    { ...character, name: cleanName, campaignId, ownerUsername },
    character.id
  );
  const localRecord = upsertLocalRecord(normalized);

  if (supabase) {
    const performUpsert = async (
      targetState: CharacterState,
      targetCampaignId: string | null
    ) => {
      const normalizedCampaignId = normalizeCampaignId(targetCampaignId);
      const basePayload = {
        id: targetState.id,
        name: cleanName,
        campaign_id: normalizedCampaignId,
        data: { ...targetState, campaignId: normalizedCampaignId },
        updated_at: new Date().toISOString(),
      };

      const tryUpsert = async (includeUsername: boolean) => {
        const payload =
          includeUsername && ownerUsername
            ? { ...basePayload, username: ownerUsername }
            : basePayload;
        return supabase!
          .from('characters')
          .upsert(payload, { onConflict: 'id' })
          .select('*')
          .single();
      };

      let result = await tryUpsert(supabaseHasUsernameColumn !== false);
      if (
        result.error &&
        supabaseHasUsernameColumn !== false &&
        /username/i.test(result.error.message)
      ) {
        supabaseHasUsernameColumn = false;
        result = await tryUpsert(false);
      }
      return result;
    };

    const res = await performUpsert(normalized, campaignId);

    if (!res.error && res.data) {
      const saved = normalizeRecord(res.data) ?? localRecord;
      upsertLocalRecord(saved.data);
      return { record: saved, backend: 'supabase' };
    }

    // Foreign key violation on characters_campaign_id_fkey (23503): detach & retry as standalone
    if (res.error && campaignId !== null && isCampaignForeignKeyError(res.error)) {
      const detachedState: CharacterState = {
        ...normalized,
        campaignId: null,
      };
      const retryRes = await performUpsert(detachedState, null);

      if (!retryRes.error && retryRes.data) {
        const saved = normalizeRecord(retryRes.data) ?? upsertLocalRecord(detachedState);
        upsertLocalRecord(saved.data);
        return {
          record: saved,
          backend: 'supabase',
          detachedFromMissingCampaign: true,
          detachedCampaignId: campaignId,
          notice: `Saved "${saved.name}" as standalone because its campaign no longer exists.`,
        };
      }

      const detachedLocal = upsertLocalRecord(detachedState);
      return {
        record: detachedLocal,
        backend: 'local',
        detachedFromMissingCampaign: true,
        detachedCampaignId: campaignId,
        warning: `Campaign no longer exists, and standalone retry failed (${retryRes.error?.message ?? 'unknown error'}). Saved locally as standalone.`,
      };
    }

    return {
      record: localRecord,
      backend: 'local',
      warning: `Supabase save failed (${res.error?.message ?? 'unknown error'}). Saved locally instead.`,
    };
  }

  return { record: localRecord, backend: 'local' };
}

/** Assign or move a saved character into a campaign (or pass null to make Standalone) */
export async function updateCharacterCampaign(
  record: StoredCharacterRecord,
  campaignId: string | null
): Promise<SaveCharacterResult> {
  const updatedState: CharacterState = {
    ...record.data,
    campaignId: normalizeCampaignId(campaignId),
  };
  return saveCharacter(updatedState, record.username ?? undefined);
}

/** Detach all characters linked to a campaign (sets campaign_id = null without deleting characters) */
export async function detachCampaignCharacters(campaignId: string): Promise<void> {
  // Update local cache first
  const local = readLocalRecords();
  const updatedLocal = local.map((rec) =>
    rec.campaign_id === campaignId
      ? {
          ...rec,
          campaign_id: null,
          data: { ...rec.data, campaignId: null },
        }
      : rec
  );
  writeLocalRecords(updatedLocal);

  if (supabase) {
    const linked = local.filter((r) => r.campaign_id === campaignId);
    await supabase
      .from('characters')
      .update({ campaign_id: null, updated_at: new Date().toISOString() })
      .eq('campaign_id', campaignId);

    // Also keep jsonb data.campaignId in sync for any cached rows
    for (const rec of linked) {
      await supabase
        .from('characters')
        .update({
          campaign_id: null,
          data: { ...rec.data, campaignId: null },
          updated_at: new Date().toISOString(),
        })
        .eq('id', rec.id);
    }
  }
}

/** Delete a saved character from Supabase and localStorage */
export async function deleteCharacter(id: string): Promise<{
  backend: StorageBackendMode;
  warning?: string;
}> {
  deleteLocalRecord(id);

  if (supabase) {
    const { error } = await supabase.from('characters').delete().eq('id', id);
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
