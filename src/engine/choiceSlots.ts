import type {
  CompendiumBackground,
  CompendiumClass,
  CompendiumData,
  CompendiumSubclass,
  SkillKey,
} from '../types/compendium';
import type { CharacterState, ChoiceSlot } from '../types/character';
import { ABILITY_LABELS, ABILITY_ORDER, SKILLS } from './constants';

const SKILL_LOOKUP = Object.fromEntries(SKILLS.map((s) => [s.key, s]));

function getFightingStyleCodeForClass(className: string): string {
  const lower = className.toLowerCase();
  if (lower === 'paladin') return 'FS:P';
  if (lower === 'ranger') return 'FS:R';
  return 'FS:F';
}

function getWarlockInvocationCount(level: number, ruleset: '2014' | '2024'): number {
  if (ruleset === '2024') {
    if (level >= 18) return 10;
    if (level >= 15) return 9;
    if (level >= 12) return 8;
    if (level >= 9) return 7;
    if (level >= 7) return 6;
    if (level >= 5) return 5;
    if (level >= 2) return 3;
    return 1;
  }
  // 2014 table
  if (level < 2) return 0;
  if (level >= 18) return 8;
  if (level >= 15) return 7;
  if (level >= 12) return 6;
  if (level >= 9) return 5;
  if (level >= 7) return 4;
  if (level >= 5) return 3;
  return 2;
}

export interface ChoiceSlotBuildInput {
  state: CharacterState;
  compendium: CompendiumData;
  cls: CompendiumClass;
  subclass: CompendiumSubclass | null;
  background: CompendiumBackground | null;
  backgroundSkills: Set<SkillKey>;
  allProficientSkills: Set<SkillKey>;
  cantripsLimit: number;
  spellsLimit: number;
  maxSpellLevel: number;
  spellListClass: string | null;
}

/**
 * Pure, reactive generator for every dynamic choice slot unlocked by the character's
 * current Ruleset, Class, Subclass, Background, and Level.
 */
