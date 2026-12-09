import type {
  CompendiumBackground,
  CompendiumClass,
  CompendiumFeat,
  CompendiumRace,
  CompendiumSubclass,
  LanguageChoiceSpec,
  Ruleset,
  SpeciesSubOption,
} from '../types/compendium';
import type { ChoiceOption, ChoiceSlot } from '../types/character';

/** 2024 (5.5e) Standard Languages */
export const LANGUAGES_2024_STANDARD = [
  'Common',
  'Common Sign Language',
  'Draconic',
  'Dwarvish',
  'Elvish',
  'Giant',
  'Gnomish',
  'Goblin',
  'Halfling',
  'Orc',
] as const;

/** 2024 (5.5e) Rare Languages */
export const LANGUAGES_2024_RARE = [
  'Abyssal',
  'Celestial',
  'Deep Speech',
  'Druidic',
  'Infernal',
  'Primordial',
  'Sylvan',
  "Thieves' Cant",
  'Undercommon',
] as const;

/** 2014 (5e) Standard Languages */
export const LANGUAGES_2014_STANDARD = [
  'Common',
  'Dwarvish',
  'Elvish',
  'Giant',
  'Gnomish',
  'Goblin',
  'Halfling',
  'Orc',
] as const;

/** 2014 (5e) Exotic Languages */
export const LANGUAGES_2014_EXOTIC = [
  'Abyssal',
  'Celestial',
  'Draconic',
  'Deep Speech',
  'Infernal',
  'Primordial',
  'Sylvan',
  'Undercommon',
] as const;

/** 2014 (5e) Class-Secret Languages */
export const LANGUAGES_2014_SECRET = ['Druidic', "Thieves' Cant"] as const;

const CANONICAL_LANGUAGE_MAP: Record<string, string> = {
  common: 'Common',
  'common sign language': 'Common Sign Language',
  draconic: 'Draconic',
  dwarvish: 'Dwarvish',
  elvish: 'Elvish',
  giant: 'Giant',
  gnomish: 'Gnomish',
  goblin: 'Goblin',
  halfling: 'Halfling',
  orc: 'Orc',
  abyssal: 'Abyssal',
  celestial: 'Celestial',
  'deep speech': 'Deep Speech',
  druidic: 'Druidic',
  infernal: 'Infernal',
  primordial: 'Primordial',
  sylvan: 'Sylvan',
  "thieves' cant": "Thieves' Cant",
  'thieves cant': "Thieves' Cant",
  "thieves\u2019 cant": "Thieves' Cant",
  undercommon: 'Undercommon',
  aquan: 'Aquan',
  auran: 'Auran',
  ignan: 'Ignan',
  terran: 'Terran',
};

const PLACEHOLDER_LANGUAGE_RE =
  /^(?:any\s+\d+\s+languages?|choose\s+\d+|other|\+\d+\s+chosen\s+languages?)/i;

/** Canonicalize a language name (handles casing & smart quotes). */
export function normalizeLanguageName(raw: string): string {
  const cleaned = raw.trim().replace(/\u2019/g, "'");
  if (!cleaned) return '';
  const hit = CANONICAL_LANGUAGE_MAP[cleaned.toLowerCase()];
  if (hit) return hit;
  return cleaned;
}

/** True for legacy placeholder strings like "Any 1 language" or "Choose 1". */
export function isPlaceholderLanguageString(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  return PLACEHOLDER_LANGUAGE_RE.test(trimmed);
}

/** Deduplicate case-insensitively and sort alphabetically. */
export function sortAndDedupeLanguages(langs: Iterable<string>): string[] {
  const byLower = new Map<string, string>();
  for (const raw of langs) {
    if (typeof raw !== 'string') continue;
    const normalized = normalizeLanguageName(raw);
    if (!normalized || isPlaceholderLanguageString(normalized)) continue;
    const key = normalized.toLowerCase();
    if (!byLower.has(key)) {
      byLower.set(key, normalized);
    }
  }
  return [...byLower.values()].sort((a, b) => a.localeCompare(b));
}

