import type { CharacterSheet, ComputedSpellEntry } from '../types/character';
import {
  isAlchemicalSavantSpell,
  isEvocationDamageSpell,
  isHealingSpell,
  isRadiantOrFireSpell,
} from './subclassMechanics';

export interface SpellUpcastSummary {
  castLevel: number;
  isUpcast: boolean;
  /** Compact headline formula e.g. "9d6", "3d8 + MOD", "5 darts (1d4 + 1 each)", "2 targets" */
  scaledFormula: string | null;
  /** Optional delta badge e.g. "+1d6", "+2 darts", "+10" */
  deltaNote: string | null;
  /** Optional Life Domain Disciple of Life flat bonus (+2 + castLevel) on healing spells */
  discipleOfLifeBonus?: number;
  /** Optional Alchemist Alchemical Savant flat bonus (+INT mod) */
  alchemicalSavantBonus?: number;
  /** Optional Artillerist Arcane Firearm (+1d8) bonus */
  arcaneFirearmBonus?: boolean;
  /** Optional Celestial Warlock Radiant Soul flat bonus (+CHA mod) on Radiant/Fire spells */
  radiantSoulBonus?: number;
  /** Optional Evoker Empowered Evocation flat bonus (+INT mod) on Evocation damage spells */
  empoweredEvocationBonus?: number;
  /** Original "At Higher Levels" rules text if present */
  higherLevelText: string | null;
}

export interface SpellSlotCastOption {
  kind: 'standard' | 'pact';
  slotLevel: number;
  total: number;
  expended: number;
  remaining: number;
  label: string;
}

const WORD_NUMBERS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  single: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

function parseWordOrDigit(raw: string): number | null {
  const cleaned = raw.trim().toLowerCase();
  if (/^\d+$/.test(cleaned)) return Number(cleaned);
  return WORD_NUMBERS[cleaned] ?? null;
}

function pluralizeUnit(unit: string, count: number): string {
  const lower = unit.toLowerCase();
  if (count === 1) return lower;
  if (lower === 'ally') return 'allies';
  if (lower.endsWith('s')) return lower;
  return `${lower}s`;
}

function findBaseDiceForFaces(
  description: string,
  faces: number
): { count: number; hasSpellMod: boolean; flatBonus: number } | null {
  const regex = new RegExp(
    `\\b(\\d+)d${faces}(?:\\s*\\+\\s*(\\d+))?(?:\\s*(?:\\+|plus)\\s*your\\s+spellcasting\\s+ability\\s+modifier)?`,
    'i'
  );
  const match = description.match(regex);
  if (!match) return null;
  const count = Number(match[1]);
  const flatBonus = match[2] ? Number(match[2]) : 0;
  const hasSpellMod = /spellcasting\s+ability\s+modifier/i.test(match[0]);
  return { count, hasSpellMod, flatBonus };
}

function findFirstDiceInDescription(
  description: string
): { formula: string; hasSpellMod: boolean } | null {
  const match = description.match(
    /\b(\d+d\d+(?:\s*\+\s*\d+)?)(?:\s*(?:\+|plus)\s*your\s+spellcasting\s+ability\s+modifier)?/i
  );
  if (!match) return null;
  const base = match[1].replace(/\s+/g, ' ').trim();
  const hasSpellMod = /spellcasting\s+ability\s+modifier/i.test(match[0]);
  return {
    formula: hasSpellMod ? `${base} + MOD` : base,
    hasSpellMod,
  };
}

function findBaseUnitCount(description: string, unit: string): number | null {
  const u = unit.toLowerCase();
  const unitVariants =
    u === 'creature' || u === 'target' || u === 'humanoid' || u === 'beast' || u === 'ally'
      ? [u, 'creature', 'humanoid', 'beast', 'target', 'willing creature']
      : [u];

  for (const v of unitVariants) {
    const escaped = v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Match patterns like "three glowing darts", "up to three creatures", "one humanoid", "a creature"
    const re = new RegExp(
      `(?:up\\s+to\\s+)?(\\d+|one|two|three|four|five|six|a|an)\\s+(?:[a-z]+\\s+){0,2}${escaped}s?\\b`,
      'i'
    );
    const m = description.match(re);
    if (m) {
      const n = parseWordOrDigit(m[1]);
      if (n !== null && n > 0) return n;
    }
  }
  return null;
}

