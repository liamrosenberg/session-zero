import type {
  CharacterCompanion,
  CharacterSheet,
  CompanionCreatureType,
  CompanionEssence,
} from '../types/character';
import type { MonsterIndexEntry } from '../types/monster';
import type { Ruleset } from '../types/compendium';
import { generateCharacterId } from '../data/defaultCharacter';
import { formatSigned } from '../engine/constants';

export interface FamiliarFormOption {
  id: string;
  label: string;
  monsterId2024: string;
  monsterId2014: string;
  ac: number;
  hp: number;
  speed: string;
  pactOfTheChain?: boolean;
  quickNote?: string;
}

export const STANDARD_FAMILIAR_FORMS: readonly FamiliarFormOption[] = [
  { id: 'owl', label: 'Owl', monsterId2024: 'Owl|XMM', monsterId2014: 'Owl|MM', ac: 11, hp: 1, speed: '5 ft., fly 60 ft.', quickNote: 'Flyby, Darkvision 120 ft.' },
  { id: 'cat', label: 'Cat', monsterId2024: 'Cat|XMM', monsterId2014: 'Cat|MM', ac: 12, hp: 2, speed: '40 ft., climb 40 ft.', quickNote: 'Keen Smell, Darkvision 60 ft.' },
  { id: 'raven', label: 'Raven', monsterId2024: 'Raven|XMM', monsterId2014: 'Raven|MM', ac: 12, hp: 1, speed: '10 ft., fly 50 ft.', quickNote: 'Mimicry' },
  { id: 'hawk', label: 'Hawk', monsterId2024: 'Hawk|XMM', monsterId2014: 'Hawk|MM', ac: 13, hp: 1, speed: '10 ft., fly 60 ft.', quickNote: 'Keen Sight' },
  { id: 'bat', label: 'Bat', monsterId2024: 'Bat|XMM', monsterId2014: 'Bat|MM', ac: 12, hp: 1, speed: '5 ft., fly 30 ft.', quickNote: 'Blindsight 60 ft., Keen Hearing' },
  { id: 'spider', label: 'Spider', monsterId2024: 'Spider|XMM', monsterId2014: 'Spider|MM', ac: 12, hp: 1, speed: '20 ft., climb 20 ft.', quickNote: 'Spider Climb, Web Sense' },
  { id: 'frog', label: 'Frog', monsterId2024: 'Frog|XMM', monsterId2014: 'Frog|MM', ac: 11, hp: 1, speed: '20 ft., swim 20 ft.', quickNote: 'Amphibious, Standing Leap' },
  { id: 'lizard', label: 'Lizard', monsterId2024: 'Lizard|XMM', monsterId2014: 'Lizard|MM', ac: 10, hp: 2, speed: '20 ft., climb 20 ft.', quickNote: 'Darkvision 30 ft.' },
  { id: 'octopus', label: 'Octopus', monsterId2024: 'Octopus|XMM', monsterId2014: 'Octopus|MM', ac: 12, hp: 3, speed: '5 ft., swim 30 ft.', quickNote: 'Ink Cloud, Hold Breath' },
  { id: 'rat', label: 'Rat', monsterId2024: 'Rat|XMM', monsterId2014: 'Rat|MM', ac: 10, hp: 1, speed: '20 ft.', quickNote: 'Keen Smell, Darkvision 30 ft.' },
  { id: 'weasel', label: 'Weasel', monsterId2024: 'Weasel|XMM', monsterId2014: 'Weasel|MM', ac: 13, hp: 1, speed: '30 ft.', quickNote: 'Keen Hearing & Smell' },
  { id: 'crab', label: 'Crab', monsterId2024: 'Crab|XMM', monsterId2014: 'Crab|MM', ac: 11, hp: 2, speed: '20 ft., swim 20 ft.', quickNote: 'Amphibious, Blindsight 30 ft.' },
  { id: 'snake', label: 'Venomous Snake', monsterId2024: 'Venomous Snake|XMM', monsterId2014: 'Poisonous Snake|MM', ac: 12, hp: 5, speed: '30 ft., swim 30 ft.', quickNote: 'Blindsight 10 ft., Poison Bite' },
  { id: 'seahorse', label: 'Seahorse', monsterId2024: 'Seahorse|XMM', monsterId2014: 'Seahorse|XMM', ac: 12, hp: 1, speed: 'swim 20 ft.', quickNote: 'Water Breathing' },
  { id: 'quipper', label: 'Quipper', monsterId2024: 'Quipper|MM', monsterId2014: 'Quipper|MM', ac: 13, hp: 1, speed: 'swim 40 ft.', quickNote: 'Blood Frenzy' },
];

