import type {
  AbilityKey,
  CompendiumRace,
  Ruleset,
  SpeciesSubOption,
  SpeciesTrait,
} from '../types/compendium';
import type {
  ComputedAbility,
  ComputedResource,
  ComputedSpeciesAction,
} from '../types/character';
import { formatSigned } from '../engine/constants';

export interface ComputeSpeciesActionsInput {
  species: CompendiumRace | null;
  subOption: SpeciesSubOption | null;
  mergedTraits: SpeciesTrait[];
  ruleset: Ruleset;
  totalLevel: number;
  proficiencyBonus: number;
  abilities: Record<AbilityKey, ComputedAbility>;
  expendedResources: Record<string, number>;
  /** True if character has Monk levels (enables DEX & Martial Arts die on unarmed natural weapons) */
  isMonk: boolean;
  monkDie?: string | null;
}

export interface ComputeSpeciesActionsResult {
  speciesActions: ComputedSpeciesAction[];
  speciesResources: ComputedResource[];
}

const ABILITY_NAME_TO_KEY: Record<string, AbilityKey> = {
  strength: 'str',
  dexterity: 'dex',
  constitution: 'con',
  intelligence: 'int',
  wisdom: 'wis',
  charisma: 'cha',
};

const ABILITY_SHORT_UPPER: Record<AbilityKey, string> = {
  str: 'STR',
  dex: 'DEX',
  con: 'CON',
  int: 'INT',
  wis: 'WIS',
  cha: 'CHA',
};

function compareDieFaces(dieA: string, dieB: string): string {
  const mA = dieA.match(/1d(\d+)/i);
  const mB = dieB.match(/1d(\d+)/i);
  if (!mA || !mB) return dieA;
  return Number(mB[1]) > Number(mA[1]) ? dieB : dieA;
}

function formatModDamage(dice: string, mod: number, dmgType?: string): string {
  const modPart = mod === 0 ? '' : mod > 0 ? ` + ${mod}` : ` − ${Math.abs(mod)}`;
  return `${dice}${modPart}${dmgType ? ` ${dmgType}` : ''}`;
}

function makeResource(
  id: string,
  name: string,
  sourceLabel: string,
  max: number,
  recharge: ComputedResource['recharge'],
  expendedResources: Record<string, number>,
  note?: string
): ComputedResource {
  const safeMax = Math.max(1, Math.floor(max));
  const expended = Math.max(0, Math.min(safeMax, Math.floor(expendedResources[id] ?? 0)));
  return {
    id,
    name,
    sourceLabel,
    max: safeMax,
    expended,
    remaining: Math.max(0, safeMax - expended),
    recharge,
    ...(note ? { note } : {}),
  };
}

function parseDragonbornDamageAndArea(
  species: CompendiumRace,
  subOption: SpeciesSubOption | null
): { damageType: string; area: string; saveAbility: string } {
  const subText = `${subOption?.name ?? ''} ${(subOption?.traits ?? []).map((t) => t.description).join(' ')}`;
  const dmgMatch = subText.match(
    /\b(Acid|Cold|Fire|Force|Lightning|Necrotic|Poison|Psychic|Radiant|Thunder)\b/i
  );
  const damageType = dmgMatch
    ? dmgMatch[1].charAt(0).toUpperCase() + dmgMatch[1].slice(1).toLowerCase()
    : 'Draconic';

  if (species.edition === '2024') {
    return {
      damageType,
      area: '15-ft. cone or 30-ft. line',
      saveAbility: 'DEX',
    };
  }
  if (species.source === 'FTD') {
    const isChromatic = /chromatic/i.test(species.name);
    return {
      damageType,
      area: isChromatic ? '30-ft. line' : '15-ft. cone',
      saveAbility: 'DEX',
    };
  }
  // 2014 PHB Dragonborn
  const isLine = /5\s*(?:by|x|×)\s*30|30-foot line|line/i.test(subText) ||
    /\b(Black|Blue|Brass|Bronze|Copper)\b/i.test(subOption?.name ?? '');
  const isConSave = /\b(Cold|Poison)\b/i.test(damageType);
  return {
    damageType,
    area: isLine ? '5×30-ft. line' : '15-ft. cone',
    saveAbility: isConSave ? 'CON' : 'DEX',
  };
}

function formatUsesLabel(max: number, recharge: ComputedResource['recharge']): string {
  const suffix = recharge === 'short' ? 'SR' : 'LR';
  return `${max}/${suffix}`;
}

/**
 * Scan active species & sub-option traits and emit structured combat attacks,
 * active actions/bonus actions/reactions, and rest-tracked species resources.
 */