/**
 * Computes scaled cantrip dice/beams for a character's total level.
 */
export function computeCantripScaling(
  spell: ComputedSpellEntry,
  characterLevel: number
): string | null {
  if (spell.level !== 0) return null;

  if (spell.scalingLevelDice?.scaling) {
    const thresholds = Object.keys(spell.scalingLevelDice.scaling)
      .map((k) => Number(k))
      .filter((n) => Number.isFinite(n) && n <= characterLevel)
      .sort((a, b) => b - a);
    if (thresholds.length > 0) {
      return spell.scalingLevelDice.scaling[String(thresholds[0])];
    }
  }

  const text = `${spell.atHigherLevels ?? ''} ${spell.description ?? ''}`;

  // Pattern: 2024 "levels 5 (2d10), 11 (3d10), and 17 (4d10)" OR 2014 "5th level (2d10), 11th level (3d10), and 17th level (4d10)"
  const tierRegex =
    /(?:level(?:s)?\s+5|5th\s+level)\s*\(([^)]+)\).*?(?:11th\s+level|11)\s*\(([^)]+)\).*?(?:17th\s+level|17)\s*\(([^)]+)\)/i;
  const tierMatch = text.match(tierRegex);
  if (tierMatch) {
    if (characterLevel >= 17) return tierMatch[3].trim();
    if (characterLevel >= 11) return tierMatch[2].trim();
    if (characterLevel >= 5) return tierMatch[1].trim();
    const base = findFirstDiceInDescription(spell.description ?? '');
    return base?.formula ?? null;
  }

  // Pattern: Eldritch Blast beams
  const beamRegex =
    /(two|\d+)\s+beams?\s+at\s+(?:5th\s+level|level\s+5).*?(three|\d+)\s+beams?\s+at\s+(?:11th\s+level|level\s+11).*?(four|\d+)\s+beams?\s+at\s+(?:17th\s+level|level\s+17)/i;
  const beamMatch = text.match(beamRegex);
  if (beamMatch) {
    const count =
      characterLevel >= 17
        ? parseWordOrDigit(beamMatch[3]) ?? 4
        : characterLevel >= 11
          ? parseWordOrDigit(beamMatch[2]) ?? 3
          : characterLevel >= 5
            ? parseWordOrDigit(beamMatch[1]) ?? 2
            : 1;
    const perBeam = findFirstDiceInDescription(spell.description ?? '');
    return perBeam
      ? `${count} ${pluralizeUnit('beam', count)} (${perBeam.formula} each)`
      : `${count} ${pluralizeUnit('beam', count)}`;
  }

  // Fallback: base dice from description
  const base = findFirstDiceInDescription(spell.description ?? '');
  return base?.formula ?? null;
}

/**
 * Parses and computes Upcast Scaling for a leveled spell cast at `castLevel`.
 * Supports structured `scalingLevelDice`, dice-per-slot-level increments,
 * flat numeric increments (e.g., Armor of Agathys / Aid), and extra darts/rays/targets
 * (e.g., Magic Missile, Scorching Ray, Hold Person, Bless).
 */
