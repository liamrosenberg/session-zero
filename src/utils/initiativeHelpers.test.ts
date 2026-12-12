import { describe, expect, it } from 'vitest';
import type { EncounterPreset, InitiativeCombatant } from '../types/campaign';
import {
  CORE_INITIATIVE_CONDITIONS,
  applyAoEDeltaToVitals,
  buildNextNumberedCombatantName,
  buildPresetCombatants,
  computeAoEDelta,
  computeConcentrationSaveDc,
  isCombatantConcentrating,
} from './initiativeHelpers';

describe('DM Initiative Combat & AoE Helpers (3b)', () => {
  it('computes RAW Concentration Save DC = max(10, floor(damage / 2))', () => {
    expect(computeConcentrationSaveDc(0)).toBe(10);
    expect(computeConcentrationSaveDc(1)).toBe(10);
    expect(computeConcentrationSaveDc(19)).toBe(10);
    expect(computeConcentrationSaveDc(20)).toBe(10);
    expect(computeConcentrationSaveDc(21)).toBe(10);
    expect(computeConcentrationSaveDc(22)).toBe(11);
    expect(computeConcentrationSaveDc(28)).toBe(14);
    expect(computeConcentrationSaveDc(45)).toBe(22);
    expect(computeConcentrationSaveDc(Number.NaN)).toBe(10);
    expect(computeConcentrationSaveDc(-15)).toBe(10);
  });

  it('computes AoE Full/Half/None damage math with floor rounding and Temp HP absorption via applyHpDelta', () => {
    expect(computeAoEDelta(28, 'full')).toBe(28);
    expect(computeAoEDelta(28, 'half')).toBe(14);
    expect(computeAoEDelta(15, 'half')).toBe(7);
    expect(computeAoEDelta(1, 'half')).toBe(0);
    expect(computeAoEDelta(28, 'none')).toBe(0);
    expect(computeAoEDelta(Number.NaN, 'full')).toBe(0);

    // Temp HP absorbs incoming Half AoE damage first; Concentration DC uses full effective damage (7 -> DC 10)
    const halfWithTemp = applyAoEDeltaToVitals(
      { currentHp: 20, maxHp: 25, tempHp: 5 },
      'damage',
      15,
      'half'
    );
    expect(halfWithTemp).toEqual({
      effectiveAmount: 7,
      currentHp: 18,
      tempHp: 0,
      concentrationDc: 10,
    });

    // High damage triggers DC > 10 when target survives
    const heavyHit = applyAoEDeltaToVitals(
      { currentHp: 35, maxHp: 35, tempHp: 0 },
      'damage',
      28,
      'full'
    );
    expect(heavyHit).toEqual({
      effectiveAmount: 28,
      currentHp: 7,
      tempHp: 0,
      concentrationDc: 14,
    });

    // Dropping to 0 HP clears concentrationDc (automatic loss of concentration at 0 HP)
    const lethalHit = applyAoEDeltaToVitals(
      { currentHp: 10, maxHp: 30, tempHp: 0 },
      'damage',
      28,
      'full'
    );
    expect(lethalHit).toEqual({
      effectiveAmount: 28,
      currentHp: 0,
      tempHp: 0,
      concentrationDc: null,
    });

    // Saved (None) leaves HP & Temp HP untouched and triggers no concentration prompt
    const saved = applyAoEDeltaToVitals(
      { currentHp: 20, maxHp: 30, tempHp: 4 },
      'damage',
      28,
      'none'
    );
    expect(saved).toEqual({
      effectiveAmount: 0,
      currentHp: 20,
      tempHp: 4,
      concentrationDc: null,
    });

    // AoE Healing caps at maxHp and leaves Temp HP untouched
    const healHalf = applyAoEDeltaToVitals(
      { currentHp: 18, maxHp: 25, tempHp: 4 },
      'heal',
      21,
      'half'
    );
    expect(healHalf).toEqual({
      effectiveAmount: 10,
      currentHp: 25,
      tempHp: 4,
      concentrationDc: null,
    });
  });

  it('exposes core 5e conditions, detects concentration sources, numbers duplicates, and loads presets without random rolling', () => {
    expect(CORE_INITIATIVE_CONDITIONS).toHaveLength(12);
    expect(CORE_INITIATIVE_CONDITIONS).toContain('Prone');
    expect(CORE_INITIATIVE_CONDITIONS).toContain('Unconscious');

    const baseMonster: InitiativeCombatant = {
      id: 'm1',
      name: 'Goblin',
      initiative: 12,
      initModifier: 2,
      type: 'monster',
      isPc: false,
      maxHp: 14,
      currentHp: 14,
      ac: 15,
      conditions: [],
    };
    expect(isCombatantConcentrating(baseMonster)).toBe(false);
    expect(isCombatantConcentrating({ ...baseMonster, concentrating: true })).toBe(true);
    expect(
      isCombatantConcentrating({
        ...baseMonster,
        tags: [{ id: 't1', label: 'Concentrating', roundsRemaining: null }],
      })
    ).toBe(true);
    expect(isCombatantConcentrating(baseMonster, 'Bless')).toBe(true);

    expect(buildNextNumberedCombatantName('Goblin', ['Goblin'])).toBe('Goblin 2');
    expect(buildNextNumberedCombatantName('Goblin 1', ['Goblin 1', 'Goblin 2'])).toBe('Goblin 3');

    const preset: EncounterPreset = {
      id: 'p1',
      name: 'Cave Ambush',
      combatants: [
        { name: 'Goblin', count: 2, initiativeBonus: 2, maxHp: 7, ac: 15, monsterId: 'Goblin|MM' },
      ],
    };
    const spawned = buildPresetCombatants(preset, []);
    expect(spawned).toHaveLength(2);
    expect(spawned.map((s) => s.name)).toEqual(['Goblin 1', 'Goblin 2']);
    // Deterministic non-random initiative initialized to initiativeBonus (editable inline)
    expect(spawned.every((s) => s.initiative === 2 && s.initModifier === 2 && s.isPc === false)).toBe(
      true
    );
  });
});
