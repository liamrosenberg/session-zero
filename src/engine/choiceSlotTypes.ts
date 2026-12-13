import type {
  CompendiumBackground,
  CompendiumClass,
  CompendiumData,
  CompendiumFeat,
  CompendiumRace,
  CompendiumSpell,
  CompendiumSubclass,
  SkillKey,
  SpeciesSubOption,
} from '../types/compendium';
import type { CharacterSheet, CharacterState, ChoiceSlot } from '../types/character';
import { isClass2024 } from './subclassMechanics';

export interface ResolvedClassSlotMeta {
  cls: CompendiumClass;
  subclass: CompendiumSubclass | null;
  level: number;
  isStarting: boolean;
  cantripsLimit: number;
  spellsLimit: number;
  maxClassSpellLevel: number;
  spellListClass: string | null;
}

export interface ChoiceSlotBuildInput {
  state: CharacterState;
  compendium: CompendiumData;
  species: CompendiumRace | null;
  speciesSubOption: SpeciesSubOption | null;
  background: CompendiumBackground | null;
  resolvedClasses: ResolvedClassSlotMeta[];
  totalLevel?: number;
  activeFeats: CompendiumFeat[];
  activeFightingStyleIds: string[];
  activeOptionalFeatureIds: string[];
  fixedSkills: Set<SkillKey>;
  allProficientSkills: Set<SkillKey>;
  /** Skills that already have Expertise from a non-Scholar source */
  nonScholarExpertiseSkills?: Set<SkillKey>;
  fixedToolProficiencies?: Set<string>;
  weaponProficiencies?: string[];
  languageSlots?: ChoiceSlot[];
  /** Lowercase names of all spells & cantrips currently known/prepared by the character */
  knownSpellNames?: Set<string>;
  /** Full CompendiumSpell objects for cantrips currently known by the character */
  knownCantrips?: CompendiumSpell[];
}

export function getWeaponMasteryCount(
  resolvedClasses: Array<{ cls: CompendiumClass; level: number }>,
  activeFeats: CompendiumFeat[],
  ruleset: '2014' | '2024'
): { count: number; sources: string[]; barbarianOnly: boolean } {
  if (ruleset !== '2024') return { count: 0, sources: [], barbarianOnly: false };
  let count = 0;
  let hasNonBarbarianSource = false;
  let hasBarbarian = false;
  const sources: string[] = [];

  for (const { cls, level } of resolvedClasses) {
    if (!isClass2024(cls, ruleset)) continue;
    const name = cls.name.toLowerCase();
    let grant = 0;
    if (name === 'fighter') {
      grant = level >= 16 ? 6 : level >= 10 ? 5 : level >= 4 ? 4 : 3;
      hasNonBarbarianSource = true;
    } else if (name === 'barbarian') {
      grant = level >= 10 ? 4 : level >= 4 ? 3 : 2;
      hasBarbarian = true;
    } else if (name === 'paladin' || name === 'ranger' || name === 'rogue') {
      grant = 2;
      hasNonBarbarianSource = true;
    }
    if (grant > 0) {
      count += grant;
      sources.push(`${cls.name} (${grant})`);
    }
  }

  const hasWeaponMasterFeat = activeFeats.some(
    (f) => f.name.toLowerCase() === 'weapon master'
  );
  if (hasWeaponMasterFeat) {
    count += 1;
    hasNonBarbarianSource = true;
    sources.push('Weapon Master (+1)');
  }

  return { count, sources, barbarianOnly: hasBarbarian && !hasNonBarbarianSource };
}

/**
 * WeakMap registry pairing a core-computed `CharacterSheet` with a lazy thunk that
 * builds its `ChoiceSlotBuildInput` on demand (only when Edit Mode / `BuilderPane` is mounted).
 * Keeps `choiceSlots.ts` (95 kB) completely out of the initial entry bundle.
 */
const sheetChoiceSlotInputRegistry = new WeakMap<CharacterSheet, () => ChoiceSlotBuildInput>();

export function registerSheetChoiceSlotInput(
  sheet: CharacterSheet,
  factory: () => ChoiceSlotBuildInput
): void {
  sheetChoiceSlotInputRegistry.set(sheet, factory);
}

export function getSheetChoiceSlotInput(sheet: CharacterSheet): ChoiceSlotBuildInput | null {
  const factory = sheetChoiceSlotInputRegistry.get(sheet);
  return factory ? factory() : null;
}

export function copySheetChoiceSlotInput(from: CharacterSheet, to: CharacterSheet): void {
  const factory = sheetChoiceSlotInputRegistry.get(from);
  if (factory) {
    sheetChoiceSlotInputRegistry.set(to, factory);
  }
}
