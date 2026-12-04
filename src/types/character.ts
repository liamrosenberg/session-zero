import type {
  AbilityKey,
  CompendiumFeature,
  Ruleset,
  SkillKey,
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

export interface AsiChoiceValue {
  mode: 'asi' | 'feat';
  /** Ability score increases when mode === 'asi' (e.g. { str: 2 } or { str: 1, con: 1 }) */
  asiIncreases?: Partial<Record<AbilityKey, number>>;
  /** Selected feat ID when mode === 'feat' */
  featId?: string;
  /** Optional +1 ability bonus granted by a half-feat */
  featAbilityBonus?: AbilityKey;
}

export interface BackgroundAbilityBonusChoice {
  mode: '+2/+1' | '+1/+1/+1';
  plusTwo?: AbilityKey;
  plusOne?: AbilityKey;
  threeOnes?: AbilityKey[];
}

export interface CharacterChoices {
  /** Map from ChoiceSlot.id -> selected option IDs (skills, expertise, fighting styles, spells, optional features) */
  selections: Record<string, string[]>;
  /** Map from ASI ChoiceSlot.id -> ASI or Feat decision */
  asiChoices: Record<string, AsiChoiceValue>;
  /** 2024 background ability score distribution (or 2014 custom lineage/race bonus) */
  backgroundAbilityBonus?: BackgroundAbilityBonusChoice;
}

export interface CharacterState {
  id: string;
  name: string;
  ruleset: Ruleset;
  level: number;
  classId: string;
  subclassId: string | null;
  backgroundId: string | null;
  /** Base ability scores before background/ASI/feat bonuses */
  baseAbilities: Record<AbilityKey, number>;
  /** Equipment affecting AC calculations */
  armorId: ArmorPresetId;
  hasShield: boolean;
  /** Optional manual overrides / notes */
  hpMethod: 'average' | 'max';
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
  /** Optional metadata for specialized slot UIs */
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

export interface ComputedSpellcasting {
  enabled: boolean;
  ability: AbilityKey | null;
  abilityLabel: string | null;
  spellSaveDC: number | null;
  spellAttackBonus: number | null;
  /** 9-element array of slot counts for spell levels 1..9 */
  spellSlots: number[];
  /** Warlock Pact Magic slots if applicable */
  pactSlots: { count: number; slotLevel: number } | null;
  maxSpellLevel: number;
  cantripsLimit: number;
  spellsLimit: number;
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

export interface ActiveMechanicNote {
  featureId: string;
  label: string;
  effect: string;
}

export interface CharacterSheet {
  state: CharacterState;
  className: string;
  subclassName: string | null;
  backgroundName: string | null;
  hitDie: number;
  proficiencyBonus: number;
  abilities: Record<AbilityKey, ComputedAbility>;
  savingThrows: Record<AbilityKey, ComputedSavingThrow>;
  skills: ComputedSkill[];
  maxHp: number;
  hpBreakdown: string[];
  armorClass: number;
  acFormula: string;
  initiative: number;
  initiativeBreakdown: string[];
  speed: number;
  speedBreakdown: string[];
  passivePerception: number;
  spellcasting: ComputedSpellcasting;
  choiceSlots: ChoiceSlot[];
  activeFeatures: CompendiumFeature[];
  activeFeats: Array<{ id: string; name: string; description: string }>;
  activeFightingStyles: Array<{ id: string; name: string; description: string }>;
  activeMechanics: ActiveMechanicNote[];
  proficiencies: {
    armor: string[];
    weapons: string[];
    tools: string[];
  };
}
