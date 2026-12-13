import type { CharacterState, PendingCharacterTransfer } from '../types/character';
import type { CampaignRecord } from '../types/campaign';
import { isSupabaseConfigured, supabase } from './supabaseClient';
import { normalizeCharacterState } from './normalizer';
import { normalizeUsernameList } from './sanitize';

const LOCAL_STORAGE_KEY = 'session-zero.characters.v1';
const LOCAL_DIRTY_CHARS_KEY = 'session-zero.dirty-characters.v1';

export interface StoredCharacterRecord {
  id: string;
  name: string;
  campaign_id: string | null;
  username: string | null;
  editor_usernames: string[];
  data: CharacterState;
  updated_at: string;
}

export type CharacterPermissionTarget =
  | Pick<StoredCharacterRecord, 'username' | 'editor_usernames' | 'data'>
  | Pick<CharacterState, 'ownerUsername' | 'editorUsernames' | 'pendingTransfer'>;

export type CampaignPermissionTarget =
  | Pick<CampaignRecord, 'dm_username' | 'editor_usernames'>
  | null
  | undefined;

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

/** Clean, trim, strip optional leading `@`, deduplicate case-insensitively, and exclude owner */
export function normalizeCharacterEditors(
  raw: unknown,
  ownerUsername?: string | null
): string[] {
  return normalizeUsernameList(raw, ownerUsername);
}

export function getCharacterOwner(character: CharacterPermissionTarget): string | null {
  if ('data' in character) {
    const top = character.username?.trim();
    if (top) return top;
    const nested = character.data.ownerUsername?.trim();
    return nested || null;
  }
  const nested = character.ownerUsername?.trim();
  return nested || null;
}

export function getCharacterEditors(character: CharacterPermissionTarget): string[] {
  const owner = getCharacterOwner(character);
  if ('data' in character) {
    const raw = Array.isArray(character.editor_usernames)
      ? character.editor_usernames
      : character.data.editorUsernames ?? [];
    return normalizeCharacterEditors(raw, owner);
  }
  return normalizeCharacterEditors(character.editorUsernames ?? [], owner);
}

function hasCampaignEditAccess(
  campaign: CampaignPermissionTarget,
  currentUsername: string
): boolean {
  const userLower = currentUsername.trim().toLowerCase();
  if (!campaign || !userLower) return false;
  if (campaign.dm_username.trim().toLowerCase() === userLower) return true;
  return (campaign.editor_usernames ?? []).some(
    (entry) => entry.trim().toLowerCase() === userLower
  );
}

/** True if currentUsername matches the character's owner (case-insensitive) */
export function isCharacterOwner(
  character: CharacterPermissionTarget,
  currentUsername: string
): boolean {
  const userLower = currentUsername.trim().toLowerCase();
  const owner = getCharacterOwner(character);
  if (!userLower || !owner) return false;
  return owner.toLowerCase() === userLower;
}

/** True if currentUsername is explicitly in character.editor_usernames (case-insensitive) and not the owner */
export function isCharacterEditor(
  character: CharacterPermissionTarget,
  currentUsername: string
): boolean {
  const userLower = currentUsername.trim().toLowerCase();
  if (!userLower || isCharacterOwner(character, currentUsername)) return false;
  return getCharacterEditors(character).some((entry) => entry.toLowerCase() === userLower);
}

/** True if currentUsername can edit this character sheet:
 *  - character owner (or legacy unowned character), OR
 *  - listed in character.editor_usernames, OR
 *  - campaign DM / Co-DM (`canEditCampaign`) */
export function canEditCharacter(
  character: CharacterPermissionTarget,
  campaign: CampaignPermissionTarget,
  currentUsername: string
): boolean {
  const owner = getCharacterOwner(character);
  if (!owner) return true; // Backward compatibility for legacy characters without ownerUsername
  if (isCharacterOwner(character, currentUsername)) return true;
  if (isCharacterEditor(character, currentUsername)) return true;
  if (hasCampaignEditAccess(campaign, currentUsername)) return true;
  return false;
}

/** True if currentUsername can manage per-character editor_usernames (owner or campaign DM/Co-DM) */
export function canManageCharacterEditors(
  character: CharacterPermissionTarget,
  campaign: CampaignPermissionTarget,
  currentUsername: string
): boolean {
  const owner = getCharacterOwner(character);
  if (!owner) return true;
  if (isCharacterOwner(character, currentUsername)) return true;
  if (hasCampaignEditAccess(campaign, currentUsername)) return true;
  return false;
}

/** True when the user's edit access comes strictly from per-character sharing (`character.editor_usernames`) */
export function isEditingViaCharacterShare(
  character: CharacterPermissionTarget,
  campaign: CampaignPermissionTarget,
  currentUsername: string
): boolean {
  if (!isCharacterEditor(character, currentUsername)) return false;
  if (isCharacterOwner(character, currentUsername)) return false;
  if (hasCampaignEditAccess(campaign, currentUsername)) return false;
  return true;
}

/** True if currentUsername is the target recipient of a pending ownership transfer (case-insensitive) */
export function isPendingTransferRecipient(
  character: CharacterPermissionTarget,
  currentUsername: string
): boolean {
  const userLower = currentUsername.trim().toLowerCase();
  if (!userLower) return false;
  const data = 'data' in character ? character.data : character;
  const to = data.pendingTransfer?.toUsername?.trim().toLowerCase();
  return Boolean(to && to === userLower);
}

/** True when a standalone (campaign_id === null) character should appear in currentUsername's Standalone list */
export function isVisibleStandaloneCharacter(
  record: StoredCharacterRecord,
  currentUsername: string
): boolean {
  if (record.campaign_id) return false;
  const owner = getCharacterOwner(record);
  if (!owner) return true; // Legacy standalone characters remain visible
  return (
    isCharacterOwner(record, currentUsername) || isCharacterEditor(record, currentUsername)
  );
}

/** Return unique campaign IDs for campaigns where currentUsername owns or is an editor on at least one character */
export function getUserCharacterCampaignIds(
  records: StoredCharacterRecord[],
  currentUsername: string
): string[] {
  const ids = new Set<string>();
  for (const rec of records) {
    if (!rec.campaign_id) continue;
    if (
      isCharacterOwner(rec, currentUsername) ||
      isCharacterEditor(rec, currentUsername)
    ) {
      ids.add(rec.campaign_id);
    }
  }
  return [...ids];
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

/** Reset cached schema probe (useful in tests) */
export function resetSupabaseSchemaProbe(): void {
  supabaseHasUsernameColumn = null;
}

export function getStorageMode(): StorageBackendMode {
  return isSupabaseConfigured && supabase ? 'supabase' : 'local';
}

function readDirtyCharacterIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(LOCAL_DIRTY_CHARS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id): id is string => typeof id === 'string' && id.length > 0));
  } catch {
    return new Set();
  }
}

