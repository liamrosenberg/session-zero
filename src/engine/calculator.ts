import type {
  AbilityKey,
  CasterProgression,
  CompendiumBackground,
  CompendiumClass,
  CompendiumData,
  CompendiumFeat,
  CompendiumFeature,
  CompendiumSubclass,
  SkillKey,
} from '../types/compendium';
import type {
  CharacterSheet,
  CharacterState,
  ComputedAbility,
  ComputedSavingThrow,
  ComputedSkill,
  ComputedSpellcasting,
} from '../types/character';
import {
  ABILITY_LABELS,
  ABILITY_ORDER,
  ARMOR_PRESET_MAP,
  SKILLS,
  computeSpellSlotProgression,
  formatSigned,
  getAbilityModifier,
  getProficiencyBonus,
} from './constants';
import { buildChoiceSlots } from './choiceSlots';
import { evaluateMechanicsOverlays, normalizeOverlayFeatureId } from './mechanicsOverlay';

function resolveClass(state: CharacterState, compendium: CompendiumData): CompendiumClass {
  const editionClasses = compendium.classes.filter((c) => c.edition === state.ruleset);
  const exact = editionClasses.find((c) => c.id === state.classId);
  if (exact) return exact;

  // Match by class name if the user toggled 2014 <-> 2024
  const anyEditionExact = compendium.classes.find((c) => c.id === state.classId);
  if (anyEditionExact) {
    const sameName = editionClasses.find(
      (c) => c.name.toLowerCase() === anyEditionExact.name.toLowerCase()
    );
    if (sameName) return sameName;
  }

  return editionClasses[0] ?? compendium.classes[0];
}

function resolveSubclass(
  state: CharacterState,
  cls: CompendiumClass
): CompendiumSubclass | null {
  if (state.level < cls.subclassLevel || !state.subclassId) return null;
  const exact = cls.subclasses.find((sc) => sc.id === state.subclassId);
  if (exact) return exact;

  // Cross-edition fallback by shortName when switching 2014 <-> 2024
  const bySlug = cls.subclasses.find((sc) =>
    state.subclassId!.includes(sc.shortName.toLowerCase().replace(/[^a-z0-9]+/g, '-'))
  );
  return bySlug ?? null;
}

function resolveBackground(
  state: CharacterState,
  compendium: CompendiumData
): CompendiumBackground | null {
  if (!state.backgroundId) return null;
  const editionBgs = compendium.backgrounds.filter((b) => b.edition === state.ruleset);
  const exact = editionBgs.find((b) => b.id === state.backgroundId);
  if (exact) return exact;

  const anyExact = compendium.backgrounds.find((b) => b.id === state.backgroundId);
  if (anyExact) {
    const sameName = editionBgs.find(
      (b) => b.name.toLowerCase() === anyExact.name.toLowerCase()
    );
    if (sameName) return sameName;
  }

  return null;
}

function computeSpellsLimit(
  cls: CompendiumClass,
  subclass: CompendiumSubclass | null,
  level: number,
  spellMod: number,
  maxSpellLevel: number
): number {
  if (maxSpellLevel === 0) return 0;

  // Third-casters (Eldritch Knight / Arcane Trickster) standard known spells progression
  if (cls.casterProgression === 'none' && subclass?.casterProgression === 'third') {
    const thirdTable = [0, 0, 3, 4, 4, 4, 5, 6, 6, 7, 8, 8, 9, 10, 10, 11, 11, 11, 12, 13];
    return thirdTable[Math.min(20, level) - 1] ?? 0;
  }

  if (cls.spellsKnownProgression && cls.spellsKnownProgression.length >= level) {
    return cls.spellsKnownProgression[level - 1] ?? 0;
  }

  if (cls.preparesSpells === 'full') {
    return Math.max(1, level + spellMod);
  }

  if (cls.preparesSpells === 'half') {
    return Math.max(1, Math.floor(level / 2) + spellMod);
  }

  return Math.max(1, level + spellMod);
}

