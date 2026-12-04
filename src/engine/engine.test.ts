import fs from 'node:fs/promises';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CompendiumData } from '../types/compendium';
import type { CharacterState } from '../types/character';
import { computeCharacterSheet } from './calculator';

let compendium: CompendiumData;

beforeAll(async () => {
  const dir = path.resolve('public/data');
  const [manifest, classes, backgrounds, feats, spells, optionalFeatures] = await Promise.all([
    fs.readFile(path.join(dir, 'manifest.json'), 'utf-8').then(JSON.parse),
    fs.readFile(path.join(dir, 'classes.json'), 'utf-8').then(JSON.parse),
    fs.readFile(path.join(dir, 'backgrounds.json'), 'utf-8').then(JSON.parse),
    fs.readFile(path.join(dir, 'feats.json'), 'utf-8').then(JSON.parse),
    fs.readFile(path.join(dir, 'spells.json'), 'utf-8').then(JSON.parse),
    fs.readFile(path.join(dir, 'optionalfeatures.json'), 'utf-8').then(JSON.parse),
  ]);
  compendium = { manifest, classes, backgrounds, feats, spells, optionalFeatures };
});

function makeBaseState(overrides: Partial<CharacterState> = {}): CharacterState {
  return {
    id: 'test-char',
    name: 'Test Hero',
    ruleset: '2024',
    level: 1,
    classId: 'fighter-xphb',
    subclassId: null,
    backgroundId: 'soldier-xphb',
    baseAbilities: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 },
    armorId: 'chain-mail',
    hasShield: false,
    hpMethod: 'average',
    notes: '',
    choices: {
      selections: {},
      asiChoices: {},
    },
    ...overrides,
  };
}