export function buildChoiceSlots(input: ChoiceSlotBuildInput): ChoiceSlot[] {
  const {
    state,
    compendium,
    cls,
    background,
    backgroundSkills,
    allProficientSkills,
    cantripsLimit,
    spellsLimit,
    maxSpellLevel,
    spellListClass,
  } = input;

  const slots: ChoiceSlot[] = [];

  // 1. 2024 Background Ability Score Increases (+2/+1 or +1/+1/+1)
  if (state.ruleset === '2024' && background) {
    const allowedAbilities =
      background.abilityOptions && background.abilityOptions.length > 0
        ? background.abilityOptions
        : [...ABILITY_ORDER];

    slots.push({
      id: 'background-ability-bonus',
      kind: 'background-ability',
      title: 'Background Ability Bonuses',
      sourceLabel: `${background.name} (2024)`,
      unlockLevel: 1,
      maxSelections: 3,
      options: allowedAbilities.map((ab) => ({
        id: ab,
        label: ABILITY_LABELS[ab],
      })),
      meta: { allowedAbilities },
    });
  }

  // 2. Class Starting Skill Proficiencies
  if (cls.skillChoices.choose > 0) {
    slots.push({
      id: 'class-skills',
      kind: 'skill',
      title: `Class Skill Proficiencies (Choose ${cls.skillChoices.choose})`,
      sourceLabel: `${cls.name} Lv 1`,
      unlockLevel: 1,
      maxSelections: cls.skillChoices.choose,
      options: cls.skillChoices.from.map((skillKey) => {
        const def = SKILL_LOOKUP[skillKey];
        const fromBg = backgroundSkills.has(skillKey);
        return {
          id: skillKey,
          label: def ? def.label : skillKey,
          subtitle: def ? def.ability.toUpperCase() : undefined,
          disabled: fromBg,
          disabledReason: fromBg ? `Already granted by ${background?.name ?? 'Background'}` : undefined,
        };
      }),
    });
  }

  // 3. Fighting Styles (unlocked by class level)
  const fsCode = getFightingStyleCodeForClass(cls.name);
  const fightingStyleOptions = compendium.optionalFeatures.filter(
    (opt) =>
      opt.edition === state.ruleset &&
      (opt.featureTypes.includes(fsCode) ||
        opt.featureTypes.includes('FS:F') && cls.name.toLowerCase() === 'fighter')
  );

  for (const fsLevel of cls.fightingStyleLevels) {
    if (state.level >= fsLevel) {
      slots.push({
        id: `fighting-style-lv-${fsLevel}`,
        kind: 'fighting-style',
        title: 'Fighting Style',
        sourceLabel: `${cls.name} Lv ${fsLevel}`,
        unlockLevel: fsLevel,
        maxSelections: 1,
        options: fightingStyleOptions.map((opt) => ({
          id: opt.id,
          label: opt.name,
          subtitle: opt.source,
          description: opt.description,
        })),
      });
    }
  }

  // 4. Expertise (unlocked by class level; choices drawn from proficient skills)
  for (const exp of cls.expertiseLevels) {
    if (state.level >= exp.level) {
      const proficientOptions = SKILLS.filter((s) => allProficientSkills.has(s.key)).map((s) => ({
        id: s.key,
        label: s.label,
        subtitle: s.ability.toUpperCase(),
      }));

      slots.push({
        id: `expertise-lv-${exp.level}`,
        kind: 'expertise',
        title: `Expertise (Choose ${exp.count})`,
        sourceLabel: `${cls.name} Lv ${exp.level}`,
        unlockLevel: exp.level,
        maxSelections: exp.count,
        options: proficientOptions,
      });
    }
  }

  // 5. Eldritch Invocations (Warlock)
  if (cls.name.toLowerCase() === 'warlock') {
    const invCount = getWarlockInvocationCount(state.level, state.ruleset);
    if (invCount > 0) {
      const invocations = compendium.optionalFeatures.filter(
        (opt) => opt.edition === state.ruleset && opt.featureTypes.includes('EI')
      );
      if (invocations.length > 0) {
        slots.push({
          id: 'eldritch-invocations',
          kind: 'optional-feature',
          title: `Eldritch Invocations (Choose ${invCount})`,
          sourceLabel: `Warlock Lv ${state.ruleset === '2024' ? 1 : 2}`,
          unlockLevel: state.ruleset === '2024' ? 1 : 2,
          maxSelections: invCount,
          options: invocations.map((inv) => ({
            id: inv.id,
            label: inv.name,
            subtitle: inv.prerequisite ?? inv.source,
            description: inv.description,
          })),
        });
      }
    }
  }

  // 6. Ability Score Improvements / Feats
  const featsForEdition = compendium.feats.filter((f) => f.edition === state.ruleset);
  for (const asiLevel of cls.asiLevels) {
    if (state.level >= asiLevel) {
      slots.push({
        id: `asi-lv-${asiLevel}`,
        kind: 'asi',
        title: `Ability Score Improvement or Feat (Lv ${asiLevel})`,
        sourceLabel: `${cls.name} Lv ${asiLevel}`,
        unlockLevel: asiLevel,
        maxSelections: 1,
        options: featsForEdition.map((f) => ({
          id: f.id,
          label: f.name,
          subtitle: f.category ? `${f.source} · ${f.category}` : f.source,
          description: f.description,
        })),
      });
    }
  }

  // 7. Cantrips Known
  if (cantripsLimit > 0 && spellListClass) {
    const classCantrips = compendium.spells.filter(
      (sp) =>
        sp.edition === state.ruleset &&
        sp.level === 0 &&
        (sp.classes.length === 0 || sp.classes.includes(spellListClass))
    );

    slots.push({
      id: 'cantrips',
      kind: 'cantrips',
      title: `Cantrips (Choose ${cantripsLimit})`,
      sourceLabel: `${cls.name} Spellcasting`,
      unlockLevel: 1,
      maxSelections: cantripsLimit,
      options: classCantrips.map((sp) => ({
        id: sp.id,
        label: sp.name,
        subtitle: `${sp.school} · ${sp.castingTime}`,
        description: sp.description,
      })),
      meta: { spellListLabel: spellListClass },
    });
  }

  // 8. Spells Known / Prepared
  if (spellsLimit > 0 && maxSpellLevel >= 1 && spellListClass) {
    const availableSpells = compendium.spells.filter(
      (sp) =>
        sp.edition === state.ruleset &&
        sp.level >= 1 &&
        sp.level <= maxSpellLevel &&
        (sp.classes.length === 0 || sp.classes.includes(spellListClass))
    );

    const prepWord =
      cls.preparesSpells === 'known' ? 'Spells Known' : 'Prepared Spells';

    slots.push({
      id: 'spells',
      kind: 'spells',
      title: `${prepWord} (Choose ${spellsLimit}, up to Lv ${maxSpellLevel})`,
      sourceLabel: `${cls.name} Spellcasting`,
      unlockLevel: 1,
      maxSelections: spellsLimit,
      options: availableSpells.map((sp) => ({
        id: sp.id,
        label: `${sp.name} (Lv ${sp.level})`,
        subtitle: `${sp.school} · ${sp.castingTime}${sp.concentration ? ' · Conc.' : ''}`,
        description: sp.description,
      })),
      meta: { maxSpellLevel, spellListLabel: spellListClass },
    });
  }

  return slots;
}