export function computeSpellUpcastSummary(
  spell: ComputedSpellEntry,
  castLevel: number,
  options?: {
    discipleOfLife?: boolean;
    alchemicalSavantBonus?: number | null;
    arcaneFirearmActive?: boolean;
    radiantSoulBonus?: number | null;
    empoweredEvocationBonus?: number | null;
  }
): SpellUpcastSummary {
  const effectiveLevel = Math.max(spell.level, castLevel);
  const levelsAbove = Math.max(0, effectiveLevel - spell.level);
  const isUpcast = levelsAbove > 0;
  const desc = spell.description ?? '';
  const hl = spell.atHigherLevels?.trim() || null;

  const discipleBonus =
    options?.discipleOfLife && isHealingSpell(spell) ? 2 + effectiveLevel : undefined;
  const savantBonus =
    options?.alchemicalSavantBonus &&
    options.alchemicalSavantBonus > 0 &&
    isAlchemicalSavantSpell(spell)
      ? options.alchemicalSavantBonus
      : undefined;
  const firearmBonus =
    Boolean(options?.arcaneFirearmActive) && /\bdamage\b/i.test(desc) ? true : undefined;
  const radiantBonus =
    options?.radiantSoulBonus &&
    options.radiantSoulBonus > 0 &&
    isRadiantOrFireSpell(spell)
      ? options.radiantSoulBonus
      : undefined;
  const evocBonus =
    options?.empoweredEvocationBonus &&
    options.empoweredEvocationBonus > 0 &&
    isEvocationDamageSpell(spell)
      ? options.empoweredEvocationBonus
      : undefined;

  const finalize = (summary: SpellUpcastSummary): SpellUpcastSummary => {
    if (!discipleBonus && !savantBonus && !firearmBonus && !radiantBonus && !evocBonus) {
      return summary;
    }
    const extras: string[] = [];
    if (discipleBonus) extras.push(`+ ${discipleBonus} (Disciple)`);
    if (savantBonus) extras.push(`+ ${savantBonus} (Savant)`);
    if (firearmBonus) extras.push('+ 1d8 (Firearm)');
    if (radiantBonus) extras.push(`+ ${radiantBonus} (Radiant Soul)`);
    if (evocBonus) extras.push(`+ ${evocBonus} (Evoker)`);
    const formula = summary.scaledFormula
      ? `${summary.scaledFormula} ${extras.join(' ')}`
      : extras.join(' ');
    return {
      ...summary,
      scaledFormula: formula,
      discipleOfLifeBonus: discipleBonus,
      alchemicalSavantBonus: savantBonus,
      arcaneFirearmBonus: firearmBonus,
      radiantSoulBonus: radiantBonus,
      empoweredEvocationBonus: evocBonus,
    };
  };

  // 1. Structured scalingLevelDice if provided on the spell
  if (spell.scalingLevelDice?.scaling) {
    const exact = spell.scalingLevelDice.scaling[String(effectiveLevel)];
    if (exact) {
      return finalize({
        castLevel: effectiveLevel,
        isUpcast,
        scaledFormula: exact,
        deltaNote: isUpcast ? `Lv ${effectiveLevel}` : null,
        higherLevelText: hl,
      });
    }
  }

  if (hl) {
    const stepInterval = /every\s+(?:two|2)\s+(?:spell\s+)?slot\s+levels?/i.test(hl) ? 2 : 1;
    const steps = Math.floor(levelsAbove / stepInterval);

    // 2. Dice increment per slot level (e.g., "increases by 1d6 for each/every slot level above 3rd")
    const diceIncMatch = hl.match(
      /(?:increases?\s+by|additional|extra)\s+(\d+)d(\d+)\b[^.]*?(?:for\s+each|for\s+every(?:\s+(?:two|2))?)\s+(?:spell\s+)?slot\s+levels?/i
    );
    if (diceIncMatch) {
      const incCount = Number(diceIncMatch[1]);
      const faces = Number(diceIncMatch[2]);
      const base = findBaseDiceForFaces(desc, faces);
      const addedCount = incCount * steps;

      if (base) {
        const totalCount = base.count + addedCount;
        const flatPart = base.flatBonus > 0 ? ` + ${base.flatBonus}` : '';
        const modPart = base.hasSpellMod ? ' + MOD' : '';
        return finalize({
          castLevel: effectiveLevel,
          isUpcast,
          scaledFormula: `${totalCount}d${faces}${flatPart}${modPart}`,
          deltaNote: addedCount > 0 ? `+${addedCount}d${faces}` : null,
          higherLevelText: hl,
        });
      }

      if (addedCount > 0) {
        return finalize({
          castLevel: effectiveLevel,
          isUpcast,
          scaledFormula: `+${addedCount}d${faces}`,
          deltaNote: `+${addedCount}d${faces}`,
          higherLevelText: hl,
        });
      }
    }

    // 3. Projectile / target / creature count scaling (Magic Missile, Scorching Ray, Hold Person, Bless)
    const unitIncMatch = hl.match(
      /(\d+|one|two|three)\s+(?:more|additional)\s+(dart|ray|beam|missile|target|creature|beast|humanoid|ally|object)s?\b[^.]*?(?:for\s+each|for\s+every(?:\s+(?:two|2))?)\s+(?:spell\s+)?slot\s+levels?/i
    );
    if (unitIncMatch) {
      const incPerStep = parseWordOrDigit(unitIncMatch[1]) ?? 1;
      const unit = unitIncMatch[2].toLowerCase();
      const addedUnits = incPerStep * steps;
      const baseCount = findBaseUnitCount(desc, unit);

      const isProjectile = ['dart', 'ray', 'beam', 'missile'].includes(unit);
      const perHitDice = isProjectile ? findFirstDiceInDescription(desc) : null;

      if (baseCount !== null) {
        const totalUnits = baseCount + addedUnits;
        const countLabel = `${totalUnits} ${pluralizeUnit(unit, totalUnits)}`;
        return finalize({
          castLevel: effectiveLevel,
          isUpcast,
          scaledFormula: perHitDice ? `${countLabel} (${perHitDice.formula} each)` : countLabel,
          deltaNote:
            addedUnits > 0 ? `+${addedUnits} ${pluralizeUnit(unit, addedUnits)}` : null,
          higherLevelText: hl,
        });
      }

      if (addedUnits > 0) {
        const delta = `+${addedUnits} ${pluralizeUnit(unit, addedUnits)}`;
        return finalize({
          castLevel: effectiveLevel,
          isUpcast,
          scaledFormula: delta,
          deltaNote: delta,
          higherLevelText: hl,
        });
      }
    }

    // 4. Flat numeric increment per slot level (e.g., Armor of Agathys +5 temp HP & cold dmg, Aid +5 HP)
    const flatIncMatch = hl.match(
      /increases?\s+by\s+(?:an\s+additional\s+|additional\s+)?(\d+)(?!\s*d\d+)\b[^.]*?(?:for\s+each|for\s+every(?:\s+(?:two|2))?)\s+(?:spell\s+)?slot\s+levels?/i
    );
    if (flatIncMatch) {
      const incAmount = Number(flatIncMatch[1]);
      const addedAmount = incAmount * steps;
      const baseNumMatch =
        desc.match(
          /\b(\d+)\s+(?:temporary\s+hit\s+points|hit\s+points|cold\s+damage|fire\s+damage|damage)/i
        ) ??
        desc.match(
          /(?:temporary\s+hit\s+points|hit\s+points|damage)\s+(?:increases?\s+by|is|equals?)\s+(\d+)\b/i
        );
      const baseAmount = baseNumMatch ? Number(baseNumMatch[1]) : null;
      const isTempHpAndDmg = /temporary\s+hit\s+points/i.test(hl) && /damage/i.test(hl);
      const isHp = /hit\s+points/i.test(hl);

      if (baseAmount !== null) {
        const total = baseAmount + addedAmount;
        const suffix = isTempHpAndDmg ? ' Temp HP & Dmg' : isHp ? ' HP' : '';
        return finalize({
          castLevel: effectiveLevel,
          isUpcast,
          scaledFormula: `${total}${suffix}`,
          deltaNote: addedAmount > 0 ? `+${addedAmount}` : null,
          higherLevelText: hl,
        });
      }

      if (addedAmount > 0) {
        return finalize({
          castLevel: effectiveLevel,
          isUpcast,
          scaledFormula: `+${addedAmount}`,
          deltaNote: `+${addedAmount}`,
          higherLevelText: hl,
        });
      }
    }
  }

  // Fallback: show base dice at base level if present
  const baseDice = findFirstDiceInDescription(desc);
  return finalize({
    castLevel: effectiveLevel,
    isUpcast,
    scaledFormula: !isUpcast ? baseDice?.formula ?? null : null,
    deltaNote: null,
    higherLevelText: hl,
  });
}

