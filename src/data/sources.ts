import type { CompendiumData, Ruleset } from '../types/compendium';

/** Friendly titles for common 5etools / D&D 5e sourcebook codes */
export const SOURCE_BOOK_LABELS: Record<string, string> = {
  XPHB: "Player's Handbook (2024)",
  XDMG: "Dungeon Master's Guide (2024)",
  XMM: 'Monster Manual (2024)',
  PHB: "Player's Handbook (2014)",
  DMG: "Dungeon Master's Guide (2014)",
  MM: 'Monster Manual (2014)',
  XGE: "Xanathar's Guide to Everything",
  TCE: "Tasha's Cauldron of Everything",
  MPMM: 'Mordenkainen Presents: Monsters of the Multiverse',
  FTD: "Fizban's Treasury of Dragons",
  EGW: "Explorer's Guide to Wildemount",
  SCC: 'Strixhaven: A Curriculum of Chaos',
  BMT: 'The Book of Many Things',
  BGG: 'Bigby Presents: Glory of the Giants',
  ERLW: 'Eberron: Rising from the Last War',
  SCAG: "Sword Coast Adventurer's Guide",
  VRGR: "Van Richten's Guide to Ravenloft",
  MOT: 'Mythic Odysseys of Theros',
  GGR: "Guildmasters' Guide to Ravnica",
  AAG: "Astral Adventurer's Guide",
  AI: 'Acquisitions Incorporated',
  VGM: "Volo's Guide to Monsters",
  MTF: "Mordenkainen's Tome of Foes",
  TDCSR: "Tal'Dorei Campaign Setting Reborn",
  SATO: 'Sigil and the Outlands',
  PSZ: 'Plane Shift: Zendikar',
  FRAiF: 'Forgotten Realms: Adventures in Faerun',
  FRHoF: 'Forgotten Realms: Heroes of Faerun',
  EFA: 'Eberron: Forge of the Artificer',
  RHW: "Ravenloft: The Horrors Within",
  AU: 'Arcana Unearthed',
  PL: 'Psion & Psionics Playtest',
  ABH: "Astarion's Book of Hungers",
  LFL: 'Lorwyn: First Light',
  DSotDQ: 'Dragonlance: Shadow of the Dragon Queen',
  BAM: "Boo's Astral Menagerie",
  MPP: "Morte's Planar Parade",
  EEPC: "Elemental Evil Player's Companion",
  WBtW: 'The Wild Beyond the Witchlight',
  SRD: 'System Reference Document (2014)',
  SRD52: 'System Reference Document (2024)',
};

const dynamicSourceLabels: Record<string, string> = {};
const dynamicSourceLabelsUpper: Record<string, string> = {};

/** Register source labels emitted by the ingestion pipeline in manifest.json */
export function registerManifestSourceLabels(labels?: Record<string, string> | null): void {
  if (!labels) return;
  for (const [code, label] of Object.entries(labels)) {
    const trimmedCode = code.trim();
    const trimmedLabel = label.trim();
    if (!trimmedCode || !trimmedLabel) continue;
    dynamicSourceLabels[trimmedCode] = trimmedLabel;
    dynamicSourceLabelsUpper[trimmedCode.toUpperCase()] = trimmedLabel;
  }
}

const SOURCE_PRIORITY = [
  'XPHB',
  'PHB',
  'XDMG',
  'DMG',
  'XMM',
  'MM',
  'XGE',
  'TCE',
  'MPMM',
  'FTD',
  'BGG',
  'BMT',
  'EGW',
  'SCC',
  'ERLW',
  'SCAG',
  'VRGR',
  'MOT',
  'GGR',
  'AAG',
  'AI',
  'VGM',
  'MTF',
];

export function getSourceLabel(code: string): string {
  const upper = code.toUpperCase();
  return (
    SOURCE_BOOK_LABELS[code] ??
    SOURCE_BOOK_LABELS[upper] ??
    dynamicSourceLabels[code] ??
    dynamicSourceLabelsUpper[upper] ??
    code
  );
}

/** Official 2024-edition sourcebook codes (kept in sync with scripts/ingest.ts SOURCES_2024) */
export const SOURCES_2024_CODES = [
  'XPHB',
  'XDMG',
  'XMM',
  'XScreen',
  'FreeRules2024',
  'FRAiF',
  'FRHoF',
  'EFA',
  'LFL',
  'ABH',
  'RHW',
  'AU',
  'PL',
] as const;

