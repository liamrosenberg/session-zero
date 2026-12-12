import type { AbilityKey, CasterProgression, Ruleset, SkillKey } from '../types/compendium';
import type { ArmorPresetId, ArmorProficiencyFlags, ChoiceSlot, CurrencyPouch } from '../types/character';

export const CURRENCY_KEYS: ReadonlyArray<{
  key: keyof CurrencyPouch;
  label: string;
  hint: string;
}> = [
  { key: 'pp', label: 'PP', hint: 'Platinum (10 gp)' },
  { key: 'gp', label: 'GP', hint: 'Gold' },
  { key: 'ep', label: 'EP', hint: 'Electrum (0.5 gp)' },
  { key: 'sp', label: 'SP', hint: 'Silver (0.1 gp)' },
  { key: 'cp', label: 'CP', hint: 'Copper (0.01 gp)' },
];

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

/** 2024 (XPHB) Wizard Level 2 Scholar eligible skills for Expertise */
export const WIZARD_SCHOLAR_SKILLS: readonly SkillKey[] = [
  'arcana',
  'history',
  'investigation',
  'medicine',
  'nature',
  'religion',
];

/** 2024 (XPHB) Barbarian Level 3 Primal Knowledge eligible skills */
export const BARBARIAN_PRIMAL_KNOWLEDGE_SKILLS: readonly SkillKey[] = [
  'animal_handling',
  'athletics',
  'intimidation',
  'nature',
  'perception',
  'survival',
];

export interface ArmorPreset {
  id: ArmorPresetId;
  name: string;
  category: 'none' | 'light' | 'medium' | 'heavy';
  baseAc: number;
  maxDexBonus: number | null; // null = uncapped, 0 = none
  strengthReq?: number;
  stealthDisadvantage?: boolean;
}

