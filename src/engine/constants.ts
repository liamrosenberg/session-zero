import type { AbilityKey, CasterProgression, Ruleset, SkillKey } from '../types/compendium';
import type { ArmorPresetId } from '../types/character';

export const ABILITY_ORDER: readonly AbilityKey[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

export const ABILITY_LABELS: Record<AbilityKey, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};

export const ABILITY_SHORT: Record<AbilityKey, string> = {
  str: 'STR',
  dex: 'DEX',
  con: 'CON',
  int: 'INT',
  wis: 'WIS',
  cha: 'CHA',
};

export interface SkillDefinition {
  key: SkillKey;
  label: string;
  ability: AbilityKey;
}

export const SKILLS: readonly SkillDefinition[] = [
  { key: 'acrobatics', label: 'Acrobatics', ability: 'dex' },
  { key: 'animal_handling', label: 'Animal Handling', ability: 'wis' },
  { key: 'arcana', label: 'Arcana', ability: 'int' },
  { key: 'athletics', label: 'Athletics', ability: 'str' },
  { key: 'deception', label: 'Deception', ability: 'cha' },
  { key: 'history', label: 'History', ability: 'int' },
  { key: 'insight', label: 'Insight', ability: 'wis' },
  { key: 'intimidation', label: 'Intimidation', ability: 'cha' },
  { key: 'investigation', label: 'Investigation', ability: 'int' },
  { key: 'medicine', label: 'Medicine', ability: 'wis' },
  { key: 'nature', label: 'Nature', ability: 'int' },
  { key: 'perception', label: 'Perception', ability: 'wis' },
  { key: 'performance', label: 'Performance', ability: 'cha' },
  { key: 'persuasion', label: 'Persuasion', ability: 'cha' },
  { key: 'religion', label: 'Religion', ability: 'int' },
  { key: 'sleight_of_hand', label: 'Sleight of Hand', ability: 'dex' },
  { key: 'stealth', label: 'Stealth', ability: 'dex' },
  { key: 'survival', label: 'Survival', ability: 'wis' },
];

export interface ArmorPreset {
  id: ArmorPresetId;
  name: string;
  category: 'none' | 'light' | 'medium' | 'heavy';
  baseAc: number;
  maxDexBonus: number | null; // null = uncapped, 0 = none
}

export const ARMOR_PRESETS: readonly ArmorPreset[] = [
  { id: 'none', name: 'Unarmored (No Armor)', category: 'none', baseAc: 10, maxDexBonus: null },
  { id: 'padded', name: 'Padded (Light, 11 + DEX)', category: 'light', baseAc: 11, maxDexBonus: null },
  { id: 'leather', name: 'Leather (Light, 11 + DEX)', category: 'light', baseAc: 11, maxDexBonus: null },
  { id: 'studded-leather', name: 'Studded Leather (Light, 12 + DEX)', category: 'light', baseAc: 12, maxDexBonus: null },
  { id: 'hide', name: 'Hide (Medium, 12 + DEX max 2)', category: 'medium', baseAc: 12, maxDexBonus: 2 },
  { id: 'chain-shirt', name: 'Chain Shirt (Medium, 13 + DEX max 2)', category: 'medium', baseAc: 13, maxDexBonus: 2 },
  { id: 'scale-mail', name: 'Scale Mail (Medium, 14 + DEX max 2)', category: 'medium', baseAc: 14, maxDexBonus: 2 },
  { id: 'breastplate', name: 'Breastplate (Medium, 14 + DEX max 2)', category: 'medium', baseAc: 14, maxDexBonus: 2 },
  { id: 'half-plate', name: 'Half Plate (Medium, 15 + DEX max 2)', category: 'medium', baseAc: 15, maxDexBonus: 2 },
  { id: 'ring-mail', name: 'Ring Mail (Heavy, 14)', category: 'heavy', baseAc: 14, maxDexBonus: 0 },
  { id: 'chain-mail', name: 'Chain Mail (Heavy, 16)', category: 'heavy', baseAc: 16, maxDexBonus: 0 },
  { id: 'splint', name: 'Splint (Heavy, 17)', category: 'heavy', baseAc: 17, maxDexBonus: 0 },
  { id: 'plate', name: 'Plate (Heavy, 18)', category: 'heavy', baseAc: 18, maxDexBonus: 0 },
];

export const ARMOR_PRESET_MAP: Record<ArmorPresetId, ArmorPreset> = Object.fromEntries(
  ARMOR_PRESETS.map((a) => [a.id, a])
) as Record<ArmorPresetId, ArmorPreset>;

