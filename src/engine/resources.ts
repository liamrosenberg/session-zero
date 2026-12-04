import type {
  AbilityKey,
  CompendiumClass,
  CompendiumSubclass,
  Ruleset,
} from '../types/compendium';
import type {
  ComputedAbility,
  ComputedHitDiePool,
  ComputedResource,
} from '../types/character';

export interface ResourceClassEntry {
  cls: CompendiumClass;
  subclass: CompendiumSubclass | null;
  level: number;
}

/**
 * Pure, deterministic class & subclass resource pool calculator.
 * Computes limited-use pools (Rage, Action Surge, Second Wind, Focus/Ki, Sorcery Points,
 * Bardic Inspiration, Channel Divinity, Lay on Hands, Wild Shape, Arcane Recovery, etc.)
 * with exact 2014 vs 2024 scaling and recharge rules.
 */
export function computeClassResources(
  resolvedClasses: ResourceClassEntry[],
  abilities: Record<AbilityKey, ComputedAbility>,
  ruleset: Ruleset,
  expendedResources: Record<string, number>
): ComputedResource[] {
  const resources: ComputedResource[] = [];

  const push = (spec: {
    id: string;
    name: string;
    sourceLabel: string;
    max: number;
    recharge: ComputedResource['recharge'];
    note?: string;
    useCounter?: boolean;
    unlimited?: boolean;
  }) => {
    const expended = spec.unlimited
      ? 0
      : Math.max(0, Math.min(spec.max, Math.floor(expendedResources[spec.id] ?? 0)));
    resources.push({
      ...spec,
      expended,
      remaining: spec.unlimited ? spec.max : Math.max(0, spec.max - expended),
      useCounter: spec.useCounter ?? spec.max > 10,
    });
  };

  for (const { cls, subclass, level } of resolvedClasses) {
    const className = cls.name.toLowerCase();
    const subName = (subclass?.shortName ?? subclass?.name ?? '').toLowerCase();

    // 1. Barbarian
    if (className === 'barbarian') {
      const rageMax =
        level >= 20 ? 99 : level >= 17 ? 6 : level >= 12 ? 5 : level >= 6 ? 4 : level >= 3 ? 3 : 2;
      const rageDmg = level >= 16 ? 4 : level >= 9 ? 3 : 2;
      push({
        id: 'barbarian-rage',
        name: 'Rage',
        sourceLabel: `Barbarian Lv ${level}`,
        max: rageMax,
        recharge: ruleset === '2024' ? 'short-1-long-all' : 'long',
        note: `+${rageDmg} Rage Damage`,
        unlimited: ruleset === '2014' && level >= 20,
      });
    }

    // 2. Fighter
    if (className === 'fighter') {
      const swMax =
        ruleset === '2024' ? (level >= 10 ? 4 : level >= 4 ? 3 : 2) : 1;
      push({
        id: 'fighter-second-wind',
        name: 'Second Wind',
        sourceLabel: `Fighter Lv ${level}`,
        max: swMax,
        recharge: ruleset === '2024' ? 'short-1-long-all' : 'short',
        note: `1d10 + ${level} HP`,
      });

      if (level >= 2) {
        push({
          id: 'fighter-action-surge',
          name: 'Action Surge',
          sourceLabel: `Fighter Lv ${level}`,
          max: level >= 17 ? 2 : 1,
          recharge: 'short',
        });
      }

      if (level >= 9) {
        push({
          id: 'fighter-indomitable',
          name: 'Indomitable',
          sourceLabel: `Fighter Lv ${level}`,
          max: level >= 17 ? 3 : level >= 13 ? 2 : 1,
          recharge: 'long',
        });
      }

      if (subName.includes('battle master') && level >= 3) {
        const supDice = level >= 15 ? 6 : level >= 7 ? 5 : 4;
        const supDie = level >= 18 ? 'd12' : level >= 10 ? 'd10' : 'd8';
        push({
          id: 'fighter-superiority-dice',
          name: 'Superiority Dice',
          sourceLabel: 'Battle Master',
          max: supDice,
          recharge: 'short',
          note: supDie,
        });
      }
    }

    // 3. Monk
    if (className === 'monk' && level >= 2) {
      const maDie =
        ruleset === '2024'
          ? level >= 17
            ? 'd12'
            : level >= 11
              ? 'd10'
              : level >= 5
                ? 'd8'
                : 'd6'
          : level >= 17
            ? 'd10'
            : level >= 11
              ? 'd8'
              : level >= 5
                ? 'd6'
                : 'd4';
      push({
        id: 'monk-focus-points',
        name: ruleset === '2024' ? 'Focus Points' : 'Ki Points',
        sourceLabel: `Monk Lv ${level}`,
        max: level,
        recharge: 'short',
        note: `Martial Arts ${maDie}`,
      });
    }

    // 4. Sorcerer
    if (className === 'sorcerer') {
      if (ruleset === '2024') {
        push({
          id: 'sorcerer-innate-sorcery',
          name: 'Innate Sorcery',
          sourceLabel: 'Sorcerer (2024)',
          max: 2,
          recharge: 'long',
          note: '+1 Spell DC & Adv. on spell attacks',
        });
      }
      if (level >= 2) {
        push({
          id: 'sorcerer-sorcery-points',
          name: 'Sorcery Points',
          sourceLabel: `Sorcerer Lv ${level}`,
          max: level,
          recharge: 'long',
        });
      }
    }

    // 5. Bard
    if (className === 'bard') {
      const biDie = level >= 15 ? 'd12' : level >= 10 ? 'd10' : level >= 5 ? 'd8' : 'd6';
      push({
        id: 'bard-inspiration',
        name: 'Bardic Inspiration',
        sourceLabel: `Bard Lv ${level}`,
        max: Math.max(1, abilities.cha.modifier),
        recharge: level >= 5 ? 'short' : 'long',
        note: biDie,
      });
    }

    // 6. Cleric
    if (className === 'cleric' && level >= 2) {
      const cdMax =
        ruleset === '2024'
          ? level >= 6
            ? 3
            : 2
          : level >= 18
            ? 3
            : level >= 6
              ? 2
              : 1;
      push({
        id: 'cleric-channel-divinity',
        name: 'Channel Divinity',
        sourceLabel: `Cleric Lv ${level}`,
        max: cdMax,
        recharge: ruleset === '2024' ? 'short-1-long-all' : 'short',
      });
    }

    // 7. Paladin
    if (className === 'paladin') {
      push({
        id: 'paladin-lay-on-hands',
        name: 'Lay on Hands',
        sourceLabel: `Paladin Lv ${level}`,
        max: level * 5,
        recharge: 'long',
        note: 'HP pool',
        useCounter: true,
      });

      if (level >= 3) {
        const cdMax = ruleset === '2024' ? (level >= 11 ? 3 : 2) : 1;
        push({
          id: 'paladin-channel-divinity',
          name: 'Channel Divinity',
          sourceLabel: `Paladin Lv ${level}`,
          max: cdMax,
          recharge: ruleset === '2024' ? 'short-1-long-all' : 'short',
        });
      }
    }

    // 8. Druid
    if (className === 'druid' && level >= 2) {
      const wsMax =
        ruleset === '2024' ? (level >= 17 ? 4 : level >= 6 ? 3 : 2) : 2;
      push({
        id: 'druid-wild-shape',
        name: 'Wild Shape',
        sourceLabel: `Druid Lv ${level}`,
        max: wsMax,
        recharge: ruleset === '2024' ? 'short-1-long-all' : 'short',
        unlimited: ruleset === '2014' && level >= 20,
      });
    }

    // 9. Wizard
    if (className === 'wizard') {
      push({
        id: 'wizard-arcane-recovery',
        name: 'Arcane Recovery',
        sourceLabel: `Wizard Lv ${level}`,
        max: 1,
        recharge: 'long',
        note: `Up to ${Math.ceil(level / 2)} slot lv`,
      });
    }

    // 10. Warlock
    if (className === 'warlock') {
      if (ruleset === '2024' && level >= 2) {
        push({
          id: 'warlock-magical-cunning',
          name: 'Magical Cunning',
          sourceLabel: 'Warlock (2024)',
          max: 1,
          recharge: 'long',
          note: 'Recover half Pact slots',
        });
      }
      if (level >= 11) {
        const arcanumLevels = [11, 13, 15, 17].filter((req) => level >= req).length;
        push({
          id: 'warlock-mystic-arcanum',
          name: 'Mystic Arcanum',
          sourceLabel: `Warlock Lv ${level}`,
          max: arcanumLevels,
          recharge: 'long',
          note: '1/LR per Arcanum',
        });
      }
    }

    // 11. Ranger (2024 Favored Enemy free Hunter's Mark casts)
    if (className === 'ranger' && ruleset === '2024') {
      const hmUses =
        level >= 17 ? 6 : level >= 13 ? 5 : level >= 9 ? 4 : level >= 5 ? 3 : 2;
      push({
        id: 'ranger-favored-enemy',
        name: "Favored Enemy (Hunter's Mark)",
        sourceLabel: `Ranger Lv ${level}`,
        max: hmUses,
        recharge: 'long',
      });
    }
  }

  return resources;
}

/**
 * Compute updated `expendedHitDice` after a Long Rest:
 * - 2024 rules: recovers ALL spent Hit Dice.
 * - 2014 rules: recovers half total Hit Dice (rounded down, minimum 1), prioritizing largest dice first.
 */
export function computeHitDiceAfterLongRest(
  pools: ComputedHitDiePool[],
  ruleset: Ruleset
): Record<string, number> {
  if (ruleset === '2024') return {};

  const totalDice = pools.reduce((sum, p) => sum + p.total, 0);
  let toRecover = Math.max(1, Math.floor(totalDice / 2));

  // Pools are sorted largest die -> smallest die
  const sorted = [...pools].sort((a, b) => b.faces - a.faces);
  const nextExpended: Record<string, number> = {};

  for (const pool of sorted) {
    const recoveredHere = Math.min(pool.expended, toRecover);
    const remainingExpended = pool.expended - recoveredHere;
    toRecover -= recoveredHere;
    if (remainingExpended > 0) {
      nextExpended[pool.die] = remainingExpended;
    }
  }

  return nextExpended;
}
