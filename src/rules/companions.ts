import type {
  CharacterCompanion,
  CharacterFamiliarState,
  CharacterSheet,
  CompanionCreatureType,
  CompanionEssence,
  ComputedCompanionStatblock,
  WildShapeLimits2024,
} from '../types/character';
import type { MonsterIndexEntry } from '../types/monster';
import type { Ruleset } from '../types/compendium';
import { generateCharacterId } from '../data/defaultCharacter';
import { formatSigned } from '../engine/constants';
import {
  VESTIGE_COMPANION_TYPES,
  isSubclassId2024,
  type VestigeCompanionType,
} from '../engine/subclassMechanics';

export type { WildShapeLimits2024 };

export interface FamiliarFormOption {
  id: string;
  label: string;
  monsterId2024: string;
  monsterId2014: string;
  ac: number;
  hp: number;
  speed: string;
  pactOfTheChain?: boolean;
  edition2024Only?: boolean;
  quickNote?: string;
}

export const STANDARD_FAMILIAR_FORMS: readonly FamiliarFormOption[] = [
  { id: 'owl', label: 'Owl', monsterId2024: 'Owl|XMM', monsterId2014: 'Owl|MM', ac: 11, hp: 1, speed: '5 ft., fly 60 ft.', quickNote: 'Flyby, Darkvision 120 ft.' },
  { id: 'cat', label: 'Cat', monsterId2024: 'Cat|XMM', monsterId2014: 'Cat|MM', ac: 12, hp: 2, speed: '40 ft., climb 40 ft.', quickNote: 'Keen Smell, Darkvision 60 ft.' },
  { id: 'raven', label: 'Raven', monsterId2024: 'Raven|XMM', monsterId2014: 'Raven|MM', ac: 12, hp: 1, speed: '10 ft., fly 50 ft.', quickNote: 'Mimicry' },
  { id: 'hawk', label: 'Hawk', monsterId2024: 'Hawk|XMM', monsterId2014: 'Hawk|MM', ac: 13, hp: 1, speed: '10 ft., fly 60 ft.', quickNote: 'Keen Sight' },
  { id: 'bat', label: 'Bat', monsterId2024: 'Bat|XMM', monsterId2014: 'Bat|MM', ac: 12, hp: 1, speed: '5 ft., fly 30 ft.', quickNote: 'Blindsight 60 ft., Keen Hearing' },
  { id: 'spider', label: 'Spider', monsterId2024: 'Spider|XMM', monsterId2014: 'Spider|MM', ac: 12, hp: 1, speed: '20 ft., climb 20 ft.', quickNote: 'Spider Climb, Web Sense' },
  { id: 'frog', label: 'Frog', monsterId2024: 'Frog|XMM', monsterId2014: 'Frog|MM', ac: 11, hp: 1, speed: '20 ft., swim 20 ft.', quickNote: 'Amphibious, Standing Leap' },
  { id: 'lizard', label: 'Lizard', monsterId2024: 'Lizard|XMM', monsterId2014: 'Lizard|MM', ac: 10, hp: 2, speed: '20 ft., climb 20 ft.', quickNote: 'Darkvision 30 ft.' },
  { id: 'octopus', label: 'Octopus', monsterId2024: 'Octopus|XMM', monsterId2014: 'Octopus|MM', ac: 12, hp: 3, speed: '5 ft., swim 30 ft.', quickNote: 'Ink Cloud, Hold Breath' },
  { id: 'rat', label: 'Rat', monsterId2024: 'Rat|XMM', monsterId2014: 'Rat|MM', ac: 10, hp: 1, speed: '20 ft.', quickNote: 'Keen Smell, Darkvision 30 ft.' },
  { id: 'weasel', label: 'Weasel', monsterId2024: 'Weasel|XMM', monsterId2014: 'Weasel|MM', ac: 13, hp: 1, speed: '30 ft.', quickNote: 'Keen Hearing & Smell' },
  { id: 'crab', label: 'Crab', monsterId2024: 'Crab|XMM', monsterId2014: 'Crab|MM', ac: 11, hp: 2, speed: '20 ft., swim 20 ft.', quickNote: 'Amphibious, Blindsight 30 ft.' },
  { id: 'snake', label: 'Venomous Snake', monsterId2024: 'Venomous Snake|XMM', monsterId2014: 'Poisonous Snake|MM', ac: 12, hp: 5, speed: '30 ft., swim 30 ft.', quickNote: 'Blindsight 10 ft., Poison Bite' },
  { id: 'seahorse', label: 'Seahorse', monsterId2024: 'Seahorse|XMM', monsterId2014: 'Sea Horse|MM', ac: 12, hp: 1, speed: 'swim 20 ft.', quickNote: 'Water Breathing' },
  { id: 'quipper', label: 'Quipper', monsterId2024: 'Piranha|XMM', monsterId2014: 'Quipper|MM', ac: 13, hp: 1, speed: 'swim 40 ft.', quickNote: 'Blood Frenzy' },
];

export const PACT_OF_THE_CHAIN_FORMS: readonly FamiliarFormOption[] = [
  { id: 'imp', label: 'Imp', monsterId2024: 'Imp|XMM', monsterId2014: 'Imp|MM', ac: 13, hp: 21, speed: '20 ft., fly 40 ft.', pactOfTheChain: true, quickNote: 'Devil\'s Sight, Magic Resistance, Invisibility' },
  { id: 'pseudodragon', label: 'Pseudodragon', monsterId2024: 'Pseudodragon|XMM', monsterId2014: 'Pseudodragon|MM', ac: 14, hp: 10, speed: '15 ft., fly 60 ft.', pactOfTheChain: true, quickNote: 'Magic Resistance, Limited Telepathy, Sting' },
  { id: 'quasit', label: 'Quasit', monsterId2024: 'Quasit|XMM', monsterId2014: 'Quasit|MM', ac: 13, hp: 25, speed: '40 ft.', pactOfTheChain: true, quickNote: 'Magic Resistance, Scare, Invisibility' },
  { id: 'sprite', label: 'Sprite', monsterId2024: 'Sprite|XMM', monsterId2014: 'Sprite|MM', ac: 15, hp: 10, speed: '10 ft., fly 40 ft.', pactOfTheChain: true, quickNote: 'Heart Sight, Invisibility, Shortbow' },
  { id: 'sphinx-of-wonder', label: 'Sphinx of Wonder', monsterId2024: 'Sphinx of Wonder|XMM', monsterId2014: 'Sphinx of Wonder|XMM', ac: 13, hp: 24, speed: '20 ft., fly 40 ft.', pactOfTheChain: true, edition2024Only: true, quickNote: 'Magic Resistance, Burst of Ingenuity (2/day)' },
  { id: 'skeleton', label: 'Skeleton', monsterId2024: 'Skeleton|XMM', monsterId2014: 'Skeleton|MM', ac: 14, hp: 13, speed: '30 ft.', pactOfTheChain: true, edition2024Only: true, quickNote: 'Darkvision 60 ft., Shortsword / Shortbow' },
  { id: 'slaad-tadpole', label: 'Slaad Tadpole', monsterId2024: 'Slaad Tadpole|XMM', monsterId2014: 'Slaad Tadpole|MM', ac: 12, hp: 7, speed: '30 ft.', pactOfTheChain: true, edition2024Only: true, quickNote: 'Magic Resistance, Darkvision 60 ft.' },
];

export const ALL_FAMILIAR_FORMS: readonly FamiliarFormOption[] = [
  ...STANDARD_FAMILIAR_FORMS,
  ...PACT_OF_THE_CHAIN_FORMS,
];

/** Exact 15 classic 2014 PHB Find Familiar creature names (case-insensitive) */
export const CLASSIC_2014_FAMILIAR_NAMES = new Set<string>([
  'bat',
  'cat',
  'crab',
  'frog',
  'hawk',
  'lizard',
  'octopus',
  'owl',
  'poisonous snake',
  'quipper',
  'rat',
  'raven',
  'sea horse',
  'seahorse',
  'spider',
  'weasel',
]);

/** 2014 Warlock Pact of the Chain bonus familiar forms */
export const CHAIN_2014_FAMILIAR_NAMES = new Set<string>([
  'imp',
  'pseudodragon',
  'quasit',
  'sprite',
]);

/** 2024 Warlock Pact of the Chain bonus familiar forms (includes CR 1/8 Venomous Snake) */
export const CHAIN_2024_FAMILIAR_NAMES = new Set<string>([
  'imp',
  'pseudodragon',
  'quasit',
  'skeleton',
  'slaad tadpole',
  'sphinx of wonder',
  'sprite',
  'venomous snake',
]);

