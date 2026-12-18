import { describe, expect, it } from 'vitest';
import { formatCompactCastingTime } from './spellFormatting';

describe('formatCompactCastingTime', () => {
  it('preserves standard casting times without triggers', () => {
    expect(formatCompactCastingTime('1 action')).toEqual({
      short: '1 action',
      hasTrigger: false,
    });
    expect(formatCompactCastingTime('1 bonus')).toEqual({
      short: '1 bonus',
      hasTrigger: false,
    });
    expect(formatCompactCastingTime('1 minute')).toEqual({
      short: '1 minute',
      hasTrigger: false,
    });
    expect(formatCompactCastingTime('10 minutes')).toEqual({
      short: '10 minutes',
      hasTrigger: false,
    });
    expect(formatCompactCastingTime('')).toEqual({
      short: '',
      hasTrigger: false,
    });
  });

  it('compacts 2024 Smite bonus-action trigger clauses', () => {
    expect(
      formatCompactCastingTime(
        '1 bonus, which you take immediately after hitting a target with a Melee weapon or an Unarmed Strike'
      )
    ).toEqual({
      short: '1 bonus*',
      hasTrigger: true,
    });

    expect(
      formatCompactCastingTime(
        '1 bonus action, which you take immediately after hitting a creature with a Melee weapon'
      )
    ).toEqual({
      short: '1 bonus action*',
      hasTrigger: true,
    });
  });

  it('compacts Reaction trigger clauses (Shield, Counterspell, Absorb Elements)', () => {
    expect(
      formatCompactCastingTime(
        '1 reaction, which you take when you are hit by an attack roll or targeted by the Magic Missile spell'
      )
    ).toEqual({
      short: '1 reaction*',
      hasTrigger: true,
    });

    expect(
      formatCompactCastingTime(
        '1 reaction, which you take when you see a creature within 60 feet of yourself casting a spell'
      )
    ).toEqual({
      short: '1 reaction*',
      hasTrigger: true,
    });
  });

  it('handles inline trigger clauses without a comma', () => {
    expect(
      formatCompactCastingTime('1 reaction when you take acid, cold, fire, lightning, or thunder damage')
    ).toEqual({
      short: '1 reaction*',
      hasTrigger: true,
    });
  });
});
