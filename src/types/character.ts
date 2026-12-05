import type {
  AbilityKey,
  ArmorCategory,
  CompendiumFeature,
  DefenseProfile,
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
  isPactWeapon?: boolean;
  isBondedWeapon?: boolean;
  isQuestItem?: boolean;
}

export interface CharacterRpNotes {
  sessionScratchpad: string;
  npcsAndFactions: string;
  activeQuests: string;
  personalityTraits: string;
  ideals: string;
  bonds: string;
  flaws: string;
  appearance: string;
}

export interface CustomResourceEntry {
  id: string;
  name: string;
  max: number;
  current: number;
  recharge: 'short' | 'long' | 'none';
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
  mastery?: string;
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
  /** +1 Ability sub-choice when a bonus species feat (e.g., 2014 Variant Human half-feat) grants a choice ability bonus */
  bonusFeatAbility?: AbilityKey;
}

export interface DeathSavesState {
  successes: number;
  failures: number;
}

export interface CharacterState {
  id: string;
  name: string;
  /** Optional campaign linkage (null/undefined = Standalone Character) */
  campaignId?: string | null;
  /** Username of the player who owns this character */
  ownerUsername?: string | null;
  /** Usernames granted edit access to this individual character sheet */
  editorUsernames?: string[];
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
  /** Death saving throws (0..3 each) */
  deathSaves: DeathSavesState;
  /** Active 5e conditions and Exhaustion level (0..6) */
  conditions: string[];
  exhaustion: number;
  /** Heroic Inspiration toggle */
  heroicInspiration: boolean;
  /** Active combat buff toggles (e.g., rage, reckless-attack, sneak-attack, bladesong, mage-armor, bless, shield-of-faith) */
  activeBuffs: string[];
  /** Currently concentrated spell name, or null */
  concentratingSpell: string | null;
  /** Live spell slot, mystic arcanum, class resource & hit dice expenditure tracking */
  expendedSpellSlots: Record<number, number>;
  expendedPactSlots: number;
  expendedMysticArcanum: Record<number, boolean>;
  expendedResources: Record<string, number>;
  expendedHitDice: Record<string, number>;
  /** Wizard Spellbook spell IDs (prepared subset stored in choices.selections['spells-<wizardClassId>']) */
  wizardSpellbook: string[];
  /** User-defined custom resources (magic item charges, campaign abilities, homebrew pools) */
  customResources: CustomResourceEntry[];
  notes: string;
  /** Structured roleplay & session notes (backward-compatible default) */
  rpNotes?: CharacterRpNotes;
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
  | 'optional-feature'
  | 'weapon-mastery';

export interface ChoiceOption {
  id: string;
  label: string;
  subtitle?: string;
  source?: string;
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
    reminderNote?: string;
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
  advantage?: boolean;
  advantageReason?: string;
  disadvantage?: boolean;
  bonusDieNote?: string;
}

export interface ComputedSkill {
  key: SkillKey;
  label: string;
  ability: AbilityKey;
  proficiency: 'none' | 'half' | 'proficient' | 'expertise';
  bonus: number;
  sources: string[];
  advantage?: boolean;
  advantageReason?: string;
  disadvantage?: boolean;
  disadvantageReason?: string;
}

export interface ComputedClassSummary {
  classId: string;
  className: string;
  subclassId: string | null;
  subclassName: string | null;
  level: number;
  hitDie: number;
  isStarting: boolean;
  prerequisiteWarning?: string | null;
}

export interface ComputedSpellEntry {
  id: string;
  name: string;
  level: number;
  school?: string;
  castingTime?: string;
  range?: string;
  components?: string;
  duration?: string;
  concentration?: boolean;
  ritual?: boolean;
  description?: string;
  atHigherLevels?: string;
  scalingLevelDice?: {
    label?: string;
    scaling: Record<string, string>;
  };
}

export interface ComputedInnateSpell extends ComputedSpellEntry {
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
  selectedCantrips: ComputedSpellEntry[];
  selectedSpells: ComputedSpellEntry[];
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
  selectedCantrips: Array<ComputedSpellEntry & { className: string }>;
  selectedSpells: Array<ComputedSpellEntry & { className: string }>;
  /** Unlocked spells granted automatically by Species/Lineage or Eldritch Invocations */
  innateSpells: ComputedInnateSpell[];
  /** Always-prepared / always-known subclass spells (Cleric Domain, Paladin Oath, 2024 Warlock Patron, Sorcerer Bloodline) */
  subclassSpells: Array<ComputedSpellEntry & { subclassName: string; className: string }>;
  /** 2014 Warlock Patron Expanded Spell List available to pick & cast */
  expandedPatronSpells: Array<ComputedSpellEntry & { subclassName: string; className: string }>;
  /** Warlock Mystic Arcanum (Lv 6, 7, 8, 9 single-use 1/Long Rest spells) */
  mysticArcanum: Array<ComputedSpellEntry & { arcanumLevel: number; expended: boolean }>;
  /** Wizard Spellbook entries with prepared status (Rituals castable even when unprepared) */
  wizardSpellbook: Array<ComputedSpellEntry & { prepared: boolean; classId: string }>;
  wizardClassId?: string | null;
  wizardMaxSpellLevel?: number;
  wizardSpellbookExpectedCount?: number;
  wizardPreparedLimit?: number;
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
  masteryName?: string;
  masteryDescription?: string;
  isPactWeapon?: boolean;
  isBondedWeapon?: boolean;
  isSpellAttack?: boolean;
  isUnarmedStrike?: boolean;
  critRange?: number;
  advantage?: boolean;
  disadvantage?: boolean;
  bonusDieNote?: string;
  notes?: string[];
}

export interface AvailableCombatBuff {
  id: string;
  label: string;
  category: 'class' | 'party';
  summary: string;
  active: boolean;
}

export interface ConcentrationMeta {
  conSaveBonus: number;
  hasAdvantage: boolean;
  advantageSources: string[];
  bonusNotes: string[];
}

export interface ComputedResource {
  id: string;
  name: string;
  sourceLabel: string;
  max: number;
  expended: number;
  remaining: number;
  /** 'short' resets all on SR; 'long' resets all on LR; 'short-1-long-all' restores 1 on SR and all on LR */
  recharge: 'short' | 'long' | 'short-1-long-all';
  /** Optional secondary annotation e.g. "d8" or "+2 Rage Damage" */
  note?: string;
  /** True for large numeric pools like Lay on Hands or high-level Ki/Sorcery Points */
  useCounter?: boolean;
  /** True for unlimited pools (e.g., Level 20 Barbarian Rage) */
  unlimited?: boolean;
}

export interface ComputedHitDiePool {
  die: string; // e.g. "d10"
  faces: number;
  total: number;
  expended: number;
  remaining: number;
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
  isPactWeapon?: boolean;
  isBondedWeapon?: boolean;
  isQuestItem?: boolean;
  isMagic?: boolean;
  rarity?: string;
  requiresAttunement?: boolean;
  attunementRequirement?: string;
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
  hitDicePools: ComputedHitDiePool[];
  /** Ordered hit die sizes for each character level 1..totalLevel (for Rolled HP UI) */
  levelHitDice: Array<{ level: number; className: string; hitDie: number; defaultRoll: number }>;
  resources: ComputedResource[];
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
  spellcastingBlockedReasons: string[];
  initiative: number;
  initiativeBreakdown: string[];
  speed: SpeciesSpeed;
  speedBreakdown: string[];
  speedPenaltyNote?: string | null;
  senses: string[];
  defenses: DefenseProfile;
  hasPactOfTheBlade: boolean;
  hasWeaponBond: boolean;
  attunement: {
    count: number;
    limit: number;
    exceeded: boolean;
  };
  multiclassWarnings: string[];
  availableBuffs: AvailableCombatBuff[];
  concentrationMeta: ConcentrationMeta;
  passivePerception: number;
  passiveInsight: number;
  passiveInvestigation: number;
  attacks: ComputedAttack[];
  inventory: ComputedInventoryItem[];
  totalWeight: number;
  spellcasting: ComputedSpellcasting;
  choiceSlots: ChoiceSlot[];
  activeFeatures: Array<CompendiumFeature & { className: string }>;
  activeFeats: Array<{ id: string; name: string; description: string }>;
  activeFightingStyles: Array<{ id: string; name: string; description: string }>;
  activeOptionalFeatures: Array<{
    id: string;
    name: string;
    source: string;
    description: string;
    costLabel?: string;
    categoryLabel?: string;
  }>;
  activeMechanics: ActiveMechanicNote[];
  proficiencies: {
    armor: string[];
    weapons: string[];
    tools: string[];
    languages: string[];
  };
}