export const PACT_OF_THE_CHAIN_FORMS: readonly FamiliarFormOption[] = [
  { id: 'imp', label: 'Imp', monsterId2024: 'Imp|XMM', monsterId2014: 'Imp|MM', ac: 13, hp: 21, speed: '20 ft., fly 40 ft.', pactOfTheChain: true, quickNote: 'Devil\'s Sight, Magic Resistance, Invisibility' },
  { id: 'pseudodragon', label: 'Pseudodragon', monsterId2024: 'Pseudodragon|XMM', monsterId2014: 'Pseudodragon|MM', ac: 14, hp: 10, speed: '15 ft., fly 60 ft.', pactOfTheChain: true, quickNote: 'Magic Resistance, Limited Telepathy, Sting' },
  { id: 'quasit', label: 'Quasit', monsterId2024: 'Quasit|XMM', monsterId2014: 'Quasit|MM', ac: 13, hp: 25, speed: '40 ft.', pactOfTheChain: true, quickNote: 'Magic Resistance, Scare, Invisibility' },
  { id: 'sprite', label: 'Sprite', monsterId2024: 'Sprite|XMM', monsterId2014: 'Sprite|MM', ac: 15, hp: 10, speed: '10 ft., fly 40 ft.', pactOfTheChain: true, quickNote: 'Heart Sight, Invisibility, Shortbow' },
  { id: 'sphinx-of-wonder', label: 'Sphinx of Wonder', monsterId2024: 'Sphinx of Wonder|XMM', monsterId2014: 'Sphinx of Wonder|XMM', ac: 13, hp: 24, speed: '20 ft., fly 40 ft.', pactOfTheChain: true, quickNote: 'Magic Resistance, Burst of Ingenuity (2/day)' },
  { id: 'skeleton', label: 'Skeleton', monsterId2024: 'Skeleton|XMM', monsterId2014: 'Skeleton|MM', ac: 14, hp: 13, speed: '30 ft.', pactOfTheChain: true, quickNote: 'Darkvision 60 ft., Shortsword / Shortbow' },
  { id: 'slaad-tadpole', label: 'Slaad Tadpole', monsterId2024: 'Slaad Tadpole|XMM', monsterId2014: 'Slaad Tadpole|MM', ac: 12, hp: 7, speed: '30 ft.', pactOfTheChain: true, quickNote: 'Magic Resistance, Darkvision 60 ft.' },
];

export const ALL_FAMILIAR_FORMS: readonly FamiliarFormOption[] = [
  ...STANDARD_FAMILIAR_FORMS,
  ...PACT_OF_THE_CHAIN_FORMS,
];

export const FAMILIAR_CREATURE_TYPES: readonly CompanionCreatureType[] = [
  'Celestial',
  'Fey',
  'Fiend',
];

export const DRAKE_ESSENCES: readonly CompanionEssence[] = [
  'Acid',
  'Cold',
  'Fire',
  'Lightning',
  'Poison',
];

export type SubclassPetTemplateId =
  | 'find-familiar'
  | 'wild-companion'
  | 'beast-master-primal'
  | 'battle-smith-defender'
  | 'drakewarden-drake'
  | 'wildfire-spirit'
  | 'artillerist-cannon'
  | 'creation-dancing-item'
  | 'shadow-hound';

export const WILD_COMPANION_NOTE =
  'Summoned via Wild Companion (Magic action: 1 Wild Shape use or spell slot) • Disappears after a Long Rest';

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

/** Parse a 5etools CR string ("0", "1/8", "1/4", "1/2", "1", "2", ...) into a numeric value. */
export function parseCrNumeric(cr: string | null | undefined): number {
  if (!cr || typeof cr !== 'string') return Infinity;
  const cleaned = cr.trim();
  if (!cleaned || cleaned === '—' || cleaned === '-' || cleaned.toLowerCase() === 'unknown') {
    return Infinity;
  }
  if (cleaned.includes('/')) {
    const [num, den] = cleaned.split('/').map(Number);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) return num / den;
    return Infinity;
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : Infinity;
}

/** Compute 2024 (XPHB) Druid Wild Shape Known Forms caps, CR limits, fly eligibility, Temp HP, and Circle of the Moon overrides. */
export function get2024WildShapeLimits(sheet: CharacterSheet): WildShapeLimits2024 {
  const druidEntry = sheet.classes.find((c) => c.className.toLowerCase() === 'druid') ?? null;
  const druidLevel = druidEntry?.level ?? 0;
  const is2024 = sheet.state.ruleset === '2024';
  const unlocked = Boolean(is2024 && druidLevel >= 2);

  if (!unlocked) {
    return {
      unlocked: false,
      druidLevel,
      isCircleOfTheMoon: false,
      maxKnownForms: 0,
      maxCrNumeric: 0,
      maxCrLabel: '0',
      allowFlySpeed: false,
      tempHp: 0,
      durationHours: 0,
      moonAcFloor: null,
    };
  }

  const isCircleOfTheMoon = Boolean(
    druidEntry?.subclassName && /\bmoon\b/i.test(druidEntry.subclassName) && druidLevel >= 3
  );
  const maxKnownForms = druidLevel >= 8 ? 8 : druidLevel >= 4 ? 6 : 4;

  let maxCrNumeric: number;
  let maxCrLabel: string;
  if (isCircleOfTheMoon) {
    maxCrNumeric = Math.max(1, Math.floor(druidLevel / 3));
    maxCrLabel = String(maxCrNumeric);
  } else if (druidLevel >= 8) {
    maxCrNumeric = 1;
    maxCrLabel = '1';
  } else if (druidLevel >= 4) {
    maxCrNumeric = 0.5;
    maxCrLabel = '1/2';
  } else {
    maxCrNumeric = 0.25;
    maxCrLabel = '1/4';
  }

  const allowFlySpeed = druidLevel >= 8;
  const tempHp = isCircleOfTheMoon ? 3 * druidLevel : druidLevel;
  const durationHours = Math.max(1, Math.floor(druidLevel / 2));
  const moonAcFloor = isCircleOfTheMoon ? 13 + sheet.abilities.wis.modifier : null;

  return {
    unlocked: true,
    druidLevel,
    isCircleOfTheMoon,
    maxKnownForms,
    maxCrNumeric,
    maxCrLabel,
    allowFlySpeed,
    tempHp,
    durationHours,
    moonAcFloor,
  };
}