function computeCantripsLimit(
  cls: CompendiumClass,
  subclass: CompendiumSubclass | null,
  level: number
): number {
  if (cls.cantripProgression && cls.cantripProgression.length >= level) {
    return cls.cantripProgression[level - 1] ?? 0;
  }
  if (cls.casterProgression === 'none' && subclass?.casterProgression === 'third' && level >= 3) {
    return level >= 10 ? 3 : 2;
  }
  return 0;
}

/**
 * Pure, deterministic character calculation pipeline.
 * Takes a `CharacterState` and `CompendiumData` and returns a complete `CharacterSheet`.
 */
export function computeCharacterSheet(
  state: CharacterState,
  compendium: CompendiumData
): CharacterSheet {
  const level = Math.max(1, Math.min(20, Math.floor(state.level)));
  const cls = resolveClass(state, compendium);
  const subclass = resolveSubclass(state, cls);
  const background = resolveBackground(state, compendium);
  const proficiencyBonus = getProficiencyBonus(level);

  // 1. Collect Ability Score Bonuses (2024 Background + Unlocked ASIs + Half-Feats)
  const abilityBonuses: Record<AbilityKey, { total: number; sources: string[] }> = {
    str: { total: 0, sources: [] },
    dex: { total: 0, sources: [] },
    con: { total: 0, sources: [] },
    int: { total: 0, sources: [] },
    wis: { total: 0, sources: [] },
    cha: { total: 0, sources: [] },
  };

  if (state.ruleset === '2024' && background && state.choices.backgroundAbilityBonus) {
    const bgChoice = state.choices.backgroundAbilityBonus;
    const allowed = new Set(background.abilityOptions ?? ABILITY_ORDER);

    if (bgChoice.mode === '+2/+1') {
      if (bgChoice.plusTwo && allowed.has(bgChoice.plusTwo)) {
        abilityBonuses[bgChoice.plusTwo].total += 2;
        abilityBonuses[bgChoice.plusTwo].sources.push(`${background.name} (+2)`);
      }
      if (
        bgChoice.plusOne &&
        bgChoice.plusOne !== bgChoice.plusTwo &&
        allowed.has(bgChoice.plusOne)
      ) {
        abilityBonuses[bgChoice.plusOne].total += 1;
        abilityBonuses[bgChoice.plusOne].sources.push(`${background.name} (+1)`);
      }
    } else if (bgChoice.mode === '+1/+1/+1' && Array.isArray(bgChoice.threeOnes)) {
      const unique = [...new Set(bgChoice.threeOnes)].filter((ab) => allowed.has(ab)).slice(0, 3);
      for (const ab of unique) {
        abilityBonuses[ab].total += 1;
        abilityBonuses[ab].sources.push(`${background.name} (+1)`);
      }
    }
  }

  // Track active Feats & Resilient saving throw proficiencies
  const activeFeats: CompendiumFeat[] = [];
  const resilientSaves = new Set<AbilityKey>();

  // 2024 Background Origin Feat
  if (state.ruleset === '2024' && background?.originFeat) {
    const originFeat = compendium.feats.find(
      (f) =>
        f.edition === '2024' &&
        f.name.toLowerCase() === background.originFeat!.toLowerCase()
    );
    if (originFeat) {
      activeFeats.push(originFeat);
    }
  }

  // Unlocked ASI / Feat slots
  for (const asiLevel of cls.asiLevels) {
    if (level < asiLevel) continue;
    const slotId = `asi-lv-${asiLevel}`;
    const choice = state.choices.asiChoices[slotId];
    if (!choice) continue;

    if (choice.mode === 'asi' && choice.asiIncreases) {
      let spent = 0;
      for (const ab of ABILITY_ORDER) {
        const inc = Math.max(0, Math.min(2, Number(choice.asiIncreases[ab] ?? 0)));
        if (inc > 0 && spent + inc <= 2) {
          abilityBonuses[ab].total += inc;
          abilityBonuses[ab].sources.push(`ASI Lv ${asiLevel} (+${inc})`);
          spent += inc;
        }
      }
    } else if (choice.mode === 'feat' && choice.featId) {
      const feat =
        compendium.feats.find((f) => f.id === choice.featId && f.edition === state.ruleset) ??
        compendium.feats.find((f) => f.id === choice.featId);
      if (feat) {
        activeFeats.push(feat);
        // Apply fixed feat ability bonuses
        for (const abSpec of feat.abilityBonuses ?? []) {
          if (abSpec.fixed) {
            for (const [ab, amt] of Object.entries(abSpec.fixed)) {
              const key = ab as AbilityKey;
              if (amt) {
                abilityBonuses[key].total += amt;
                abilityBonuses[key].sources.push(`${feat.name} (+${amt})`);
              }
            }
          }
          if (abSpec.choose && choice.featAbilityBonus) {
            if (abSpec.choose.from.includes(choice.featAbilityBonus)) {
              abilityBonuses[choice.featAbilityBonus].total += abSpec.choose.amount;
              abilityBonuses[choice.featAbilityBonus].sources.push(
                `${feat.name} (+${abSpec.choose.amount})`
              );
            }
          }
        }
        if (normalizeOverlayFeatureId(feat.id) === 'resilient' && choice.featAbilityBonus) {
          resilientSaves.add(choice.featAbilityBonus);
        }
      }
    }
  }

  // Final Computed Abilities (capped at 20 per standard 5e ASI rules)
  const abilities = {} as Record<AbilityKey, ComputedAbility>;
  for (const key of ABILITY_ORDER) {
    const base = Math.max(1, Math.min(30, Math.floor(state.baseAbilities[key] ?? 10)));
    const bonus = abilityBonuses[key].total;
    const total = Math.min(20, base + bonus);
    abilities[key] = {
      key,
      label: ABILITY_LABELS[key],
      base,
      bonus: total - base,
      total,
      modifier: getAbilityModifier(total),
      sources: abilityBonuses[key].sources,
    };
  }

  // 2. Collect Active Features (Class + Subclass up to current level)
  const activeFeatures: CompendiumFeature[] = [
    ...cls.features.filter((f) => f.level <= level),
    ...(subclass ? subclass.features.filter((f) => f.level <= level) : []),
  ].sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));

  // 3. Collect Active Fighting Styles & Optional Features
  const activeFightingStyles: Array<{ id: string; name: string; description: string }> = [];
  const activeOptionalFeatureIds: string[] = [];

  for (const fsLevel of cls.fightingStyleLevels) {
    if (level < fsLevel) continue;
    const selectedIds = state.choices.selections[`fighting-style-lv-${fsLevel}`] ?? [];
    for (const id of selectedIds.slice(0, 1)) {
      const opt = compendium.optionalFeatures.find((o) => o.id === id);
      if (opt) {
        activeFightingStyles.push({ id: opt.id, name: opt.name, description: opt.description });
        activeOptionalFeatureIds.push(opt.id);
      }
    }
  }

  if (cls.name.toLowerCase() === 'warlock') {
    const invIds = state.choices.selections['eldritch-invocations'] ?? [];
    for (const id of invIds) {
      const opt = compendium.optionalFeatures.find((o) => o.id === id);
      if (opt) {
        activeOptionalFeatureIds.push(opt.id);
      }
    }
  }

  // 4. Evaluate Mechanics Overlays (Unarmored Defense, Defense FS, Tough, Jack of All Trades, etc.)
  const armor = ARMOR_PRESET_MAP[state.armorId] ?? ARMOR_PRESET_MAP.none;
  const overlayIds = [
    ...activeFeatures.map((f) => f.id),
    ...activeFeats.map((f) => f.id),
    ...activeOptionalFeatureIds,
  ];

  const overlays = evaluateMechanicsOverlays(overlayIds, {
    ruleset: state.ruleset,
    level,
    proficiencyBonus,
    className: cls.name,
    abilities,
    armorCategory: armor.category,
    hasShield: state.hasShield,
  });

  // 5. Max Hit Points
  const conMod = abilities.con.modifier;
  const hitDie = cls.hitDie;
  const perLevelRoll = state.hpMethod === 'max' ? hitDie : Math.floor(hitDie / 2) + 1;
  const lv1Hp = Math.max(1, hitDie + conMod);
  const laterLevelsHp =
    level > 1 ? (level - 1) * Math.max(1, perLevelRoll + conMod) : 0;
  const overlayHpTotal = overlays.hpBonuses.reduce((sum, b) => sum + b.bonus, 0);
  const maxHp = lv1Hp + laterLevelsHp + overlayHpTotal;

  const hpBreakdown: string[] = [
    `Level 1: ${hitDie} (d${hitDie}) ${formatSigned(conMod)} CON = ${lv1Hp}`,
  ];
  if (level > 1) {
    hpBreakdown.push(
      `Levels 2–${level}: ${level - 1} × (${perLevelRoll} ${formatSigned(conMod)} CON) = ${laterLevelsHp}`
    );
  }
  for (const b of overlays.hpBonuses) {
    hpBreakdown.push(`${b.label}: ${formatSigned(b.bonus)}`);
  }

  // 6. Armor Class
  const dexMod = abilities.dex.modifier;
  const cappedDex =
    armor.maxDexBonus === null ? dexMod : Math.min(dexMod, armor.maxDexBonus);
  const equippedBaseAc = armor.baseAc + cappedDex;
  const equippedLabel =
    armor.category === 'none'
      ? `Unarmored (10 + DEX ${formatSigned(dexMod)})`
      : armor.maxDexBonus === 0
        ? `${armor.name.split(' (')[0]} (${armor.baseAc})`
        : `${armor.name.split(' (')[0]} (${armor.baseAc} + DEX ${formatSigned(cappedDex)})`;

  let bestAc = equippedBaseAc + (state.hasShield ? 2 : 0);
  let bestFormula = `${equippedLabel}${state.hasShield ? ' + Shield (+2)' : ''}`;

  for (const formula of overlays.acFormulas) {
    const shieldAdd = state.hasShield && formula.allowShield ? 2 : 0;
    const candidate = formula.ac + shieldAdd;
    if (candidate > bestAc) {
      bestAc = candidate;
      bestFormula = `${formula.label}${shieldAdd ? ' + Shield (+2)' : ''}`;
    }
  }

  const acFlatBonus = overlays.acBonuses.reduce((sum, b) => sum + b.bonus, 0);
  const armorClass = bestAc + acFlatBonus;
  const acFormula =
    overlays.acBonuses.length > 0
      ? `${bestFormula} + ${overlays.acBonuses.map((b) => `${b.label} (${formatSigned(b.bonus)})`).join(' + ')}`
      : bestFormula;

  // 7. Saving Throws
  const allSaveBonus = overlays.allSavesBonuses.reduce((sum, b) => sum + b.bonus, 0);
  const savingThrows = {} as Record<AbilityKey, ComputedSavingThrow>;

  for (const key of ABILITY_ORDER) {
    const proficient = cls.savingThrows.includes(key) || resilientSaves.has(key);
    const mod = abilities[key].modifier;
    const pbAdd = proficient ? proficiencyBonus : 0;
    const bonus = mod + pbAdd + allSaveBonus;
    const parts = [`${key.toUpperCase()} ${formatSigned(mod)}`];
    if (proficient) parts.push(`PB ${formatSigned(pbAdd)}`);
    for (const s of overlays.allSavesBonuses) {
      parts.push(`${s.label} ${formatSigned(s.bonus)}`);
    }
    savingThrows[key] = {
      ability: key,
      label: ABILITY_LABELS[key],
      proficient,
      bonus,
      breakdown: parts.join(' '),
    };
  }

  // 8. Skills & Expertise
  const backgroundSkills = new Set<SkillKey>(background?.skillProficiencies ?? []);
  const classSelectedSkills = new Set<SkillKey>(
    ((state.choices.selections['class-skills'] ?? []) as SkillKey[])
      .filter((s) => cls.skillChoices.from.includes(s) && !backgroundSkills.has(s))
      .slice(0, cls.skillChoices.choose)
  );

  const allProficientSkills = new Set<SkillKey>([...backgroundSkills, ...classSelectedSkills]);

  const expertiseSkills = new Set<SkillKey>();
  for (const exp of cls.expertiseLevels) {
    if (level < exp.level) continue;
    const chosen = (state.choices.selections[`expertise-lv-${exp.level}`] ?? []) as SkillKey[];
    for (const sk of chosen.slice(0, exp.count)) {
      if (allProficientSkills.has(sk)) {
        expertiseSkills.add(sk);
      }
    }
  }

  const skills: ComputedSkill[] = SKILLS.map((def) => {
    const mod = abilities[def.ability].modifier;
    const sources: string[] = [];
    let proficiency: ComputedSkill['proficiency'] = 'none';
    let bonus = mod;

    if (expertiseSkills.has(def.key)) {
      proficiency = 'expertise';
      bonus += proficiencyBonus * 2;
      sources.push('Expertise');
    } else if (allProficientSkills.has(def.key)) {
      proficiency = 'proficient';
      bonus += proficiencyBonus;
      if (backgroundSkills.has(def.key)) sources.push(background?.name ?? 'Background');
      if (classSelectedSkills.has(def.key)) sources.push(cls.name);
    } else {
      // Check non-proficient skill overlays (Jack of All Trades, Remarkable Athlete)
      const applicable = overlays.nonProficientSkillBonuses.filter(
        (b) => !b.abilities || b.abilities.includes(def.ability)
      );
      if (applicable.length > 0) {
        const best = applicable.reduce((a, b) => (b.bonus > a.bonus ? b : a));
        proficiency = 'half';
        bonus += best.bonus;
        sources.push(best.label);
      }
    }

    return {
      key: def.key,
      label: def.label,
      ability: def.ability,
      proficiency,
      bonus,
      sources,
    };
  });

  // 9. Initiative, Speed, Passive Perception
  const initOverlayTotal = overlays.initiativeBonuses.reduce((sum, b) => sum + b.bonus, 0);
  const initiative = dexMod + initOverlayTotal;
  const initiativeBreakdown = [
    `DEX ${formatSigned(dexMod)}`,
    ...overlays.initiativeBonuses.map((b) => `${b.label} ${formatSigned(b.bonus)}`),
  ];

  const baseSpeed = 30;
  const speedOverlayTotal = overlays.speedBonuses.reduce((sum, b) => sum + b.bonus, 0);
  const speed = baseSpeed + speedOverlayTotal;
  const speedBreakdown = [
    `Base ${baseSpeed} ft`,
    ...overlays.speedBonuses.map((b) => `${b.label} +${b.bonus} ft`),
  ];

  const perceptionSkill = skills.find((s) => s.key === 'perception')!;
  const passivePercBonus = overlays.passivePerceptionBonuses.reduce((s, b) => s + b.bonus, 0);
  const passivePerception = 10 + perceptionSkill.bonus + passivePercBonus;

  // 10. Spellcasting (Class OR Subclass like Eldritch Knight / Arcane Trickster)
  const effectiveProgression: CasterProgression =
    cls.casterProgression !== 'none'
      ? cls.casterProgression
      : subclass?.casterProgression ?? 'none';

  const effectiveSpellAbility: AbilityKey | null =
    cls.spellcastingAbility ?? subclass?.spellcastingAbility ?? null;

  const { spellSlots, pactSlots, maxSpellLevel } = computeSpellSlotProgression(
    effectiveProgression,
    level,
    state.ruleset
  );

  const spellcastingEnabled =
    effectiveSpellAbility !== null && (maxSpellLevel > 0 || computeCantripsLimit(cls, subclass, level) > 0);

  const spellMod = effectiveSpellAbility ? abilities[effectiveSpellAbility].modifier : 0;
  const cantripsLimit = spellcastingEnabled ? computeCantripsLimit(cls, subclass, level) : 0;
  const spellsLimit = spellcastingEnabled
    ? computeSpellsLimit(cls, subclass, level, spellMod, maxSpellLevel)
    : 0;

  const spellListClass = spellcastingEnabled
    ? cls.casterProgression === 'none' && subclass?.casterProgression === 'third'
      ? 'wizard'
      : cls.name.toLowerCase()
    : null;

  const selectedCantripIds = (state.choices.selections['cantrips'] ?? []).slice(0, cantripsLimit);
  const selectedCantrips = selectedCantripIds
    .map((id) => compendium.spells.find((sp) => sp.id === id))
    .filter((sp): sp is NonNullable<typeof sp> => Boolean(sp && sp.level === 0))
    .map((sp) => ({
      id: sp.id,
      name: sp.name,
      school: sp.school,
      castingTime: sp.castingTime,
    }));

  const selectedSpellIds = (state.choices.selections['spells'] ?? []).slice(0, spellsLimit);
  const selectedSpells = selectedSpellIds
    .map((id) => compendium.spells.find((sp) => sp.id === id))
    .filter((sp): sp is NonNullable<typeof sp> => Boolean(sp && sp.level >= 1 && sp.level <= maxSpellLevel))
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
    .map((sp) => ({
      id: sp.id,
      name: sp.name,
      level: sp.level,
      school: sp.school,
      castingTime: sp.castingTime,
      concentration: sp.concentration,
      ritual: sp.ritual,
    }));

  const spellcasting: ComputedSpellcasting = {
    enabled: spellcastingEnabled,
    ability: spellcastingEnabled ? effectiveSpellAbility : null,
    abilityLabel: spellcastingEnabled && effectiveSpellAbility ? ABILITY_LABELS[effectiveSpellAbility] : null,
    spellSaveDC: spellcastingEnabled ? 8 + proficiencyBonus + spellMod : null,
    spellAttackBonus: spellcastingEnabled ? proficiencyBonus + spellMod : null,
    spellSlots,
    pactSlots,
    maxSpellLevel,
    cantripsLimit,
    spellsLimit,
    selectedCantrips,
    selectedSpells,
  };

  // 11. Build Dynamically Unlocked Choice Slots
  const choiceSlots = buildChoiceSlots({
    state: { ...state, level },
    compendium,
    cls,
    subclass,
    background,
    backgroundSkills,
    allProficientSkills,
    cantripsLimit,
    spellsLimit,
    maxSpellLevel,
    spellListClass,
  });

  return {
    state: {
      ...state,
      level,
      classId: cls.id,
      subclassId: subclass?.id ?? null,
      backgroundId: background?.id ?? null,
    },
    className: cls.name,
    subclassName: subclass?.name ?? null,
    backgroundName: background?.name ?? null,
    hitDie,
    proficiencyBonus,
    abilities,
    savingThrows,
    skills,
    maxHp,
    hpBreakdown,
    armorClass,
    acFormula,
    initiative,
    initiativeBreakdown,
    speed,
    speedBreakdown,
    passivePerception,
    spellcasting,
    choiceSlots,
    activeFeatures,
    activeFeats: activeFeats.map((f) => ({ id: f.id, name: f.name, description: f.description })),
    activeFightingStyles,
    activeMechanics: overlays.activeNotes,
    proficiencies: {
      armor: cls.armorProficiencies,
      weapons: cls.weaponProficiencies,
      tools: background?.toolProficiencies ?? [],
    },
  };
}
