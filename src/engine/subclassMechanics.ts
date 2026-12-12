import type { CompendiumClass, CompendiumSubclass, Ruleset } from '../types/compendium';
import { SOURCES_2024_CODES } from '../data/sources';

const SUBCLASS_2024_SOURCES = new Set<string>(
  SOURCES_2024_CODES.map((s) => s.toUpperCase())
);

/**
 * Determines whether a class entry uses 2024 rules mechanics vs. legacy 2014 rules.
 * Prefers the class's explicit edition when present, falling back to the character's ruleset.
 */
export function isClass2024(
  cls: Pick<CompendiumClass, 'edition'> | null | undefined,
  fallbackRuleset: Ruleset
): boolean {
  if (!cls) return fallbackRuleset === '2024';
  return cls.edition ? cls.edition === '2024' : fallbackRuleset === '2024';
}

/** Shared Barbarian Rage damage scaling (2014 & 2024). */
export function getBarbarianRageDamage(barbLevel: number): number {
  return barbLevel >= 16 ? 4 : barbLevel >= 9 ? 3 : 2;
}

/** Shared 2024 Ranger Favored Enemy (Hunter's Mark) free casts per Long Rest. */
export function get2024HuntersMarkFreeCasts(rangerLevel: number): number {
  return rangerLevel >= 17
    ? 6
    : rangerLevel >= 13
      ? 5
      : rangerLevel >= 9
        ? 4
        : rangerLevel >= 5
          ? 3
          : 2;
}

/** Shared Psionic Energy Dice count & die size for Psi Warrior Fighter & Soulknife Rogue. */
export function getPsionicEnergyDice(
  classLevel: number,
  proficiencyBonus: number,
  is2024: boolean
): { max: number; die: string } {
  const max = is2024
    ? classLevel >= 17
      ? 12
      : classLevel >= 13
        ? 10
        : classLevel >= 9
          ? 8
          : classLevel >= 5
            ? 6
            : 4
    : proficiencyBonus * 2;
  const die = classLevel >= 17 ? 'd12' : classLevel >= 11 ? 'd10' : classLevel >= 5 ? 'd8' : 'd6';
  return { max, die };
}

/**
 * Determines whether a selected subclass uses 2024 rules mechanics vs. legacy 2014 rules.
 * Checks the subclass's own sourcebook first so picking a legacy 2014 subclass (PHB/XGE/TCE/etc.)
 * on a 2024 class still runs its authentic 2014 feature mechanics.
 */
export function isSubclass2024(
  subclass: CompendiumSubclass | null | undefined,
  fallbackRuleset: Ruleset = '2014'
): boolean {
  if (!subclass) return fallbackRuleset === '2024';
  const src = (subclass.source ?? '').trim().toUpperCase();
  if (SUBCLASS_2024_SOURCES.has(src)) return true;
  if (src) return false;
  return fallbackRuleset === '2024';
}

/**
 * Determines whether a subclass ID (e.g. `ranger-beast-master-xphb`, `artificer-battle-smith-efa`)
 * uses 2024 rules mechanics when only the ID string is available on `ComputedClassSummary`.
 */
export function isSubclassId2024(
  subclassId: string | null | undefined,
  fallbackRuleset: Ruleset = '2014'
): boolean {
  if (!subclassId) return fallbackRuleset === '2024';
  const parts = subclassId.trim().split('-');
  const suffix = (parts[parts.length - 1] ?? '').toUpperCase();
  if (SUBCLASS_2024_SOURCES.has(suffix)) return true;
  if (suffix) return false;
  return fallbackRuleset === '2024';
}

/**
 * In 2024 rules, EVERY class unlocks its subclass at Level 3 (even when a legacy 2014 subclass
 * whose features list Level 1 or Level 2 is selected on a 2024 class).
 * In 2014 rules, classes unlock at their native subclassLevel (1, 2, or 3).
 */
export function getEffectiveSubclassUnlockLevel(cls: CompendiumClass, ruleset: Ruleset): number {
  return ruleset === '2024' ? Math.max(3, cls.subclassLevel) : cls.subclassLevel;
}

export interface WildMagicSurgeEntry {
  roll: number;
  title: string;
  summary: string;
}

