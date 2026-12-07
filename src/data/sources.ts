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
  SRD: 'System Reference Document (2014)',
  SRD52: 'System Reference Document (2024)',
};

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
  return SOURCE_BOOK_LABELS[code] ?? SOURCE_BOOK_LABELS[code.toUpperCase()] ?? code;
}

export function getCoreSourcesForRuleset(ruleset: Ruleset): string[] {
  return ruleset === '2024' ? ['XPHB', 'XDMG', 'XMM'] : ['PHB', 'DMG', 'MM'];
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
  // Always expose core Monster Manuals in the Campaign Sources selector (loaded lazily on demand)
  add('XMM');
  add('MM');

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