export interface EditionLanguageTables {
  standard: readonly string[];
  secondary: readonly string[];
  secondaryLabel: 'Rare' | 'Exotic';
  allSelectable: string[];
}

export function getLanguageTables(ruleset: Ruleset): EditionLanguageTables {
  if (ruleset === '2024') {
    return {
      standard: LANGUAGES_2024_STANDARD,
      secondary: LANGUAGES_2024_RARE,
      secondaryLabel: 'Rare',
      allSelectable: [...LANGUAGES_2024_STANDARD, ...LANGUAGES_2024_RARE],
    };
  }
  return {
    standard: LANGUAGES_2014_STANDARD,
    secondary: [...LANGUAGES_2014_EXOTIC, ...LANGUAGES_2014_SECRET],
    secondaryLabel: 'Exotic',
    allSelectable: [...LANGUAGES_2014_STANDARD, ...LANGUAGES_2014_EXOTIC, ...LANGUAGES_2014_SECRET],
  };
}

export function getLanguageGroup(language: string, ruleset: Ruleset): 'Standard' | 'Rare' | 'Exotic' {
  const tables = getLanguageTables(ruleset);
  const lower = normalizeLanguageName(language).toLowerCase();
  if (tables.standard.some((l) => l.toLowerCase() === lower)) {
    return 'Standard';
  }
  return tables.secondaryLabel;
}

export interface LanguageSlotSpec {
  id: string;
  title: string;
  sourceLabel: string;
  unlockLevel: number;
  maxSelections: number;
  /**
   * - `standard-with-rare-toggle`: Standard list shown by default, Rare/Exotic toggleable (2024 starting languages)
   * - `standard`: Standard list + Exotic/Rare secondary group visible (or standard-only when strict)
   * - `any`: Both Standard and Rare/Exotic groups visible
   * - `restricted`: Explicit `from` list from 5etools `choose.from`
   */
  pool: 'standard-with-rare-toggle' | 'standard' | 'any' | 'restricted';
  from?: string[];
  excludeCommon?: boolean;
  reminderNote?: string;
}

export interface LanguageGrantSummary {
  fixedLanguages: string[];
  choiceSpecs: LanguageSlotSpec[];
}

export interface CollectLanguageGrantsInput {
  ruleset: Ruleset;
  species: CompendiumRace | null;
  subOption: SpeciesSubOption | null;
  background: CompendiumBackground | null;
  resolvedClasses: Array<{
    cls: CompendiumClass;
    subclass: CompendiumSubclass | null;
    level: number;
    subclassUnlocked: boolean;
  }>;
  activeFeats: CompendiumFeat[];
}

function appendChoiceSpecsFromSource(
  target: LanguageSlotSpec[],
  specs: LanguageChoiceSpec[] | undefined,
  baseId: string,
  titlePrefix: string,
  sourceLabel: string,
  unlockLevel: number
) {
  if (!specs || specs.length === 0) return;
  specs.forEach((spec, idx) => {
    const count = Math.max(1, Math.floor(spec.choose || 1));
    const slotId = specs.length === 1 ? baseId : `${baseId}-${idx + 1}`;
    const hasRestricted = Array.isArray(spec.from) && spec.from.length > 0;
    const pool: LanguageSlotSpec['pool'] = hasRestricted
      ? 'restricted'
      : spec.pool === 'standard'
        ? 'standard'
        : 'any';
    target.push({
      id: slotId,
      title: `${titlePrefix} (Choose ${count})`,
      sourceLabel,
      unlockLevel,
      maxSelections: count,
      pool,
      ...(hasRestricted ? { from: spec.from } : {}),
    });
  });
}