export const BARBARIAN_WILD_MAGIC_TABLE: WildMagicSurgeEntry[] = [
  {
    roll: 1,
    title: 'Shadowy Tendrils',
    summary: 'Each creature within 30 ft makes a CON save or takes 1d12 Necrotic; you gain 1d12 Temp HP.',
  },
  {
    roll: 2,
    title: 'Fey Teleport',
    summary: 'Teleport up to 30 ft to an unoccupied space you can see (repeatable as a Bonus Action).',
  },
  {
    roll: 3,
    title: 'Intangible Spirit',
    summary: 'Summon a spirit within 5 ft of a creature (30 ft); explodes for 1d6 Force (DEX save) as a BA.',
  },
  {
    roll: 4,
    title: 'Infused Weapon',
    summary: 'One weapon deals Force damage, gains Light & Thrown (20/60), and returns after thrown.',
  },
  {
    roll: 5,
    title: 'Retributive Force',
    summary: 'Whenever a creature hits you with an attack while Raging, it takes 1d6 Force damage.',
  },
  {
    roll: 6,
    title: 'Protective Lights',
    summary: 'You and allies within 10 ft gain +1 bonus to AC while you Rage.',
  },
  {
    roll: 7,
    title: 'Flowers & Vines',
    summary: 'Ground within 15 ft of you becomes Difficult Terrain for your enemies.',
  },
  {
    roll: 8,
    title: 'Bolt of Light',
    summary: 'Fire a bolt (30 ft, CON save): 1d6 Radiant and Blinded until your next turn (repeatable as BA).',
  },
];

export const ELEMENTAL_DAMAGE_TYPES = ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder'] as const;
export const GIANT_ELEMENT_TYPES = ELEMENTAL_DAMAGE_TYPES;

export const DRAKE_ESSENCE_TYPES = ['Acid', 'Cold', 'Fire', 'Lightning', 'Poison'] as const;

export interface ExperimentalElixirDef {
  roll: number;
  name: string;
  effect: string;
}

export const ALCHEMIST_ELIXIR_TABLE: ExperimentalElixirDef[] = [
  { roll: 1, name: 'Healing', effect: 'Drinker regains 2d4 + INT mod Hit Points.' },
  { roll: 2, name: 'Swiftness', effect: 'Walking speed increases by 10 ft for 1 hour.' },
  { roll: 3, name: 'Resilience', effect: '+1 bonus to AC for 10 minutes.' },
  { roll: 4, name: 'Boldness', effect: 'Add 1d4 to every attack roll and saving throw for 1 minute.' },
  { roll: 5, name: 'Flight', effect: 'Gain a flying speed of 10 ft for 10 minutes.' },
  {
    roll: 6,
    name: 'Transformation',
    effect: 'Transformed as by Alter Self (10 minutes; drinker chooses effect).',
  },
];

export interface SpiritTaleDef {
  roll: number;
  name: string;
  effect: string;
}

export const SPIRITS_BARD_TALES_TABLE: SpiritTaleDef[] = [
  {
    roll: 1,
    name: 'Tale of the Clever Animal',
    effect: 'Target adds BI die to WIS, INT, or CHA checks for 10 minutes.',
  },
  {
    roll: 2,
    name: 'Tale of the Renowned Duelist',
    effect: 'Melee spell attack (30 ft): 2 × BI die + CHA mod Force damage.',
  },
  {
    roll: 3,
    name: 'Tale of the Beloved Friends',
    effect: 'Target & another creature within 5 ft gain BI die + CHA mod Temp HP.',
  },
  {
    roll: 4,
    name: 'Tale of the Runaway',
    effect: 'Target & up to CHA mod allies immediately use Reaction to move up to speed without OAs.',
  },
  {
    roll: 5,
    name: 'Tale of the Avenger',
    effect: 'For 1 min, any creature that hits target in melee takes Force damage equal to BI die.',
  },
  {
    roll: 6,
    name: 'Tale of the Traveler',
    effect: 'Target gains BI die + CHA mod Temp HP, +10 ft speed, and +1 AC while Temp HP lasts.',
  },
  {
    roll: 7,
    name: 'Tale of the Beguiler',
    effect: 'Target makes WIS save or takes 2 × BI die Psychic damage and is Incapacitated until next turn.',
  },
  {
    roll: 8,
    name: 'Tale of the Phantom',
    effect: 'Target becomes Invisible until end of next turn or attack/cast; attack deals BI die Necrotic & Frightens.',
  },
  {
    roll: 9,
    name: 'Tale of the Brute',
    effect: 'Each creature of choice within 30 ft makes STR save or takes 3 × BI die Thunder & knocked Prone.',
  },
  {
    roll: 10,
    name: 'Tale of the Dragon',
    effect: '30 ft cone of fire (DEX save): 4 × BI die Fire damage (half on success).',
  },
  {
    roll: 11,
    name: 'Tale of the Angel',
    effect: 'Target regains 2 × BI die + CHA mod HP and ends Blinded, Deafened, Paralyzed, Petrified, or Poisoned.',
  },
  {
    roll: 12,
    name: 'Tale of the Mind-Bender',
    effect: 'Target makes INT save or takes 3 × BI die Psychic damage and is Stunned until end of next turn.',
  },
];