const SOURCES_2024_UPPER_SET = new Set(SOURCES_2024_CODES.map((s) => s.toUpperCase()));

export function getCoreSourcesForRuleset(ruleset: Ruleset): string[] {
  return ruleset === '2024' ? ['XPHB', 'XDMG', 'XMM'] : ['PHB', 'DMG', 'MM'];
}

/**
 * Returns every sourcebook code from `availableSources` belonging to the requested edition:
 * - `2024`: all 2024-edition sourcebooks (matching `manifest.sources2024` / `SOURCES_2024_CODES`)
 * - `2014`: all 2014-edition sourcebooks (excluding 2024-only sources)
 */
export function getEditionSources(
  availableSources: string[],
  edition: Ruleset,
  manifestSources2024?: string[] | null
): string[] {
  const set2024 =
    manifestSources2024 && manifestSources2024.length > 0
      ? new Set(manifestSources2024.map((s) => s.trim().toUpperCase()))
      : SOURCES_2024_UPPER_SET;
  return availableSources.filter((code) => {
    const is2024 = set2024.has(code.trim().toUpperCase());
    return edition === '2024' ? is2024 : !is2024;
  });
}

const rulesetSelectionCache = new WeakMap<
  readonly object[],
  Partial<Record<Ruleset, readonly unknown[]>>
>();

/**
 * Filter a compendium list for the active ruleset:
 * - In `2014` mode: returns `edition === '2014'` entries.
 * - In `2024` mode: returns all `edition === '2024'` entries PLUS any `edition === '2014'`
 *   entries whose case-insensitive name does NOT already have a `2024` reprint (so the 2024
 *   version always wins when both exist, matching Subclasses and Magic Items).
 * Unfiltered (`!allowedSourceSet`) results are cached per `(entries, ruleset)` via `WeakMap`.
 */
export function selectEntriesForRuleset<
  T extends { name: string; edition: Ruleset; source: string }
>(
  entries: T[],
  ruleset: Ruleset,
  allowedSourceSet?: Set<string> | null
): T[] {
  if (!allowedSourceSet) {
    let byRuleset = rulesetSelectionCache.get(entries);
    const cached = byRuleset?.[ruleset];
    if (cached) return cached as T[];

    let computed: T[];
    if (ruleset !== '2024') {
      computed = entries.filter((e) => e.edition === ruleset);
    } else {
      const has2024ByName = new Set<string>();
      const out2024: T[] = [];
      for (const e of entries) {
        if (e.edition !== '2024') continue;
        has2024ByName.add(e.name.trim().toLowerCase());
        out2024.push(e);
      }
      const outLegacy: T[] = [];
      for (const e of entries) {
        if (e.edition !== '2014') continue;
        if (has2024ByName.has(e.name.trim().toLowerCase())) continue;
        outLegacy.push(e);
      }
      computed = [...out2024, ...outLegacy];
    }

    if (!byRuleset) {
      byRuleset = {};
      rulesetSelectionCache.set(entries, byRuleset);
    }
    byRuleset[ruleset] = computed;
    return computed;
  }

  if (ruleset !== '2024') {
    return entries.filter(
      (e) =>
        e.edition === ruleset &&
        isSourceAllowed(e.source, allowedSourceSet)
    );
  }
  const has2024ByName = new Set<string>();
  const out2024: T[] = [];
  for (const e of entries) {
    if (e.edition !== '2024') continue;
    if (!isSourceAllowed(e.source, allowedSourceSet)) continue;
    has2024ByName.add(e.name.trim().toLowerCase());
    out2024.push(e);
  }
  const outLegacy: T[] = [];
  for (const e of entries) {
    if (e.edition !== '2014') continue;
    if (!isSourceAllowed(e.source, allowedSourceSet)) continue;
    if (has2024ByName.has(e.name.trim().toLowerCase())) continue;
    outLegacy.push(e);
  }
  return [...out2024, ...outLegacy];
}

/** Normalize an optional allowed_sources array (null/undefined = all sources allowed) */
export function normalizeAllowedSources(raw: unknown): string[] | null {
  if (raw === null || raw === undefined) return null;
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const cleaned = item.trim();
    if (!cleaned) continue;
    const key = cleaned.toUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
  }
  return out;
}

