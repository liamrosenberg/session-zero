import type {
  AbilityKey,
  ArmorCategory,
  CompendiumFeature,
  CompendiumSpell,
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

export interface PortentDieEntry {
  roll: number | null;
  used: boolean;
}

export interface AlchemistElixirEntry {
  id: string;
  roll: number;
  used: boolean;
}

export interface SubclassTrackerState {
  /** Barbarian Wild Heart / Totem Warrior Bear aspect toggle (default true) */
  barbarianBearAspect?: boolean;
  /** Barbarian Zealot Divine Fury damage type */
  zealotDamageType?: 'Radiant' | 'Necrotic';
  /** Barbarian Path of the Giant Elemental Cleaver damage type */
  giantElementType?: 'Acid' | 'Cold' | 'Fire' | 'Lightning' | 'Thunder';
  /** Barbarian Path of Wild Magic active Surge roll (1..8) */
  wildMagicSurgeRoll?: number | null;
  /** Barbarian Path of the Beast Form of the Beast weapon */
  beastFormWeapon?: 'bite' | 'claws' | 'tail';
  /** Barbarian Path of the Storm Herald chosen Storm Aura environment */
  stormHeraldAura?: 'desert' | 'sea' | 'tundra';
  /** Artificer Alchemist Experimental Elixirs inventory */
  alchemistElixirs?: AlchemistElixirEntry[];
  /** Artificer Armorer Armor Model */
  armorerModel?: 'guardian' | 'infiltrator';
  /** Artificer Artillerist Eldritch Cannon mode */
  artilleristCannonMode?: 'flamethrower' | 'force-ballista' | 'protector';
  /** Bard College of Spirits active rolled Tale from Beyond (1..12) */
  spiritsActiveTaleRoll?: number | null;
  /** Cleric Forge Domain Blessing of the Forge mode */
  forgeBlessingMode?: 'none' | 'armor' | 'weapon';
  /** Druid Circle of the Land active Terrain / Land Type */
  landDruidTerrain?: string;
  /** Druid Circle of the Shepherd active Spirit Totem */
  shepherdTotem?: 'bear' | 'hawk' | 'unicorn';
  /** Paladin Oath of the Noble Genies Lv 7 Aura of Elemental Shielding damage type */
  nobleGeniesAuraElement?: 'Acid' | 'Cold' | 'Fire' | 'Lightning' | 'Thunder';
  /** Monk Warrior of the Elements (2024) Elemental Attunement damage type */
  monkElementType?: 'Acid' | 'Cold' | 'Fire' | 'Lightning' | 'Thunder';
  /** Monk Way of the Ascendant Dragon Draconic Strike damage type */
  ascendantDragonElement?: 'Bludgeoning' | 'Acid' | 'Cold' | 'Fire' | 'Lightning' | 'Poison';
  /** Ranger Swarmkeeper Gathered Swarm active mode */
  swarmkeeperMode?: 'damage' | 'push' | 'move';
  /** Rogue Phantom Whispers of the Dead floating skill/tool proficiency */
  phantomWhisperProficiency?: string;
  /** Rogue Scion of the Three (FRHoF) Dread Allegiance */
  scionAllegiance?: 'bane' | 'bhaal' | 'myrkul';
  /** Sorcerer Divine Soul affinity */
  divineSoulAffinity?: 'good' | 'evil' | 'law' | 'chaos' | 'neutral';
  /** Sorcerer Lunar Sorcery active phase */
  lunarPhase?: 'full' | 'new' | 'crescent';
  /** Warlock The Genie patron kind */
  genieKind?: 'dao' | 'djinni' | 'efreeti' | 'marid';
  /** Wizard School of Transmutation Transmuter's Stone active mode */
  transmutersStone?:
    | 'darkvision'
    | 'speed'
    | 'con-save'
    | 'acid'
    | 'cold'
    | 'fire'
    | 'lightning'
    | 'thunder';
  /** Wizard Graviturgy Adjust Density mode */
  adjustDensityMode?: 'halve' | 'double';
  /** Warlock Vestige Patron (AU) chosen Cleric domain for Vestige Spells */
  vestigeDomain?: 'life' | 'light' | 'trickery' | 'war';
  /** Warlock Vestige Patron (AU) companion creature type */
  vestigeType?: 'celestial' | 'fiend' | 'undead';
  /** Druid Circle of the Moon 2014 Beast Form HP pool */
  moonBeastHpCurrent?: number;
  moonBeastHpMax?: number;
  moonBeastFormName?: string;
  /** Druid Circle of Stars active Starry Form */
  starryForm?: 'archer' | 'chalice' | 'dragon' | null;
  /** Wildfire Spirit / Beast Master / Drakewarden companion current HP (legacy single-companion field) */
  companionHp?: number | null;
  /** Per-companion current HP keyed by companion ID (supports multiclass characters with multiple companions) */
  companionHpById?: Record<string, number | null>;
  /** Ranger Beast Master Primal Companion form */
  beastMasterForm?: 'land' | 'sky' | 'sea';
  /** Ranger Drakewarden Draconic Essence */
  drakeEssence?: 'Acid' | 'Cold' | 'Fire' | 'Lightning' | 'Poison';
  /** Sorcerer Clockwork Soul / Aberrant Mind bonus spell swaps (lowercase orig name -> spell ID) */
  sorcererBonusSpellSwaps?: Record<string, string>;
  /** Wizard School of Abjuration Arcane Ward current HP */
  arcaneWardHp?: number | null;
  /** Wizard School of Divination Portent dice slots */
  portentDice?: PortentDieEntry[];
  /** 2024 Barbarian Brutal Strike selected rider effect(s) (1 at Lv 9+, up to 2 at Lv 17+) */
  brutalStrikeRiders?: BrutalStrikeRiderId[];
}

export type BrutalStrikeRiderId = 'forceful' | 'hamstring' | 'staggering' | 'sundering';

export interface PendingCharacterTransfer {
  fromUsername: string;
  toUsername: string;
  requestedAt: string;
}

export type CompanionCreatureType =
  | 'Celestial'
  | 'Fey'
  | 'Fiend'
  | 'Beast'
  | 'Construct'
  | 'Dragon'
  | 'Elemental';

export type CompanionEssence = 'Acid' | 'Cold' | 'Fire' | 'Lightning' | 'Poison';

export interface WildShapeKnownForm {
  monsterId: string;
  name: string;
  source: string;
  cr: string;
  size?: string;
  speed?: string;
  ac?: number;
}

export type HomebrewActionType = 'passive' | 'action' | 'bonus' | 'reaction';

export interface HomebrewOverrides {
  acBonus?: number;
  acOverride?: number | null;
  maxHpBonus?: number;
  speedBonus?: number;
  initiativeBonus?: number;
  allSavesBonus?: number;
  spellAttackBonus?: number;
  spellSaveDcBonus?: number;
  customResistances?: string[];
  customImmunities?: string[];
  customLanguages?: string[];
  customProficiencies?: string[];
}

export interface HomebrewFeature {
  id: string;
  name: string;
  sourceLabel?: string;
  description: string;
  actionType?: HomebrewActionType;
  maxUses?: number;
  recharge?: 'short' | 'long';
}

export interface HomebrewSpell {
  id: string;
  name: string;
  level: number;
  school?: string;
  castingTime: string;
  range: string;
  components: string;
  duration: string;
  concentration?: boolean;
  ritual?: boolean;
  description: string;
  alwaysPrepared?: boolean;
  damageOrEffect?: string;
}

export interface CharacterHomebrew {
  overrides?: HomebrewOverrides;
  customFeatures?: HomebrewFeature[];
  customSpells?: HomebrewSpell[];
}

export interface CharacterFamiliarState {
  monsterId: string;
  monsterSource: string;
  monsterName: string;
  customName?: string;
  creatureType: CompanionCreatureType;
  currentHp?: number;
  maxHp?: number;
  tempHp?: number;
  ac?: number;
  speed?: string;
  dismissed?: boolean;
}

export interface CharacterCompanion {
  id: string;
  kind: 'familiar' | 'subclass_pet' | 'custom';
  templateId?: string;
  summonSource?: 'wild-companion' | 'find-familiar';
  name: string;
  form?: string;
  creatureType?: CompanionCreatureType;
  essence?: CompanionEssence;
  monsterId?: string;
  currentHp: number;
  maxHp: number;
  tempHp: number;
  ac: number;
  notes?: string;
  active: boolean;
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
  /** Pending two-step ownership transfer request awaiting recipient accept/deny */
  pendingTransfer?: PendingCharacterTransfer | null;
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
  /** Wizard Level-Up Spellbook spell IDs (capped at 6 + 2 * (wizardLevel - 1); prepared subset in choices.selections['spells-<wizardClassId>']) */
  wizardSpellbook: string[];
  /** Uncapped Wizard spells copied in play from scrolls or found spellbooks */
  copiedSpells?: string[];
  /** User-defined custom resources (magic item charges, campaign abilities, homebrew pools) */
  customResources: CustomResourceEntry[];
  notes: string;
  /** Structured roleplay & session notes (backward-compatible default) */
  rpNotes?: CharacterRpNotes;
  /** Character familiars, subclass pets, mounts, and custom companions */
  companions?: CharacterCompanion[];
  /** Dedicated Find Familiar state (synced with the primary Find Familiar entry in companions) */
  familiar?: CharacterFamiliarState | null;
  /** 2024 Druid Wild Shape Known Forms */
  wildShapeKnownForms?: WildShapeKnownForm[];
  /** Currently active Wild Shape Beast monsterId (e.g. "Wolf|XMM"), or null if not transformed */
  activeWildShapeFormId?: string | null;
  /** 2024 Barbarian Lv 11 Relentless Rage CON save DC (starts at 10, +5 per trigger, resets on Short/Long Rest) */
  relentlessRageDc?: number;
  /** Manually added custom / setting-specific languages (preserved across editions) */
  customLanguages?: string[];
  /** Custom / Homebrew stat overrides, features/actions, and spells */
  homebrew?: CharacterHomebrew;
  /** Subclass-specific live play trackers & configuration */
  subclassTrackers?: SubclassTrackerState;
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
  | 'weapon-mastery'
  | 'tool-proficiency'
  | 'language';

export interface ChoiceOption {
  id: string;
  label: string;
  subtitle?: string;
  source?: string;
  group?: string;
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
    secondaryGroupCollapsible?: boolean;
    secondaryGroupLabel?: string;
  };
}

export interface ComputedAbility {
  key: AbilityKey;
  label: string;
  base: number;
  bonus: number;
  total: number;
  /** Natural ability score before magic-item overrides (used for ASI cap validation) */
  naturalTotal?: number;
  /** Effective natural ability cap (20, or raised by Primal Champion / Body and Mind / Epic Boon) */
  cap?: number;
  modifier: number;
  sources: string[];
  /** Advantage on ability checks with this ability (e.g. Rage -> STR checks) */
  checkAdvantage?: boolean;
  checkAdvantageSources?: string[];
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
  disadvantageReason?: string;
  autoFail?: boolean;
  autoFailReason?: string;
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
  minRoll?: number;
  minRollReason?: string;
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

export type WizardSpellbookOrigin = 'level-up' | 'subclass' | 'copied';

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
  spellAttackAdvantage?: string;
  canRitualCast?: boolean;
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
  canRitualCast?: boolean;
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
  /** Always-prepared / always-known subclass & class-feature spells (Cleric Domain, Paladin Oath/Smite/Steed, 2024 Ranger Favored Enemy, 2024 Warlock Patron, Sorcerer Bloodline, 2024 Wizard Spell Mastery & Signature Spells) */
  subclassSpells: Array<
    ComputedSpellEntry & {
      subclassName: string;
      className: string;
      freeCastBadge?: string;
      freeCastTooltip?: string;
      spellMasteryAtWill?: boolean;
      signatureResourceId?: string;
    }
  >;
  /** 2014 Warlock Patron Expanded Spell List available to pick & cast */
  expandedPatronSpells: Array<ComputedSpellEntry & { subclassName: string; className: string }>;
  /** Warlock Mystic Arcanum (Lv 6, 7, 8, 9 single-use 1/Long Rest spells) */
  mysticArcanum: Array<ComputedSpellEntry & { arcanumLevel: number; expended: boolean }>;
  /** Unified Wizard Spellbook entries (Level-Up + Subclass Savant + Copied) with prepared status & origin tag */
  wizardSpellbook: Array<
    ComputedSpellEntry & {
      prepared: boolean;
      classId: string;
      origin: WizardSpellbookOrigin;
      overBudget?: boolean;
      alwaysPreparedReason?: string;
      freeCastBadge?: string;
      freeCastTooltip?: string;
      spellMasteryAtWill?: boolean;
      signatureResourceId?: string;
    }
  >;
  /** Custom / Homebrew spells added via the Homebrew Escape Hatch */
  customSpells: Array<
    ComputedSpellEntry & {
      alwaysPrepared?: boolean;
      damageOrEffect?: string;
      sourceLabel: string;
    }
  >;
  wizardClassId?: string | null;
  wizardLevel?: number;
  wizardMaxSpellLevel?: number;
  wizardSpellbookExpectedCount?: number;
  wizardLevelUpCap?: number;
  wizardLevelUpCount?: number;
  wizardSubclassSpellCount?: number;
  wizardCopiedSpellCount?: number;
  wizardSavantSchool?: string | null;
  wizardSavantIs2024?: boolean;
  wizardPreparedLimit?: number;
  /** Count of manually prepared Wizard Spellbook spells (excluding Always Prepared Spell Mastery / Signature Spells) */
  wizardPreparedCount?: number;
  /** Precomputed cumulative per-spell-level budget for the Wizard's Level-Up Spellbook */
  wizardLevelUpBudget?: WizardSpellbookBudget;
}

export interface WizardSpellbookBudget {
  wizardLevel: number;
  maxWizardSpellLevel: number;
  totalCap: number;
  totalUsed: number;
  totalRemaining: number;
  /** Minimum number of Lv 1 spells required when filling totalCap (totalCap - capAtLeast[2]) */
  minRequiredLevel1: number;
  /** Cumulative capacity for spells of level >= k (keys 1..9) */
  capAtLeast: Record<number, number>;
  /** Count of currently selected spells with level >= k (keys 1..9) */
  usedAtLeast: Record<number, number>;
  /** Signed remaining capacity capAtLeast[k] - usedAtLeast[k] (negative when over-cap) */
  remAtLeast: Record<number, number>;
  /** Maximum additional spells of exact level m currently allowed: max(0, min(remAtLeast[1..m])) */
  remainingForLevel: Record<number, number>;
  /** Convenience boolean map: true iff a candidate spell of level m can currently be added */
  canAddLevel: Record<number, boolean>;
  /** True if any tier k (1..9) currently exceeds capAtLeast[k] */
  isOverCap: boolean;
  /** Tiers k (1..9) where usedAtLeast[k] > capAtLeast[k] */
  overCapTiers: number[];
}

export interface WildShapeLimits2024 {
  unlocked: boolean;
  druidLevel: number;
  isCircleOfTheMoon: boolean;
  maxKnownForms: number;
  maxCrNumeric: number;
  maxCrLabel: string;
  allowFlySpeed: boolean;
  tempHp: number;
  durationHours: number;
  moonAcFloor: number | null;
}

export interface ComputedDeathSaveMeta {
  proficient: boolean;
  bonus: number;
  disadvantage: boolean;
  disadvantageReason?: string;
  exhaustionPenalty: number;
  /** Summary chips (e.g., "+5 (Disciplined Survivor)", "Disadv (Exhaustion 3+)", "−4 (Exhaustion)") */
  badges: Array<{ label: string; title: string; emphasis?: boolean }>;
}

export interface ComputedSorcererBonusSwapMeta {
  subclassName: string;
  rules: {
    label: string;
    schools: string[];
    classes: string[];
  };
  unlockedGrants: Array<{ spellName: string; level: number }>;
  eligibleSpells: CompendiumSpell[];
}

export interface ComputedAttack {
  instanceId: string;
  itemId: string;
  name: string;
  attackBonus: number;
  damage: string;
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
  advantageReason?: string;
  /** Shown when forgoing Advantage (e.g. 2024 Barbarian Brutal Strike: "Forgo Adv (1/turn)") */
  forgoAdvantageNote?: string;
  disadvantage?: boolean;
  disadvantageReason?: string;
  bonusDieNote?: string;
  notes?: string[];
}

export interface ComputedSpeciesAction {
  id: string;
  name: string;
  sourceLabel: string;
  actionType: 'Action' | 'Bonus Action' | 'Reaction' | 'Attack' | 'Special';
  attackBonus?: number;
  abilityUsed?: AbilityKey;
  saveDc?: number;
  saveAbility?: string;
  damageOrEffect?: string;
  rangeOrArea?: string;
  resourceId?: string;
  usesLabel?: string;
  summary: string;
}

export interface ComputedClassAction {
  id: string;
  name: string;
  sourceLabel: string;
  actionType: 'Action' | 'Bonus Action' | 'Reaction' | 'Special';
  rangeOrArea?: string;
  resourceId?: string;
  usesLabel?: string;
  summary: string;
}

export interface ComputedOnHitBonus {
  id: string;
  label: string;
  damage: string;
  damageTypes: string;
  frequency: string;
  appliesTo: string;
}

export interface ComputedCantripBonus {
  id: string;
  className: 'Cleric' | 'Druid';
  label: string;
  damageBonus: number;
  extraNote?: string;
  tempHpGrant?: number;
  rangeBoostFt?: number;
}

export interface ComputedBrutalStrikeMeta {
  unlocked: boolean;
  active: boolean;
  bonusDie: '1d10' | '2d10';
  maxRiders: 1 | 2;
  availableRiders: Array<{
    id: BrutalStrikeRiderId;
    label: string;
    unlockLevel: number;
    summary: string;
  }>;
  selectedRiders: BrutalStrikeRiderId[];
}

export interface ComputedRelentlessRageMeta {
  unlocked: boolean;
  rageActive: boolean;
  dc: number;
  conSaveBonus: number;
  recoveryHp: number;
  barbarianLevel: number;
  hasPersistentRage: boolean;
  is2024?: boolean;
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
  hasDisadvantage?: boolean;
  disadvantageReason?: string;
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
  attunementWarning?: string;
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
  /** Optional nested breakdown items (e.g. consolidated Paladin Aura modifiers) */
  subItems?: Array<{ label: string; effect: string }>;
}

export interface ComputedCompanionStatblock {
  id: string;
  kind:
    | 'wildfire-spirit'
    | 'primal-companion'
    | 'drake-companion'
    | 'eldritch-cannon'
    | 'steel-defender'
    | 'dancing-item'
    | 'hound-of-ill-omen'
    | 'manifest-mind'
    | 'vestige-companion';
  name: string;
  subtitle: string;
  maxHp: number;
  currentHp: number;
  ac: number;
  speed: string;
  attackName: string;
  attackBonus: number;
  attackDamage: string;
  specialTitle?: string;
  specialSummary?: string;
  variantKind?: 'beast-master' | 'drakewarden' | 'artillerist-cannon' | 'vestige-type';
  activeVariant?: string;
  /** Optional Temp HP roll formula (e.g., Artillerist Protector Cannon) */
  tempHpAction?: {
    dieCount?: number;
    dieFaces: number;
    flatBonus: number;
    label: string;
  };
}

export interface ComputedSubclassMeta {
  /** Artificer Alchemist */
  alchemist?: {
    freeElixirCount: number;
    elixirs: AlchemistElixirEntry[];
    alchemicalSavantBonus: number | null;
  };
  /** Artificer Armorer */
  armorer?: {
    model: 'guardian' | 'infiltrator';
    defensiveFieldTempHp: number;
  };
  /** Artificer Artillerist */
  artillerist?: {
    cannonMode: 'flamethrower' | 'force-ballista' | 'protector';
    hasArcaneFirearm: boolean;
    arcaneFirearmActive: boolean;
  };
  /** Artificer Cartographer (EFA) */
  cartographer?: {
    atlasHolders: number;
    guidedPrecisionBonus: number | null;
  };
  /** Barbarian Wild Heart / Totem Warrior */
  hasWildHeartBear?: boolean;
  wildHeartIs2024?: boolean;
  bearAspectActive?: boolean;
  /** Barbarian Zealot */
  zealot?: {
    level: number;
    bonusDice: string;
    flatBonus: number;
    damageType: 'Radiant' | 'Necrotic';
  };
  /** Barbarian Path of the Giant */
  giant?: {
    level: number;
    rageReachBonus: number;
    rageSize: 'Large' | 'Huge';
    hasElementalCleaver: boolean;
    cleaverDice: string;
    elementType: 'Acid' | 'Cold' | 'Fire' | 'Lightning' | 'Thunder';
  };
  /** Barbarian Path of Wild Magic */
  barbarianWildMagic?: {
    activeRoll: number | null;
  };
  /** Barbarian Path of the World Tree (2024) */
  worldTree?: {
    selfTempHp: number;
    allyTempHpDice: string;
  };
  /** Barbarian Path of the Ancestral Guardian */
  ancestralGuardian?: {
    spiritShieldDice: string | null;
  };
  /** Barbarian Path of the Beast */
  beastBarbarian?: {
    weapon: 'bite' | 'claws' | 'tail';
    pb: number;
  };
  /** Barbarian Path of the Storm Herald */
  stormHerald?: {
    aura: 'desert' | 'sea' | 'tundra';
    desertDamage: number;
    seaDice: string;
    tundraTempHp: number;
    saveDc: number;
  };
  /** Barbarian Path of the Battlerager */
  battlerager?: {
    recklessAbandonTempHp: number | null;
  };
  /** Bard College of Eloquence */
  eloquenceBard?: {
    biDieLabel: string;
  };
  /** Bard College of Glamour */
  glamourBard?: {
    is2024: boolean;
    flatTempHp: number;
    biDieFaces: number;
    label: string;
  };
  /** Bard College of Valor */
  valorBard?: {
    biDieLabel: string;
  };
  /** Bard College of Swords */
  swordsBard?: {
    biDieLabel: string;
    hasMastersFlourish: boolean;
  };
  /** Bard College of Creation */
  creationBard?: {
    biDieLabel: string;
  };
  /** Bard College of Spirits */
  spiritsBard?: {
    biDieFaces: number;
    biDieLabel: string;
    activeTaleRoll: number | null;
  };
  /** Bard College of the Moon (FRHoF) */
  moonBard?: {
    biDieLabel: string;
    hasBlessingOfMoonlight: boolean;
  };
  /** Cleric Life Domain */
  lifeDomainDisciple?: boolean;
  /** Cleric Forge Domain */
  forgeDomain?: {
    blessingMode: 'none' | 'armor' | 'weapon';
    hasSoulOfTheForge: boolean;
  };
  /** Cleric Grave Domain */
  graveDomain?: boolean;
  /** Cleric Knowledge Domain */
  knowledgeDomain?: {
    hasVisionsOfThePast: boolean;
  };
  /** Cleric Nature Domain */
  natureDomain?: {
    hasDampenElements: boolean;
  };
  /** Cleric Order Domain */
  orderDomain?: boolean;
  /** Cleric Death Domain */
  deathDomain?: {
    touchOfDeathBonus: number;
  };
  /** Cleric Twilight Domain */
  twilightSanctuary?: {
    clericLevel: number;
    formula: string;
    active: boolean;
  };
  /** Druid Circle of the Land */
  landDruid?: {
    ruleset: '2014' | '2024';
    terrain: string;
    naturalRecoveryMaxLevels: number;
  };
  /** Druid Circle of Spores */
  sporesDruid?: {
    symbioticActive: boolean;
    symbioticTempHp: number;
    haloDice: string;
  };
  /** Druid Circle of the Sea (2024) */
  seaDruid?: {
    wrathActive: boolean;
    wrathDice: string;
    saveDc: number;
    emanationFeet: number;
    hasStormborn?: boolean;
  };
  /** Druid Circle of the Shepherd */
  shepherdDruid?: {
    totem: 'bear' | 'hawk' | 'unicorn';
    bearTempHp: number;
    unicornHeal: number;
  };
  /** Fighter Banneret / Purple Dragon Knight */
  banneret?: {
    rallyingCryHeal: number;
    inspiringSurgeAllies: number;
  };
  /** Paladin Oath of the Noble Genies (FRHoF) */
  nobleGenies?: {
    hasAura: boolean;
    auraElement: 'Acid' | 'Cold' | 'Fire' | 'Lightning' | 'Thunder';
    hasElementalRebuke: boolean;
    rebukeChaMod: number;
  };
  /** Monk Warrior of the Elements (2024) */
  elementsMonk2024?: {
    attuned: boolean;
    element: 'Acid' | 'Cold' | 'Fire' | 'Lightning' | 'Thunder';
  };
  /** Monk Way of the Ascendant Dragon */
  ascendantDragonMonk?: {
    element: 'Bludgeoning' | 'Acid' | 'Cold' | 'Fire' | 'Lightning' | 'Poison';
    breathDice: string;
    saveDc: number;
  };
  /** Monk Way of the Drunken Master */
  drunkenMaster?: boolean;
  /** Monk Way of the Long Death */
  longDeathMonk?: {
    touchOfDeathTempHp: number;
  };
  /** Ranger Swarmkeeper */
  swarmkeeper?: {
    active: boolean;
    mode: 'damage' | 'push' | 'move';
    saveDc: number;
    damageDice?: string;
  };
  /** Ranger Winter Walker (FRHoF) */
  winterWalker?: {
    rangerLevel: number;
    polarDice: string;
    huntersRimeFormula: string;
  };
  /** Ranger Hollow Warden (RHW) */
  hollowWarden?: {
    wrathActive: boolean;
    acBonus: number;
    hasHungeringMight: boolean;
    wisMod: number;
  };
  /** Rogue Thief */
  thiefRogue?: {
    jumpBonusFt: number;
  };
  /** Rogue Scout */
  scoutRogue?: boolean;
  /** Rogue Phantom */
  phantomRogue?: {
    floatingProficiency: string;
    wailsDice: string;
  };
  /** Rogue Mastermind */
  mastermindRogue?: boolean;
  /** Rogue Scion of the Three (FRHoF) */
  scionRogue?: {
    allegiance: 'bane' | 'bhaal' | 'myrkul';
    resistance: string;
    cantrip: string;
    hasStrikeFear: boolean;
    hasMurderousIntent: boolean;
  };
  /** Sorcerer Divine Soul */
  divineSoul?: {
    affinity: 'good' | 'evil' | 'law' | 'chaos' | 'neutral';
    bonusSpellName: string;
  };
  /** Sorcerer Lunar Sorcery */
  lunarSorcery?: {
    phase: 'full' | 'new' | 'crescent';
    phaseLabel: string;
    schools: string;
  };
  /** Sorcerer Storm Sorcery */
  stormSorcery?: {
    hasHeartOfTheStorm: boolean;
    heartDamage: number;
  };
  /** Sorcerer Spellfire Sorcery (FRHoF) */
  spellfireSorcery?: {
    bolsteringFormula: string;
    bolsteringFlatBonus: number;
    radiantFireDice: string;
    hasAbsorbSpells: boolean;
  };
  /** Warlock The Hexblade */
  hexblade?: {
    curseActive: boolean;
    curseHealOnKill: number;
  };
  /** Warlock The Fiend */
  fiendWarlock?: {
    darkOnesBlessingTempHp: number;
  };
  /** Warlock The Celestial */
  celestialWarlock?: {
    radiantSoulBonus: number | null;
  };
  /** Warlock The Genie */
  genieWarlock?: {
    kind: 'dao' | 'djinni' | 'efreeti' | 'marid';
    damageType: string;
    wrathBonus: number;
  };
  /** Warlock The Great Old One */
  gooWarlock?: {
    is2024: boolean;
  };
  /** Warlock The Undead */
  undeadWarlock?: {
    formActive: boolean;
    tempHpFormula: string;
    warlockLevel: number;
  };
  /** Warlock The Undying */
  undyingWarlock?: boolean;
  /** Sorcerer Pyromancer (PSK) */
  pyromancerSorcery?: {
    heartOfFireDamage: number;
    hasFireInTheVeins: boolean;
    pyromancersFuryDamage: number | null;
    hasFierySoul: boolean;
  };
  /** Warlock Vestige Patron (AU) */
  vestigeWarlock?: {
    domain: 'life' | 'light' | 'trickery' | 'war';
    type: 'celestial' | 'fiend' | 'undead';
    damageType: string;
    hasVestigePower: boolean;
  };
  /** Wizard School of Evocation / Evoker */
  evocationWizard?: {
    hasSculptSpells: boolean;
    hasPotentCantrip: boolean;
    empoweredIntBonus: number | null;
  };
  /** Wizard Order of Scribes */
  scribesWizard?: boolean;
  /** Wizard School of Necromancy */
  necromancyWizard?: {
    wizardLevel: number;
    pb: number;
    hasUndeadThralls: boolean;
  };
  /** Wizard School of Illusion / Illusionist */
  illusionWizard?: {
    is2024: boolean;
    hasMalleable: boolean;
    hasPhantasmalCreatures: boolean;
  };
  /** Wizard School of Enchantment / Enchanter */
  enchantmentWizard?: {
    is2024: boolean;
    hasSplitEnchantment: boolean;
    hasInstinctiveCharm: boolean;
  };
  /** Wizard School of Transmutation */
  transmutationWizard?: {
    hasStone: boolean;
    stoneMode:
      | 'darkvision'
      | 'speed'
      | 'con-save'
      | 'acid'
      | 'cold'
      | 'fire'
      | 'lightning'
      | 'thunder';
  };
  /** Wizard Graviturgy Magic */
  graviturgyWizard?: {
    adjustActive: boolean;
    mode: 'halve' | 'double';
    hasGravityWell: boolean;
  };
  /** Druid Circle of the Moon */
  moonDruid?: {
    is2024: boolean;
    druidLevel: number;
    maxCr: number;
    moonlightTempHp: number;
    circleFormsAc: number;
    beastHpCurrent: number;
    beastHpMax: number;
    beastFormName: string;
  };
  /** Druid Circle of Stars */
  starsDruid?: {
    druidLevel: number;
    activeForm: 'archer' | 'chalice' | 'dragon' | null;
    dieLabel: string;
    wisMod: number;
  };
  /** Primary Companion Statblock (first entry of `companions`, retained for backward compatibility) */
  companion?: ComputedCompanionStatblock | null;
  /** All active Companion Statblocks (supports multiclass characters with multiple companions) */
  companions?: ComputedCompanionStatblock[];
  /** Sorcerer Wild Magic */
  sorcererWildMagic?: {
    tidesOfChaosExpended: boolean;
  };
  /** Wizard School of Abjuration */
  arcaneWard?: {
    maxHp: number;
    currentHp: number;
    wizardLevel: number;
  };
  /** Wizard School of Divination */
  portent?: {
    slotCount: number;
    dice: PortentDieEntry[];
  };
  /** Wizard War Magic */
  arcaneDeflection?: boolean;
  /** Initiative Advantage sources (Twilight Vigilant Blessing, 2024 Assassin, 2024 Invisible, etc.) */
  initiativeAdvantageSources?: string[];
  /** Initiative Disadvantage sources (Non-proficient armor/shield, 2014 Exhaustion, 2024 Incapacitated) */
  initiativeDisadvantageSources?: string[];
}

export interface CharacterSheet {
  state: CharacterState;
  totalLevel: number;
  classes: ComputedClassSummary[];
  classSummaryLabel: string;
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
  deathSaveMeta: ComputedDeathSaveMeta;
  wildShapeLimits2024: WildShapeLimits2024;
  sorcererBonusSwapMeta?: ComputedSorcererBonusSwapMeta | null;
  passivePerception: number;
  passiveInsight: number;
  passiveInvestigation: number;
  attacks: ComputedAttack[];
  speciesActions: ComputedSpeciesAction[];
  classActions: ComputedClassAction[];
  customActions: ComputedClassAction[];
  onHitBonuses: ComputedOnHitBonus[];
  cantripBonuses: ComputedCantripBonus[];
  brutalStrikeMeta?: ComputedBrutalStrikeMeta;
  relentlessRageMeta?: ComputedRelentlessRageMeta;
  inventory: ComputedInventoryItem[];
  totalWeight: number;
  spellcasting: ComputedSpellcasting;
  choiceSlots: ChoiceSlot[];
  activeFeatures: Array<CompendiumFeature & { className: string }>;
  customFeatures: HomebrewFeature[];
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
  subclassMeta: ComputedSubclassMeta;
  proficiencies: {
    armor: string[];
    weapons: string[];
    tools: string[];
    languages: string[];
    custom?: string[];
  };
}