export function isAlchemicalSavantSpell(spell: {
  name: string;
  level: number;
  description?: string;
}): boolean {
  if (isHealingSpell(spell)) return true;
  const desc = spell.description ?? '';
  return /\b(acid|fire|necrotic|poison)\s+damage\b/i.test(desc);
}

export function getBardicInspirationDie(bardLevel: number): { label: string; faces: number } {
  if (bardLevel >= 15) return { label: '1d12', faces: 12 };
  if (bardLevel >= 10) return { label: '1d10', faces: 10 };
  if (bardLevel >= 5) return { label: '1d8', faces: 8 };
  return { label: '1d6', faces: 6 };
}

export const LAND_TERRAINS_2014 = [
  'arctic',
  'coast',
  'desert',
  'forest',
  'grassland',
  'mountain',
  'swamp',
  'underdark',
] as const;

export const LAND_TERRAINS_2024 = ['arid', 'polar', 'temperate', 'tropical'] as const;

export type LandTerrain2014 = (typeof LAND_TERRAINS_2014)[number];
export type LandTerrain2024 = (typeof LAND_TERRAINS_2024)[number];

export const LAND_DRUID_SPELLS_2014: Record<
  LandTerrain2014,
  Array<{ level: number; spellName: string }>
> = {
  arctic: [
    { level: 3, spellName: 'Hold Person' },
    { level: 3, spellName: 'Spike Growth' },
    { level: 5, spellName: 'Sleet Storm' },
    { level: 5, spellName: 'Slow' },
    { level: 7, spellName: 'Freedom of Movement' },
    { level: 7, spellName: 'Ice Storm' },
    { level: 9, spellName: 'Commune with Nature' },
    { level: 9, spellName: 'Cone of Cold' },
  ],
  coast: [
    { level: 3, spellName: 'Mirror Image' },
    { level: 3, spellName: 'Misty Step' },
    { level: 5, spellName: 'Water Breathing' },
    { level: 5, spellName: 'Water Walk' },
    { level: 7, spellName: 'Control Water' },
    { level: 7, spellName: 'Freedom of Movement' },
    { level: 9, spellName: 'Conjure Elemental' },
    { level: 9, spellName: 'Scrying' },
  ],
  desert: [
    { level: 3, spellName: 'Blur' },
    { level: 3, spellName: 'Silence' },
    { level: 5, spellName: 'Create Food and Water' },
    { level: 5, spellName: 'Protection from Energy' },
    { level: 7, spellName: 'Blight' },
    { level: 7, spellName: 'Hallucinatory Terrain' },
    { level: 9, spellName: 'Insect Plague' },
    { level: 9, spellName: 'Wall of Stone' },
  ],
  forest: [
    { level: 3, spellName: 'Barkskin' },
    { level: 3, spellName: 'Spider Climb' },
    { level: 5, spellName: 'Call Lightning' },
    { level: 5, spellName: 'Plant Growth' },
    { level: 7, spellName: 'Divination' },
    { level: 7, spellName: 'Freedom of Movement' },
    { level: 9, spellName: 'Commune with Nature' },
    { level: 9, spellName: 'Tree Stride' },
  ],
  grassland: [
    { level: 3, spellName: 'Invisibility' },
    { level: 3, spellName: 'Pass without Trace' },
    { level: 5, spellName: 'Daylight' },
    { level: 5, spellName: 'Haste' },
    { level: 7, spellName: 'Divination' },
    { level: 7, spellName: 'Freedom of Movement' },
    { level: 9, spellName: 'Dream' },
    { level: 9, spellName: 'Insect Plague' },
  ],
  mountain: [
    { level: 3, spellName: 'Spider Climb' },
    { level: 3, spellName: 'Spike Growth' },
    { level: 5, spellName: 'Lightning Bolt' },
    { level: 5, spellName: 'Meld into Stone' },
    { level: 7, spellName: 'Stone Shape' },
    { level: 7, spellName: 'Stoneskin' },
    { level: 9, spellName: 'Passwall' },
    { level: 9, spellName: 'Wall of Stone' },
  ],
  swamp: [
    { level: 3, spellName: 'Darkness' },
    { level: 3, spellName: "Melf's Acid Arrow" },
    { level: 5, spellName: 'Water Walk' },
    { level: 5, spellName: 'Stinking Cloud' },
    { level: 7, spellName: 'Freedom of Movement' },
    { level: 7, spellName: 'Locate Creature' },
    { level: 9, spellName: 'Insect Plague' },
    { level: 9, spellName: 'Scrying' },
  ],
  underdark: [
    { level: 3, spellName: 'Spider Climb' },
    { level: 3, spellName: 'Web' },
    { level: 5, spellName: 'Gaseous Form' },
    { level: 5, spellName: 'Stinking Cloud' },
    { level: 7, spellName: 'Greater Invisibility' },
    { level: 7, spellName: 'Stone Shape' },
    { level: 9, spellName: 'Cloudkill' },
    { level: 9, spellName: 'Insect Plague' },
  ],
};

