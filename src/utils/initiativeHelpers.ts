import type {
  EncounterPreset,
  EncounterPresetCombatant,
  InitiativeCombatant,
} from '../types/campaign';
import { generateCharacterId } from '../data/defaultCharacter';
import { applyHpDelta, type HpVitalsSnapshot } from '../engine/vitals';

/** Core 12 D&D 5e/5.5e combat conditions for one-click DM toggling in Initiative Tracker. */
export const CORE_INITIATIVE_CONDITIONS = [
  'Blinded',
  'Charmed',
  'Frightened',
  'Grappled',
  'Incapacitated',
  'Invisible',
  'Paralyzed',
  'Poisoned',
  'Prone',
  'Restrained',
  'Stunned',
  'Unconscious',
] as const;

export type AoETargetMode = 'full' | 'half' | 'none';

/**
 * RAW 5e/5.5e Concentration saving throw DC when taking damage:
 * DC = max(10, floor(damageTaken / 2)).
 */
export function computeConcentrationSaveDc(damageTaken: number): number {
  const safe = Number.isFinite(damageTaken) ? Math.max(0, Math.floor(damageTaken)) : 0;
  return Math.max(10, Math.floor(safe / 2));
}

/**
 * Compute the effective HP delta for an AoE target based on Save result:
 * - 'full': full amount
 * - 'half': floor(amount / 2)
 * - 'none': 0
 */
export function computeAoEDelta(baseAmount: number, mode: AoETargetMode): number {
  if (mode === 'none') return 0;
  const safe = Number.isFinite(baseAmount) ? Math.max(0, Math.floor(baseAmount)) : 0;
  if (safe <= 0) return 0;
  return mode === 'half' ? Math.floor(safe / 2) : safe;
}

/**
 * Apply an AoE Damage or Heal amount to a combatant vitals snapshot using `applyHpDelta`.
 * Returns the resulting HP/Temp HP, the effective amount applied, and whether a
 * Concentration check should be prompted (damage > 0 while still conscious at > 0 HP).
 */
export function applyAoEDeltaToVitals(
  vitals: HpVitalsSnapshot,
  kind: 'damage' | 'heal',
  baseAmount: number,
  mode: AoETargetMode
): {
  effectiveAmount: number;
  currentHp: number;
  tempHp: number;
  concentrationDc: number | null;
} {
  const effectiveAmount = computeAoEDelta(baseAmount, mode);
  if (effectiveAmount <= 0) {
    return {
      effectiveAmount: 0,
      currentHp: Math.max(0, Math.floor(vitals.currentHp)),
      tempHp: Math.max(0, Math.floor(vitals.tempHp || 0)),
      concentrationDc: null,
    };
  }
  const next = applyHpDelta(vitals, kind, effectiveAmount);
  const concentrationDc =
    kind === 'damage' && next.currentHp > 0
      ? computeConcentrationSaveDc(effectiveAmount)
      : null;
  return {
    effectiveAmount,
    currentHp: next.currentHp,
    tempHp: next.tempHp,
    concentrationDc,
  };
}

/** Returns true if a combatant is currently concentrating (explicit flag, legacy tag, or synced PC spell). */
export function isCombatantConcentrating(
  combatant: InitiativeCombatant,
  linkedPcConcentration?: string | null
): boolean {
  if (combatant.concentrating === true) return true;
  if (linkedPcConcentration && linkedPcConcentration.trim().length > 0) return true;
  return (combatant.tags ?? []).some((t) => /^concentrat/i.test(t.label.trim()));
}

/**
 * Derive the next clean numbered display name for duplicating a monster/NPC combatant
 * (e.g., "Goblin" -> "Goblin 2", "Goblin 1" + "Goblin 2" -> "Goblin 3").
 */
export function buildNextNumberedCombatantName(
  sourceName: string,
  existingNames: string[]
): string {
  const baseName = sourceName.replace(/\s+\d+$/, '').trim() || sourceName.trim() || 'Monster';
  const baseLower = baseName.toLowerCase();
  const escapedBase = baseLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const numberedRegex = new RegExp(`^${escapedBase}\\s+(\\d+)$`);

  let maxNum = 0;
  let hasExactBase = false;
  for (const name of existingNames) {
    const lower = name.trim().toLowerCase();
    if (lower === baseLower) {
      hasExactBase = true;
      maxNum = Math.max(maxNum, 1);
    } else {
      const m = lower.match(numberedRegex);
      if (m) {
        maxNum = Math.max(maxNum, Number(m[1]) || 0);
      }
    }
  }

  const nextNum = hasExactBase || maxNum > 0 ? maxNum + 1 : 2;
  return `${baseName} ${nextNum}`;
}

/**
 * Snapshot all current non-PC monster combatants in Initiative into a reusable `EncounterPreset`,
 * grouping identical monsters (ignoring trailing " 1", " 2" suffixes) into clean counted rows.
 */
