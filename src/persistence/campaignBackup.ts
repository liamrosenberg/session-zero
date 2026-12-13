import type {
  CampaignRecord,
  CampaignSharedData,
  InitiativeCombatant,
  InitiativeState,
} from '../types/campaign';
import type { CharacterState } from '../types/character';
import { generateCharacterId } from '../data/defaultCharacter';
import { normalizeAllowedSources } from '../data/sources';
import { normalizeCharacterState } from './normalizer';
import {
  createEmptyInitiativeState,
  normalizeCampaignSharedData,
  normalizeInitiativeState,
} from './campaigns';
import type { StoredCharacterRecord } from './storage';

export const CAMPAIGN_BACKUP_FORMAT = 'dnd-campaign-backup' as const;
export const CAMPAIGN_BACKUP_VERSION = 1 as const;
export const MAX_CAMPAIGN_BACKUP_BYTES = 10 * 1024 * 1024; // 10 MB safety limit

export interface CampaignBackupCharacterEntry {
  /** Original character ID from export, used solely to remap initiative links on import */
  sourceId?: string;
  name: string;
  data: CharacterState;
}

export interface CampaignBackupBundle {
  format: typeof CAMPAIGN_BACKUP_FORMAT;
  version: typeof CAMPAIGN_BACKUP_VERSION;
  exportedAt: string;
  campaign: {
    name: string;
    description?: string;
    allowed_sources?: string[] | null;
    shared_data: CampaignSharedData;
    initiative_state?: InitiativeState;
  };
  characters?: CampaignBackupCharacterEntry[];
}

export interface CampaignBackupSummary {
  encounterPresetCount: number;
  sharedNoteCount: number;
  lootCount: number;
  companionCount: number;
  initiativeCombatantCount: number;
  characterCount: number;
}

export interface ParsedCampaignBackup {
  exportedAt: string;
  campaignName: string;
  description?: string;
  allowedSources: string[] | null;
  sharedData: CampaignSharedData;
  initiativeState: InitiativeState;
  /** Raw source linked IDs captured per combatant index (supports both `characterId` and `linkedCharacterId`) */
  rawInitiativeLinks: Array<string | undefined>;
  characters: CampaignBackupCharacterEntry[];
  summary: CampaignBackupSummary;
}

export type ParseCampaignBackupResult =
  | { backup: ParsedCampaignBackup }
  | { error: string };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** Build a portable, sanitized filename: `<sanitized-campaign-name>-backup-YYYY-MM-DD.json` */