/**
 * Builds the list of eligible spell slot & Pact Magic slot options (`slotLevel >= minSpellLevel`)
 * with remaining counts so the Play Mode Cast popover can disable depleted levels cleanly.
 */
export function getAvailableCastSlotOptions(
  sheet: CharacterSheet,
  minSpellLevel: number
): SpellSlotCastOption[] {
  const options: SpellSlotCastOption[] = [];

  for (let lv = Math.max(1, minSpellLevel); lv <= 9; lv++) {
    const total = sheet.spellcasting.spellSlots[lv - 1] ?? 0;
    if (total <= 0) continue;
    const expended = Math.min(total, Math.max(0, sheet.state.expendedSpellSlots[lv] ?? 0));
    const remaining = Math.max(0, total - expended);
    options.push({
      kind: 'standard',
      slotLevel: lv,
      total,
      expended,
      remaining,
      label: `Lv ${lv}`,
    });
  }

  const pact = sheet.spellcasting.pactSlots;
  if (pact && pact.count > 0 && pact.slotLevel >= Math.max(1, minSpellLevel)) {
    const expended = Math.min(pact.count, Math.max(0, sheet.state.expendedPactSlots ?? 0));
    const remaining = Math.max(0, pact.count - expended);
    options.push({
      kind: 'pact',
      slotLevel: pact.slotLevel,
      total: pact.count,
      expended,
      remaining,
      label: `Pact Lv ${pact.slotLevel}`,
    });
  }

  return options;
}