/**
 * Compute all fixed language grants and interactive language choice slots
 * according to 2024 (5.5e) or 2014 (5e) rules.
 */
export function collectLanguageGrants(input: CollectLanguageGrantsInput): LanguageGrantSummary {
  const { ruleset, species, subOption, background, resolvedClasses, activeFeats } = input;
  const fixed: string[] = [];
  const choiceSpecs: LanguageSlotSpec[] = [];

  if (ruleset === '2024') {
    // 2024 (5.5e) Rules:
    // - Ignore species & background languages (even for backward-compatible 2014 species/backgrounds)
    // - Always grant Common + 2 Starting Standard Languages (with optional DM Rare toggle)
    fixed.push('Common');
    choiceSpecs.push({
      id: 'languages-starting-2024',
      title: 'Starting Languages (Choose 2)',
      sourceLabel: '2024 Core Rules',
      unlockLevel: 1,
      maxSelections: 2,
      pool: 'standard-with-rare-toggle',
      excludeCommon: true,
      reminderNote:
        '2024 Core Rules grant Common plus two Standard languages (toggle Rare languages below if permitted by your DM).',
    });
  } else {
    // 2014 (5e) Rules:
    // 1. Species & Subrace languages
    const speciesFixed = subOption?.replacesLanguages
      ? subOption.languages ?? []
      : [...(species?.languages ?? []), ...(subOption?.languages ?? [])];
    const cleanSpeciesFixed = speciesFixed
      .map(normalizeLanguageName)
      .filter((l) => l && !isPlaceholderLanguageString(l));

    if (cleanSpeciesFixed.length > 0) {
      fixed.push(...cleanSpeciesFixed);
    } else {
      fixed.push('Common');
    }

    const speciesChoices = subOption?.replacesLanguages
      ? subOption.languageChoices ?? []
      : [...(species?.languageChoices ?? []), ...(subOption?.languageChoices ?? [])];

    // Fallback: if a legacy custom/cached race still has placeholder strings like "Any 1 language"
    // without structured `languageChoices`, synthesize a choice spec so nothing breaks.
    const effectiveSpeciesChoices: LanguageChoiceSpec[] = [...speciesChoices];
    if (effectiveSpeciesChoices.length === 0) {
      for (const raw of speciesFixed) {
        const anyMatch = raw.match(/any\s+(\d+)\s+language/i);
        const chooseMatch = raw.match(/choose\s+(\d+)/i);
        if (anyMatch) {
          effectiveSpeciesChoices.push({ choose: Number(anyMatch[1]) || 1, pool: 'any' });
        } else if (chooseMatch) {
          effectiveSpeciesChoices.push({ choose: Number(chooseMatch[1]) || 1, pool: 'any' });
        }
      }
    }

    if (species) {
      const speciesSourceLabel = `${species.name}${subOption ? ` — ${subOption.name}` : ''}`;
      appendChoiceSpecsFromSource(
        choiceSpecs,
        effectiveSpeciesChoices,
        'languages-species',
        `${species.name} Language`,
        speciesSourceLabel,
        1
      );
    }

    // 2. Background fixed & choice languages
    if (background) {
      for (const lang of background.languages ?? []) {
        const clean = normalizeLanguageName(lang);
        if (clean && !isPlaceholderLanguageString(clean)) {
          fixed.push(clean);
        }
      }
      appendChoiceSpecsFromSource(
        choiceSpecs,
        background.languageChoices,
        'languages-background',
        `${background.name} Language`,
        `${background.name} Background`,
        1
      );
    }
  }

  // Class & Subclass language grants (both 2014 & 2024)
  for (const entry of resolvedClasses) {
    const clsLower = entry.cls.name.trim().toLowerCase();
    const subKey = `${entry.subclass?.id ?? ''} ${entry.subclass?.name ?? ''}`.toLowerCase();

    if (clsLower === 'druid' && entry.level >= 1) {
      fixed.push('Druidic');
    }

    if (clsLower === 'rogue' && entry.level >= 1) {
      fixed.push("Thieves' Cant");
      if (ruleset === '2024') {
        choiceSpecs.push({
          id: `languages-rogue-thieves-cant-${entry.cls.id}`,
          title: "Thieves' Cant — Bonus Language (Choose 1)",
          sourceLabel: `${entry.cls.name} Lv 1`,
          unlockLevel: 1,
          maxSelections: 1,
          pool: 'any',
        });
      }
    }

    if (clsLower === 'ranger' && ruleset === '2024' && entry.level >= 2) {
      choiceSpecs.push({
        id: `languages-ranger-deft-explorer-${entry.cls.id}`,
        title: 'Deft Explorer — Bonus Languages (Choose 2)',
        sourceLabel: `${entry.cls.name} Lv 2`,
        unlockLevel: 2,
        maxSelections: 2,
        pool: 'any',
      });
    }

    if (entry.subclassUnlocked && entry.subclass) {
      if (clsLower === 'bard' && /\bmoon\b/i.test(subKey)) {
        fixed.push('Druidic');
      }
      if (clsLower === 'cleric' && /\bknowledge\b/i.test(subKey)) {
        choiceSpecs.push({
          id: `languages-knowledge-cleric-${entry.cls.id}`,
          title: 'Blessings of Knowledge — Languages (Choose 2)',
          sourceLabel: `${entry.subclass.name}`,
          unlockLevel: entry.cls.subclassLevel,
          maxSelections: 2,
          pool: 'any',
        });
      }
      if (clsLower === 'rogue' && /\bmastermind\b/i.test(subKey)) {
        choiceSpecs.push({
          id: `languages-mastermind-rogue-${entry.cls.id}`,
          title: 'Master of Intrigue — Languages (Choose 2)',
          sourceLabel: `${entry.subclass.name}`,
          unlockLevel: entry.cls.subclassLevel,
          maxSelections: 2,
          pool: 'any',
        });
      }
      if (clsLower === 'sorcerer' && /\bdraconic\b/i.test(subKey) && entry.subclass.edition === '2014') {
        fixed.push('Draconic');
      }
      if (clsLower === 'sorcerer' && /\bstorm\b/i.test(subKey)) {
        fixed.push('Primordial');
      }
      if (clsLower === 'fighter' && /\brune[\s-]?knight\b/i.test(subKey)) {
        fixed.push('Giant');
      }
      if (clsLower === 'ranger' && /\bdrakewarden\b/i.test(subKey)) {
        fixed.push('Draconic');
      }
    }
  }

  // Feat language grants (Linguist +3, Prodigy +1, Fey Teleportation -> Sylvan, Harper Agent -> Thieves' Cant, etc.)
  const seenFeatIds = new Set<string>();
  for (const feat of activeFeats) {
    if (seenFeatIds.has(feat.id)) continue;
    seenFeatIds.add(feat.id);

    for (const lang of feat.languages ?? []) {
      const clean = normalizeLanguageName(lang);
      if (clean && !isPlaceholderLanguageString(clean)) {
        fixed.push(clean);
      }
    }

    if (feat.languageChoices && feat.languageChoices.length > 0) {
      appendChoiceSpecsFromSource(
        choiceSpecs,
        feat.languageChoices,
        `languages-feat-${feat.id}`,
        `${feat.name} — Languages`,
        `${feat.name} Feat`,
        1
      );
    } else if (/^linguist$/i.test(feat.name.trim())) {
      // Defensive fallback if feat fixture omits structured languageChoices
      choiceSpecs.push({
        id: `languages-feat-${feat.id}`,
        title: `${feat.name} — Languages (Choose 3)`,
        sourceLabel: `${feat.name} Feat`,
        unlockLevel: 1,
        maxSelections: 3,
        pool: 'any',
      });
    }
  }

  return {
    fixedLanguages: sortAndDedupeLanguages(fixed),
    choiceSpecs,
  };
}

