import type {
  AbilityKey,
  ArmorCategory,
  CompendiumFeature,
  Ruleset,
  SkillKey,
  SpeciesSpeed,
  SpeciesTrait,
} from './compendium';

export type ArmorPresetId =
  | 'none'
  | 'padded'
  | 'leather'
  | 'studded-leather'
  | 'hide'
  | 'chain-shirt'
  | 'scale-mail'
  | 'breastplate'
  | 'half-plate'
  | 'ring-mail'
  | 'chain-mail'
  | 'splint'
  | 'plate';

export interface CharacterClassEntry {
  classId: string;
  subclassId?: string | null;
  level: number;
}

export interface InventoryItemEntry {
  instanceId: string;
  itemId: string;
  quantity: number;
  equipped: boolean;
  attuned?: boolean;
}

export interface CustomItemDefinition {
  id: string;
  name: string;
  category: 'armor' | 'shield' | 'weapon' | 'gear';
  armorCategory?: ArmorCategory;
  baseAc?: number;
  maxDexBonus?: number | null;
  magicBonus?: number;
  damage?: string;
  versatileDamage?: string;
  damageType?: string;
  weaponCategory?: 'simple' | 'martial';
  weaponRangeType?: 'melee' | 'ranged';
  properties?: string[];
  range?: string;
  /** General bonuses when equipped (e.g. Ring/Cloak of Protection) */
  acBonus?: number;
  savingThrowBonus?: number;
  requiresAttunement?: boolean;
  weight?: number;
  description?: string;
}

export interface CurrencyPouch {
  cp: number;
  sp: number;
  ep: number;
  gp: number;
  pp: number;
}

export type HpMethod = 'average' | 'rolled' | 'custom';

export interface AsiChoiceValue {
  mode: 'asi' | 'feat';
  asiIncreases?: Partial<Record<AbilityKey, number>>;
  featId?: string;
  featAbilityBonus?: AbilityKey;
}

export interface BackgroundAbilityBonusChoice {
  mode: '+2/+1' | '+1/+1/+1';
  plusTwo?: AbilityKey;
  plusOne?: AbilityKey;
  threeOnes?: AbilityKey[];
}

export interface CharacterChoices {
  selections: Record<string, string[]>;
  asiChoices: Record<string, AsiChoiceValue>;
  backgroundAbilityBonus?: BackgroundAbilityBonusChoice;
}

export interface CharacterState {
  id: string;
  name: string;
  ruleset: Ruleset;
  speciesId: string | null;
  speciesSubOptionId?: string | null;
  classes: CharacterClassEntry[];
  backgroundId: string | null;
  baseAbilities: Record<AbilityKey, number>;
  /** Legacy armor preset fields kept optional for backward-compatible saves */
  armorId: ArmorPresetId;
  hasShield: boolean;
  /** Equipment & inventory */
  inventory: InventoryItemEntry[];
  customItems: CustomItemDefinition[];
  currency: CurrencyPouch;
  /** HP calculation mode & live combat HP tracking */
  hpMethod: HpMethod;
  hpRolls?: number[];
  customBaseHp?: number | null;
  /** Null means full (tracks Max HP); integer tracks damaged/current HP */
  currentHp: number | null;
  tempHp: number;
  /** Live spell slot expenditure tracking */
  expendedSpellSlots: Record<number, number>;
  expendedPactSlots: number;
  notes: string;
  choices: CharacterChoices;
}

export type ChoiceSlotKind =
  | 'skill'
  | 'expertise'
  | 'fighting-style'
  | 'asi'
  | 'cantrips'
  | 'spells'
  | 'background-ability'
  | 'species-ability'
  | 'origin-feat'
  | 'optional-feature';

export interface ChoiceOption {
  id: string;
  label: string;
  subtitle?: string;
  description?: string;
  disabled?: boolean;
  disabledReason?: string;
}

export interface ChoiceSlot {
  id: string;
  kind: ChoiceSlotKind;
  title: string;
  sourceLabel: string;
  unlockLevel: number;
  maxSelections: number;
  options: ChoiceOption[];
  meta?: {
    allowedAbilities?: AbilityKey[];
    maxSpellLevel?: number;
    spellListLabel?: string;
  };
}

export interface ComputedAbility {
  key: AbilityKey;
  label: string;
  base: number;
  bonus: number;
  total: number;
  modifier: number;
  sources: string[];
}

export interface ComputedSavingThrow {
  ability: AbilityKey;
  label: string;
  proficient: boolean;
  bonus: number;
  breakdown: string;
}

export interface ComputedSkill {
  key: SkillKey;
  label: string;
  ability: AbilityKey;
  proficiency: 'none' | 'half' | 'proficient' | 'expertise';
  bonus: number;
  sources: string[];
}

export interface ComputedClassSummary {
  classId: string;
  className: string;
  subclassId: string | null;
  subclassName: string | null;
  level: number;
  hitDie: number;
  isStarting: boolean;
}

export interface ComputedInnateSpell {
  id: string;
  name: string;
  level: number;
  school?: string;
  castingTime?: string;
  usage: string;
  sourceLabel: string;
}

