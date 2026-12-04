import type { AbilityKey, Ruleset } from '../types/compendium';
import type { ActiveMechanicNote } from '../types/character';
import { formatSigned } from './constants';

export interface MechanicsContext {
  ruleset: Ruleset;
  level: number;
  proficiencyBonus: number;
  className: string;
  abilities: Record<AbilityKey, { total: number; modifier: number }>;
  armorCategory: 'none' | 'light' | 'medium' | 'heavy';
  hasShield: boolean;
}

export interface MechanicsAccumulator {
  /** Candidate base AC formulas; engine selects the highest applicable */
  acFormulas: Array<{ ac: number; label: string; allowShield: boolean }>;
  /** Additive AC bonuses (e.g. Defense Fighting Style) */
  acBonuses: Array<{ bonus: number; label: string }>;
  /** Additive Max HP bonuses (e.g. Tough, Draconic Resilience) */
  hpBonuses: Array<{ bonus: number; label: string }>;
  /** Additive Initiative bonuses (e.g. Alert, Jack of All Trades) */
  initiativeBonuses: Array<{ bonus: number; label: string }>;
  /** Additive Walking Speed bonuses (e.g. Fast Movement, Unarmored Movement) */
  speedBonuses: Array<{ bonus: number; label: string }>;
  /** Additive bonuses to all saving throws (e.g. Aura of Protection) */
  allSavesBonuses: Array<{ bonus: number; label: string }>;
  /** Bonuses applied to non-proficient skill checks (e.g. Jack of All Trades, Remarkable Athlete) */
  nonProficientSkillBonuses: Array<{
    bonus: number;
    label: string;
    abilities?: AbilityKey[];
  }>;
  /** Additive bonuses to Passive Perception (e.g. 2014 Observant) */
  passivePerceptionBonuses: Array<{ bonus: number; label: string }>;
  /** Human-readable summary of each active mechanical hook */
  activeNotes: ActiveMechanicNote[];
}

export type MechanicsOverlayHandler = (
  ctx: MechanicsContext,
  acc: MechanicsAccumulator
) => void;

/**
 * Strip common trailing 5etools source suffixes (`-phb`, `-xphb`, `-tce`, `-xge`, etc.)
 * so overlays match both curated starter IDs and full 5etools-ingested IDs.
 */
export function normalizeOverlayFeatureId(rawId: string): string {
  return rawId
    .toLowerCase()
    .replace(/-(x?phb|x?dmg|tce|xge|scag|ftd|mpmm|erlw|vgm|mtf|srd|srd52)$/i, '');
}

/**
 * Modular registry mapping normalized feature/feat/optional-feature IDs
 * to pure, deterministic calculation modifiers.
 */
export const MECHANICS_OVERLAY: Record<string, MechanicsOverlayHandler> = {
  'unarmored-defense': (ctx, acc) => {
    const isMonk = ctx.className.toLowerCase() === 'monk';
    if (isMonk) {
      MECHANICS_OVERLAY['unarmored-defense-monk'](ctx, acc);
      return;
    }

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
        featureId: 'unarmored-defense',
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

  tough: (ctx, acc) => {
    const bonus = ctx.level * 2;
    acc.hpBonuses.push({ bonus, label: `Tough (+2 × Lv ${ctx.level})` });
    acc.activeNotes.push({
      featureId: 'tough',
      label: 'Tough',
      effect: `+${bonus} Max HP (+2 per level)`,
    });
  },

  'draconic-resilience': (ctx, acc) => {
    const hpBonus = ctx.level;
    acc.hpBonuses.push({ bonus: hpBonus, label: `Draconic Resilience (+1 × Lv ${ctx.level})` });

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
        effect: `Unarmored base AC 13 + DEX (${ac})`,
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

    // In 2014 rules, Initiative is an ability check and receives Jack of All Trades;
    // in 2024 rules, Jack of All Trades applies strictly to Skill Proficiencies.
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
      const bonus =
        ctx.level >= 18 ? 30 : ctx.level >= 14 ? 25 : ctx.level >= 10 ? 20 : ctx.level >= 6 ? 15 : 10;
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
    activeNotes: [],
  };
}

/** Run every registered mechanics overlay matching the character's active feature/feat/style IDs */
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