export const LAND_DRUID_SPELLS_2024: Record<
  LandTerrain2024,
  Array<{ level: number; spellName: string }>
> = {
  arid: [
    { level: 3, spellName: 'Blur' },
    { level: 3, spellName: 'Burning Hands' },
    { level: 3, spellName: 'Fire Bolt' },
    { level: 5, spellName: 'Fireball' },
    { level: 7, spellName: 'Blight' },
    { level: 9, spellName: 'Wall of Stone' },
  ],
  polar: [
    { level: 3, spellName: 'Fog Cloud' },
    { level: 3, spellName: 'Hold Person' },
    { level: 3, spellName: 'Ray of Frost' },
    { level: 5, spellName: 'Sleet Storm' },
    { level: 7, spellName: 'Ice Storm' },
    { level: 9, spellName: 'Cone of Cold' },
  ],
  temperate: [
    { level: 3, spellName: 'Misty Step' },
    { level: 3, spellName: 'Shocking Grasp' },
    { level: 3, spellName: 'Sleep' },
    { level: 5, spellName: 'Lightning Bolt' },
    { level: 7, spellName: 'Freedom of Movement' },
    { level: 9, spellName: 'Tree Stride' },
  ],
  tropical: [
    { level: 3, spellName: 'Acid Splash' },
    { level: 3, spellName: 'Ray of Sickness' },
    { level: 3, spellName: 'Web' },
    { level: 5, spellName: 'Stinking Cloud' },
    { level: 7, spellName: 'Polymorph' },
    { level: 9, spellName: 'Insect Plague' },
  ],
};

export const NOBLE_GENIES_AURA_ELEMENTS = ELEMENTAL_DAMAGE_TYPES;

export const MONK_ELEMENT_TYPES = ELEMENTAL_DAMAGE_TYPES;

export const ASCENDANT_DRAGON_ELEMENTS = DRAKE_ESSENCE_TYPES;

export const SCION_DREAD_ALLEGIANCES = {
  bane: { label: 'Bane', resistance: 'Psychic', cantrip: 'Minor Illusion' },
  bhaal: { label: 'Bhaal', resistance: 'Poison', cantrip: 'Blade Ward' },
  myrkul: { label: 'Myrkul', resistance: 'Necrotic', cantrip: 'Chill Touch' },
} as const;

export type ScionAllegianceKey = keyof typeof SCION_DREAD_ALLEGIANCES;

export const DIVINE_SOUL_AFFINITIES = {
  good: { label: 'Good', spellName: 'Cure Wounds' },
  evil: { label: 'Evil', spellName: 'Inflict Wounds' },
  law: { label: 'Law', spellName: 'Bless' },
  chaos: { label: 'Chaos', spellName: 'Bane' },
  neutral: { label: 'Neutral', spellName: 'Protection from Evil and Good' },
} as const;

