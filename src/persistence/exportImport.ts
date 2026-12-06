import type { CharacterState } from '../types/character';
import { generateCharacterId } from '../data/defaultCharacter';
import { normalizeCharacterState } from './normalizer';
import { normalizeCampaignId } from './storage';

export const CHARACTER_EXPORT_FORMAT = 'dnd5e-sheet-v1' as const;
export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB safety limit (B6)

export interface CharacterExportEnvelope {
  format: typeof CHARACTER_EXPORT_FORMAT;
  exportedAt: string;
  name: string;
  data: CharacterState;
}

const CHARACTER_SHAPE_KEYS = [
  'baseAbilities',
  'classes',
  'classId',
  'ruleset',
  'speciesId',
  'inventory',
  'choices',
  'hpMethod',
  'armorId',
] as const;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** Sanitize a character name into a safe `.json` download filename (e.g. `aelindra-vance.json`) */
export function sanitizeCharacterFilename(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-_]+/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);

  return `${slug || 'character'}.json`;
}

/** Build the standard versioned JSON export envelope */
export function buildCharacterExportPayload(
  character: CharacterState
): CharacterExportEnvelope {
  const normalized = normalizeCharacterState(character, character.id);
  const cleanName = normalized.name.trim() || 'Unnamed Character';
  return {
    format: CHARACTER_EXPORT_FORMAT,
    exportedAt: new Date().toISOString(),
    name: cleanName,
    data: {
      ...normalized,
      name: cleanName,
    },
  };
}

/** Trigger browser download of a formatted `.json` character file and return its filename */
export function downloadCharacterJson(character: CharacterState): string {
  const payload = buildCharacterExportPayload(character);
  const filename = sanitizeCharacterFilename(payload.name);
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
  return filename;
}

export type ParseImportResult =
  | { character: CharacterState }
  | { error: string };

/**
 * Parse and validate an imported JSON character file.
 * Supports both wrapped `{ format, exportedAt, name, data }` exports and raw `CharacterState` objects.
 * Runs through `normalizeCharacterState`, assigns a fresh UUID, sets owner to `currentUsername`,
 * resets `editorUsernames` to `[]`, and assigns `campaignId` from the import context.
 */
export function parseImportedCharacterJson(
  rawText: string,
  options: {
    currentUsername: string;
    campaignId: string | null;
  }
): ParseImportResult {
  if (!rawText || !rawText.trim()) {
    return { error: 'Import failed: file is empty.' };
  }
  if (rawText.length > MAX_IMPORT_FILE_BYTES) {
    return { error: 'Import failed: file exceeds the 5 MB size limit.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { error: 'Import failed: file does not contain valid JSON.' };
  }

  if (!isPlainObject(parsed)) {
    return { error: 'Import failed: expected a JSON object containing character data.' };
  }

  let rawCharacter: Record<string, unknown>;
  let envelopeName: string | null = null;

  if ('data' in parsed) {
    if (!isPlainObject(parsed.data)) {
      return {
        error: 'Import failed: export envelope has an invalid or missing "data" object.',
      };
    }
    if (
      'format' in parsed &&
      parsed.format !== undefined &&
      typeof parsed.format !== 'string'
    ) {
      return { error: 'Import failed: invalid export format field.' };
    }
    rawCharacter = parsed.data;
    if (typeof parsed.name === 'string' && parsed.name.trim()) {
      envelopeName = parsed.name.trim();
    }
  } else {
    rawCharacter = parsed;
  }

  const hasRecognizableCharacterKey = CHARACTER_SHAPE_KEYS.some(
    (key) => key in rawCharacter
  );
  if (!hasRecognizableCharacterKey) {
    return {
      error:
        'Import failed: JSON does not look like a D&D 5e character sheet (missing classes, abilities, or ruleset).',
    };
  }

  const freshId = generateCharacterId();
  const normalized = normalizeCharacterState(rawCharacter, freshId);

  const rawName =
    typeof rawCharacter.name === 'string' && rawCharacter.name.trim()
      ? rawCharacter.name.trim()
      : null;
  const resolvedName = rawName ?? envelopeName ?? normalized.name ?? 'Imported Character';
  const cleanOwner = options.currentUsername.trim() || null;
  const targetCampaignId = normalizeCampaignId(options.campaignId);

  const imported: CharacterState = {
    ...normalized,
    id: freshId,
    name: resolvedName,
    ownerUsername: cleanOwner,
    editorUsernames: [],
    pendingTransfer: null,
    campaignId: targetCampaignId,
  };

  return { character: imported };
}