/** Standard 5e full/multiclass caster spell slot table (rows = effective caster level 1..20, cols = spell level 1..9) */
export const FULL_CASTER_SLOTS: readonly (readonly number[])[] = [
  [2, 0, 0, 0, 0, 0, 0, 0, 0], // Lv 1
  [3, 0, 0, 0, 0, 0, 0, 0, 0], // Lv 2
  [4, 2, 0, 0, 0, 0, 0, 0, 0], // Lv 3
  [4, 3, 0, 0, 0, 0, 0, 0, 0], // Lv 4
  [4, 3, 2, 0, 0, 0, 0, 0, 0], // Lv 5
  [4, 3, 3, 0, 0, 0, 0, 0, 0], // Lv 6
  [4, 3, 3, 1, 0, 0, 0, 0, 0], // Lv 7
  [4, 3, 3, 2, 0, 0, 0, 0, 0], // Lv 8
  [4, 3, 3, 3, 1, 0, 0, 0, 0], // Lv 9
  [4, 3, 3, 3, 2, 0, 0, 0, 0], // Lv 10
  [4, 3, 3, 3, 2, 1, 0, 0, 0], // Lv 11
  [4, 3, 3, 3, 2, 1, 0, 0, 0], // Lv 12
  [4, 3, 3, 3, 2, 1, 1, 0, 0], // Lv 13
  [4, 3, 3, 3, 2, 1, 1, 0, 0], // Lv 14
  [4, 3, 3, 3, 2, 1, 1, 1, 0], // Lv 15
  [4, 3, 3, 3, 2, 1, 1, 1, 0], // Lv 16
  [4, 3, 3, 3, 2, 1, 1, 1, 1], // Lv 17
  [4, 3, 3, 3, 3, 1, 1, 1, 1], // Lv 18
  [4, 3, 3, 3, 3, 2, 1, 1, 1], // Lv 19
  [4, 3, 3, 3, 3, 2, 2, 1, 1], // Lv 20
];

/** Warlock Pact Magic table (levels 1..20) */
export const PACT_MAGIC_TABLE: readonly { count: number; slotLevel: number }[] = [
  { count: 1, slotLevel: 1 }, // 1
  { count: 2, slotLevel: 1 }, // 2
  { count: 2, slotLevel: 2 }, // 3
  { count: 2, slotLevel: 2 }, // 4
  { count: 2, slotLevel: 3 }, // 5
  { count: 2, slotLevel: 3 }, // 6
  { count: 2, slotLevel: 4 }, // 7
  { count: 2, slotLevel: 4 }, // 8
  { count: 2, slotLevel: 5 }, // 9
  { count: 2, slotLevel: 5 }, // 10
  { count: 3, slotLevel: 5 }, // 11
  { count: 3, slotLevel: 5 }, // 12
  { count: 3, slotLevel: 5 }, // 13
  { count: 3, slotLevel: 5 }, // 14
  { count: 3, slotLevel: 5 }, // 15
  { count: 3, slotLevel: 5 }, // 16
  { count: 4, slotLevel: 5 }, // 17
  { count: 4, slotLevel: 5 }, // 18
  { count: 4, slotLevel: 5 }, // 19
  { count: 4, slotLevel: 5 }, // 20
];

export function getProficiencyBonus(level: number): number {
  const clamped = Math.max(1, Math.min(20, Math.floor(level)));
  return Math.floor((clamped - 1) / 4) + 2;
}

export function getAbilityModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

export function formatSigned(value: number): string {
  return value >= 0 ? `+${value}` : `${value}`;
}