export function snapshotMonstersToPreset(
  presetName: string,
  combatants: InitiativeCombatant[],
  presetId?: string
): EncounterPreset | null {
  const cleanName = presetName.trim();
  const monsters = combatants.filter((c) => c.type === 'monster' && !c.characterId && !c.companionId);
  if (!cleanName || monsters.length === 0) return null;

  const grouped = new Map<string, EncounterPresetCombatant>();
  for (const m of monsters) {
    const baseName = m.name.replace(/\s+\d+$/, '').trim() || m.name.trim() || 'Monster';
    const key = `${baseName.toLowerCase()}|${m.monsterId ?? ''}|${m.initModifier ?? ''}|${m.maxHp ?? ''}|${m.ac ?? ''}|${(m.notes ?? '').trim()}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.count = Math.min(20, existing.count + 1);
    } else {
      grouped.set(key, {
        name: baseName,
        ...(m.monsterId ? { monsterId: m.monsterId } : {}),
        initiativeBonus: m.initModifier,
        maxHp: m.maxHp,
        ac: m.ac,
        notes: m.notes?.trim() || undefined,
        count: 1,
      });
    }
  }

  return {
    id: presetId || generateCharacterId(),
    name: cleanName,
    combatants: [...grouped.values()],
  };
}

/** Rename a saved encounter preset immutably (returns null if the new name is blank or unchanged). */
export function renameEncounterPreset(
  presets: EncounterPreset[],
  presetId: string,
  nextName: string
): EncounterPreset[] | null {
  const cleaned = nextName.trim();
  if (!cleaned) return null;
  let changed = false;
  const updated = presets.map((p) => {
    if (p.id !== presetId) return p;
    if (p.name === cleaned) return p;
    changed = true;
    return { ...p, name: cleaned };
  });
  return changed ? updated : null;
}

/** Duplicate a saved encounter preset with a unique "(Copy)" / "(Copy N)" suffix and fresh ID. */
export function duplicateEncounterPreset(
  preset: EncounterPreset,
  existingPresets: EncounterPreset[],
  newId?: string
): EncounterPreset {
  const existingNames = new Set(existingPresets.map((p) => p.name.trim().toLowerCase()));
  const baseName = preset.name.replace(/\s+\(Copy(?:\s+\d+)?\)$/i, '').trim() || preset.name.trim();
  let candidate = `${baseName} (Copy)`;
  let counter = 2;
  while (existingNames.has(candidate.toLowerCase())) {
    candidate = `${baseName} (Copy ${counter})`;
    counter++;
  }
  return {
    id: newId || generateCharacterId(),
    name: candidate,
    ...(preset.notes ? { notes: preset.notes } : {}),
    combatants: preset.combatants.map((c) => ({ ...c })),
  };
}

/**
 * Instantiate combatants from an EncounterPreset without auto-rolling random numbers.
 * Uses `initiativeBonus ?? 0` as the editable starting initiative value so the table can enter
 * physical dice rolls directly.
 */
export function buildPresetCombatants(
  preset: EncounterPreset,
  existingCombatants: InitiativeCombatant[]
): InitiativeCombatant[] {
  const created: InitiativeCombatant[] = [];

  for (const group of preset.combatants) {
    const trimmed = group.name.trim();
    if (!trimmed) continue;
    const qty = Math.max(1, Math.min(20, Math.floor(group.count || 1)));
    const mod = group.initiativeBonus ?? 0;
    const baseLower = trimmed.toLowerCase();
    const escapedBase = baseLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const numberedRegex = new RegExp(`^${escapedBase}\\s+(\\d+)$`);

    let maxExistingNum = 0;
    let hasExactBase = false;
    for (const existing of [...existingCombatants, ...created]) {
      const lowerName = existing.name.trim().toLowerCase();
      if (lowerName === baseLower) {
        hasExactBase = true;
        maxExistingNum = Math.max(maxExistingNum, 1);
      } else {
        const match = lowerName.match(numberedRegex);
        if (match) {
          maxExistingNum = Math.max(maxExistingNum, Number(match[1]) || 0);
        }
      }
    }

    for (let i = 0; i < qty; i++) {
      const numLabel =
        qty > 1 || hasExactBase || maxExistingNum > 0 ? ` ${maxExistingNum + i + 1}` : '';
      created.push({
        id: generateCharacterId(),
        name: `${trimmed}${numLabel}`,
        initiative: mod,
        initModifier: mod,
        type: 'monster',
        isPc: false,
        ...(group.monsterId ? { monsterId: group.monsterId } : {}),
        maxHp: group.maxHp,
        currentHp: group.maxHp,
        ac: group.ac,
        conditions: [],
        tags: [],
        notes: group.notes,
      });
    }
  }

  return created;
}