describe('Reactive Character Engine', () => {
  it('applies Defense Fighting Style (+1 AC) only while wearing armor', () => {
    const armored = computeCharacterSheet(
      makeBaseState({
        armorId: 'chain-mail',
        hasShield: true,
        choices: {
          selections: { 'fighting-style-lv-1': ['defense-xphb'] },
          asiChoices: {},
        },
      }),
      compendium
    );
    // Chain Mail (16) + Shield (+2) + Defense (+1) = 19
    expect(armored.armorClass).toBe(19);
    expect(armored.activeMechanics.some((m) => m.featureId === 'defense')).toBe(true);

    const unarmored = computeCharacterSheet(
      makeBaseState({
        armorId: 'none',
        hasShield: false,
        choices: {
          selections: { 'fighting-style-lv-1': ['defense-xphb'] },
          asiChoices: {},
        },
      }),
      compendium
    );
    // Unarmored 10 + DEX (+2) = 12 (Defense does NOT apply without armor)
    expect(unarmored.armorClass).toBe(12);
    expect(unarmored.activeMechanics.some((m) => m.featureId === 'defense')).toBe(false);
  });

  it('applies Barbarian Unarmored Defense (10 + DEX + CON, shield allowed) and Fast Movement', () => {
    const sheet = computeCharacterSheet(
      makeBaseState({
        classId: 'barbarian-xphb',
        level: 5,
        armorId: 'none',
        hasShield: true,
        baseAbilities: { str: 16, dex: 14, con: 16, int: 8, wis: 12, cha: 10 },
      }),
      compendium
    );
    // 10 + DEX (+2) + CON (+3) + Shield (+2) = 17
    expect(sheet.armorClass).toBe(17);
    // Base 30 + Fast Movement (+10) = 40
    expect(sheet.speed).toBe(40);
    // Lv1: 12 + 3 = 15; Lv2-5: 4 * (7 + 3) = 40 => 55 HP
    expect(sheet.maxHp).toBe(55);
  });

  it('applies Tough feat (+2 HP per level) from 2024 Farmer Origin Feat or ASI feat choice', () => {
    const farmerFighter = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        level: 5,
        classId: 'fighter-xphb',
        backgroundId: 'farmer-xphb', // Grants Tough Origin Feat!
        baseAbilities: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 },
      }),
      compendium
    );
    // Base HP: lv1 (10+2=12) + 4*(6+2=8) = 44; Tough (+2*5=10) => 54
    expect(farmerFighter.maxHp).toBe(54);
    expect(farmerFighter.activeFeats.some((f) => f.name === 'Tough')).toBe(true);
  });

  it('applies Bard Jack of All Trades (+half PB to non-proficient skills; Initiative in 2014 only)', () => {
    const bard2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        level: 5, // PB = +3, half PB = +1
        classId: 'bard-phb',
        backgroundId: 'acolyte-phb', // insight, religion
        baseAbilities: { str: 10, dex: 14, con: 12, int: 10, wis: 10, cha: 16 },
        choices: {
          selections: { 'class-skills': ['persuasion', 'performance', 'stealth'] },
          asiChoices: {},
        },
      }),
      compendium
    );

    const athletics = bard2014.skills.find((s) => s.key === 'athletics')!;
    const persuasion = bard2014.skills.find((s) => s.key === 'persuasion')!;
    expect(athletics.proficiency).toBe('half');
    expect(athletics.bonus).toBe(1); // STR 0 + floor(3/2)
    expect(persuasion.proficiency).toBe('proficient');
    expect(persuasion.bonus).toBe(6); // CHA +3 + PB +3
    // 2014 Jack of All Trades applies to Initiative: DEX (+2) + half PB (+1) = +3
    expect(bard2014.initiative).toBe(3);

    const bard2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        level: 5,
        classId: 'bard-xphb',
        backgroundId: 'acolyte-xphb',
        baseAbilities: { str: 10, dex: 14, con: 12, int: 10, wis: 10, cha: 16 },
      }),
      compendium
    );
    // 2024 Jack of All Trades does NOT add to Initiative
    expect(bard2024.initiative).toBe(2);
    expect(bard2024.skills.find((s) => s.key === 'athletics')!.bonus).toBe(1);
  });

  it('reactively unlocks slots and updates Spell Save DC & Spell Slots across 2014 vs 2024', () => {
    // Paladin lv 1: 2014 has NO spell slots; 2024 has two 1st-level slots!
    const paladin2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        level: 1,
        classId: 'paladin-phb',
        baseAbilities: { str: 16, dex: 10, con: 14, int: 8, wis: 10, cha: 16 },
      }),
      compendium
    );
    expect(paladin2014.spellcasting.enabled).toBe(false);
    expect(paladin2014.spellcasting.spellSlots[0]).toBe(0);

    const paladin2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        level: 1,
        classId: 'paladin-xphb',
        baseAbilities: { str: 16, dex: 10, con: 14, int: 8, wis: 10, cha: 16 },
      }),
      compendium
    );
    expect(paladin2024.spellcasting.enabled).toBe(true);
    expect(paladin2024.spellcasting.spellSlots[0]).toBe(2);
    expect(paladin2024.spellcasting.spellSaveDC).toBe(13); // 8 + 2 PB + 3 CHA

    // Fighter Lv 4 unlocks ASI slot and +2 INT raises Eldritch Knight Spell Save DC live!
    const ekLv4 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        level: 4,
        classId: 'fighter-xphb',
        subclassId: 'fighter-eldritch-knight-xphb',
        baseAbilities: { str: 16, dex: 12, con: 14, int: 14, wis: 10, cha: 8 },
        choices: {
          selections: {},
          asiChoices: {
            'asi-lv-4': { mode: 'asi', asiIncreases: { int: 2 } },
          },
        },
      }),
      compendium
    );
    expect(ekLv4.abilities.int.total).toBe(16);
    expect(ekLv4.spellcasting.enabled).toBe(true);
    expect(ekLv4.spellcasting.spellSlots[0]).toBe(3); // 1/3 caster at lv 4 => effective lv 2 => 3 1st-level slots
    expect(ekLv4.spellcasting.spellSaveDC).toBe(13); // 8 + 2 PB + 3 INT
    expect(ekLv4.choiceSlots.some((s) => s.id === 'asi-lv-4')).toBe(true);
    expect(ekLv4.choiceSlots.some((s) => s.id === 'spells')).toBe(true);
  });
});
