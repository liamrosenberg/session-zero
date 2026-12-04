import fs from 'node:fs/promises';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CompendiumData } from '../types/compendium';
import type { CharacterState } from '../types/character';
import { computeCharacterSheet } from './calculator';
import { normalizeCharacterState } from '../persistence/normalizer';

let compendium: CompendiumData;

beforeAll(async () => {
  const dir = path.resolve('public/data');
  const [manifest, classes, races, backgrounds, feats, spells, optionalFeatures, items] =
    await Promise.all([
      fs.readFile(path.join(dir, 'manifest.json'), 'utf-8').then(JSON.parse),
      fs.readFile(path.join(dir, 'classes.json'), 'utf-8').then(JSON.parse),
      fs.readFile(path.join(dir, 'races.json'), 'utf-8').then(JSON.parse),
      fs.readFile(path.join(dir, 'backgrounds.json'), 'utf-8').then(JSON.parse),
      fs.readFile(path.join(dir, 'feats.json'), 'utf-8').then(JSON.parse),
      fs.readFile(path.join(dir, 'spells.json'), 'utf-8').then(JSON.parse),
      fs.readFile(path.join(dir, 'optionalfeatures.json'), 'utf-8').then(JSON.parse),
      fs.readFile(path.join(dir, 'items.json'), 'utf-8').then(JSON.parse),
    ]);
  compendium = { manifest, classes, races, backgrounds, feats, spells, optionalFeatures, items };
});

function makeBaseState(overrides: Partial<CharacterState> = {}): CharacterState {
  return {
    id: 'test-char',
    name: 'Test Hero',
    ruleset: '2024',
    speciesId: 'human-xphb',
    speciesSubOptionId: null,
    classes: [{ classId: 'fighter-xphb', subclassId: null, level: 1 }],
    backgroundId: 'soldier-xphb',
    baseAbilities: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 },
    armorId: 'none',
    hasShield: false,
    inventory: [],
    currency: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 },
    hpMethod: 'average',
    hpRolls: [],
    customBaseHp: null,
    notes: '',
    choices: {
      selections: {},
      asiChoices: {},
    },
    ...overrides,
  };
}