export function isPactOfTheChainFamiliarName(monsterName: string, ruleset: Ruleset): boolean {
  const n = monsterName.trim().toLowerCase();
  return ruleset === '2024'
    ? CHAIN_2024_FAMILIAR_NAMES.has(n)
    : CHAIN_2014_FAMILIAR_NAMES.has(n);
}

/** Edition-aware preset forms for Find Familiar (2014 vs 2024 + Pact of the Chain) */
export function getEligibleFamiliarPresetForms(
  ruleset: Ruleset,
  hasPactOfTheChain: boolean
): FamiliarFormOption[] {
  // In 2024, Venomous Snake is CR 1/8 and requires Pact of the Chain rather than standard CR 0 Beast
  const baseForms =
    ruleset === '2024'
      ? STANDARD_FAMILIAR_FORMS.filter((f) => f.id !== 'snake' || hasPactOfTheChain)
      : [...STANDARD_FAMILIAR_FORMS];
  if (!hasPactOfTheChain) return baseForms;
  const chainForms = PACT_OF_THE_CHAIN_FORMS.filter(
    (f) => ruleset === '2024' || !f.edition2024Only
  );
  return [...baseForms, ...chainForms];
}

/**
 * True if a MonsterIndexEntry is a legal Find Familiar form for the given ruleset & Pact of the Chain:
 * - 2014: strictly the 15 classic PHB forms (+ Imp, Pseudodragon, Quasit, Sprite for Pact of the Chain); excludes 2024-only stat blocks.
 * - 2024: any non-swarm CR 0 Beast (+ the 8 Pact of the Chain forms: Imp, Pseudodragon, Quasit, Skeleton, Slaad Tadpole, Sphinx of Wonder, Sprite, Venomous Snake).
 */
export function isMonsterEligibleForFindFamiliar(
  monster: MonsterIndexEntry,
  ruleset: Ruleset,
  hasPactOfTheChain: boolean
): boolean {
  const nameLower = (monster.name ?? '').trim().toLowerCase();
  if (!nameLower) return false;

  if (ruleset === '2014') {
    if (monster.edition === '2024') return false;
    if (CLASSIC_2014_FAMILIAR_NAMES.has(nameLower)) return true;
    return hasPactOfTheChain && CHAIN_2014_FAMILIAR_NAMES.has(nameLower);
  }

  // 2024 rules: any non-swarm CR 0 Beast
  const typeLower = (monster.type ?? '').trim().toLowerCase();
  if (/^beast\b/.test(typeLower) && !typeLower.includes('swarm') && parseCrNumeric(monster.cr) === 0) {
    return true;
  }
  return hasPactOfTheChain && CHAIN_2024_FAMILIAR_NAMES.has(nameLower);
}

/**
 * Deduplicate Find Familiar monster candidates by normalized name so 2024 XMM reprints
 * win cleanly over 2014 MM duplicates when both sources are enabled.
 */
export function dedupeFamiliarMonstersByEdition(
  monsters: MonsterIndexEntry[],
  ruleset: Ruleset
): MonsterIndexEntry[] {
  const byName = new Map<string, MonsterIndexEntry>();
  for (const m of monsters) {
    const key = m.name.trim().toLowerCase();
    const existing = byName.get(key);
    if (!existing) {
      byName.set(key, m);
      continue;
    }
    const existingMatches = existing.edition === ruleset;
    const candidateMatches = m.edition === ruleset;
    if (candidateMatches && !existingMatches) {
      byName.set(key, m);
    }
  }
  return Array.from(byName.values());
}

export function isFindFamiliarSpellName(spellName: string): boolean {
  return spellName.trim().toLowerCase() === 'find familiar';
}

export function isFindFamiliarCompanion(comp: CharacterCompanion): boolean {
  return (
    comp.kind === 'familiar' &&
    comp.templateId !== 'wild-companion' &&
    comp.summonSource !== 'wild-companion'
  );
}

export function findPrimaryFindFamiliarCompanion(
  companions: readonly CharacterCompanion[] | undefined
): CharacterCompanion | null {
  if (!companions || companions.length === 0) return null;
  return companions.find(isFindFamiliarCompanion) ?? null;
}

export function familiarStateFromCompanion(comp: CharacterCompanion): CharacterFamiliarState {
  const monsterId = comp.monsterId?.trim() || 'Owl|XMM';
  const [rawName, rawSource] = monsterId.split('|');
  const monsterName = (rawName || comp.name || 'Owl').trim();
  const monsterSource = (rawSource || 'XMM').trim();
  const trimmedName = comp.name.trim();
  const customName =
    trimmedName && trimmedName.toLowerCase() !== monsterName.toLowerCase()
      ? trimmedName
      : undefined;
  return {
    monsterId,
    monsterSource,
    monsterName,
    ...(customName ? { customName } : {}),
    creatureType: comp.creatureType ?? 'Fey',
    currentHp: comp.currentHp,
    maxHp: comp.maxHp,
    tempHp: comp.tempHp,
    ac: comp.ac,
    ...(comp.form ? { speed: comp.form } : {}),
    dismissed: !comp.active,
  };
}

export function companionFromFamiliarState(
  familiar: CharacterFamiliarState,
  existing?: CharacterCompanion | null
): CharacterCompanion {
  const matchedPreset = ALL_FAMILIAR_FORMS.find(
    (f) =>
      f.monsterId2024.toLowerCase() === familiar.monsterId.toLowerCase() ||
      f.monsterId2014.toLowerCase() === familiar.monsterId.toLowerCase() ||
      f.label.toLowerCase() === familiar.monsterName.toLowerCase()
  );
  const maxHp = Math.max(1, familiar.maxHp ?? matchedPreset?.hp ?? existing?.maxHp ?? 1);
  const currentHp = Math.max(
    0,
    Math.min(maxHp, familiar.currentHp ?? existing?.currentHp ?? maxHp)
  );
  const tempHp = Math.max(0, familiar.tempHp ?? existing?.tempHp ?? 0);
  const ac = Math.max(0, familiar.ac ?? matchedPreset?.ac ?? existing?.ac ?? 10);
  const form = matchedPreset?.id ?? familiar.speed ?? existing?.form ?? familiar.monsterName;
  return {
    id: existing?.id ?? generateCharacterId(),
    kind: 'familiar',
    templateId: 'find-familiar',
    summonSource: 'find-familiar',
    name: familiar.customName?.trim() || familiar.monsterName,
    form,
    creatureType: familiar.creatureType,
    monsterId: familiar.monsterId,
    currentHp,
    maxHp,
    tempHp,
    ac,
    ...(existing?.notes ? { notes: existing.notes } : {}),
    active: !familiar.dismissed,
  };
}

export function applyFamiliarToCompanions(
  prevCompanions: readonly CharacterCompanion[],
  nextFamiliar: CharacterFamiliarState | null
): CharacterCompanion[] {
  const existingIdx = prevCompanions.findIndex(isFindFamiliarCompanion);
  if (!nextFamiliar) {
    if (existingIdx === -1) return [...prevCompanions];
    return prevCompanions.filter((_, i) => i !== existingIdx);
  }
  const existing = existingIdx >= 0 ? prevCompanions[existingIdx] : null;
  const nextComp = companionFromFamiliarState(nextFamiliar, existing);
  if (existingIdx >= 0) {
    return prevCompanions.map((c, i) => (i === existingIdx ? nextComp : c));
  }
  return [...prevCompanions, nextComp];
}

export const FAMILIAR_CREATURE_TYPES: readonly CompanionCreatureType[] = [
  'Celestial',
  'Fey',
  'Fiend',
];

export const DRAKE_ESSENCES: readonly CompanionEssence[] = [
  'Acid',
  'Cold',
  'Fire',
  'Lightning',
  'Poison',
];

export type SubclassPetTemplateId =
  | 'find-familiar'
  | 'wild-companion'
  | 'beast-master-primal'
  | 'battle-smith-defender'
  | 'drakewarden-drake'
  | 'wildfire-spirit'
  | 'artillerist-cannon'
  | 'creation-dancing-item'
  | 'shadow-hound';

export type SubclassPetSpecKey =
  | 'artillerist-cannon'
  | 'battle-smith-defender'
  | 'beast-master-primal'
  | 'drakewarden-drake'
  | 'wildfire-spirit'
  | 'creation-dancing-item'
  | 'shadow-hound'
  | 'manifest-mind'
  | 'vestige-companion';