export type DivineSoulAffinityKey = keyof typeof DIVINE_SOUL_AFFINITIES;

export const LUNAR_PHASES = {
  full: {
    label: 'Full Moon',
    schools: 'Abjuration & Divination',
    spells: [
      { level: 1, spellName: 'Shield' },
      { level: 3, spellName: 'Lesser Restoration' },
      { level: 5, spellName: 'Dispel Magic' },
      { level: 7, spellName: 'Death Ward' },
      { level: 9, spellName: "Rary's Telepathic Bond" },
    ],
  },
  new: {
    label: 'New Moon',
    schools: 'Enchantment & Necromancy',
    spells: [
      { level: 1, spellName: 'Ray of Sickness' },
      { level: 3, spellName: 'Blindness/Deafness' },
      { level: 5, spellName: 'Vampiric Touch' },
      { level: 7, spellName: 'Confusion' },
      { level: 9, spellName: 'Hold Monster' },
    ],
  },
  crescent: {
    label: 'Crescent Moon',
    schools: 'Illusion & Transmutation',
    spells: [
      { level: 1, spellName: 'Color Spray' },
      { level: 3, spellName: 'Alter Self' },
      { level: 5, spellName: 'Phantom Steed' },
      { level: 7, spellName: 'Hallucinatory Terrain' },
      { level: 9, spellName: 'Mislead' },
    ],
  },
} as const;

export type LunarPhaseKey = keyof typeof LUNAR_PHASES;

export const GENIE_KINDS = {
  dao: { label: 'Dao', damageType: 'Bludgeoning' },
  djinni: { label: 'Djinni', damageType: 'Thunder' },
  efreeti: { label: 'Efreeti', damageType: 'Fire' },
  marid: { label: 'Marid', damageType: 'Cold' },
} as const;

export type GenieKindKey = keyof typeof GENIE_KINDS;

export const TRANSMUTERS_STONE_MODES = [
  { id: 'darkvision', label: 'Darkvision 60 ft' },
  { id: 'speed', label: '+10 ft Speed' },
  { id: 'con-save', label: 'CON Save Prof.' },
  { id: 'acid', label: 'Acid Res.' },
  { id: 'cold', label: 'Cold Res.' },
  { id: 'fire', label: 'Fire Res.' },
  { id: 'lightning', label: 'Lightning Res.' },
  { id: 'thunder', label: 'Thunder Res.' },
] as const;

export type TransmutersStoneMode = (typeof TRANSMUTERS_STONE_MODES)[number]['id'];

export const VESTIGE_COMPANION_TYPES = {
  celestial: { label: 'Celestial', damageType: 'Radiant' },
  fiend: { label: 'Fiend', damageType: 'Fire' },
  undead: { label: 'Undead', damageType: 'Necrotic' },
} as const;

export type VestigeCompanionType = keyof typeof VESTIGE_COMPANION_TYPES;

export const VESTIGE_DOMAINS = {
  life: {
    label: 'Life',
    spells: [
      { level: 3, spellName: 'Aid' },
      { level: 3, spellName: 'Bless' },
      { level: 3, spellName: 'Cure Wounds' },
      { level: 3, spellName: 'Lesser Restoration' },
      { level: 5, spellName: 'Mass Healing Word' },
      { level: 5, spellName: 'Revivify' },
      { level: 7, spellName: 'Aura of Life' },
      { level: 7, spellName: 'Death Ward' },
      { level: 9, spellName: 'Greater Restoration' },
      { level: 9, spellName: 'Mass Cure Wounds' },
    ],
  },
  light: {
    label: 'Light',
    spells: [
      { level: 3, spellName: 'Burning Hands' },
      { level: 3, spellName: 'Faerie Fire' },
      { level: 3, spellName: 'Scorching Ray' },
      { level: 3, spellName: 'See Invisibility' },
      { level: 5, spellName: 'Daylight' },
      { level: 5, spellName: 'Fireball' },
      { level: 7, spellName: 'Arcane Eye' },
      { level: 7, spellName: 'Wall of Fire' },
      { level: 9, spellName: 'Flame Strike' },
      { level: 9, spellName: 'Scrying' },
    ],
  },
  trickery: {
    label: 'Trickery',
    spells: [
      { level: 3, spellName: 'Charm Person' },
      { level: 3, spellName: 'Disguise Self' },
      { level: 3, spellName: 'Invisibility' },
      { level: 3, spellName: 'Pass without Trace' },
      { level: 5, spellName: 'Hypnotic Pattern' },
      { level: 5, spellName: 'Nondetection' },
      { level: 7, spellName: 'Confusion' },
      { level: 7, spellName: 'Dimension Door' },
      { level: 9, spellName: 'Dominate Person' },
      { level: 9, spellName: 'Modify Memory' },
    ],
  },
  war: {
    label: 'War',
    spells: [
      { level: 3, spellName: 'Guiding Bolt' },
      { level: 3, spellName: 'Magic Weapon' },
      { level: 3, spellName: 'Shield of Faith' },
      { level: 3, spellName: 'Spiritual Weapon' },
      { level: 5, spellName: "Crusader's Mantle" },
      { level: 5, spellName: 'Spirit Guardians' },
      { level: 7, spellName: 'Fire Shield' },
      { level: 7, spellName: 'Freedom of Movement' },
      { level: 9, spellName: 'Hold Monster' },
      { level: 9, spellName: 'Steel Wind Strike' },
    ],
  },
} as const;

