import type {
  AbilityKey,
  CompendiumBackground,
  CompendiumClass,
  CompendiumData,
  CompendiumFeat,
  CompendiumRace,
  CompendiumSubclass,
  SkillKey,
  SpeciesSubOption,
} from '../types/compendium';
import type { CharacterState, ChoiceSlot } from '../types/character';
import { ABILITY_LABELS, ABILITY_ORDER, SKILLS } from './constants';
import { normalizeOverlayFeatureId } from './mechanicsOverlay';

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
  activeFeats: CompendiumFeat[];
  activeFightingStyleIds: string[];
  activeOptionalFeatureIds: string[];
  fixedSkills: Set<SkillKey>;
  allProficientSkills: Set<SkillKey>;
}

function getWeaponMasteryCount(
  resolvedClasses: ResolvedClassSlotMeta[],
  activeFeats: CompendiumFeat[],
  ruleset: '2014' | '2024'
): { count: number; sources: string[] } {
  if (ruleset !== '2024') return { count: 0, sources: [] };
  let count = 0;
  const sources: string[] = [];

  for (const { cls, level } of resolvedClasses) {
    const name = cls.name.toLowerCase();
    let grant = 0;
    if (name === 'fighter') {
      grant = level >= 16 ? 6 : level >= 10 ? 5 : level >= 4 ? 4 : 3;
    } else if (name === 'barbarian') {
      grant = level >= 10 ? 4 : level >= 4 ? 3 : 2;
    } else if (name === 'paladin' || name === 'ranger' || name === 'rogue') {
      grant = 2;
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
    sources.push('Weapon Master (+1)');
  }

  return { count, sources };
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
  } = input;

  const slots: ChoiceSlot[] = [];

  // 1. 2014 Species / Subrace Flexible Ability Score Choice (e.g. Half-Elf +1/+1)
  const activeAbilityChoice: { from: AbilityKey[]; count: number; amount: number } | undefined =
    speciesSubOption?.abilityChoice ?? species?.abilityChoice;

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
  const activeSkillChoice = speciesSubOption?.skillChoices ?? species?.skillChoices;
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

  // 2b. Species Bonus Feat (2024 Human "Versatile" Origin Feat OR 2014 Variant Human Bonus Feat)
  const speciesBonusFeatMode = speciesSubOption?.bonusFeat ?? species?.bonusFeat;
  if (species && speciesBonusFeatMode) {
    const featPool =
      speciesBonusFeatMode === 'origin'
        ? compendium.feats.filter((f) => f.edition === state.ruleset && f.category === 'O')
        : compendium.feats.filter((f) => f.edition === state.ruleset);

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

  const featsForEdition = compendium.feats.filter((f) => f.edition === state.ruleset);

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
    const fightingStyleFromOpt = compendium.optionalFeatures
      .filter(
        (opt) =>
          opt.edition === state.ruleset &&
          (opt.featureTypes.includes(fsCode) ||
            (opt.featureTypes.includes('FS:F') && cls.name.toLowerCase() === 'fighter'))
      )
      .map((opt) => ({
        id: opt.id,
        label: opt.name,
        subtitle: opt.source,
        description: opt.description,
      }));

    const fightingStyleFromFeats = compendium.feats
      .filter(
        (f) =>
          f.edition === state.ruleset && (f.category === 'FS' || f.category === fsCode)
      )
      .map((f) => ({
        id: f.id,
        label: f.name,
        subtitle: `${f.source} · FS`,
        description: f.description,
      }));

    const seenFs = new Set<string>();
    const fightingStyleOptions = [...fightingStyleFromOpt, ...fightingStyleFromFeats].filter(
      (o) => {
        if (seenFs.has(o.id)) return false;
        seenFs.add(o.id);
        return true;
      }
    );

    for (const fsLevel of cls.fightingStyleLevels) {
      if (level >= fsLevel) {
        slots.push({
          id: `fighting-style-${cls.id}-lv-${fsLevel}`,
          kind: 'fighting-style',
          title: `${cls.name} Fighting Style`,
          sourceLabel: `${cls.name} Lv ${fsLevel}`,
          unlockLevel: fsLevel,
          maxSelections: 1,
          options: fightingStyleOptions,
        });
      }
    }

    // 4c. Expertise
    for (const exp of cls.expertiseLevels) {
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
        const invocations = compendium.optionalFeatures.filter(
          (opt) => opt.edition === state.ruleset && opt.featureTypes.includes('EI')
        );
        if (invocations.length > 0) {
          slots.push({
            id: `eldritch-invocations-${cls.id}`,
            kind: 'optional-feature',
            title: `Eldritch Invocations (Choose ${invCount})`,
            sourceLabel: `Warlock Lv ${level}`,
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

      // 4d-ii. Warlock Mystic Arcanum (Lv 11 -> 6th, Lv 13 -> 7th, Lv 15 -> 8th, Lv 17 -> 9th)
      const arcanumTiers: Array<{ classLv: number; spellLv: number }> = [
        { classLv: 11, spellLv: 6 },
        { classLv: 13, spellLv: 7 },
        { classLv: 15, spellLv: 8 },
        { classLv: 17, spellLv: 9 },
      ];
      for (const tier of arcanumTiers) {
        if (level < tier.classLv) continue;
        const tierSpells = compendium.spells.filter(
          (sp) =>
            sp.edition === state.ruleset &&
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
        const mmOptions = compendium.optionalFeatures.filter(
          (opt) => opt.edition === state.ruleset && opt.featureTypes.includes('MM')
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
        const clericCantrips = compendium.spells.filter(
          (sp) =>
            sp.edition === '2024' && sp.level === 0 && sp.classes.includes('cleric')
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
    }

    // 4d-v. Fighter Subclass Pickers (Battle Master Maneuvers, Rune Knight Runes, Arcane Archer Shots)
    if (cls.name.toLowerCase() === 'fighter' && entry.subclass && level >= 3) {
      const subNameLower = (entry.subclass.shortName ?? entry.subclass.name).toLowerCase();

      if (subNameLower.includes('battle master')) {
        const mvCount = level >= 15 ? 9 : level >= 10 ? 7 : level >= 7 ? 5 : 3;
        const editionMv = compendium.optionalFeatures.filter(
          (opt) => opt.edition === state.ruleset && opt.featureTypes.includes('MV:B')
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

    // 4e. ASIs / Feats
    for (const asiLevel of cls.asiLevels) {
      if (level >= asiLevel) {
        slots.push({
          id: `asi-${cls.id}-lv-${asiLevel}`,
          kind: 'asi',
          title: `${cls.name} ASI or Feat (Lv ${asiLevel})`,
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

    // 4f. Cantrips Known
    if (cantripsLimit > 0 && spellListClass) {
      const classCantrips = compendium.spells.filter(
        (sp) =>
          sp.edition === state.ruleset &&
          sp.level === 0 &&
          (sp.classes.length === 0 || sp.classes.includes(spellListClass))
      );

      slots.push({
        id: `cantrips-${cls.id}`,
        kind: 'cantrips',
        title: `${cls.name} Cantrips (Choose ${cantripsLimit})`,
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

    // 4g. Prepared / Known Spells (Wizard prepares from Spellbook; 2014 Warlock includes Patron Expanded List)
    if (spellsLimit > 0 && maxClassSpellLevel >= 1 && spellListClass) {
      const isWizard = cls.name.toLowerCase() === 'wizard';
      const expandedPatronSpellNames = new Set<string>();
      if (entry.subclass?.additionalSpells) {
        for (const grant of entry.subclass.additionalSpells) {
          if (grant.mode === 'expanded' && grant.unlockLevel <= maxClassSpellLevel) {
            expandedPatronSpellNames.add(grant.spellName.toLowerCase());
          }
        }
      }

      if (isWizard) {
        const legacyPreparedIds = state.choices.selections[`spells-${cls.id}`] ?? [];
        const spellbookIds = new Set([...(state.wizardSpellbook ?? []), ...legacyPreparedIds]);
        const bookSpells = compendium.spells.filter(
          (sp) =>
            spellbookIds.has(sp.id) && sp.level >= 1 && sp.level <= maxClassSpellLevel
        );
        slots.push({
          id: `spells-${cls.id}`,
          kind: 'spells',
          title: `Wizard Prepared Spells (Choose up to ${spellsLimit} from Spellbook)`,
          sourceLabel: `Wizard Lv ${level} · ${bookSpells.length} in Spellbook`,
          unlockLevel: 1,
          maxSelections: spellsLimit,
          options: bookSpells.map((sp) => ({
            id: sp.id,
            label: `${sp.name} (Lv ${sp.level})${sp.ritual ? ' · Ritual' : ''}`,
            subtitle: `${sp.school} · ${sp.castingTime}${sp.concentration ? ' · Conc.' : ''}`,
            description: sp.description,
          })),
          meta: { maxSpellLevel: maxClassSpellLevel, spellListLabel: 'wizard' },
        });
      } else {
        const availableSpells = compendium.spells.filter((sp) => {
          if (sp.edition !== state.ruleset) return false;
          if (sp.level < 1 || sp.level > maxClassSpellLevel) return false;
          const onClassList = sp.classes.length === 0 || sp.classes.includes(spellListClass);
          const onPatronList = expandedPatronSpellNames.has(sp.name.toLowerCase());
          return onClassList || onPatronList;
        });

        const prepWord = cls.preparesSpells === 'known' ? 'Spells Known' : 'Prepared Spells';

        slots.push({
          id: `spells-${cls.id}`,
          kind: 'spells',
          title: `${cls.name} ${prepWord} (Choose ${spellsLimit}, up to Lv ${maxClassSpellLevel})`,
          sourceLabel: `${cls.name} Lv ${level}`,
          unlockLevel: 1,
          maxSelections: spellsLimit,
          options: availableSpells.map((sp) => {
            const isPatron = expandedPatronSpellNames.has(sp.name.toLowerCase());
            return {
              id: sp.id,
              label: `${sp.name} (Lv ${sp.level})${isPatron ? ' · Patron' : ''}`,
              subtitle: `${sp.school} · ${sp.castingTime}${sp.concentration ? ' · Conc.' : ''}`,
              description: sp.description,
            };
          }),
          meta: { maxSpellLevel: maxClassSpellLevel, spellListLabel: spellListClass },
        });
      }
    }
  }

  // 5. 2024 Weapon Masteries Choice Slot (Barbarian, Fighter, Paladin, Ranger, Rogue, or Weapon Master feat)
  const masterySpec = getWeaponMasteryCount(resolvedClasses, activeFeats, state.ruleset);
  if (masterySpec.count > 0) {
    const seenNames = new Set<string>();
    const masteryWeapons = compendium.items
      .filter((it) => it.edition === '2024' && it.category === 'weapon' && it.mastery)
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
        title: `Weapon Masteries (Choose ${masterySpec.count})`,
        sourceLabel: masterySpec.sources.join(' + '),
        unlockLevel: 1,
        maxSelections: masterySpec.count,
        options: masteryWeapons.map((w) => ({
          id: w.name.toLowerCase(),
          label: `${w.name} — ${w.mastery}`,
          subtitle: `${w.weaponCategory ?? 'weapon'} · ${w.damage ?? ''}`,
          description: w.masteryDescription,
        })),
      });
    }
  }

  // 6. Cross-List Spell Pickers & Invocation / Feat Sub-Choices
  const normalizedOptIds = new Set(activeOptionalFeatureIds.map(normalizeOverlayFeatureId));
  const normalizedFsIds = new Set(activeFightingStyleIds.map(normalizeOverlayFeatureId));
  const normalizedFeatIds = new Set(activeFeats.map((f) => normalizeOverlayFeatureId(f.id || f.name)));

  // 6a. Lessons of the First Ones (2024 Warlock Invocation -> Origin Feat)
  if (normalizedOptIds.has('lessons-of-the-first-ones')) {
    const originFeats = compendium.feats.filter(
      (f) => f.edition === state.ruleset && f.category === 'O'
    );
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
        description: f.description,
      })),
    });
  }

  // 6b. 2024 Agonizing Blast & Repelling Blast Cantrip Pickers
  const warlockCantrips = compendium.spells.filter(
    (sp) =>
      sp.edition === state.ruleset &&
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
    const clericCantrips = compendium.spells.filter(
      (sp) =>
        sp.edition === state.ruleset && sp.level === 0 && sp.classes.includes('cleric')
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
    const druidCantrips = compendium.spells.filter(
      (sp) =>
        sp.edition === state.ruleset && sp.level === 0 && sp.classes.includes('druid')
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
    const allCantrips = compendium.spells.filter(
      (sp) => sp.edition === state.ruleset && sp.level === 0
    );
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
        description: sp.description,
      })),
    });

    if (state.ruleset === '2024') {
      const lv1Rituals = compendium.spells.filter(
        (sp) => sp.edition === '2024' && sp.level === 1 && sp.ritual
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

    const chosenMiClass =
      state.choices.selections['magic-initiate-class']?.[0] ?? miClassChoices[0];

    slots.push({
      id: 'magic-initiate-class',
      kind: 'optional-feature',
      title: 'Magic Initiate — Spell List',
      sourceLabel: 'Magic Initiate Feat',
      unlockLevel: 1,
      maxSelections: 1,
      options: miClassChoices.map((c) => ({
        id: c,
        label: c.charAt(0).toUpperCase() + c.slice(1),
      })),
    });

    const miCantrips = compendium.spells.filter(
      (sp) =>
        sp.edition === state.ruleset && sp.level === 0 && sp.classes.includes(chosenMiClass)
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
        description: sp.description,
      })),
    });

    const miLv1 = compendium.spells.filter(
      (sp) =>
        sp.edition === state.ruleset && sp.level === 1 && sp.classes.includes(chosenMiClass)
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
        description: sp.description,
      })),
    });
  }

  return slots;
}
