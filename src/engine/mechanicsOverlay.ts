import type { AbilityKey, InnateSpellGrant, Ruleset } from '../types/compendium';
import type { ActiveMechanicNote, ArmorProficiencyFlags } from '../types/character';
import { formatSigned } from './constants';

export interface MechanicsContext {
  ruleset: Ruleset;
  totalLevel: number;
  classLevels: Record<string, number>;
  proficiencyBonus: number;
  abilities: Record<AbilityKey, { total: number; modifier: number }>;
  armorCategory: 'none' | 'light' | 'medium' | 'heavy';
  hasShield: boolean;
}

export interface MechanicsAccumulator {
  acFormulas: Array<{ ac: number; label: string; allowShield: boolean }>;
  acBonuses: Array<{ bonus: number; label: string }>;
  hpBonuses: Array<{ bonus: number; label: string }>;
  initiativeBonuses: Array<{ bonus: number; label: string }>;
  speedBonuses: Array<{ bonus: number; label: string }>;
  allSavesBonuses: Array<{ bonus: number; label: string }>;
  nonProficientSkillBonuses: Array<{
    bonus: number;
    label: string;
    abilities?: AbilityKey[];
  }>;
  passivePerceptionBonuses: Array<{ bonus: number; label: string }>;
  armorProficiencyGrants: Partial<ArmorProficiencyFlags>;
  rangedAttackBonus: number;
  duelingDamageBonus: number;
  activeNotes: ActiveMechanicNote[];
}

export type MechanicsOverlayHandler = (
  ctx: MechanicsContext,
  acc: MechanicsAccumulator
) => void;

/**
 * Fallback innate spells for prose-only Eldritch Invocations when `additionalSpells`
 * is missing from an entry in optionalfeatures.json.
 */
export const INVOCATION_SPELL_FALLBACKS: Record<string, InnateSpellGrant[]> = {
  'armor-of-shadows': [{ spellName: 'Mage Armor', unlockLevel: 1, usage: 'At-will' }],
  'mask-of-many-faces': [{ spellName: 'Disguise Self', unlockLevel: 1, usage: 'At-will' }],
  'misty-visions': [{ spellName: 'Silent Image', unlockLevel: 1, usage: 'At-will' }],
  'beast-speech': [{ spellName: 'Speak with Animals', unlockLevel: 1, usage: 'At-will' }],
  'eldritch-sight': [{ spellName: 'Detect Magic', unlockLevel: 1, usage: 'At-will' }],
  'fiendish-vigor': [{ spellName: 'False Life', unlockLevel: 1, usage: 'At-will' }],
  'ascendant-step': [{ spellName: 'Levitate', unlockLevel: 1, usage: 'At-will' }],
  'otherworldly-leap': [{ spellName: 'Jump', unlockLevel: 1, usage: 'At-will' }],
  'whispers-of-the-grave': [{ spellName: 'Speak with Dead', unlockLevel: 1, usage: 'At-will' }],
  'master-of-myriad-forms': [{ spellName: 'Alter Self', unlockLevel: 1, usage: 'At-will' }],
  'visions-of-distant-realms': [{ spellName: 'Arcane Eye', unlockLevel: 1, usage: 'At-will' }],
  'shroud-of-shadow': [{ spellName: 'Invisibility', unlockLevel: 1, usage: 'At-will' }],
  'chains-of-carceri': [{ spellName: 'Hold Monster', unlockLevel: 1, usage: 'At-will (1/target/LR)' }],
  'thief-of-five-fates': [{ spellName: 'Bane', unlockLevel: 1, usage: '1/Long Rest' }],
  'mire-the-mind': [{ spellName: 'Slow', unlockLevel: 1, usage: '1/Long Rest' }],
  'dreadful-word': [{ spellName: 'Confusion', unlockLevel: 1, usage: '1/Long Rest' }],
  'bewitching-whispers': [{ spellName: 'Compulsion', unlockLevel: 1, usage: '1/Long Rest' }],
  'sculptor-of-flesh': [{ spellName: 'Polymorph', unlockLevel: 1, usage: '1/Long Rest' }],
  'sign-of-ill-omen': [{ spellName: 'Bestow Curse', unlockLevel: 1, usage: '1/Long Rest' }],
  'minions-of-chaos': [{ spellName: 'Conjure Elemental', unlockLevel: 1, usage: '1/Long Rest' }],
  'gift-of-the-depths': [{ spellName: 'Water Breathing', unlockLevel: 1, usage: '1/Long Rest' }],
};