/**
 * Picks the lowest-level available slot option (preferring standard slots at the spell's base level,
 * otherwise the lowest-level available slot or Pact slot).
 */
export function getDefaultCastSlotOption(
  options: SpellSlotCastOption[]
): SpellSlotCastOption | null {
  const available = options.filter((o) => o.remaining > 0);
  if (available.length === 0) return null;
  available.sort((a, b) => {
    if (a.slotLevel !== b.slotLevel) return a.slotLevel - b.slotLevel;
    return a.kind === 'standard' ? -1 : 1;
  });
  return available[0];
}

export interface WizardSpellbookBudget {
  wizardLevel: number;
  maxWizardSpellLevel: number;
  totalCap: number;
  totalUsed: number;
  totalRemaining: number;
  /** Minimum number of Lv 1 spells required when filling totalCap (totalCap - capAtLeast[2]) */
  minRequiredLevel1: number;
  /** Cumulative capacity for spells of level >= k (keys 1..9) */
  capAtLeast: Record<number, number>;
  /** Count of currently selected spells with level >= k (keys 1..9) */
  usedAtLeast: Record<number, number>;
  /** Signed remaining capacity capAtLeast[k] - usedAtLeast[k] (negative when over-cap) */
  remAtLeast: Record<number, number>;
  /** Maximum additional spells of exact level m currently allowed: max(0, min(remAtLeast[1..m])) */
  remainingForLevel: Record<number, number>;
  /** Convenience boolean map: true iff a candidate spell of level m can currently be added */
  canAddLevel: Record<number, boolean>;
  /** True if any tier k (1..9) currently exceeds capAtLeast[k] */
  isOverCap: boolean;
  /** Tiers k (1..9) where usedAtLeast[k] > capAtLeast[k] */
  overCapTiers: number[];
}

function buildCumulativeBudget(
  wizardLevel: number,
  maxWizardSpellLevel: number,
  capAtLeast: Record<number, number>,
  selectedSpellLevels: number[]
): WizardSpellbookBudget {
  const usedAtLeast: Record<number, number> = {};
  const remAtLeast: Record<number, number> = {};
  const remainingForLevel: Record<number, number> = {};
  const canAddLevel: Record<number, boolean> = {};
  const overCapTiers: number[] = [];

  for (let k = 1; k <= 9; k++) {
    let count = 0;
    for (const lv of selectedSpellLevels) {
      if (lv >= k) count += 1;
    }
    usedAtLeast[k] = count;
    const rem = (capAtLeast[k] ?? 0) - count;
    remAtLeast[k] = rem;
    if (rem < 0) overCapTiers.push(k);
  }

  for (let m = 1; m <= 9; m++) {
    if (m > maxWizardSpellLevel || (capAtLeast[m] ?? 0) <= 0) {
      remainingForLevel[m] = 0;
      canAddLevel[m] = false;
      continue;
    }
    let minRem = Infinity;
    for (let k = 1; k <= m; k++) {
      if (remAtLeast[k] < minRem) minRem = remAtLeast[k];
    }
    const allowed = Math.max(0, minRem);
    remainingForLevel[m] = allowed;
    canAddLevel[m] = allowed >= 1;
  }

  const totalCap = capAtLeast[1] ?? 0;
  const totalUsed = usedAtLeast[1] ?? 0;
  const totalRemaining = Math.max(0, totalCap - totalUsed);
  const minRequiredLevel1 = Math.max(0, totalCap - (capAtLeast[2] ?? 0));

  return {
    wizardLevel,
    maxWizardSpellLevel,
    totalCap,
    totalUsed,
    totalRemaining,
    minRequiredLevel1,
    capAtLeast,
    usedAtLeast,
    remAtLeast,
    remainingForLevel,
    canAddLevel,
    isOverCap: overCapTiers.length > 0,
    overCapTiers,
  };
}

