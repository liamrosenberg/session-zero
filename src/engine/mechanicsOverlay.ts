import type { AbilityKey, DefenseProfile, InnateSpellGrant, Ruleset } from '../types/compendium';
import type { ActiveMechanicNote, ArmorProficiencyFlags } from '../types/character';
import { formatSigned } from './constants';

export interface MechanicsContext {
  ruleset: Ruleset;
  totalLevel: number;
  classLevels: Record<string, number>;
  /** First class in progression that grants Unarmored Defense (Barbarian vs Monk cannot stack) */
  firstUnarmoredDefenseClass?: 'barbarian' | 'monk' | null;
  /** Active species traits (used to resolve Natural Armor formulas cleanly) */
  speciesTraits?: Array<{ name: string; description: string }>;
  /** Per-class/subclass edition overrides so mixed-edition builds run authentic mechanics */
  championIs2024?: boolean;
  warlockIs2024?: boolean;
  draconicIs2024?: boolean;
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
  /** Half-PB initiative bonuses (Jack of All Trades / Remarkable Athlete) — mutually exclusive, highest applies */
  nonProficientInitiativeBonuses: Array<{ bonus: number; label: string }>;
  speedBonuses: Array<{ bonus: number; label: string }>;
  allSavesBonuses: Array<{ bonus: number; label: string }>;
  nonProficientSkillBonuses: Array<{
    bonus: number;
    label: string;
    abilities?: AbilityKey[];
  }>;
  passivePerceptionBonuses: Array<{ bonus: number; label: string }>;
  passiveInvestigationBonuses: Array<{ bonus: number; label: string }>;
  armorProficiencyGrants: Partial<ArmorProficiencyFlags>;
  rangedAttackBonus: number;
  duelingDamageBonus: number;
  thrownDamageBonus: number;
  twoWeaponFighting: boolean;
  critRange: number;
  unarmedFighting: boolean;
  tavernBrawler: boolean;
  mediumArmorMaster: boolean;
  senses: string[];
  defenses: DefenseProfile;
  activeNotes: ActiveMechanicNote[];
}

export type MechanicsOverlayHandler = (
  ctx: MechanicsContext,
  acc: MechanicsAccumulator
) => void;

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

export function normalizeOverlayFeatureId(rawId: string): string {
  const slug = rawId
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  const canonicalize = (candidate: string): string => {
    // R9: Collapse `fighting-style-*` aliases onto their base fighting style ID
    // before deduplication so `'defense'` and `'fighting-style-defense'` never double-stack.
    if (candidate.startsWith('fighting-style-')) {
      const bare = candidate.slice('fighting-style-'.length);
      if (MECHANICS_OVERLAY && bare in MECHANICS_OVERLAY) return bare;
    }
    return candidate;
  };

  if (MECHANICS_OVERLAY && slug in MECHANICS_OVERLAY) return canonicalize(slug);

  const strippedKnown = slug.replace(
    /-(x?phb|x?dmg|tce|xge|scag|ftd|mpmm|erlw|vgm|mtf|frhof|fraif|efa|au|rhw|srd|srd52)$/i,
    ''
  );
  if (MECHANICS_OVERLAY && strippedKnown in MECHANICS_OVERLAY) return canonicalize(strippedKnown);

  const lastDash = slug.lastIndexOf('-');
  if (lastDash > 0) {
    const base = slug.slice(0, lastDash);
    if (MECHANICS_OVERLAY && base in MECHANICS_OVERLAY) return canonicalize(base);
  }

  return canonicalize(strippedKnown);
}