/** True if a MonsterIndexEntry is a legal 2024 Wild Shape Beast form under the Druid's current limits. */
export function isMonsterEligibleForWildShape(
  monster: MonsterIndexEntry,
  limits: WildShapeLimits2024
): boolean {
  if (!limits.unlocked) return false;
  const typeLower = (monster.type ?? '').trim().toLowerCase();
  if (!/^beast\b/.test(typeLower) || typeLower.includes('swarm')) return false;
  if (parseCrNumeric(monster.cr) > limits.maxCrNumeric) return false;
  if (!limits.allowFlySpeed && (monster.hasFlySpeed || /\bfly\b/i.test(monster.speed ?? ''))) {
    return false;
  }
  return true;
}

/** True if a MonsterIndexEntry is an eligible CR 0 Beast for 2024 Druid Wild Companion (Find Familiar). */
export function isMonsterEligibleForWildCompanion(monster: MonsterIndexEntry): boolean {
  const typeLower = (monster.type ?? '').trim().toLowerCase();
  if (!/^beast\b/.test(typeLower) || typeLower.includes('swarm')) return false;
  return parseCrNumeric(monster.cr) === 0;
}

/** Effective AC while transformed into a Wild Shape Beast (applying 2024 Circle of the Moon 13 + WIS floor). */
export function computeWildShapeEffectiveAc(
  beastAc: number,
  limits: WildShapeLimits2024
): number {
  return limits.moonAcFloor !== null ? Math.max(beastAc, limits.moonAcFloor) : beastAc;
}

/** True when a 2024 Druid has unlocked Level 2 Wild Companion (grants Find Familiar without preparing it). */
export function detectWildCompanionAccess(sheet: CharacterSheet): boolean {
  if (sheet.state.ruleset !== '2024') return false;
  return getClassLevel(sheet, /^druid$/i) >= 2;
}

export interface ComputedCompanionAttack {
  name: string;
  toHit?: string;
  damage: string;
  notes?: string;
}

export interface ComputedCompanionTrait {
  name: string;
  text: string;
  kind?: 'trait' | 'action' | 'reaction';
}

export interface ComputedCompanionStats {
  companion: CharacterCompanion;
  ac: number;
  maxHp: number;
  recommendedTempHp?: number;
  speed: string;
  typeBadge: string;
  formOptions?: Array<{ value: string; label: string }>;
  supportsFamiliarCreatureType?: boolean;
  supportsEssence?: boolean;
  immunities?: string[];
  attacks: ComputedCompanionAttack[];
  traits: ComputedCompanionTrait[];
  monsterId?: string;
}

export interface SuggestedCompanionTemplate {
  templateId: SubclassPetTemplateId;
  kind: 'familiar' | 'subclass_pet';
  label: string;
  buttonLabel: string;
  subtitle: string;
  hasPactOfTheChain?: boolean;
}

export function getFamiliarMonsterId(form: FamiliarFormOption, ruleset: Ruleset): string {
  return ruleset === '2024' ? form.monsterId2024 : form.monsterId2014;
}

function getClassLevel(sheet: CharacterSheet, classNameMatch: RegExp): number {
  let total = 0;
  for (const c of sheet.classes) {
    if (classNameMatch.test(c.className)) total += c.level;
  }
  return total;
}

function hasSubclassMatch(
  sheet: CharacterSheet,
  classMatch: RegExp,
  subclassMatch: RegExp,
  minLevel: number
): { matched: boolean; level: number } {
  for (const c of sheet.classes) {
    if (
      classMatch.test(c.className) &&
      c.subclassName &&
      subclassMatch.test(c.subclassName) &&
      c.level >= minLevel
    ) {
      return { matched: true, level: c.level };
    }
  }
  return { matched: false, level: 0 };
}

function getSpellAttackAndDc(
  sheet: CharacterSheet,
  preferredAbility?: 'int' | 'wis' | 'cha'
): { spellAttack: number; spellDC: number; abilityMod: number } {
  const pb = sheet.proficiencyBonus;
  if (preferredAbility) {
    const mod = sheet.abilities[preferredAbility].modifier;
    const matchedCaster = sheet.spellcasting.casters.find(
      (c) => c.ability === preferredAbility
    );
    if (matchedCaster) {
      return {
        spellAttack: matchedCaster.spellAttackBonus,
        spellDC: matchedCaster.spellSaveDC,
        abilityMod: mod,
      };
    }
    const bonusAtk =
      sheet.spellcasting.enabled &&
      sheet.spellcasting.ability === preferredAbility &&
      sheet.spellcasting.spellAttackBonus !== null
        ? sheet.spellcasting.spellAttackBonus
        : pb + mod;
    const bonusDc =
      sheet.spellcasting.enabled &&
      sheet.spellcasting.ability === preferredAbility &&
      sheet.spellcasting.spellSaveDC !== null
        ? sheet.spellcasting.spellSaveDC
        : 8 + pb + mod;
    return { spellAttack: bonusAtk, spellDC: bonusDc, abilityMod: mod };
  }
  if (
    sheet.spellcasting.enabled &&
    sheet.spellcasting.ability &&
    sheet.spellcasting.spellAttackBonus !== null &&
    sheet.spellcasting.spellSaveDC !== null
  ) {
    const mod = sheet.abilities[sheet.spellcasting.ability].modifier;
    return {
      spellAttack: sheet.spellcasting.spellAttackBonus,
      spellDC: sheet.spellcasting.spellSaveDC,
      abilityMod: mod,
    };
  }
  const wisMod = sheet.abilities.wis.modifier;
  return { spellAttack: pb + wisMod, spellDC: 8 + pb + wisMod, abilityMod: wisMod };
}