function writeDirtyCharacterIds(ids: Set<string>): void {
  try {
    if (ids.size === 0) {
      window.localStorage.removeItem(LOCAL_DIRTY_CHARS_KEY);
    } else {
      window.localStorage.setItem(LOCAL_DIRTY_CHARS_KEY, JSON.stringify([...ids]));
    }
  } catch {
    // ignore
  }
}

function markCharacterDirty(id: string): void {
  const ids = readDirtyCharacterIds();
  ids.add(id);
  writeDirtyCharacterIds(ids);
}

function clearCharacterDirty(id: string): void {
  const ids = readDirtyCharacterIds();
  if (ids.delete(id)) {
    writeDirtyCharacterIds(ids);
  }
}

/** Clear localStorage character cache when switching @Username so prior user's characters never leak */
export function clearLocalCharacterCache(): void {
  try {
    window.localStorage.removeItem(LOCAL_STORAGE_KEY);
    window.localStorage.removeItem(LOCAL_DIRTY_CHARS_KEY);
  } catch {
    // ignore
  }
}

function normalizeRecord(raw: unknown, fromSupabase = false): StoredCharacterRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  let rawData: unknown = rec.data;
  if (typeof rawData === 'string') {
    try {
      rawData = JSON.parse(rawData);
    } catch {
      return null;
    }
  }
  if (typeof rec.id !== 'string' || !rawData || typeof rawData !== 'object') return null;

  // B7: Only update the schema probe from real Supabase rows, never from localStorage cache
  if (fromSupabase) {
    supabaseHasUsernameColumn = 'username' in rec;
  }

  const normalizedData = normalizeCharacterState(rawData, rec.id);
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

  const editor_usernames =
    'editor_usernames' in rec
      ? normalizeCharacterEditors(rec.editor_usernames, username)
      : normalizeCharacterEditors(normalizedData.editorUsernames, username);

  return {
    id: rec.id,
    name,
    campaign_id,
    username,
    editor_usernames,
    data: {
      ...normalizedData,
      id: rec.id,
      name,
      campaignId: campaign_id,
      ownerUsername: username,
      editorUsernames: editor_usernames,
    },
    updated_at:
      typeof rec.updated_at === 'string' ? rec.updated_at : new Date().toISOString(),
  };
}

