export type Ruleset = '2014' | '2024';

export type AbilityKey = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';

export type SkillKey =
  | 'acrobatics'
  | 'animal_handling'
  | 'arcana'
  | 'athletics'
  | 'deception'
  | 'history'
  | 'insight'
  | 'intimidation'
  | 'investigation'
  | 'medicine'
  | 'nature'
  | 'perception'
  | 'performance'
  | 'persuasion'
  | 'religion'
  | 'sleight_of_hand'
  | 'stealth'
  | 'survival';

export type CasterProgression = 'full' | 'half' | 'third' | 'pact' | 'artificer' | 'none';

export interface InnateSpellGrant {
  spellName: string;
  unlockLevel: number;
  usage: string; // e.g., "At-will", "Cantrip", "1/Long Rest", "PB/Long Rest"
  sourceLabel?: string;
}

export interface CompendiumFeature {
  /** Stable normalized slug id used by mechanicsOverlay.ts (e.g. "unarmored-defense") */
  id: string;
  name: string;
  level: number;
  source: string;
  edition: Ruleset;
  description: string;
  /** True when this feature represents a subclass selection milestone */
  isSubclassFeature?: boolean;
}

export interface SubclassSpellGrant {
  spellName: string;
  /** Class level when unlocked (for prepared/known/innate) OR spell level 1..9 (for expanded) */
  unlockLevel: number;
  mode: 'prepared' | 'known' | 'expanded' | 'innate';
  usage?: string;
  /** Optional variant/patron/affinity block name (e.g., "Good", "Dao", "Djinni") */
  variant?: string;
}

export interface CompendiumSubclass {
  id: string;
  name: string;
  shortName: string;
  className: string;
  classSource: string;
  source: string;
  edition: Ruleset;
  spellcastingAbility?: AbilityKey;
  casterProgression?: CasterProgression;
  additionalSpells?: SubclassSpellGrant[];
  features: CompendiumFeature[];
}

export interface MulticlassProficiencies {
  armor: string[];
  weapons: string[];
  tools: string[];
  skills?: {
    choose: number;
    from: SkillKey[];
  };
}

export interface StartingEquipmentPackage {
  id: string;
  label: string;
  items: Array<{ name: string; quantity: number }>;
  goldCp: number;
}

export interface DefenseProfile {
  resistances: string[];
  immunities: string[];
  vulnerabilities: string[];
  conditionImmunities: string[];
}

export interface CompendiumClass {
  id: string;
  name: string;
  source: string;
  edition: Ruleset;
  hitDie: number;
  primaryAbilities: AbilityKey[];
  savingThrows: AbilityKey[];
  armorProficiencies: string[];
  weaponProficiencies: string[];
  skillChoices: {
    choose: number;
    from: SkillKey[];
  };
  multiclassProficiencies: MulticlassProficiencies;
  startingEquipment?: StartingEquipmentPackage[];
  subclassTitle: string;
  subclassLevel: number;
  spellcastingAbility?: AbilityKey;
  casterProgression: CasterProgression;
  asiLevels: number[];
  fightingStyleLevels: number[];
  expertiseLevels: Array<{ level: number; count: number }>;
  cantripProgression?: number[];
  spellsKnownProgression?: number[];
  preparesSpells?: 'full' | 'half' | 'table' | 'known' | 'none';
  features: CompendiumFeature[];
  subclasses: CompendiumSubclass[];
}

export interface SpeciesSpeed {
  walk: number;
  fly?: number;
  swim?: number;
  climb?: number;
}

export interface SpeciesTrait {
  name: string;
  description: string;
}

export interface LanguageChoiceSpec {
  choose: number;
  pool?: 'standard' | 'any';
  from?: string[];
}

export interface SpeciesSubOption {
  id: string;
  name: string;
  source: string;
  kind: 'subrace' | 'lineage' | 'ancestry';
  /** Overrides or adds to base species fields */
  speed?: Partial<SpeciesSpeed>;
  darkvision?: number;
  languages?: string[];
  languageChoices?: LanguageChoiceSpec[];
  abilityBonuses?: Partial<Record<AbilityKey, number>>;
  abilityChoice?: {
    from: AbilityKey[];
    count: number;
    amount: number;
  };
  skillProficiencies?: SkillKey[];
  skillChoices?: {
    choose: number;
    from: SkillKey[];
  };
  weaponProficiencies?: string[];
  armorProficiencies?: string[];
  defenses?: Partial<DefenseProfile>;
  bonusFeat?: 'origin' | 'any';
  traits: SpeciesTrait[];
  innateSpells?: InnateSpellGrant[];
  /** Subrace overwrite metadata from 5etools (`overwrite` / `entries[].data.overwrite`) */
  replacesAbilities?: boolean;
  replacesLanguages?: boolean;
  replacesSkills?: boolean;
  replacesTraitNames?: string[];
}

export interface CompendiumRace {
  id: string;
  name: string;
  baseRaceName: string;
  source: string;
  edition: Ruleset;
  size: string;
  speed: SpeciesSpeed;
  darkvision?: number;
  languages: string[];
  languageChoices?: LanguageChoiceSpec[];
  abilityBonuses?: Partial<Record<AbilityKey, number>>;
  abilityChoice?: {
    from: AbilityKey[];
    count: number;
    amount: number;
  };
  skillProficiencies: SkillKey[];
  skillChoices?: {
    choose: number;
    from: SkillKey[];
  };
  weaponProficiencies: string[];
  armorProficiencies: string[];
  defenses?: Partial<DefenseProfile>;
  bonusFeat?: 'origin' | 'any';
  traits: SpeciesTrait[];
  innateSpells?: InnateSpellGrant[];
  /** Label for sub-option selector, e.g. "Subrace", "Fiendish Legacy", "Elven Lineage", "Draconic Ancestry" */
  subOptionLabel?: string;
  subOptions?: SpeciesSubOption[];
}