export type VestigeDomainKey = keyof typeof VESTIGE_DOMAINS;

export function isRadiantOrFireSpell(spell: { description?: string }): boolean {
  return /\b(radiant|fire)\s+damage\b/i.test(spell.description ?? '');
}

export function isEvocationDamageSpell(spell: {
  school?: string;
  description?: string;
}): boolean {
  return (
    Boolean(spell.school && spell.school.toLowerCase() === 'evocation') &&
    /\bdamage\b/i.test(spell.description ?? '')
  );
}

export function getSubclassSlug(subclass: CompendiumSubclass | null | undefined): string {
  if (!subclass) return '';
  return `${subclass.id} ${subclass.shortName ?? ''} ${subclass.name}`.toLowerCase();
}

export function matchClassSubclass(
  cls: CompendiumClass,
  subclass: CompendiumSubclass | null | undefined,
  classNameLower: string,
  pattern: RegExp
): boolean {
  if (cls.name.toLowerCase() !== classNameLower) return false;
  if (!subclass) return false;
  return pattern.test(getSubclassSlug(subclass));
}

const HEALING_SPELL_NAME_PATTERN =
  /^(cure wounds|healing word|mass cure wounds|mass healing word|prayer of healing|aura of vitality|heal|power word heal|regenerate|goodberry|healing spirit|life transference|wither and bloom|mass heal)$/i;

/**
 * Checks whether a spell restores Hit Points to a creature (for Life Domain Disciple of Life
 * and Circle of Stars Chalice Form).
 */
export function isHealingSpell(spell: {
  name: string;
  level: number;
  description?: string;
}): boolean {
  if (spell.level <= 0) return false;
  if (HEALING_SPELL_NAME_PATTERN.test(spell.name.trim())) return true;
  const desc = spell.description ?? '';
  return /regains?\s+(?:a\s+number\s+of\s+)?hit\s+points|restores?\s+hit\s+points/i.test(desc);
}

/**
 * Returns eligible spell schools & classes for Sorcerer Clockwork Soul / Aberrant Mind bonus spell swaps.
 */
export function getSorcererBonusSwapRules(
  subclass: CompendiumSubclass | null | undefined
): { kind: 'clockwork' | 'aberrant'; schools: string[]; classes: string[]; label: string } | null {
  if (!subclass) return null;
  // 2024 PHB Clockwork Sorcery & Aberrant Sorcery removed bonus spell swapping (2014 TCoE retains it)
  if (isSubclass2024(subclass, '2014')) return null;
  const slug = getSubclassSlug(subclass);
  if (/clockwork/.test(slug)) {
    return {
      kind: 'clockwork',
      schools: ['Abjuration', 'Transmutation'],
      classes: ['sorcerer', 'warlock', 'wizard'],
      label: 'Clockwork Spells (Abjuration / Transmutation)',
    };
  }
  if (/aberrant/.test(slug)) {
    return {
      kind: 'aberrant',
      schools: ['Divination', 'Enchantment'],
      classes: ['sorcerer', 'warlock', 'wizard'],
      label: 'Psionic Spells (Divination / Enchantment)',
    };
  }
  return null;
}