export const WILD_COMPANION_NOTE =
  'Summoned via Wild Companion (Magic action: 1 Wild Shape use or spell slot) • Disappears after a Long Rest';

/** Parse a 5etools CR string ("0", "1/8", "1/4", "1/2", "1", "2", ...) into a numeric value. */
export function parseCrNumeric(cr: string | null | undefined): number {
  if (!cr || typeof cr !== 'string') return Infinity;
  const cleaned = cr.trim();
  if (!cleaned || cleaned === '—' || cleaned === '-' || cleaned.toLowerCase() === 'unknown') {
    return Infinity;
  }
  if (cleaned.includes('/')) {
    const [num, den] = cleaned.split('/').map(Number);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) return num / den;
    return Infinity;
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : Infinity;
}

/**
 * Pure computation of 2024 (XPHB) Druid Wild Shape Known Forms caps, CR limits,
 * fly eligibility, Temp HP, and Circle of the Moon overrides.
 */
export function compute2024WildShapeLimits(input: {
  ruleset: Ruleset;
  classes: ReadonlyArray<{
    classId?: string;
    className: string;
    subclassName: string | null;
    level: number;
  }>;
  wisMod: number;
}): WildShapeLimits2024 {
  const druidEntry = input.classes.find((c) => c.className.toLowerCase() === 'druid') ?? null;
  const druidLevel = druidEntry?.level ?? 0;
  const druidIs2024 = druidEntry?.classId
    ? isSubclassId2024(druidEntry.classId, input.ruleset)
    : input.ruleset === '2024';
  const unlocked = Boolean(input.ruleset === '2024' && druidIs2024 && druidLevel >= 2);

  if (!unlocked) {
    return {
      unlocked: false,
      druidLevel,
      isCircleOfTheMoon: false,
      maxKnownForms: 0,
      maxCrNumeric: 0,
      maxCrLabel: '0',
      allowFlySpeed: false,
      tempHp: 0,
      durationHours: 0,
      moonAcFloor: null,
    };
  }

  const isCircleOfTheMoon = Boolean(
    druidEntry?.subclassName && /\bmoon\b/i.test(druidEntry.subclassName) && druidLevel >= 3
  );
  const maxKnownForms = druidLevel >= 8 ? 8 : druidLevel >= 4 ? 6 : 4;

  let maxCrNumeric: number;
  let maxCrLabel: string;
  if (isCircleOfTheMoon) {
    maxCrNumeric = Math.max(1, Math.floor(druidLevel / 3));
    maxCrLabel = String(maxCrNumeric);
  } else if (druidLevel >= 8) {
    maxCrNumeric = 1;
    maxCrLabel = '1';
  } else if (druidLevel >= 4) {
    maxCrNumeric = 0.5;
    maxCrLabel = '1/2';
  } else {
    maxCrNumeric = 0.25;
    maxCrLabel = '1/4';
  }

  const allowFlySpeed = druidLevel >= 8;
  const tempHp = isCircleOfTheMoon ? 3 * druidLevel : druidLevel;
  const durationHours = Math.max(1, Math.floor(druidLevel / 2));
  const moonAcFloor = isCircleOfTheMoon ? 13 + input.wisMod : null;

  return {
    unlocked: true,
    druidLevel,
    isCircleOfTheMoon,
    maxKnownForms,
    maxCrNumeric,
    maxCrLabel,
    allowFlySpeed,
    tempHp,
    durationHours,
    moonAcFloor,
  };
}

/** Compute 2024 (XPHB) Druid Wild Shape Known Forms limits from a CharacterSheet. */
export function get2024WildShapeLimits(sheet: CharacterSheet): WildShapeLimits2024 {
  return compute2024WildShapeLimits({
    ruleset: sheet.state.ruleset,
    classes: sheet.classes,
    wisMod: sheet.abilities.wis.modifier,
  });
}

/** True if a MonsterIndexEntry is a legal 2024 Wild Shape Beast form under the Druid's current limits. */
export function isMonsterEligibleForWildShape(
  monster: MonsterIndexEntry,
  limits: WildShapeLimits2024
): boolean {
  if (!limits.unlocked) return false;
  const typeLower = (monster.type ?? '').trim().toLowerCase();
  if (!/^beast\b/.test(typeLower) || typeLower.includes('swarm')) return false;
  if (parseCrNumeric(monster.cr) > limits.maxCrNumeric) return false;
  if (!limits.allowFlySpeed && (monster.hasFlySpeed || /\bfly\b/i.test(monster.speed ?? ''))) {
    return false;
  }
  return true;
}

/** True if a MonsterIndexEntry is an eligible CR 0 Beast for 2024 Druid Wild Companion (Find Familiar). */
export function isMonsterEligibleForWildCompanion(monster: MonsterIndexEntry): boolean {
  const typeLower = (monster.type ?? '').trim().toLowerCase();
  if (!/^beast\b/.test(typeLower) || typeLower.includes('swarm')) return false;
  return parseCrNumeric(monster.cr) === 0;
}

/** Effective AC while transformed into a Wild Shape Beast (applying 2024 Circle of the Moon 13 + WIS floor). */
export function computeWildShapeEffectiveAc(
  beastAc: number,
  limits: WildShapeLimits2024
): number {
  return limits.moonAcFloor !== null ? Math.max(beastAc, limits.moonAcFloor) : beastAc;
}

/** True when a 2024 Druid has unlocked Level 2 Wild Companion (grants Find Familiar without preparing it). */
export function detectWildCompanionAccess(sheet: CharacterSheet): boolean {
  if (sheet.state.ruleset !== '2024') return false;
  const druidEntry = sheet.classes.find((c) => c.className.toLowerCase() === 'druid');
  if (!druidEntry || druidEntry.level < 2) return false;
  return isSubclassId2024(druidEntry.classId, sheet.state.ruleset);
}

export interface ComputedCompanionAttack {
  name: string;
  toHit?: string;
  damage: string;
  notes?: string;
}

export interface ComputedCompanionTrait {
  name: string;
  text: string;
  kind?: 'trait' | 'action' | 'reaction';
}

export interface ComputedCompanionStats {
  companion: CharacterCompanion;
  ac: number;
  maxHp: number;
  recommendedTempHp?: number;
  speed: string;
  typeBadge: string;
  formOptions?: Array<{ value: string; label: string }>;
  supportsFamiliarCreatureType?: boolean;
  supportsEssence?: boolean;
  immunities?: string[];
  attacks: ComputedCompanionAttack[];
  traits: ComputedCompanionTrait[];
  monsterId?: string;
}

export interface SuggestedCompanionTemplate {
  templateId: SubclassPetTemplateId;
  kind: 'familiar' | 'subclass_pet';
  label: string;
  buttonLabel: string;
  subtitle: string;
  hasPactOfTheChain?: boolean;
}

export function getFamiliarMonsterId(form: FamiliarFormOption, ruleset: Ruleset): string {
  return ruleset === '2024' ? form.monsterId2024 : form.monsterId2014;
}

function getClassLevel(sheet: CharacterSheet, classNameMatch: RegExp): number {
  let total = 0;
  for (const c of sheet.classes) {
    if (classNameMatch.test(c.className)) total += c.level;
  }
  return total;
}

function hasSubclassMatch(
  sheet: CharacterSheet,
  classMatch: RegExp,
  subclassMatch: RegExp,
  minLevel: number
): { matched: boolean; level: number; subclassId: string | null } {
  for (const c of sheet.classes) {
    if (
      classMatch.test(c.className) &&
      c.subclassName &&
      subclassMatch.test(c.subclassName) &&
      c.level >= minLevel
    ) {
      return { matched: true, level: c.level, subclassId: c.subclassId };
    }
  }
  return { matched: false, level: 0, subclassId: null };
}

export interface SubclassPetContext {
  level: number;
  pb: number;
  ruleset: Ruleset;
  is2024: boolean;
  spellAttack: number;
  spellDC: number;
  abilityMod: number;
  form?: string;
  essence?: CompanionEssence;
  vestigeType?: VestigeCompanionType;
  monsterIdOverride?: string;
  resolveHp?: (compId: string, maxHp: number) => number;
}

export interface SubclassPetComputedBundle {
  statblock: ComputedCompanionStatblock;
  panel: Omit<ComputedCompanionStats, 'companion'>;
}

export type SubclassPetSpecFn = (ctx: SubclassPetContext) => SubclassPetComputedBundle;