/** Detect whether the character knows/prepares Find Familiar or has Pact of the Chain */
export function detectFamiliarAccess(sheet: CharacterSheet): {
  hasFindFamiliar: boolean;
  hasPactOfTheChain: boolean;
} {
  const allSpellNames = [
    ...sheet.spellcasting.selectedSpells.map((s) => s.name),
    ...sheet.spellcasting.subclassSpells.map((s) => s.name),
    ...sheet.spellcasting.innateSpells.map((s) => s.name),
    ...sheet.spellcasting.wizardSpellbook.map((s) => s.name),
  ];
  const hasSpell = allSpellNames.some((n) => n.trim().toLowerCase() === 'find familiar');

  const allFeatureNames = sheet.activeFeatures.map((f) => f.name.toLowerCase());
  const allSelectionIds = Object.values(sheet.state.choices.selections)
    .flat()
    .map((id) => id.toLowerCase());

  const hasPactOfTheChain =
    allFeatureNames.some((n) => n.includes('pact of the chain')) ||
    allSelectionIds.some((id) => id.includes('pact-of-the-chain'));

  const hasFindFamiliar =
    hasSpell ||
    hasPactOfTheChain ||
    allFeatureNames.some((n) => n.includes('find familiar') || n.includes('wild companion'));

  return { hasFindFamiliar, hasPactOfTheChain };
}

/** Auto-detect one-click summon buttons based on the character's spells, invocations, and subclasses */
export function detectSuggestedCompanions(sheet: CharacterSheet): SuggestedCompanionTemplate[] {
  const out: SuggestedCompanionTemplate[] = [];
  const { hasFindFamiliar, hasPactOfTheChain } = detectFamiliarAccess(sheet);
  const hasWildCompanion = detectWildCompanionAccess(sheet);

  if (hasWildCompanion) {
    out.push({
      templateId: 'wild-companion',
      kind: 'familiar',
      label: 'Wild Companion (Familiar)',
      buttonLabel: 'Summon Wild Companion',
      subtitle: 'CR 0 Beast as Fey · 1 Wild Shape or Spell Slot · Disappears after a Long Rest',
    });
  }

  if (hasFindFamiliar && !hasWildCompanion) {
    out.push({
      templateId: 'find-familiar',
      kind: 'familiar',
      label: hasPactOfTheChain ? 'Pact of the Chain Familiar' : 'Familiar',
      buttonLabel: hasPactOfTheChain ? 'Summon Chain Familiar' : 'Summon Familiar',
      subtitle: hasPactOfTheChain
        ? 'Standard & Pact of the Chain forms (Imp, Sprite, Pseudodragon, Quasit, Sphinx of Wonder)'
        : 'CR 0 Familiar (Owl, Cat, Raven, Bat, Spider, etc.)',
      hasPactOfTheChain,
    });
  }

  const beastMaster = hasSubclassMatch(sheet, /^ranger$/i, /beast\s*master/i, 3);
  if (beastMaster.matched) {
    out.push({
      templateId: 'beast-master-primal',
      kind: 'subclass_pet',
      label: 'Primal Companion',
      buttonLabel: 'Summon Primal Companion',
      subtitle: `Beast Master Lv ${beastMaster.level} · Beast of the Land / Sky / Sea`,
    });
  }

  const battleSmith = hasSubclassMatch(sheet, /^artificer$/i, /battle\s*smith/i, 3);
  if (battleSmith.matched) {
    out.push({
      templateId: 'battle-smith-defender',
      kind: 'subclass_pet',
      label: 'Steel Defender',
      buttonLabel: 'Summon Steel Defender',
      subtitle: `Battle Smith Lv ${battleSmith.level} · AC 15, Force-Empowered Rend, Deflect Attack`,
    });
  }

  const drakewarden = hasSubclassMatch(sheet, /^ranger$/i, /drakewarden/i, 3);
  if (drakewarden.matched) {
    out.push({
      templateId: 'drakewarden-drake',
      kind: 'subclass_pet',
      label: 'Drake Companion',
      buttonLabel: 'Summon Drake Companion',
      subtitle: `Drakewarden Lv ${drakewarden.level} · Draconic Essence & Infused Strikes`,
    });
  }

  const wildfire = hasSubclassMatch(sheet, /^druid$/i, /wildfire/i, 2);
  if (wildfire.matched) {
    out.push({
      templateId: 'wildfire-spirit',
      kind: 'subclass_pet',
      label: 'Wildfire Spirit',
      buttonLabel: 'Summon Wildfire Spirit',
      subtitle: `Circle of Wildfire Lv ${wildfire.level} · Flame Seed & Fiery Teleportation`,
    });
  }

  const artillerist = hasSubclassMatch(sheet, /^artificer$/i, /artillerist/i, 3);
  if (artillerist.matched) {
    out.push({
      templateId: 'artillerist-cannon',
      kind: 'subclass_pet',
      label: 'Eldritch Cannon',
      buttonLabel: 'Summon Eldritch Cannon',
      subtitle: `Artillerist Lv ${artillerist.level} · Flamethrower / Force Ballista / Protector`,
    });
  }

  const creation = hasSubclassMatch(sheet, /^bard$/i, /creation/i, 6);
  if (creation.matched) {
    out.push({
      templateId: 'creation-dancing-item',
      kind: 'subclass_pet',
      label: 'Dancing Item',
      buttonLabel: 'Summon Dancing Item',
      subtitle: `College of Creation Lv ${creation.level} · Force-Empowered Slam & Irrepressible Dance`,
    });
  }

  const shadowSorc = hasSubclassMatch(sheet, /^sorcerer$/i, /shadow/i, 6);
  if (shadowSorc.matched) {
    out.push({
      templateId: 'shadow-hound',
      kind: 'subclass_pet',
      label: 'Hound of Ill Omen',
      buttonLabel: 'Summon Hound of Ill Omen',
      subtitle: `Shadow Magic Lv ${shadowSorc.level} · Dire Wolf + ${Math.max(1, Math.floor(shadowSorc.level / 2))} Temp HP`,
    });
  }

  return out;
}