export function sanitizeCampaignBackupFilename(name: string, now: Date = new Date()): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-_]+/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 72);
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${slug || 'campaign'}-backup-${year}-${month}-${day}.json`;
}

/** Strip environment-specific ownership, membership, transfer, and DB row metadata from a character snapshot */
function sanitizeCharacterForExport(character: CharacterState): CampaignBackupCharacterEntry {
  const normalized = normalizeCharacterState(character, character.id);
  const cleanName = normalized.name.trim() || 'Unnamed Character';
  const portableData: CharacterState = {
    ...normalized,
    name: cleanName,
    campaignId: null,
    ownerUsername: null,
    editorUsernames: [],
    pendingTransfer: null,
  };
  return {
    sourceId: character.id,
    name: cleanName,
    data: portableData,
  };
}

/**
 * Build a portable versioned campaign backup JSON bundle.
 * Strips environment-specific/sensitive fields (Supabase UIDs, live invite join codes,
 * DM/editor/member usernames, DB timestamps, and pending transfers).
 */
export function buildCampaignBackupBundle(
  campaign: CampaignRecord,
  campaignCharacters: StoredCharacterRecord[] = [],
  options: { includeCharacters?: boolean; description?: string } = {}
): CampaignBackupBundle {
  const includeCharacters = options.includeCharacters ?? true;
  const cleanName = campaign.name.trim() || 'Unnamed Campaign';
  const cleanShared = normalizeCampaignSharedData(campaign.shared_data);
  const cleanInitiative = normalizeInitiativeState(campaign.initiative_state);
  const cleanSources = normalizeAllowedSources(campaign.allowed_sources);

  const bundle: CampaignBackupBundle = {
    format: CAMPAIGN_BACKUP_FORMAT,
    version: CAMPAIGN_BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    campaign: {
      name: cleanName,
      ...(options.description?.trim() ? { description: options.description.trim() } : {}),
      allowed_sources: cleanSources,
      shared_data: cleanShared,
      initiative_state: cleanInitiative,
    },
  };

  if (includeCharacters) {
    const portableCharacters = campaignCharacters
      .filter((rec) => rec && rec.data)
      .map((rec) => sanitizeCharacterForExport(rec.data));
    if (portableCharacters.length > 0) {
      bundle.characters = portableCharacters;
    }
  }

  return bundle;
}

/** Trigger browser download of a formatted `.json` campaign backup file */
export function downloadCampaignBackupJson(
  campaign: CampaignRecord,
  campaignCharacters: StoredCharacterRecord[] = [],
  options: { includeCharacters?: boolean; description?: string } = {}
): { filename: string; bundle: CampaignBackupBundle } {
  const bundle = buildCampaignBackupBundle(campaign, campaignCharacters, options);
  const filename = sanitizeCampaignBackupFilename(bundle.campaign.name);
  const json = JSON.stringify(bundle, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
  return { filename, bundle };
}

function computeBackupSummary(
  sharedData: CampaignSharedData,
  initiativeState: InitiativeState,
  characters: CampaignBackupCharacterEntry[]
): CampaignBackupSummary {
  const handoutCount = sharedData.handouts?.length ?? 0;
  const recapCount = sharedData.recaps?.length ?? 0;
  const hasDmNotes = (sharedData.dmNotes?.trim().length ?? 0) > 0;
  const sharedNoteCount = handoutCount + recapCount + (hasDmNotes ? 1 : 0);

  return {
    encounterPresetCount: sharedData.encounterPresets?.length ?? 0,
    sharedNoteCount,
    lootCount: sharedData.partyStash?.length ?? 0,
    companionCount: sharedData.companions?.length ?? 0,
    initiativeCombatantCount: initiativeState.combatants.length,
    characterCount: characters.length,
  };
}

/**
 * Validate and sanitize a campaign backup JSON string.
 * Returns human-readable validation errors for corrupted, oversized, or unrecognized files.
 */
export function parseCampaignBackupJson(rawText: string): ParseCampaignBackupResult {
  if (!rawText || !rawText.trim()) {
    return { error: 'Import failed: backup file is empty.' };
  }
  if (rawText.length > MAX_CAMPAIGN_BACKUP_BYTES) {
    return { error: 'Import failed: backup file exceeds the 10 MB size limit.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { error: 'Import failed: file does not contain valid JSON.' };
  }

  if (!isPlainObject(parsed)) {
    return { error: 'Import failed: expected a JSON object containing a campaign backup.' };
  }

  if (parsed.format !== CAMPAIGN_BACKUP_FORMAT) {
    return {
      error: `Import failed: unrecognized backup format (expected "${CAMPAIGN_BACKUP_FORMAT}").`,
    };
  }

  if (parsed.version !== CAMPAIGN_BACKUP_VERSION) {
    return {
      error: `Import failed: unsupported backup version "${String(parsed.version)}" (supported: v${CAMPAIGN_BACKUP_VERSION}).`,
    };
  }

  if (!isPlainObject(parsed.campaign)) {
    return { error: 'Import failed: backup is missing a valid "campaign" object.' };
  }

  const rawCamp = parsed.campaign;
  if (typeof rawCamp.name !== 'string' || !rawCamp.name.trim()) {
    return { error: 'Import failed: backup campaign is missing a valid name.' };
  }

  const rawShared = isPlainObject(rawCamp.shared_data) ? rawCamp.shared_data : {};
  const sharedData = normalizeCampaignSharedData(rawShared);

  // Support `initiative_state` on `campaign` (canonical) or embedded inside `shared_data` fallback
  const rawInitCandidate = isPlainObject(rawCamp.initiative_state)
    ? rawCamp.initiative_state
    : isPlainObject(rawShared.initiative_state)
      ? rawShared.initiative_state
      : createEmptyInitiativeState();

  const rawCombatants = Array.isArray(rawInitCandidate.combatants)
    ? rawInitCandidate.combatants
    : [];
  const rawInitiativeLinks: Array<string | undefined> = [];
  for (const item of rawCombatants) {
    if (!isPlainObject(item)) continue;
    const rawLink =
      typeof item.characterId === 'string' && item.characterId.trim()
        ? item.characterId.trim()
        : typeof item.linkedCharacterId === 'string' && item.linkedCharacterId.trim()
          ? item.linkedCharacterId.trim()
          : undefined;
    rawInitiativeLinks.push(rawLink);
  }
  const initiativeState = normalizeInitiativeState(rawInitCandidate);

  const allowedSources = normalizeAllowedSources(rawCamp.allowed_sources);

  const characters: CampaignBackupCharacterEntry[] = [];
  if (Array.isArray(parsed.characters)) {
    for (const rawEntry of parsed.characters) {
      if (!isPlainObject(rawEntry)) continue;
      const rawData = isPlainObject(rawEntry.data) ? rawEntry.data : null;
      if (!rawData) continue;

      const sourceId =
        typeof rawEntry.sourceId === 'string' && rawEntry.sourceId.trim()
          ? rawEntry.sourceId.trim()
          : typeof rawData.id === 'string' && rawData.id.trim()
            ? rawData.id.trim()
            : undefined;
      const fallbackId = sourceId ?? generateCharacterId();
      const normalized = normalizeCharacterState(rawData, fallbackId);
      const resolvedName =
        (typeof rawEntry.name === 'string' && rawEntry.name.trim()) ||
        normalized.name.trim() ||
        'Imported Character';

      characters.push({
        sourceId,
        name: resolvedName,
        data: {
          ...normalized,
          name: resolvedName,
          campaignId: null,
          ownerUsername: null,
          editorUsernames: [],
          pendingTransfer: null,
        },
      });
    }
  }

  const summary = computeBackupSummary(sharedData, initiativeState, characters);

  return {
    backup: {
      exportedAt:
        typeof parsed.exportedAt === 'string' && parsed.exportedAt
          ? parsed.exportedAt
          : new Date().toISOString(),
      campaignName: rawCamp.name.trim(),
      ...(typeof rawCamp.description === 'string' && rawCamp.description.trim()
        ? { description: rawCamp.description.trim() }
        : {}),
      allowedSources,
      sharedData,
      initiativeState,
      rawInitiativeLinks,
      characters,
      summary,
    },
  };
}

function remapInitiativeCombatants(
  initiativeState: InitiativeState,
  rawLinks: Array<string | undefined>,
  idMap: Map<string, string> | null
): InitiativeState {
  const remapped: InitiativeCombatant[] = initiativeState.combatants.map((combatant, idx) => {
    const oldCharId = combatant.characterId ?? rawLinks[idx];
    if (!oldCharId) return combatant;
    const mappedId = idMap?.get(oldCharId);
    if (mappedId) {
      return {
        ...combatant,
        characterId: mappedId,
      };
    }
    // Clear stale/unmatched characterId safely when characters are skipped or absent
    const { characterId: _dropped, ...rest } = combatant;
    return rest;
  });

  return {
    ...initiativeState,
    combatants: remapped,
  };
}

/**
 * Prepare a brand-new campaign + freshly-ID'd characters from a parsed backup.
 * Remaps `characterId` / `linkedCharacterId` references on initiative combatants when
 * bundled characters are included, and clears stale references safely when skipped.
 */
export function prepareImportedCampaign(
  backup: ParsedCampaignBackup,
  options: {
    campaignName?: string;
    currentUsername: string;
    includeCharacters: boolean;
  }
): {
  campaignName: string;
  allowedSources: string[] | null;
  sharedData: CampaignSharedData;
  initiativeState: InitiativeState;
  characters: CharacterState[];
  characterIdMap: Map<string, string>;
} {
  const cleanName = (options.campaignName ?? backup.campaignName).trim() || backup.campaignName;
  const cleanOwner = options.currentUsername.trim() || null;
  const characterIdMap = new Map<string, string>();
  const characters: CharacterState[] = [];

  if (options.includeCharacters) {
    for (const entry of backup.characters) {
      const freshId = generateCharacterId();
      if (entry.sourceId) {
        characterIdMap.set(entry.sourceId, freshId);
      }
      if (entry.data.id) {
        characterIdMap.set(entry.data.id, freshId);
      }
      characters.push({
        ...normalizeCharacterState(entry.data, freshId),
        id: freshId,
        name: entry.name.trim() || entry.data.name || 'Imported Character',
        campaignId: null,
        ownerUsername: cleanOwner,
        editorUsernames: [],
        pendingTransfer: null,
      });
    }
  }

  const remappedInitiative = remapInitiativeCombatants(
    backup.initiativeState,
    backup.rawInitiativeLinks,
    options.includeCharacters ? characterIdMap : null
  );

  return {
    campaignName: cleanName,
    allowedSources: backup.allowedSources,
    sharedData: normalizeCampaignSharedData(backup.sharedData),
    initiativeState: remappedInitiative,
    characters,
    characterIdMap,
  };
}

/**
 * Prepare sanitized `shared_data` & `initiative_state` for restoring into an existing campaign.
 * Preserves existing player membership/ownership and clears any combatant `characterId` that
 * does not match a character currently belonging to the target campaign.
 */
export function prepareRestoredSharedData(
  backup: ParsedCampaignBackup,
  existingCampaignCharacters: StoredCharacterRecord[]
): {
  sharedData: CampaignSharedData;
  initiativeState: InitiativeState;
} {
  const existingIdSet = new Map<string, string>();
  for (const rec of existingCampaignCharacters) {
    if (rec.id) existingIdSet.set(rec.id, rec.id);
  }
  const safeInitiative = remapInitiativeCombatants(
    backup.initiativeState,
    backup.rawInitiativeLinks,
    existingIdSet
  );
  return {
    sharedData: normalizeCampaignSharedData(backup.sharedData),
    initiativeState: safeInitiative,
  };
}