export interface PaladinChannelDivinityAction {
  name: string;
  actionType: string;
  summary: string;
}

/**
 * Returns Oath-specific Channel Divinity actions for Paladin Lv 3+.
 */
export function getPaladinChannelDivinityActions(
  subclass: CompendiumSubclass,
  chaMod: number,
  spellSaveDc: number,
  paladinLevel: number,
  ruleset: '2014' | '2024'
): PaladinChannelDivinityAction[] {
  const slug = getSubclassSlug(subclass);
  const chaBonus = Math.max(1, chaMod);

  if (/devotion/.test(slug)) {
    return [
      {
        name: 'Channel Divinity: Sacred Weapon',
        actionType: ruleset === '2024' ? 'Attack Action' : 'Action',
        summary: `+${chaBonus} to attack rolls with one weapon (10 min / 1 min), emits 20 ft bright light`,
      },
      ...(ruleset === '2014'
        ? [
            {
              name: 'Channel Divinity: Turn the Unholy',
              actionType: 'Action',
              summary: `Fiends & Undead within 30 ft make WIS save (DC ${spellSaveDc}) or are Turned for 1 min`,
            },
          ]
        : []),
    ];
  }

  if (/ancients/.test(slug)) {
    return [
      {
        name: "Channel Divinity: Nature's Wrath",
        actionType: 'Action',
        summary: `Spectral vines (10–15 ft): STR/DEX save (DC ${spellSaveDc}) or Restrained for 1 min`,
      },
      ...(ruleset === '2014'
        ? [
            {
              name: 'Channel Divinity: Turn the Faithless',
              actionType: 'Action',
              summary: `Fey & Fiends within 30 ft make WIS save (DC ${spellSaveDc}) or are Turned for 1 min`,
            },
          ]
        : []),
    ];
  }

  if (/vengeance/.test(slug)) {
    return [
      {
        name: 'Channel Divinity: Vow of Enmity',
        actionType: ruleset === '2024' ? 'On Attack' : 'Bonus Action',
        summary: 'Gain Advantage on attack rolls against one creature within 10–30 ft for 1 min',
      },
      ...(ruleset === '2014'
        ? [
            {
              name: 'Channel Divinity: Abjure Enemy',
              actionType: 'Action',
              summary: `Target within 60 ft makes WIS save (DC ${spellSaveDc}) or Frightened & Speed 0`,
            },
          ]
        : []),
    ];
  }

  if (/watchers/.test(slug)) {
    return [
      {
        name: "Channel Divinity: Watcher's Will",
        actionType: 'Action',
        summary: `Up to ${chaBonus} creature${chaBonus === 1 ? '' : 's'} within 30 ft gain Adv. on INT, WIS, & CHA saves (1 min)`,
      },
      {
        name: 'Channel Divinity: Abjure the Extraplanar',
        actionType: 'Action',
        summary: `Aberrations, Celestials, Elementals, Fey, & Fiends (30 ft) make WIS save (DC ${spellSaveDc}) or Turned`,
      },
    ];
  }

  if (/conquest/.test(slug)) {
    return [
      {
        name: 'Channel Divinity: Conquering Presence',
        actionType: 'Action',
        summary: `Creatures of your choice within 30 ft make WIS save (DC ${spellSaveDc}) or Frightened (1 min)`,
      },
      {
        name: 'Channel Divinity: Guided Strike',
        actionType: 'No Action',
        summary: 'Add +10 bonus to an attack roll after seeing the roll',
      },
    ];
  }

  if (/glory/.test(slug)) {
    return [
      {
        name: 'Channel Divinity: Inspiring Smite',
        actionType: ruleset === '2024' ? 'After Divine Smite' : 'Bonus Action',
        summary: `After Divine Smite, distribute 2d8 + ${paladinLevel} Temp HP to creatures within 30 ft`,
      },
      {
        name: 'Channel Divinity: Peerless Athlete',
        actionType: 'Bonus Action',
        summary: 'Adv. on Athletics & Acrobatics; +10 ft jump distance; double carry capacity (10 min / 1 hr)',
      },
    ];
  }

  if (/redemption/.test(slug)) {
    return [
      {
        name: 'Channel Divinity: Emissary of Peace',
        actionType: 'Bonus Action',
        summary: '+5 bonus to Persuasion checks for 10 minutes',
      },
      {
        name: 'Channel Divinity: Rebuke the Violent',
        actionType: 'Reaction',
        summary: `Attacker within 30 ft makes WIS save (DC ${spellSaveDc}) or takes Radiant dmg equal to dmg dealt`,
      },
    ];
  }

  if (/crown/.test(slug)) {
    return [
      {
        name: 'Channel Divinity: Champion Challenge',
        actionType: 'Bonus Action',
        summary: `Creatures within 30 ft make WIS save (DC ${spellSaveDc}) or cannot willingly move >30 ft away`,
      },
      {
        name: 'Channel Divinity: Turn the Tide',
        actionType: 'Bonus Action',
        summary: `Allies within 30 ft at <= half HP regain 1d6 + ${chaBonus} HP`,
      },
    ];
  }

  if (/oathbreaker/.test(slug)) {
    return [
      {
        name: 'Channel Divinity: Control Undead',
        actionType: 'Action',
        summary: `Undead (CR < ${paladinLevel}) within 30 ft makes WIS save (DC ${spellSaveDc}) or obeys you (24 hr)`,
      },
      {
        name: 'Channel Divinity: Dreadful Aspect',
        actionType: 'Action',
        summary: `Creatures within 30 ft make WIS save (DC ${spellSaveDc}) or Frightened for 1 min`,
      },
    ];
  }

  if (/noble[\s-]?genies/.test(slug)) {
    return [
      {
        name: "Elemental Smite: Dao's Crush",
        actionType: 'After Divine Smite',
        summary: `Target is Grappled & Restrained by earth (escape DC ${spellSaveDc})`,
      },
      {
        name: "Elemental Smite: Djinni's Escape",
        actionType: 'After Divine Smite',
        summary: 'Teleport 30 ft; B/P/S Resistance & Grappled/Restrained Immunity until end of next turn',
      },
      {
        name: "Elemental Smite: Efreeti's Fury",
        actionType: 'After Divine Smite',
        summary: '+2d4 Fire to Smite target & 2d4 Fire leaps to a second creature within 30 ft',
      },
      {
        name: "Elemental Smite: Marid's Surge",
        actionType: 'After Divine Smite',
        summary: `10 ft emanation STR save (DC ${spellSaveDc}) or pushed 15 ft & knocked Prone`,
      },
    ];
  }

  return [];
}