export function computeSpellSlotProgression(
  progression: CasterProgression,
  level: number,
  ruleset: Ruleset
): {
  spellSlots: number[];
  pactSlots: { count: number; slotLevel: number } | null;
  maxSpellLevel: number;
  effectiveCasterLevel: number;
} {
  const clamped = Math.max(1, Math.min(20, Math.floor(level)));
  const empty = [0, 0, 0, 0, 0, 0, 0, 0, 0];

  if (progression === 'none') {
    return { spellSlots: empty, pactSlots: null, maxSpellLevel: 0, effectiveCasterLevel: 0 };
  }

  if (progression === 'pact') {
    const pact = PACT_MAGIC_TABLE[clamped - 1];
    const arcanumMax =
      clamped >= 17 ? 9 : clamped >= 15 ? 8 : clamped >= 13 ? 7 : clamped >= 11 ? 6 : pact.slotLevel;
    return {
      spellSlots: empty,
      pactSlots: { ...pact },
      maxSpellLevel: arcanumMax,
      effectiveCasterLevel: 0,
    };
  }

  let effectiveLevel = 0;
  if (progression === 'full') {
    effectiveLevel = clamped;
  } else if (progression === 'half') {
    // 2024 half-casters (Paladin/Ranger) gain spellcasting at level 1; 2014 starts at level 2
    if (ruleset === '2024' || clamped >= 2) {
      effectiveLevel = Math.ceil(clamped / 2);
    }
  } else if (progression === 'artificer') {
    effectiveLevel = Math.ceil(clamped / 2);
  } else if (progression === 'third') {
    if (clamped >= 3) {
      effectiveLevel = Math.ceil(clamped / 3);
    }
  }

  if (effectiveLevel <= 0) {
    return { spellSlots: empty, pactSlots: null, maxSpellLevel: 0, effectiveCasterLevel: 0 };
  }

  const slots = [...FULL_CASTER_SLOTS[Math.min(20, effectiveLevel) - 1]];
  let maxSpellLevel = 0;
  for (let i = slots.length - 1; i >= 0; i--) {
    if (slots[i] > 0) {
      maxSpellLevel = i + 1;
      break;
    }
  }

  return { spellSlots: slots, pactSlots: null, maxSpellLevel, effectiveCasterLevel: effectiveLevel };
}

/**
 * Standard 5e Multiclass Spell Slot Calculator:
 * Combines Full (1x), Half (0.5x rounded down), Artificer (0.5x rounded up),
 * and Third (1/3x rounded down) caster classes into the shared spell slot table,
 * while tracking Warlock Pact Magic separately.
 */
export function computeMulticlassSpellSlots(
  entries: Array<{ progression: CasterProgression; level: number }>,
  ruleset: Ruleset
): {
  spellSlots: number[];
  pactSlots: { count: number; slotLevel: number } | null;
  effectiveCasterLevel: number;
  isMulticlassCaster: boolean;
  maxSlotLevel: number;
} {
  const empty = [0, 0, 0, 0, 0, 0, 0, 0, 0];

  const pactLevel = entries
    .filter((e) => e.progression === 'pact')
    .reduce((sum, e) => sum + e.level, 0);

  const pactSlots =
    pactLevel > 0 ? { ...PACT_MAGIC_TABLE[Math.min(20, pactLevel) - 1] } : null;

  const standardCasters = entries.filter(
    (e) =>
      e.progression === 'full' ||
      e.progression === 'half' ||
      e.progression === 'third' ||
      e.progression === 'artificer'
  );

  if (standardCasters.length === 0) {
    return {
      spellSlots: empty,
      pactSlots,
      effectiveCasterLevel: 0,
      isMulticlassCaster: false,
      maxSlotLevel: pactSlots ? pactSlots.slotLevel : 0,
    };
  }

  // Single standard caster class -> use single-class progression rules directly
  if (standardCasters.length === 1) {
    const single = computeSpellSlotProgression(
      standardCasters[0].progression,
      standardCasters[0].level,
      ruleset
    );
    return {
      spellSlots: single.spellSlots,
      pactSlots,
      effectiveCasterLevel: single.effectiveCasterLevel,
      isMulticlassCaster: false,
      maxSlotLevel: Math.max(single.maxSpellLevel, pactSlots?.slotLevel ?? 0),
    };
  }

  // Multiple standard caster classes -> PHB Multiclass Spellcaster combined table
  let effectiveCasterLevel = 0;
  for (const caster of standardCasters) {
    if (caster.progression === 'full') {
      effectiveCasterLevel += caster.level;
    } else if (caster.progression === 'half') {
      effectiveCasterLevel += Math.floor(caster.level / 2);
    } else if (caster.progression === 'artificer') {
      effectiveCasterLevel += Math.ceil(caster.level / 2);
    } else if (caster.progression === 'third') {
      effectiveCasterLevel += Math.floor(caster.level / 3);
    }
  }

  const spellSlots =
    effectiveCasterLevel > 0
      ? [...FULL_CASTER_SLOTS[Math.min(20, effectiveCasterLevel) - 1]]
      : empty;

  let maxSlotLevel = pactSlots?.slotLevel ?? 0;
  for (let i = spellSlots.length - 1; i >= 0; i--) {
    if (spellSlots[i] > 0) {
      maxSlotLevel = Math.max(maxSlotLevel, i + 1);
      break;
    }
  }

  return {
    spellSlots,
    pactSlots,
    effectiveCasterLevel,
    isMulticlassCaster: true,
    maxSlotLevel,
  };
}