/** Compute live, level-scaled stats, attacks, and traits for any CharacterCompanion */
export function computeCompanionStats(
  companion: CharacterCompanion,
  sheet: CharacterSheet
): ComputedCompanionStats {
  const pb = sheet.proficiencyBonus;
  const ruleset = sheet.state.ruleset;
  const templateId = companion.templateId as SubclassPetTemplateId | undefined;

  // 1. Find Familiar & 2024 Druid Wild Companion (Standard + Pact of the Chain + CR 0 Beasts)
  if (
    companion.kind === 'familiar' ||
    templateId === 'find-familiar' ||
    templateId === 'wild-companion'
  ) {
    const isWildCompanion =
      templateId === 'wild-companion' || companion.summonSource === 'wild-companion';
    const formKey = (companion.form || 'owl').toLowerCase();
    const matchedForm = ALL_FAMILIAR_FORMS.find(
      (f) => f.id === formKey || f.label.toLowerCase() === formKey
    );
    const fallbackForm = matchedForm ?? STANDARD_FAMILIAR_FORMS[0];
    const resolvedMonsterId =
      companion.monsterId || getFamiliarMonsterId(fallbackForm, ruleset);
    const creatureType: CompanionCreatureType = isWildCompanion
      ? 'Fey'
      : companion.creatureType ?? 'Fey';
    const { hasPactOfTheChain } = detectFamiliarAccess(sheet);
    const formChoices = isWildCompanion
      ? STANDARD_FAMILIAR_FORMS
      : hasPactOfTheChain
        ? ALL_FAMILIAR_FORMS
        : STANDARD_FAMILIAR_FORMS;
    const displayFormLabel =
      matchedForm?.label ?? (companion.monsterId ? companion.monsterId.split('|')[0] : companion.name);

    return {
      companion,
      ac: matchedForm ? matchedForm.ac : companion.ac,
      maxHp: matchedForm ? matchedForm.hp : companion.maxHp,
      speed: matchedForm ? matchedForm.speed : companion.form || 'See stat block',
      typeBadge: isWildCompanion
        ? `Wild Companion · Fey (${displayFormLabel})`
        : `Familiar · ${creatureType} (${displayFormLabel})`,
      formOptions: isWildCompanion
        ? undefined
        : formChoices.map((f) => ({
            value: f.id,
            label: f.pactOfTheChain ? `${f.label} (Chain)` : f.label,
          })),
      supportsFamiliarCreatureType: !isWildCompanion,
      attacks:
        !isWildCompanion && hasPactOfTheChain
          ? [
              {
                name: 'Pact of the Chain Attack',
                damage: 'Uses creature stat block',
                notes: 'Can forgo one of your attacks (or Bonus Action in 2024) to command the familiar to make its own attack.',
              },
            ]
          : [],
      traits: [
        ...(isWildCompanion
          ? [{ name: 'Wild Companion', text: WILD_COMPANION_NOTE, kind: 'trait' as const }]
          : []),
        ...(matchedForm?.quickNote
          ? [{ name: matchedForm.label, text: matchedForm.quickNote, kind: 'trait' as const }]
          : []),
        {
          name: 'Telepathic Bond (100 ft.)',
          text: 'Communicate telepathically within 100 ft. As an Action (2014) or Bonus Action (2024), see through its eyes and hear what it hears.',
          kind: 'trait',
        },
        {
          name: 'Deliver Touch Spells',
          text: 'When you cast a spell with a range of Touch, your familiar within 100 ft. can deliver the spell as if it cast it (uses its Reaction).',
          kind: 'reaction',
        },
        {
          name: 'Pocket Dimension',
          text: 'As an Action, temporarily dismiss the familiar to a pocket dimension or cause it to reappear in any unoccupied space within 30 ft.',
          kind: 'action',
        },
      ],
      monsterId: resolvedMonsterId,
    };
  }

  // 2. Beast Master Ranger — Primal Companion (Land / Sky / Sea)
  if (templateId === 'beast-master-primal') {
    const rangerLevel = Math.max(3, getClassLevel(sheet, /^ranger$/i) || sheet.totalLevel);
    const { spellAttack, spellDC } = getSpellAttackAndDc(sheet, 'wis');
    const form =
      companion.form === 'sky' || companion.form === 'sea' ? companion.form : 'land';
    const ac = 13 + pb;
    const maxHp = form === 'sky' ? 4 + 4 * rangerLevel : 5 + 5 * rangerLevel;
    const speed =
      form === 'sky'
        ? '10 ft., fly 60 ft.'
        : form === 'sea'
          ? '5 ft., swim 60 ft.'
          : '40 ft., climb 40 ft.';

    const attack: ComputedCompanionAttack =
      form === 'sky'
        ? {
            name: 'Shred',
            toHit: formatSigned(spellAttack),
            damage: `1d4 + ${3 + pb} slashing`,
            notes: 'Flyby: does not provoke opportunity attacks when flying out of reach.',
          }
        : form === 'sea'
          ? {
              name: 'Binding Strike',
              toHit: formatSigned(spellAttack),
              damage: `1d6 + ${2 + pb} piercing/bludgeoning`,
              notes: `On hit, target is Grappled (escape DC ${spellDC}).`,
            }
          : {
              name: 'Maul',
              toHit: formatSigned(spellAttack),
              damage: `1d8 + ${2 + pb} slashing`,
              notes: `Charge: if beast moved 20+ ft. straight, +1d6 slashing & STR save DC ${spellDC} or Prone.`,
            };

    return {
      companion,
      ac,
      maxHp,
      speed,
      typeBadge: `Primal Companion · Beast of the ${form.charAt(0).toUpperCase() + form.slice(1)}`,
      formOptions: [
        { value: 'land', label: 'Beast of the Land' },
        { value: 'sky', label: 'Beast of the Sky' },
        { value: 'sea', label: 'Beast of the Sea' },
      ],
      attacks: [attack],
      traits: [
        {
          name: 'Primal Bond',
          text: `Add your Proficiency Bonus (${formatSigned(pb)}) to any ability check or saving throw the beast makes.`,
          kind: 'trait',
        },
        ...(rangerLevel >= 7
          ? [
              {
                name: 'Exceptional Training',
                text: 'Bonus Action: Dash, Disengage, or Help. Attacks count as magical / Force damage.',
                kind: 'trait' as const,
              },
            ]
          : []),
      ],
    };
  }

  // 3. Battle Smith Artificer — Steel Defender
  if (templateId === 'battle-smith-defender') {
    const artLevel = Math.max(3, getClassLevel(sheet, /^artificer$/i) || sheet.totalLevel);
    const { spellAttack, abilityMod: intMod } = getSpellAttackAndDc(sheet, 'int');
    const improved = artLevel >= 15;
    const ac = improved ? 17 : 15;
    const maxHp = Math.max(1, 2 + intMod + 5 * artLevel);

    return {
      companion,
      ac,
      maxHp,
      speed: '40 ft.',
      typeBadge: 'Construct · Steel Defender',
      immunities: ['Poison', 'Charmed', 'Exhaustion', 'Poisoned'],
      attacks: [
        {
          name: 'Force-Empowered Rend',
          toHit: formatSigned(spellAttack),
          damage: `1d8 + ${pb} force`,
        },
      ],
      traits: [
        {
          name: 'Repair (3/Day)',
          text: `Magical mechanism restores 2d8 + ${pb} HP to itself or one construct/object within 5 ft.`,
          kind: 'action',
        },
        {
          name: 'Deflect Attack',
          text: improved
            ? `Impose disadvantage on an attack roll against another target within 5 ft., dealing 1d4 + ${intMod} force damage to the attacker.`
            : 'Impose disadvantage on the attack roll of one creature it can see within 5 ft. attacking a target other than the defender.',
          kind: 'reaction',
        },
        {
          name: 'Vigilant',
          text: 'The defender cannot be surprised. Mending restores 2d6 HP.',
          kind: 'trait',
        },
      ],
    };
  }

  // 4. Drakewarden Ranger — Drake Companion
  if (templateId === 'drakewarden-drake') {
    const rangerLevel = Math.max(3, getClassLevel(sheet, /^ranger$/i) || sheet.totalLevel);
    const essence: CompanionEssence = companion.essence ?? 'Fire';
    const ac = 14 + pb;
    const maxHp = 5 + 5 * rangerLevel;
    const speed = rangerLevel >= 7 ? '40 ft., fly 40 ft.' : '40 ft.';
    const extraDice = rangerLevel >= 15 ? '2d6' : '1d6';

    return {
      companion,
      ac,
      maxHp,
      speed,
      typeBadge: `Dragon · ${essence} Drake`,
      supportsEssence: true,
      immunities: [essence],
      attacks: [
        {
          name: 'Bite',
          toHit: formatSigned(3 + pb),
          damage: `1d6 + ${pb} piercing + ${extraDice} ${essence.toLowerCase()}`,
        },
      ],
      traits: [
        {
          name: 'Infused Strikes',
          text: `When another creature within 30 ft. hits with a weapon attack, infuse it with an extra 1d6 ${essence.toLowerCase()} damage.`,
          kind: 'reaction',
        },
        {
          name: 'Draconic Essence',
          text: `Immune to ${essence} damage. Speaks Draconic and understands your languages.`,
          kind: 'trait',
        },
      ],
    };
  }

  // 5. Circle of Wildfire Druid — Wildfire Spirit
  if (templateId === 'wildfire-spirit') {
    const druidLevel = Math.max(2, getClassLevel(sheet, /^druid$/i) || sheet.totalLevel);
    const { spellAttack, spellDC } = getSpellAttackAndDc(sheet, 'wis');
    const ac = 13;
    const maxHp = 5 + 5 * druidLevel;

    return {
      companion,
      ac,
      maxHp,
      speed: '30 ft., fly 30 ft. (hover)',
      typeBadge: 'Elemental · Wildfire Spirit',
      immunities: ['Fire', 'Charmed', 'Frightened', 'Grappled', 'Prone', 'Restrained'],
      attacks: [
        {
          name: 'Flame Seed',
          toHit: formatSigned(spellAttack),
          damage: `1d6 + ${pb} fire`,
          notes: 'Ranged 60 ft.',
        },
      ],
      traits: [
        {
          name: 'Fiery Teleportation',
          text: `Spirit and each willing creature within 5 ft. teleport up to 15 ft.; each creature left within 5 ft. makes a DEX save (DC ${spellDC}) or takes 1d6 + ${pb} fire damage.`,
          kind: 'action',
        },
      ],
    };
  }

  // 6. Artillerist Artificer — Eldritch Cannon
  if (templateId === 'artillerist-cannon') {
    const artLevel = Math.max(3, getClassLevel(sheet, /^artificer$/i) || sheet.totalLevel);
    const { spellAttack, spellDC, abilityMod: intMod } = getSpellAttackAndDc(sheet, 'int');
    const mode =
      companion.form === 'force-ballista' || companion.form === 'protector'
        ? companion.form
        : 'flamethrower';
    const diceCount = artLevel >= 9 ? 3 : 2;
    const ac = 18;
    const maxHp = 5 * artLevel;

    const attack: ComputedCompanionAttack =
      mode === 'force-ballista'
        ? {
            name: 'Force Ballista',
            toHit: formatSigned(spellAttack),
            damage: `${diceCount}d8 force`,
            notes: 'Ranged 120 ft. Pushes target 5 ft. away.',
          }
        : mode === 'protector'
          ? {
              name: 'Protector Pulse',
              damage: `1d8 + ${Math.max(1, intMod)} Temp HP`,
              notes: 'Self & chosen creatures within 10 ft. gain Temporary HP.',
            }
          : {
              name: 'Flamethrower',
              damage: `${diceCount}d8 fire`,
              notes: `15-ft. cone, DEX save DC ${spellDC} (half on success).`,
            };

    const modeLabel =
      mode === 'force-ballista'
        ? 'Force Ballista'
        : mode === 'protector'
          ? 'Protector'
          : 'Flamethrower';

    return {
      companion,
      ac,
      maxHp,
      speed: '15 ft. (legs)',
      typeBadge: `Construct · ${modeLabel} Cannon`,
      formOptions: [
        { value: 'flamethrower', label: 'Flamethrower' },
        { value: 'force-ballista', label: 'Force Ballista' },
        { value: 'protector', label: 'Protector' },
      ],
      immunities: ['Poison', 'Psychic'],
      attacks: [attack],
      traits: [
        {
          name: 'Bonus Action Activation',
          text: 'Activate within 60 ft. as a Bonus Action. Mending restores 2d6 HP. Lasts 1 hour.',
          kind: 'trait',
        },
        ...(artLevel >= 9
          ? [
              {
                name: 'Explosive Cannon',
                text: `Action to detonate (20-ft. radius, DEX save DC ${spellDC}, 3d8 force, half on save).`,
                kind: 'action' as const,
              },
            ]
          : []),
      ],
    };
  }

  // 7. College of Creation Bard — Dancing Item
  if (templateId === 'creation-dancing-item') {
    const bardLevel = Math.max(6, getClassLevel(sheet, /^bard$/i) || sheet.totalLevel);
    const { spellAttack } = getSpellAttackAndDc(sheet, 'cha');
    const ac = 16;
    const maxHp = 10 + 5 * bardLevel;

    return {
      companion,
      ac,
      maxHp,
      speed: '30 ft., fly 30 ft. (hover)',
      typeBadge: 'Construct · Dancing Item',
      immunities: ['Poison', 'Psychic', 'Charmed', 'Exhaustion', 'Poisoned', 'Frightened'],
      attacks: [
        {
          name: 'Force-Empowered Slam',
          toHit: formatSigned(spellAttack),
          damage: `1d10 + ${pb} force`,
        },
      ],
      traits: [
        {
          name: 'Irrepressible Dance',
          text: 'Creatures starting their turn within 10 ft. have speed increased by 10 ft. (allies) or reduced by 10 ft. (hostile).',
          kind: 'trait',
        },
        {
          name: 'Immutable Form',
          text: 'Immune to any spell or effect that would alter its form.',
          kind: 'trait',
        },
      ],
    };
  }

  // 8. Shadow Magic Sorcerer — Hound of Ill Omen
  if (templateId === 'shadow-hound') {
    const sorcLevel = Math.max(6, getClassLevel(sheet, /^sorcerer$/i) || sheet.totalLevel);
    const bonusTempHp = Math.max(1, Math.floor(sorcLevel / 2));
    const monsterId = companion.monsterId || (ruleset === '2024' ? 'Dire Wolf|XMM' : 'Dire Wolf|MM');

    return {
      companion,
      ac: 14,
      maxHp: 37,
      recommendedTempHp: bonusTempHp,
      speed: '50 ft.',
      typeBadge: 'Monstrosity · Hound of Ill Omen',
      attacks: [
        {
          name: 'Bite',
          toHit: '+5',
          damage: '2d6 + 3 piercing',
          notes: 'Target makes DC 13 STR save or is knocked Prone.',
        },
      ],
      traits: [
        {
          name: 'Ill Omen',
          text: 'While the hound is within 5 ft. of its target, the target has disadvantage on saving throws against any spell you cast.',
          kind: 'trait',
        },
        {
          name: 'Shadow Form',
          text: `Starts with +${bonusTempHp} Temp HP (floor(Sorcerer Lv / 2)). Can move through creatures and objects as difficult terrain (5 force damage if ending turn inside).`,
          kind: 'trait',
        },
      ],
      monsterId,
    };
  }

  // 9. Custom / Mount / 5etools Monster Companion
  return {
    companion,
    ac: companion.ac,
    maxHp: companion.maxHp,
    speed: companion.form || 'See stat block',
    typeBadge: companion.creatureType
      ? `${companion.creatureType} · Companion`
      : companion.monsterId
        ? `5etools · ${companion.monsterId.split('|')[1] ?? 'Monster'}`
        : 'Custom Companion',
    attacks: [],
    traits: companion.notes
      ? [{ name: 'Notes', text: companion.notes, kind: 'trait' }]
      : [],
    monsterId: companion.monsterId,
  };
}