export interface ComputedClassSpellcasting {
  classId: string;
  className: string;
  ability: AbilityKey;
  abilityLabel: string;
  spellSaveDC: number;
  spellAttackBonus: number;
  maxSpellLevel: number;
  cantripsLimit: number;
  spellsLimit: number;
  isPactMagic: boolean;
  selectedCantrips: Array<{ id: string; name: string; school: string; castingTime: string }>;
  selectedSpells: Array<{
    id: string;
    name: string;
    level: number;
    school: string;
    castingTime: string;
    concentration: boolean;
    ritual: boolean;
  }>;
}

export interface ComputedSpellcasting {
  enabled: boolean;
  isMulticlassCaster: boolean;
  effectiveCasterLevel: number;
  ability: AbilityKey | null;
  abilityLabel: string | null;
  spellSaveDC: number | null;
  spellAttackBonus: number | null;
  casters: ComputedClassSpellcasting[];
  spellSlots: number[];
  pactSlots: { count: number; slotLevel: number } | null;
  maxSpellLevel: number;
  cantripsLimit: number;
  spellsLimit: number;
  selectedCantrips: Array<{
    id: string;
    name: string;
    school: string;
    castingTime: string;
    className: string;
  }>;
  selectedSpells: Array<{
    id: string;
    name: string;
    level: number;
    school: string;
    castingTime: string;
    concentration: boolean;
    ritual: boolean;
    className: string;
  }>;
  /** Unlocked spells granted automatically by Species/Lineage or Eldritch Invocations */
  innateSpells: ComputedInnateSpell[];
  /** Always-prepared / always-known subclass spells (Cleric Domain, Paladin Oath, 2024 Warlock Patron, Sorcerer Bloodline) */
  subclassSpells: Array<{
    id: string;
    name: string;
    level: number;
    school?: string;
    castingTime?: string;
    concentration?: boolean;
    subclassName: string;
    className: string;
  }>;
  /** 2014 Warlock Patron Expanded Spell List available to pick & cast */
  expandedPatronSpells: Array<{
    id: string;
    name: string;
    level: number;
    school?: string;
    subclassName: string;
    className: string;
  }>;
}

export interface ComputedAttack {
  instanceId: string;
  itemId: string;
  name: string;
  attackBonus: number;
  damage: string;
  versatileDamage?: string;
  damageType: string;
  abilityUsed: AbilityKey;
  proficient: boolean;
  properties: string[];
  range?: string;
}

export interface ComputedInventoryItem {
  instanceId: string;
  itemId: string;
  name: string;
  category: 'armor' | 'shield' | 'weapon' | 'gear';
  armorCategory?: ArmorCategory;
  quantity: number;
  equipped: boolean;
  attuned?: boolean;
  requiresAttunement?: boolean;
  isCustom?: boolean;
  proficient: boolean | null; // null for general gear
  weight: number;
  summary: string;
  description?: string;
}

export interface ArmorProficiencyFlags {
  light: boolean;
  medium: boolean;
  heavy: boolean;
  shield: boolean;
}

export interface ComputedSpeciesInfo {
  id: string;
  name: string;
  subOptionId: string | null;
  subOptionName: string | null;
  source: string;
  size: string;
  speed: SpeciesSpeed;
  darkvision?: number;
  languages: string[];
  traits: SpeciesTrait[];
}

export interface ActiveMechanicNote {
  featureId: string;
  label: string;
  effect: string;
}

export interface CharacterSheet {
  state: CharacterState;
  totalLevel: number;
  classes: ComputedClassSummary[];
  classSummaryLabel: string;
  hitDiceLabel: string;
  /** Ordered hit die sizes for each character level 1..totalLevel (for Rolled HP UI) */
  levelHitDice: Array<{ level: number; className: string; hitDie: number; defaultRoll: number }>;
  species: ComputedSpeciesInfo | null;
  backgroundName: string | null;
  proficiencyBonus: number;
  abilities: Record<AbilityKey, ComputedAbility>;
  savingThrows: Record<AbilityKey, ComputedSavingThrow>;
  skills: ComputedSkill[];
  maxHp: number;
  currentHp: number;
  tempHp: number;
  hpBreakdown: string[];
  armorClass: number;
  acFormula: string;
  armorProficiencies: ArmorProficiencyFlags;
  armorProficiencyWarning: string | null;
  initiative: number;
  initiativeBreakdown: string[];
  speed: SpeciesSpeed;
  speedBreakdown: string[];
  passivePerception: number;
  attacks: ComputedAttack[];
  inventory: ComputedInventoryItem[];
  totalWeight: number;
  spellcasting: ComputedSpellcasting;
  choiceSlots: ChoiceSlot[];
  activeFeatures: Array<CompendiumFeature & { className: string }>;
  activeFeats: Array<{ id: string; name: string; description: string }>;
  activeFightingStyles: Array<{ id: string; name: string; description: string }>;
  activeOptionalFeatures: Array<{ id: string; name: string; source: string; description: string }>;
  activeMechanics: ActiveMechanicNote[];
  proficiencies: {
    armor: string[];
    weapons: string[];
    tools: string[];
    languages: string[];
  };
}