/** Canonical registry of all subclass-granted companion/pet formulas shared by calculator.ts and companions.ts. */
export const SUBCLASS_PET_SPECS: Record<SubclassPetSpecKey, SubclassPetSpecFn> = {
  'artillerist-cannon': (ctx) => {
    const alv = Math.max(3, ctx.level);
    const maxHp = 5 * alv;
    const ac = 18;
    const mode =
      ctx.form === 'force-ballista' || ctx.form === 'protector' ? ctx.form : 'flamethrower';
    const cannonDice = alv >= 9 ? '3d8' : '2d8';
    const protectorDiceCount = ctx.is2024 && alv >= 9 ? 2 : 1;
    const protectorIntBonus = Math.max(1, ctx.abilityMod);
    const compId = `eldritch-cannon-${mode}`;

    const modeSpec =
      mode === 'flamethrower'
        ? {
            label: 'Flamethrower',
            name: 'Eldritch Cannon (Flamethrower)',
            attackName: 'Flamethrower (15 ft Cone)',
            statblockDamage: `${cannonDice} Fire (DEX DC ${ctx.spellDC})`,
            specialTitle: 'Explosive Cone',
            specialSummary: 'Ignites flammable objects; half damage on successful DEX save',
            tempHpAction: undefined,
            panelAttack: {
              name: 'Flamethrower',
              damage: `${cannonDice} fire`,
              notes: `15-ft. cone, DEX save DC ${ctx.spellDC} (half on success).`,
            } as ComputedCompanionAttack,
          }
        : mode === 'protector'
          ? {
              label: 'Protector',
              name: 'Eldritch Cannon (Protector)',
              attackName: 'Protective Pulse (10 ft Aura)',
              statblockDamage: `${protectorDiceCount}d8 + ${protectorIntBonus} Temp HP`,
              specialTitle: 'Bonus Action Shield',
              specialSummary: `Grants ${protectorDiceCount}d8 + ${protectorIntBonus} (INT) Temp HP to you and allies within 10 ft`,
              tempHpAction: {
                dieCount: protectorDiceCount,
                dieFaces: 8,
                flatBonus: protectorIntBonus,
                label: `${protectorDiceCount}d8 + ${protectorIntBonus} Temp HP`,
              },
              panelAttack: {
                name: 'Protector Pulse',
                damage: `${protectorDiceCount}d8 + ${protectorIntBonus} Temp HP`,
                notes: 'Self & chosen creatures within 10 ft. gain Temporary HP.',
              } as ComputedCompanionAttack,
            }
          : {
              label: 'Force Ballista',
              name: 'Eldritch Cannon (Force Ballista)',
              attackName: 'Force Ballista (Ranged 120 ft)',
              statblockDamage: `${cannonDice} Force`,
              specialTitle: 'Knockback',
              specialSummary: 'Ranged spell attack; pushes target 5 ft away on hit',
              tempHpAction: undefined,
              panelAttack: {
                name: 'Force Ballista',
                toHit: formatSigned(ctx.spellAttack),
                damage: `${cannonDice} force`,
                notes: 'Ranged 120 ft. Pushes target 5 ft. away.',
              } as ComputedCompanionAttack,
            };

    return {
      statblock: {
        id: compId,
        kind: 'eldritch-cannon',
        name: modeSpec.name,
        subtitle: 'Small or Tiny Object · Artillerist',
        maxHp,
        currentHp: ctx.resolveHp ? ctx.resolveHp(compId, maxHp) : maxHp,
        ac,
        speed: '15 ft (walk / climb)',
        attackName: modeSpec.attackName,
        attackBonus: ctx.spellAttack,
        attackDamage: modeSpec.statblockDamage,
        specialTitle: modeSpec.specialTitle,
        specialSummary: modeSpec.specialSummary,
        variantKind: 'artillerist-cannon',
        activeVariant: mode,
        tempHpAction: modeSpec.tempHpAction,
      },
      panel: {
        ac,
        maxHp,
        speed: '15 ft. (legs)',
        typeBadge: `Construct · ${modeSpec.label} Cannon`,
        formOptions: [
          { value: 'flamethrower', label: 'Flamethrower' },
          { value: 'force-ballista', label: 'Force Ballista' },
          { value: 'protector', label: 'Protector' },
        ],
        immunities: ['Poison', 'Psychic'],
        attacks: [modeSpec.panelAttack],
        traits: [
          {
            name: 'Bonus Action Activation',
            text: 'Activate within 60 ft. as a Bonus Action. Mending restores 2d6 HP. Lasts 1 hour.',
            kind: 'trait',
          },
          ...(alv >= 9
            ? [
                {
                  name: 'Explosive Cannon',
                  text: `Action to detonate (20-ft. radius, DEX save DC ${ctx.spellDC}, 3d8 force, half on save).`,
                  kind: 'action' as const,
                },
              ]
            : []),
        ],
      },
    };
  },

  'battle-smith-defender': (ctx) => {
    const alv = Math.max(3, ctx.level);
    const intMod = ctx.abilityMod;
    const improved = alv >= 15;
    // 2024 (EFA) Steel Defender uses AC 12 + INT mod; 2014 (TCE) uses AC 15 (17 at Lv 15 Improved Defender)
    const ac = ctx.is2024 ? 12 + intMod : improved ? 17 : 15;
    const maxHp = Math.max(1, 2 + intMod + 5 * alv);
    const compId = 'steel-defender';

    return {
      statblock: {
        id: compId,
        kind: 'steel-defender',
        name: 'Steel Defender',
        subtitle: 'Medium Construct · Battle Smith',
        maxHp,
        currentHp: ctx.resolveHp ? ctx.resolveHp(compId, maxHp) : maxHp,
        ac,
        speed: '40 ft',
        attackName: 'Force-Empowered Rend',
        attackBonus: ctx.spellAttack,
        attackDamage: `1d8 + ${ctx.pb} Force`,
        specialTitle: 'Deflect Attack & Repair (3/Day)',
        specialSummary: improved
          ? `Reaction (5 ft): impose Disadvantage on an attack against another creature & deal 1d4 + ${intMod} Force · Repair restores 2d8 + PB HP`
          : 'Reaction (5 ft): impose Disadvantage on an attack against another creature · Repair restores 2d8 + PB HP',
      },
      panel: {
        ac,
        maxHp,
        speed: '40 ft.',
        typeBadge: 'Construct · Steel Defender',
        immunities: ['Poison', 'Charmed', 'Exhaustion', 'Poisoned'],
        attacks: [
          {
            name: 'Force-Empowered Rend',
            toHit: formatSigned(ctx.spellAttack),
            damage: `1d8 + ${ctx.pb} force`,
          },
        ],
        traits: [
          {
            name: 'Repair (3/Day)',
            text: `Magical mechanism restores 2d8 + ${ctx.pb} HP to itself or one construct/object within 5 ft.`,
            kind: 'action',
          },
          {
            name: 'Deflect Attack',
            text: improved
              ? `Impose disadvantage on an attack roll against another target within 5 ft., dealing 1d4 + ${intMod} force damage to the attacker.`
              : 'Impose disadvantage on the attack roll of one creature it can see within 5 ft. attacking a target other than the defender.',
            kind: 'reaction',
          },
          {
            name: 'Vigilant',
            text: 'The defender cannot be surprised. Mending restores 2d6 HP.',
            kind: 'trait',
          },
        ],
      },
    };
  },

  'beast-master-primal': (ctx) => {
    const rlv = Math.max(3, ctx.level);
    const form = ctx.form === 'sky' || ctx.form === 'sea' ? ctx.form : 'land';
    // 2024 PHB Primal Companion scales AC & damage off WIS modifier; 2014 TCoE scales off PB
    const bmBonus = ctx.is2024 ? ctx.abilityMod : ctx.pb;
    const ac = 13 + bmBonus;
    const maxHp = form === 'sky' ? 4 + 4 * rlv : 5 + 5 * rlv;
    const bmDmg = (die: string, flat: number) =>
      bmBonus >= 0
        ? `${die} + ${flat} + ${bmBonus}`
        : `${die}${flat + bmBonus >= 0 ? ` + ${flat + bmBonus}` : ` - ${Math.abs(flat + bmBonus)}`}`;
    const bmPanelDmg = (die: string, flat: number) => {
      const total = flat + bmBonus;
      return `${die}${total >= 0 ? ` + ${total}` : ` - ${Math.abs(total)}`}`;
    };
    const compId = `primal-companion-${form}`;

    const formSpec =
      form === 'sky'
        ? {
            name: 'Beast of the Sky',
            speed: '10 ft · Fly 60 ft',
            panelSpeed: '10 ft., fly 60 ft.',
            attackName: 'Shred',
            damage: `${bmDmg('1d4', 3)} Slashing`,
            panelDamage: `${bmPanelDmg('1d4', 3)} slashing`,
            specialTitle: 'Flyby',
            specialSummary: "Doesn't provoke Opportunity Attacks when flying out of enemy reach",
            panelNotes: 'Flyby: does not provoke opportunity attacks when flying out of reach.',
          }
        : form === 'sea'
          ? {
              name: 'Beast of the Sea',
              speed: '5 ft · Swim 60 ft',
              panelSpeed: '5 ft., swim 60 ft.',
              attackName: 'Binding Strike',
              damage: `${bmDmg('1d6', 2)} Piercing/Bludgeoning`,
              panelDamage: `${bmPanelDmg('1d6', 2)} piercing/bludgeoning`,
              specialTitle: 'Amphibious & Grapple',
              specialSummary: 'Breathes air & water; target is Grappled on hit',
              panelNotes: `On hit, target is Grappled (escape DC ${ctx.spellDC}).`,
            }
          : {
              name: 'Beast of the Land',
              speed: '40 ft · Climb 40 ft',
              panelSpeed: '40 ft., climb 40 ft.',
              attackName: 'Maul',
              damage: `${bmDmg('1d8', 2)} Slashing`,
              panelDamage: `${bmPanelDmg('1d8', 2)} slashing`,
              specialTitle: 'Charge',
              specialSummary: 'Move 20 ft straight before hit: +1d6 damage & Prone (STR save)',
              panelNotes: `Charge: if beast moved 20+ ft. straight, +1d6 slashing & STR save DC ${ctx.spellDC} or Prone.`,
            };

    return {
      statblock: {
        id: compId,
        kind: 'primal-companion',
        name: formSpec.name,
        subtitle: 'Primal Companion · Beast Master',
        maxHp,
        currentHp: ctx.resolveHp ? ctx.resolveHp(compId, maxHp) : maxHp,
        ac,
        speed: formSpec.speed,
        attackName: formSpec.attackName,
        attackBonus: ctx.spellAttack,
        attackDamage: formSpec.damage,
        specialTitle: formSpec.specialTitle,
        specialSummary: formSpec.specialSummary,
        variantKind: 'beast-master',
        activeVariant: form,
      },
      panel: {
        ac,
        maxHp,
        speed: formSpec.panelSpeed,
        typeBadge: `Primal Companion · Beast of the ${form.charAt(0).toUpperCase() + form.slice(1)}`,
        formOptions: [
          { value: 'land', label: 'Beast of the Land' },
          { value: 'sky', label: 'Beast of the Sky' },
          { value: 'sea', label: 'Beast of the Sea' },
        ],
        attacks: [
          {
            name: formSpec.attackName,
            toHit: formatSigned(ctx.spellAttack),
            damage: formSpec.panelDamage,
            notes: formSpec.panelNotes,
          },
        ],
        traits: [
          {
            name: 'Primal Bond',
            text: `Add your Proficiency Bonus (${formatSigned(ctx.pb)}) to any ability check or saving throw the beast makes.`,
            kind: 'trait',
          },
          ...(rlv >= 7
            ? [
                {
                  name: 'Exceptional Training',
                  text: 'Bonus Action: Dash, Disengage, or Help. Attacks count as magical / Force damage.',
                  kind: 'trait' as const,
                },
              ]
            : []),
        ],
      },
    };
  },

  'drakewarden-drake': (ctx) => {
    const rlv = Math.max(3, ctx.level);
    const essence: CompanionEssence = ctx.essence ?? 'Fire';
    const ac = 14 + ctx.pb;
    const maxHp = 5 + 5 * rlv;
    const extraEssenceDice =
      rlv >= 15 ? ` + 2d6 ${essence}` : rlv >= 7 ? ` + 1d6 ${essence}` : '';
    const biteDamage = `1d6 + ${ctx.pb} Piercing${extraEssenceDice}`;
    const compId = 'drake-companion';

    return {
      statblock: {
        id: compId,
        kind: 'drake-companion',
        name: `Drake Companion (${essence})`,
        subtitle: `${rlv >= 15 ? 'Large' : rlv >= 7 ? 'Medium' : 'Small'} Dragon · Drakewarden`,
        maxHp,
        currentHp: ctx.resolveHp ? ctx.resolveHp(compId, maxHp) : maxHp,
        ac,
        speed: rlv >= 7 ? '40 ft · Fly 40 ft' : '40 ft',
        attackName: 'Bite',
        attackBonus: 3 + ctx.pb,
        attackDamage: biteDamage,
        specialTitle: 'Infused Strikes (Reaction)',
        specialSummary: `Add +1d6 ${essence} damage to a weapon hit within 30 ft; Drake is immune to ${essence}`,
        variantKind: 'drakewarden',
        activeVariant: essence,
      },
      panel: {
        ac,
        maxHp,
        speed: rlv >= 7 ? '40 ft., fly 40 ft.' : '40 ft.',
        typeBadge: `Dragon · ${essence} Drake`,
        supportsEssence: true,
        immunities: [essence],
        attacks: [
          {
            name: 'Bite',
            toHit: formatSigned(3 + ctx.pb),
            damage: biteDamage,
          },
        ],
        traits: [
          {
            name: 'Infused Strikes',
            text: `When another creature within 30 ft. hits with a weapon attack, infuse it with an extra 1d6 ${essence.toLowerCase()} damage.`,
            kind: 'reaction',
          },
          {
            name: 'Draconic Essence',
            text: `Immune to ${essence} damage. Speaks Draconic and understands your languages.`,
            kind: 'trait',
          },
        ],
      },
    };
  },

  'wildfire-spirit': (ctx) => {
    const dlv = Math.max(2, ctx.level);
    const ac = 13;
    const maxHp = 5 + 5 * dlv;
    const compId = 'wildfire-spirit';

    return {
      statblock: {
        id: compId,
        kind: 'wildfire-spirit',
        name: 'Wildfire Spirit',
        subtitle: 'Small Elemental · Circle of Wildfire',
        maxHp,
        currentHp: ctx.resolveHp ? ctx.resolveHp(compId, maxHp) : maxHp,
        ac,
        speed: '30 ft · Fly 30 ft (hover)',
        attackName: 'Flame Seed (Ranged 60 ft)',
        attackBonus: ctx.spellAttack,
        attackDamage: `1d6 + ${ctx.pb} Fire`,
        specialTitle: 'Fiery Teleportation',
        specialSummary: `Teleport spirit & willing allies within 5 ft up to 15 ft; 5 ft burst deals 1d6 + ${ctx.pb} Fire (DEX save DC ${ctx.spellDC})`,
      },
      panel: {
        ac,
        maxHp,
        speed: '30 ft., fly 30 ft. (hover)',
        typeBadge: 'Elemental · Wildfire Spirit',
        immunities: ['Fire', 'Charmed', 'Frightened', 'Grappled', 'Prone', 'Restrained'],
        attacks: [
          {
            name: 'Flame Seed',
            toHit: formatSigned(ctx.spellAttack),
            damage: `1d6 + ${ctx.pb} fire`,
            notes: 'Ranged 60 ft.',
          },
        ],
        traits: [
          {
            name: 'Fiery Teleportation',
            text: `Spirit and each willing creature within 5 ft. teleport up to 15 ft.; each creature left within 5 ft. makes a DEX save (DC ${ctx.spellDC}) or takes 1d6 + ${ctx.pb} fire damage.`,
            kind: 'action',
          },
        ],
      },
    };
  },

  'creation-dancing-item': (ctx) => {
    const blv = Math.max(6, ctx.level);
    const ac = 16;
    const maxHp = 10 + 5 * blv;
    const compId = 'dancing-item';

    return {
      statblock: {
        id: compId,
        kind: 'dancing-item',
        name: 'Dancing Item',
        subtitle: 'Large or Smaller Construct · College of Creation',
        maxHp,
        currentHp: ctx.resolveHp ? ctx.resolveHp(compId, maxHp) : maxHp,
        ac,
        speed: '30 ft · Fly 30 ft (hover)',
        attackName: 'Force-Empowered Slam',
        attackBonus: ctx.spellAttack,
        attackDamage: `1d10 + ${ctx.pb} Force`,
        specialTitle: 'Irrepressible Dance (10 ft Aura)',
        specialSummary: 'Allies starting turn within 10 ft gain +10 ft speed; enemies suffer −10 ft speed',
      },
      panel: {
        ac,
        maxHp,
        speed: '30 ft., fly 30 ft. (hover)',
        typeBadge: 'Construct · Dancing Item',
        immunities: ['Poison', 'Psychic', 'Charmed', 'Exhaustion', 'Poisoned', 'Frightened'],
        attacks: [
          {
            name: 'Force-Empowered Slam',
            toHit: formatSigned(ctx.spellAttack),
            damage: `1d10 + ${ctx.pb} force`,
          },
        ],
        traits: [
          {
            name: 'Irrepressible Dance',
            text: 'Creatures starting their turn within 10 ft. have speed increased by 10 ft. (allies) or reduced by 10 ft. (hostile).',
            kind: 'trait',
          },
          {
            name: 'Immutable Form',
            text: 'Immune to any spell or effect that would alter its form.',
            kind: 'trait',
          },
        ],
      },
    };
  },

  'shadow-hound': (ctx) => {
    const slv = Math.max(6, ctx.level);
    const bonusTempHp = Math.max(1, Math.floor(slv / 2));
    const ac = 14;
    const maxHp = 37;
    const monsterId =
      ctx.monsterIdOverride || (ctx.ruleset === '2024' ? 'Dire Wolf|XMM' : 'Dire Wolf|MM');
    const compId = 'hound-of-ill-omen';

    return {
      statblock: {
        id: compId,
        kind: 'hound-of-ill-omen',
        name: 'Hound of Ill Omen',
        subtitle: 'Medium Monstrosity (Dire Wolf) · Shadow Magic',
        maxHp,
        currentHp: ctx.resolveHp ? ctx.resolveHp(compId, maxHp) : maxHp,
        ac,
        speed: '50 ft (moves through creatures/objects)',
        attackName: 'Bite (Prone DC 13 STR)',
        attackBonus: 5,
        attackDamage: '2d6 + 3 Piercing',
        specialTitle: `Shadow Hound (3 Sorcery Points · +${bonusTempHp} Temp HP)`,
        specialSummary:
          'While the Hound is within 5 ft of its target, the target has Disadvantage on saving throws against any spell you cast.',
      },
      panel: {
        ac,
        maxHp,
        recommendedTempHp: bonusTempHp,
        speed: '50 ft.',
        typeBadge: 'Monstrosity · Hound of Ill Omen',
        attacks: [
          {
            name: 'Bite',
            toHit: '+5',
            damage: '2d6 + 3 piercing',
            notes: 'Target makes DC 13 STR save or is knocked Prone.',
          },
        ],
        traits: [
          {
            name: 'Ill Omen',
            text: 'While the hound is within 5 ft. of its target, the target has disadvantage on saving throws against any spell you cast.',
            kind: 'trait',
          },
          {
            name: 'Shadow Form',
            text: `Starts with +${bonusTempHp} Temp HP (floor(Sorcerer Lv / 2)). Can move through creatures and objects as difficult terrain (5 force damage if ending turn inside).`,
            kind: 'trait',
          },
        ],
        monsterId,
      },
    };
  },

  'manifest-mind': (ctx) => {
    const ac = 10;
    const maxHp = 1;
    return {
      statblock: {
        id: 'manifest-mind',
        kind: 'manifest-mind',
        name: 'Manifest Mind',
        subtitle: 'Tiny Spectral Object · Order of Scribes',
        maxHp,
        currentHp: maxHp,
        ac,
        speed: '30 ft Fly (Hover · up to 300 ft away)',
        attackName: 'Cast Wizard Spell from Mind',
        attackBonus: ctx.spellAttack,
        attackDamage: `${ctx.pb}/Long Rest`,
        specialTitle: 'Spectral Senses & Spell Projection',
        specialSummary:
          'Intangible, Darkvision 60 ft, sheds 10 ft dim light. Telepathically share its senses and cast Wizard spells as if in its space (PB/LR).',
      },
      panel: {
        ac,
        maxHp,
        speed: '30 ft., fly 30 ft. (hover)',
        typeBadge: 'Object · Manifest Mind',
        attacks: [],
        traits: [
          {
            name: 'Spectral Senses & Spell Projection',
            text: `Intangible, Darkvision 60 ft., sheds 10 ft. dim light. Cast Wizard spells as if in its space (${ctx.pb}/Long Rest).`,
            kind: 'trait',
          },
        ],
      },
    };
  },

  'vestige-companion': (ctx) => {
    const wlv = Math.max(3, ctx.level);
    const maxHp = 5 + 5 * wlv;
    const ac = 13 + ctx.pb;
    const vestigeType = ctx.vestigeType ?? 'celestial';
    const vestigeTypeSpec = VESTIGE_COMPANION_TYPES[vestigeType] ?? VESTIGE_COMPANION_TYPES.celestial;
    const compId = `vestige-companion-${vestigeType}`;

    return {
      statblock: {
        id: compId,
        kind: 'vestige-companion',
        name: `Vestige Companion (${vestigeTypeSpec.label})`,
        subtitle: `Small ${vestigeTypeSpec.label} · Vestige Patron`,
        maxHp,
        currentHp: ctx.resolveHp ? ctx.resolveHp(compId, maxHp) : maxHp,
        ac,
        speed: '5 ft · Fly 30 ft (hover)',
        attackName: "Vestige's Strike",
        attackBonus: ctx.spellAttack,
        attackDamage: `1d8 + ${ctx.pb} ${vestigeTypeSpec.damageType}`,
        specialTitle: 'Divine Power & Vestige Bond',
        specialSummary: `Command with Bonus Action or replace 1 Attack · Resistant to ${vestigeTypeSpec.damageType}${
          wlv >= 6 ? ' (shared within 30 ft)' : ''
        } · Divine Power recharges on ${wlv >= 6 ? 'SR/LR or Magical Cunning' : 'Long Rest'}.`,
        variantKind: 'vestige-type',
        activeVariant: vestigeType,
      },
      panel: {
        ac,
        maxHp,
        speed: '5 ft., fly 30 ft. (hover)',
        typeBadge: `${vestigeTypeSpec.label} · Vestige Companion`,
        attacks: [
          {
            name: "Vestige's Strike",
            toHit: formatSigned(ctx.spellAttack),
            damage: `1d8 + ${ctx.pb} ${vestigeTypeSpec.damageType.toLowerCase()}`,
          },
        ],
        traits: [
          {
            name: 'Divine Power & Vestige Bond',
            text: `Resistant to ${vestigeTypeSpec.damageType}${wlv >= 6 ? ' (shared within 30 ft.)' : ''}.`,
            kind: 'trait',
          },
        ],
      },
    };
  },
};