/**
 * Normalize a raw feature/feat/style ID or display name to match a registered key in MECHANICS_OVERLAY.
 * Handles arbitrary 5etools source suffixes (`-phb`, `-xphb`, `-tce`, `-frhof`, etc.) and punctuation.
 */
export function normalizeOverlayFeatureId(rawId: string): string {
  const slug = rawId
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (MECHANICS_OVERLAY && slug in MECHANICS_OVERLAY) return slug;

  const strippedKnown = slug.replace(
    /-(x?phb|x?dmg|tce|xge|scag|ftd|mpmm|erlw|vgm|mtf|frhof|fraif|efa|au|rhw|srd|srd52)$/i,
    ''
  );
  if (MECHANICS_OVERLAY && strippedKnown in MECHANICS_OVERLAY) return strippedKnown;

  // Generic fallback: strip final hyphenated source token if the base matches a registered overlay
  const lastDash = slug.lastIndexOf('-');
  if (lastDash > 0) {
    const base = slug.slice(0, lastDash);
    if (MECHANICS_OVERLAY && base in MECHANICS_OVERLAY) return base;
  }

  return strippedKnown;
}

export const MECHANICS_OVERLAY: Record<string, MechanicsOverlayHandler> = {
  'unarmored-defense': (ctx, acc) => {
    if (ctx.classLevels['barbarian']) {
      MECHANICS_OVERLAY['unarmored-defense-barbarian'](ctx, acc);
    }
    if (ctx.classLevels['monk']) {
      MECHANICS_OVERLAY['unarmored-defense-monk'](ctx, acc);
    }
    if (!ctx.classLevels['barbarian'] && !ctx.classLevels['monk']) {
      MECHANICS_OVERLAY['unarmored-defense-barbarian'](ctx, acc);
    }
  },

  'unarmored-defense-barbarian': (ctx, acc) => {
    if (ctx.armorCategory === 'none') {
      const dex = ctx.abilities.dex.modifier;
      const con = ctx.abilities.con.modifier;
      const ac = 10 + dex + con;
      acc.acFormulas.push({
        ac,
        label: `Unarmored Defense (10 + DEX ${formatSigned(dex)} + CON ${formatSigned(con)})`,
        allowShield: true,
      });
      acc.activeNotes.push({
        featureId: 'unarmored-defense-barbarian',
        label: 'Unarmored Defense (Barbarian)',
        effect: `Base AC 10 + DEX + CON (${ac}, shield allowed)`,
      });
    }
  },

  'unarmored-defense-monk': (ctx, acc) => {
    if (ctx.armorCategory === 'none' && !ctx.hasShield) {
      const dex = ctx.abilities.dex.modifier;
      const wis = ctx.abilities.wis.modifier;
      const ac = 10 + dex + wis;
      acc.acFormulas.push({
        ac,
        label: `Unarmored Defense (10 + DEX ${formatSigned(dex)} + WIS ${formatSigned(wis)})`,
        allowShield: false,
      });
      acc.activeNotes.push({
        featureId: 'unarmored-defense-monk',
        label: 'Unarmored Defense (Monk)',
        effect: `Base AC 10 + DEX + WIS (${ac}, no armor or shield)`,
      });
    }
  },

  defense: (ctx, acc) => {
    if (ctx.armorCategory !== 'none') {
      acc.acBonuses.push({ bonus: 1, label: 'Defense Fighting Style' });
      acc.activeNotes.push({
        featureId: 'defense',
        label: 'Defense Fighting Style',
        effect: '+1 AC while wearing armor',
      });
    }
  },

  archery: (_ctx, acc) => {
    acc.rangedAttackBonus += 2;
    acc.activeNotes.push({
      featureId: 'archery',
      label: 'Archery Fighting Style',
      effect: '+2 bonus to ranged weapon attack rolls',
    });
  },

  dueling: (_ctx, acc) => {
    acc.duelingDamageBonus += 2;
    acc.activeNotes.push({
      featureId: 'dueling',
      label: 'Dueling Fighting Style',
      effect: '+2 damage with a one-handed melee weapon',
    });
  },

  tough: (ctx, acc) => {
    const bonus = ctx.totalLevel * 2;
    acc.hpBonuses.push({ bonus, label: `Tough (+2 × Lv ${ctx.totalLevel})` });
    acc.activeNotes.push({
      featureId: 'tough',
      label: 'Tough',
      effect: `+${bonus} Max HP (+2 per level)`,
    });
  },

  'dwarven-toughness': (ctx, acc) => {
    const bonus = ctx.totalLevel;
    acc.hpBonuses.push({ bonus, label: `Dwarven Toughness (+1 × Lv ${ctx.totalLevel})` });
    acc.activeNotes.push({
      featureId: 'dwarven-toughness',
      label: 'Dwarven Toughness',
      effect: `+${bonus} Max HP (+1 per level)`,
    });
  },

  'draconic-resilience': (ctx, acc) => {
    const sorcLevel = ctx.classLevels['sorcerer'] ?? ctx.totalLevel;
    const hpBonus = sorcLevel;
    acc.hpBonuses.push({ bonus: hpBonus, label: `Draconic Resilience (+1 × Sorcerer ${sorcLevel})` });

    if (ctx.armorCategory === 'none') {
      const dex = ctx.abilities.dex.modifier;
      if (ctx.ruleset === '2024') {
        const cha = ctx.abilities.cha.modifier;
        const ac = 10 + dex + cha;
        acc.acFormulas.push({
          ac,
          label: `Draconic Resilience (10 + DEX ${formatSigned(dex)} + CHA ${formatSigned(cha)})`,
          allowShield: true,
        });
        acc.activeNotes.push({
          featureId: 'draconic-resilience',
          label: 'Draconic Resilience (2024)',
          effect: `+${hpBonus} Max HP; unarmored base AC 10 + DEX + CHA (${ac})`,
        });
      } else {
        const ac = 13 + dex;
        acc.acFormulas.push({
          ac,
          label: `Draconic Resilience (13 + DEX ${formatSigned(dex)})`,
          allowShield: true,
        });
        acc.activeNotes.push({
          featureId: 'draconic-resilience',
          label: 'Draconic Resilience (2014)',
          effect: `+${hpBonus} Max HP; unarmored base AC 13 + DEX (${ac})`,
        });
      }
    } else {
      acc.activeNotes.push({
        featureId: 'draconic-resilience',
        label: 'Draconic Resilience',
        effect: `+${hpBonus} Max HP`,
      });
    }
  },

  'armor-of-shadows': (ctx, acc) => {
    if (ctx.armorCategory === 'none') {
      const dex = ctx.abilities.dex.modifier;
      const ac = 13 + dex;
      acc.acFormulas.push({
        ac,
        label: `Armor of Shadows (13 + DEX ${formatSigned(dex)})`,
        allowShield: true,
      });
      acc.activeNotes.push({
        featureId: 'armor-of-shadows',
        label: 'Armor of Shadows',
        effect: `Unarmored base AC 13 + DEX (${ac}) via at-will Mage Armor`,
      });
    }
  },

  'jack-of-all-trades': (ctx, acc) => {
    const halfPb = Math.floor(ctx.proficiencyBonus / 2);
    if (halfPb <= 0) return;

    acc.nonProficientSkillBonuses.push({
      bonus: halfPb,
      label: 'Jack of All Trades',
    });

    if (ctx.ruleset === '2014') {
      acc.initiativeBonuses.push({ bonus: halfPb, label: 'Jack of All Trades' });
      acc.activeNotes.push({
        featureId: 'jack-of-all-trades',
        label: 'Jack of All Trades (2014)',
        effect: `+${halfPb} to non-proficient skills and Initiative`,
      });
    } else {
      acc.activeNotes.push({
        featureId: 'jack-of-all-trades',
        label: 'Jack of All Trades (2024)',
        effect: `+${halfPb} to non-proficient skill checks`,
      });
    }
  },

  alert: (ctx, acc) => {
    const bonus = ctx.ruleset === '2024' ? ctx.proficiencyBonus : 5;
    acc.initiativeBonuses.push({
      bonus,
      label: ctx.ruleset === '2024' ? 'Alert (+PB)' : 'Alert (+5)',
    });
    acc.activeNotes.push({
      featureId: 'alert',
      label: `Alert (${ctx.ruleset})`,
      effect: `+${bonus} to Initiative`,
    });
  },

  'fast-movement': (ctx, acc) => {
    if (ctx.armorCategory !== 'heavy') {
      acc.speedBonuses.push({ bonus: 10, label: 'Fast Movement' });
      acc.activeNotes.push({
        featureId: 'fast-movement',
        label: 'Fast Movement',
        effect: '+10 ft speed (not wearing heavy armor)',
      });
    }
  },

  'unarmored-movement': (ctx, acc) => {
    if (ctx.armorCategory === 'none' && !ctx.hasShield) {
      const monkLv = ctx.classLevels['monk'] ?? ctx.totalLevel;
      const bonus =
        monkLv >= 18 ? 30 : monkLv >= 14 ? 25 : monkLv >= 10 ? 20 : monkLv >= 6 ? 15 : 10;
      acc.speedBonuses.push({ bonus, label: 'Unarmored Movement' });
      acc.activeNotes.push({
        featureId: 'unarmored-movement',
        label: 'Unarmored Movement',
        effect: `+${bonus} ft speed while unarmored`,
      });
    }
  },

  'aura-of-protection': (ctx, acc) => {
    const bonus = Math.max(1, ctx.abilities.cha.modifier);
    acc.allSavesBonuses.push({ bonus, label: 'Aura of Protection' });
    acc.activeNotes.push({
      featureId: 'aura-of-protection',
      label: 'Aura of Protection',
      effect: `+${bonus} to all saving throws (CHA mod, min +1)`,
    });
  },

  'remarkable-athlete': (ctx, acc) => {
    if (ctx.ruleset === '2014') {
      const bonus = Math.ceil(ctx.proficiencyBonus / 2);
      acc.nonProficientSkillBonuses.push({
        bonus,
        label: 'Remarkable Athlete',
        abilities: ['str', 'dex', 'con'],
      });
      acc.initiativeBonuses.push({ bonus, label: 'Remarkable Athlete' });
      acc.activeNotes.push({
        featureId: 'remarkable-athlete',
        label: 'Remarkable Athlete (2014)',
        effect: `+${bonus} to non-proficient STR/DEX/CON checks & Initiative`,
      });
    } else {
      acc.activeNotes.push({
        featureId: 'remarkable-athlete',
        label: 'Remarkable Athlete (2024)',
        effect: 'Advantage on Initiative rolls and Athletics checks',
      });
    }
  },

  observant: (ctx, acc) => {
    if (ctx.ruleset === '2014') {
      acc.passivePerceptionBonuses.push({ bonus: 5, label: 'Observant' });
      acc.activeNotes.push({
        featureId: 'observant',
        label: 'Observant (2014)',
        effect: '+5 to Passive Perception',
      });
    }
  },

  'fighting-style-defense': (ctx, acc) => MECHANICS_OVERLAY.defense(ctx, acc),
  'fighting-style-archery': (ctx, acc) => MECHANICS_OVERLAY.archery(ctx, acc),
  'fighting-style-dueling': (ctx, acc) => MECHANICS_OVERLAY.dueling(ctx, acc),

  'lightly-armored': (ctx, acc) => {
    acc.armorProficiencyGrants.light = true;
    if (ctx.ruleset === '2024') acc.armorProficiencyGrants.shield = true;
  },

  'moderately-armored': (ctx, acc) => {
    acc.armorProficiencyGrants.medium = true;
    if (ctx.ruleset === '2014') acc.armorProficiencyGrants.shield = true;
  },

  'heavily-armored': (_ctx, acc) => {
    acc.armorProficiencyGrants.heavy = true;
  },
};

export function createEmptyMechanicsAccumulator(): MechanicsAccumulator {
  return {
    acFormulas: [],
    acBonuses: [],
    hpBonuses: [],
    initiativeBonuses: [],
    speedBonuses: [],
    allSavesBonuses: [],
    nonProficientSkillBonuses: [],
    passivePerceptionBonuses: [],
    armorProficiencyGrants: {},
    rangedAttackBonus: 0,
    duelingDamageBonus: 0,
    activeNotes: [],
  };
}

export function evaluateMechanicsOverlays(
  rawFeatureIds: string[],
  ctx: MechanicsContext
): MechanicsAccumulator {
  const acc = createEmptyMechanicsAccumulator();
  const seenNormalized = new Set<string>();

  for (const rawId of rawFeatureIds) {
    const normalized = normalizeOverlayFeatureId(rawId);
    if (seenNormalized.has(normalized)) continue;
    seenNormalized.add(normalized);

    const handler = MECHANICS_OVERLAY[normalized];
    if (handler) {
      handler(ctx, acc);
    }
  }

  return acc;
}