export const MECHANICS_OVERLAY: Record<string, MechanicsOverlayHandler> = {
  // --- AC & Unarmored Defense ---
  'unarmored-defense': (ctx, acc) => {
    // 5e/5.5e Multiclassing RAW: If you already have Unarmored Defense, you cannot gain it again from another class.
    if (ctx.firstUnarmoredDefenseClass === 'barbarian') {
      MECHANICS_OVERLAY['unarmored-defense-barbarian'](ctx, acc);
      return;
    }
    if (ctx.firstUnarmoredDefenseClass === 'monk') {
      MECHANICS_OVERLAY['unarmored-defense-monk'](ctx, acc);
      return;
    }
    if (ctx.classLevels['barbarian']) {
      MECHANICS_OVERLAY['unarmored-defense-barbarian'](ctx, acc);
    } else if (ctx.classLevels['monk']) {
      MECHANICS_OVERLAY['unarmored-defense-monk'](ctx, acc);
    } else {
      MECHANICS_OVERLAY['unarmored-defense-barbarian'](ctx, acc);
    }
  },

  // --- Species Natural Armor (Tortle, Lizardfolk, Loxodon, Locathah, Autognome, Thri-Kreen, DMG variants) ---
  'natural-armor': (ctx, acc) => {
    const trait = ctx.speciesTraits?.find((t) => t.name.toLowerCase() === 'natural armor');
    const desc = trait?.description ?? '';
    const dex = ctx.abilities.dex.modifier;
    const con = ctx.abilities.con.modifier;

    if (/base\s+(?:armor\s+class|ac)\s+(?:of\s+|is\s+)?17\b/i.test(desc)) {
      // Tortle: flat AC 17 (DEX does not apply; shield allowed; cannot wear armor)
      acc.acFormulas.push({
        ac: 17,
        label: 'Natural Armor (Tortle Shell: 17)',
        allowShield: true,
      });
      acc.activeNotes.push({
        featureId: 'natural-armor',
        label: 'Natural Armor (Shell)',
        effect: 'Base AC 17 (DEX does not apply; shield allowed; cannot wear armor)',
      });
      return;
    }

    const formulaMatch = desc.match(
      /base\s+(?:armor\s+class|ac)\s+(?:of\s+|is\s+)?(\d+)\s*\+\s*(?:your\s+)?(dexterity|constitution)\s+modifier/i
    ) ?? desc.match(/your\s+ac\s+is\s+(\d+)\s*\+\s*(?:your\s+)?(dexterity|constitution)\s+modifier/i);
    if (formulaMatch) {
      const baseNum = Number(formulaMatch[1]);
      const usesCon = formulaMatch[2].toLowerCase() === 'constitution';
      const mod = usesCon ? con : dex;
      const abLabel = usesCon ? 'CON' : 'DEX';
      const ac = baseNum + mod;
      // Traits that explicitly allow using natural armor even if wearing armor with lower AC (Lizardfolk/Loxodon/Locathah)
      const usableOverArmor = /if the armor you wear would leave you with a lower ac/i.test(desc);
      if (ctx.armorCategory === 'none' || usableOverArmor) {
        acc.acFormulas.push({
          ac,
          label: `Natural Armor (${baseNum} + ${abLabel} ${formatSigned(mod)})`,
          allowShield: true,
        });
        acc.activeNotes.push({
          featureId: 'natural-armor',
          label: 'Natural Armor',
          effect: `Base AC ${baseNum} + ${abLabel} (${ac}, shield allowed)`,
        });
      }
      return;
    }

    const flatBonusMatch = desc.match(/\+(\d+)\s+bonus\s+to\s+(?:armor\s+class|ac)/i);
    if (flatBonusMatch) {
      const bonus = Number(flatBonusMatch[1]);
      acc.acBonuses.push({ bonus, label: 'Natural Armor' });
      acc.activeNotes.push({
        featureId: 'natural-armor',
        label: 'Natural Armor',
        effect: `+${bonus} bonus to AC`,
      });
    }
  },

  'armored-casing': (ctx, acc) => {
    if (ctx.armorCategory === 'none') {
      const dex = ctx.abilities.dex.modifier;
      const ac = 13 + dex;
      acc.acFormulas.push({
        ac,
        label: `Armored Casing (13 + DEX ${formatSigned(dex)})`,
        allowShield: true,
      });
      acc.activeNotes.push({
        featureId: 'armored-casing',
        label: 'Armored Casing',
        effect: `Base AC 13 + DEX (${ac}) while unarmored (shield allowed)`,
      });
    }
  },

  'chameleon-carapace': (ctx, acc) => {
    if (ctx.armorCategory === 'none') {
      const dex = ctx.abilities.dex.modifier;
      const ac = 13 + dex;
      acc.acFormulas.push({
        ac,
        label: `Chameleon Carapace (13 + DEX ${formatSigned(dex)})`,
        allowShield: true,
      });
      acc.activeNotes.push({
        featureId: 'chameleon-carapace',
        label: 'Chameleon Carapace',
        effect: `Base AC 13 + DEX (${ac}) while unarmored (shield allowed)`,
      });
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

  // --- Fighting Styles ---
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
      effect: '+2 damage with a one-handed melee weapon (no off-hand weapon)',
    });
  },

  'thrown-weapon-fighting': (_ctx, acc) => {
    acc.thrownDamageBonus += 2;
    acc.activeNotes.push({
      featureId: 'thrown-weapon-fighting',
      label: 'Thrown Weapon Fighting',
      effect: '+2 bonus to damage rolls with Thrown weapons',
    });
  },

  'two-weapon-fighting': (_ctx, acc) => {
    acc.twoWeaponFighting = true;
    acc.activeNotes.push({
      featureId: 'two-weapon-fighting',
      label: 'Two-Weapon Fighting',
      effect: 'Add ability modifier to off-hand Light weapon damage rolls',
    });
  },

  'great-weapon-fighting': (ctx, acc) => {
    acc.activeNotes.push({
      featureId: 'great-weapon-fighting',
      label: 'Great Weapon Fighting',
      effect:
        ctx.ruleset === '2024'
          ? 'Treat 1s and 2s on Two-Handed/Versatile melee damage dice as 3'
          : 'Reroll 1s and 2s on Two-Handed/Versatile melee damage dice',
    });
  },

  interception: (ctx, acc) => {
    acc.activeNotes.push({
      featureId: 'interception',
      label: 'Interception Fighting Style',
      effect: `Reaction: reduce damage to an ally within 5 ft by 1d10 + ${ctx.proficiencyBonus}`,
    });
  },

  protection: (_ctx, acc) => {
    acc.activeNotes.push({
      featureId: 'protection',
      label: 'Protection Fighting Style',
      effect: 'Reaction (Shield): impose Disadvantage on an attack against an ally within 5 ft',
    });
  },

  'blind-fighting': (_ctx, acc) => {
    acc.senses.push('Blindsight 10 ft');
    acc.activeNotes.push({
      featureId: 'blind-fighting',
      label: 'Blind Fighting',
      effect: 'Blindsight 10 ft',
    });
  },

  // --- Eldritch Invocations ---
  'agonizing-blast': (ctx, acc) => {
    const cha = Math.max(0, ctx.abilities.cha.modifier);
    acc.activeNotes.push({
      featureId: 'agonizing-blast',
      label: 'Agonizing Blast',
      effect:
        ctx.ruleset === '2024'
          ? `Add +${cha} (CHA mod) to damage rolls of chosen Warlock cantrip`
          : `Add +${cha} (CHA mod) to Eldritch Blast damage rolls`,
    });
  },

  'repelling-blast': (_ctx, acc) => {
    acc.activeNotes.push({
      featureId: 'repelling-blast',
      label: 'Repelling Blast',
      effect: 'Push Large or smaller targets up to 10 ft straight away on a hit',
    });
  },

  'pact-of-the-blade': (ctx, acc) => {
    const is2024Pact = ctx.warlockIs2024 ?? ctx.ruleset === '2024';
    acc.activeNotes.push({
      featureId: 'pact-of-the-blade',
      label: 'Pact of the Blade',
      effect: is2024Pact
        ? 'Proficient with Pact Weapon; use CHA for Pact Weapon attack & damage rolls'
        : 'Proficient with Pact Weapon (counts as magical for overcoming resistances)',
    });
  },

  'devils-sight': (_ctx, acc) => {
    acc.senses.push("Devil's Sight 120 ft");
    acc.activeNotes.push({
      featureId: 'devils-sight',
      label: "Devil's Sight",
      effect: 'See normally in magical and nonmagical darkness out to 120 ft',
    });
  },

  'eldritch-mind': (_ctx, acc) => {
    acc.activeNotes.push({
      featureId: 'eldritch-mind',
      label: 'Eldritch Mind',
      effect: 'Advantage on CON saving throws to maintain Concentration',
    });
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

  // --- HP, Sorcerer, Defenses & General Features ---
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

  'dwarven-resilience': (_ctx, acc) => {
    acc.defenses.resistances.push('Poison');
  },

  'draconic-resilience': (ctx, acc) => {
    const sorcLevel = ctx.classLevels['sorcerer'] ?? ctx.totalLevel;
    const hpBonus = sorcLevel;
    acc.hpBonuses.push({ bonus: hpBonus, label: `Draconic Resilience (+1 × Sorcerer ${sorcLevel})` });

    if (ctx.armorCategory === 'none') {
      const dex = ctx.abilities.dex.modifier;
      const is2024Draconic = ctx.draconicIs2024 ?? ctx.ruleset === '2024';
      if (is2024Draconic) {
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

  'elemental-affinity': (_ctx, acc) => {
    acc.defenses.resistances.push('Draconic Element');
    acc.activeNotes.push({
      featureId: 'elemental-affinity',
      label: 'Elemental Affinity',
      effect: 'Resistance to Draconic damage type; +CHA mod to matching spell damage',
    });
  },

  'fiendish-resilience': (_ctx, acc) => {
    acc.defenses.resistances.push('Chosen Damage Type (Fiendish Resilience)');
    acc.activeNotes.push({
      featureId: 'fiendish-resilience',
      label: 'Fiendish Resilience',
      effect: 'Choose one damage type after each Short or Long Rest for Resistance',
    });
  },

  'purity-of-body': (_ctx, acc) => {
    acc.defenses.immunities.push('Poison');
    acc.defenses.conditionImmunities.push('Poisoned', 'Disease');
    acc.activeNotes.push({
      featureId: 'purity-of-body',
      label: 'Purity of Body',
      effect: 'Immune to Poison damage, Poisoned condition, and Disease',
    });
  },

  'divine-health': (_ctx, acc) => {
    acc.defenses.conditionImmunities.push('Disease');
  },

  'jack-of-all-trades': (ctx, acc) => {
    const halfPb = Math.floor(ctx.proficiencyBonus / 2);
    if (halfPb <= 0) return;

    acc.nonProficientSkillBonuses.push({
      bonus: halfPb,
      label: 'Jack of All Trades',
    });

    if (ctx.ruleset === '2014') {
      acc.nonProficientInitiativeBonuses.push({ bonus: halfPb, label: 'Jack of All Trades' });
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
    const is2024Champ = ctx.championIs2024 ?? ctx.ruleset === '2024';
    if (!is2024Champ) {
      const bonus = Math.ceil(ctx.proficiencyBonus / 2);
      acc.nonProficientSkillBonuses.push({
        bonus,
        label: 'Remarkable Athlete',
        abilities: ['str', 'dex', 'con'],
      });
      acc.nonProficientInitiativeBonuses.push({ bonus, label: 'Remarkable Athlete' });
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
      acc.passiveInvestigationBonuses.push({ bonus: 5, label: 'Observant' });
      acc.activeNotes.push({
        featureId: 'observant',
        label: 'Observant (2014)',
        effect: '+5 to Passive Perception and Passive Investigation',
      });
    }
  },

  // Fighter Champion Critical Range
  'improved-critical': (_ctx, acc) => {
    acc.critRange = Math.min(acc.critRange, 19);
    acc.activeNotes.push({
      featureId: 'improved-critical',
      label: 'Improved Critical',
      effect: 'Weapon attacks score a Critical Hit on a roll of 19–20',
    });
  },

  'superior-critical': (_ctx, acc) => {
    acc.critRange = Math.min(acc.critRange, 18);
    acc.activeNotes.push({
      featureId: 'superior-critical',
      label: 'Superior Critical',
      effect: 'Weapon attacks score a Critical Hit on a roll of 18–20',
    });
  },

  // Unarmed Strike Enhancements
  'unarmed-fighting': (_ctx, acc) => {
    acc.unarmedFighting = true;
    acc.activeNotes.push({
      featureId: 'unarmed-fighting',
      label: 'Unarmed Fighting',
      effect: 'Unarmed strikes deal 1d6 + STR (or 1d8 + STR with no weapons or shield)',
    });
  },

  'tavern-brawler': (ctx, acc) => {
    acc.tavernBrawler = true;
    acc.activeNotes.push({
      featureId: 'tavern-brawler',
      label: 'Tavern Brawler',
      effect:
        ctx.ruleset === '2024'
          ? 'Unarmed strikes deal 1d4 + STR, reroll 1s on damage, and push 5 ft once/turn'
          : 'Unarmed strikes deal 1d4 + STR; proficient with improvised weapons; BA grapple on hit',
    });
  },

  // Fighting Style aliases
  'fighting-style-defense': (ctx, acc) => MECHANICS_OVERLAY.defense(ctx, acc),
  'fighting-style-archery': (ctx, acc) => MECHANICS_OVERLAY.archery(ctx, acc),
  'fighting-style-dueling': (ctx, acc) => MECHANICS_OVERLAY.dueling(ctx, acc),
  'fighting-style-thrown-weapon-fighting': (ctx, acc) =>
    MECHANICS_OVERLAY['thrown-weapon-fighting'](ctx, acc),
  'fighting-style-two-weapon-fighting': (ctx, acc) =>
    MECHANICS_OVERLAY['two-weapon-fighting'](ctx, acc),
  'fighting-style-great-weapon-fighting': (ctx, acc) =>
    MECHANICS_OVERLAY['great-weapon-fighting'](ctx, acc),
  'fighting-style-interception': (ctx, acc) => MECHANICS_OVERLAY.interception(ctx, acc),
  'fighting-style-protection': (ctx, acc) => MECHANICS_OVERLAY.protection(ctx, acc),
  'fighting-style-blind-fighting': (ctx, acc) => MECHANICS_OVERLAY['blind-fighting'](ctx, acc),
  'fighting-style-unarmed-fighting': (ctx, acc) => MECHANICS_OVERLAY['unarmed-fighting'](ctx, acc),

  // Armor Proficiency Feats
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
  'medium-armor-master': (ctx, acc) => {
    acc.mediumArmorMaster = true;
    acc.activeNotes.push({
      featureId: 'medium-armor-master',
      label: `Medium Armor Master (${ctx.ruleset})`,
      effect:
        ctx.ruleset === '2024'
          ? 'Medium armor max DEX bonus increases from +2 to +3'
          : 'Medium armor max DEX bonus increases from +2 to +3; wearing medium armor does not impose Disadvantage on Stealth',
    });
  },
};

export function createEmptyMechanicsAccumulator(): MechanicsAccumulator {
  return {
    acFormulas: [],
    acBonuses: [],
    hpBonuses: [],
    initiativeBonuses: [],
    nonProficientInitiativeBonuses: [],
    speedBonuses: [],
    allSavesBonuses: [],
    nonProficientSkillBonuses: [],
    passivePerceptionBonuses: [],
    passiveInvestigationBonuses: [],
    armorProficiencyGrants: {},
    rangedAttackBonus: 0,
    duelingDamageBonus: 0,
    thrownDamageBonus: 0,
    twoWeaponFighting: false,
    critRange: 20,
    unarmedFighting: false,
    tavernBrawler: false,
    mediumArmorMaster: false,
    senses: [],
    defenses: {
      resistances: [],
      immunities: [],
      vulnerabilities: [],
      conditionImmunities: [],
    },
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
