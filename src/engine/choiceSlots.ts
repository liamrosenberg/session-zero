import type {
  AbilityKey,
  CompendiumBackground,
  CompendiumClass,
  CompendiumData,
  CompendiumFeat,
  CompendiumOptionalFeature,
  CompendiumRace,
  CompendiumSpell,
  CompendiumSubclass,
  SkillKey,
  SpeciesSubOption,
} from '../types/compendium';
import type { CharacterState, ChoiceSlot } from '../types/character';
import {
  ABILITY_LABELS,
  ABILITY_ORDER,
  ALL_TOOL_OPTIONS,
  BARBARIAN_PRIMAL_KNOWLEDGE_SKILLS,
  SKILLS,
  WIZARD_SCHOLAR_SKILLS,
  doesSubOptionReplaceBaseAbilities,
  formatToolProficiencyLabel,
  getBackgroundToolChoiceSpecs,
  getClassToolChoiceSpecs,
  getEffectiveAsiLevels,
  getEffectiveExpertiseLevels,
  getFeatToolChoiceSpecs,
} from './constants';
import { normalizeOverlayFeatureId } from './mechanicsOverlay';
import {
  getEffectiveSubclassUnlockLevel,
  getWizardLevelUpSpellbookCap,
  getWizardSavant2024FreeSpellCount,
  getWizardSavantSchool,
  isSubclass2024,
} from './subclassMechanics';
import {
  computeWizardSavantBudget,
  findOverCapWizardSpellIds,
  getWizardSpellBudgetBlockReason,
} from './spellCasting';
import { selectEntriesForRuleset } from '../data/sources';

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
  if (level < 2) return 0;
  if (level >= 18) return 8;
  if (level >= 15) return 7;
  if (level >= 12) return 6;
  if (level >= 9) return 5;
  if (level >= 7) return 4;
  if (level >= 5) return 3;
  return 2;
}

export interface ResolvedClassSlotMeta {
  cls: CompendiumClass;
  subclass: CompendiumSubclass | null;
  level: number;
  isStarting: boolean;
  cantripsLimit: number;
  spellsLimit: number;
  maxClassSpellLevel: number;
  spellListClass: string | null;
}

export interface ChoiceSlotBuildInput {
  state: CharacterState;
  compendium: CompendiumData;
  species: CompendiumRace | null;
  speciesSubOption: SpeciesSubOption | null;
  background: CompendiumBackground | null;
  resolvedClasses: ResolvedClassSlotMeta[];
  totalLevel?: number;
  activeFeats: CompendiumFeat[];
  activeFightingStyleIds: string[];
  activeOptionalFeatureIds: string[];
  fixedSkills: Set<SkillKey>;
  allProficientSkills: Set<SkillKey>;
  /** Skills that already have Expertise from a non-Scholar source */
  nonScholarExpertiseSkills?: Set<SkillKey>;
  fixedToolProficiencies?: Set<string>;
  weaponProficiencies?: string[];
  languageSlots?: ChoiceSlot[];
  /** Lowercase names of all spells & cantrips currently known/prepared by the character */
  knownSpellNames?: Set<string>;
  /** Full CompendiumSpell objects for cantrips currently known by the character */
  knownCantrips?: CompendiumSpell[];
}

export function getWeaponMasteryCount(
  resolvedClasses: Array<{ cls: CompendiumClass; level: number }>,
  activeFeats: CompendiumFeat[],
  ruleset: '2014' | '2024'
): { count: number; sources: string[]; barbarianOnly: boolean } {
  if (ruleset !== '2024') return { count: 0, sources: [], barbarianOnly: false };
  let count = 0;
  let hasNonBarbarianSource = false;
  let hasBarbarian = false;
  const sources: string[] = [];

  for (const { cls, level } of resolvedClasses) {
    const name = cls.name.toLowerCase();
    let grant = 0;
    if (name === 'fighter') {
      grant = level >= 16 ? 6 : level >= 10 ? 5 : level >= 4 ? 4 : 3;
      hasNonBarbarianSource = true;
    } else if (name === 'barbarian') {
      grant = level >= 10 ? 4 : level >= 4 ? 3 : 2;
      hasBarbarian = true;
    } else if (name === 'paladin' || name === 'ranger' || name === 'rogue') {
      grant = 2;
      hasNonBarbarianSource = true;
    }
    if (grant > 0) {
      count += grant;
      sources.push(`${cls.name} (${grant})`);
    }
  }

  const hasWeaponMasterFeat = activeFeats.some(
    (f) => f.name.toLowerCase() === 'weapon master'
  );
  if (hasWeaponMasterFeat) {
    count += 1;
    hasNonBarbarianSource = true;
    sources.push('Weapon Master (+1)');
  }

  return { count, sources, barbarianOnly: hasBarbarian && !hasNonBarbarianSource };
}