/**
 * Convert LanguageSlotSpecs into ChoiceSlots with Standard vs Rare/Exotic grouping
 * and automatic disabling of already-known languages (fixed or chosen in another slot).
 */
export function buildLanguageChoiceSlots(
  choiceSpecs: LanguageSlotSpec[],
  ruleset: Ruleset,
  fixedLanguages: string[],
  customLanguages: string[],
  selections: Record<string, string[]>
): ChoiceSlot[] {
  const tables = getLanguageTables(ruleset);
  const fixedLower = new Set(
    [...fixedLanguages, ...customLanguages].map((l) => normalizeLanguageName(l).toLowerCase())
  );

  // Gather selections per language slot so a pick in slot A disables that language in slot B
  const chosenBySlot = new Map<string, Set<string>>();
  for (const spec of choiceSpecs) {
    const picked = (selections[spec.id] ?? [])
      .map(normalizeLanguageName)
      .filter((l) => l && !isPlaceholderLanguageString(l))
      .slice(0, spec.maxSelections);
    chosenBySlot.set(spec.id, new Set(picked.map((l) => l.toLowerCase())));
  }

  return choiceSpecs.map((spec): ChoiceSlot => {
    const mySelected = chosenBySlot.get(spec.id) ?? new Set<string>();
    const chosenElsewhere = new Set<string>();
    for (const [otherId, set] of chosenBySlot.entries()) {
      if (otherId === spec.id) continue;
      for (const langLower of set) chosenElsewhere.add(langLower);
    }

    let rawOptions: Array<{ name: string; group: 'Standard' | 'Rare' | 'Exotic' }> = [];

    if (spec.pool === 'restricted' && spec.from && spec.from.length > 0) {
      const seen = new Set<string>();
      for (const raw of spec.from) {
        const norm = normalizeLanguageName(raw);
        if (!norm || isPlaceholderLanguageString(norm)) continue;
        const lower = norm.toLowerCase();
        if (seen.has(lower)) continue;
        seen.add(lower);
        rawOptions.push({ name: norm, group: getLanguageGroup(norm, ruleset) });
      }
    } else {
      const std = tables.standard
        .filter((l) => !(spec.excludeCommon && l.toLowerCase() === 'common'))
        .map((name) => ({ name, group: 'Standard' as const }));
      const sec = tables.secondary.map((name) => ({ name, group: tables.secondaryLabel }));
      rawOptions = [...std, ...sec];
    }

    const options: ChoiceOption[] = rawOptions.map(({ name, group }) => {
      const lower = name.toLowerCase();
      const isSelectedHere = mySelected.has(lower);
      const alreadyFixed = fixedLower.has(lower);
      const alreadyElsewhere = chosenElsewhere.has(lower);
      const disabled = !isSelectedHere && (alreadyFixed || alreadyElsewhere);
      return {
        id: name,
        label: name,
        group,
        disabled,
        disabledReason: alreadyFixed
          ? 'Already known'
          : alreadyElsewhere
            ? 'Selected in another language slot'
            : undefined,
      };
    });

    const hasSecondary = options.some((o) => o.group !== 'Standard');
    const secondaryCollapsible =
      (spec.pool === 'standard-with-rare-toggle' || spec.pool === 'standard') && hasSecondary;

    return {
      id: spec.id,
      kind: 'language',
      title: spec.title,
      sourceLabel: spec.sourceLabel,
      unlockLevel: spec.unlockLevel,
      maxSelections: spec.maxSelections,
      options,
      meta: {
        ...(spec.reminderNote ? { reminderNote: spec.reminderNote } : {}),
        ...(secondaryCollapsible
          ? {
              secondaryGroupCollapsible: true,
              secondaryGroupLabel: tables.secondaryLabel,
            }
          : {}),
      },
    };
  });
}