export interface CompendiumBackground {
  id: string;
  name: string;
  source: string;
  edition: Ruleset;
  skillProficiencies: SkillKey[];
  skillChoices?: {
    choose: number;
    from: SkillKey[];
  };
  toolProficiencies: string[];
  languages?: string[];
  languageChoices?: LanguageChoiceSpec[];
  abilityOptions?: AbilityKey[];
  originFeat?: string;
  /** Optional feat category choice (e.g. "DG" for Ravenloft Dark Gift backgrounds) */
  originFeatCategory?: string;
  featureName?: string;
  startingEquipment?: StartingEquipmentPackage[];
  description: string;
}

export interface CompendiumFeat {
  id: string;
  name: string;
  source: string;
  edition: Ruleset;
  category?: 'O' | 'G' | 'FS' | 'EB' | string;
  prerequisite?: string;
  abilityBonuses?: Array<{
    choose?: { from: AbilityKey[]; count: number; amount: number };
    fixed?: Partial<Record<AbilityKey, number>>;
  }>;
  languages?: string[];
  languageChoices?: LanguageChoiceSpec[];
  description: string;
}

export interface CompendiumSpell {
  id: string;
  name: string;
  source: string;
  edition: Ruleset;
  level: number;
  school: string;
  castingTime: string;
  range: string;
  components: string;
  duration: string;
  concentration: boolean;
  ritual: boolean;
  classes: string[];
  description: string;
  atHigherLevels?: string;
  scalingLevelDice?: {
    label?: string;
    scaling: Record<string, string>;
  };
}

export interface InvocationPrerequisiteData {
  warlockLevel?: number;
  pactBoon?: 'Blade' | 'Chain' | 'Tome' | 'Talisman' | string;
  requiredInvocations?: string[];
  requiredSpells?: string[];
  /** 2024 Agonizing Blast / Eldritch Spear / Repelling Blast: requires a Warlock cantrip that deals damage */
  damageCantrip?: boolean;
  /** 2024 Repelling Blast: requires a Warlock cantrip that deals damage via an attack roll */
  damageCantripAttackRoll?: boolean;
}

export interface CompendiumOptionalFeature {
  id: string;
  name: string;
  source: string;
  edition: Ruleset;
  featureTypes: string[];
  prerequisite?: string;
  prerequisiteData?: InvocationPrerequisiteData;
  costLabel?: string;
  innateSpells?: InnateSpellGrant[];
  description: string;
}

export type ItemCategory = 'armor' | 'shield' | 'weapon' | 'gear';
export type ArmorCategory = 'light' | 'medium' | 'heavy' | 'shield';

export interface CompendiumItem {
  id: string;
  name: string;
  source: string;
  edition: Ruleset;
  category: ItemCategory;
  armorCategory?: ArmorCategory;
  ac?: number;
  maxDexBonus?: number | null; // null = uncapped, 2 = medium, 0 = heavy
  strengthReq?: number;
  stealthDisadvantage?: boolean;
  weaponCategory?: 'simple' | 'martial';
  weaponRangeType?: 'melee' | 'ranged';
  damage?: string;
  versatileDamage?: string;
  damageType?: string;
  properties?: string[];
  mastery?: string;
  masteryDescription?: string;
  range?: string;
  weight?: number;
  valueCp?: number;
  description?: string;
  /** Magic item metadata & mechanical bonuses */
  isMagic?: boolean;
  rarity?: string;
  requiresAttunement?: boolean;
  attunementRequirement?: string;
  magicBonus?: number;
  acBonus?: number;
  savingThrowBonus?: number;
  spellAttackBonus?: number;
  spellSaveDcBonus?: number;
  /** Static ability score overrides (e.g., Amulet of Health -> { con: 19 }, Belt of Giant Strength -> { str: 27 }) */
  abilityOverrides?: Partial<Record<AbilityKey, number>>;
  /** Charge-based magic item tracking (e.g., Staff of Power -> 20 charges, recharge Dawn 2d8 + 4) */
  charges?: number;
  rechargeNote?: string;
  /** Spells castable through this magic item */
  attachedSpells?: Array<{ spellName: string; usage: string }>;
}

export interface CompendiumManifest {
  generatedAt: string;
  sourceType: '5etools-src' | 'starter-seed';
  counts: {
    classes: number;
    subclasses: number;
    races: number;
    backgrounds: number;
    feats: number;
    spells: number;
    optionalFeatures: number;
    items: number;
    magicItems?: number;
    monsters?: number;
  };
  files: Record<string, { bytes: number }>;
  /** Distinct bestiary source codes (keeps monsters-index.json lazy-loaded while exposing monster-only sources in Campaign Settings) */
  monsterSources?: string[];
  /** Official 2024-edition sourcebook codes recognized at ingest */
  sources2024?: string[];
  /** Complete human-readable sourcebook titles generated from 5etools books.json & adventures.json */
  sourceLabels?: Record<string, string>;
}

export interface CompendiumData {
  manifest: CompendiumManifest;
  classes: CompendiumClass[];
  races: CompendiumRace[];
  backgrounds: CompendiumBackground[];
  feats: CompendiumFeat[];
  spells: CompendiumSpell[];
  optionalFeatures: CompendiumOptionalFeature[];
  items: CompendiumItem[];
}