/** Compute a canonical ComputedCompanionStatblock for calculator.ts from SUBCLASS_PET_SPECS. */
export function computeSubclassPetStatblock(
  key: SubclassPetSpecKey,
  ctx: SubclassPetContext
): ComputedCompanionStatblock {
  return SUBCLASS_PET_SPECS[key](ctx).statblock;
}

function getSpellAttackAndDc(
  sheet: CharacterSheet,
  preferredAbility?: 'int' | 'wis' | 'cha'
): { spellAttack: number; spellDC: number; abilityMod: number } {
  const pb = sheet.proficiencyBonus;
  if (preferredAbility) {
    const mod = sheet.abilities[preferredAbility].modifier;
    const matchedCaster = sheet.spellcasting.casters.find(
      (c) => c.ability === preferredAbility
    );
    if (matchedCaster) {
      return {
        spellAttack: matchedCaster.spellAttackBonus,
        spellDC: matchedCaster.spellSaveDC,
        abilityMod: mod,
      };
    }
    const bonusAtk =
      sheet.spellcasting.enabled &&
      sheet.spellcasting.ability === preferredAbility &&
      sheet.spellcasting.spellAttackBonus !== null
        ? sheet.spellcasting.spellAttackBonus
        : pb + mod;
    const bonusDc =
      sheet.spellcasting.enabled &&
      sheet.spellcasting.ability === preferredAbility &&
      sheet.spellcasting.spellSaveDC !== null
        ? sheet.spellcasting.spellSaveDC
        : 8 + pb + mod;
    return { spellAttack: bonusAtk, spellDC: bonusDc, abilityMod: mod };
  }
  if (
    sheet.spellcasting.enabled &&
    sheet.spellcasting.ability &&
    sheet.spellcasting.spellAttackBonus !== null &&
    sheet.spellcasting.spellSaveDC !== null
  ) {
    const mod = sheet.abilities[sheet.spellcasting.ability].modifier;
    return {
      spellAttack: sheet.spellcasting.spellAttackBonus,
      spellDC: sheet.spellcasting.spellSaveDC,
      abilityMod: mod,
    };
  }
  const wisMod = sheet.abilities.wis.modifier;
  return { spellAttack: pb + wisMod, spellDC: 8 + pb + wisMod, abilityMod: wisMod };
}

