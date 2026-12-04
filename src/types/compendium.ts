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
  features: CompendiumFeature[];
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
  subclassTitle: string;
  subclassLevel: number;
  spellcastingAbility?: AbilityKey;
  casterProgression: CasterProgression;
  /** Levels at which this class grants an ASI / Feat slot */
  asiLevels: number[];
  /** Levels at which this class grants a Fighting Style choice */
  fightingStyleLevels: number[];
  /** Levels at which this class grants Expertise choices and how many skills per unlock */
  expertiseLevels: Array<{ level: number; count: number }>;
  /** Cantrips known by class level (index 0 = level 1, length 20) */
  cantripProgression?: number[];
  /** Spells known or prepared count by class level (if fixed table) */
  spellsKnownProgression?: number[];
  /** Whether the class prepares spells using Ability Mod + Level (or half level) in 2014 */
  preparesSpells?: 'full' | 'half' | 'table' | 'known' | 'none';
  features: CompendiumFeature[];
  subclasses: CompendiumSubclass[];
}

export interface CompendiumBackground {
  id: string;
  name: string;
  source: string;
  edition: Ruleset;
  skillProficiencies: SkillKey[];
  toolProficiencies: string[];
  /** 2024 backgrounds list 3 allowed abilities for +2/+1 or +1/+1/+1 */
  abilityOptions?: AbilityKey[];
  /** 2024 backgrounds grant an Origin Feat by name */
  originFeat?: string;
  featureName?: string;
  description: string;
}

export interface CompendiumFeat {
  id: string;
  name: string;
  source: string;
  edition: Ruleset;
  category?: 'O' | 'G' | 'FS' | 'EB' | string; // Origin, General, Fighting Style, Epic Boon
  prerequisite?: string;
  abilityBonuses?: Array<{
    choose?: { from: AbilityKey[]; count: number; amount: number };
    fixed?: Partial<Record<AbilityKey, number>>;
  }>;
  description: string;
}

export interface CompendiumSpell {
  id: string;
  name: string;
  source: string;
  edition: Ruleset;
  level: number; // 0 = cantrip, 1..9
  school: string;
  castingTime: string;
  range: string;
  components: string;
  duration: string;
  concentration: boolean;
  ritual: boolean;
  /** Normalized lowercase class names that can cast this spell */
  classes: string[];
  description: string;
}

export interface CompendiumOptionalFeature {
  id: string;
  name: string;
  source: string;
  edition: Ruleset;
  /** 5etools featureType codes such as ["FS:F"], ["EI"], ["MM"], ["MV:B"] */
  featureTypes: string[];
  prerequisite?: string;
  description: string;
}

export interface CompendiumManifest {
  generatedAt: string;
  sourceType: '5etools-src' | 'starter-seed';
  counts: {
    classes: number;
    subclasses: number;
    backgrounds: number;
    feats: number;
    spells: number;
    optionalFeatures: number;
  };
  files: Record<string, { bytes: number }>;
}

export interface CompendiumData {
  manifest: CompendiumManifest;
  classes: CompendiumClass[];
  backgrounds: CompendiumBackground[];
  feats: CompendiumFeat[];
  spells: CompendiumSpell[];
  optionalFeatures: CompendiumOptionalFeature[];
}