function readRawLocalRecords(): unknown[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readLocalRecords(): StoredCharacterRecord[] {
  return readRawLocalRecords()
    .map((item) => normalizeRecord(item, false))
    .filter((r): r is StoredCharacterRecord => r !== null)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

function writeLocalRecords(records: unknown[]): void {
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function upsertPreNormalizedLocalRecord(record: StoredCharacterRecord): StoredCharacterRecord {
  const existing = readRawLocalRecords().filter(
    (r) => !(r && typeof r === 'object' && (r as { id?: unknown }).id === record.id)
  );
  writeLocalRecords([record, ...existing]);
  return record;
}

function upsertLocalRecord(
  character: CharacterState,
  alreadyNormalized = false
): StoredCharacterRecord {
  const now = new Date().toISOString();
  const normalized = alreadyNormalized
    ? character
    : normalizeCharacterState(character, character.id);
  const campaign_id = normalizeCampaignId(normalized.campaignId);
  const username = normalized.ownerUsername ?? null;
  const editor_usernames = normalizeCharacterEditors(normalized.editorUsernames, username);
  const record: StoredCharacterRecord = {
    id: normalized.id,
    name: normalized.name.trim() || 'Unnamed Character',
    campaign_id,
    username,
    editor_usernames,
    data: {
      ...normalized,
      campaignId: campaign_id,
      ownerUsername: username,
      editorUsernames: editor_usernames,
    },
    updated_at: now,
  };
  return upsertPreNormalizedLocalRecord(record);
}

function deleteLocalRecord(id: string): void {
  const remaining = readRawLocalRecords().filter(
    (r) => !(r && typeof r === 'object' && (r as { id?: unknown }).id === id)
  );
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

/** List saved characters from Supabase (when configured) or localStorage fallback.
 *  Preserves any locally modified offline records so reconnect never silently discards offline edits. */
export async function listCharacters(
  currentUsername?: string,
  allowedCampaignIds?: Set<string>
): Promise<{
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
      const remoteRecords = data
        .map((row) => normalizeRecord(row, true))
        .filter((r): r is StoredCharacterRecord => r !== null);

      // B13: Merge un-synced local offline edits instead of overwriting them on reconnect
      const dirtyIds = readDirtyCharacterIds();
      const mergedById = new Map<string, StoredCharacterRecord>();
      for (const rec of remoteRecords) {
        mergedById.set(rec.id, rec);
      }
      if (dirtyIds.size > 0) {
        const localRecords = readLocalRecords();
        const remainingDirty = new Set<string>();
        for (const localRec of localRecords) {
          if (!dirtyIds.has(localRec.id)) continue;
          const remoteRec = mergedById.get(localRec.id);
          if (!remoteRec || localRec.updated_at > remoteRec.updated_at) {
            mergedById.set(localRec.id, localRec);
            remainingDirty.add(localRec.id);
          }
        }
        writeDirtyCharacterIds(remainingDirty);
      }

      const records = [...mergedById.values()].sort((a, b) =>
        b.updated_at.localeCompare(a.updated_at)
      );

      // B1: Only cache characters relevant to the active user when username is provided
      // Always include characters with an incoming pendingTransfer addressed to currentUsername
      if (currentUsername?.trim()) {
        const cacheable = records.filter(
          (r) =>
            isVisibleStandaloneCharacter(r, currentUsername) ||
            isPendingTransferRecipient(r, currentUsername) ||
            (r.campaign_id !== null &&
              (allowedCampaignIds ? allowedCampaignIds.has(r.campaign_id) : true))
        );
        writeLocalRecords(cacheable);
      } else {
        writeLocalRecords(records);
      }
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

/** Fetch a single character row by ID from Supabase (used for silent wake-up catch-up refresh). */
export async function fetchCharacterById(characterId: string): Promise<{
  record: StoredCharacterRecord | null;
  backend: StorageBackendMode;
  deletedRemotely?: boolean;
  error?: string;
}> {
  const cleanId = characterId.trim();
  if (!cleanId) {
    return { record: null, backend: supabase ? 'supabase' : 'local' };
  }
  if (supabase) {
    const { data, error } = await supabase
      .from('characters')
      .select('*')
      .eq('id', cleanId)
      .maybeSingle();

    if (error) {
      return {
        record: null,
        backend: 'local',
        error: error.message || 'unknown error',
      };
    }
    if (!data) {
      return { record: null, backend: 'supabase', deletedRemotely: true };
    }
    const norm = normalizeRecord(data, true);
    return { record: norm, backend: 'supabase' };
  }

  const local = readLocalRecords().find((r) => r.id === cleanId) ?? null;
  return { record: local, backend: 'local' };
}

/** Compare two ISO timestamps safely; returns true only when remoteUpdatedAt is strictly newer. */
export function isRemoteTimestampNewer(
  remoteUpdatedAt: string | null | undefined,
  localUpdatedAt: string | null | undefined
): boolean {
  if (!remoteUpdatedAt) return false;
  if (!localUpdatedAt) return true;
  const remoteMs = Date.parse(remoteUpdatedAt);
  const localMs = Date.parse(localUpdatedAt);
  if (Number.isFinite(remoteMs) && Number.isFinite(localMs)) {
    return remoteMs > localMs;
  }
  return remoteUpdatedAt > localUpdatedAt;
}

/**
 * Pure wake-up catch-up merge guard for the active open character:
 * - Never overwrites unsaved local edits (`editVersionRef !== savedVersionRef`); returns `'flush_local'` so the app retries saving instead.
 * - Applies remote state only when local state is clean AND the remote `updated_at` is strictly newer.
 */
export function shouldApplyWakeupCharacterRefresh(params: {
  remoteUpdatedAt: string | null | undefined;
  lastAppliedUpdatedAt: string | null | undefined;
  hasUnsavedLocalEdits: boolean;
}): 'apply' | 'flush_local' | 'skip' {
  if (params.hasUnsavedLocalEdits) {
    return 'flush_local';
  }
  if (isRemoteTimestampNewer(params.remoteUpdatedAt, params.lastAppliedUpdatedAt)) {
    return 'apply';
  }
  return 'skip';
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
  const editorUsernames = normalizeCharacterEditors(character.editorUsernames, ownerUsername);
  const normalized = normalizeCharacterState(
    {
      ...character,
      name: cleanName,
      campaignId,
      ownerUsername,
      editorUsernames,
    },
    character.id
  );
  const localRecord = upsertLocalRecord(normalized, true);

  if (supabase) {
    const performUpsert = async (
      targetState: CharacterState,
      targetCampaignId: string | null
    ) => {
      const normalizedCampaignId = normalizeCampaignId(targetCampaignId);
      const normalizedEditors = normalizeCharacterEditors(
        targetState.editorUsernames,
        ownerUsername
      );
      const basePayload = {
        id: targetState.id,
        name: cleanName,
        campaign_id: normalizedCampaignId,
        editor_usernames: normalizedEditors,
        data: {
          ...targetState,
          campaignId: normalizedCampaignId,
          editorUsernames: normalizedEditors,
        },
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
        /\busername\b/i.test(result.error.message) &&
        !/editor_usernames/i.test(result.error.message)
      ) {
        supabaseHasUsernameColumn = false;
        result = await tryUpsert(false);
      }
      return result;
    };

    const res = await performUpsert(normalized, campaignId);

    if (!res.error && res.data) {
      const saved = normalizeRecord(res.data, true) ?? localRecord;
      upsertPreNormalizedLocalRecord(saved);
      clearCharacterDirty(saved.id);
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
        const saved =
          normalizeRecord(retryRes.data, true) ?? upsertLocalRecord(detachedState, true);
        upsertPreNormalizedLocalRecord(saved);
        clearCharacterDirty(saved.id);
        return {
          record: saved,
          backend: 'supabase',
          detachedFromMissingCampaign: true,
          detachedCampaignId: campaignId,
          notice: `Saved "${saved.name}" as standalone because its campaign no longer exists.`,
        };
      }

      const detachedLocal = upsertLocalRecord(detachedState, true);
      markCharacterDirty(detachedLocal.id);
      return {
        record: detachedLocal,
        backend: 'local',
        detachedFromMissingCampaign: true,
        detachedCampaignId: campaignId,
        warning: `Campaign no longer exists, and standalone retry failed (${retryRes.error?.message ?? 'unknown error'}). Saved locally as standalone.`,
      };
    }

    console.error('[Session Zero] Supabase saveCharacter failed:', res.error);
    markCharacterDirty(localRecord.id);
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

/** Immediately update per-character editor_usernames on a saved character row */
export async function updateCharacterEditors(
  record: StoredCharacterRecord,
  editorUsernames: string[]
): Promise<{
  record: StoredCharacterRecord | null;
  backend: StorageBackendMode;
  error?: string;
}> {
  const owner = getCharacterOwner(record);
  const normalizedEditors = normalizeCharacterEditors(editorUsernames, owner);
  const now = new Date().toISOString();
  const updatedData: CharacterState = {
    ...record.data,
    editorUsernames: normalizedEditors,
  };

  if (supabase) {
    const { data, error } = await supabase
      .from('characters')
      .update({
        editor_usernames: normalizedEditors,
        data: updatedData,
        updated_at: now,
      })
      .eq('id', record.id)
      .select('*')
      .single();

    if (error || !data) {
      const msg = error?.message ?? 'Unknown Supabase error';
      const suffix = error?.code ? ` (code: ${error.code})` : '';
      return {
        record: null,
        backend: 'supabase',
        error: `Failed to update character editors in Supabase: ${msg}${suffix}`,
      };
    }

    const saved = normalizeRecord(data, true) ?? upsertLocalRecord(updatedData);
    upsertLocalRecord(saved.data);
    clearCharacterDirty(saved.id);
    return { record: saved, backend: 'supabase' };
  }

  const localSaved = upsertLocalRecord(updatedData);
  return { record: localSaved, backend: 'local' };
}

async function persistCharacterTransferData(
  record: StoredCharacterRecord,
  updatedData: CharacterState,
  nextOwner?: string,
  nextEditors?: string[]
): Promise<{
  record: StoredCharacterRecord | null;
  backend: StorageBackendMode;
  error?: string;
}> {
  const now = new Date().toISOString();

  if (supabase) {
    const buildPayload = (includeUsername: boolean): Record<string, unknown> => {
      const payload: Record<string, unknown> = {
        data: updatedData,
        updated_at: now,
      };
      if (nextEditors !== undefined) {
        payload.editor_usernames = nextEditors;
      }
      if (includeUsername && nextOwner !== undefined) {
        payload.username = nextOwner;
      }
      return payload;
    };

    const shouldTryUsername = nextOwner !== undefined && supabaseHasUsernameColumn !== false;
    let { data, error } = await supabase
      .from('characters')
      .update(buildPayload(shouldTryUsername))
      .eq('id', record.id)
      .select('*')
      .single();

    if (
      error &&
      shouldTryUsername &&
      /\busername\b/i.test(error.message) &&
      !/editor_usernames/i.test(error.message)
    ) {
      supabaseHasUsernameColumn = false;
      const retry = await supabase
        .from('characters')
        .update(buildPayload(false))
        .eq('id', record.id)
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error || !data) {
      const msg = error?.message ?? 'Unknown Supabase error';
      const suffix = error?.code ? ` (code: ${error.code})` : '';
      return {
        record: null,
        backend: 'supabase',
        error: `Failed to update character transfer in Supabase: ${msg}${suffix}`,
      };
    }

    const saved = normalizeRecord(data, true) ?? upsertLocalRecord(updatedData);
    upsertLocalRecord(saved.data);
    clearCharacterDirty(saved.id);
    return { record: saved, backend: 'supabase' };
  }

  const localSaved = upsertLocalRecord(updatedData);
  return { record: localSaved, backend: 'local' };
}

/** Step 1: Owner initiates an ownership transfer request to `targetUsername`. */
export async function requestCharacterTransfer(
  record: StoredCharacterRecord,
  currentUsername: string,
  targetUsername: string
): Promise<{
  record: StoredCharacterRecord | null;
  backend: StorageBackendMode;
  error?: string;
}> {
  if (!isCharacterOwner(record, currentUsername)) {
    return {
      record: null,
      backend: supabase ? 'supabase' : 'local',
      error: 'Only the current character owner can initiate an ownership transfer.',
    };
  }
  const owner = getCharacterOwner(record) ?? currentUsername.trim();
  const cleanTarget = targetUsername.trim().replace(/^@+/, '').trim();
  if (!cleanTarget) {
    return {
      record: null,
      backend: supabase ? 'supabase' : 'local',
      error: 'Enter a recipient username to transfer ownership.',
    };
  }
  if (cleanTarget.toLowerCase() === owner.toLowerCase()) {
    return {
      record: null,
      backend: supabase ? 'supabase' : 'local',
      error: 'You already own this character.',
    };
  }

  const pendingTransfer: PendingCharacterTransfer = {
    fromUsername: owner,
    toUsername: cleanTarget,
    requestedAt: new Date().toISOString(),
  };
  const updatedData: CharacterState = {
    ...record.data,
    pendingTransfer,
  };
  return persistCharacterTransferData(record, updatedData);
}

/** Step 1b: Owner cancels an active pending transfer request. */
export async function cancelCharacterTransfer(
  record: StoredCharacterRecord,
  currentUsername: string
): Promise<{
  record: StoredCharacterRecord | null;
  backend: StorageBackendMode;
  error?: string;
}> {
  if (!isCharacterOwner(record, currentUsername)) {
    return {
      record: null,
      backend: supabase ? 'supabase' : 'local',
      error: 'Only the current character owner can cancel a pending transfer.',
    };
  }
  const updatedData: CharacterState = {
    ...record.data,
    pendingTransfer: null,
  };
  return persistCharacterTransferData(record, updatedData);
}

/** Step 2a: Exact target recipient accepts the ownership transfer. */
export async function acceptCharacterTransfer(
  record: StoredCharacterRecord,
  currentUsername: string
): Promise<{
  record: StoredCharacterRecord | null;
  backend: StorageBackendMode;
  error?: string;
}> {
  if (!isPendingTransferRecipient(record, currentUsername)) {
    return {
      record: null,
      backend: supabase ? 'supabase' : 'local',
      error: 'Only the designated recipient can accept this ownership transfer.',
    };
  }
  const newOwner = currentUsername.trim();
  const nextEditors = normalizeCharacterEditors(record.editor_usernames ?? [], newOwner);
  const updatedData: CharacterState = {
    ...record.data,
    ownerUsername: newOwner,
    editorUsernames: nextEditors,
    pendingTransfer: null,
  };
  return persistCharacterTransferData(record, updatedData, newOwner, nextEditors);
}

/** Step 2b: Exact target recipient declines the ownership transfer. */
export async function denyCharacterTransfer(
  record: StoredCharacterRecord,
  currentUsername: string
): Promise<{
  record: StoredCharacterRecord | null;
  backend: StorageBackendMode;
  error?: string;
}> {
  if (!isPendingTransferRecipient(record, currentUsername)) {
    return {
      record: null,
      backend: supabase ? 'supabase' : 'local',
      error: 'Only the designated recipient can decline this ownership transfer.',
    };
  }
  const updatedData: CharacterState = {
    ...record.data,
    pendingTransfer: null,
  };
  return persistCharacterTransferData(record, updatedData);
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

/** Detach all characters owned by a specific user in a campaign (sets campaign_id = null without deleting characters) */
export async function detachUserCampaignCharacters(
  campaignId: string,
  targetUsername: string
): Promise<string[]> {
  const userLower = targetUsername.trim().toLowerCase();
  if (!userLower) return [];

  const local = readLocalRecords();
  const detachedIds: string[] = [];
  const updatedLocal = local.map((rec) => {
    const owner = getCharacterOwner(rec)?.toLowerCase();
    if (rec.campaign_id === campaignId && owner === userLower) {
      detachedIds.push(rec.id);
      return {
        ...rec,
        campaign_id: null,
        data: { ...rec.data, campaignId: null },
      };
    }
    return rec;
  });
  if (detachedIds.length > 0) {
    writeLocalRecords(updatedLocal);
  }

  if (supabase) {
    // Also check Supabase rows in case local cache missed any of that user's campaign characters
    const table = supabase.from('characters');
    if (typeof table.select === 'function') {
      const { data } = await table.select('*').eq('campaign_id', campaignId);

      const rows = Array.isArray(data)
        ? data
            .map((row) => normalizeRecord(row, true))
            .filter((r): r is StoredCharacterRecord => r !== null)
        : [];

      const now = new Date().toISOString();
      for (const rec of rows) {
        const owner = getCharacterOwner(rec)?.toLowerCase();
        if (owner !== userLower) continue;
        if (!detachedIds.includes(rec.id)) detachedIds.push(rec.id);
        await supabase
          .from('characters')
          .update({
            campaign_id: null,
            data: { ...rec.data, campaignId: null },
            updated_at: now,
          })
          .eq('id', rec.id);
      }
    }
  }

  return detachedIds;
}

/** Strip a kicked user from `editor_usernames` on ALL characters in a campaign (B3) */
export async function stripUserFromCampaignCharacterEditors(
  campaignId: string,
  targetUsername: string
): Promise<string[]> {
  const userLower = targetUsername.trim().toLowerCase();
  if (!userLower) return [];

  const updatedIds: string[] = [];
  const local = readLocalRecords();
  let localChanged = false;
  const nextLocal = local.map((rec) => {
    if (rec.campaign_id !== campaignId) return rec;
    const hasEditor = (rec.editor_usernames ?? []).some(
      (u) => u.trim().toLowerCase() === userLower
    );
    if (!hasEditor) return rec;
    localChanged = true;
    updatedIds.push(rec.id);
    const nextEditors = rec.editor_usernames.filter((u) => u.trim().toLowerCase() !== userLower);
    return {
      ...rec,
      editor_usernames: nextEditors,
      data: { ...rec.data, editorUsernames: nextEditors },
    };
  });
  if (localChanged) writeLocalRecords(nextLocal);

  if (supabase) {
    const table = supabase.from('characters');
    if (typeof table.select === 'function') {
      const { data } = await table.select('*').eq('campaign_id', campaignId);
      const rows = Array.isArray(data)
        ? data
            .map((row) => normalizeRecord(row, true))
            .filter((r): r is StoredCharacterRecord => r !== null)
        : [];
      const now = new Date().toISOString();
      for (const rec of rows) {
        const mergedEditors = [
          ...(rec.editor_usernames ?? []),
          ...(rec.data.editorUsernames ?? []),
        ];
        const hasEditor = mergedEditors.some((u) => u.trim().toLowerCase() === userLower);
        if (!hasEditor) continue;
        if (!updatedIds.includes(rec.id)) updatedIds.push(rec.id);
        const nextEditors = normalizeCharacterEditors(
          mergedEditors.filter((u) => u.trim().toLowerCase() !== userLower),
          getCharacterOwner(rec)
        );
        const nextData: CharacterState = { ...rec.data, editorUsernames: nextEditors };
        await supabase
          .from('characters')
          .update({
            editor_usernames: nextEditors,
            data: nextData,
            updated_at: now,
          })
          .eq('id', rec.id);
        upsertLocalRecord(nextData);
      }
    }
  }

  return updatedIds;
}

/** Transfer a kicked user's retained campaign characters to the DM so they remain on roster as NPCs without granting backdoor access */
export async function transferUserCampaignCharactersToDm(
  campaignId: string,
  targetUsername: string,
  dmUsername: string
): Promise<string[]> {
  const userLower = targetUsername.trim().toLowerCase();
  const cleanDm = dmUsername.trim();
  if (!userLower || !cleanDm) return [];

  const transferredIds: string[] = [];
  const local = readLocalRecords();
  let localChanged = false;
  const nextLocal = local.map((rec) => {
    const owner = getCharacterOwner(rec)?.toLowerCase();
    if (rec.campaign_id === campaignId && owner === userLower) {
      localChanged = true;
      transferredIds.push(rec.id);
      const nextEditors = (rec.editor_usernames ?? []).filter(
        (u) => u.trim().toLowerCase() !== userLower && u.trim().toLowerCase() !== cleanDm.toLowerCase()
      );
      return {
        ...rec,
        username: cleanDm,
        editor_usernames: nextEditors,
        data: { ...rec.data, ownerUsername: cleanDm, editorUsernames: nextEditors },
      };
    }
    return rec;
  });
  if (localChanged) writeLocalRecords(nextLocal);

  if (supabase) {
    const table = supabase.from('characters');
    if (typeof table.select === 'function') {
      const { data } = await table.select('*').eq('campaign_id', campaignId);
      const rows = Array.isArray(data)
        ? data
            .map((row) => normalizeRecord(row, true))
            .filter((r): r is StoredCharacterRecord => r !== null)
        : [];
      const now = new Date().toISOString();
      for (const rec of rows) {
        const owner = getCharacterOwner(rec)?.toLowerCase();
        if (owner !== userLower) continue;
        if (!transferredIds.includes(rec.id)) transferredIds.push(rec.id);
        const nextEditors = (rec.editor_usernames ?? []).filter(
          (u) => u.trim().toLowerCase() !== userLower && u.trim().toLowerCase() !== cleanDm.toLowerCase()
        );
        const nextData: CharacterState = {
          ...rec.data,
          ownerUsername: cleanDm,
          editorUsernames: nextEditors,
        };
        const payload =
          supabaseHasUsernameColumn === true
            ? { username: cleanDm, editor_usernames: nextEditors, data: nextData, updated_at: now }
            : { editor_usernames: nextEditors, data: nextData, updated_at: now };
        await supabase.from('characters').update(payload).eq('id', rec.id);
      }
    }
  }

  return transferredIds;
}

/** Delete a saved character from Supabase and localStorage */
export async function deleteCharacter(id: string): Promise<{
  backend: StorageBackendMode;
  warning?: string;
}> {
  deleteLocalRecord(id);
  clearCharacterDirty(id);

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

export interface VitalsBroadcastPayload {
  characterId: string;
  currentHp: number | null;
  tempHp: number;
  deathSaves: { successes: number; failures: number };
  concentratingSpell: string | null;
  updatedAt: string;
  senderId?: string;
}

export interface CompanionVitalsBroadcastPayload {
  campaignId: string;
  companionId: string;
  currentHp: number;
  tempHp: number;
  updatedAt: string;
  senderId?: string;
}

export interface CampaignSyncHandle {
  unsubscribe: () => void;
  broadcastVitals: (payload: Omit<VitalsBroadcastPayload, 'senderId'>) => Promise<void>;
  broadcastCompanionVitals: (
    payload: Omit<CompanionVitalsBroadcastPayload, 'senderId'>
  ) => Promise<void>;
}

const CLIENT_SYNC_SENDER_ID = `client-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/** Update localStorage character vitals cache in-place when a live broadcast arrives (patches only target entry without re-normalizing untouched records) */
export function patchLocalCharacterVitalsCache(payload: VitalsBroadcastPayload): void {
  const rawList = readRawLocalRecords();
  let changed = false;
  const next = rawList.map((item) => {
    if (!item || typeof item !== 'object') return item;
    const rec = item as Record<string, unknown>;
    if (rec.id !== payload.characterId) return item;
    changed = true;
    const existingData =
      rec.data && typeof rec.data === 'object' ? (rec.data as Record<string, unknown>) : {};
    return {
      ...rec,
      updated_at: payload.updatedAt,
      data: {
        ...existingData,
        currentHp: payload.currentHp,
        tempHp: payload.tempHp,
        deathSaves: {
          successes: payload.deathSaves.successes,
          failures: payload.deathSaves.failures,
        },
        concentratingSpell: payload.concentratingSpell,
      },
    };
  });
  if (changed) writeLocalRecords(next);
}

function normalizeVitalsBroadcast(raw: unknown): VitalsBroadcastPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  if (typeof p.characterId !== 'string' || !p.characterId.trim()) return null;
  const rawDs = (p.deathSaves && typeof p.deathSaves === 'object'
    ? (p.deathSaves as Record<string, unknown>)
    : {}) as Record<string, unknown>;
  const currentHp =
    typeof p.currentHp === 'number' && Number.isFinite(p.currentHp)
      ? Math.max(0, Math.floor(p.currentHp))
      : null;
  const tempHp =
    typeof p.tempHp === 'number' && Number.isFinite(p.tempHp)
      ? Math.max(0, Math.floor(p.tempHp))
      : 0;
  const successes = Math.max(0, Math.min(3, Math.floor(Number(rawDs.successes) || 0)));
  const failures = Math.max(0, Math.min(3, Math.floor(Number(rawDs.failures) || 0)));
  const concentratingSpell =
    typeof p.concentratingSpell === 'string' && p.concentratingSpell.trim()
      ? p.concentratingSpell.trim()
      : null;
  const updatedAt =
    typeof p.updatedAt === 'string' && p.updatedAt ? p.updatedAt : new Date().toISOString();
  const senderId = typeof p.senderId === 'string' ? p.senderId : undefined;
  return {
    characterId: p.characterId.trim(),
    currentHp,
    tempHp,
    deathSaves: { successes, failures },
    concentratingSpell,
    updatedAt,
    senderId,
  };
}

function normalizeCompanionVitalsBroadcast(
  raw: unknown,
  fallbackCampaignId: string
): CompanionVitalsBroadcastPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  if (typeof p.companionId !== 'string' || !p.companionId.trim()) return null;
  const currentHp =
    typeof p.currentHp === 'number' && Number.isFinite(p.currentHp)
      ? Math.max(0, Math.floor(p.currentHp))
      : 0;
  const tempHp =
    typeof p.tempHp === 'number' && Number.isFinite(p.tempHp)
      ? Math.max(0, Math.floor(p.tempHp))
      : 0;
  const campaignId =
    typeof p.campaignId === 'string' && p.campaignId.trim()
      ? p.campaignId.trim()
      : fallbackCampaignId;
  const updatedAt =
    typeof p.updatedAt === 'string' && p.updatedAt ? p.updatedAt : new Date().toISOString();
  const senderId = typeof p.senderId === 'string' ? p.senderId : undefined;
  return {
    campaignId,
    companionId: p.companionId.trim(),
    currentHp,
    tempHp,
    updatedAt,
    senderId,
  };
}

export type RealtimeConnectionState = 'connected' | 'reconnecting' | 'offline' | 'local';

export const REALTIME_BACKOFF_STEPS_MS = [1000, 2000, 4000, 8000, 16000, 30000] as const;

export function computeRealtimeBackoffMs(attempt: number): number {
  const idx = Math.min(Math.max(0, Math.floor(attempt)), REALTIME_BACKOFF_STEPS_MS.length - 1);
  return REALTIME_BACKOFF_STEPS_MS[idx];
}

type ManagedSupabaseChannel = ReturnType<NonNullable<typeof supabase>['channel']>;

interface ManagedRealtimeChannelEntry {
  id: string;
  status: 'connecting' | 'subscribed' | 'error' | 'closed';
  reconnecting: boolean;
  channel: ManagedSupabaseChannel | null;
  backoffAttempt: number;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  generation: number;
  disposed: boolean;
  createChannel: (onStatus: (status: string, err?: unknown) => void) => ManagedSupabaseChannel | null;
}

export interface ManagedRealtimeRegistration {
  getChannel: () => ManagedSupabaseChannel | null;
  unsubscribe: () => void;
}

const managedRealtimeChannels = new Map<string, ManagedRealtimeChannelEntry>();
const realtimeConnectionListeners = new Set<(state: RealtimeConnectionState) => void>();
let browserOnlineOverride: boolean | null = null;
let lastPublishedRealtimeState: RealtimeConnectionState | null = null;
let reconnectInProgress = false;
let lastForceReconnectAt = 0;

function isBrowserOnline(): boolean {
  if (browserOnlineOverride !== null) return browserOnlineOverride;
  if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
    return navigator.onLine;
  }
  return true;
}

function isDocumentVisible(): boolean {
  if (typeof document !== 'undefined' && typeof document.visibilityState === 'string') {
    return document.visibilityState !== 'hidden';
  }
  return true;
}

export function getRealtimeConnectionState(): RealtimeConnectionState {
  if (!isSupabaseConfigured || !supabase) return 'local';
  if (!isBrowserOnline()) return 'offline';
  for (const entry of managedRealtimeChannels.values()) {
    if (entry.disposed) continue;
    if (
      entry.reconnecting ||
      entry.status === 'error' ||
      entry.status === 'closed' ||
      entry.reconnectTimer !== null
    ) {
      return 'reconnecting';
    }
  }
  return 'connected';
}

function notifyRealtimeConnectionState(): void {
  const next = getRealtimeConnectionState();
  if (next === lastPublishedRealtimeState) return;
  lastPublishedRealtimeState = next;
  for (const listener of realtimeConnectionListeners) {
    try {
      listener(next);
    } catch {
      // ignore subscriber errors
    }
  }
}

export function setRealtimeBrowserOnline(online: boolean): void {
  browserOnlineOverride = online;
  notifyRealtimeConnectionState();
}

export function subscribeToRealtimeConnectionState(
  listener: (state: RealtimeConnectionState) => void
): () => void {
  realtimeConnectionListeners.add(listener);
  listener(getRealtimeConnectionState());
  return () => {
    realtimeConnectionListeners.delete(listener);
  };
}

function clearManagedEntryTimer(entry: ManagedRealtimeChannelEntry): void {
  if (entry.reconnectTimer !== null) {
    clearTimeout(entry.reconnectTimer);
    entry.reconnectTimer = null;
  }
}

function teardownManagedChannel(entry: ManagedRealtimeChannelEntry): void {
  entry.generation += 1;
  clearManagedEntryTimer(entry);
  const oldChannel = entry.channel;
  entry.channel = null;
  if (oldChannel && supabase && typeof supabase.removeChannel === 'function') {
    try {
      supabase.removeChannel(oldChannel);
    } catch {
      // ignore teardown errors on already-closed sockets
    }
  }
}

function mountManagedChannel(entry: ManagedRealtimeChannelEntry): void {
  if (entry.disposed || !supabase) return;
  teardownManagedChannel(entry);
  const mountGen = entry.generation;
  entry.status = 'connecting';

  const onStatus = (status: string, err?: unknown) => {
    // Ignore stale status events from previously torn-down channel instances
    if (entry.disposed || entry.generation !== mountGen) return;

    if (status === 'SUBSCRIBED') {
      entry.status = 'subscribed';
      entry.reconnecting = false;
      entry.backoffAttempt = 0;
      clearManagedEntryTimer(entry);
      notifyRealtimeConnectionState();
      return;
    }

    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
      entry.status = status === 'CLOSED' ? 'closed' : 'error';
      entry.reconnecting = true;
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        console.warn(`[Session Zero] Realtime channel "${entry.id}" issue:`, status, err);
      }
      notifyRealtimeConnectionState();

      // Only schedule automatic backoff retries when online & foregrounded;
      // otherwise wait for the online / visibilitychange wake-up handler.
      if (isBrowserOnline() && isDocumentVisible() && entry.reconnectTimer === null) {
        const delayMs = computeRealtimeBackoffMs(entry.backoffAttempt);
        entry.backoffAttempt += 1;
        entry.reconnectTimer = setTimeout(() => {
          entry.reconnectTimer = null;
          if (entry.disposed || entry.generation !== mountGen) return;
          if (!isBrowserOnline() || !isDocumentVisible()) return;
          mountManagedChannel(entry);
        }, delayMs);
      }
    }
  };

  entry.channel = entry.createChannel(onStatus);
  notifyRealtimeConnectionState();
}

/**
 * Register a Supabase Realtime channel with centralized health monitoring,
 * clean teardown-before-resubscribe, and bounded exponential backoff (`1s -> 30s`).
 */
export function registerManagedRealtimeChannel(
  id: string,
  createChannel: (onStatus: (status: string, err?: unknown) => void) => ManagedSupabaseChannel | null
): ManagedRealtimeRegistration {
  if (!supabase || typeof supabase.channel !== 'function') {
    return {
      getChannel: () => null,
      unsubscribe: () => {},
    };
  }

  // Ensure any stale channel registered under the same ID is cleanly torn down first
  const existing = managedRealtimeChannels.get(id);
  if (existing) {
    existing.disposed = true;
    teardownManagedChannel(existing);
    managedRealtimeChannels.delete(id);
  }

  const entry: ManagedRealtimeChannelEntry = {
    id,
    status: 'connecting',
    reconnecting: false,
    channel: null,
    backoffAttempt: 0,
    reconnectTimer: null,
    generation: 0,
    disposed: false,
    createChannel,
  };

  managedRealtimeChannels.set(id, entry);
  mountManagedChannel(entry);

  return {
    getChannel: () => (entry.disposed ? null : entry.channel),
    unsubscribe: () => {
      if (entry.disposed) return;
      entry.disposed = true;
      teardownManagedChannel(entry);
      if (managedRealtimeChannels.get(id) === entry) {
        managedRealtimeChannels.delete(id);
      }
      notifyRealtimeConnectionState();
    },
  };
}

/**
 * Check all active Realtime channels, cleanly remove stale/errored ones, and re-establish
 * subscriptions without duplicating subscriber callbacks. Guarded against concurrent storms
 * and rapid-burst calls.
 */
export function forceReconnectRealtime(options?: {
  forceAll?: boolean;
  minIntervalMs?: number;
}): boolean {
  if (!isSupabaseConfigured || !supabase || !isBrowserOnline()) {
    notifyRealtimeConnectionState();
    return false;
  }
  if (reconnectInProgress) return false;

  const minIntervalMs = options?.minIntervalMs ?? 1500;
  const now = Date.now();
  const hasUnhealthy = [...managedRealtimeChannels.values()].some(
    (e) =>
      !e.disposed &&
      (e.status !== 'subscribed' || e.reconnecting || e.reconnectTimer !== null || e.channel === null)
  );

  // Coalesce rapid back-to-back calls within debounce window unless a channel is actively broken
  if (now - lastForceReconnectAt < minIntervalMs && !hasUnhealthy) {
    return false;
  }

  reconnectInProgress = true;
  lastForceReconnectAt = now;
  let reconnectedAny = false;

  try {
    for (const entry of [...managedRealtimeChannels.values()]) {
      if (entry.disposed) continue;
      const rawState = (entry.channel as { state?: string } | null)?.state;
      const socketUnhealthy =
        typeof rawState === 'string' && rawState !== 'joined' && rawState !== 'joining';
      const needsReconnect =
        Boolean(options?.forceAll) ||
        entry.status !== 'subscribed' ||
        entry.reconnecting ||
        entry.channel === null ||
        socketUnhealthy;

      if (!needsReconnect) continue;
      entry.backoffAttempt = 0;
      entry.reconnecting = true;
      mountManagedChannel(entry);
      reconnectedAny = true;
    }
  } finally {
    reconnectInProgress = false;
    notifyRealtimeConnectionState();
  }

  return reconnectedAny;
}

/**
 * Subscribe to a unified `campaign-sync-${campaignId}` Supabase Realtime channel combining:
 * 1. Postgres Changes (`*` on `public.characters`, filtered client-side so server filters never drop updates)
 * 2. Realtime Broadcast (`event: 'vitals-update'` & `event: 'companion-vitals-update'`) for instant cross-client HP / Temp HP sync
 * 3. Same-origin BroadcastChannel fallback for multi-tab local/offline reliability
 */
type SharedCharacterRealtimeListener = {
  onUpsert: (
    record: StoredCharacterRecord,
    meta: { eventType: string; oldCampaignId: string | null }
  ) => void;
  onDelete: (characterId: string) => void;
};

let sharedCharactersRegistration: ManagedRealtimeRegistration | null = null;
const sharedCharactersListeners = new Set<SharedCharacterRealtimeListener>();
const seenCharacterEventSignatures = new Map<string, string>();
const MAX_SEEN_EVENT_SIGNATURES = 500;

/**
 * Record an `(id, updated_at)` signature as already processed (e.g. from a local save response)
 * so duplicate or post-save Postgres WAL echoes are dropped immediately.
 */
export function markCharacterRealtimeEventSeen(characterId: string, updatedAt: string): void {
  if (!characterId || !updatedAt) return;
  if (seenCharacterEventSignatures.size >= MAX_SEEN_EVENT_SIGNATURES) {
    const oldestKey = seenCharacterEventSignatures.keys().next().value;
    if (oldestKey !== undefined) seenCharacterEventSignatures.delete(oldestKey);
  }
  seenCharacterEventSignatures.set(characterId, updatedAt);
}

/** Test-only helper to clear the shared Realtime hub & managed channel registry between Vitest cases. */
export function resetSharedCharactersRealtimeForTests(): void {
  if (sharedCharactersRegistration) {
    sharedCharactersRegistration.unsubscribe();
    sharedCharactersRegistration = null;
  }
  for (const entry of [...managedRealtimeChannels.values()]) {
    entry.disposed = true;
    teardownManagedChannel(entry);
  }
  managedRealtimeChannels.clear();
  realtimeConnectionListeners.clear();
  sharedCharactersListeners.clear();
  seenCharacterEventSignatures.clear();
  browserOnlineOverride = null;
  lastPublishedRealtimeState = null;
  reconnectInProgress = false;
  lastForceReconnectAt = 0;
}

function subscribeToSharedCharactersTable(listener: SharedCharacterRealtimeListener): () => void {
  if (!supabase || typeof supabase.channel !== 'function') return () => {};

  sharedCharactersListeners.add(listener);

  if (!sharedCharactersRegistration) {
    sharedCharactersRegistration = registerManagedRealtimeChannel(
      'characters-shared-sync',
      (onStatus) => {
        if (!supabase || typeof supabase.channel !== 'function') return null;
        return supabase
          .channel('characters-shared-sync')
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'characters',
            },
            (payload) => {
              if (payload.eventType === 'DELETE') {
                const oldId = (payload.old as { id?: unknown } | null)?.id;
                if (typeof oldId === 'string' && oldId) {
                  seenCharacterEventSignatures.delete(oldId);
                  deleteLocalRecord(oldId);
                  clearCharacterDirty(oldId);
                  for (const sub of sharedCharactersListeners) {
                    sub.onDelete(oldId);
                  }
                }
                return;
              }

              const norm = normalizeRecord(payload.new, true);
              if (!norm) return;

              // Deduplicate duplicate or already-applied `(id, updated_at)` deliveries
              if (seenCharacterEventSignatures.get(norm.id) === norm.updated_at) {
                return;
              }
              markCharacterRealtimeEventSeen(norm.id, norm.updated_at);

              const rawOldCampId = (payload.old as { campaign_id?: unknown } | null)?.campaign_id;
              const oldCampaignId = typeof rawOldCampId === 'string' ? rawOldCampId : null;
              for (const sub of sharedCharactersListeners) {
                sub.onUpsert(norm, { eventType: payload.eventType, oldCampaignId });
              }
            }
          )
          .subscribe(onStatus);
      }
    );
  }

  return () => {
    sharedCharactersListeners.delete(listener);
    if (sharedCharactersListeners.size === 0 && sharedCharactersRegistration) {
      const reg = sharedCharactersRegistration;
      sharedCharactersRegistration = null;
      reg.unsubscribe();
    }
  };
}

export function subscribeToCampaignSync(
  campaignId: string,
  handlers: {
    onUpsert: (record: StoredCharacterRecord) => void;
    onDelete: (characterId: string) => void;
    onVitalsBroadcast: (payload: VitalsBroadcastPayload) => void;
    onCompanionVitalsBroadcast?: (payload: CompanionVitalsBroadcastPayload) => void;
  }
): CampaignSyncHandle {
  const topic = `campaign-sync-${campaignId}`;
  let localBc: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      localBc = new BroadcastChannel(`session-zero:${topic}`);
      localBc.onmessage = (event) => {
        const msg = event.data as { event?: string; payload?: unknown } | Record<string, unknown> | null;
        if (msg && typeof msg === 'object' && 'event' in msg && msg.event === 'companion-vitals-update') {
          const parsedComp = normalizeCompanionVitalsBroadcast(msg.payload, campaignId);
          if (!parsedComp || parsedComp.senderId === CLIENT_SYNC_SENDER_ID) return;
          handlers.onCompanionVitalsBroadcast?.(parsedComp);
          return;
        }
        const rawPayload =
          msg && typeof msg === 'object' && 'event' in msg && msg.event === 'vitals-update'
            ? msg.payload
            : msg;
        const parsed = normalizeVitalsBroadcast(rawPayload);
        if (!parsed || parsed.senderId === CLIENT_SYNC_SENDER_ID) return;
        patchLocalCharacterVitalsCache(parsed);
        handlers.onVitalsBroadcast(parsed);
      };
    } catch {
      localBc = null;
    }
  }

  // Subscribe to the single shared `public.characters` postgres_changes hub (fan-out + dedup)
  const unsubSharedChars = subscribeToSharedCharactersTable({
    onUpsert: (norm, meta) => {
      if (
        norm.campaign_id === campaignId ||
        meta.oldCampaignId === campaignId ||
        meta.eventType === 'UPDATE'
      ) {
        if (norm.campaign_id === campaignId) {
          upsertPreNormalizedLocalRecord(norm);
        }
        handlers.onUpsert(norm);
      }
    },
    onDelete: (deletedId) => {
      handlers.onDelete(deletedId);
    },
  });

  // Dedicated Broadcast-only managed channel for instant sub-50ms vitals & companion vitals sync
  const broadcastReg = registerManagedRealtimeChannel(topic, (onStatus) => {
    if (!supabase || typeof supabase.channel !== 'function') return null;
    return supabase
      .channel(topic, {
        config: {
          broadcast: { self: false, ack: false },
        },
      })
      .on('broadcast', { event: 'vitals-update' }, (msg) => {
        const parsed = normalizeVitalsBroadcast(msg?.payload);
        if (!parsed || parsed.senderId === CLIENT_SYNC_SENDER_ID) return;
        patchLocalCharacterVitalsCache(parsed);
        handlers.onVitalsBroadcast(parsed);
      })
      .on('broadcast', { event: 'companion-vitals-update' }, (msg) => {
        const parsed = normalizeCompanionVitalsBroadcast(msg?.payload, campaignId);
        if (!parsed || parsed.senderId === CLIENT_SYNC_SENDER_ID) return;
        handlers.onCompanionVitalsBroadcast?.(parsed);
      })
      .subscribe(onStatus);
  });

  const broadcastVitals = async (
    payload: Omit<VitalsBroadcastPayload, 'senderId'>
  ): Promise<void> => {
    const fullPayload: VitalsBroadcastPayload = {
      ...payload,
      senderId: CLIENT_SYNC_SENDER_ID,
    };
    if (localBc) {
      try {
        localBc.postMessage({ event: 'vitals-update', payload: fullPayload });
      } catch {
        // ignore closed channel
      }
    }
    const activeChannel = broadcastReg.getChannel();
    if (activeChannel && typeof activeChannel.send === 'function') {
      try {
        await activeChannel.send({
          type: 'broadcast',
          event: 'vitals-update',
          payload: fullPayload,
        });
      } catch (err) {
        console.warn(`[Session Zero] Broadcast vitals-update failed on "${topic}":`, err);
      }
    }
  };

  const broadcastCompanionVitals = async (
    payload: Omit<CompanionVitalsBroadcastPayload, 'senderId'>
  ): Promise<void> => {
    const fullPayload: CompanionVitalsBroadcastPayload = {
      ...payload,
      senderId: CLIENT_SYNC_SENDER_ID,
    };
    if (localBc) {
      try {
        localBc.postMessage({ event: 'companion-vitals-update', payload: fullPayload });
      } catch {
        // ignore closed channel
      }
    }
    const activeChannel = broadcastReg.getChannel();
    if (activeChannel && typeof activeChannel.send === 'function') {
      try {
        await activeChannel.send({
          type: 'broadcast',
          event: 'companion-vitals-update',
          payload: fullPayload,
        });
      } catch (err) {
        console.warn(`[Session Zero] Broadcast companion-vitals-update failed on "${topic}":`, err);
      }
    }
  };

  return {
    broadcastVitals,
    broadcastCompanionVitals,
    unsubscribe: () => {
      unsubSharedChars();
      if (localBc) {
        try {
          localBc.close();
        } catch {
          // ignore
        }
        localBc = null;
      }
      broadcastReg.unsubscribe();
    },
  };
}

/** Subscribe to live Supabase Realtime changes on `public.characters` relevant to `currentUsername`
 *  (owned characters, shared sheets, and incoming/cancelled/accepted/denied ownership transfers).
 *  Shares the single `public.characters` Realtime channel with `subscribeToCampaignSync`. */
export function subscribeToUserCharacters(
  currentUsername: string,
  handlers: {
    onUpsert: (record: StoredCharacterRecord) => void;
    onDelete: (characterId: string) => void;
  }
): () => void {
  const cleanUser = currentUsername.trim();
  if (!cleanUser || !supabase || typeof supabase.channel !== 'function') return () => {};

  return subscribeToSharedCharactersTable({
    onUpsert: (norm, meta) => {
      const relevantNow =
        isCharacterOwner(norm, cleanUser) ||
        isCharacterEditor(norm, cleanUser) ||
        isPendingTransferRecipient(norm, cleanUser);
      if (relevantNow) {
        upsertPreNormalizedLocalRecord(norm);
        handlers.onUpsert(norm);
      } else if (meta.eventType === 'UPDATE') {
        // Always propagate UPDATEs to React state handler so cancelled/accepted/denied transfers
        // and campaign character updates sync immediately without requiring a refresh.
        handlers.onUpsert(norm);
      }
    },
    onDelete: (deletedId) => {
      handlers.onDelete(deletedId);
    },
  });
}