/** Detect whether the character knows/prepares Find Familiar or has Pact of the Chain */
export function detectFamiliarAccess(sheet: CharacterSheet): {
  hasFindFamiliar: boolean;
  hasPactOfTheChain: boolean;
} {
  const allSpellNames = [
    ...sheet.spellcasting.selectedSpells.map((s) => s.name),
    ...sheet.spellcasting.subclassSpells.map((s) => s.name),
    ...sheet.spellcasting.innateSpells.map((s) => s.name),
    ...sheet.spellcasting.wizardSpellbook.map((s) => s.name),
    ...sheet.spellcasting.customSpells.map((s) => s.name),
  ];
  const hasSpell = allSpellNames.some((n) => n.trim().toLowerCase() === 'find familiar');

  const allFeatureNames = sheet.activeFeatures.map((f) => f.name.toLowerCase());
  const allSelectionIds = Object.values(sheet.state.choices.selections)
    .flat()
    .map((id) => id.toLowerCase());

  const hasPactOfTheChain =
    allFeatureNames.some((n) => n.includes('pact of the chain')) ||
    allSelectionIds.some((id) => id.includes('pact-of-the-chain'));

  const hasFindFamiliar =
    hasSpell ||
    hasPactOfTheChain ||
    allFeatureNames.some((n) => n.includes('find familiar'));

  return { hasFindFamiliar, hasPactOfTheChain };
}

