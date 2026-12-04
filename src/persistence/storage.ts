import type { CharacterState } from '../types/character';
import { isSupabaseConfigured, supabase } from './supabaseClient';

const LOCAL_STORAGE_KEY = 'session-zero.characters.v1';

export interface StoredCharacterRecord {
  id: string;
  name: string;
  data: CharacterState;
  updated_at: string;
}

export type StorageBackendMode = 'supabase' | 'local';

export function getStorageMode(): StorageBackendMode {
  return isSupabaseConfigured && supabase ? 'supabase' : 'local';
}

function readLocalRecords(): StoredCharacterRecord[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((r) => r && typeof r.id === 'string' && r.data && typeof r.data === 'object')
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
  const record: StoredCharacterRecord = {
    id: character.id,
    name: character.name.trim() || 'Unnamed Character',
    data: character,
    updated_at: now,
  };
  const existing = readLocalRecords().filter((r) => r.id !== character.id);
  writeLocalRecords([record, ...existing]);
  return record;
}

function deleteLocalRecord(id: string): void {
  const remaining = readLocalRecords().filter((r) => r.id !== id);
  writeLocalRecords(remaining);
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
      .select('id, name, data, updated_at')
      .order('updated_at', { ascending: false });

    if (!error && Array.isArray(data)) {
      const records = data as StoredCharacterRecord[];
      // Mirror to localStorage for local-first resilience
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
export async function saveCharacter(character: CharacterState): Promise<{
  record: StoredCharacterRecord;
  backend: StorageBackendMode;
  warning?: string;
}> {
  const cleanName = character.name.trim() || 'Unnamed Character';
  const normalized: CharacterState = { ...character, name: cleanName };
  const localRecord = upsertLocalRecord(normalized);

  if (supabase) {
    const payload = {
      id: normalized.id,
      name: cleanName,
      data: normalized,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('characters')
      .upsert(payload, { onConflict: 'id' })
      .select('id, name, data, updated_at')
      .single();

    if (!error && data) {
      const saved = data as StoredCharacterRecord;
      upsertLocalRecord(saved.data);
      return { record: saved, backend: 'supabase' };
    }

    return {
      record: localRecord,
      backend: 'local',
      warning: `Supabase save failed (${error?.message ?? 'unknown error'}). Saved locally instead.`,
    };
  }

  return { record: localRecord, backend: 'local' };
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