/** Create a ready-to-save CharacterCompanion from an auto-detected template */
export function createCompanionFromTemplate(
  templateId: SubclassPetTemplateId,
  sheet: CharacterSheet
): CharacterCompanion {
  const id = generateCharacterId();
  const ruleset = sheet.state.ruleset;

  if (templateId === 'wild-companion') {
    const defaultForm = STANDARD_FAMILIAR_FORMS[0];
    return {
      id,
      kind: 'familiar',
      templateId: 'wild-companion',
      summonSource: 'wild-companion',
      name: defaultForm.label,
      form: defaultForm.id,
      creatureType: 'Fey',
      monsterId: getFamiliarMonsterId(defaultForm, ruleset),
      currentHp: defaultForm.hp,
      maxHp: defaultForm.hp,
      tempHp: 0,
      ac: defaultForm.ac,
      notes: WILD_COMPANION_NOTE,
      active: true,
    };
  }

  if (templateId === 'find-familiar') {
    const { hasPactOfTheChain } = detectFamiliarAccess(sheet);
    const defaultForm = hasPactOfTheChain ? PACT_OF_THE_CHAIN_FORMS[0] : STANDARD_FAMILIAR_FORMS[0];
    return {
      id,
      kind: 'familiar',
      templateId,
      name: defaultForm.label,
      form: defaultForm.id,
      creatureType: hasPactOfTheChain ? 'Fiend' : 'Fey',
      monsterId: getFamiliarMonsterId(defaultForm, ruleset),
      currentHp: defaultForm.hp,
      maxHp: defaultForm.hp,
      tempHp: 0,
      ac: defaultForm.ac,
      active: true,
    };
  }

  const draft: CharacterCompanion = {
    id,
    kind: 'subclass_pet',
    templateId,
    name:
      templateId === 'beast-master-primal'
        ? 'Primal Companion'
        : templateId === 'battle-smith-defender'
          ? 'Steel Defender'
          : templateId === 'drakewarden-drake'
            ? 'Drake Companion'
            : templateId === 'wildfire-spirit'
              ? 'Wildfire Spirit'
              : templateId === 'artillerist-cannon'
                ? 'Eldritch Cannon'
                : templateId === 'creation-dancing-item'
                  ? 'Dancing Item'
                  : 'Hound of Ill Omen',
    form:
      templateId === 'beast-master-primal'
        ? sheet.state.subclassTrackers?.beastMasterForm ?? 'land'
        : templateId === 'artillerist-cannon'
          ? sheet.state.subclassTrackers?.artilleristCannonMode ?? 'flamethrower'
          : undefined,
    essence:
      templateId === 'drakewarden-drake'
        ? sheet.state.subclassTrackers?.drakeEssence ?? 'Fire'
        : undefined,
    monsterId:
      templateId === 'shadow-hound'
        ? ruleset === '2024'
          ? 'Dire Wolf|XMM'
          : 'Dire Wolf|MM'
        : undefined,
    currentHp: 1,
    maxHp: 1,
    tempHp: 0,
    ac: 10,
    active: true,
  };

  const computed = computeCompanionStats(draft, sheet);
  return {
    ...draft,
    ac: computed.ac,
    maxHp: computed.maxHp,
    currentHp: computed.maxHp,
    tempHp: computed.recommendedTempHp ?? 0,
    ...(computed.monsterId ? { monsterId: computed.monsterId } : {}),
  };
}