describe('Reactive Character Engine (All 8 Phase-2 Fixes)', () => {
  it('supports 2024 Tiefling Fiendish Legacy sub-options and unlocks level-scaled innate species spells', () => {
    const lv1 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'tiefling-xphb',
        speciesSubOptionId: 'tiefling-xphb-infernal',
        classes: [{ classId: 'fighter-xphb', subclassId: null, level: 1 }],
      }),
      compendium
    );
    expect(lv1.species?.subOptionName).toBe('Infernal');
    // Non-caster Fighter still shows Spellcasting because of innate Species spells!
    expect(lv1.spellcasting.enabled).toBe(true);
    const lv1Names = lv1.spellcasting.innateSpells.map((s) => s.name);
    expect(lv1Names).toContain('Fire Bolt');
    expect(lv1Names).toContain('Thaumaturgy');
    expect(lv1Names).not.toContain('Hellish Rebuke');

    const lv5 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'tiefling-xphb',
        speciesSubOptionId: 'tiefling-xphb-infernal',
        classes: [{ classId: 'fighter-xphb', subclassId: null, level: 5 }],
      }),
      compendium
    );
    const lv5Names = lv5.spellcasting.innateSpells.map((s) => s.name);
    expect(lv5Names).toContain('Hellish Rebuke');
    expect(lv5Names).toContain('Darkness');
  });

  it('supports 2014 subraces (Elf -> Drow) including racial ASIs, 120 ft Darkvision, and innate spells', () => {
    const drow = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'elf-phb',
        speciesSubOptionId: 'elf-drow-phb',
        classes: [{ classId: 'rogue-phb', subclassId: null, level: 5 }],
        backgroundId: 'criminal-phb',
        baseAbilities: { str: 10, dex: 14, con: 12, int: 10, wis: 10, cha: 14 },
      }),
      compendium
    );
    expect(drow.abilities.dex.total).toBe(16); // +2 Elf
    expect(drow.abilities.cha.total).toBe(15); // +1 Drow
    expect(drow.species?.darkvision).toBe(120);
    expect(drow.spellcasting.innateSpells.map((s) => s.name)).toContain('Faerie Fire');
  });

  it('drives AC, Attacks, and Armor Proficiency warnings from equipped inventory items', () => {
    const chainMail = compendium.items.find(
      (i) => i.edition === '2024' && i.name === 'Chain Mail'
    )!;
    const shield = compendium.items.find((i) => i.edition === '2024' && i.name === 'Shield')!;
    const longsword = compendium.items.find(
      (i) => i.edition === '2024' && i.name === 'Longsword'
    )!;

    // Proficient Fighter with Chain Mail + Shield + Defense Fighting Style + Longsword
    const fighter = computeCharacterSheet(
      makeBaseState({
        classes: [{ classId: 'fighter-xphb', subclassId: null, level: 1 }],
        inventory: [
          { instanceId: 'i1', itemId: chainMail.id, quantity: 1, equipped: true },
          { instanceId: 'i2', itemId: shield.id, quantity: 1, equipped: true },
          { instanceId: 'i3', itemId: longsword.id, quantity: 1, equipped: true },
        ],
        choices: {
          selections: { 'fighting-style-fighter-xphb-lv-1': ['defense-xphb'] },
          asiChoices: {},
        },
      }),
      compendium
    );
    expect(fighter.armorClass).toBe(19); // 16 + 2 + 1 Defense
    expect(fighter.armorProficiencyWarning).toBeNull();
    expect(fighter.attacks).toHaveLength(1);
    expect(fighter.attacks[0].attackBonus).toBe(5); // STR +3 + PB +2
    expect(fighter.attacks[0].damage).toBe('1d8 + 3');

    // Non-proficient Wizard wearing Chain Mail triggers the 5e armor proficiency penalty warning
    const wizard = computeCharacterSheet(
      makeBaseState({
        classes: [{ classId: 'wizard-xphb', subclassId: null, level: 1 }],
        inventory: [{ instanceId: 'i1', itemId: chainMail.id, quantity: 1, equipped: true }],
      }),
      compendium
    );
    expect(wizard.armorProficiencies.heavy).toBe(false);
    expect(wizard.armorProficiencyWarning).toContain('Not proficient');
    expect(wizard.armorProficiencyWarning).toContain('cannot cast spells');
  });

  it('calculates Rolled and Custom HP modes with CON mod and Dwarven Toughness', () => {
    const dwarfRolled = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'dwarf-xphb', // Grants Dwarven Toughness (+1 HP per level)
        classes: [{ classId: 'fighter-xphb', subclassId: null, level: 3 }],
        baseAbilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
        hpMethod: 'rolled',
        hpRolls: [10, 8, 9], // Sum = 27
      }),
      compendium
    );
    // Rolls (27) + CON (+2 * 3 = 6) + Dwarven Toughness (+1 * 3 = 3) = 36
    expect(dwarfRolled.maxHp).toBe(36);

    const customHp = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'human-xphb',
        classes: [{ classId: 'fighter-xphb', subclassId: null, level: 4 }],
        baseAbilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
        hpMethod: 'custom',
        customBaseHp: 35,
      }),
      compendium
    );
    // Custom base (35) + CON (+2 * 4 = 8) = 43
    expect(customHp.maxHp).toBe(43);
  });

  it('injects Eldritch Invocation spells and attaches full Subclass Feature descriptions', () => {
    const warlock = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'warlock-xphb', subclassId: null, level: 2 }],
        choices: {
          selections: {
            'eldritch-invocations-warlock-xphb': ['armor-of-shadows-xphb', 'mask-of-many-faces-xphb'],
          },
          asiChoices: {},
        },
      }),
      compendium
    );
    const invSpellNames = warlock.spellcasting.innateSpells.map((s) => s.name);
    expect(invSpellNames).toContain('Mage Armor');
    expect(invSpellNames).toContain('Disguise Self');
    expect(warlock.activeOptionalFeatures).toHaveLength(2);

    // Subclass features have full descriptions
    const bmFighter = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [
          {
            classId: 'fighter-xphb',
            subclassId: 'fighter-battle-master-xphb',
            level: 3,
          },
        ],
      }),
      compendium
    );
    const scFeat = bmFighter.activeFeatures.find((f) => f.isSubclassFeature && f.name === 'Battle Master');
    expect(scFeat).toBeDefined();
    expect(scFeat!.description.length).toBeGreaterThan(200);
  });

  it('normalizes legacy single-class saves (with legacy armorId/hasShield & flattened speciesId)', () => {
    const legacySave = {
      id: 'legacy-uuid-1',
      name: 'Old Fighter',
      ruleset: '2014',
      speciesId: 'elf-drow-phb',
      level: 5,
      classId: 'fighter-phb',
      subclassId: 'fighter-champion-phb',
      backgroundId: 'soldier-phb',
      baseAbilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
      armorId: 'chain-mail',
      hasShield: true,
      hpMethod: 'average',
      notes: '',
      choices: {
        selections: { 'fighting-style-lv-1': ['defense-phb'] },
        asiChoices: { 'asi-lv-4': { mode: 'asi', asiIncreases: { str: 2 } } },
      },
    };

    const normalized = normalizeCharacterState(legacySave);
    expect(normalized.classes).toEqual([
      { classId: 'fighter-phb', subclassId: 'fighter-champion-phb', level: 5 },
    ]);
    expect(normalized.inventory.length).toBe(2); // Migrated Chain Mail + Shield

    const sheet = computeCharacterSheet(normalized, compendium);
    expect(sheet.species?.name).toBe('Elf');
    expect(sheet.species?.subOptionName).toBe('Drow');
    expect(sheet.abilities.str.total).toBe(18);
    expect(sheet.armorClass).toBe(19); // Chain Mail 16 + Shield 2 + Defense 1
  });
});