/** Auto-detect one-click summon buttons based on the character's spells, invocations, and subclasses */
export function detectSuggestedCompanions(sheet: CharacterSheet): SuggestedCompanionTemplate[] {
  const out: SuggestedCompanionTemplate[] = [];
  const { hasFindFamiliar, hasPactOfTheChain } = detectFamiliarAccess(sheet);
  const hasWildCompanion = detectWildCompanionAccess(sheet);

  if (hasWildCompanion) {
    out.push({
      templateId: 'wild-companion',
      kind: 'familiar',
      label: 'Wild Companion (Familiar)',
      buttonLabel: 'Summon Wild Companion',
      subtitle: 'CR 0 Beast as Fey · 1 Wild Shape or Spell Slot · Disappears after a Long Rest',
    });
  }

  if (hasFindFamiliar && !hasWildCompanion) {
    out.push({
      templateId: 'find-familiar',
      kind: 'familiar',
      label: hasPactOfTheChain ? 'Pact of the Chain Familiar' : 'Familiar',
      buttonLabel: hasPactOfTheChain ? 'Summon Chain Familiar' : 'Summon Familiar',
      subtitle: hasPactOfTheChain
        ? 'Standard & Pact of the Chain forms (Imp, Sprite, Pseudodragon, Quasit, Sphinx of Wonder)'
        : 'CR 0 Familiar (Owl, Cat, Raven, Bat, Spider, etc.)',
      hasPactOfTheChain,
    });
  }

  const beastMaster = hasSubclassMatch(sheet, /^ranger$/i, /beast\s*master/i, 3);
  if (beastMaster.matched) {
    out.push({
      templateId: 'beast-master-primal',
      kind: 'subclass_pet',
      label: 'Primal Companion',
      buttonLabel: 'Summon Primal Companion',
      subtitle: `Beast Master Lv ${beastMaster.level} · Beast of the Land / Sky / Sea`,
    });
  }

  const battleSmith = hasSubclassMatch(sheet, /^artificer$/i, /battle\s*smith/i, 3);
  if (battleSmith.matched) {
    const bsIs2024 = isSubclassId2024(battleSmith.subclassId, sheet.state.ruleset);
    const bsAc = bsIs2024
      ? 12 + sheet.abilities.int.modifier
      : battleSmith.level >= 15
        ? 17
        : 15;
    out.push({
      templateId: 'battle-smith-defender',
      kind: 'subclass_pet',
      label: 'Steel Defender',
      buttonLabel: 'Summon Steel Defender',
      subtitle: `Battle Smith Lv ${battleSmith.level} · AC ${bsAc}, Force-Empowered Rend, Deflect Attack`,
    });
  }

  const drakewarden = hasSubclassMatch(sheet, /^ranger$/i, /drakewarden/i, 3);
  if (drakewarden.matched) {
    out.push({
      templateId: 'drakewarden-drake',
      kind: 'subclass_pet',
      label: 'Drake Companion',
      buttonLabel: 'Summon Drake Companion',
      subtitle: `Drakewarden Lv ${drakewarden.level} · Draconic Essence & Infused Strikes`,
    });
  }

  const wildfire = hasSubclassMatch(sheet, /^druid$/i, /wildfire/i, 2);
  if (wildfire.matched) {
    out.push({
      templateId: 'wildfire-spirit',
      kind: 'subclass_pet',
      label: 'Wildfire Spirit',
      buttonLabel: 'Summon Wildfire Spirit',
      subtitle: `Circle of Wildfire Lv ${wildfire.level} · Flame Seed & Fiery Teleportation`,
    });
  }

  const artillerist = hasSubclassMatch(sheet, /^artificer$/i, /artillerist/i, 3);
  if (artillerist.matched) {
    out.push({
      templateId: 'artillerist-cannon',
      kind: 'subclass_pet',
      label: 'Eldritch Cannon',
      buttonLabel: 'Summon Eldritch Cannon',
      subtitle: `Artillerist Lv ${artillerist.level} · Flamethrower / Force Ballista / Protector`,
    });
  }

  const creation = hasSubclassMatch(sheet, /^bard$/i, /creation/i, 6);
  if (creation.matched) {
    out.push({
      templateId: 'creation-dancing-item',
      kind: 'subclass_pet',
      label: 'Dancing Item',
      buttonLabel: 'Summon Dancing Item',
      subtitle: `College of Creation Lv ${creation.level} · Force-Empowered Slam & Irrepressible Dance`,
    });
  }

  const shadowSorc = hasSubclassMatch(sheet, /^sorcerer$/i, /shadow/i, 6);
  if (shadowSorc.matched) {
    out.push({
      templateId: 'shadow-hound',
      kind: 'subclass_pet',
      label: 'Hound of Ill Omen',
      buttonLabel: 'Summon Hound of Ill Omen',
      subtitle: `Shadow Magic Lv ${shadowSorc.level} · Dire Wolf + ${Math.max(1, Math.floor(shadowSorc.level / 2))} Temp HP`,
    });
  }

  return out;
}