/** Compute the base Wizard level-up spellbook cap: 6 at Lv 1 + 2 per additional Wizard level. */
export function getWizardLevelUpSpellbookCap(wizardLevel: number): number {
  if (wizardLevel <= 0) return 0;
  return 6 + Math.max(0, Math.floor(wizardLevel) - 1) * 2;
}

/**
 * Resolve the Wizard arcane tradition school for Savant features (2014 & 2024):
 * - 2024 Savant grants free school spells to the spellbook (2 at Lv 3, +1 per new spell level unlocked).
 * - 2014 Savant halves gold & time when copying matching-school spells into the spellbook.
 */
export function getWizardSavantSchool(
  subclass: { id: string; name: string; shortName?: string } | null | undefined
): string | null {
  if (!subclass) return null;
  const slug = `${subclass.id} ${subclass.shortName ?? ''} ${subclass.name}`.toLowerCase();
  if (/\babjur/.test(slug)) return 'Abjuration';
  if (/\bconjur/.test(slug)) return 'Conjuration';
  if (/\bdivin/.test(slug)) return 'Divination';
  if (/\benchant/.test(slug)) return 'Enchantment';
  if (/\bevok|\bevoc/.test(slug)) return 'Evocation';
  if (/\billus/.test(slug)) return 'Illusion';
  if (/\bnecro/.test(slug)) return 'Necromancy';
  if (/\btransmut/.test(slug)) return 'Transmutation';
  return null;
}

/**
 * 2024 Wizard Savant free spellbook spell count:
 * 2 spells of the school at Wizard Lv 3 (up to Lv 2), +1 whenever gaining access to a new spell level
 * (Lv 5/7/9/11/13/15/17 -> maxWizardSpellLevel 3..9).
 */
export function getWizardSavant2024FreeSpellCount(
  wizardLevel: number,
  maxWizardSpellLevel: number
): number {
  if (wizardLevel < 3) return 0;
  return 2 + Math.max(0, maxWizardSpellLevel - 2);
}