export function computeSpeciesActionsAndResources(
  input: ComputeSpeciesActionsInput
): ComputeSpeciesActionsResult {
  const {
    species,
    subOption,
    mergedTraits,
    totalLevel,
    proficiencyBonus,
    abilities,
    expendedResources,
    isMonk,
    monkDie,
  } = input;

  if (!species) {
    return { speciesActions: [], speciesResources: [] };
  }

  const actions: ComputedSpeciesAction[] = [];
  const resources: ComputedResource[] = [];
  const handledTraitNames = new Set<string>();
  const addedActionIds = new Set<string>();
  const addedResourceIds = new Set<string>();

  const sourceLabel = subOption ? `${species.name} (${subOption.name})` : species.name;
  const raceNameLower = species.name.toLowerCase();
  const raceSourceUpper = species.source.toUpperCase();

  const pushAction = (a: ComputedSpeciesAction) => {
    if (addedActionIds.has(a.id)) return;
    addedActionIds.add(a.id);
    actions.push(a);
  };
  const pushResource = (r: ComputedResource) => {
    if (addedResourceIds.has(r.id)) return;
    addedResourceIds.add(r.id);
    resources.push(r);
  };

  // Helper for natural weapon attack stat (STR, or DEX if Monk & higher)
  const pickNaturalWeaponAbility = (override?: AbilityKey): AbilityKey => {
    if (override) return override;
    if (isMonk && abilities.dex.modifier > abilities.str.modifier) return 'dex';
    return 'str';
  };

  const bestNaturalDie = (baseDie: string): string =>
    isMonk && monkDie ? compareDieFaces(baseDie, monkDie) : baseDie;

  for (const trait of mergedTraits) {
    const tName = trait.name.trim();
    const tLower = tName.toLowerCase();
    const desc = trait.description ?? '';

    // 1. Dragonborn — Breath Weapon (2014 PHB, FTD Chromatic/Gem/Metallic, 2024 XPHB)
    if (tLower === 'breath weapon' && raceNameLower.includes('dragonborn')) {
      handledTraitNames.add(tLower);
      const { damageType, area, saveAbility } = parseDragonbornDamageAndArea(species, subOption);
      const saveDc = 8 + proficiencyBonus + abilities.con.modifier;

      const isModern = species.edition === '2024' || raceSourceUpper === 'FTD';
      const dice = isModern
        ? totalLevel >= 17
          ? '4d10'
          : totalLevel >= 11
            ? '3d10'
            : totalLevel >= 5
              ? '2d10'
              : '1d10'
        : totalLevel >= 16
          ? '5d6'
          : totalLevel >= 11
            ? '4d6'
            : totalLevel >= 6
              ? '3d6'
              : '2d6';

      const maxUses = isModern ? proficiencyBonus : 1;
      const recharge: ComputedResource['recharge'] = isModern ? 'long' : 'short';
      const resId = 'species-breath-weapon';
      pushResource(makeResource(resId, 'Breath Weapon', sourceLabel, maxUses, recharge, expendedResources, `${dice} ${damageType}`));

      pushAction({
        id: 'species-action-breath-weapon',
        name: `Breath Weapon (${damageType})`,
        sourceLabel,
        actionType: isModern ? 'Attack' : 'Action',
        saveDc,
        saveAbility,
        damageOrEffect: `${dice} ${damageType}`,
        rangeOrArea: area,
        resourceId: resId,
        usesLabel: formatUsesLabel(maxUses, recharge),
        summary: isModern
          ? `Replace one attack to exhale ${damageType.toLowerCase()} energy (${area}); half damage on successful ${saveAbility} save.`
          : `Exhale ${damageType.toLowerCase()} energy (${area}); half damage on successful ${saveAbility} save.`,
      });
      continue;
    }

    // Dragonborn — Metallic Breath Weapon (FTD Lv 5+)
    if (tLower === 'metallic breath weapon' && totalLevel >= 5) {
      handledTraitNames.add(tLower);
      const saveDc = 8 + proficiencyBonus + abilities.con.modifier;
      const resId = 'species-metallic-breath-weapon';
      pushResource(makeResource(resId, 'Metallic Breath Weapon', sourceLabel, 1, 'long', expendedResources));
      pushAction({
        id: 'species-action-metallic-breath',
        name: 'Metallic Breath Weapon',
        sourceLabel,
        actionType: 'Attack',
        saveDc,
        saveAbility: 'CON / STR',
        damageOrEffect: 'Incapacitate or Push 20 ft.',
        rangeOrArea: '15-ft. cone',
        resourceId: resId,
        usesLabel: '1/LR',
        summary: 'Enervating Breath (CON save or Incapacitated) or Repulsion Breath (STR save or pushed 20 ft. & Prone).',
      });
      continue;
    }

    // Dragonborn — Draconic Flight / Gem Flight / Chromatic Warding (Lv 5+)
    if ((tLower === 'draconic flight' || tLower === 'gem flight') && totalLevel >= 5) {
      handledTraitNames.add(tLower);
      const resId = `species-${tLower.replace(/\s+/g, '-')}`;
      pushResource(makeResource(resId, tName, sourceLabel, 1, 'long', expendedResources));
      pushAction({
        id: `species-action-${tLower.replace(/\s+/g, '-')}`,
        name: tName,
        sourceLabel,
        actionType: 'Bonus Action',
        damageOrEffect: species.edition === '2024' ? 'Fly Speed (10 min)' : 'Fly Speed (1 min)',
        resourceId: resId,
        usesLabel: '1/LR',
        summary: 'Sprout spectral dragon wings and gain a Fly speed equal to your walking speed.',
      });
      continue;
    }
    if (tLower === 'chromatic warding' && totalLevel >= 5) {
      handledTraitNames.add(tLower);
      const { damageType } = parseDragonbornDamageAndArea(species, subOption);
      const resId = 'species-chromatic-warding';
      pushResource(makeResource(resId, 'Chromatic Warding', sourceLabel, 1, 'long', expendedResources));
      pushAction({
        id: 'species-action-chromatic-warding',
        name: `Chromatic Warding (${damageType})`,
        sourceLabel,
        actionType: 'Action',
        damageOrEffect: `${damageType} Immunity (1 min)`,
        resourceId: resId,
        usesLabel: '1/LR',
        summary: `Become immune to ${damageType.toLowerCase()} damage for 1 minute.`,
      });
      continue;
    }

    // 2. Aasimar — Healing Hands (VGM, MPMM, XPHB)
    if (tLower === 'healing hands') {
      handledTraitNames.add(tLower);
      const isDicePool = species.edition === '2024' || raceSourceUpper === 'MPMM';
      const healExpr = isDicePool ? `${proficiencyBonus}d4 HP` : `${totalLevel} HP pool`;
      const resId = 'species-healing-hands';
      pushResource(makeResource(resId, 'Healing Hands', sourceLabel, 1, 'long', expendedResources, healExpr));
      pushAction({
        id: 'species-action-healing-hands',
        name: 'Healing Hands',
        sourceLabel,
        actionType: 'Action',
        damageOrEffect: `Heal ${healExpr}`,
        rangeOrArea: 'Touch',
        resourceId: resId,
        usesLabel: '1/LR',
        summary: isDicePool
          ? `Touch a creature and roll ${proficiencyBonus}d4; the target regains that many Hit Points.`
          : `Touch a creature to restore Hit Points equal to your level (${totalLevel}).`,
      });
      continue;
    }

    // Aasimar — Celestial Revelation / Radiant Soul / Radiant Consumption / Necrotic Shroud (Lv 3+)
    if (
      (tLower.startsWith('celestial revelation') ||
        tLower === 'radiant soul' ||
        tLower === 'radiant consumption' ||
        tLower === 'necrotic shroud') &&
      totalLevel >= 3
    ) {
      handledTraitNames.add(tLower);
      const isModern = species.edition === '2024' || raceSourceUpper === 'MPMM';
      const extraDmg = isModern ? `+${proficiencyBonus}` : `+${totalLevel}`;
      const isNecrotic =
        tLower.includes('necrotic') ||
        species.edition === '2024' ||
        /necrotic shroud/i.test(subOption?.name ?? '');
      const saveDc = isNecrotic ? 8 + proficiencyBonus + abilities.cha.modifier : undefined;
      const resId = 'species-celestial-revelation';
      pushResource(makeResource(resId, tName, sourceLabel, 1, 'long', expendedResources));
      pushAction({
        id: `species-action-${tLower.replace(/[^a-z0-9]+/g, '-')}`,
        name: tName,
        sourceLabel,
        actionType: isModern ? 'Bonus Action' : 'Action',
        ...(saveDc !== undefined ? { saveDc, saveAbility: 'CHA' } : {}),
        damageOrEffect: `${extraDmg} Radiant/Necrotic (1/turn)`,
        rangeOrArea: 'Self (1 min)',
        resourceId: resId,
        usesLabel: '1/LR',
        summary:
          species.edition === '2024'
            ? `Transform for 1 min: choose Heavenly Wings (Fly), Inner Radiance (${proficiencyBonus} Radiant aura), or Necrotic Shroud (CHA DC ${saveDc} Frightened); +${proficiencyBonus} dmg 1/turn.`
            : isNecrotic
              ? `Transform for 1 min: creatures within 10 ft. make CHA save (DC ${saveDc}) or become Frightened; deal ${extraDmg} extra Necrotic damage 1/turn.`
              : `Transform for 1 min: deal ${extraDmg} extra Radiant damage once per turn.`,
      });
      continue;
    }

    // 3. Natural Weapons (Dhampir, Lizardfolk, Tabaxi, Aarakocra, Leonin, Tortle, Minotaur, Centaur, Satyr)
    if (tLower === 'vampiric bite') {
      handledTraitNames.add(tLower);
      const mod = abilities.con.modifier;
      const die = bestNaturalDie('1d4');
      const resId = 'species-vampiric-bite';
      pushResource(
        makeResource(resId, 'Vampiric Bite (Empower)', sourceLabel, proficiencyBonus, 'long', expendedResources)
      );
      pushAction({
        id: 'species-action-vampiric-bite',
        name: 'Vampiric Bite',
        sourceLabel,
        actionType: 'Attack',
        attackBonus: proficiencyBonus + mod,
        abilityUsed: 'con',
        damageOrEffect: formatModDamage(die, mod, 'Piercing'),
        rangeOrArea: '5 ft.',
        resourceId: resId,
        usesLabel: `${proficiencyBonus}/LR empower`,
        summary:
          'CON-based melee natural weapon (Adv. if at or below half HP). Empower on hit to regain HP equal to piercing damage dealt or gain a bonus to your next d20 check.',
      });
      continue;
    }

    if (
      tLower === 'bite' ||
      tLower === 'claws' ||
      tLower === "cat's claws" ||
      tLower === 'talons' ||
      tLower === 'horns' ||
      tLower === 'hooves' ||
      tLower === 'ram' ||
      (tLower === 'natural weapon' && /1d[46]/i.test(desc))
    ) {
      handledTraitNames.add(tLower);
      const ab = pickNaturalWeaponAbility();
      const mod = abilities[ab].modifier;
      const diceMatch = desc.match(/\b(1d[468])\b/i);
      const baseDie = diceMatch
        ? diceMatch[1].toLowerCase()
        : tLower === 'bite' || tLower === 'horns' || raceSourceUpper === 'MPMM'
          ? '1d6'
          : '1d4';
      const die = bestNaturalDie(baseDie);
      const dmgType = /piercing/i.test(desc)
        ? 'Piercing'
        : /slashing/i.test(desc)
          ? 'Slashing'
          : /bludgeoning/i.test(desc)
            ? 'Bludgeoning'
            : tLower === 'bite' || tLower === 'horns'
              ? 'Piercing'
              : tLower === 'hooves' || tLower === 'ram'
                ? 'Bludgeoning'
                : 'Slashing';

      pushAction({
        id: `species-action-nat-${tLower.replace(/[^a-z0-9]+/g, '-')}`,
        name: tName,
        sourceLabel,
        actionType: 'Attack',
        attackBonus: proficiencyBonus + mod,
        abilityUsed: ab,
        damageOrEffect: formatModDamage(die, mod, dmgType),
        rangeOrArea: '5 ft.',
        summary: `Natural weapon unarmed strike using ${ABILITY_SHORT_UPPER[ab]}.`,
      });
      continue;
    }

    if (tLower === 'hungry jaws') {
      handledTraitNames.add(tLower);
      const ab = pickNaturalWeaponAbility();
      const mod = abilities[ab].modifier;
      const isMpmm = raceSourceUpper === 'MPMM';
      const maxUses = isMpmm ? proficiencyBonus : 1;
      const recharge: ComputedResource['recharge'] = isMpmm ? 'long' : 'short';
      const tempHpVal = isMpmm ? proficiencyBonus : Math.max(1, abilities.con.modifier);
      const resId = 'species-hungry-jaws';
      pushResource(makeResource(resId, 'Hungry Jaws', sourceLabel, maxUses, recharge, expendedResources));
      pushAction({
        id: 'species-action-hungry-jaws',
        name: 'Hungry Jaws',
        sourceLabel,
        actionType: 'Bonus Action',
        attackBonus: proficiencyBonus + mod,
        abilityUsed: ab,
        damageOrEffect: `${formatModDamage(bestNaturalDie('1d6'), mod, 'Piercing')} + ${tempHpVal} Temp HP`,
        rangeOrArea: '5 ft.',
        resourceId: resId,
        usesLabel: formatUsesLabel(maxUses, recharge),
        summary: `Make a special Bite attack as a Bonus Action; on hit, gain ${tempHpVal} Temporary HP.`,
      });
      continue;
    }

    // 4. Curated Active Species Traits (Bonus Actions / Actions / Reactions)
    if (tLower === 'fey step' || tLower === 'starlight step' || tLower === 'blessing of the raven queen') {
      handledTraitNames.add(tLower);
      const isModern = raceSourceUpper === 'MPMM' || raceSourceUpper === 'AAG' || species.edition === '2024';
      const maxUses = isModern ? proficiencyBonus : 1;
      const recharge: ComputedResource['recharge'] = isModern ? 'long' : 'short';
      const resId = `species-${tLower.replace(/[^a-z0-9]+/g, '-')}`;
      const isEladrin = tLower === 'fey step' && /eladrin/i.test(`${species.name} ${subOption?.name ?? ''}`);
      const chaDc = isEladrin && totalLevel >= 3 ? 8 + proficiencyBonus + abilities.cha.modifier : undefined;
      pushResource(makeResource(resId, tName, sourceLabel, maxUses, recharge, expendedResources));
      pushAction({
        id: `species-action-${tLower.replace(/[^a-z0-9]+/g, '-')}`,
        name: tName,
        sourceLabel,
        actionType: 'Bonus Action',
        ...(chaDc !== undefined ? { saveDc: chaDc, saveAbility: 'WIS' } : {}),
        damageOrEffect:
          tLower === 'blessing of the raven queen' && totalLevel >= 3
            ? '30 ft. Teleport + All Resist'
            : '30 ft. Teleport',
        rangeOrArea: '30 ft.',
        resourceId: resId,
        usesLabel: formatUsesLabel(maxUses, recharge),
        summary:
          tLower === 'blessing of the raven queen'
            ? 'Magically teleport up to 30 ft. (Lv 3+: gain Resistance to all damage until start of your next turn).'
            : 'Magically teleport up to 30 ft. to an unoccupied space you can see.',
      });
      continue;
    }

    // Goliath — Stone's Endurance (2014 & 2024 Giant Ancestry) & other 2024 Giant Ancestry options
    if (
      tLower.includes("stone's endurance") ||
      tLower.includes("cloud's jaunt") ||
      tLower.includes("fire's burn") ||
      tLower.includes("frost's chill") ||
      tLower.includes("hill's tumble") ||
      tLower.includes("storm's thunder")
    ) {
      handledTraitNames.add(tLower);
      const is2014Vgm = raceSourceUpper === 'VGM';
      const maxUses = is2014Vgm ? 1 : proficiencyBonus;
      const recharge: ComputedResource['recharge'] = is2014Vgm ? 'short' : 'long';
      const resId = species.edition === '2024' ? 'species-giant-ancestry' : 'species-stones-endurance';
      pushResource(makeResource(resId, tName, sourceLabel, maxUses, recharge, expendedResources));

      if (tLower.includes("stone's endurance")) {
        const conMod = abilities.con.modifier;
        pushAction({
          id: 'species-action-stones-endurance',
          name: "Stone's Endurance",
          sourceLabel,
          actionType: 'Reaction',
          damageOrEffect: `Reduce ${formatModDamage('1d12', conMod)} dmg`,
          resourceId: resId,
          usesLabel: formatUsesLabel(maxUses, recharge),
          summary: `When you take damage, roll 1d12 ${formatSigned(conMod)} and reduce the damage by that total.`,
        });
      } else if (tLower.includes("cloud's jaunt")) {
        pushAction({
          id: 'species-action-clouds-jaunt',
          name: "Cloud's Jaunt",
          sourceLabel,
          actionType: 'Bonus Action',
          damageOrEffect: '30 ft. Teleport',
          rangeOrArea: '30 ft.',
          resourceId: resId,
          usesLabel: formatUsesLabel(maxUses, recharge),
          summary: 'Magically teleport up to 30 ft. to an unoccupied space you can see.',
        });
      } else if (tLower.includes("fire's burn")) {
        pushAction({
          id: 'species-action-fires-burn',
          name: "Fire's Burn",
          sourceLabel,
          actionType: 'Special',
          damageOrEffect: '+1d10 Fire',
          resourceId: resId,
          usesLabel: formatUsesLabel(maxUses, recharge),
          summary: 'When you hit a target with an attack roll and deal damage, deal an extra 1d10 Fire damage.',
        });
      } else if (tLower.includes("frost's chill")) {
        pushAction({
          id: 'species-action-frosts-chill',
          name: "Frost's Chill",
          sourceLabel,
          actionType: 'Special',
          damageOrEffect: '+1d6 Cold · −10 ft. Speed',
          resourceId: resId,
          usesLabel: formatUsesLabel(maxUses, recharge),
          summary: 'When you hit a target with an attack roll, deal an extra 1d6 Cold damage and reduce its Speed by 10 ft.',
        });
      } else if (tLower.includes("hill's tumble")) {
        pushAction({
          id: 'species-action-hills-tumble',
          name: "Hill's Tumble",
          sourceLabel,
          actionType: 'Special',
          damageOrEffect: 'Knock Prone',
          resourceId: resId,
          usesLabel: formatUsesLabel(maxUses, recharge),
          summary: 'When you hit a Large or smaller creature with an attack roll, knock it Prone.',
        });
      } else if (tLower.includes("storm's thunder")) {
        pushAction({
          id: 'species-action-storms-thunder',
          name: "Storm's Thunder",
          sourceLabel,
          actionType: 'Reaction',
          damageOrEffect: '1d8 Thunder',
          rangeOrArea: '60 ft.',
          resourceId: resId,
          usesLabel: formatUsesLabel(maxUses, recharge),
          summary: 'When damaged by a creature within 60 ft., deal 1d8 Thunder damage to that creature.',
        });
      }
      continue;
    }

    if (tLower === 'large form' && totalLevel >= 5) {
      handledTraitNames.add(tLower);
      const resId = 'species-large-form';
      pushResource(makeResource(resId, 'Large Form', sourceLabel, 1, 'long', expendedResources));
      pushAction({
        id: 'species-action-large-form',
        name: 'Large Form',
        sourceLabel,
        actionType: 'Bonus Action',
        damageOrEffect: 'Large · +10 ft. Speed (10 min)',
        resourceId: resId,
        usesLabel: '1/LR',
        summary: 'Become Large for 10 minutes; gain Advantage on STR checks and +10 ft. Speed.',
      });
      continue;
    }

    // Orc — Adrenaline Rush / Aggressive
    if (tLower === 'adrenaline rush') {
      handledTraitNames.add(tLower);
      const recharge: ComputedResource['recharge'] = species.edition === '2024' ? 'short' : 'long';
      const resId = 'species-adrenaline-rush';
      pushResource(makeResource(resId, 'Adrenaline Rush', sourceLabel, proficiencyBonus, recharge, expendedResources));
      pushAction({
        id: 'species-action-adrenaline-rush',
        name: 'Adrenaline Rush',
        sourceLabel,
        actionType: 'Bonus Action',
        damageOrEffect: `Dash + ${proficiencyBonus} Temp HP`,
        resourceId: resId,
        usesLabel: formatUsesLabel(proficiencyBonus, recharge),
        summary: `Take the Dash action as a Bonus Action and gain ${proficiencyBonus} Temporary HP.`,
      });
      continue;
    }
    if (tLower === 'aggressive') {
      handledTraitNames.add(tLower);
      pushAction({
        id: 'species-action-aggressive',
        name: 'Aggressive',
        sourceLabel,
        actionType: 'Bonus Action',
        damageOrEffect: 'Move toward enemy',
        summary: 'Move up to your speed toward an enemy of your choice that you can see or hear.',
      });
      continue;
    }

    // Goblin — Fury of the Small & Nimble Escape
    if (tLower === 'fury of the small') {
      handledTraitNames.add(tLower);
      const isMpmm = raceSourceUpper === 'MPMM';
      const maxUses = isMpmm ? proficiencyBonus : 1;
      const recharge: ComputedResource['recharge'] = isMpmm ? 'long' : 'short';
      const bonusDmg = isMpmm ? proficiencyBonus : totalLevel;
      const resId = 'species-fury-of-the-small';
      pushResource(makeResource(resId, 'Fury of the Small', sourceLabel, maxUses, recharge, expendedResources));
      pushAction({
        id: 'species-action-fury-of-the-small',
        name: 'Fury of the Small',
        sourceLabel,
        actionType: 'Special',
        damageOrEffect: `+${bonusDmg} Damage`,
        resourceId: resId,
        usesLabel: formatUsesLabel(maxUses, recharge),
        summary: `When you damage a creature larger than you with an attack or spell, deal +${bonusDmg} extra damage.`,
      });
      continue;
    }
    if (tLower === 'nimble escape') {
      handledTraitNames.add(tLower);
      pushAction({
        id: 'species-action-nimble-escape',
        name: 'Nimble Escape',
        sourceLabel,
        actionType: 'Bonus Action',
        damageOrEffect: 'Disengage or Hide',
        summary: 'Take the Disengage or Hide action as a Bonus Action on each of your turns.',
      });
      continue;
    }

    // Kobold — Draconic Cry / Grovel, Cower, and Beg
    if (tLower === 'draconic cry') {
      handledTraitNames.add(tLower);
      const resId = 'species-draconic-cry';
      pushResource(makeResource(resId, 'Draconic Cry', sourceLabel, proficiencyBonus, 'long', expendedResources));
      pushAction({
        id: 'species-action-draconic-cry',
        name: 'Draconic Cry',
        sourceLabel,
        actionType: 'Bonus Action',
        damageOrEffect: 'Allies gain Adv.',
        rangeOrArea: '10-ft. radius',
        resourceId: resId,
        usesLabel: `${proficiencyBonus}/LR`,
        summary: 'Until the start of your next turn, you and allies have Advantage on attack rolls against enemies within 10 ft.',
      });
      continue;
    }
    if (tLower === 'grovel, cower, and beg') {
      handledTraitNames.add(tLower);
      const resId = 'species-grovel-cower-beg';
      pushResource(makeResource(resId, 'Grovel, Cower, and Beg', sourceLabel, 1, 'short', expendedResources));
      pushAction({
        id: 'species-action-grovel-cower-beg',
        name: 'Grovel, Cower, and Beg',
        sourceLabel,
        actionType: 'Action',
        damageOrEffect: 'Allies gain Adv.',
        rangeOrArea: '10-ft. radius',
        resourceId: resId,
        usesLabel: '1/SR',
        summary: 'Distract foes within 10 ft.; until the end of your next turn, your allies gain Advantage on attacks against them.',
      });
      continue;
    }

    // Leonin — Daunting Roar
    if (tLower === 'daunting roar') {
      handledTraitNames.add(tLower);
      const saveDc = 8 + proficiencyBonus + abilities.con.modifier;
      const resId = 'species-daunting-roar';
      pushResource(makeResource(resId, 'Daunting Roar', sourceLabel, 1, 'short', expendedResources));
      pushAction({
        id: 'species-action-daunting-roar',
        name: 'Daunting Roar',
        sourceLabel,
        actionType: 'Bonus Action',
        saveDc,
        saveAbility: 'WIS',
        damageOrEffect: 'Frightened',
        rangeOrArea: '10-ft. radius',
        resourceId: resId,
        usesLabel: '1/SR',
        summary: `Creatures of your choice within 10 ft. must succeed on a DC ${saveDc} WIS save or be Frightened until the end of your next turn.`,
      });
      continue;
    }

    // Shifter — Shifting (+ Longtooth Bite Bonus Action)
    if (tLower === 'shifting' || tLower.startsWith('shifting (')) {
      handledTraitNames.add(tLower);
      const isModern = raceSourceUpper === 'MPMM' || species.edition === '2024';
      const maxUses = isModern ? proficiencyBonus : 1;
      const recharge: ComputedResource['recharge'] = isModern ? 'long' : 'short';
      const tempHp = isModern ? proficiencyBonus * 2 : Math.max(1, totalLevel + abilities.con.modifier);
      const subLower = `${subOption?.name ?? ''} ${tName}`.toLowerCase();
      const resId = 'species-shifting';
      pushResource(makeResource(resId, 'Shifting', sourceLabel, maxUses, recharge, expendedResources));

      const extraNote = subLower.includes('beasthide')
        ? ` + 1d6 Temp HP & +1 AC`
        : subLower.includes('swiftstride')
          ? ' + 10 ft. Speed & Reaction move'
          : subLower.includes('wildhunt')
            ? ' + Adv. on WIS checks & no Adv. against you'
            : subLower.includes('longtooth')
              ? ' + Bonus Action Fang Bite'
              : '';

      pushAction({
        id: 'species-action-shifting',
        name: 'Shifting',
        sourceLabel,
        actionType: 'Bonus Action',
        damageOrEffect: `+${tempHp} Temp HP${extraNote}`,
        rangeOrArea: 'Self (1 min)',
        resourceId: resId,
        usesLabel: formatUsesLabel(maxUses, recharge),
        summary: `Assume a bestial form for 1 minute, gaining ${tempHp} Temporary HP${extraNote}.`,
      });

      if (subLower.includes('longtooth')) {
        const ab = pickNaturalWeaponAbility();
        const mod = abilities[ab].modifier;
        pushAction({
          id: 'species-action-longtooth-bite',
          name: 'Longtooth Fang Bite (Shifted)',
          sourceLabel,
          actionType: 'Bonus Action',
          attackBonus: proficiencyBonus + mod,
          abilityUsed: ab,
          damageOrEffect: formatModDamage(bestNaturalDie('1d6'), mod, 'Piercing'),
          rangeOrArea: '5 ft.',
          summary: 'While shifted, make an unarmed fang bite attack as a Bonus Action.',
        });
      }
      continue;
    }

    // Bugbear — Surprise Attack
    if (tLower === 'surprise attack') {
      handledTraitNames.add(tLower);
      pushAction({
        id: 'species-action-surprise-attack',
        name: 'Surprise Attack',
        sourceLabel,
        actionType: 'Special',
        damageOrEffect: '+2d6 Damage',
        summary:
          raceSourceUpper === 'MPMM'
            ? 'Deal +2d6 extra damage on attacks against any creature that has not yet taken a turn in combat.'
            : 'Once on your first turn in combat, deal +2d6 extra damage when you hit a surprised creature.',
      });
      continue;
    }

    // Harengon — Rabbit Hop
    if (tLower === 'rabbit hop') {
      handledTraitNames.add(tLower);
      const dist = 5 * proficiencyBonus;
      const resId = 'species-rabbit-hop';
      pushResource(makeResource(resId, 'Rabbit Hop', sourceLabel, proficiencyBonus, 'long', expendedResources));
      pushAction({
        id: 'species-action-rabbit-hop',
        name: 'Rabbit Hop',
        sourceLabel,
        actionType: 'Bonus Action',
        damageOrEffect: `Jump ${dist} ft. (No OA)`,
        rangeOrArea: `${dist} ft.`,
        resourceId: resId,
        usesLabel: `${proficiencyBonus}/LR`,
        summary: `Jump ${dist} ft. as a Bonus Action without provoking Opportunity Attacks.`,
      });
      continue;
    }

    // Tortle — Shell Defense
    if (tLower === 'shell defense') {
      handledTraitNames.add(tLower);
      pushAction({
        id: 'species-action-shell-defense',
        name: 'Shell Defense',
        sourceLabel,
        actionType: 'Action',
        damageOrEffect: '+4 AC · Prone',
        summary: 'Withdraw into your shell: +4 AC, Advantage on STR/CON saves, Speed 0, Disadvantage on DEX saves.',
      });
      continue;
    }

    // Minotaur — Goring Rush & Hammering Horns / Centaur — Charge
    if (tLower === 'goring rush') {
      handledTraitNames.add(tLower);
      const ab = pickNaturalWeaponAbility();
      const mod = abilities[ab].modifier;
      pushAction({
        id: 'species-action-goring-rush',
        name: 'Goring Rush',
        sourceLabel,
        actionType: 'Bonus Action',
        attackBonus: proficiencyBonus + mod,
        abilityUsed: ab,
        damageOrEffect: formatModDamage(bestNaturalDie('1d6'), mod, 'Piercing'),
        rangeOrArea: '5 ft.',
        summary: 'Immediately after using the Dash action and moving at least 20 ft., make one Horns attack as a Bonus Action.',
      });
      continue;
    }
    if (tLower === 'hammering horns') {
      handledTraitNames.add(tLower);
      const saveDc = 8 + proficiencyBonus + abilities.str.modifier;
      pushAction({
        id: 'species-action-hammering-horns',
        name: 'Hammering Horns',
        sourceLabel,
        actionType: 'Bonus Action',
        saveDc,
        saveAbility: 'STR',
        damageOrEffect: 'Push 10 ft.',
        rangeOrArea: '5 ft.',
        summary: `After hitting with a melee attack, attempt to shove the target up to 10 ft. away (STR DC ${saveDc}).`,
      });
      continue;
    }
    if (tLower === 'charge' && raceNameLower.includes('centaur')) {
      handledTraitNames.add(tLower);
      const ab = pickNaturalWeaponAbility();
      const mod = abilities[ab].modifier;
      pushAction({
        id: 'species-action-centaur-charge',
        name: 'Charge (Hooves)',
        sourceLabel,
        actionType: 'Bonus Action',
        attackBonus: proficiencyBonus + mod,
        abilityUsed: ab,
        damageOrEffect: formatModDamage(bestNaturalDie(raceSourceUpper === 'MPMM' ? '1d6' : '1d4'), mod, 'Bludgeoning'),
        rangeOrArea: '5 ft.',
        summary: 'After moving 30 ft. straight toward a target and hitting with a melee weapon, make one Hooves attack as a Bonus Action.',
      });
      continue;
    }

    // Hobgoblin — Fey Gift / Saving Face
    if (tLower === 'fey gift') {
      handledTraitNames.add(tLower);
      const resId = 'species-fey-gift';
      pushResource(makeResource(resId, 'Fey Gift (Help)', sourceLabel, proficiencyBonus, 'long', expendedResources));
      pushAction({
        id: 'species-action-fey-gift',
        name: 'Fey Gift (Help)',
        sourceLabel,
        actionType: 'Bonus Action',
        damageOrEffect: 'Bonus Action Help',
        resourceId: resId,
        usesLabel: `${proficiencyBonus}/LR`,
        summary: 'Use the Help action as a Bonus Action (Lv 3+: add Hospitality, Passage, or Spite bonus).',
      });
      continue;
    }
  }

  // 5. Generic Fallback Parser for any remaining official/setting species traits
  //    (AAG, ERLW, MOT, GGR, LFL, RHW, etc.) that explicitly specify an Action, Bonus Action, or Reaction
  for (const trait of mergedTraits) {
    const tName = trait.name.trim();
    const tLower = tName.toLowerCase();
    if (handledTraitNames.has(tLower)) continue;
    // Skip pure spellcasting/ancestry/darkvision/language/proficiency descriptions
    if (
      /^(darkvision|trance|fey ancestry|keen senses|powerful build|magic resistance|creature type|draconic ancestry|chromatic ancestry|gem ancestry|metallic ancestry|giant ancestry|elven lineage|fiendish legacy|damage resistance|celestial resistance|draconic resistance|natural armor|hold breath|swim speed|flight|spider climb|amphibious|sunlight sensitivity|innate spellcasting|spells of the mark|light bearer)/i.test(
        tName
      )
    ) {
      continue;
    }

    const desc = trait.description?.trim() ?? '';
    if (!desc) continue;

    let actionType: ComputedSpeciesAction['actionType'] | null = null;
    if (/\b(?:as a bonus action|use a bonus action|take a bonus action|with a bonus action)\b/i.test(desc)) {
      actionType = 'Bonus Action';
    } else if (/\b(?:as a reaction|use your reaction|as your reaction|take a reaction)\b/i.test(desc)) {
      actionType = 'Reaction';
    } else if (/\b(?:as an action|as a magic action|use your action|take an action|take a magic action)\b/i.test(desc)) {
      actionType = 'Action';
    }
    if (!actionType) continue;

    // Require a combat/mechanical signal (Save DC, damage/healing dice, teleport, AC/temp HP, advantage, etc.)
    const hasSaveDc = /dc\s+equals\s+8\s*\+|saving throw/i.test(desc);
    const diceMatch = desc.match(/\b(\d+d\d+(?:\s*\+\s*\d+)?)\s*(acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder|temporary hit points|hit points)?/i);
    const hasCombatEffect =
      hasSaveDc ||
      Boolean(diceMatch) ||
      /\b(teleport|temporary hit points|advantage|disadvantage|frightened|charmed|prone|stunned|incapacitated|invisible|push|shove|grapple|attack roll|dash|disengage|hide|resistance|immunity)\b/i.test(
        desc
      );
    if (!hasCombatEffect) continue;

    // Auto-calculate Save DC if formula is described ("8 + your proficiency bonus + your [Ability] modifier")
    let saveDc: number | undefined;
    let saveAbility: string | undefined;
    const dcFormulaMatch = desc.match(
      /8\s*\+\s*(?:your\s+)?proficiency bonus\s*\+\s*(?:your\s+)?(strength|dexterity|constitution|intelligence|wisdom|charisma)\s+modifier/i
    );
    if (dcFormulaMatch) {
      const abKey = ABILITY_NAME_TO_KEY[dcFormulaMatch[1].toLowerCase()];
      if (abKey) saveDc = 8 + proficiencyBonus + abilities[abKey].modifier;
    }
    const targetSaveMatch = desc.match(
      /\b(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)\s+saving throw/i
    );
    if (targetSaveMatch) {
      const abKey = ABILITY_NAME_TO_KEY[targetSaveMatch[1].toLowerCase()];
      if (abKey) saveAbility = ABILITY_SHORT_UPPER[abKey];
    }

    // Detect limited uses
    let resourceId: string | undefined;
    let usesLabel: string | undefined;
    const hasPbUses = /number of times equal to your proficiency bonus/i.test(desc);
    const hasOnceRest = /once (?:per|with this trait).*?(short or long rest|long rest|short rest)|finish a (short or long rest|long rest|short rest)/i.test(
      desc
    );
    if (hasPbUses || hasOnceRest) {
      const maxUses = hasPbUses ? proficiencyBonus : 1;
      const recharge: ComputedResource['recharge'] = /short or long rest|short rest/i.test(desc)
        ? 'short'
        : 'long';
      resourceId = `species-${tLower.replace(/[^a-z0-9]+/g, '-')}`;
      usesLabel = formatUsesLabel(maxUses, recharge);
      pushResource(makeResource(resourceId, tName, sourceLabel, maxUses, recharge, expendedResources));
    }

    const damageOrEffect = diceMatch
      ? `${diceMatch[1]}${diceMatch[2] ? ` ${diceMatch[2]}` : ''}`
      : undefined;
    const rangeMatch = desc.match(/\bwithin\s+(\d+\s*feet|\d+\s*ft\.?)/i);

    const firstSentence = desc.split(/(?<=[.!?])\s+/)[0] ?? desc;
    const summary = firstSentence.length > 160 ? `${firstSentence.slice(0, 157)}…` : firstSentence;

    pushAction({
      id: `species-action-generic-${tLower.replace(/[^a-z0-9]+/g, '-')}`,
      name: tName,
      sourceLabel,
      actionType,
      ...(saveDc !== undefined ? { saveDc, saveAbility } : {}),
      ...(damageOrEffect ? { damageOrEffect } : {}),
      ...(rangeMatch ? { rangeOrArea: rangeMatch[1].replace(/feet/i, 'ft.') } : {}),
      ...(resourceId ? { resourceId, usesLabel } : {}),
      summary,
    });
  }

  return { speciesActions: actions, speciesResources: resources };
}