/** Compute live, level-scaled stats, attacks, and traits for any CharacterCompanion */
export function computeCompanionStats(
  companion: CharacterCompanion,
  sheet: CharacterSheet
): ComputedCompanionStats {
  const pb = sheet.proficiencyBonus;
  const ruleset = sheet.state.ruleset;
  const templateId = companion.templateId as SubclassPetTemplateId | undefined;

  // 1. Find Familiar & 2024 Druid Wild Companion (Standard + Pact of the Chain + CR 0 Beasts)
  if (
    companion.kind === 'familiar' ||
    templateId === 'find-familiar' ||
    templateId === 'wild-companion'
  ) {
    const isWildCompanion =
      templateId === 'wild-companion' || companion.summonSource === 'wild-companion';
    const formKey = (companion.form || 'owl').toLowerCase();
    const matchedForm = ALL_FAMILIAR_FORMS.find(
      (f) => f.id === formKey || f.label.toLowerCase() === formKey
    );
    const fallbackForm = matchedForm ?? STANDARD_FAMILIAR_FORMS[0];
    const resolvedMonsterId =
      companion.monsterId || getFamiliarMonsterId(fallbackForm, ruleset);
    const creatureType: CompanionCreatureType = isWildCompanion
      ? 'Fey'
      : companion.creatureType ?? 'Fey';
    const { hasPactOfTheChain } = detectFamiliarAccess(sheet);
    const formChoices = isWildCompanion
      ? STANDARD_FAMILIAR_FORMS
      : getEligibleFamiliarPresetForms(ruleset, hasPactOfTheChain);
    const displayFormLabel =
      matchedForm?.label ?? (companion.monsterId ? companion.monsterId.split('|')[0] : companion.name);
    const showPresetFormSelect =
      !isWildCompanion && Boolean(matchedForm && formChoices.some((f) => f.id === matchedForm.id));

    return {
      companion,
      ac: matchedForm ? matchedForm.ac : companion.ac,
      maxHp: matchedForm ? matchedForm.hp : companion.maxHp,
      speed: matchedForm ? matchedForm.speed : companion.form || 'See stat block',
      typeBadge: isWildCompanion
        ? `Wild Companion · Fey (${displayFormLabel})`
        : `Familiar · ${creatureType} (${displayFormLabel})`,
      formOptions: showPresetFormSelect
        ? formChoices.map((f) => ({
            value: f.id,
            label: f.pactOfTheChain ? `${f.label} (Chain)` : f.label,
          }))
        : undefined,
      supportsFamiliarCreatureType: !isWildCompanion,
      attacks:
        !isWildCompanion && hasPactOfTheChain
          ? [
              {
                name: 'Pact of the Chain Attack',
                damage: 'Uses creature stat block',
                notes: 'Can forgo one of your attacks (or Bonus Action in 2024) to command the familiar to make its own attack.',
              },
            ]
          : [],
      traits: [
        ...(isWildCompanion
          ? [{ name: 'Wild Companion', text: WILD_COMPANION_NOTE, kind: 'trait' as const }]
          : []),
        ...(matchedForm?.quickNote
          ? [{ name: matchedForm.label, text: matchedForm.quickNote, kind: 'trait' as const }]
          : []),
        {
          name: 'Telepathic Bond (100 ft.)',
          text: 'Communicate telepathically within 100 ft. As an Action (2014) or Bonus Action (2024), see through its eyes and hear what it hears.',
          kind: 'trait',
        },
        {
          name: 'Deliver Touch Spells',
          text: 'When you cast a spell with a range of Touch, your familiar within 100 ft. can deliver the spell as if it cast it (uses its Reaction).',
          kind: 'reaction',
        },
        {
          name: 'Pocket Dimension',
          text: 'As an Action, temporarily dismiss the familiar to a pocket dimension or cause it to reappear in any unoccupied space within 30 ft.',
          kind: 'action',
        },
      ],
      monsterId: resolvedMonsterId,
    };
  }

  // 2–8. Canonical Subclass Pet Specs (shared with calculator.ts)
  const petTemplateMap: Partial<
    Record<
      SubclassPetTemplateId,
      {
        specKey: SubclassPetSpecKey;
        classMatch: RegExp;
        subclassMatch: RegExp;
        minLevel: number;
        ability?: 'int' | 'wis' | 'cha';
      }
    >
  > = {
    'beast-master-primal': {
      specKey: 'beast-master-primal',
      classMatch: /^ranger$/i,
      subclassMatch: /beast\s*master/i,
      minLevel: 3,
      ability: 'wis',
    },
    'battle-smith-defender': {
      specKey: 'battle-smith-defender',
      classMatch: /^artificer$/i,
      subclassMatch: /battle\s*smith/i,
      minLevel: 3,
      ability: 'int',
    },
    'drakewarden-drake': {
      specKey: 'drakewarden-drake',
      classMatch: /^ranger$/i,
      subclassMatch: /drakewarden/i,
      minLevel: 3,
      ability: 'wis',
    },
    'wildfire-spirit': {
      specKey: 'wildfire-spirit',
      classMatch: /^druid$/i,
      subclassMatch: /wildfire/i,
      minLevel: 2,
      ability: 'wis',
    },
    'artillerist-cannon': {
      specKey: 'artillerist-cannon',
      classMatch: /^artificer$/i,
      subclassMatch: /artillerist/i,
      minLevel: 3,
      ability: 'int',
    },
    'creation-dancing-item': {
      specKey: 'creation-dancing-item',
      classMatch: /^bard$/i,
      subclassMatch: /creation/i,
      minLevel: 6,
      ability: 'cha',
    },
    'shadow-hound': {
      specKey: 'shadow-hound',
      classMatch: /^sorcerer$/i,
      subclassMatch: /shadow/i,
      minLevel: 6,
      ability: 'cha',
    },
  };

  const petEntry = templateId ? petTemplateMap[templateId] : undefined;
  if (petEntry) {
    const matched = hasSubclassMatch(
      sheet,
      petEntry.classMatch,
      petEntry.subclassMatch,
      petEntry.minLevel
    );
    const level = Math.max(
      petEntry.minLevel,
      matched.matched ? matched.level : getClassLevel(sheet, petEntry.classMatch) || sheet.totalLevel
    );
    const { spellAttack, spellDC, abilityMod } = getSpellAttackAndDc(sheet, petEntry.ability);
    const is2024 = isSubclassId2024(matched.subclassId, ruleset);
    const { panel } = SUBCLASS_PET_SPECS[petEntry.specKey]({
      level,
      pb,
      ruleset,
      is2024,
      spellAttack,
      spellDC,
      abilityMod,
      form: companion.form,
      essence: companion.essence,
      monsterIdOverride: companion.monsterId,
    });
    return { companion, ...panel };
  }

  // 9. Custom / Mount / 5etools Monster Companion
  return {
    companion,
    ac: companion.ac,
    maxHp: companion.maxHp,
    speed: companion.form || 'See stat block',
    typeBadge: companion.creatureType
      ? `${companion.creatureType} · Companion`
      : companion.monsterId
        ? `5etools · ${companion.monsterId.split('|')[1] ?? 'Monster'}`
        : 'Custom Companion',
    attacks: [],
    traits: companion.notes
      ? [{ name: 'Notes', text: companion.notes, kind: 'trait' }]
      : [],
    monsterId: companion.monsterId,
  };
}

/** Create a ready-to-save CharacterCompanion from an auto-detected template */
export function createCompanionFromTemplate(
  templateId: SubclassPetTemplateId,
  sheet: CharacterSheet
): CharacterCompanion {
  const id = generateCharacterId();
  const ruleset = sheet.state.ruleset;

  if (templateId === 'wild-companion') {
    const defaultForm = STANDARD_FAMILIAR_FORMS[0];
    return {
      id,
      kind: 'familiar',
      templateId: 'wild-companion',
      summonSource: 'wild-companion',
      name: defaultForm.label,
      form: defaultForm.id,
      creatureType: 'Fey',
      monsterId: getFamiliarMonsterId(defaultForm, ruleset),
      currentHp: defaultForm.hp,
      maxHp: defaultForm.hp,
      tempHp: 0,
      ac: defaultForm.ac,
      notes: WILD_COMPANION_NOTE,
      active: true,
    };
  }

  if (templateId === 'find-familiar') {
    const { hasPactOfTheChain } = detectFamiliarAccess(sheet);
    const defaultForm = hasPactOfTheChain ? PACT_OF_THE_CHAIN_FORMS[0] : STANDARD_FAMILIAR_FORMS[0];
    return {
      id,
      kind: 'familiar',
      templateId,
      name: defaultForm.label,
      form: defaultForm.id,
      creatureType: hasPactOfTheChain ? 'Fiend' : 'Fey',
      monsterId: getFamiliarMonsterId(defaultForm, ruleset),
      currentHp: defaultForm.hp,
      maxHp: defaultForm.hp,
      tempHp: 0,
      ac: defaultForm.ac,
      active: true,
    };
  }

  const draft: CharacterCompanion = {
    id,
    kind: 'subclass_pet',
    templateId,
    name:
      templateId === 'beast-master-primal'
        ? 'Primal Companion'
        : templateId === 'battle-smith-defender'
          ? 'Steel Defender'
          : templateId === 'drakewarden-drake'
            ? 'Drake Companion'
            : templateId === 'wildfire-spirit'
              ? 'Wildfire Spirit'
              : templateId === 'artillerist-cannon'
                ? 'Eldritch Cannon'
                : templateId === 'creation-dancing-item'
                  ? 'Dancing Item'
                  : 'Hound of Ill Omen',
    form:
      templateId === 'beast-master-primal'
        ? sheet.state.subclassTrackers?.beastMasterForm ?? 'land'
        : templateId === 'artillerist-cannon'
          ? sheet.state.subclassTrackers?.artilleristCannonMode ?? 'flamethrower'
          : undefined,
    essence:
      templateId === 'drakewarden-drake'
        ? sheet.state.subclassTrackers?.drakeEssence ?? 'Fire'
        : undefined,
    monsterId:
      templateId === 'shadow-hound'
        ? ruleset === '2024'
          ? 'Dire Wolf|XMM'
          : 'Dire Wolf|MM'
        : undefined,
    currentHp: 1,
    maxHp: 1,
    tempHp: 0,
    ac: 10,
    active: true,
  };

  const computed = computeCompanionStats(draft, sheet);
  return {
    ...draft,
    ac: computed.ac,
    maxHp: computed.maxHp,
    currentHp: computed.maxHp,
    tempHp: computed.recommendedTempHp ?? 0,
    ...(computed.monsterId ? { monsterId: computed.monsterId } : {}),
  };
}