/**
 * Compute per-spell-level cumulative level-up spellbook budget using Wizard class level ONLY
 * (ignoring multiclass spell slots):
 * - k = 1: 6 + 2 * (wizardLevel - 1) total base level-up cap
 * - k >= 2: 2 * max(0, wizardLevel - (2 * k - 1) + 1) max spells of level >= k
 */
export function computeWizardSpellbookBudget(
  wizardLevel: number,
  selectedSpellLevels: number[]
): WizardSpellbookBudget {
  const cleanLv = Math.max(0, Math.floor(wizardLevel));
  const maxWizardSpellLevel = cleanLv <= 0 ? 0 : Math.min(9, Math.ceil(cleanLv / 2));
  const capAtLeast: Record<number, number> = {};

  for (let k = 1; k <= 9; k++) {
    if (cleanLv <= 0 || k > maxWizardSpellLevel) {
      capAtLeast[k] = 0;
    } else if (k === 1) {
      capAtLeast[k] = 6 + 2 * (cleanLv - 1);
    } else {
      const unlockWizardLv = 2 * k - 1;
      capAtLeast[k] = 2 * Math.max(0, cleanLv - unlockWizardLv + 1);
    }
  }

  return buildCumulativeBudget(cleanLv, maxWizardSpellLevel, capAtLeast, selectedSpellLevels);
}

/**
 * Compute per-spell-level cumulative budget for 2024 Wizard Savant subclass free spellbook spells:
 * - Wizard Lv 3 grants 2 slots up to Lv 2
 * - Wizard Lv 5, 7, 9, 11, 13, 15, 17 each grant +1 slot up to Lv 3..9
 * Cumulative capacities for wizardLevel >= 3 (maxWizardSpellLevel >= 2):
 * - k = 1, 2: totalCap = 2 + max(0, maxWizardSpellLevel - 2)
 * - k >= 3: maxWizardSpellLevel - k + 1 (0 if k > maxWizardSpellLevel)
 */
export function computeWizardSavantBudget(
  wizardLevel: number,
  selectedSavantSpellLevels: number[]
): WizardSpellbookBudget {
  const cleanLv = Math.max(0, Math.floor(wizardLevel));
  const maxWizardSpellLevel = cleanLv < 3 ? 0 : Math.min(9, Math.ceil(cleanLv / 2));
  const totalCap = cleanLv < 3 ? 0 : 2 + Math.max(0, maxWizardSpellLevel - 2);
  const capAtLeast: Record<number, number> = {};

  for (let k = 1; k <= 9; k++) {
    if (cleanLv < 3 || k > maxWizardSpellLevel) {
      capAtLeast[k] = 0;
    } else if (k <= 2) {
      capAtLeast[k] = totalCap;
    } else {
      capAtLeast[k] = Math.max(0, maxWizardSpellLevel - k + 1);
    }
  }

  return buildCumulativeBudget(cleanLv, maxWizardSpellLevel, capAtLeast, selectedSavantSpellLevels);
}

/** Human-readable lock reason when a spell of `spellLevel` cannot be added under `budget`. */
export function getWizardSpellBudgetBlockReason(
  budget: WizardSpellbookBudget,
  spellLevel: number,
  kind: 'level-up' | 'savant' = 'level-up'
): string | undefined {
  if (spellLevel < 1 || spellLevel > 9) return 'Invalid spell level';
  if (spellLevel > budget.maxWizardSpellLevel) {
    const reqLv = kind === 'savant' ? Math.max(3, 2 * spellLevel - 1) : 2 * spellLevel - 1;
    return `Requires Wizard Lv ${reqLv}`;
  }
  if (budget.canAddLevel[spellLevel]) return undefined;

  if (budget.remAtLeast[1] <= 0) {
    const label = kind === 'savant' ? 'Savant' : 'Level-Up';
    return `${label} cap reached (${budget.usedAtLeast[1]}/${budget.capAtLeast[1]})`;
  }
  if (budget.remAtLeast[spellLevel] <= 0) {
    const suffix = spellLevel < budget.maxWizardSpellLevel ? '+' : '';
    return `Lv ${spellLevel}${suffix} cap reached (${budget.usedAtLeast[spellLevel]}/${budget.capAtLeast[spellLevel]})`;
  }
  for (let k = 2; k < spellLevel; k++) {
    if (budget.remAtLeast[k] <= 0) {
      return `Lv ${k}+ cap reached (${budget.usedAtLeast[k]}/${budget.capAtLeast[k]})`;
    }
  }
  return `Lv ${spellLevel} cap reached`;
}