export const ARMOR_PRESETS: readonly ArmorPreset[] = [
  { id: 'none', name: 'Unarmored (No Armor)', category: 'none', baseAc: 10, maxDexBonus: null },
  {
    id: 'padded',
    name: 'Padded (Light, 11 + DEX)',
    category: 'light',
    baseAc: 11,
    maxDexBonus: null,
    stealthDisadvantage: true,
  },
  { id: 'leather', name: 'Leather (Light, 11 + DEX)', category: 'light', baseAc: 11, maxDexBonus: null },
  { id: 'studded-leather', name: 'Studded Leather (Light, 12 + DEX)', category: 'light', baseAc: 12, maxDexBonus: null },
  { id: 'hide', name: 'Hide (Medium, 12 + DEX max 2)', category: 'medium', baseAc: 12, maxDexBonus: 2 },
  { id: 'chain-shirt', name: 'Chain Shirt (Medium, 13 + DEX max 2)', category: 'medium', baseAc: 13, maxDexBonus: 2 },
  {
    id: 'scale-mail',
    name: 'Scale Mail (Medium, 14 + DEX max 2)',
    category: 'medium',
    baseAc: 14,
    maxDexBonus: 2,
    stealthDisadvantage: true,
  },
  { id: 'breastplate', name: 'Breastplate (Medium, 14 + DEX max 2)', category: 'medium', baseAc: 14, maxDexBonus: 2 },
  {
    id: 'half-plate',
    name: 'Half Plate (Medium, 15 + DEX max 2)',
    category: 'medium',
    baseAc: 15,
    maxDexBonus: 2,
    stealthDisadvantage: true,
  },
  {
    id: 'ring-mail',
    name: 'Ring Mail (Heavy, 14)',
    category: 'heavy',
    baseAc: 14,
    maxDexBonus: 0,
    stealthDisadvantage: true,
  },
  {
    id: 'chain-mail',
    name: 'Chain Mail (Heavy, 16)',
    category: 'heavy',
    baseAc: 16,
    maxDexBonus: 0,
    strengthReq: 13,
    stealthDisadvantage: true,
  },
  {
    id: 'splint',
    name: 'Splint (Heavy, 17)',
    category: 'heavy',
    baseAc: 17,
    maxDexBonus: 0,
    strengthReq: 15,
    stealthDisadvantage: true,
  },
  {
    id: 'plate',
    name: 'Plate (Heavy, 18)',
    category: 'heavy',
    baseAc: 18,
    maxDexBonus: 0,
    strengthReq: 15,
    stealthDisadvantage: true,
  },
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
    // R1: Normal Warlock spells known/prepared are capped at Pact slot level (max 5);
    // 6th-9th level spells are selected exclusively through Mystic Arcanum slots.
    return {
      spellSlots: empty,
      pactSlots: { ...pact },
      maxSpellLevel: pact.slotLevel,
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
      // 2024 PHB rounds half-casters (Paladin/Ranger/Artificer) UP; 2014 PHB rounds Paladin/Ranger DOWN
      effectiveCasterLevel +=
        ruleset === '2024' ? Math.ceil(caster.level / 2) : Math.floor(caster.level / 2);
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

export interface ConditionDefinition {
  name: string;
  summary: string;
  summary2024?: string;
}

export const STANDARD_CONDITIONS: readonly ConditionDefinition[] = [
  {
    name: 'Blinded',
    summary:
      'Auto-fail sight checks; your attack rolls have Disadvantage; attacks against you have Advantage.',
  },
  {
    name: 'Charmed',
    summary:
      'Cannot attack or target the charmer with harmful effects; charmer has Advantage on social checks against you.',
  },
  {
    name: 'Deafened',
    summary: 'Cannot hear and automatically fail any ability check that requires hearing.',
  },
  {
    name: 'Frightened',
    summary:
      'Disadvantage on ability checks and attack rolls while source of fear is in line of sight; cannot willingly move closer to it.',
  },
  {
    name: 'Grappled',
    summary:
      'Speed becomes 0 and cannot benefit from bonuses to speed. Ends if grappler is incapacitated or you are moved out of reach.',
    summary2024:
      'Speed is 0 (cannot increase); Disadvantage on attack rolls against targets other than the grappler; grappler can drag/carry you.',
  },
  {
    name: 'Incapacitated',
    summary: 'Cannot take Actions, Bonus Actions, or Reactions; Concentration ends.',
    summary2024:
      'Cannot take Actions, Bonus Actions, or Reactions; Concentration ends; cannot speak; Disadvantage on Initiative rolls.',
  },
  {
    name: 'Invisible',
    summary:
      'Your attack rolls have Advantage; attacks against you have Disadvantage; cannot be seen without special senses.',
    summary2024:
      'Advantage on Initiative rolls; concealed from sight; your attack rolls have Advantage and attacks against you have Disadvantage.',
  },
  {
    name: 'Paralyzed',
    summary:
      'Incapacitated, cannot move or speak; auto-fail STR & DEX saves; attacks against you have Advantage and melee hits within 5 ft are Critical Hits.',
    summary2024:
      'Incapacitated (Disadv. on Initiative), Speed 0; auto-fail STR & DEX saves; attacks against you have Advantage and hits within 5 ft are Critical Hits.',
  },
  {
    name: 'Petrified',
    summary:
      'Transformed to stone, incapacitated, auto-fail STR & DEX saves, resistance to all damage, immune to poison/disease.',
    summary2024:
      'Transformed to stone, Incapacitated (Disadv. on Initiative), Speed 0; auto-fail STR & DEX saves; Resistance to all damage; Immune to Poison damage & Poisoned.',
  },
  {
    name: 'Poisoned',
    summary: 'Disadvantage on attack rolls and ability checks.',
  },
  {
    name: 'Prone',
    summary:
      'Crawl only; your attacks have Disadvantage; melee attacks within 5 ft against you have Advantage, ranged attacks have Disadvantage.',
  },
  {
    name: 'Restrained',
    summary:
      'Speed is 0; your attacks and DEX saves have Disadvantage; attacks against you have Advantage.',
  },
  {
    name: 'Stunned',
    summary:
      'Incapacitated, cannot move; auto-fail STR & DEX saves; attacks against you have Advantage.',
    summary2024:
      'Incapacitated (Disadv. on Initiative); auto-fail STR & DEX saves; attacks against you have Advantage (Speed is not reduced to 0).',
  },
  {
    name: 'Unconscious',
    summary:
      'Incapacitated, drop held items, fall Prone; auto-fail STR & DEX saves; attacks have Advantage and hits within 5 ft are Critical Hits.',
    summary2024:
      'Incapacitated (Disadv. on Initiative), Speed 0, drop held items, Prone; auto-fail STR & DEX saves; attacks have Advantage and hits within 5 ft are Critical Hits.',
  },
];

export const CONDITION_MAP: Record<string, ConditionDefinition> = Object.fromEntries(
  STANDARD_CONDITIONS.map((c) => [c.name, c])
);

export function getConditionSummary(conditionName: string, ruleset: Ruleset): string {
  const def = CONDITION_MAP[conditionName];
  if (!def) return '';
  return ruleset === '2024' && def.summary2024 ? def.summary2024 : def.summary;
}

export function getExhaustionSummary(level: number, ruleset: Ruleset): string {
  const lv = Math.max(0, Math.min(6, Math.floor(level)));
  if (lv === 0) return 'No exhaustion.';
  if (lv >= 6) return 'Level 6: Death.';

  if (ruleset === '2024') {
    return `Level ${lv} (2024): −${lv * 2} penalty to all d20 Tests; Speed reduced by ${lv * 5} ft (Death at 6).`;
  }

  const tiers2014 = [
    '',
    'Disadvantage on ability checks',
    'Speed halved',
    'Disadvantage on attack rolls and saving throws',
    'Hit Point maximum halved',
    'Speed reduced to 0',
    'Death',
  ];
  return `Level ${lv} (2014): ${tiers2014.slice(1, lv + 1).join('; ')}.`;
}

export const WEAPON_MASTERY_DESCRIPTIONS: Record<string, string> = {
  Cleave:
    'On a melee hit, make one extra melee attack against a second creature within 5 ft of the first and within reach (weapon damage only, no positive ability modifier). Once per turn.',
  Graze:
    'If your attack roll misses, deal damage equal to the ability modifier used to make the attack (minimum 0) of the weapon’s damage type.',
  Nick:
    'When you make the extra attack of the Light property, you can make it as part of the Attack action instead of as a Bonus Action (once per turn).',
  Push:
    'On a hit, push a Large or smaller creature up to 10 feet straight away from you.',
  Sap:
    'On a hit, the target has Disadvantage on its next attack roll before the start of your next turn.',
  Slow:
    'On a hit that deals damage, reduce the target’s Speed by 10 feet until the start of your next turn (does not stack).',
  Topple:
    'On a hit, force a CON save (DC 8 + attack ability mod + PB) or the target has the Prone condition.',
  Vex:
    'On a hit that deals damage, you have Advantage on your next attack roll against that creature before the end of your next turn.',
};

export function getMonkMartialArtsDie(monkLevel: number, ruleset: Ruleset): string {
  if (ruleset === '2024') {
    if (monkLevel >= 17) return '1d12';
    if (monkLevel >= 11) return '1d10';
    if (monkLevel >= 5) return '1d8';
    return '1d6';
  }
  if (monkLevel >= 17) return '1d10';
  if (monkLevel >= 11) return '1d8';
  if (monkLevel >= 5) return '1d6';
  return '1d4';
}

interface MulticlassPrereqRule {
  mode: 'all' | 'any';
  abilities: AbilityKey[];
  min: number;
}

const MULTICLASS_PREREQS: Record<string, MulticlassPrereqRule> = {
  artificer: { mode: 'all', abilities: ['int'], min: 13 },
  barbarian: { mode: 'all', abilities: ['str'], min: 13 },
  bard: { mode: 'all', abilities: ['cha'], min: 13 },
  cleric: { mode: 'all', abilities: ['wis'], min: 13 },
  druid: { mode: 'all', abilities: ['wis'], min: 13 },
  fighter: { mode: 'any', abilities: ['str', 'dex'], min: 13 },
  monk: { mode: 'all', abilities: ['dex', 'wis'], min: 13 },
  paladin: { mode: 'all', abilities: ['str', 'cha'], min: 13 },
  ranger: { mode: 'all', abilities: ['dex', 'wis'], min: 13 },
  rogue: { mode: 'all', abilities: ['dex'], min: 13 },
  sorcerer: { mode: 'all', abilities: ['cha'], min: 13 },
  warlock: { mode: 'all', abilities: ['cha'], min: 13 },
  wizard: { mode: 'all', abilities: ['int'], min: 13 },
};

/**
 * Validates standard 5e multiclass ability score prerequisites (score >= 13).
 * Returns null if met, or a concise warning message if unmet.
 */
export function checkMulticlassPrerequisite(
  className: string,
  abilities: Record<AbilityKey, { total: number }>
): string | null {
  const rule = MULTICLASS_PREREQS[className.toLowerCase()];
  if (!rule) return null;

  const met =
    rule.mode === 'any'
      ? rule.abilities.some((ab) => abilities[ab].total >= rule.min)
      : rule.abilities.every((ab) => abilities[ab].total >= rule.min);

  if (met) return null;

  const joinWord = rule.mode === 'any' ? ' or ' : ' & ';
  const reqText = rule.abilities.map((ab) => `${ABILITY_SHORT[ab]} ${rule.min}`).join(joinWord);
  const curText = rule.abilities
    .map((ab) => `${ABILITY_SHORT[ab]} ${abilities[ab].total}`)
    .join(', ');
  return `Requires ${reqText} (currently ${curText})`;
}

/**
 * Determines whether a 2014 species sub-option replaces the base race's ASIs/ability choices
 * (e.g., Variant Human, MTF Tiefling bloodlines, EGW Dragonborn variants, ERLW Dragonmarks)
 * instead of adding onto them (e.g., Hill Dwarf, High Elf, Lightfoot Halfling).
 */
export function doesSubOptionReplaceBaseAbilities(
  species: {
    baseRaceName: string;
    abilityBonuses?: Partial<Record<AbilityKey, number>>;
    abilityChoice?: { from: AbilityKey[]; count: number; amount: number };
  },
  subOption:
    | {
        abilityBonuses?: Partial<Record<AbilityKey, number>>;
        abilityChoice?: { from: AbilityKey[]; count: number; amount: number };
        replacesAbilities?: boolean;
      }
    | null
    | undefined
): boolean {
  if (!subOption) return false;
  if (subOption.replacesAbilities) return true;
  const subBonuses = subOption.abilityBonuses;
  const hasSubBonuses = Boolean(subBonuses && Object.keys(subBonuses).length > 0);
  const hasSubChoice = Boolean(subOption.abilityChoice);
  if (!hasSubBonuses && !hasSubChoice) return false;

  if (species.baseRaceName.toLowerCase() === 'human') return true;

  const subSum = subBonuses
    ? Object.values(subBonuses).reduce((sum, v) => sum + (v ?? 0), 0)
    : 0;
  if (subSum >= 3) return true;

  const hasBaseBonuses = Boolean(
    species.abilityBonuses && Object.keys(species.abilityBonuses).length > 0
  );
  if (hasSubChoice && (hasBaseBonuses || Boolean(species.abilityChoice))) return true;

  if (
    subBonuses &&
    species.abilityBonuses &&
    subSum >= 2 &&
    Object.keys(subBonuses).some((k) => Boolean(species.abilityBonuses?.[k as AbilityKey]))
  ) {
    return true;
  }

  return false;
}

/**
 * Returns the effective ASI / Epic Boon levels for a class.
 * In 2024 rules, EVERY class unlocks an Epic Boon feat slot at Level 19.
 */
export function getEffectiveAsiLevels(
  cls: { asiLevels: number[]; edition?: Ruleset },
  ruleset: Ruleset
): number[] {
  const effectiveEdition = cls.edition ?? ruleset;
  const levels = [...cls.asiLevels];
  if (effectiveEdition === '2024' && !levels.includes(19)) {
    levels.push(19);
  }
  return levels.sort((a, b) => a - b);
}

/**
 * Returns the effective Expertise unlock levels for a class.
 * In 2024 rules, Ranger gains 1 Expertise at Level 2 (Deft Explorer) and 2 at Level 9 (Expertise) = 3 total.
 */
export function getEffectiveExpertiseLevels(
  cls: { name: string; expertiseLevels: Array<{ level: number; count: number }>; edition?: Ruleset },
  ruleset: Ruleset
): Array<{ level: number; count: number }> {
  const is2024Ranger =
    cls.name.toLowerCase() === 'ranger' && (cls.edition ?? ruleset) === '2024';
  if (is2024Ranger) {
    return [
      { level: 2, count: 1 },
      { level: 9, count: 2 },
    ];
  }
  return [...cls.expertiseLevels].sort((a, b) => a.level - b.level);
}

// ============================================================================
// Tool, Musical Instrument & Gaming Set Proficiency Catalogs & Choice Parsers
// ============================================================================

export type ToolCategory = "Artisan's Tools" | 'Musical Instrument' | 'Gaming Set' | 'Tool';

export interface ToolOptionDef {
  id: string;
  label: string;
  category: ToolCategory;
  description?: string;
}

export const ARTISANS_TOOLS = [
  "Alchemist's Supplies",
  "Brewer's Supplies",
  "Calligrapher's Supplies",
  "Carpenter's Tools",
  "Cartographer's Tools",
  "Cobbler's Tools",
  "Cook's Utensils",
  "Glassblower's Tools",
  "Jeweler's Tools",
  "Leatherworker's Tools",
  "Mason's Tools",
  "Painter's Supplies",
  "Potter's Tools",
  "Smith's Tools",
  "Tinker's Tools",
  "Weaver's Tools",
  "Woodcarver's Tools",
] as const;

/** 2024 PHB Crafter Fast Crafting table Artisan's Tools & crafted gear */
export const FAST_CRAFTING_TOOL_DESCRIPTIONS: Record<string, string> = {
  "Carpenter's Tools": 'Fast Crafting: Ladder, Torch',
  "Leatherworker's Tools": 'Fast Crafting: Crossbow Bolt Case, Map or Scroll Case, Pouch',
  "Mason's Tools": 'Fast Crafting: Block and Tackle',
  "Potter's Tools": 'Fast Crafting: Jug, Lamp',
  "Smith's Tools": 'Fast Crafting: Ball Bearings, Bucket, Caltrops, Grappling Hook, Iron Pot',
  "Tinker's Tools": 'Fast Crafting: Bell, Shovel, Tinderbox',
  "Weaver's Tools": 'Fast Crafting: Basket, Rope, Net, Tent',
  "Woodcarver's Tools": 'Fast Crafting: Club, Greatclub, Quarterstaff',
};

export const FAST_CRAFTING_ARTISANS_TOOLS = Object.keys(FAST_CRAFTING_TOOL_DESCRIPTIONS);

export const MUSICAL_INSTRUMENTS = [
  'Bagpipes',
  'Drum',
  'Dulcimer',
  'Flute',
  'Horn',
  'Lute',
  'Lyre',
  'Pan Flute',
  'Shawm',
  'Viol',
] as const;

export const GAMING_SETS = [
  'Dice',
  'Dragonchess',
  'Playing Cards',
  'Three-Dragon Ante',
] as const;

export const OTHER_TOOLS = [
  'Disguise Kit',
  'Forgery Kit',
  'Herbalism Kit',
  "Navigator's Tools",
  "Poisoner's Kit",
  "Thieves' Tools",
  'Vehicles (Land)',
  'Vehicles (Water)',
] as const;

export const ALL_TOOL_OPTIONS: ToolOptionDef[] = [
  ...ARTISANS_TOOLS.map((name) => ({ id: name, label: name, category: "Artisan's Tools" as const })),
  ...MUSICAL_INSTRUMENTS.map((name) => ({ id: name, label: name, category: 'Musical Instrument' as const })),
  ...GAMING_SETS.map((name) => ({ id: name, label: name, category: 'Gaming Set' as const })),
  ...OTHER_TOOLS.map((name) => ({ id: name, label: name, category: 'Tool' as const })),
];

const CANONICAL_TOOL_BY_LOWER = new Map<string, string>(
  ALL_TOOL_OPTIONS.map((t) => [t.label.toLowerCase(), t.label])
);

/** Format a tool proficiency name cleanly without CSS capitalize mangling apostrophes (e.g. "alchemist's supplies" -> "Alchemist's Supplies"). */
export function formatToolProficiencyLabel(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const canonical = CANONICAL_TOOL_BY_LOWER.get(trimmed.toLowerCase());
  if (canonical) return canonical;
  return trimmed.replace(/(^|[\s(/\-])([a-z])/g, (_, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
}

export interface ToolChoiceSpec {
  slotId: string;
  title: string;
  sourceLabel: string;
  count: number;
  options: ToolOptionDef[];
  /** Generic placeholder labels (lowercase) in background.toolProficiencies superseded once chosen */
  replacesGenericPlaceholders?: string[];
}

function buildToolOptionsForPool(
  pool: 'artisan' | 'artisan-fast' | 'musical' | 'gaming' | 'all',
  extraNamedTools: string[] = []
): ToolOptionDef[] {
  const list: ToolOptionDef[] = [];
  const seen = new Set<string>();
  const pushOpt = (opt: ToolOptionDef) => {
    const key = opt.id.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    list.push(opt);
  };

  if (pool === 'artisan-fast') {
    for (const name of FAST_CRAFTING_ARTISANS_TOOLS) {
      pushOpt({
        id: name,
        label: name,
        category: "Artisan's Tools",
        description: FAST_CRAFTING_TOOL_DESCRIPTIONS[name],
      });
    }
  } else if (pool === 'artisan') {
    for (const name of ARTISANS_TOOLS) {
      pushOpt({ id: name, label: name, category: "Artisan's Tools" });
    }
  } else if (pool === 'musical') {
    for (const name of MUSICAL_INSTRUMENTS) {
      pushOpt({ id: name, label: name, category: 'Musical Instrument' });
    }
  } else if (pool === 'gaming') {
    for (const name of GAMING_SETS) {
      pushOpt({ id: name, label: name, category: 'Gaming Set' });
    }
  } else {
    for (const opt of ALL_TOOL_OPTIONS) pushOpt(opt);
  }

  for (const extra of extraNamedTools) {
    const formatted = formatToolProficiencyLabel(extra);
    if (!formatted) continue;
    const matched = ALL_TOOL_OPTIONS.find((o) => o.label.toLowerCase() === formatted.toLowerCase());
    pushOpt(matched ?? { id: formatted, label: formatted, category: 'Tool' });
  }

  return list;
}

/**
 * Inspect a Background's `toolProficiencies` and `description` ("Tool Proficiency:: ...")
 * to detect selectable Artisan's Tools, Musical Instruments, and Gaming Sets.
 */
export function getBackgroundToolChoiceSpecs(
  background: {
    id: string;
    name: string;
    toolProficiencies: string[];
    description: string;
  } | null
): ToolChoiceSpec[] {
  if (!background) return [];
  const specs: ToolChoiceSpec[] = [];
  const toolClauseMatch = background.description.match(
    /Tool Proficienc(?:y|ies)::\s*([^\n•]+)/i
  );
  const clause = toolClauseMatch ? toolClauseMatch[1].trim() : '';
  const fixedLower = new Set(background.toolProficiencies.map((t) => t.trim().toLowerCase()));

  // Check for combined OR / multi-category pickers in the background's tool clause first
  const hasArtisanText = /\bartisan'?s\s+tools?\b/i.test(clause) || fixedLower.has("artisan's tools");
  const hasMusicalText =
    /\bmusical\s+instruments?\b/i.test(clause) || fixedLower.has('musical instrument');
  const hasGamingText = /\bgaming\s+sets?\b/i.test(clause) || fixedLower.has('gaming set');

  const isChooseTwoFromAmong = /\bchoose\s+two\b/i.test(clause);
  const isOrChoice = /\bor\b/i.test(clause) && (Number(hasArtisanText) + Number(hasMusicalText) + Number(hasGamingText) >= 2 || /\bdisguise kit\b.*\bmusical instrument\b/i.test(clause));

  if (isChooseTwoFromAmong && (hasArtisanText || hasMusicalText || hasGamingText)) {
    const combined: ToolOptionDef[] = [];
    const seen = new Set<string>();
    const addAll = (opts: ToolOptionDef[]) => {
      for (const o of opts) {
        if (seen.has(o.id.toLowerCase())) continue;
        seen.add(o.id.toLowerCase());
        combined.push(o);
      }
    };
    if (hasArtisanText) addAll(buildToolOptionsForPool('artisan'));
    if (hasMusicalText) addAll(buildToolOptionsForPool('musical'));
    if (hasGamingText) addAll(buildToolOptionsForPool('gaming'));
    if (/\bthieves'? tools\b/i.test(clause)) {
      addAll([{ id: "Thieves' Tools", label: "Thieves' Tools", category: 'Tool' }]);
    }
    specs.push({
      slotId: `bg-tool-${background.id}-choice`,
      title: `${background.name} — Tool Proficiencies (Choose 2)`,
      sourceLabel: `${background.name} Background`,
      count: 2,
      options: combined,
      replacesGenericPlaceholders: ['gaming set', 'musical instrument', "artisan's tools"],
    });
    return specs;
  }

  if (isOrChoice) {
    const combined: ToolOptionDef[] = [];
    const seen = new Set<string>();
    const addAll = (opts: ToolOptionDef[]) => {
      for (const o of opts) {
        if (seen.has(o.id.toLowerCase())) continue;
        seen.add(o.id.toLowerCase());
        combined.push(o);
      }
    };
    if (hasArtisanText) addAll(buildToolOptionsForPool('artisan'));
    if (hasMusicalText) addAll(buildToolOptionsForPool('musical'));
    if (hasGamingText) addAll(buildToolOptionsForPool('gaming'));
    if (/\bdisguise kit\b/i.test(clause)) {
      addAll([{ id: 'Disguise Kit', label: 'Disguise Kit', category: 'Tool' }]);
    }
    if (/\bnavigator'?s tools\b/i.test(clause)) {
      addAll([{ id: "Navigator's Tools", label: "Navigator's Tools", category: 'Tool' }]);
    }
    if (combined.length > 0) {
      specs.push({
        slotId: `bg-tool-${background.id}-choice`,
        title: `${background.name} — Tool / Instrument Proficiency`,
        sourceLabel: `${background.name} Background`,
        count: 1,
        options: combined,
        replacesGenericPlaceholders: ['gaming set', 'musical instrument', "artisan's tools"],
      });
      return specs;
    }
  }

  if (hasArtisanText) {
    specs.push({
      slotId: `bg-tool-${background.id}-artisan`,
      title: `${background.name} — Artisan's Tools`,
      sourceLabel: `${background.name} Background`,
      count: 1,
      options: buildToolOptionsForPool('artisan'),
      replacesGenericPlaceholders: ["artisan's tools"],
    });
  }
  if (hasMusicalText) {
    specs.push({
      slotId: `bg-tool-${background.id}-musical`,
      title: `${background.name} — Musical Instrument`,
      sourceLabel: `${background.name} Background`,
      count: 1,
      options: buildToolOptionsForPool('musical'),
      replacesGenericPlaceholders: ['musical instrument'],
    });
  }
  if (hasGamingText) {
    specs.push({
      slotId: `bg-tool-${background.id}-gaming`,
      title: `${background.name} — Gaming Set`,
      sourceLabel: `${background.name} Background`,
      count: 1,
      options: buildToolOptionsForPool('gaming'),
      replacesGenericPlaceholders: ['gaming set'],
    });
  }

  return specs;
}

const WORD_TO_COUNT: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
};

/**
 * Inspect active feats to determine selectable tool / musical instrument / gaming set slots.
 * Handles Musician, Crafter, Artificer Initiate, Harper Agent, Prodigy, plus generic description fallback.
 * (Skilled's mixed Skill+Tool picker is built directly in `choiceSlots.ts` & `calculator.ts`.)
 */
export function getFeatToolChoiceSpecs(
  activeFeats: Array<{ id: string; name: string; edition?: Ruleset; description: string }>,
  ruleset: Ruleset,
  normalizeId: (raw: string) => string
): ToolChoiceSpec[] {
  const specs: ToolChoiceSpec[] = [];
  const seenSlots = new Set<string>();
  const pushSpec = (spec: ToolChoiceSpec) => {
    if (seenSlots.has(spec.slotId)) return;
    seenSlots.add(spec.slotId);
    specs.push(spec);
  };

  for (const feat of activeFeats) {
    const norm = normalizeId(feat.id || feat.name);
    const featIs2024 = (feat.edition ?? ruleset) === '2024';

    if (norm === 'musician') {
      pushSpec({
        slotId: 'feat-musician-instruments',
        title: 'Musician — Musical Instruments (Choose 3)',
        sourceLabel: 'Musician Feat',
        count: 3,
        options: buildToolOptionsForPool('musical'),
      });
      continue;
    }

    if (norm === 'crafter') {
      pushSpec({
        slotId: 'feat-crafter-tools',
        title: "Crafter — Artisan's Tools (Choose 3)",
        sourceLabel: featIs2024 ? 'Crafter Feat (Fast Crafting Table)' : 'Crafter Feat',
        count: 3,
        options: buildToolOptionsForPool(featIs2024 ? 'artisan-fast' : 'artisan'),
      });
      continue;
    }

    if (norm === 'artificer-initiate') {
      pushSpec({
        slotId: 'feat-artificer-initiate-tool',
        title: "Artificer Initiate — Artisan's Tool (Choose 1)",
        sourceLabel: 'Artificer Initiate Feat',
        count: 1,
        options: buildToolOptionsForPool('artisan'),
      });
      continue;
    }

    if (norm === 'harper-agent') {
      pushSpec({
        slotId: 'feat-harper-agent-instrument',
        title: 'Harper Agent — Musical Instrument (Choose 1)',
        sourceLabel: 'Harper Agent Feat',
        count: 1,
        options: buildToolOptionsForPool('musical'),
      });
      continue;
    }

    if (norm === 'prodigy') {
      pushSpec({
        slotId: 'feat-prodigy-tool',
        title: 'Prodigy — Tool Proficiency (Choose 1)',
        sourceLabel: 'Prodigy Feat',
        count: 1,
        options: buildToolOptionsForPool('all'),
      });
      continue;
    }

    // Skilled is handled as a combined Skill/Tool slot separately
    if (norm === 'skilled') continue;

    // Generic fallback for any supplement/custom feat granting selectable tool/instrument/gaming set proficiencies
    const desc = feat.description ?? '';
    const m = desc.match(
      /proficiency\s+with\s+(a|an|one|two|three|four)\s+(?:different\s+)?(?:(?:type|kind|set)\s+of\s+)?(musical\s+instruments?|artisan'?s\s+tools?|gaming\s+sets?|tools?)\s+of\s+your\s+choice/i
    );
    if (m) {
      const count = WORD_TO_COUNT[m[1].toLowerCase()] ?? 1;
      const rawKind = m[2].toLowerCase();
      const pool: 'artisan' | 'musical' | 'gaming' | 'all' = rawKind.includes('musical')
        ? 'musical'
        : rawKind.includes('artisan')
          ? 'artisan'
          : rawKind.includes('gaming')
            ? 'gaming'
            : 'all';
      const labelKind =
        pool === 'musical'
          ? 'Musical Instrument'
          : pool === 'artisan'
            ? "Artisan's Tools"
            : pool === 'gaming'
              ? 'Gaming Set'
              : 'Tool';
      pushSpec({
        slotId: `feat-${norm}-tools`,
        title: `${feat.name} — ${labelKind}${count > 1 ? ` (Choose ${count})` : ''}`,
        sourceLabel: `${feat.name} Feat`,
        count,
        options: buildToolOptionsForPool(pool),
      });
    }
  }

  return specs;
}

/**
 * Inspect resolved classes to determine selectable starting/multiclass tool & instrument slots
 * (e.g. Bard starting 3 Musical Instruments or multiclass 1 Musical Instrument, Monk 1 Artisan's Tool or Musical Instrument).
 */
export function getClassToolChoiceSpecs(
  resolvedClasses: Array<{ cls: { name: string; edition?: Ruleset }; isStarting: boolean }>
): ToolChoiceSpec[] {
  const specs: ToolChoiceSpec[] = [];
  for (const entry of resolvedClasses) {
    const nameLower = entry.cls.name.toLowerCase();
    if (nameLower === 'bard') {
      const count = entry.isStarting ? 3 : 1;
      specs.push({
        slotId: 'class-tool-bard-instruments',
        title: `Bard — Musical Instrument${count > 1 ? `s (Choose ${count})` : ' (Choose 1)'}`,
        sourceLabel: entry.isStarting ? 'Bard Starting Proficiencies' : 'Bard Multiclass',
        count,
        options: buildToolOptionsForPool('musical'),
        replacesGenericPlaceholders: [
          'one musical instrument of your choice',
          'choose one musical instrument',
          'musical instrument',
        ],
      });
    } else if (nameLower === 'monk' && entry.isStarting) {
      specs.push({
        slotId: 'class-tool-monk-tool',
        title: "Monk — Artisan's Tool or Musical Instrument (Choose 1)",
        sourceLabel: 'Monk Starting Proficiencies',
        count: 1,
        options: [
          ...buildToolOptionsForPool('artisan'),
          ...buildToolOptionsForPool('musical'),
        ],
      });
    }
  }
  return specs;
}

/** Fixed tool proficiencies granted automatically by starting classes (e.g., Rogue, Druid, Artificer). */
export function getStartingClassFixedToolProfs(
  startingClass: { name: string; edition?: Ruleset } | undefined,
  ruleset: Ruleset
): string[] {
  if (!startingClass) return [];
  const nameLower = startingClass.name.toLowerCase();
  const is2024 = (startingClass.edition ?? ruleset) === '2024';
  if (nameLower === 'rogue') return ["Thieves' Tools"];
  if (nameLower === 'druid') return ['Herbalism Kit'];
  if (nameLower === 'artificer') {
    return is2024 ? ["Tinker's Tools"] : ["Thieves' Tools", "Tinker's Tools"];
  }
  return [];
}

/**
 * Canonical weapon proficiency check shared across attack calculation,
 * Weapon Mastery eligibility, and Inventory catalog filtering.
 * Handles 2024 conditional martial proficiencies (e.g., Rogue: Finesse/Light; Monk: Light).
 */
export function isWeaponProficient(
  item: { name: string; weaponCategory?: string; properties?: string[] },
  weaponProfStrings: string[]
): boolean {
  const lowerProfs = weaponProfStrings.map((s) => s.toLowerCase());
  const itemName = item.name.toLowerCase();
  const propText = (item.properties ?? []).join(' ').toLowerCase();
  const isFinesse = propText.includes('finesse');
  const isLight = propText.includes('light');

  for (const p of lowerProfs) {
    if (item.weaponCategory === 'simple' && p.includes('simple')) return true;
    if (item.weaponCategory === 'martial' && p.includes('martial')) {
      if (p.includes('that have') || p.includes('finesse') || p.includes('light')) {
        if (p.includes('finesse') && isFinesse) return true;
        if (p.includes('light') && isLight) return true;
        continue;
      }
      return true;
    }
    if (
      !p.includes('that have') &&
      (p.includes(itemName) || itemName.includes(p.replace(/s$/, '')))
    ) {
      return true;
    }
  }
  return false;
}

/** Canonical item proficiency check for armor, shields, weapons, and general gear. */
export function isItemProficientForSheet(
  item: {
    name: string;
    category: string;
    armorCategory?: string;
    weaponCategory?: string;
    properties?: string[];
  },
  armorProficiencies: ArmorProficiencyFlags,
  weaponProfStrings: string[]
): boolean {
  if (item.category === 'shield') return armorProficiencies.shield;
  if (item.category === 'armor') {
    if (item.armorCategory === 'light') return armorProficiencies.light;
    if (item.armorCategory === 'medium') return armorProficiencies.medium;
    if (item.armorCategory === 'heavy') return armorProficiencies.heavy;
    return true;
  }
  if (item.category === 'weapon') {
    return isWeaponProficient(item, weaponProfStrings);
  }
  return true;
}

/**
 * Shared cross-slot & fixed-grant deduplication helper for ChoiceSlots
 * (used by Languages, Fighting Styles, and Tool/Instrument/Gaming Set slots).
 */
export function applyCrossSlotDeduplication(
  targetSlots: ChoiceSlot[],
  selections: Record<string, string[]>,
  opts: {
    normalize: (raw: string) => string;
    fixedSet?: Set<string>;
    skipId?: (id: string) => boolean;
    fixedReason?: string;
    elsewhereReason: string;
    preserveSelectedHere?: boolean;
    capToMaxSelections?: boolean;
  }
): void {
  if (targetSlots.length === 0) return;

  const selectedBySlot = new Map<string, Set<string>>();
  for (const slot of targetSlots) {
    const picked = new Set<string>();
    const rawList = selections[slot.id] ?? [];
    const list = opts.capToMaxSelections ? rawList.slice(0, slot.maxSelections) : rawList;
    for (const id of list) {
      if (opts.skipId?.(id)) continue;
      const norm = opts.normalize(id);
      if (norm) picked.add(norm);
    }
    selectedBySlot.set(slot.id, picked);
  }

  for (const slot of targetSlots) {
    const selectedHere = selectedBySlot.get(slot.id) ?? new Set<string>();
    const selectedElsewhere = new Set<string>();
    for (const [otherId, set] of selectedBySlot.entries()) {
      if (otherId === slot.id) continue;
      for (const norm of set) selectedElsewhere.add(norm);
    }

    slot.options = slot.options.map((opt) => {
      if (opts.skipId?.(opt.id)) return opt;
      const norm = opts.normalize(opt.id);
      if (!norm) return opt;
      const isSelectedHere = opts.preserveSelectedHere && selectedHere.has(norm);
      if (opts.fixedSet?.has(norm)) {
        return {
          ...opt,
          disabled: !isSelectedHere,
          disabledReason: opts.fixedReason ?? 'Already proficient',
        };
      }
      if (selectedElsewhere.has(norm)) {
        return {
          ...opt,
          disabled: !isSelectedHere,
          disabledReason: opts.elsewhereReason,
        };
      }
      return opt;
    });
  }
}



