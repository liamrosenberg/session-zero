import type { CharacterState } from '../types/character';

export interface HpVitalsSnapshot {
  currentHp: number;
  maxHp: number;
  tempHp: number;
}

/**
 * Pure D&D 5e/5.5e HP delta helper shared across PCs, Character Companions, Campaign Companions, and Initiative combatants:
 * - `'damage'` absorbs `tempHp` first before reducing `currentHp` (clamped >= 0).
 * - `'heal'` restores `currentHp` capped at `maxHp` without modifying `tempHp`.
 */
export function applyHpDelta(
  vitals: HpVitalsSnapshot,
  kind: 'damage' | 'heal',
  amount: number
): { currentHp: number; tempHp: number } {
  const safeMaxHp = Math.max(1, Math.floor(vitals.maxHp));
  const curTemp = Math.max(0, Math.floor(vitals.tempHp || 0));
  const curHp = Math.max(0, Math.floor(vitals.currentHp));
  if (!Number.isFinite(amount)) {
    return { currentHp: curHp, tempHp: curTemp };
  }
  const delta = Math.floor(amount);
  if (delta <= 0) {
    return { currentHp: curHp, tempHp: curTemp };
  }
  if (kind === 'damage') {
    const tempAbsorbed = Math.min(curTemp, delta);
    const remainingDmg = delta - tempAbsorbed;
    return {
      currentHp: Math.max(0, curHp - remainingDmg),
      tempHp: curTemp - tempAbsorbed,
    };
  }
  return {
    currentHp: Math.min(safeMaxHp, curHp + delta),
    tempHp: curTemp,
  };
}

/** D&D 5e/5.5e RAW non-stacking Temp HP: keep the higher of existing vs. newly granted Temp HP. */
export function resolveNonStackingTempHp(currentTempHp: number, grantedTempHp: number): number {
  const cur = Number.isFinite(currentTempHp) ? Math.max(0, Math.floor(currentTempHp)) : 0;
  const incoming = Number.isFinite(grantedTempHp) ? Math.max(0, Math.floor(grantedTempHp)) : 0;
  return Math.max(cur, incoming);
}

export type CharacterVitalsAction =
  | { kind: 'damage'; amount: number }
  | { kind: 'heal'; amount: number }
  | { kind: 'setHp'; currentHp: number; clampToMax?: boolean }
  | { kind: 'setTempHp'; tempHp: number }
  | { kind: 'toggleDeathSave'; saveKind: 'successes' | 'failures'; index: number }
  | { kind: 'resetDeathSaves' };

/**
 * Pure D&D 5e/5.5e HP, Temp HP, Concentration, and Death Saves reducer shared by
 * both Character Sheet Play Mode controls and Initiative Tracker linked PC rows.
 *
 * Rules:
 * - Damage absorbs tempHp first before reducing currentHp (clamped at 0).
 * - Dropping to 0 HP clears concentratingSpell.
 * - Healing caps at maxHp; moving from 0 HP (or any value) to > 0 HP resets deathSaves to 0/0.
 * - Direct HP edits clamp >= 0 (and <= maxHp when clampToMax is true), clear concentration at 0 HP,
 *   and reset deathSaves when > 0 HP.
 * - Clicking a death save pip toggles it (clicking an already-filled pip reduces count to that index).
 */
export function applyCharacterVitalsAction(
  prev: CharacterState,
  maxHp: number,
  action: CharacterVitalsAction
): CharacterState {
  const safeMaxHp = Math.max(1, Math.floor(maxHp));

  switch (action.kind) {
    case 'damage': {
      if (!Number.isFinite(action.amount) || Math.floor(action.amount) <= 0) return prev;
      const curHp = prev.currentHp === null ? safeMaxHp : prev.currentHp;
      const next = applyHpDelta(
        { currentHp: curHp, maxHp: safeMaxHp, tempHp: prev.tempHp || 0 },
        'damage',
        action.amount
      );
      return {
        ...prev,
        tempHp: next.tempHp,
        currentHp: next.currentHp,
        concentratingSpell: next.currentHp <= 0 ? null : prev.concentratingSpell,
      };
    }

    case 'heal': {
      if (!Number.isFinite(action.amount) || Math.floor(action.amount) <= 0) return prev;
      const curHp = prev.currentHp === null ? safeMaxHp : prev.currentHp;
      const next = applyHpDelta(
        { currentHp: curHp, maxHp: safeMaxHp, tempHp: prev.tempHp || 0 },
        'heal',
        action.amount
      );
      return {
        ...prev,
        currentHp: next.currentHp,
        deathSaves: next.currentHp > 0 ? { successes: 0, failures: 0 } : prev.deathSaves,
      };
    }

    case 'setHp': {
      if (!Number.isFinite(action.currentHp)) return prev;
      const rawHp = Math.max(0, Math.floor(action.currentHp));
      const nextHp = action.clampToMax ? Math.min(safeMaxHp, rawHp) : rawHp;
      return {
        ...prev,
        currentHp: nextHp,
        concentratingSpell: nextHp <= 0 ? null : prev.concentratingSpell,
        deathSaves: nextHp > 0 ? { successes: 0, failures: 0 } : prev.deathSaves,
      };
    }

    case 'setTempHp': {
      if (!Number.isFinite(action.tempHp)) return prev;
      return {
        ...prev,
        tempHp: Math.max(0, Math.floor(action.tempHp)),
      };
    }

    case 'toggleDeathSave': {
      const cur = prev.deathSaves[action.saveKind];
      const next = action.index < cur ? action.index : action.index + 1;
      return {
        ...prev,
        deathSaves: {
          ...prev.deathSaves,
          [action.saveKind]: Math.max(0, Math.min(3, next)),
        },
      };
    }

    case 'resetDeathSaves': {
      return {
        ...prev,
        deathSaves: { successes: 0, failures: 0 },
      };
    }
  }
}