/**
 * Identify spell IDs that violate the Wizard's cumulative level-up (or Savant) spell-level budget
 * (e.g., after lowering Wizard level), prioritizing lower-level spells to stay valid.
 */
export function findOverCapWizardSpellIds(
  wizardLevel: number,
  spells: Array<{ id: string; level: number }>,
  kind: 'level-up' | 'savant' = 'level-up'
): Set<string> {
  const compute = kind === 'savant' ? computeWizardSavantBudget : computeWizardSpellbookBudget;
  const fullBudget = compute(
    wizardLevel,
    spells.map((s) => s.level)
  );
  if (!fullBudget.isOverCap) return new Set();

  // Prioritize lower-level spells first while preserving relative order within each level
  const indexed = spells.map((s, idx) => ({ ...s, idx }));
  indexed.sort((a, b) => a.level - b.level || a.idx - b.idx);

  const acceptedLevels: number[] = [];
  const overCap = new Set<string>();
  for (const item of indexed) {
    const b = compute(wizardLevel, acceptedLevels);
    if (item.level >= 1 && item.level <= 9 && b.canAddLevel[item.level]) {
      acceptedLevels.push(item.level);
    } else {
      overCap.add(item.id);
    }
  }
  return overCap;
}

/**
 * Losslessly partition a Wizard's raw Level-Up + Copied spellbook IDs so the Level-Up Spellbook
 * strictly satisfies `computeWizardSpellbookBudget(wizardLevel, ...)` and any spells exceeding
 * either the total cap or a spell-level tier cap spill into `copiedSpells` with zero lost spells.
 */
export function migrateWizardSpellbookByBudget(
  wizardLevel: number,
  rawLevelUpIds: string[],
  rawCopiedIds: string[],
  getSpellLevel?: (spellId: string) => number | undefined
): { wizardSpellbook: string[]; copiedSpells: string[] } {
  const dedupedLevelUp = [...new Set(rawLevelUpIds.filter((s) => typeof s === 'string' && s.trim().length > 0).map((s) => s.trim()))];
  const dedupedCopied = [...new Set(rawCopiedIds.filter((s) => typeof s === 'string' && s.trim().length > 0).map((s) => s.trim()))];

  if (wizardLevel <= 0) {
    const lvSet = new Set(dedupedLevelUp);
    return {
      wizardSpellbook: dedupedLevelUp,
      copiedSpells: dedupedCopied.filter((id) => !lvSet.has(id)),
    };
  }

  // Prioritize lower-level spells for the Level-Up Spellbook (preserving original order within each level)
  const indexed = dedupedLevelUp.map((id, idx) => {
    const rawLv = getSpellLevel?.(id);
    const level = typeof rawLv === 'number' && Number.isFinite(rawLv) && rawLv >= 1 ? Math.floor(rawLv) : 1;
    return { id, level, idx };
  });
  indexed.sort((a, b) => a.level - b.level || a.idx - b.idx);

  const acceptedLevels: number[] = [];
  const keptIndices = new Set<number>();
  for (const item of indexed) {
    const b = computeWizardSpellbookBudget(wizardLevel, acceptedLevels);
    if (item.level >= 1 && item.level <= 9 && b.canAddLevel[item.level]) {
      acceptedLevels.push(item.level);
      keptIndices.add(item.idx);
    }
  }

  // Restore original relative ordering for kept & spilled spells
  const wizardSpellbook: string[] = [];
  const spilled: string[] = [];
  for (let i = 0; i < dedupedLevelUp.length; i++) {
    if (keptIndices.has(i)) wizardSpellbook.push(dedupedLevelUp[i]);
    else spilled.push(dedupedLevelUp[i]);
  }

  const keptSet = new Set(wizardSpellbook);
  const copiedSpells: string[] = [];
  const seenCopied = new Set<string>();
  for (const id of [...spilled, ...dedupedCopied]) {
    if (keptSet.has(id) || seenCopied.has(id)) continue;
    seenCopied.add(id);
    copiedSpells.push(id);
  }

  return { wizardSpellbook, copiedSpells };
}