export function buildChoiceSlots(input: ChoiceSlotBuildInput): ChoiceSlot[] {
  const {
    state,
    compendium,
    species,
    speciesSubOption,
    background,
    resolvedClasses,
    activeFeats,
    activeFightingStyleIds,
    activeOptionalFeatureIds,
    fixedSkills,
    allProficientSkills,
    nonScholarExpertiseSkills,
    fixedToolProficiencies,
    weaponProficiencies,
    languageSlots = [],
    knownSpellNames,
    knownCantrips = [],
  } = input;

  const slots: ChoiceSlot[] = [];

  // 1. 2014 Species / Subrace Flexible Ability Score Choice (e.g. Half-Elf +1/+1)
  const subReplacesBase = species ? doesSubOptionReplaceBaseAbilities(species, speciesSubOption) : false;
  const activeAbilityChoice: { from: AbilityKey[]; count: number; amount: number } | undefined =
    subReplacesBase
      ? speciesSubOption?.abilityChoice
      : speciesSubOption?.abilityChoice ?? species?.abilityChoice;

  if (state.ruleset === '2014' && species && activeAbilityChoice) {
    const { from, count, amount } = activeAbilityChoice;
    slots.push({
      id: 'species-ability',
      kind: 'species-ability',
      title: `Species Ability Bonus (Choose ${count}, +${amount} each)`,
      sourceLabel: `${species.name}${speciesSubOption ? ` — ${speciesSubOption.name}` : ''} (2014)`,
      unlockLevel: 1,
      maxSelections: count,
      options: from.map((ab) => ({
        id: ab,
        label: ABILITY_LABELS[ab],
        subtitle: `+${amount}`,
      })),
    });
  }

  // 2. Species / Subrace Skill Choice
  const activeSkillChoice = speciesSubOption?.replacesSkills
    ? speciesSubOption.skillChoices
    : speciesSubOption?.skillChoices ?? species?.skillChoices;
  if (species && activeSkillChoice && activeSkillChoice.choose > 0) {
    slots.push({
      id: 'species-skills',
      kind: 'skill',
      title: `Species Skill Proficiencies (Choose ${activeSkillChoice.choose})`,
      sourceLabel: `${species.name}${speciesSubOption ? ` — ${speciesSubOption.name}` : ''}`,
      unlockLevel: 1,
      maxSelections: activeSkillChoice.choose,
      options: activeSkillChoice.from.map((skillKey) => {
        const def = SKILL_LOOKUP[skillKey];
        const alreadyFixed = fixedSkills.has(skillKey);
        return {
          id: skillKey,
          label: def ? def.label : skillKey,
          subtitle: def ? def.ability.toUpperCase() : undefined,
          disabled: alreadyFixed,
          disabledReason: alreadyFixed ? 'Already granted by Background or Species' : undefined,
        };
      }),
    });
  }

  const spellsForRuleset = selectEntriesForRuleset(compendium.spells, state.ruleset);
  const featsForRuleset = selectEntriesForRuleset(compendium.feats, state.ruleset);
  const optFeaturesForRuleset = selectEntriesForRuleset(
    compendium.optionalFeatures,
    state.ruleset
  );

  // 2b. Species Bonus Feat (2024 Human "Versatile" Origin Feat OR 2014 Variant Human Bonus Feat)
  const speciesBonusFeatMode = speciesSubOption?.bonusFeat ?? species?.bonusFeat;
  if (species && speciesBonusFeatMode) {
    const featPool =
      speciesBonusFeatMode === 'origin'
        ? featsForRuleset.filter((f) => f.category === 'O')
        : featsForRuleset;

    slots.push({
      id: 'species-bonus-feat',
      kind: 'origin-feat',
      title:
        speciesBonusFeatMode === 'origin'
          ? 'Versatile — Bonus Origin Feat'
          : 'Bonus Feat (Level 1)',
      sourceLabel: `${species.name}${speciesSubOption ? ` (${speciesSubOption.name})` : ''}`,
      unlockLevel: 1,
      maxSelections: 1,
      options: featPool.map((f) => ({
        id: f.id,
        label: f.name,
        subtitle: f.source,
        source: f.source,
        description: f.description,
      })),
    });
  }

  // 3. 2024 Background Ability Score Increases (+2/+1 or +1/+1/+1)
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

  // 3a. Background Skill Proficiencies Choice (e.g. Haunted One, Anthropologist, Folk Hero variants)
  if (background?.skillChoices && background.skillChoices.choose > 0) {
    const bgFixedSkillSet = new Set(background.skillProficiencies ?? []);
    slots.push({
      id: 'background-skills',
      kind: 'skill',
      title: `${background.name} Skill Proficiencies (Choose ${background.skillChoices.choose})`,
      sourceLabel: `${background.name} Background`,
      unlockLevel: 1,
      maxSelections: background.skillChoices.choose,
      options: background.skillChoices.from.map((skillKey) => {
        const def = SKILL_LOOKUP[skillKey];
        const alreadyFromBg = bgFixedSkillSet.has(skillKey);
        return {
          id: skillKey,
          label: def ? def.label : skillKey,
          subtitle: def ? def.ability.toUpperCase() : undefined,
          disabled: alreadyFromBg,
          disabledReason: alreadyFromBg ? 'Already granted by Background' : undefined,
        };
      }),
    });
  }

  // 3a-ii. Background Category-Based Origin Feat Choice (e.g. RHW Dark Gift backgrounds)
  if (state.ruleset === '2024' && background && !background.originFeat && background.originFeatCategory) {
    const catUpper = background.originFeatCategory.trim().toUpperCase();
    const categoryFeats = featsForRuleset.filter(
      (f) => f.category?.trim().toUpperCase() === catUpper
    );
    if (categoryFeats.length > 0) {
      const catLabel = catUpper === 'DG' ? 'Dark Gift' : catUpper === 'O' ? 'Origin' : catUpper;
      slots.push({
        id: 'background-origin-feat',
        kind: 'origin-feat',
        title: `${background.name} — ${catLabel} Feat`,
        sourceLabel: `${background.name} (2024)`,
        unlockLevel: 1,
        maxSelections: 1,
        options: categoryFeats.map((f) => ({
          id: f.id,
          label: f.name,
          subtitle: f.source,
          source: f.source,
          description: f.description,
        })),
      });
    }
  }

  // 3b. Background & Class Tool, Musical Instrument & Gaming Set Proficiency Pickers
  if (background) {
    const bgToolSpecs = getBackgroundToolChoiceSpecs(background);
    for (const spec of bgToolSpecs) {
      slots.push({
        id: spec.slotId,
        kind: 'tool-proficiency',
        title: spec.title,
        sourceLabel: spec.sourceLabel,
        unlockLevel: 1,
        maxSelections: spec.count,
        options: spec.options.map((o) => ({
          id: o.id,
          label: o.label,
          subtitle: o.category,
          description: o.description,
        })),
      });
    }
  }

  for (const spec of getClassToolChoiceSpecs(resolvedClasses)) {
    slots.push({
      id: spec.slotId,
      kind: 'tool-proficiency',
      title: spec.title,
      sourceLabel: spec.sourceLabel,
      unlockLevel: 1,
      maxSelections: spec.count,
      options: spec.options.map((o) => ({
        id: o.id,
        label: o.label,
        subtitle: o.category,
        description: o.description,
      })),
    });
  }

  // 3c. Edition-Aware Language Choice Slots (2024 Starting/Class/Feat, 2014 Species/Background/Class/Feat)
  for (const langSlot of languageSlots) {
    slots.push(langSlot);
  }

  const featsForEdition = featsForRuleset;

  // 4. Per-Class Unlocked Choice Slots
  for (const entry of resolvedClasses) {
    const {
      cls,
      level,
      isStarting,
      cantripsLimit,
      spellsLimit,
      maxClassSpellLevel,
      spellListClass,
    } = entry;

    // 4a. Starting Class Skills OR Secondary Class Multiclass Skills
    if (isStarting && cls.skillChoices.choose > 0) {
      slots.push({
        id: 'class-skills',
        kind: 'skill',
        title: `${cls.name} Skill Proficiencies (Choose ${cls.skillChoices.choose})`,
        sourceLabel: `${cls.name} Lv 1 (Starting)`,
        unlockLevel: 1,
        maxSelections: cls.skillChoices.choose,
        options: cls.skillChoices.from.map((skillKey) => {
          const def = SKILL_LOOKUP[skillKey];
          const fromFixed = fixedSkills.has(skillKey);
          return {
            id: skillKey,
            label: def ? def.label : skillKey,
            subtitle: def ? def.ability.toUpperCase() : undefined,
            disabled: fromFixed,
            disabledReason: fromFixed ? 'Already granted by Background or Species' : undefined,
          };
        }),
      });
    } else if (
      !isStarting &&
      cls.multiclassProficiencies.skills &&
      cls.multiclassProficiencies.skills.choose > 0
    ) {
      const mcSkills = cls.multiclassProficiencies.skills;
      slots.push({
        id: `mc-skills-${cls.id}`,
        kind: 'skill',
        title: `${cls.name} Multiclass Skill (Choose ${mcSkills.choose})`,
        sourceLabel: `${cls.name} Multiclass`,
        unlockLevel: 1,
        maxSelections: mcSkills.choose,
        options: mcSkills.from.map((skillKey) => {
          const def = SKILL_LOOKUP[skillKey];
          const fromFixed = fixedSkills.has(skillKey);
          return {
            id: skillKey,
            label: def ? def.label : skillKey,
            subtitle: def ? def.ability.toUpperCase() : undefined,
            disabled: fromFixed,
            disabledReason: fromFixed ? 'Already granted by Background or Species' : undefined,
          };
        }),
      });
    }

    // 4b. Fighting Styles (2014 optionalFeatures FS:* AND 2024 Fighting Style Feats category === 'FS')
    const fsCode = getFightingStyleCodeForClass(cls.name);
    const fightingStyleFromOpt = optFeaturesForRuleset
      .filter(
        (opt) =>
          opt.featureTypes.includes(fsCode) ||
          (opt.featureTypes.includes('FS:F') && cls.name.toLowerCase() === 'fighter')
      )
      .map((opt) => ({
        id: opt.id,
        label: opt.name,
        subtitle: opt.source,
        source: opt.source,
        description: opt.description,
      }));

    const fightingStyleFromFeats = featsForRuleset
      .filter((f) => f.category === 'FS' || f.category === fsCode)
      .map((f) => ({
        id: f.id,
        label: f.name,
        subtitle: `${f.source} · FS`,
        source: f.source,
        description: f.description,
      }));

    // In 2024 mode, prefer 2024 Fighting Style Feats when names overlap with 2014 FS:* Optional Features
    const orderedFs =
      state.ruleset === '2024'
        ? [...fightingStyleFromFeats, ...fightingStyleFromOpt]
        : [...fightingStyleFromOpt, ...fightingStyleFromFeats];
    const seenFsNames = new Set<string>();
    const fightingStyleOptions = orderedFs.filter((o) => {
      const key = o.label.trim().toLowerCase();
      if (seenFsNames.has(key)) return false;
      seenFsNames.add(key);
      return true;
    });

    // R9: Disable Fighting Styles already chosen in another Fighting Style slot (cannot take the same style twice)
    const decorateFightingStyleOptions = (
      slotId: string,
      baseOptions: typeof fightingStyleOptions
    ) => {
      const takenElsewhere = new Set<string>();
      for (const [k, vals] of Object.entries(state.choices.selections)) {
        if (!k.startsWith('fighting-style-') || k === slotId) continue;
        for (const v of vals ?? []) {
          takenElsewhere.add(normalizeOverlayFeatureId(v));
        }
      }
      return baseOptions.map((o) => {
        const normId = normalizeOverlayFeatureId(o.id);
        if (takenElsewhere.has(normId)) {
          return {
            ...o,
            disabled: true,
            disabledReason: 'Already selected in another Fighting Style slot',
          };
        }
        return o;
      });
    };

    for (const fsLevel of cls.fightingStyleLevels) {
      if (level >= fsLevel) {
        const slotId = `fighting-style-${cls.id}-lv-${fsLevel}`;
        slots.push({
          id: slotId,
          kind: 'fighting-style',
          title: `${cls.name} Fighting Style`,
          sourceLabel: `${cls.name} Lv ${fsLevel}`,
          unlockLevel: fsLevel,
          maxSelections: 1,
          options: decorateFightingStyleOptions(slotId, fightingStyleOptions),
        });
      }
    }

    // 4b-ii. Bard College of Swords Fighting Style (Dueling or Two-Weapon Fighting at Lv 3+)
    const subclassUnlockLevel = getEffectiveSubclassUnlockLevel(cls, state.ruleset);
    const subclassUnlocked = Boolean(entry.subclass && level >= subclassUnlockLevel);

    if (
      cls.name.toLowerCase() === 'bard' &&
      subclassUnlocked &&
      entry.subclass &&
      (entry.subclass.shortName ?? entry.subclass.name).toLowerCase().includes('swords')
    ) {
      const swordsStyles = fightingStyleOptions.filter((o) =>
        /^(dueling|two-weapon fighting)$/i.test(o.label.trim())
      );
      if (swordsStyles.length > 0) {
        const slotId = `fighting-style-${cls.id}-swords`;
        slots.push({
          id: slotId,
          kind: 'fighting-style',
          title: 'College of Swords Fighting Style',
          sourceLabel: 'College of Swords Lv 3',
          unlockLevel: 3,
          maxSelections: 1,
          options: decorateFightingStyleOptions(slotId, swordsStyles),
        });
      }
    }

    // 4b-iii. Bard College of the Moon (FRHoF) Primal Lore (1 Druid Cantrip + 1 Nature/Wisdom Skill)
    if (
      cls.name.toLowerCase() === 'bard' &&
      subclassUnlocked &&
      entry.subclass &&
      /\bmoon\b/i.test(`${entry.subclass.id} ${entry.subclass.name}`)
    ) {
      const druidCantrips = spellsForRuleset
        .filter(
          (sp) =>
            sp.level === 0 &&
            sp.classes.some((c) => c.toLowerCase() === 'druid')
        )
        .sort((a, b) => a.name.localeCompare(b.name));
      if (druidCantrips.length > 0) {
        slots.push({
          id: `cantrip-moon-bard-${cls.id}`,
          kind: 'cantrips',
          title: 'Primal Lore — Bonus Druid Cantrip',
          sourceLabel: 'College of the Moon Lv 3',
          unlockLevel: 3,
          maxSelections: 1,
          options: druidCantrips.map((sp) => ({
            id: sp.id,
            label: sp.name,
            subtitle: `${sp.school} · Druid Cantrip`,
            source: sp.source,
            description: sp.description,
          })),
        });
      }

      const primalSkills: SkillKey[] = [
        'animal_handling',
        'insight',
        'medicine',
        'nature',
        'perception',
        'survival',
      ];
      slots.push({
        id: `skill-moon-bard-${cls.id}`,
        kind: 'skill',
        title: 'Primal Lore — Bonus Skill',
        sourceLabel: 'College of the Moon Lv 3',
        unlockLevel: 3,
        maxSelections: 1,
        options: primalSkills.map((sk) => {
          const def = SKILL_LOOKUP[sk];
          const taken = fixedSkills.has(sk);
          return {
            id: sk,
            label: def.label,
            subtitle: def.ability.toUpperCase(),
            disabled: taken,
            disabledReason: taken ? 'Already proficient' : undefined,
          };
        }),
      });
    }

    // 4b-iv. Cleric Subclass Pickers (Knowledge Expertise, Nature Cantrip/Skill, Arcana Cantrips & Arcane Mastery, Death Necromancy Cantrip)
    if (cls.name.toLowerCase() === 'cleric' && subclassUnlocked && entry.subclass) {
      const subSlug = `${entry.subclass.id} ${entry.subclass.name}`.toLowerCase();

      if (/\bknowledge\b/.test(subSlug)) {
        const knowledgeSkills: SkillKey[] = ['arcana', 'history', 'nature', 'religion'];
        slots.push({
          id: `expertise-knowledge-cleric-${cls.id}`,
          kind: 'expertise',
          title: 'Blessings of Knowledge (Double Proficiency)',
          sourceLabel: 'Knowledge Domain',
          unlockLevel: subclassUnlockLevel,
          maxSelections: 2,
          options: knowledgeSkills.map((sk) => {
            const def = SKILL_LOOKUP[sk];
            return {
              id: sk,
              label: def.label,
              subtitle: `${def.ability.toUpperCase()} · Expertise`,
            };
          }),
        });
      }

      if (/\bnature\b/.test(subSlug)) {
        const druidCantrips = spellsForRuleset
          .filter(
            (sp) =>
              sp.level === 0 &&
              sp.classes.some((c) => c.toLowerCase() === 'druid')
          )
          .sort((a, b) => a.name.localeCompare(b.name));
        if (druidCantrips.length > 0) {
          slots.push({
            id: `cantrip-nature-cleric-${cls.id}`,
            kind: 'cantrips',
            title: 'Acolyte of Nature — Bonus Druid Cantrip',
            sourceLabel: 'Nature Domain',
            unlockLevel: cls.subclassLevel,
            maxSelections: 1,
            options: druidCantrips.map((sp) => ({
              id: sp.id,
              label: sp.name,
              subtitle: `${sp.school} · Druid Cantrip`,
              source: sp.source,
              description: sp.description,
            })),
          });
        }
        const natureSkills: SkillKey[] = ['animal_handling', 'nature', 'survival'];
        slots.push({
          id: `skill-nature-cleric-${cls.id}`,
          kind: 'skill',
          title: 'Acolyte of Nature — Bonus Skill',
          sourceLabel: 'Nature Domain',
          unlockLevel: cls.subclassLevel,
          maxSelections: 1,
          options: natureSkills.map((sk) => {
            const def = SKILL_LOOKUP[sk];
            const taken = fixedSkills.has(sk);
            return {
              id: sk,
              label: def.label,
              subtitle: def.ability.toUpperCase(),
              disabled: taken,
              disabledReason: taken ? 'Already proficient' : undefined,
            };
          }),
        });
      }

      if (/\barcana\b/.test(subSlug)) {
        const wizardCantrips = spellsForRuleset
          .filter(
            (sp) =>
              sp.level === 0 &&
              sp.classes.some((c) => c.toLowerCase() === 'wizard')
          )
          .sort((a, b) => a.name.localeCompare(b.name));
        if (wizardCantrips.length > 0) {
          slots.push({
            id: `cantrip-arcana-cleric-${cls.id}`,
            kind: 'cantrips',
            title: 'Arcane Initiate — Bonus Wizard Cantrips',
            sourceLabel: 'Arcana Domain',
            unlockLevel: cls.subclassLevel,
            maxSelections: 2,
            options: wizardCantrips.map((sp) => ({
              id: sp.id,
              label: sp.name,
              subtitle: `${sp.school} · Wizard Cantrip`,
              source: sp.source,
              description: sp.description,
            })),
          });
        }
        if (level >= 17) {
          for (const spLv of [6, 7, 8, 9] as const) {
            const wizSp = spellsForRuleset
              .filter(
                (sp) =>
                  sp.level === spLv &&
                  sp.classes.some((c) => c.toLowerCase() === 'wizard')
              )
              .sort((a, b) => a.name.localeCompare(b.name));
            if (wizSp.length > 0) {
              slots.push({
                id: `arcane-mastery-${cls.id}-lv-${spLv}`,
                kind: 'spells',
                title: `Arcane Mastery — Level ${spLv} Wizard Spell`,
                sourceLabel: 'Arcana Domain Lv 17',
                unlockLevel: 17,
                maxSelections: 1,
                options: wizSp.map((sp) => ({
                  id: sp.id,
                  label: sp.name,
                  subtitle: `Lv ${sp.level} ${sp.school} · Wizard`,
                  source: sp.source,
                  description: sp.description,
                })),
              });
            }
          }
        }
      }

      if (/\bdeath\b/.test(subSlug)) {
        const necroCantrips = spellsForRuleset
          .filter(
            (sp) =>
              sp.level === 0 &&
              sp.school.toLowerCase() === 'necromancy'
          )
          .sort((a, b) => a.name.localeCompare(b.name));
        if (necroCantrips.length > 0) {
          slots.push({
            id: `cantrip-death-cleric-${cls.id}`,
            kind: 'cantrips',
            title: 'Reaper — Bonus Necromancy Cantrip',
            sourceLabel: 'Death Domain',
            unlockLevel: cls.subclassLevel,
            maxSelections: 1,
            options: necroCantrips.map((sp) => ({
              id: sp.id,
              label: sp.name,
              subtitle: 'Necromancy Cantrip',
              source: sp.source,
              description: sp.description,
            })),
          });
        }
      }
    }

    // 4b-v. Paladin Oath of the Noble Genies (FRHoF) Genie's Splendor Bonus Skill
    if (
      cls.name.toLowerCase() === 'paladin' &&
      subclassUnlocked &&
      entry.subclass &&
      /noble[\s-]?genies/i.test(`${entry.subclass.id} ${entry.subclass.name}`)
    ) {
      const genieSkills: SkillKey[] = ['acrobatics', 'intimidation', 'performance', 'persuasion'];
      slots.push({
        id: `skill-noble-genies-${cls.id}`,
        kind: 'skill',
        title: "Genie's Splendor — Bonus Skill",
        sourceLabel: 'Oath of the Noble Genies Lv 3',
        unlockLevel: 3,
        maxSelections: 1,
        options: genieSkills.map((sk) => {
          const def = SKILL_LOOKUP[sk];
          const taken = fixedSkills.has(sk);
          return {
            id: sk,
            label: def.label,
            subtitle: def.ability.toUpperCase(),
            disabled: taken,
            disabledReason: taken ? 'Already proficient' : undefined,
          };
        }),
      });
    }

    // 4b-vi. Monk Way of the Kensei Weapon Pickers (Melee + Ranged + Extra at Lv 6/11/17)
    if (
      cls.name.toLowerCase() === 'monk' &&
      subclassUnlocked &&
      entry.subclass &&
      /kensei/i.test(`${entry.subclass.id} ${entry.subclass.name}`)
    ) {
      const isKenseiEligible = (it: CompendiumData['items'][number], rangeType: 'melee' | 'ranged') => {
        if (it.category !== 'weapon' || it.isMagic || it.edition !== state.ruleset) return false;
        if (it.weaponRangeType !== rangeType) return false;
        const props = (it.properties ?? []).map((p) => p.toLowerCase());
        if (props.includes('special')) return false;
        if (props.includes('heavy') && !(rangeType === 'ranged' && it.name.toLowerCase() === 'longbow')) {
          return false;
        }
        return true;
      };

      const dedupeByName = (list: CompendiumData['items']) => {
        const seen = new Set<string>();
        return list
          .filter((it) => {
            const k = it.name.toLowerCase();
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          })
          .sort((a, b) => a.name.localeCompare(b.name));
      };

      const meleeWeapons = dedupeByName(
        compendium.items.filter((it) => isKenseiEligible(it, 'melee'))
      );
      const rangedWeapons = dedupeByName(
        compendium.items.filter((it) => isKenseiEligible(it, 'ranged'))
      );

      if (meleeWeapons.length > 0) {
        slots.push({
          id: `kensei-melee-${cls.id}`,
          kind: 'optional-feature',
          title: 'Kensei Weapon — Melee',
          sourceLabel: 'Way of the Kensei Lv 3',
          unlockLevel: 3,
          maxSelections: 1,
          options: meleeWeapons.map((w) => ({
            id: w.name.toLowerCase(),
            label: w.name,
            subtitle: `${w.damage ?? ''} ${w.damageType ?? ''} · Melee`.trim(),
            source: w.source,
          })),
        });
      }

      if (rangedWeapons.length > 0) {
        slots.push({
          id: `kensei-ranged-${cls.id}`,
          kind: 'optional-feature',
          title: 'Kensei Weapon — Ranged',
          sourceLabel: 'Way of the Kensei Lv 3',
          unlockLevel: 3,
          maxSelections: 1,
          options: rangedWeapons.map((w) => ({
            id: w.name.toLowerCase(),
            label: w.name,
            subtitle: `${w.damage ?? ''} ${w.damageType ?? ''} · Ranged`.trim(),
            source: w.source,
          })),
        });
      }

      const extraCount = level >= 17 ? 3 : level >= 11 ? 2 : level >= 6 ? 1 : 0;
      if (extraCount > 0) {
        const allEligible = dedupeByName([...meleeWeapons, ...rangedWeapons]);
        slots.push({
          id: `kensei-extra-${cls.id}`,
          kind: 'optional-feature',
          title: 'Additional Kensei Weapons',
          sourceLabel: `Way of the Kensei Lv ${level >= 17 ? 17 : level >= 11 ? 11 : 6}`,
          unlockLevel: 6,
          maxSelections: extraCount,
          options: allEligible.map((w) => ({
            id: w.name.toLowerCase(),
            label: w.name,
            subtitle: `${w.damage ?? ''} ${w.damageType ?? ''}`.trim(),
            source: w.source,
          })),
        });
      }
    }

    // 4a-ii. 2024 Barbarian Lv 3 — Primal Knowledge (+1 skill proficiency from Barbarian list)
    if (
      (state.ruleset === '2024' || cls.edition === '2024') &&
      cls.name.toLowerCase() === 'barbarian' &&
      level >= 3
    ) {
      const pkSlotId = `skill-primal-knowledge-${cls.id}`;
      const pkSelected = new Set(state.choices.selections[pkSlotId] ?? []);
      slots.push({
        id: pkSlotId,
        kind: 'skill',
        title: 'Primal Knowledge (Choose 1)',
        sourceLabel: `${cls.name} Lv 3 (2024)`,
        unlockLevel: 3,
        maxSelections: 1,
        options: BARBARIAN_PRIMAL_KNOWLEDGE_SKILLS.map((skillKey) => {
          const def = SKILL_LOOKUP[skillKey];
          const alreadyProficient = allProficientSkills.has(skillKey) && !pkSelected.has(skillKey);
          return {
            id: skillKey,
            label: def ? def.label : skillKey,
            subtitle: def ? def.ability.toUpperCase() : undefined,
            disabled: alreadyProficient,
            disabledReason: alreadyProficient ? 'Already proficient' : undefined,
          };
        }),
      });
    }

    // 4c. Expertise
    for (const exp of getEffectiveExpertiseLevels(cls, state.ruleset)) {
      if (level >= exp.level) {
        const proficientOptions = SKILLS.filter((s) => allProficientSkills.has(s.key)).map((s) => ({
          id: s.key,
          label: s.label,
          subtitle: s.ability.toUpperCase(),
        }));

        slots.push({
          id: `expertise-${cls.id}-lv-${exp.level}`,
          kind: 'expertise',
          title: `${cls.name} Expertise (Choose ${exp.count})`,
          sourceLabel: `${cls.name} Lv ${exp.level}`,
          unlockLevel: exp.level,
          maxSelections: exp.count,
          options: proficientOptions,
        });
      }
    }

    // 4c-ii. 2024 Wizard Lv 2 — Scholar (Expertise in 1 proficient skill among Arcana, History, Investigation, Medicine, Nature, Religion)
    if (
      (state.ruleset === '2024' || cls.edition === '2024') &&
      cls.name.toLowerCase() === 'wizard' &&
      level >= 2
    ) {
      const scholarOptions = WIZARD_SCHOLAR_SKILLS.filter(
        (sk) => allProficientSkills.has(sk) && !nonScholarExpertiseSkills?.has(sk)
      ).map((sk) => {
        const def = SKILL_LOOKUP[sk];
        return {
          id: sk,
          label: def ? def.label : sk,
          subtitle: def ? def.ability.toUpperCase() : undefined,
        };
      });

      slots.push({
        id: `expertise-wizard-scholar-${cls.id}`,
        kind: 'expertise',
        title: 'Scholar (Wizard Lv 2) — Expertise (Choose 1)',
        sourceLabel: `${cls.name} Lv 2`,
        unlockLevel: 2,
        maxSelections: 1,
        options: scholarOptions,
        meta:
          scholarOptions.length === 0
            ? {
                reminderNote:
                  'Requires proficiency in Arcana, History, Investigation, Medicine, Nature, or Religion.',
              }
            : undefined,
      });
    }

    // 4d. Warlock Eldritch Invocations (+ 2014 Pact Boon at Level 3)
    if (cls.name.toLowerCase() === 'warlock') {
      if (state.ruleset === '2014' && level >= 3) {
        const pactBoons = compendium.optionalFeatures.filter(
          (opt) => opt.edition === '2014' && opt.featureTypes.includes('PB')
        );
        if (pactBoons.length > 0) {
          slots.push({
            id: `pact-boon-${cls.id}`,
            kind: 'optional-feature',
            title: 'Pact Boon (Choose 1)',
            sourceLabel: 'Warlock Lv 3',
            unlockLevel: 3,
            maxSelections: 1,
            options: pactBoons.map((pb) => ({
              id: pb.id,
              label: pb.name,
              subtitle: pb.source,
              description: pb.description,
            })),
          });
        }
      }

      const invCount = getWarlockInvocationCount(level, state.ruleset);
      if (invCount > 0) {
        const invocations = optFeaturesForRuleset.filter((opt) =>
          opt.featureTypes.includes('EI')
        );
        if (invocations.length > 0) {
          const invSlotId = `eldritch-invocations-${cls.id}`;
          const selectedInvIds = state.choices.selections[invSlotId] ?? [];
          const selectedPactIds = state.choices.selections[`pact-boon-${cls.id}`] ?? [];

          const optById = new Map<string, CompendiumOptionalFeature>(
            compendium.optionalFeatures.map((o) => [o.id, o])
          );
          const selectedPactNamesLower = new Set<string>();
          for (const pid of selectedPactIds) {
            const pObj = optById.get(pid);
            if (pObj) selectedPactNamesLower.add(pObj.name.trim().toLowerCase());
          }

          // Map each selected invocation ID to its normalized name (so an invocation checks OTHER selected invocations)
          const selectedInvNameById = new Map<string, string>();
          for (const sid of selectedInvIds) {
            const sObj = optById.get(sid);
            if (sObj) selectedInvNameById.set(sid, sObj.name.trim().toLowerCase());
          }

          const hasHexOrCurseFeature =
            Boolean(knownSpellNames?.has('hex')) ||
            Boolean(
              subclassUnlocked &&
                entry.subclass &&
                /hexblade/i.test(`${entry.subclass.id} ${entry.subclass.name}`)
            ) ||
            [...selectedInvNameById.values()].some((n) => n === 'sign of ill omen');

          // Warlock cantrips known by this character (for 2024 Agonizing/Repelling Blast & Eldritch Spear)
          const warlockCantripIds = new Set(
            state.choices.selections[`cantrips-${cls.id}`] ??
              (isStarting ? state.choices.selections['cantrips'] ?? [] : [])
          );
          const warlockCantrips = knownCantrips.filter(
            (sp) =>
              sp.level === 0 &&
              (warlockCantripIds.has(sp.id) || sp.classes.includes('warlock'))
          );
          const hasDamageCantrip = warlockCantrips.some((sp) =>
            /\bdamage\b/i.test(sp.description ?? '')
          );
          const hasAttackRollDamageCantrip = warlockCantrips.some(
            (sp) =>
              /\bdamage\b/i.test(sp.description ?? '') &&
              /\b(?:spell attack|attack roll|melee attack|ranged attack)\b/i.test(
                sp.description ?? ''
              )
          );

          const evaluateInvocationUnmetReasons = (inv: CompendiumOptionalFeature): string[] => {
            const pd = inv.prerequisiteData;
            if (!pd) return [];
            const reasons: string[] = [];

            if (pd.warlockLevel && level < pd.warlockLevel) {
              reasons.push(`Requires Warlock ${pd.warlockLevel}`);
            }

            // Other selected invocations (excluding self) + selected 2014 Pact Boons
            const otherActiveFeatureNames = new Set<string>(selectedPactNamesLower);
            for (const [sid, sName] of selectedInvNameById.entries()) {
              if (sid !== inv.id) otherActiveFeatureNames.add(sName);
            }

            if (pd.pactBoon) {
              const pactPhrase = `pact of the ${pd.pactBoon.toLowerCase()}`;
              if (!otherActiveFeatureNames.has(pactPhrase)) {
                reasons.push(`Requires Pact of the ${pd.pactBoon}`);
              }
            }

            if (pd.requiredInvocations && pd.requiredInvocations.length > 0) {
              for (const reqInv of pd.requiredInvocations) {
                if (!otherActiveFeatureNames.has(reqInv.trim().toLowerCase())) {
                  reasons.push(`Requires ${reqInv}`);
                }
              }
            }

            if (pd.requiredSpells && pd.requiredSpells.length > 0) {
              for (const reqSpell of pd.requiredSpells) {
                const lower = reqSpell.trim().toLowerCase();
                const met =
                  lower === 'hex'
                    ? hasHexOrCurseFeature
                    : Boolean(knownSpellNames?.has(lower));
                if (!met) {
                  reasons.push(`Requires ${reqSpell}`);
                }
              }
            }

            if (pd.damageCantripAttackRoll) {
              if (!hasAttackRollDamageCantrip) {
                reasons.push('Requires Warlock attack-roll damage cantrip');
              }
            } else if (pd.damageCantrip) {
              if (!hasDamageCantrip) {
                reasons.push('Requires Warlock damage cantrip');
              }
            }

            return reasons;
          };

          slots.push({
            id: invSlotId,
            kind: 'optional-feature',
            title: `Eldritch Invocations (Choose ${invCount})`,
            sourceLabel: `Warlock Lv ${level}`,
            unlockLevel: state.ruleset === '2024' ? 1 : 2,
            maxSelections: invCount,
            options: invocations.map((inv) => {
              const unmet = evaluateInvocationUnmetReasons(inv);
              return {
                id: inv.id,
                label: inv.name,
                subtitle: inv.prerequisite ?? inv.source,
                source: inv.source,
                description: inv.description,
                disabled: unmet.length > 0,
                disabledReason: unmet.length > 0 ? unmet.join(' · ') : undefined,
              };
            }),
          });
        }
      }

      // 4d-ii. Warlock Mystic Arcanum (Lv 11 -> 6th, Lv 13 -> 7th, Lv 15 -> 8th, Lv 17 -> 9th)
      const arcanumTiers: Array<{ classLv: number; spellLv: number }> = [
        { classLv: 11, spellLv: 6 },
        { classLv: 13, spellLv: 7 },
        { classLv: 15, spellLv: 8 },
        { classLv: 17, spellLv: 9 },
      ];
      for (const tier of arcanumTiers) {
        if (level < tier.classLv) continue;
        const tierSpells = spellsForRuleset.filter(
          (sp) =>
            sp.level === tier.spellLv &&
            (sp.classes.length === 0 || sp.classes.includes('warlock'))
        );
        if (tierSpells.length > 0) {
          slots.push({
            id: `mystic-arcanum-${cls.id}-lv-${tier.spellLv}`,
            kind: 'spells',
            title: `Mystic Arcanum — Level ${tier.spellLv} Spell (Choose 1)`,
            sourceLabel: `Warlock Lv ${tier.classLv} (1/Long Rest)`,
            unlockLevel: tier.classLv,
            maxSelections: 1,
            options: tierSpells.map((sp) => ({
              id: sp.id,
              label: sp.name,
              subtitle: `${sp.school} · ${sp.castingTime}`,
              source: sp.source,
              description: sp.description,
            })),
            meta: { maxSpellLevel: tier.spellLv, spellListLabel: 'warlock' },
          });
        }
      }
    }

    // 4d-iii. Sorcerer Metamagic Choices (2024: 2@L2, 4@L10, 6@L17; 2014: 2@L3, 3@L10, 4@L17)
    if (cls.name.toLowerCase() === 'sorcerer') {
      const mmCount =
        state.ruleset === '2024'
          ? level >= 17
            ? 6
            : level >= 10
              ? 4
              : level >= 2
                ? 2
                : 0
          : level >= 17
            ? 4
            : level >= 10
              ? 3
              : level >= 3
                ? 2
                : 0;
      if (mmCount > 0) {
        const mmOptions = optFeaturesForRuleset.filter((opt) =>
          opt.featureTypes.includes('MM')
        );
        if (mmOptions.length > 0) {
          slots.push({
            id: `metamagic-${cls.id}`,
            kind: 'optional-feature',
            title: `Metamagic Options (Choose ${mmCount})`,
            sourceLabel: `Sorcerer Lv ${level}`,
            unlockLevel: state.ruleset === '2024' ? 2 : 3,
            maxSelections: mmCount,
            options: mmOptions.map((mm) => ({
              id: mm.id,
              label: mm.name,
              subtitle: mm.costLabel ? `${mm.costLabel} · ${mm.source}` : mm.source,
              source: mm.source,
              description: mm.description,
            })),
          });
        }
      }
    }

    // 4d-iv. 2024 Cleric Divine Order (Protector vs. Thaumaturge)
    if (cls.name.toLowerCase() === 'cleric' && state.ruleset === '2024') {
      slots.push({
        id: 'cleric-divine-order',
        kind: 'optional-feature',
        title: 'Divine Order (Choose 1)',
        sourceLabel: 'Cleric Lv 1 (2024)',
        unlockLevel: 1,
        maxSelections: 1,
        options: [
          {
            id: 'protector',
            label: 'Protector',
            subtitle: 'Heavy Armor & Martial Weapons',
            description:
              'Trained for battle, you gain proficiency with Martial weapons and training with Heavy armor.',
          },
          {
            id: 'thaumaturge',
            label: 'Thaumaturge',
            subtitle: '+1 Cantrip & +WIS to Arcana/Religion',
            description:
              'You know one extra cantrip from the Cleric spell list and add your Wisdom modifier (minimum +1) to Intelligence (Arcana) and Intelligence (Religion) checks.',
          },
        ],
      });

      const chosenOrder = state.choices.selections['cleric-divine-order']?.[0];
      if (chosenOrder === 'thaumaturge') {
        const clericCantrips = spellsForRuleset.filter(
          (sp) => sp.level === 0 && sp.classes.includes('cleric')
        );
        slots.push({
          id: 'cleric-thaumaturge-cantrip',
          kind: 'cantrips',
          title: 'Divine Order (Thaumaturge) — Bonus Cleric Cantrip',
          sourceLabel: 'Cleric Lv 1',
          unlockLevel: 1,
          maxSelections: 1,
          options: clericCantrips.map((sp) => ({
            id: sp.id,
            label: sp.name,
            subtitle: `${sp.school} · ${sp.castingTime}`,
            description: sp.description,
          })),
        });
      }

      // #21: 2024 Cleric Lv 7 — Blessed Strikes (Divine Strike vs. Potent Spellcasting)
      if (level >= 7) {
        const improved = level >= 14;
        slots.push({
          id: 'cleric-blessed-strikes',
          kind: 'optional-feature',
          title: improved ? 'Improved Blessed Strikes (Choose 1)' : 'Blessed Strikes (Choose 1)',
          sourceLabel: improved ? 'Cleric Lv 7 / Lv 14 (2024)' : 'Cleric Lv 7 (2024)',
          unlockLevel: 7,
          maxSelections: 1,
          options: [
            {
              id: 'divine-strike',
              label: 'Divine Strike',
              subtitle: improved ? '+2d8 Necrotic/Radiant (1/turn)' : '+1d8 Necrotic/Radiant (1/turn)',
              description: improved
                ? 'Once on each of your turns when you hit a creature with a weapon attack, deal an extra 2d8 Necrotic or Radiant damage.'
                : 'Once on each of your turns when you hit a creature with a weapon attack, deal an extra 1d8 Necrotic or Radiant damage (upgrades to 2d8 at Lv 14).',
            },
            {
              id: 'potent-spellcasting',
              label: 'Potent Spellcasting',
              subtitle: improved ? '+WIS to Cantrips · 2×WIS Temp HP' : '+WIS to Cleric Cantrip Damage',
              description: improved
                ? 'Add your Wisdom modifier to the damage you deal with any Cleric cantrip. When you deal damage with a Cleric cantrip, you can grant yourself or a creature within 60 ft Temporary HP equal to 2 × your Wisdom modifier.'
                : 'Add your Wisdom modifier to the damage you deal with any Cleric cantrip (at Lv 14, also grants 2 × WIS mod Temp HP within 60 ft).',
            },
          ],
        });
      }
    }

    // 4d-iv-b. 2024 Druid Primal Order (Warden vs. Magician)
    if (cls.name.toLowerCase() === 'druid' && state.ruleset === '2024') {
      slots.push({
        id: 'druid-primal-order',
        kind: 'optional-feature',
        title: 'Primal Order (Choose 1)',
        sourceLabel: 'Druid Lv 1 (2024)',
        unlockLevel: 1,
        maxSelections: 1,
        options: [
          {
            id: 'warden',
            label: 'Warden',
            subtitle: 'Medium Armor & Martial Weapons',
            description:
              'Trained for battle, you gain proficiency with Martial weapons and training with Medium armor.',
          },
          {
            id: 'magician',
            label: 'Magician',
            subtitle: '+1 Cantrip & +WIS to Arcana/Nature',
            description:
              'You know one extra cantrip from the Druid spell list and add your Wisdom modifier (minimum +1) to Intelligence (Arcana) and Intelligence (Nature) checks.',
          },
        ],
      });

      const chosenPrimalOrder = state.choices.selections['druid-primal-order']?.[0];
      if (chosenPrimalOrder === 'magician') {
        const druidCantrips = spellsForRuleset.filter(
          (sp) => sp.level === 0 && sp.classes.includes('druid')
        );
        slots.push({
          id: 'druid-magician-cantrip',
          kind: 'cantrips',
          title: 'Primal Order (Magician) — Bonus Druid Cantrip',
          sourceLabel: 'Druid Lv 1',
          unlockLevel: 1,
          maxSelections: 1,
          options: druidCantrips.map((sp) => ({
            id: sp.id,
            label: sp.name,
            subtitle: `${sp.school} · ${sp.castingTime}`,
            description: sp.description,
          })),
        });
      }

      // #25: 2024 Druid Lv 7 — Elemental Fury (Potent Spellcasting vs. Primal Strike)
      if (level >= 7) {
        const improved = level >= 15;
        slots.push({
          id: 'druid-elemental-fury',
          kind: 'optional-feature',
          title: improved ? 'Improved Elemental Fury (Choose 1)' : 'Elemental Fury (Choose 1)',
          sourceLabel: improved ? 'Druid Lv 7 / Lv 15 (2024)' : 'Druid Lv 7 (2024)',
          unlockLevel: 7,
          maxSelections: 1,
          options: [
            {
              id: 'potent-spellcasting',
              label: 'Potent Spellcasting',
              subtitle: improved ? '+WIS to Cantrips · +300 ft Range' : '+WIS to Druid Cantrip Damage',
              description: improved
                ? 'Add your Wisdom modifier to the damage you deal with any Druid cantrip, and increase the range of Druid cantrips with a range of 10+ ft by 300 ft.'
                : 'Add your Wisdom modifier to the damage you deal with any Druid cantrip (at Lv 15, cantrips with 10+ ft range gain +300 ft range).',
            },
            {
              id: 'primal-strike',
              label: 'Primal Strike',
              subtitle: improved
                ? '+2d8 Cold/Fire/Lightning/Thunder (1/turn)'
                : '+1d8 Cold/Fire/Lightning/Thunder (1/turn)',
              description: improved
                ? 'Once on each of your turns when you hit a creature with a weapon attack or Beast form attack in Wild Shape, deal an extra 2d8 Cold, Fire, Lightning, or Thunder damage.'
                : 'Once on each of your turns when you hit a creature with a weapon attack or Beast form attack in Wild Shape, deal an extra 1d8 Cold, Fire, Lightning, or Thunder damage (upgrades to 2d8 at Lv 15).',
            },
          ],
        });
      }
    }

    // 4d-iv-c. Artificer Infusions (Level 2+)
    if (cls.name.toLowerCase() === 'artificer' && level >= 2) {
      const infCount =
        level >= 18 ? 12 : level >= 14 ? 10 : level >= 10 ? 8 : level >= 6 ? 6 : 4;
      const infusions = compendium.optionalFeatures.filter((opt) =>
        opt.featureTypes.includes('AI')
      );
      if (infusions.length > 0) {
        slots.push({
          id: `artificer-infusions-${cls.id}`,
          kind: 'optional-feature',
          title: `Artificer Infusions Known (Choose ${infCount})`,
          sourceLabel: `Artificer Lv ${level}`,
          unlockLevel: 2,
          maxSelections: infCount,
          options: infusions.map((inf) => ({
            id: inf.id,
            label: inf.name,
            subtitle: inf.prerequisite ?? inf.source,
            description: inf.description,
          })),
        });
      }
    }

    // 4d-iv-d. Monk Way of the Four Elements — Elemental Disciplines (Level 3+)
    if (
      cls.name.toLowerCase() === 'monk' &&
      entry.subclass &&
      level >= 3 &&
      (entry.subclass.shortName ?? entry.subclass.name).toLowerCase().includes('four elements')
    ) {
      const discCount = level >= 17 ? 5 : level >= 11 ? 4 : level >= 6 ? 3 : 2;
      const disciplines = compendium.optionalFeatures.filter((opt) =>
        opt.featureTypes.includes('ED')
      );
      if (disciplines.length > 0) {
        slots.push({
          id: `elemental-disciplines-${cls.id}`,
          kind: 'optional-feature',
          title: `Elemental Disciplines (Choose ${discCount})`,
          sourceLabel: `Way of the Four Elements Lv ${level}`,
          unlockLevel: 3,
          maxSelections: discCount,
          options: disciplines.map((ed) => ({
            id: ed.id,
            label: ed.name,
            subtitle: ed.prerequisite ?? ed.source,
            description: ed.description,
          })),
        });
      }
    }

    // 4d-iv-e. Bard Magical Secrets (2014 Lv 10/14/18 + Lore Lv 6; 2024 Lore Lv 6)
    if (cls.name.toLowerCase() === 'bard' && maxClassSpellLevel >= 1) {
      const isLore = (entry.subclass?.shortName ?? entry.subclass?.name ?? '')
        .toLowerCase()
        .includes('lore');
      const allLeveledEditionSpells = spellsForRuleset.filter(
        (sp) => sp.level >= 1 && sp.level <= maxClassSpellLevel
      );

      const secretSlots: Array<{ id: string; title: string; unlockLv: number; list: typeof allLeveledEditionSpells }> = [];
      if (isLore && level >= 6) {
        const lorePool =
          state.ruleset === '2024'
            ? allLeveledEditionSpells.filter(
                (sp) =>
                  sp.classes.includes('bard') ||
                  sp.classes.includes('cleric') ||
                  sp.classes.includes('druid') ||
                  sp.classes.includes('wizard')
              )
            : allLeveledEditionSpells;
        secretSlots.push({
          id: `magical-secrets-${cls.id}-lore-6`,
          title: 'Additional Magical Secrets (Choose 2)',
          unlockLv: 6,
          list: lorePool,
        });
      }

      if ((cls.edition ?? state.ruleset) === '2014') {
        for (const msLv of [10, 14, 18]) {
          if (level >= msLv) {
            secretSlots.push({
              id: `magical-secrets-${cls.id}-lv-${msLv}`,
              title: `Magical Secrets — Lv ${msLv} (Choose 2, Any Class)`,
              unlockLv: msLv,
              list: allLeveledEditionSpells,
            });
          }
        }
      }

      for (const ms of secretSlots) {
        slots.push({
          id: ms.id,
          kind: 'spells',
          title: ms.title,
          sourceLabel: `Bard Lv ${ms.unlockLv}`,
          unlockLevel: ms.unlockLv,
          maxSelections: 2,
          options: ms.list.map((sp) => ({
            id: sp.id,
            label: `${sp.name} (Lv ${sp.level})`,
            subtitle: `${sp.school} · ${sp.castingTime}`,
            description: sp.description,
          })),
          meta: { maxSpellLevel: maxClassSpellLevel },
        });
      }
    }

    // 4d-v. Fighter Subclass Pickers (Battle Master Maneuvers, Rune Knight Runes, Arcane Archer Shots)
    if (cls.name.toLowerCase() === 'fighter' && entry.subclass && level >= 3) {
      const subNameLower = (entry.subclass.shortName ?? entry.subclass.name).toLowerCase();

      if (subNameLower.includes('battle master')) {
        const mvCount = level >= 15 ? 9 : level >= 10 ? 7 : level >= 7 ? 5 : 3;
        const editionMv = optFeaturesForRuleset.filter((opt) =>
          opt.featureTypes.includes('MV:B')
        );
        const mvPool =
          editionMv.length > 0
            ? editionMv
            : compendium.optionalFeatures.filter((opt) => opt.featureTypes.includes('MV:B'));
        if (mvPool.length > 0) {
          slots.push({
            id: `maneuvers-${cls.id}`,
            kind: 'optional-feature',
            title: `Battle Master Maneuvers (Choose ${mvCount})`,
            sourceLabel: `Battle Master Lv ${level}`,
            unlockLevel: 3,
            maxSelections: mvCount,
            options: mvPool.map((mv) => ({
              id: mv.id,
              label: mv.name,
              subtitle: mv.source,
              source: mv.source,
              description: mv.description,
            })),
          });
        }
      }

      if (subNameLower.includes('rune knight')) {
        const runeCount = level >= 15 ? 5 : level >= 10 ? 4 : level >= 7 ? 3 : 2;
        const runes = compendium.optionalFeatures.filter((opt) =>
          opt.featureTypes.includes('RN')
        );
        if (runes.length > 0) {
          slots.push({
            id: `runes-${cls.id}`,
            kind: 'optional-feature',
            title: `Rune Knight Runes (Choose ${runeCount})`,
            sourceLabel: `Rune Knight Lv ${level}`,
            unlockLevel: 3,
            maxSelections: runeCount,
            options: runes.map((rn) => ({
              id: rn.id,
              label: rn.name,
              subtitle: rn.prerequisite ?? rn.source,
              description: rn.description,
            })),
          });
        }
      }

      if (subNameLower.includes('arcane archer')) {
        const shotCount =
          level >= 18 ? 6 : level >= 15 ? 5 : level >= 10 ? 4 : level >= 7 ? 3 : 2;
        const allShots = compendium.optionalFeatures.filter((opt) =>
          opt.featureTypes.includes('AS')
        );
        const matchedSourceShots = allShots.filter(
          (opt) => opt.source.toLowerCase() === entry.subclass!.source.toLowerCase()
        );
        const shotPool = matchedSourceShots.length > 0 ? matchedSourceShots : allShots;
        if (shotPool.length > 0) {
          slots.push({
            id: `arcane-shots-${cls.id}`,
            kind: 'optional-feature',
            title: `Arcane Shot Options (Choose ${shotCount})`,
            sourceLabel: `Arcane Archer Lv ${level}`,
            unlockLevel: 3,
            maxSelections: shotCount,
            options: shotPool.map((sh) => ({
              id: sh.id,
              label: sh.name,
              subtitle: sh.source,
              description: sh.description,
            })),
          });
        }
      }
    }

    // 4e. ASIs / Feats (with 2024 Lv 19 Epic Boon slot & strict EB/FS category gating)
    const isFightingStyleFeat = (cat?: string) => Boolean(cat === 'FS' || cat?.startsWith('FS:'));
    const isEpicBoonFeat = (cat?: string) => cat === 'EB';
    const standardAsiFeats = featsForEdition.filter(
      (f) => !isFightingStyleFeat(f.category) && !isEpicBoonFeat(f.category)
    );
    const epicBoonEligibleFeats = [
      ...featsForEdition.filter((f) => isEpicBoonFeat(f.category)),
      ...standardAsiFeats,
    ];

    const effectiveTotalLevel =
      input.totalLevel ?? resolvedClasses.reduce((sum, c) => sum + c.level, 0);
    const hasClassLevel19Slot = resolvedClasses.some(
      (rc) => rc.level >= 19 && getEffectiveAsiLevels(rc.cls, state.ruleset).some((lv) => lv >= 19)
    );

    for (const asiLevel of getEffectiveAsiLevels(cls, state.ruleset)) {
      if (level >= asiLevel) {
        // R6: In 2024 rules, Epic Boons require Character Level 19+.
        // Single-class builds get them strictly at their Lv 19 slot; multiclass builds
        // reaching Character Level 19-20 without a Lv 19 class slot unlock them on their ASI slots.
        const isEpicBoonClassSlot = state.ruleset === '2024' && asiLevel >= 19;
        const canPickEpicBoon =
          state.ruleset === '2024' &&
          (asiLevel >= 19 ||
            (effectiveTotalLevel >= 19 && resolvedClasses.length > 1 && !hasClassLevel19Slot));
        const eligibleFeats = canPickEpicBoon ? epicBoonEligibleFeats : standardAsiFeats;
        slots.push({
          id: `asi-${cls.id}-lv-${asiLevel}`,
          kind: 'asi',
          title: isEpicBoonClassSlot
            ? `${cls.name} Epic Boon or Feat (Lv ${asiLevel})`
            : canPickEpicBoon
              ? `${cls.name} ASI, Feat, or Epic Boon (Lv ${asiLevel})`
              : `${cls.name} ASI or Feat (Lv ${asiLevel})`,
          sourceLabel: isEpicBoonClassSlot
            ? `${cls.name} Lv ${asiLevel} · Epic Boon`
            : `${cls.name} Lv ${asiLevel}`,
          unlockLevel: asiLevel,
          maxSelections: 1,
          options: eligibleFeats.map((f) => ({
            id: f.id,
            label: f.name,
            subtitle: f.category ? `${f.source} · ${f.category}` : f.source,
            source: f.source,
            description: f.description,
          })),
        });
      }
    }

    // 4f. Cantrips Known
    const isDivineSoulSorcerer =
      cls.name.toLowerCase() === 'sorcerer' &&
      subclassUnlocked &&
      /divine[\s-]?soul/i.test(entry.subclass?.shortName ?? entry.subclass?.name ?? '');
    const isDunamancyWizard =
      cls.name.toLowerCase() === 'wizard' &&
      subclassUnlocked &&
      /(chronurgy|graviturgy)/i.test(entry.subclass?.shortName ?? entry.subclass?.name ?? '');

    if (cantripsLimit > 0 && spellListClass) {
      const classCantrips = spellsForRuleset.filter(
        (sp) =>
          sp.level === 0 &&
          (sp.classes.includes(spellListClass) ||
            (isDivineSoulSorcerer && sp.classes.includes('cleric')) ||
            (isDunamancyWizard && sp.source === 'EGW' && sp.classes.length === 0))
      );

      slots.push({
        id: `cantrips-${cls.id}`,
        kind: 'cantrips',
        title: `${cls.name} Cantrips (Choose ${cantripsLimit})`,
        sourceLabel: `${cls.name} Spellcasting`,
        unlockLevel: 1,
        maxSelections: cantripsLimit,
        options: classCantrips.map((sp) => {
          const isClericOnly =
            isDivineSoulSorcerer &&
            sp.classes.includes('cleric') &&
            !sp.classes.includes(spellListClass);
          return {
            id: sp.id,
            label: `${sp.name}${isClericOnly ? ' · Cleric' : ''}`,
            subtitle: `${sp.school} · ${sp.castingTime}`,
            source: sp.source,
            description: sp.description,
          };
        }),
        meta: {
          spellListLabel: isDivineSoulSorcerer ? 'sorcerer / cleric' : spellListClass,
          reminderNote: isDivineSoulSorcerer
            ? 'Divine Magic: The full Cleric spell list is unlocked for your Sorcerer cantrips and spells.'
            : undefined,
        },
      });
    }

    // 4g. Prepared / Known Spells (Wizard prepares from Spellbook; 2014 Warlock includes Patron Expanded List)
    if (spellsLimit > 0 && maxClassSpellLevel >= 1 && spellListClass) {
      const isWizard = cls.name.toLowerCase() === 'wizard';
      const expandedPatronSpellNames = new Set<string>();
      if (subclassUnlocked && entry.subclass?.additionalSpells) {
        const isGenieWarlockSub =
          cls.name.toLowerCase() === 'warlock' &&
          /\bgenie\b/i.test(`${entry.subclass.id} ${entry.subclass.name}`);
        const activeGenieKind = (state.subclassTrackers?.genieKind ?? 'efreeti').toLowerCase();
        for (const grant of entry.subclass.additionalSpells) {
          if (
            grant.variant &&
            isGenieWarlockSub &&
            grant.variant.trim().toLowerCase() !== activeGenieKind
          ) {
            continue;
          }
          if (grant.mode === 'expanded' && grant.unlockLevel <= maxClassSpellLevel) {
            expandedPatronSpellNames.add(grant.spellName.toLowerCase());
          }
        }
      }

      if (isWizard) {
        const legacyPreparedIds = state.choices.selections[`spells-${cls.id}`] ?? [];
        const wizardMaxSpellLevel = Math.min(9, Math.ceil(level / 2));
        const levelUpCap = getWizardLevelUpSpellbookCap(level);
        const rawLevelUp = state.wizardSpellbook ?? [];
        const copiedIds = state.copiedSpells ?? [];

        // 2024 Wizard Savant free school spellbook picks (do NOT consume the 6 + 2 * (L - 1) level-up cap)
        const savantSchool = subclassUnlocked ? getWizardSavantSchool(entry.subclass) : null;
        const savantIs2024 = Boolean(savantSchool && isSubclass2024(entry.subclass, state.ruleset));
        const savantLimit =
          savantIs2024 && level >= 3
            ? getWizardSavant2024FreeSpellCount(level, wizardMaxSpellLevel)
            : 0;
        const existingNonSubclassSet = new Set([...rawLevelUp, ...copiedIds]);
        const rawSavantSelected = state.choices.selections['wizard-savant-spells'] ?? [];
        const savantSelectedSet = new Set(rawSavantSelected);
        const savantEligibleSpells =
          savantLimit > 0 && savantSchool
            ? spellsForRuleset.filter(
                (sp) =>
                  sp.level >= 1 &&
                  (sp.level <= wizardMaxSpellLevel || savantSelectedSet.has(sp.id)) &&
                  (sp.classes.length === 0 || sp.classes.includes('wizard')) &&
                  sp.school.toLowerCase() === savantSchool.toLowerCase() &&
                  (!existingNonSubclassSet.has(sp.id) || savantSelectedSet.has(sp.id))
              )
            : [];
        const savantSpellById = new Map(savantEligibleSpells.map((s) => [s.id, s]));
        const selectedSavantSpells = rawSavantSelected
          .map((id) => savantSpellById.get(id))
          .filter((sp): sp is CompendiumSpell => Boolean(sp));
        const savantBudget = computeWizardSavantBudget(
          level,
          selectedSavantSpells.map((s) => s.level)
        );
        const overCapSavantIds = findOverCapWizardSpellIds(
          level,
          selectedSavantSpells.map((s) => ({ id: s.id, level: s.level })),
          'savant'
        );
        const validSavantSelectedIds = selectedSavantSpells
          .filter((sp) => !overCapSavantIds.has(sp.id))
          .map((sp) => sp.id);

        if (savantLimit > 0 && savantSchool) {
          const savantTierParts: string[] = [];
          if (wizardMaxSpellLevel <= 2) {
            savantTierParts.push(`Max ${savantBudget.capAtLeast[2]} Lv 2`);
          } else {
            savantTierParts.push(`2+ Lv 1–2`);
            for (let k = 3; k <= wizardMaxSpellLevel; k++) {
              const suffix = k < wizardMaxSpellLevel ? '+' : '';
              savantTierParts.push(
                `Lv ${k}${suffix}: ${savantBudget.usedAtLeast[k]}/${savantBudget.capAtLeast[k]}`
              );
            }
          }
          const savantSummary = `${savantLimit} Total (${savantTierParts.join(' · ')})`;
          slots.push({
            id: 'wizard-savant-spells',
            kind: 'spells',
            title: `${savantSchool} Savant Spells (Choose ${savantLimit}, up to Lv ${wizardMaxSpellLevel})`,
            sourceLabel: `${entry.subclass?.name ?? `${savantSchool} Savant`} · Free Spellbook`,
            unlockLevel: 3,
            maxSelections: savantLimit,
            options: savantEligibleSpells.map((sp) => {
              const isSelected = savantSelectedSet.has(sp.id);
              const isOverCapSel = isSelected && overCapSavantIds.has(sp.id);
              const blockReason = !isSelected
                ? getWizardSpellBudgetBlockReason(savantBudget, sp.level, 'savant')
                : isOverCapSel
                  ? sp.level > wizardMaxSpellLevel
                    ? `Requires Wizard Lv ${Math.max(3, 2 * sp.level - 1)}`
                    : `Exceeds Lv ${sp.level}+ Savant cap`
                  : undefined;
              return {
                id: sp.id,
                label: `${sp.name} (Lv ${sp.level})${sp.ritual ? ' · Ritual' : ''}`,
                subtitle: `${sp.school} · ${sp.castingTime}${sp.concentration ? ' · Conc.' : ''}`,
                source: sp.source,
                description: sp.description,
                ...(blockReason ? { disabled: true, disabledReason: blockReason } : {}),
              };
            }),
            meta: {
              maxSpellLevel: wizardMaxSpellLevel,
              spellListLabel: `wizard (${savantSchool.toLowerCase()})`,
              reminderNote: `${savantSummary} · Free ${savantSchool} spells (does not count against your ${levelUpCap}-spell Level-Up cap).`,
            },
          });
        }

        // Unified Effective Spellbook = Level-Up + Subclass Savant + Copied (+ legacy prepared fallback)
        const spellbookIds = new Set([
          ...rawLevelUp,
          ...validSavantSelectedIds,
          ...copiedIds,
          ...legacyPreparedIds,
        ]);
        // R4 + 2024 compat: Allow 2024 spells + 2014-only spells without a 2024 reprint, while excluding superseded 2014 reprints
        const bookSpells = spellsForRuleset.filter(
          (sp) =>
            spellbookIds.has(sp.id) &&
            sp.level >= 1 &&
            sp.level <= wizardMaxSpellLevel
        );
        const isWizard2024 = state.ruleset === '2024' || cls.edition === '2024';
        const isOneAction = (ct?: string) => /^1\s+action\b/i.test((ct ?? '').trim());

        const mastery1Options =
          isWizard2024 && level >= 18
            ? bookSpells.filter((sp) => sp.level === 1 && isOneAction(sp.castingTime))
            : [];
        const mastery2Options =
          isWizard2024 && level >= 18
            ? bookSpells.filter((sp) => sp.level === 2 && isOneAction(sp.castingTime))
            : [];
        const signatureOptions =
          isWizard2024 && level >= 20 ? bookSpells.filter((sp) => sp.level === 3) : [];

        // Spells chosen via Spell Mastery / Signature Spells are Always Prepared (free) and do not count against prepared limit
        const alwaysPreparedWizardIds = new Set<string>();
        if (isWizard2024 && level >= 18) {
          const validM1 = new Set(mastery1Options.map((s) => s.id));
          const validM2 = new Set(mastery2Options.map((s) => s.id));
          for (const id of (state.choices.selections['wizard-spell-mastery-1'] ?? []).slice(0, 1)) {
            if (validM1.has(id)) alwaysPreparedWizardIds.add(id);
          }
          for (const id of (state.choices.selections['wizard-spell-mastery-2'] ?? []).slice(0, 1)) {
            if (validM2.has(id)) alwaysPreparedWizardIds.add(id);
          }
        }
        if (isWizard2024 && level >= 20) {
          const validSig = new Set(signatureOptions.map((s) => s.id));
          for (const id of (state.choices.selections['wizard-signature-spells'] ?? []).slice(0, 2)) {
            if (validSig.has(id)) alwaysPreparedWizardIds.add(id);
          }
        }

        const preparableBookSpells = bookSpells.filter((sp) => !alwaysPreparedWizardIds.has(sp.id));
        slots.push({
          id: `spells-${cls.id}`,
          kind: 'spells',
          title: `Wizard Prepared Spells (Choose up to ${spellsLimit} from Spellbook)`,
          sourceLabel: `Wizard Lv ${level} · ${bookSpells.length} in Spellbook`,
          unlockLevel: 1,
          maxSelections: spellsLimit,
          options: preparableBookSpells.map((sp) => ({
            id: sp.id,
            label: `${sp.name} (Lv ${sp.level})${sp.ritual ? ' · Ritual' : ''}`,
            subtitle: `${sp.school} · ${sp.castingTime}${sp.concentration ? ' · Conc.' : ''}`,
            source: sp.source,
            description: sp.description,
          })),
          meta: { maxSpellLevel: maxClassSpellLevel, spellListLabel: 'wizard' },
        });

        // #36: 2024 Wizard Lv 18 — Spell Mastery (1st-level & 2nd-level 1-Action spells from Spellbook)
        if (isWizard2024 && level >= 18) {
          slots.push({
            id: 'wizard-spell-mastery-1',
            kind: 'spells',
            title: 'Spell Mastery — 1st-Level Spell (At-Will)',
            sourceLabel: 'Wizard Lv 18 · Spell Mastery',
            unlockLevel: 18,
            maxSelections: 1,
            options: mastery1Options.map((sp) => ({
              id: sp.id,
              label: `${sp.name} (Lv 1)${sp.ritual ? ' · Ritual' : ''}`,
              subtitle: `${sp.school} · ${sp.castingTime}${sp.concentration ? ' · Conc.' : ''}`,
              source: sp.source,
              description: sp.description,
            })),
            meta: {
              maxSpellLevel: 1,
              spellListLabel: 'wizard',
              reminderNote:
                mastery1Options.length === 0
                  ? 'Copy a 1st-level Wizard spell with a casting time of 1 Action into your Spellbook to select it.'
                  : 'Always prepared (free). Cast at 1st level without expending a spell slot; upcasting uses a slot as normal.',
            },
          });

          slots.push({
            id: 'wizard-spell-mastery-2',
            kind: 'spells',
            title: 'Spell Mastery — 2nd-Level Spell (At-Will)',
            sourceLabel: 'Wizard Lv 18 · Spell Mastery',
            unlockLevel: 18,
            maxSelections: 1,
            options: mastery2Options.map((sp) => ({
              id: sp.id,
              label: `${sp.name} (Lv 2)${sp.ritual ? ' · Ritual' : ''}`,
              subtitle: `${sp.school} · ${sp.castingTime}${sp.concentration ? ' · Conc.' : ''}`,
              source: sp.source,
              description: sp.description,
            })),
            meta: {
              maxSpellLevel: 2,
              spellListLabel: 'wizard',
              reminderNote:
                mastery2Options.length === 0
                  ? 'Copy a 2nd-level Wizard spell with a casting time of 1 Action into your Spellbook to select it.'
                  : 'Always prepared (free). Cast at 2nd level without expending a spell slot; upcasting uses a slot as normal.',
            },
          });
        }

        // #37: 2024 Wizard Lv 20 — Signature Spells (two 3rd-level spells from Spellbook, 1 free cast / SR each)
        if (isWizard2024 && level >= 20) {
          slots.push({
            id: 'wizard-signature-spells',
            kind: 'spells',
            title: 'Signature Spells — 3rd-Level Spells (Choose 2)',
            sourceLabel: 'Wizard Lv 20 · Signature Spells',
            unlockLevel: 20,
            maxSelections: 2,
            options: signatureOptions.map((sp) => ({
              id: sp.id,
              label: `${sp.name} (Lv 3)${sp.ritual ? ' · Ritual' : ''}`,
              subtitle: `${sp.school} · ${sp.castingTime}${sp.concentration ? ' · Conc.' : ''}`,
              source: sp.source,
              description: sp.description,
            })),
            meta: {
              maxSpellLevel: 3,
              spellListLabel: 'wizard',
              reminderNote:
                signatureOptions.length === 0
                  ? 'Copy at least two 3rd-level Wizard spells into your Spellbook to select your Signature Spells.'
                  : 'Always prepared (free). Cast each chosen spell once at 3rd level without a spell slot per Short or Long Rest.',
            },
          });
        }
      } else {
        const isBard2024MagicalSecrets =
          cls.name.toLowerCase() === 'bard' && state.ruleset === '2024' && level >= 10;
        const isArcaneTrickster =
          cls.name.toLowerCase() === 'rogue' &&
          subclassUnlocked &&
          (entry.subclass?.shortName ?? entry.subclass?.name ?? '')
            .toLowerCase()
            .includes('arcane trickster');

        const availableSpells = spellsForRuleset.filter((sp) => {
          if (sp.level < 1 || sp.level > maxClassSpellLevel) return false;
          const onClassList = sp.classes.includes(spellListClass);
          const onPatronList = expandedPatronSpellNames.has(sp.name.toLowerCase());
          const onDivineSoulClericList =
            isDivineSoulSorcerer && sp.classes.includes('cleric');
          const onBardSecretsList =
            isBard2024MagicalSecrets &&
            (sp.classes.includes('cleric') ||
              sp.classes.includes('druid') ||
              sp.classes.includes('wizard'));
          return onClassList || onPatronList || onDivineSoulClericList || onBardSecretsList;
        });

        const prepWord = cls.preparesSpells === 'known' ? 'Spells Known' : 'Prepared Spells';
        let reminderNote: string | undefined;
        if (isDivineSoulSorcerer) {
          reminderNote =
            'Divine Magic: The full Cleric spell list is unlocked alongside Sorcerer spells.';
        } else if (isBard2024MagicalSecrets) {
          reminderNote =
            'Magical Secrets (2024): Cleric, Druid, and Wizard spells are unlocked in your Prepared Spells.';
        } else if (isArcaneTrickster) {
          reminderNote = !isSubclass2024(entry.subclass, state.ruleset)
            ? 'Arcane Trickster (2014): Spells must be Enchantment or Illusion (free school picks at Lv 3, 8, 14, and 20).'
            : 'Arcane Trickster (2024): Prepare spells from the full Wizard spell list.';
        }

        slots.push({
          id: `spells-${cls.id}`,
          kind: 'spells',
          title: `${cls.name} ${prepWord} (Choose ${spellsLimit}, up to Lv ${maxClassSpellLevel})`,
          sourceLabel: `${cls.name} Lv ${level}`,
          unlockLevel: 1,
          maxSelections: spellsLimit,
          options: availableSpells.map((sp) => {
            const isPatron = expandedPatronSpellNames.has(sp.name.toLowerCase());
            const isClericOnly =
              isDivineSoulSorcerer &&
              sp.classes.includes('cleric') &&
              !sp.classes.includes(spellListClass);
            const tag = isPatron ? ' · Patron' : isClericOnly ? ' · Cleric' : '';
            return {
              id: sp.id,
              label: `${sp.name} (Lv ${sp.level})${tag}`,
              subtitle: `${sp.school} · ${sp.castingTime}${sp.concentration ? ' · Conc.' : ''}`,
              source: sp.source,
              description: sp.description,
            };
          }),
          meta: {
            maxSpellLevel: maxClassSpellLevel,
            spellListLabel: isDivineSoulSorcerer ? 'sorcerer / cleric' : spellListClass,
            reminderNote,
          },
        });
      }
    }
  }

  // 5. 2024 Weapon Masteries Choice Slot (Barbarian Melee-only, Fighter, Paladin, Ranger, Rogue, or Weapon Master feat)
  const masterySpec = getWeaponMasteryCount(resolvedClasses, activeFeats, state.ruleset);
  if (masterySpec.count > 0) {
    const seenNames = new Set<string>();
    const lowerWeaponProfs = (weaponProficiencies ?? []).map((p) => p.toLowerCase());
    const hasProfCheck = lowerWeaponProfs.length > 0;
    const isProficientWithMasteryWeapon = (w: CompendiumData['items'][number]) => {
      if (!hasProfCheck) return true;
      const wName = w.name.toLowerCase();
      const propText = (w.properties ?? []).join(' ').toLowerCase();
      const isFinesse = propText.includes('finesse');
      const isLight = propText.includes('light');
      for (const p of lowerWeaponProfs) {
        if (w.weaponCategory === 'simple' && p.includes('simple')) return true;
        if (w.weaponCategory === 'martial' && p.includes('martial')) {
          if (p.includes('that have') || p.includes('finesse') || p.includes('light')) {
            if (p.includes('finesse') && isFinesse) return true;
            if (p.includes('light') && isLight) return true;
            continue;
          }
          return true;
        }
        if (!p.includes('that have') && (p.includes(wName) || wName.includes(p.replace(/s$/, '')))) {
          return true;
        }
      }
      return false;
    };

    const masteryWeapons = compendium.items
      .filter(
        (it) =>
          it.edition === '2024' &&
          it.category === 'weapon' &&
          !it.isMagic &&
          it.mastery &&
          (!masterySpec.barbarianOnly || it.weaponRangeType === 'melee')
      )
      .filter((it) => {
        const k = it.name.toLowerCase();
        if (seenNames.has(k)) return false;
        seenNames.add(k);
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    if (masteryWeapons.length > 0) {
      slots.push({
        id: 'weapon-masteries',
        kind: 'weapon-mastery',
        title: masterySpec.barbarianOnly
          ? `Weapon Masteries — Melee Only (Choose ${masterySpec.count})`
          : `Weapon Masteries (Choose ${masterySpec.count})`,
        sourceLabel: masterySpec.sources.join(' + '),
        unlockLevel: 1,
        maxSelections: masterySpec.count,
        options: masteryWeapons.map((w) => {
          const prof = isProficientWithMasteryWeapon(w);
          return {
            id: w.name.toLowerCase(),
            label: `${w.name} — ${w.mastery}`,
            subtitle: `${w.weaponCategory ?? 'weapon'} · ${w.damage ?? ''}`,
            source: w.source,
            description: w.masteryDescription,
            disabled: !prof,
            disabledReason: !prof ? 'Requires weapon proficiency' : undefined,
          };
        }),
      });
    }
  }

  // 6. Cross-List Spell Pickers & Invocation / Feat Sub-Choices
  const normalizedOptIds = new Set(activeOptionalFeatureIds.map(normalizeOverlayFeatureId));
  const normalizedFsIds = new Set(activeFightingStyleIds.map(normalizeOverlayFeatureId));
  const normalizedFeatIds = new Set(activeFeats.map((f) => normalizeOverlayFeatureId(f.id || f.name)));

  // 6a. Lessons of the First Ones (2024 Warlock Invocation -> Origin Feat)
  if (normalizedOptIds.has('lessons-of-the-first-ones')) {
    const originFeats = featsForRuleset.filter((f) => f.category === 'O');
    slots.push({
      id: 'lessons-origin-feat',
      kind: 'origin-feat',
      title: 'Lessons of the First Ones — Origin Feat',
      sourceLabel: 'Eldritch Invocation',
      unlockLevel: 1,
      maxSelections: 1,
      options: originFeats.map((f) => ({
        id: f.id,
        label: f.name,
        subtitle: f.source,
        source: f.source,
        description: f.description,
      })),
    });
  }

  // 6b. 2024 Agonizing Blast & Repelling Blast Cantrip Pickers
  const warlockCantrips = spellsForRuleset.filter(
    (sp) =>
      sp.level === 0 &&
      (sp.classes.length === 0 || sp.classes.includes('warlock'))
  );
  if (state.ruleset === '2024' && normalizedOptIds.has('agonizing-blast')) {
    slots.push({
      id: 'agonizing-blast-cantrip',
      kind: 'cantrips',
      title: 'Agonizing Blast — Chosen Cantrip',
      sourceLabel: 'Eldritch Invocation (2024)',
      unlockLevel: 2,
      maxSelections: 1,
      options: warlockCantrips.map((sp) => ({
        id: sp.id,
        label: sp.name,
        subtitle: `${sp.school} · ${sp.castingTime}`,
        description: sp.description,
      })),
    });
  }
  if (state.ruleset === '2024' && normalizedOptIds.has('repelling-blast')) {
    slots.push({
      id: 'repelling-blast-cantrip',
      kind: 'cantrips',
      title: 'Repelling Blast — Chosen Cantrip',
      sourceLabel: 'Eldritch Invocation (2024)',
      unlockLevel: 2,
      maxSelections: 1,
      options: warlockCantrips.map((sp) => ({
        id: sp.id,
        label: sp.name,
        subtitle: `${sp.school} · ${sp.castingTime}`,
        description: sp.description,
      })),
    });
  }

  // 6c. Blessed Warrior (Paladin Fighting Style -> 2 Cleric Cantrips, CHA)
  if (normalizedFsIds.has('blessed-warrior')) {
    const clericCantrips = spellsForRuleset.filter(
      (sp) => sp.level === 0 && sp.classes.includes('cleric')
    );
    slots.push({
      id: 'blessed-warrior-cantrips',
      kind: 'cantrips',
      title: 'Blessed Warrior — Cleric Cantrips (Choose 2)',
      sourceLabel: 'Fighting Style (CHA)',
      unlockLevel: 2,
      maxSelections: 2,
      options: clericCantrips.map((sp) => ({
        id: sp.id,
        label: sp.name,
        subtitle: `${sp.school} · ${sp.castingTime}`,
        description: sp.description,
      })),
    });
  }

  // 6d. Druidic Warrior (Ranger Fighting Style -> 2 Druid Cantrips, WIS)
  if (normalizedFsIds.has('druidic-warrior')) {
    const druidCantrips = spellsForRuleset.filter(
      (sp) => sp.level === 0 && sp.classes.includes('druid')
    );
    slots.push({
      id: 'druidic-warrior-cantrips',
      kind: 'cantrips',
      title: 'Druidic Warrior — Druid Cantrips (Choose 2)',
      sourceLabel: 'Fighting Style (WIS)',
      unlockLevel: 2,
      maxSelections: 2,
      options: druidCantrips.map((sp) => ({
        id: sp.id,
        label: sp.name,
        subtitle: `${sp.school} · ${sp.castingTime}`,
        description: sp.description,
      })),
    });
  }

  // 6e. Pact of the Tome (3 Cantrips from any list + 2 Level-1 Rituals in 2024)
  if (normalizedOptIds.has('pact-of-the-tome')) {
    const allCantrips = spellsForRuleset.filter((sp) => sp.level === 0);
    slots.push({
      id: 'pact-of-tome-cantrips',
      kind: 'cantrips',
      title: 'Pact of the Tome — Cantrips (Choose 3, Any List)',
      sourceLabel: 'Pact of the Tome',
      unlockLevel: 1,
      maxSelections: 3,
      options: allCantrips.map((sp) => ({
        id: sp.id,
        label: sp.name,
        subtitle: `${sp.school} · ${sp.castingTime}`,
        source: sp.source,
        description: sp.description,
      })),
    });

    if (state.ruleset === '2024') {
      const lv1Rituals = spellsForRuleset.filter(
        (sp) => sp.level === 1 && sp.ritual
      );
      slots.push({
        id: 'pact-of-tome-rituals',
        kind: 'spells',
        title: 'Pact of the Tome — Level 1 Rituals (Choose 2)',
        sourceLabel: 'Pact of the Tome (2024)',
        unlockLevel: 1,
        maxSelections: 2,
        options: lv1Rituals.map((sp) => ({
          id: sp.id,
          label: sp.name,
          subtitle: `${sp.school} · Ritual`,
          source: sp.source,
          description: sp.description,
        })),
      });
    }
  }

  // 6f. Magic Initiate (Choose Spell List + 2 Cantrips + 1 Level-1 Spell)
  if (normalizedFeatIds.has('magic-initiate')) {
    const miClassChoices =
      state.ruleset === '2024'
        ? ['cleric', 'druid', 'wizard']
        : ['bard', 'cleric', 'druid', 'sorcerer', 'warlock', 'wizard'];

    // 2024 PHB Backgrounds like Acolyte ("Magic Initiate; Cleric"), Guide ("Magic Initiate; Druid"),
    // and Sage ("Magic Initiate; Wizard") specify a default/locked spell list.
    const bgMiMatch =
      state.ruleset === '2024' && background?.originFeat
        ? background.originFeat.match(/magic initiate\s*;\s*(cleric|druid|wizard)/i)
        : null;
    const bgLockedMiClass = bgMiMatch ? bgMiMatch[1].toLowerCase() : null;
    const allowedMiClasses =
      bgLockedMiClass && miClassChoices.includes(bgLockedMiClass)
        ? [bgLockedMiClass]
        : miClassChoices;

    const rawChosenMi = state.choices.selections['magic-initiate-class']?.[0];
    const chosenMiClass =
      rawChosenMi && allowedMiClasses.includes(rawChosenMi)
        ? rawChosenMi
        : allowedMiClasses[0];

    if (allowedMiClasses.length > 1) {
      slots.push({
        id: 'magic-initiate-class',
        kind: 'optional-feature',
        title: 'Magic Initiate — Spell List',
        sourceLabel: 'Magic Initiate Feat',
        unlockLevel: 1,
        maxSelections: 1,
        options: allowedMiClasses.map((c) => ({
          id: c,
          label: c.charAt(0).toUpperCase() + c.slice(1),
        })),
      });
    }

    const miCantrips = spellsForRuleset.filter(
      (sp) => sp.level === 0 && sp.classes.includes(chosenMiClass)
    );
    slots.push({
      id: 'magic-initiate-cantrips',
      kind: 'cantrips',
      title: `Magic Initiate — ${chosenMiClass.charAt(0).toUpperCase() + chosenMiClass.slice(1)} Cantrips (Choose 2)`,
      sourceLabel: 'Magic Initiate Feat',
      unlockLevel: 1,
      maxSelections: 2,
      options: miCantrips.map((sp) => ({
        id: sp.id,
        label: sp.name,
        subtitle: `${sp.school} · ${sp.castingTime}`,
        source: sp.source,
        description: sp.description,
      })),
    });

    const miLv1 = spellsForRuleset.filter(
      (sp) => sp.level === 1 && sp.classes.includes(chosenMiClass)
    );
    slots.push({
      id: 'magic-initiate-spell',
      kind: 'spells',
      title: `Magic Initiate — ${chosenMiClass.charAt(0).toUpperCase() + chosenMiClass.slice(1)} Lv 1 Spell (Choose 1)`,
      sourceLabel: 'Magic Initiate Feat (1/Long Rest)',
      unlockLevel: 1,
      maxSelections: 1,
      options: miLv1.map((sp) => ({
        id: sp.id,
        label: sp.name,
        subtitle: `${sp.school} · ${sp.castingTime}`,
        source: sp.source,
        description: sp.description,
      })),
    });
  }

  // 6g. Fey Touched (Misty Step + 1st-level Divination/Enchantment spell + INT/WIS/CHA ability)
  if (normalizedFeatIds.has('fey-touched')) {
    slots.push({
      id: 'fey-touched-ability',
      kind: 'optional-feature',
      title: 'Fey Touched — Spellcasting Ability',
      sourceLabel: 'Fey Touched Feat',
      unlockLevel: 1,
      maxSelections: 1,
      options: (['int', 'wis', 'cha'] as AbilityKey[]).map((ab) => ({
        id: ab,
        label: ABILITY_LABELS[ab],
      })),
    });

    const feySpells = spellsForRuleset.filter(
      (sp) =>
        sp.level === 1 &&
        (sp.school === 'Divination' || sp.school === 'Enchantment')
    );
    slots.push({
      id: 'fey-touched-spell',
      kind: 'spells',
      title: 'Fey Touched — Lv 1 Divination/Enchantment Spell (Choose 1)',
      sourceLabel: 'Fey Touched Feat (1/Long Rest + Misty Step)',
      unlockLevel: 1,
      maxSelections: 1,
      options: feySpells.map((sp) => ({
        id: sp.id,
        label: sp.name,
        subtitle: `${sp.school} · ${sp.castingTime}`,
        source: sp.source,
        description: sp.description,
      })),
    });
  }

  // 6h. Shadow Touched (Invisibility + 1st-level Illusion/Necromancy spell + INT/WIS/CHA ability)
  if (normalizedFeatIds.has('shadow-touched')) {
    slots.push({
      id: 'shadow-touched-ability',
      kind: 'optional-feature',
      title: 'Shadow Touched — Spellcasting Ability',
      sourceLabel: 'Shadow Touched Feat',
      unlockLevel: 1,
      maxSelections: 1,
      options: (['int', 'wis', 'cha'] as AbilityKey[]).map((ab) => ({
        id: ab,
        label: ABILITY_LABELS[ab],
      })),
    });

    const shadowSpells = spellsForRuleset.filter(
      (sp) =>
        sp.level === 1 &&
        (sp.school === 'Illusion' || sp.school === 'Necromancy')
    );
    slots.push({
      id: 'shadow-touched-spell',
      kind: 'spells',
      title: 'Shadow Touched — Lv 1 Illusion/Necromancy Spell (Choose 1)',
      sourceLabel: 'Shadow Touched Feat (1/Long Rest + Invisibility)',
      unlockLevel: 1,
      maxSelections: 1,
      options: shadowSpells.map((sp) => ({
        id: sp.id,
        label: sp.name,
        subtitle: `${sp.school} · ${sp.castingTime}`,
        source: sp.source,
        description: sp.description,
      })),
    });
  }

  // 6i. Feat Tool, Musical Instrument & Gaming Set Proficiency Pickers
  // (Musician, Crafter, Artificer Initiate, Harper Agent, Prodigy, and generic tool-choice feats)
  const featToolSpecs = getFeatToolChoiceSpecs(
    activeFeats,
    state.ruleset,
    normalizeOverlayFeatureId
  );
  for (const spec of featToolSpecs) {
    slots.push({
      id: spec.slotId,
      kind: 'tool-proficiency',
      title: spec.title,
      sourceLabel: spec.sourceLabel,
      unlockLevel: 1,
      maxSelections: spec.count,
      options: spec.options.map((o) => ({
        id: o.id,
        label: o.label,
        subtitle: o.category,
        description: o.description,
      })),
    });
  }

  // 6j. Skilled Feat — Any combination of 3 Skills or Tools (repeatable in 2024)
  const skilledFeatCount = activeFeats.filter(
    (f) => normalizeOverlayFeatureId(f.id || f.name) === 'skilled'
  ).length;
  if (skilledFeatCount > 0) {
    const maxPicks = skilledFeatCount * 3;
    const chosenHere = new Set(state.choices.selections['feat-skilled-proficiencies'] ?? []);
    slots.push({
      id: 'feat-skilled-proficiencies',
      kind: 'tool-proficiency',
      title: `Skilled — Skills or Tools (Choose ${maxPicks})`,
      sourceLabel: skilledFeatCount > 1 ? `Skilled Feat ×${skilledFeatCount}` : 'Skilled Feat',
      unlockLevel: 1,
      maxSelections: maxPicks,
      options: [
        ...SKILLS.map((sk) => {
          const optId = `skill:${sk.key}`;
          const alreadyProficientElsewhere =
            allProficientSkills.has(sk.key) && !chosenHere.has(optId);
          return {
            id: optId,
            label: sk.label,
            subtitle: `Skill · ${sk.ability.toUpperCase()}`,
            disabled: alreadyProficientElsewhere,
            disabledReason: alreadyProficientElsewhere ? 'Already proficient' : undefined,
          };
        }),
        ...ALL_TOOL_OPTIONS.map((t) => ({
          id: t.id,
          label: t.label,
          subtitle: t.category,
        })),
      ],
    });
  }

  // 6k. Skill Expert & Prodigy — Bonus Skill Proficiency + Skill Expertise
  if (normalizedFeatIds.has('skill-expert')) {
    const chosenHere = new Set(state.choices.selections['feat-skill-expert-skill'] ?? []);
    slots.push({
      id: 'feat-skill-expert-skill',
      kind: 'skill',
      title: 'Skill Expert — Bonus Skill (Choose 1)',
      sourceLabel: 'Skill Expert Feat',
      unlockLevel: 1,
      maxSelections: 1,
      options: SKILLS.map((sk) => {
        const alreadyProf = allProficientSkills.has(sk.key) && !chosenHere.has(sk.key);
        return {
          id: sk.key,
          label: sk.label,
          subtitle: sk.ability.toUpperCase(),
          disabled: alreadyProf,
          disabledReason: alreadyProf ? 'Already proficient' : undefined,
        };
      }),
    });
    slots.push({
      id: 'feat-skill-expert-expertise',
      kind: 'expertise',
      title: 'Skill Expert — Expertise (Choose 1)',
      sourceLabel: 'Skill Expert Feat',
      unlockLevel: 1,
      maxSelections: 1,
      options: SKILLS.filter((sk) => allProficientSkills.has(sk.key)).map((sk) => ({
        id: sk.key,
        label: sk.label,
        subtitle: sk.ability.toUpperCase(),
      })),
    });
  }

  if (normalizedFeatIds.has('prodigy')) {
    const chosenHere = new Set(state.choices.selections['feat-prodigy-skill'] ?? []);
    slots.push({
      id: 'feat-prodigy-skill',
      kind: 'skill',
      title: 'Prodigy — Bonus Skill (Choose 1)',
      sourceLabel: 'Prodigy Feat',
      unlockLevel: 1,
      maxSelections: 1,
      options: SKILLS.map((sk) => {
        const alreadyProf = allProficientSkills.has(sk.key) && !chosenHere.has(sk.key);
        return {
          id: sk.key,
          label: sk.label,
          subtitle: sk.ability.toUpperCase(),
          disabled: alreadyProf,
          disabledReason: alreadyProf ? 'Already proficient' : undefined,
        };
      }),
    });
    slots.push({
      id: 'feat-prodigy-expertise',
      kind: 'expertise',
      title: 'Prodigy — Expertise (Choose 1)',
      sourceLabel: 'Prodigy Feat',
      unlockLevel: 1,
      maxSelections: 1,
      options: SKILLS.filter((sk) => allProficientSkills.has(sk.key)).map((sk) => ({
        id: sk.key,
        label: sk.label,
        subtitle: sk.ability.toUpperCase(),
      })),
    });
  }

  // 7. Cross-slot & fixed-proficiency deduplication for all Tool / Instrument / Gaming Set slots
  const fixedToolsLower = new Set<string>();
  if (fixedToolProficiencies) {
    for (const t of fixedToolProficiencies) {
      const norm = formatToolProficiencyLabel(t).toLowerCase();
      if (norm) fixedToolsLower.add(norm);
    }
  }

  const toolSlots = slots.filter((s) => s.kind === 'tool-proficiency');
  if (toolSlots.length > 0) {
    const selectedToolsBySlot = new Map<string, Set<string>>();
    for (const ts of toolSlots) {
      const pickedSet = new Set<string>();
      const rawPicked = state.choices.selections[ts.id] ?? [];
      for (const id of rawPicked) {
        if (id.startsWith('skill:')) continue;
        const norm = formatToolProficiencyLabel(id).toLowerCase();
        if (norm) pickedSet.add(norm);
      }
      selectedToolsBySlot.set(ts.id, pickedSet);
    }

    for (const ts of toolSlots) {
      const selectedElsewhere = new Set<string>();
      for (const [otherSlotId, pickedSet] of selectedToolsBySlot.entries()) {
        if (otherSlotId === ts.id) continue;
        for (const norm of pickedSet) selectedElsewhere.add(norm);
      }

      ts.options = ts.options.map((opt) => {
        if (opt.id.startsWith('skill:')) return opt;
        const norm = formatToolProficiencyLabel(opt.id).toLowerCase();
        if (fixedToolsLower.has(norm)) {
          return {
            ...opt,
            disabled: true,
            disabledReason: 'Already proficient',
          };
        }
        if (selectedElsewhere.has(norm)) {
          return {
            ...opt,
            disabled: true,
            disabledReason: 'Selected in another slot',
          };
        }
        return opt;
      });
    }
  }

  return slots;
}