/** Collect every distinct sourcebook code present in the loaded compendium */
export function collectAvailableSources(compendium: CompendiumData): string[] {
  const byUpper = new Map<string, string>();
  const add = (src?: string | null) => {
    if (!src || typeof src !== 'string') return;
    const trimmed = src.trim();
    if (!trimmed) return;
    const upper = trimmed.toUpperCase();
    if (!byUpper.has(upper)) byUpper.set(upper, trimmed);
  };

  for (const c of compendium.classes) {
    add(c.source);
    for (const sc of c.subclasses) add(sc.source);
  }
  for (const r of compendium.races) {
    add(r.source);
    for (const so of r.subOptions ?? []) add(so.source);
  }
  for (const b of compendium.backgrounds) add(b.source);
  for (const f of compendium.feats) add(f.source);
  for (const sp of compendium.spells) add(sp.source);
  for (const opt of compendium.optionalFeatures ?? []) add(opt.source);
  for (const it of compendium.items) add(it.source);
  // Always expose core Monster Manuals & monster-only sourcebooks in Campaign Sources (loaded lazily on demand)
  add('XMM');
  add('MM');
  for (const src of compendium.manifest?.monsterSources ?? []) {
    add(src);
  }

  const priorityIndex = new Map(SOURCE_PRIORITY.map((code, idx) => [code.toUpperCase(), idx]));
  return [...byUpper.values()].sort((a, b) => {
    const pa = priorityIndex.get(a.toUpperCase()) ?? 999;
    const pb = priorityIndex.get(b.toUpperCase()) ?? 999;
    if (pa !== pb) return pa - pb;
    return a.localeCompare(b);
  });
}

/** Resolve the effective allowed sourcebook set given optional campaign restrictions + personal filter */
export function resolveEffectiveSourceSet(
  availableSources: string[],
  campaignAllowedSources: string[] | null | undefined,
  personalSelectedSources: string[] | null
): {
  effectiveSet: Set<string>;
  permittedSources: string[];
  permittedUpperSet: Set<string>;
  isCampaignRestricted: boolean;
  isPersonallyFiltered: boolean;
} {
  const normalizedCampaign = normalizeAllowedSources(campaignAllowedSources);
  const isCampaignRestricted = normalizedCampaign !== null;

  const campaignUpperSet = isCampaignRestricted
    ? new Set(normalizedCampaign.map((s) => s.toUpperCase()))
    : null;

  const permittedSources = campaignUpperSet
    ? availableSources.filter((s) => campaignUpperSet.has(s.toUpperCase()))
    : availableSources;

  const permittedUpperSet = new Set(permittedSources.map((s) => s.toUpperCase()));
  // Also preserve explicit campaign codes even if not present in current compendium
  if (campaignUpperSet) {
    for (const code of campaignUpperSet) permittedUpperSet.add(code);
  }

  let effectiveSet: Set<string>;
  let isPersonallyFiltered = false;

  if (personalSelectedSources !== null) {
    const personalUpper = new Set(personalSelectedSources.map((s) => s.trim().toUpperCase()));
    effectiveSet = new Set<string>();
    for (const code of personalUpper) {
      if (!isCampaignRestricted || permittedUpperSet.has(code)) {
        effectiveSet.add(code);
      }
    }
    isPersonallyFiltered = effectiveSet.size < permittedSources.length;
  } else {
    effectiveSet = new Set(permittedUpperSet);
  }

  return {
    effectiveSet,
    permittedSources,
    permittedUpperSet,
    isCampaignRestricted,
    isPersonallyFiltered,
  };
}

/** True if a compendium entry's source is permitted by the effective source set */
export function isSourceAllowed(
  source: string | null | undefined,
  effectiveUpperSet: Set<string>
): boolean {
  if (!source || !source.trim()) return true;
  return effectiveUpperSet.has(source.trim().toUpperCase());
}

/**
 * Build the effective uppercase bestiary source allowlist from a campaign's `allowed_sources`.
 * Automatically expands core Player's Handbooks to their matching Monster Manuals (`XPHB` -> `XMM`, `PHB` -> `MM`).
 * Returns `null` when all sources are allowed.
 */
export function buildBestiarySourceSet(
  allowedSources: string[] | null | undefined
): Set<string> | null {
  const norm = normalizeAllowedSources(allowedSources);
  if (!norm) return null;
  const set = new Set(norm.map((s) => s.toUpperCase()));
  if (set.has('XPHB')) set.add('XMM');
  if (set.has('PHB')) set.add('MM');
  return set;
}
