import fs from 'node:fs/promises';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CompendiumData } from '../types/compendium';
import type { CharacterState } from '../types/character';
import { computeCharacterSheet } from './calculator';
import { computeCharacterSheetCore } from './calculatorCore';
import { resolveSheetChoiceSlots } from './choiceSlots';
import { getConditionSummary } from './constants';
import { normalizeOverlayFeatureId } from './mechanicsOverlay';
import {
  applyPersistentRageRefill,
  computeHitDiceAfterLongRest,
  incrementRelentlessRageDc,
} from './resources';
import { isHealingSpell } from './subclassMechanics';
import {
  applyCharacterVitalsAction,
  applyHpDelta,
  resolveNonStackingTempHp,
} from './vitals';
import {
  computeCompanionStats,
  computeWildShapeEffectiveAc,
  createCompanionFromTemplate,
  detectSuggestedCompanions,
  detectWildCompanionAccess,
  get2024WildShapeLimits,
  isMonsterEligibleForWildCompanion,
  isMonsterEligibleForWildShape,
} from '../rules/companions';
import { collectAvailableSources, getEditionSources, selectEntriesForRuleset } from '../data/sources';
import { filterAndRankBySearch, normalizeSearchText } from '../utils/search';
import {
  computeCantripScaling,
  computeSpellUpcastSummary,
  computeWizardSavantBudget,
  computeWizardSpellbookBudget,
  getAvailableCastSlotOptions,
  getDefaultCastSlotOption,
  getWizardSpellBudgetBlockReason,
} from './spellCasting';
import { normalizeCharacterState } from '../persistence/normalizer';
import { createDefaultCharacter } from '../data/defaultCharacter';
import {
  generateJoinCode,
  normalizeInitiativeState,
  sortCombatants,
} from '../persistence/campaigns';

let compendium: CompendiumData;

beforeAll(async () => {
  const dir = path.resolve('public/data');
  const [
    manifest,
    classes,
    races,
    backgrounds,
    feats,
    spells,
    optionalFeatures,
    items,
    magicItems,
  ] = await Promise.all([
    fs.readFile(path.join(dir, 'manifest.json'), 'utf-8').then(JSON.parse),
    fs.readFile(path.join(dir, 'classes.json'), 'utf-8').then(JSON.parse),
    fs.readFile(path.join(dir, 'races.json'), 'utf-8').then(JSON.parse),
    fs.readFile(path.join(dir, 'backgrounds.json'), 'utf-8').then(JSON.parse),
    fs.readFile(path.join(dir, 'feats.json'), 'utf-8').then(JSON.parse),
    fs.readFile(path.join(dir, 'spells.json'), 'utf-8').then(JSON.parse),
    fs.readFile(path.join(dir, 'optionalfeatures.json'), 'utf-8').then(JSON.parse),
    fs.readFile(path.join(dir, 'items.json'), 'utf-8').then(JSON.parse),
    fs.readFile(path.join(dir, 'magic-items.json'), 'utf-8').then(JSON.parse),
  ]);
  compendium = {
    manifest,
    classes,
    races,
    backgrounds,
    feats,
    spells,
    optionalFeatures,
    items: [...items, ...magicItems],
  };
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
    customItems: [],
    currency: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 },
    hpMethod: 'average',
    hpRolls: [],
    customBaseHp: null,
    currentHp: null,
    tempHp: 0,
    deathSaves: { successes: 0, failures: 0 },
    conditions: [],
    exhaustion: 0,
    heroicInspiration: false,
    activeBuffs: [],
    concentratingSpell: null,
    expendedSpellSlots: {},
    expendedPactSlots: 0,
    expendedMysticArcanum: {},
    expendedResources: {},
    expendedHitDice: {},
    wizardSpellbook: [],
    customResources: [],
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
    expect(fighter.attacks).toHaveLength(2); // Longsword + built-in Unarmed Strike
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

  it('triggers Draconic Resilience Active Mechanics for both 2024 (10+DEX+CHA) and 2014 (13+DEX)', () => {
    const sorc2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'human-xphb',
        classes: [
          { classId: 'sorcerer-xphb', subclassId: 'sorcerer-draconic-xphb', level: 5 },
        ],
        baseAbilities: { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 18 },
      }),
      compendium
    );
    // 2024 Draconic Resilience: unarmored AC = 10 + DEX (+2) + CHA (+4) = 16; HP += 5
    expect(sorc2024.armorClass).toBe(16);
    expect(sorc2024.activeMechanics.some((m) => m.featureId === 'draconic-resilience')).toBe(true);
    // Base Sorcerer lv5 HP (d6, +2 CON): (6+2) + 4*(4+2) = 32; +5 Draconic Resilience = 37
    expect(sorc2024.maxHp).toBe(37);

    const sorc2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'human-phb',
        classes: [
          { classId: 'sorcerer-phb', subclassId: 'sorcerer-draconic-phb', level: 5 },
        ],
        baseAbilities: { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 18 },
      }),
      compendium
    );
    // Human (PHB) gives +1 to all abilities -> DEX 15 (+2), CON 15 (+2)
    // 2014 Draconic Resilience: unarmored AC = 13 + DEX (+2) = 15; HP += 5
    expect(sorc2014.armorClass).toBe(15);
    expect(sorc2014.activeMechanics.some((m) => m.featureId === 'draconic-resilience')).toBe(true);
  });

  it('surfaces 2024 Warlock always-prepared Patron spells and 2014 Warlock Expanded Patron spells', () => {
    const warlock2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'warlock-xphb', subclassId: 'warlock-fiend-xphb', level: 5 }],
      }),
      compendium
    );
    const subNames = warlock2024.spellcasting.subclassSpells.map((s) => s.name);
    expect(subNames).toContain('Burning Hands');
    expect(subNames).toContain('Fireball');

    const warlock2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'warlock-phb', subclassId: 'warlock-fiend-phb', level: 5 }],
      }),
      compendium
    );
    const expNames = warlock2014.spellcasting.expandedPatronSpells.map((s) => s.name);
    expect(expNames).toContain('Fireball');
    const spellSlot = warlock2014.choiceSlots.find((s) => s.id === 'spells-warlock-phb');
    expect(spellSlot?.options.some((o) => o.label.includes('Fireball') && o.label.includes('Patron'))).toBe(
      true
    );
  });

  it('applies custom magical items (+2 weapon, Ring of Protection) to Attacks, AC, and Saves', () => {
    const sheet = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'fighter-xphb', subclassId: null, level: 5 }],
        baseAbilities: { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 10 },
        customItems: [
          {
            id: 'custom-sword',
            name: '+2 Flame Longsword',
            category: 'weapon',
            weaponCategory: 'martial',
            weaponRangeType: 'melee',
            damage: '1d8',
            damageType: 'Slashing',
            magicBonus: 2,
          },
          {
            id: 'custom-ring',
            name: 'Ring of Protection',
            category: 'gear',
            acBonus: 1,
            savingThrowBonus: 1,
            requiresAttunement: true,
          },
        ],
        inventory: [
          { instanceId: 'inv-1', itemId: 'custom-sword', quantity: 1, equipped: true },
          { instanceId: 'inv-2', itemId: 'custom-ring', quantity: 1, equipped: true, attuned: true },
        ],
      }),
      compendium
    );

    // Unarmored 10 + DEX (+2) + Ring (+1) = 13
    expect(sheet.armorClass).toBe(13);
    // INT save: 0 + Ring (+1) = +1
    expect(sheet.savingThrows.int.bonus).toBe(1);
    // Attack: STR (+3) + PB (+3 at lv 5) + Magic (+2) = +8; Damage: 1d8 + 5
    expect(sheet.attacks[0].attackBonus).toBe(8);
    expect(sheet.attacks[0].damage).toBe('1d8 + 5');
  });

  it('computes class resource pools (Rage, Lay on Hands, Channel Divinity, Second Wind, Action Surge)', () => {
    const paladinFighter = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [
          { classId: 'paladin-xphb', subclassId: null, level: 4 },
          { classId: 'fighter-xphb', subclassId: null, level: 2 },
        ],
        expendedResources: { 'paladin-lay-on-hands': 7, 'fighter-action-surge': 1 },
      }),
      compendium
    );

    const loh = paladinFighter.resources.find((r) => r.id === 'paladin-lay-on-hands')!;
    expect(loh.max).toBe(20);
    expect(loh.remaining).toBe(13);
    expect(loh.useCounter).toBe(true);
    expect(loh.recharge).toBe('long');

    const surge = paladinFighter.resources.find((r) => r.id === 'fighter-action-surge')!;
    expect(surge.max).toBe(1);
    expect(surge.remaining).toBe(0);
    expect(surge.recharge).toBe('short');

    const cd = paladinFighter.resources.find((r) => r.id === 'paladin-channel-divinity')!;
    expect(cd.max).toBe(2);
    expect(cd.recharge).toBe('short-1-long-all');
  });

  it('unlocks 2024 Weapon Masteries and attaches mastery badge + description to mastered weapons', () => {
    const longsword = compendium.items.find(
      (i) => i.edition === '2024' && i.name === 'Longsword'
    )!;
    const sheet = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'fighter-xphb', subclassId: null, level: 4 }],
        inventory: [{ instanceId: 'w1', itemId: longsword.id, quantity: 1, equipped: true }],
        choices: {
          selections: { 'weapon-masteries': ['longsword'] },
          asiChoices: {},
        },
      }),
      compendium
    );

    const masterySlot = sheet.choiceSlots.find((s) => s.id === 'weapon-masteries');
    expect(masterySlot?.maxSelections).toBe(4); // Fighter Lv 4 gets 4 masteries
    expect(sheet.attacks[0].masteryName).toBe('Sap');
    expect(sheet.attacks[0].masteryDescription).toContain('Disadvantage');
  });

  it('tracks mixed multiclass Hit Dice pools and recovers properly on 2024 vs 2014 Long Rest', () => {
    const mc = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [
          { classId: 'fighter-phb', subclassId: null, level: 4 },
          { classId: 'rogue-phb', subclassId: null, level: 2 },
        ],
        expendedHitDice: { d10: 2, d8: 2 },
      }),
      compendium
    );

    expect(mc.hitDicePools).toEqual([
      { die: 'd10', faces: 10, total: 4, expended: 2, remaining: 2 },
      { die: 'd8', faces: 8, total: 2, expended: 2, remaining: 0 },
    ]);

    // 2014 Long Rest: total 6 dice -> recovers 3 (2×d10 + 1×d8), leaving 1×d8 spent
    const after2014 = computeHitDiceAfterLongRest(mc.hitDicePools, '2014');
    expect(after2014).toEqual({ d8: 1 });

    // 2024 Long Rest: recovers ALL spent Hit Dice
    const after2024 = computeHitDiceAfterLongRest(mc.hitDicePools, '2024');
    expect(after2024).toEqual({});
  });

  it('includes full expandable spell metadata (range, components, duration, description, atHigherLevels)', () => {
    const fireball = compendium.spells.find(
      (s) => s.edition === '2024' && s.name === 'Fireball'
    )!;
    const wizard = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: null, level: 5 }],
        choices: {
          selections: { 'spells-wizard-xphb': [fireball.id] },
          asiChoices: {},
        },
      }),
      compendium
    );

    const fb = wizard.spellcasting.selectedSpells[0];
    expect(fb.name).toBe('Fireball');
    expect(fb.range).toBe('150 feet');
    expect(fb.components).toContain('V');
    expect(fb.description).toContain('8d6');
    expect(fb.atHigherLevels).toContain('1d6');
  });

  it('wires Eldritch Invocations: Agonizing Blast (2014 & 2024), Pact of the Blade, Devil Sight, Eldritch Mind, and Lessons of the First Ones', () => {
    const greatsword = compendium.items.find(
      (i) => i.edition === '2024' && i.name === 'Greatsword'
    )!;
    const fireBolt = compendium.spells.find(
      (s) => s.edition === '2024' && s.name === 'Eldritch Blast'
    )!;
    const toughFeat = compendium.feats.find(
      (f) => f.edition === '2024' && f.name === 'Tough'
    )!;

    const warlock2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'warlock-xphb', subclassId: null, level: 5 }],
        baseAbilities: { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 18 },
        inventory: [
          {
            instanceId: 'pact-gs',
            itemId: greatsword.id,
            quantity: 1,
            equipped: true,
            isPactWeapon: true,
          },
        ],
        choices: {
          selections: {
            'eldritch-invocations-warlock-xphb': [
              'agonizing-blast-xphb',
              'repelling-blast-xphb',
              'pact-of-the-blade-xphb',
              'devils-sight-xphb',
              'eldritch-mind-xphb',
              'lessons-of-the-first-ones-xphb',
            ],
            'agonizing-blast-cantrip': [fireBolt.id],
            'repelling-blast-cantrip': [fireBolt.id],
            'lessons-origin-feat': [toughFeat.id],
          },
          asiChoices: {},
        },
      }),
      compendium
    );

    expect(warlock2024.hasPactOfTheBlade).toBe(true);
    // Pact Weapon Greatsword: Warlock normally lacks martial weapon prof & has -1 STR,
    // but Pact of the Blade grants proficiency (+3 PB) and uses CHA (+4) -> +7 to hit, 2d6 + 4
    const gsAtk = warlock2024.attacks.find((a) => a.name === 'Greatsword')!;
    expect(gsAtk.proficient).toBe(true);
    expect(gsAtk.abilityUsed).toBe('cha');
    expect(gsAtk.attackBonus).toBe(7);
    expect(gsAtk.damage).toBe('2d6 + 4');
    expect(gsAtk.isPactWeapon).toBe(true);

    // Agonizing + Repelling Blast on Eldritch Blast at Lv 5 -> +7 to hit, 1d10 + 4, 2 beams
    const ebAtk = warlock2024.attacks.find((a) => a.name === 'Eldritch Blast')!;
    expect(ebAtk.isSpellAttack).toBe(true);
    expect(ebAtk.attackBonus).toBe(7);
    expect(ebAtk.damage).toBe('1d10 + 4');
    expect(ebAtk.notes).toContain('2 beams');
    expect(ebAtk.notes?.some((n) => n.includes('Agonizing Blast'))).toBe(true);
    expect(ebAtk.notes?.some((n) => n.includes('Repelling Blast'))).toBe(true);

    // Devil's Sight in Senses, Eldritch Mind in Active Mechanics
    expect(warlock2024.senses.some((s) => s.includes("Devil's Sight 120 ft"))).toBe(true);
    expect(warlock2024.activeMechanics.some((m) => m.featureId === 'eldritch-mind')).toBe(true);

    // Lessons of the First Ones unlocks Origin Feat slot and Tough applies +10 HP at Lv 5
    expect(warlock2024.choiceSlots.some((s) => s.id === 'lessons-origin-feat')).toBe(true);
    expect(warlock2024.activeFeats.some((f) => f.id === toughFeat.id)).toBe(true);
    expect(warlock2024.hpBreakdown.some((line) => line.includes('Tough'))).toBe(true);

    // 2014 Agonizing Blast automatically targets Eldritch Blast without a cantrip picker
    const warlock2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'elf-phb',
        classes: [{ classId: 'warlock-phb', subclassId: null, level: 2 }],
        baseAbilities: { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 16 },
        choices: {
          selections: {
            'eldritch-invocations-warlock-phb': ['agonizing-blast-phb'],
          },
          asiChoices: {},
        },
      }),
      compendium
    );
    const eb2014 = warlock2014.attacks.find((a) => a.name === 'Eldritch Blast')!;
    expect(eb2014.damage).toBe('1d10 + 3');
    expect(warlock2014.choiceSlots.some((s) => s.id === 'agonizing-blast-cantrip')).toBe(false);
  });

  it('applies Fighting Style modifiers (Archery, Dueling, Thrown, Two-Weapon, Blind Fighting)', () => {
    const longbow = compendium.items.find((i) => i.edition === '2024' && i.name === 'Longbow')!;
    const javelin = compendium.items.find((i) => i.edition === '2024' && i.name === 'Javelin')!;
    const shortsword = compendium.items.find(
      (i) => i.edition === '2024' && i.name === 'Shortsword'
    )!;

    const archer = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'fighter-xphb', subclassId: null, level: 1 }],
        baseAbilities: { str: 14, dex: 16, con: 14, int: 10, wis: 10, cha: 8 },
        inventory: [{ instanceId: 'bow', itemId: longbow.id, quantity: 1, equipped: true }],
        choices: {
          selections: { 'fighting-style-fighter-xphb-lv-1': ['archery-xphb'] },
          asiChoices: {},
        },
      }),
      compendium
    );
    // DEX +3 + PB +2 + Archery +2 = +7
    expect(archer.attacks[0].attackBonus).toBe(7);
    expect(archer.attacks[0].notes).toContain('Archery +2');

    const thrower = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'fighter-xphb', subclassId: null, level: 1 }],
        baseAbilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
        inventory: [{ instanceId: 'jav', itemId: javelin.id, quantity: 2, equipped: true }],
        choices: {
          selections: { 'fighting-style-fighter-xphb-lv-1': ['thrown-weapon-fighting-xphb'] },
          asiChoices: {},
        },
      }),
      compendium
    );
    // STR +3 + Thrown +2 = +5 damage
    expect(thrower.attacks[0].damage).toBe('1d6 + 5');
    expect(thrower.attacks[0].notes).toContain('Thrown +2 dmg');

    const twf = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'fighter-xphb', subclassId: null, level: 1 }],
        inventory: [{ instanceId: 'ss', itemId: shortsword.id, quantity: 2, equipped: true }],
        choices: {
          selections: { 'fighting-style-fighter-xphb-lv-1': ['two-weapon-fighting-xphb'] },
          asiChoices: {},
        },
      }),
      compendium
    );
    expect(twf.attacks[0].notes).toContain('Two-Weapon (+mod off-hand)');

    const blindFighter = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'fighter-xphb', subclassId: null, level: 1 }],
        choices: {
          selections: { 'fighting-style-fighter-xphb-lv-1': ['blind-fighting-xphb'] },
          asiChoices: {},
        },
      }),
      compendium
    );
    expect(blindFighter.senses).toContain('Blindsight 10 ft');
  });

  it('unlocks cross-list spells for Blessed Warrior, Druidic Warrior, Pact of the Tome, and Magic Initiate', () => {
    const guidance = compendium.spells.find((s) => s.edition === '2024' && s.name === 'Guidance')!;
    const sacredFlame = compendium.spells.find(
      (s) => s.edition === '2024' && s.name === 'Sacred Flame'
    )!;
    const shieldSpell = compendium.spells.find((s) => s.edition === '2024' && s.name === 'Shield')!;
    const fireBolt = compendium.spells.find((s) => s.edition === '2024' && s.name === 'Fire Bolt')!;
    const magicInitiate = compendium.feats.find(
      (f) => f.edition === '2024' && f.name === 'Magic Initiate'
    )!;

    const paladin = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'paladin-xphb', subclassId: null, level: 2 }],
        choices: {
          selections: {
            'fighting-style-paladin-xphb-lv-2': ['blessed-warrior-xphb'],
            'blessed-warrior-cantrips': [guidance.id, sacredFlame.id],
            'species-bonus-feat': [magicInitiate.id],
            'magic-initiate-class': ['wizard'],
            'magic-initiate-cantrips': [fireBolt.id],
            'magic-initiate-spell': [shieldSpell.id],
          },
          asiChoices: {},
        },
      }),
      compendium
    );

    expect(paladin.choiceSlots.some((s) => s.id === 'blessed-warrior-cantrips')).toBe(true);
    expect(paladin.choiceSlots.some((s) => s.id === 'magic-initiate-class')).toBe(true);
    expect(paladin.choiceSlots.some((s) => s.id === 'magic-initiate-spell')).toBe(true);

    const innateNames = paladin.spellcasting.innateSpells.map((s) => s.name);
    expect(innateNames).toContain('Guidance');
    expect(innateNames).toContain('Sacred Flame');
    expect(innateNames).toContain('Fire Bolt');
    expect(innateNames).toContain('Shield');
    // Magic Initiate also adds a 1/LR free cast resource
    expect(paladin.resources.some((r) => r.id === 'feat-magic-initiate')).toBe(true);
  });

  it('computes Feat resources (Lucky PB in 2024 vs 3 in 2014, Fey Touched, Metamagic Adept)', () => {
    const lucky2024 = compendium.feats.find((f) => f.edition === '2024' && f.name === 'Lucky')!;
    const feyTouched2024 = compendium.feats.find(
      (f) => f.edition === '2024' && f.name === 'Fey-Touched'
    );
    const lucky2014 = compendium.feats.find((f) => f.edition === '2014' && f.name === 'Lucky')!;

    const hero2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'human-xphb',
        classes: [{ classId: 'fighter-xphb', subclassId: null, level: 9 }], // PB = 4
        choices: {
          selections: { 'species-bonus-feat': [lucky2024.id] },
          asiChoices: feyTouched2024
            ? { 'asi-fighter-xphb-lv-4': { mode: 'feat', featId: feyTouched2024.id } }
            : {},
        },
      }),
      compendium
    );
    const luckRes2024 = hero2024.resources.find((r) => r.id === 'feat-lucky')!;
    expect(luckRes2024.max).toBe(4); // PB = 4 in 2024
    expect(luckRes2024.recharge).toBe('long');

    const hero2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'human-phb',
        speciesSubOptionId: 'human-variant-phb',
        classes: [{ classId: 'fighter-phb', subclassId: null, level: 9 }], // PB = 4
        choices: {
          selections: { 'species-bonus-feat': [lucky2014.id] },
          asiChoices: {},
        },
      }),
      compendium
    );
    const luckRes2014 = hero2014.resources.find((r) => r.id === 'feat-lucky')!;
    expect(luckRes2014.max).toBe(3); // Fixed 3 in 2014
  });

  it('extracts Damage Resistances from species/lineages and starting equipment packages from classes/backgrounds', () => {
    const infernalTiefling = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'tiefling-xphb',
        speciesSubOptionId: 'tiefling-xphb-infernal',
      }),
      compendium
    );
    expect(infernalTiefling.defenses.resistances).toContain('Fire');

    const dwarf = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'dwarf-xphb',
      }),
      compendium
    );
    expect(dwarf.defenses.resistances).toContain('Poison');

    const redDragonborn = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'dragonborn-xphb',
        speciesSubOptionId: 'dragonborn-xphb-red',
      }),
      compendium
    );
    expect(redDragonborn.defenses.resistances).toContain('Fire');

    // Starting equipment packages present on Fighter and Soldier
    const fighter2024 = compendium.classes.find((c) => c.id === 'fighter-xphb')!;
    const soldier2024 = compendium.backgrounds.find((b) => b.id === 'soldier-xphb')!;
    expect((fighter2024.startingEquipment?.length ?? 0)).toBeGreaterThanOrEqual(2);
    expect((soldier2024.startingEquipment?.length ?? 0)).toBeGreaterThanOrEqual(2);
  });

  it('unlocks Human bonus Origin Feat (2024 Versatile) and Variant Human Level 1 Feat (2014)', () => {
    const human2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'human-xphb',
      }),
      compendium
    );
    const slot2024 = human2024.choiceSlots.find((s) => s.id === 'species-bonus-feat');
    expect(slot2024).toBeDefined();
    expect(slot2024?.kind).toBe('origin-feat');
    expect(slot2024?.options.length).toBeGreaterThan(5);

    const variantHuman2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'human-phb',
        speciesSubOptionId: 'human-variant-phb',
      }),
      compendium
    );
    const slot2014 = variantHuman2014.choiceSlots.find((s) => s.id === 'species-bonus-feat');
    expect(slot2014).toBeDefined();
    expect(slot2014?.options.length).toBeGreaterThan(20);
  });

  it('supports Sorcerer Metamagic choices (2024 vs 2014 scaling & SP costs) and Warlock Mystic Arcanum', () => {
    const quickened = compendium.optionalFeatures.find(
      (o) => o.edition === '2024' && o.name === 'Quickened Spell'
    )!;
    const sorc2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'sorcerer-xphb', subclassId: null, level: 10 }],
        choices: {
          selections: { 'metamagic-sorcerer-xphb': [quickened.id] },
          asiChoices: {},
        },
      }),
      compendium
    );
    const mmSlot2024 = sorc2024.choiceSlots.find((s) => s.id === 'metamagic-sorcerer-xphb');
    expect(mmSlot2024?.maxSelections).toBe(4); // 2024 Sorcerer Lv 10 gets 4 Metamagics
    expect(sorc2024.activeOptionalFeatures[0].costLabel).toBe('2 SP');
    expect(sorc2024.activeOptionalFeatures[0].categoryLabel).toBe('Metamagic');

    const sorc2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'sorcerer-phb', subclassId: null, level: 10 }],
      }),
      compendium
    );
    const mmSlot2014 = sorc2014.choiceSlots.find((s) => s.id === 'metamagic-sorcerer-phb');
    expect(mmSlot2014?.maxSelections).toBe(3); // 2014 Sorcerer Lv 10 gets 3 Metamagics

    // Warlock Mystic Arcanum at Lv 17 unlocks 6th/7th/8th/9th slots and tracks expenditure
    const lv6WarlockSpell = compendium.spells.find(
      (s) => s.edition === '2024' && s.level === 6 && s.classes.includes('warlock')
    )!;
    const warlock17 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'warlock-xphb', subclassId: null, level: 17 }],
        expendedMysticArcanum: { 6: true },
        choices: {
          selections: { 'mystic-arcanum-warlock-xphb-lv-6': [lv6WarlockSpell.id] },
          asiChoices: {},
        },
      }),
      compendium
    );
    expect(warlock17.choiceSlots.some((s) => s.id === 'mystic-arcanum-warlock-xphb-lv-6')).toBe(true);
    expect(warlock17.choiceSlots.some((s) => s.id === 'mystic-arcanum-warlock-xphb-lv-9')).toBe(true);
    expect(warlock17.spellcasting.mysticArcanum).toHaveLength(1);
    expect(warlock17.spellcasting.mysticArcanum[0].expended).toBe(true);
  });

  it('supports all Fighter subclasses (Battle Master, Champion, Eldritch Knight, Psi Warrior, Rune Knight, Arcane Archer, Samurai, Echo Knight, Cavalier)', () => {
    const longsword = compendium.items.find((i) => i.edition === '2024' && i.name === 'Longsword')!;

    // Battle Master: Maneuvers + Superiority Dice
    const bm = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'fighter-xphb', subclassId: 'fighter-battle-master-xphb', level: 7 }],
      }),
      compendium
    );
    expect(bm.choiceSlots.find((s) => s.id === 'maneuvers-fighter-xphb')?.maxSelections).toBe(5);
    expect(bm.resources.find((r) => r.id === 'fighter-superiority-dice')?.max).toBe(5);

    // Champion Lv 15: Superior Critical 18-20 on attacks
    const champ = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'fighter-xphb', subclassId: 'fighter-champion-xphb', level: 15 }],
        inventory: [{ instanceId: 'w1', itemId: longsword.id, quantity: 1, equipped: true }],
      }),
      compendium
    );
    expect(champ.attacks[0].critRange).toBe(18);
    expect(champ.attacks[0].notes).toContain('Crit 18–20');

    // Eldritch Knight: 1/3 casting + Weapon Bond
    const ek = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'fighter-xphb', subclassId: 'fighter-eldritch-knight-xphb', level: 3 }],
        inventory: [
          {
            instanceId: 'w1',
            itemId: longsword.id,
            quantity: 1,
            equipped: true,
            isBondedWeapon: true,
          },
        ],
      }),
      compendium
    );
    expect(ek.hasWeaponBond).toBe(true);
    expect(ek.spellcasting.enabled).toBe(true);
    expect(ek.attacks[0].isBondedWeapon).toBe(true);

    // Psi Warrior, Rune Knight, Arcane Archer, Samurai, Echo Knight, Cavalier resources & pickers
    const psi = computeCharacterSheet(
      makeBaseState({
        classes: [{ classId: 'fighter-xphb', subclassId: 'fighter-psi-warrior-xphb', level: 5 }],
      }),
      compendium
    );
    expect(psi.resources.find((r) => r.id === 'fighter-psionic-energy-dice')?.max).toBe(6);

    const rk = computeCharacterSheet(
      makeBaseState({
        classes: [{ classId: 'fighter-xphb', subclassId: 'fighter-rune-knight-tce', level: 7 }],
      }),
      compendium
    );
    expect(rk.resources.some((r) => r.id === 'fighter-giants-might')).toBe(true);
    expect(rk.choiceSlots.find((s) => s.id === 'runes-fighter-xphb')?.maxSelections).toBe(3);

    const aa = computeCharacterSheet(
      makeBaseState({
        classes: [{ classId: 'fighter-xphb', subclassId: 'fighter-arcane-archer-xge', level: 3 }],
      }),
      compendium
    );
    expect(aa.resources.find((r) => r.id === 'fighter-arcane-shots')?.max).toBe(2);
    expect(aa.choiceSlots.find((s) => s.id === 'arcane-shots-fighter-xphb')?.maxSelections).toBe(2);

    const sam = computeCharacterSheet(
      makeBaseState({
        classes: [{ classId: 'fighter-xphb', subclassId: 'fighter-samurai-xge', level: 3 }],
      }),
      compendium
    );
    expect(sam.resources.find((r) => r.id === 'fighter-fighting-spirit')?.max).toBe(3);

    const echo = computeCharacterSheet(
      makeBaseState({
        classes: [{ classId: 'fighter-xphb', subclassId: 'fighter-echo-knight-egw', level: 3 }],
      }),
      compendium
    );
    expect(echo.resources.some((r) => r.id === 'fighter-unleash-incarnation')).toBe(true);
  });

  it('implements 2024 Cleric Divine Order (Protector & Thaumaturge), Multiclass Prerequisites, and Wizard Spellbook', () => {
    const protector = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'cleric-xphb', subclassId: null, level: 1 }],
        choices: {
          selections: { 'cleric-divine-order': ['protector'] },
          asiChoices: {},
        },
      }),
      compendium
    );
    expect(protector.armorProficiencies.heavy).toBe(true);
    expect(protector.proficiencies.weapons).toContain('martial');

    const guidance = compendium.spells.find((s) => s.edition === '2024' && s.name === 'Guidance')!;
    const thaumaturge = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'cleric-xphb', subclassId: null, level: 1 }],
        baseAbilities: { str: 10, dex: 12, con: 14, int: 10, wis: 16, cha: 10 },
        choices: {
          selections: {
            'cleric-divine-order': ['thaumaturge'],
            'cleric-thaumaturge-cantrip': [guidance.id],
          },
          asiChoices: {},
        },
      }),
      compendium
    );
    expect(thaumaturge.armorProficiencies.heavy).toBe(false);
    expect(thaumaturge.skills.find((s) => s.key === 'arcana')?.bonus).toBe(3); // +0 INT +3 WIS
    expect(thaumaturge.skills.find((s) => s.key === 'religion')?.bonus).toBe(3);
    expect(thaumaturge.spellcasting.innateSpells.map((s) => s.name)).toContain('Guidance');

    // Multiclass Prerequisite Validation (non-blocking warning)
    const badMc = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [
          { classId: 'fighter-xphb', subclassId: null, level: 2 },
          { classId: 'paladin-xphb', subclassId: null, level: 1 },
        ],
        baseAbilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 }, // CHA 8 < 13!
      }),
      compendium
    );
    expect(badMc.classes[0].prerequisiteWarning).toBeNull();
    expect(badMc.classes[1].prerequisiteWarning).toContain('CHA 13');
    expect(badMc.multiclassWarnings.length).toBe(1);

    // Wizard Spellbook vs Prepared Spells (with Ritual badge on unprepared rituals)
    const detectMagic = compendium.spells.find(
      (s) => s.edition === '2024' && s.name === 'Detect Magic'
    )!;
    const shieldSpell = compendium.spells.find((s) => s.edition === '2024' && s.name === 'Shield')!;
    const wizard = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: null, level: 1 }],
        wizardSpellbook: [detectMagic.id, shieldSpell.id],
        choices: {
          selections: { 'spells-wizard-xphb': [shieldSpell.id] },
          asiChoices: {},
        },
      }),
      compendium
    );
    expect(wizard.spellcasting.wizardSpellbook).toHaveLength(2);
    expect(wizard.spellcasting.wizardSpellbookExpectedCount).toBe(6);
    expect(wizard.spellcasting.wizardPreparedLimit).toBe(4); // 2024 Wizard Lv 1 table = 4
    const dmEntry = wizard.spellcasting.wizardSpellbook.find((s) => s.id === detectMagic.id)!;
    expect(dmEntry.prepared).toBe(false);
    expect(dmEntry.ritual).toBe(true);
    expect(wizard.spellcasting.selectedSpells.map((s) => s.id)).toEqual([shieldSpell.id]);
  });

  it('applies Magic Item bonuses, enforces Attunement limits, and calculates Monk/Unarmed Strike attacks', () => {
    const cloak = compendium.items.find(
      (i) => i.edition === '2024' && i.name === 'Cloak of Protection'
    )!;
    const ring = compendium.items.find(
      (i) => i.edition === '2024' && i.name === 'Ring of Protection'
    )!;
    const wand = compendium.items.find(
      (i) => i.edition === '2024' && i.name === '+1 Wand of the War Mage'
    )!;
    const sunBlade = compendium.items.find((i) => i.edition === '2024' && i.name === 'Sun Blade')!;

    const mage = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: null, level: 5 }],
        baseAbilities: { str: 8, dex: 14, con: 14, int: 18, wis: 10, cha: 10 },
        inventory: [
          { instanceId: 'm1', itemId: cloak.id, quantity: 1, equipped: true, attuned: true },
          { instanceId: 'm2', itemId: ring.id, quantity: 1, equipped: true, attuned: true },
          { instanceId: 'm3', itemId: wand.id, quantity: 1, equipped: true, attuned: true },
          { instanceId: 'm4', itemId: sunBlade.id, quantity: 1, equipped: true, attuned: true },
        ],
      }),
      compendium
    );
    // Cloak (+1 AC, +1 saves) + Ring (+1 AC, +1 saves) = +2 AC (10 + 2 DEX + 2 = 14)
    expect(mage.armorClass).toBe(14);
    expect(mage.savingThrows.con.bonus).toBe(4); // +2 CON +2 Cloak/Ring
    // Wand of the War Mage (+1 spell attack): PB 3 + INT 4 + 1 = +8
    expect(mage.spellcasting.spellAttackBonus).toBe(8);
    // 4 attuned items > limit 3
    expect(mage.attunement).toEqual({ count: 4, limit: 3, exceeded: true });

    // Monk Unarmed Strike scales with Martial Arts die and uses max(STR, DEX)
    const monk2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'monk-xphb', subclassId: null, level: 5 }],
        baseAbilities: { str: 10, dex: 18, con: 14, int: 10, wis: 16, cha: 8 },
      }),
      compendium
    );
    const unarmed = monk2024.attacks.find((a) => a.isUnarmedStrike)!;
    expect(unarmed).toBeDefined();
    expect(unarmed.abilityUsed).toBe('dex');
    expect(unarmed.attackBonus).toBe(7); // DEX +4 + PB +3
    expect(unarmed.damage).toBe('1d8 + 4'); // 2024 Monk Lv 5 = 1d8
  });

  it('expands magic variants, applies ability-setting & charge-based magic items, and lifts the 20 ability cap', () => {
    const plusOneSword = compendium.items.find((i) => i.name === '+1 Longsword')!;
    const beltCloud = compendium.items.find(
      (i) => i.name === 'Belt of Cloud Giant Strength' && i.edition === '2024'
    )!;
    const staffOfPower = compendium.items.find(
      (i) => i.name === 'Staff of Power' && i.edition === '2024'
    )!;
    const allPurposeTool = compendium.items.find((i) => i.name === '+1 All-Purpose Tool')!;
    expect(plusOneSword?.magicBonus).toBe(1);
    expect(allPurposeTool?.isMagic).toBe(true);

    const sheet = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: null, level: 10 }],
        baseAbilities: { str: 8, dex: 12, con: 14, int: 18, wis: 10, cha: 10 },
        inventory: [
          { instanceId: 'b1', itemId: beltCloud.id, quantity: 1, equipped: true, attuned: true },
          { instanceId: 's1', itemId: staffOfPower.id, quantity: 1, equipped: true, attuned: true },
        ],
      }),
      compendium
    );

    // Belt of Cloud Giant Strength overrides STR 8 -> 27 (+8 mod), bypassing cap of 20
    expect(sheet.abilities.str.total).toBe(27);
    expect(sheet.abilities.str.modifier).toBe(8);
    // Staff of Power adds 20-charge resource pool + Fireball in innateSpells
    const staffRes = sheet.resources.find((r) => r.id === 'item-charges-s1')!;
    expect(staffRes.max).toBe(20);
    expect(staffRes.note).toContain('Dawn');
    expect(sheet.spellcasting.innateSpells.some((s) => s.name === 'Fireball')).toBe(true);

    // Barbarian Lv 20 Primal Champion raises STR & CON cap to 24
    const barb20 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'barbarian-xphb', subclassId: null, level: 20 }],
        baseAbilities: { str: 20, dex: 14, con: 20, int: 8, wis: 10, cha: 8 },
      }),
      compendium
    );
    expect(barb20.abilities.str.total).toBe(24);
    expect(barb20.abilities.con.total).toBe(24);
  });

  it('enforces Heavy Armor STR requirements, Stealth Disadvantage (negated by Mithral), and live Exhaustion penalties', () => {
    const plate = compendium.items.find((i) => i.edition === '2024' && i.name === 'Plate Armor')!;
    const mithralPlate = compendium.items.find((i) => i.name === 'Mithral Plate Armor')!;

    // Weak STR 10 Fighter in Plate Armor -> -10 ft speed & Stealth Disadvantage
    const heavy = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'human-xphb',
        baseAbilities: { str: 10, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
        inventory: [{ instanceId: 'p1', itemId: plate.id, quantity: 1, equipped: true }],
      }),
      compendium
    );
    expect(heavy.speed.walk).toBe(20); // 30 - 10
    expect(heavy.skills.find((s) => s.key === 'stealth')?.disadvantage).toBe(true);

    // Mithral Plate Armor negates both STR requirement and Stealth Disadvantage
    const mithral = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'human-xphb',
        baseAbilities: { str: 10, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
        inventory: [{ instanceId: 'm1', itemId: mithralPlate.id, quantity: 1, equipped: true }],
      }),
      compendium
    );
    expect(mithral.speed.walk).toBe(30);
    expect(mithral.skills.find((s) => s.key === 'stealth')?.disadvantage).toBeUndefined();

    // 2024 Exhaustion Lv 2: -4 to all d20 rolls and -10 ft speed
    const exh2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'human-xphb',
        baseAbilities: { str: 14, dex: 14, con: 14, int: 10, wis: 10, cha: 10 },
        exhaustion: 2,
      }),
      compendium
    );
    expect(exh2024.speed.walk).toBe(20); // 30 - 10
    expect(exh2024.savingThrows.dex.bonus).toBe(-2); // +2 DEX - 4 Exhaustion
    expect(exh2024.attacks[0].attackBonus).toBe(0); // +2 STR +2 PB - 4 Exhaustion

    // 2014 Exhaustion Lv 4: Disadv on checks/saves/attacks, Speed halved, Max HP halved
    const base2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'human-phb',
        classes: [{ classId: 'fighter-phb', subclassId: null, level: 4 }],
        exhaustion: 0,
      }),
      compendium
    );
    const exh2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'human-phb',
        classes: [{ classId: 'fighter-phb', subclassId: null, level: 4 }],
        exhaustion: 4,
      }),
      compendium
    );
    expect(exh2014.maxHp).toBe(Math.floor(base2014.maxHp / 2));
    expect(exh2014.speed.walk).toBe(15);
    expect(exh2014.skills[0].disadvantage).toBe(true);
    expect(exh2014.savingThrows.str.disadvantage).toBe(true);
    expect(exh2014.attacks[0].disadvantage).toBe(true);
  });

  it('supports 2024 Druid Primal Order, Fey/Shadow Touched, Variant Human half-feat +1, Artificer, Bard Secrets, Four Elements, Chain, and Arcane Trickster', () => {
    // 1. Druid Primal Order (Warden & Magician)
    const warden = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'druid-xphb', subclassId: null, level: 1 }],
        choices: { selections: { 'druid-primal-order': ['warden'] }, asiChoices: {} },
      }),
      compendium
    );
    expect(warden.armorProficiencies.medium).toBe(true);
    expect(warden.proficiencies.weapons).toContain('martial');

    const magician = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'druid-xphb', subclassId: null, level: 1 }],
        baseAbilities: { str: 10, dex: 12, con: 14, int: 10, wis: 16, cha: 10 },
        choices: { selections: { 'druid-primal-order': ['magician'] }, asiChoices: {} },
      }),
      compendium
    );
    expect(magician.skills.find((s) => s.key === 'arcana')?.bonus).toBe(3);
    expect(magician.skills.find((s) => s.key === 'nature')?.bonus).toBe(3);

    // 2. Fey Touched & Shadow Touched + Variant Human half-feat +1 ability sub-selector
    const feyTouched2014 = compendium.feats.find(
      (f) => f.edition === '2014' && f.name === 'Fey Touched'
    )!;
    const bless2014 = compendium.spells.find((s) => s.edition === '2014' && s.name === 'Bless')!;
    const vHuman = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'human-phb',
        speciesSubOptionId: 'human-variant-phb',
        baseAbilities: { str: 10, dex: 12, con: 14, int: 10, wis: 15, cha: 10 },
        choices: {
          selections: {
            'species-bonus-feat': [feyTouched2014.id],
            'fey-touched-ability': ['wis'],
            'fey-touched-spell': [bless2014.id],
          },
          asiChoices: {},
          bonusFeatAbility: 'wis',
        },
      }),
      compendium
    );
    expect(vHuman.abilities.wis.total).toBe(16); // 15 + 1 from Fey Touched bonusFeatAbility
    expect(vHuman.spellcasting.innateSpells.map((s) => s.name)).toContain('Misty Step');
    expect(vHuman.spellcasting.innateSpells.map((s) => s.name)).toContain('Bless');

    // 3. Artificer Infusions + Flash of Genius
    const art = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'artificer-tce', subclassId: null, level: 7 }],
        baseAbilities: { str: 10, dex: 12, con: 14, int: 18, wis: 10, cha: 10 },
      }),
      compendium
    );
    expect(art.choiceSlots.find((s) => s.id === 'artificer-infusions-artificer-tce')?.maxSelections).toBe(6);
    expect(art.resources.find((r) => r.id === 'artificer-flash-of-genius')?.max).toBe(4);

    // 4. Bard Magical Secrets (2014 Lore Lv 6 + 2024 Lv 10), Monk Four Elements, Warlock Pact of the Chain, Rogue Arcane Trickster
    const loreBard2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'bard-phb', subclassId: 'bard-lore-phb', level: 10 }],
      }),
      compendium
    );
    expect(loreBard2014.choiceSlots.some((s) => s.id === 'magical-secrets-bard-phb-lore-6')).toBe(true);
    expect(loreBard2014.choiceSlots.some((s) => s.id === 'magical-secrets-bard-phb-lv-10')).toBe(true);

    const fourElem = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'monk-phb', subclassId: 'monk-four-elements-phb', level: 6 }],
      }),
      compendium
    );
    expect(fourElem.choiceSlots.find((s) => s.id === 'elemental-disciplines-monk-phb')?.maxSelections).toBe(3);

    const chainLock = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'warlock-xphb', subclassId: null, level: 1 }],
        choices: {
          selections: { 'eldritch-invocations-warlock-xphb': ['pact-of-the-chain-xphb'] },
          asiChoices: {},
        },
      }),
      compendium
    );
    expect(chainLock.spellcasting.innateSpells.map((s) => s.name)).toContain('Find Familiar');

    const arcaneTrickster = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'rogue-phb', subclassId: 'rogue-arcane-trickster-phb', level: 3 }],
      }),
      compendium
    );
    const atSpellSlot = arcaneTrickster.choiceSlots.find((s) => s.id === 'spells-rogue-phb');
    expect(atSpellSlot?.meta?.reminderNote).toContain('Enchantment or Illusion');
  });

  it('wires Active Combat Buffs (Rage, Reckless, Sneak Attack, Bladesong, Mage Armor, Bless, Shield of Faith) and Concentration save metadata', () => {
    const greataxe = compendium.items.find((i) => i.edition === '2024' && i.name === 'Greataxe')!;
    const rapier = compendium.items.find((i) => i.edition === '2024' && i.name === 'Rapier')!;
    const mace = compendium.items.find((i) => i.edition === '2024' && i.name === 'Mace')!;

    // 1. Barbarian Lv 9 with Rage + Reckless Attack
    const barb = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'barbarian-xphb', subclassId: null, level: 9 }],
        baseAbilities: { str: 18, dex: 14, con: 16, int: 8, wis: 10, cha: 8 },
        inventory: [{ instanceId: 'ga', itemId: greataxe.id, quantity: 1, equipped: true }],
        activeBuffs: ['rage', 'reckless-attack'],
      }),
      compendium
    );
    const axeAtk = barb.attacks.find((a) => a.name === 'Greataxe')!;
    expect(axeAtk.damage).toBe('1d12 + 7'); // +4 STR +3 Rage (Lv 9)
    expect(axeAtk.advantage).toBe(true);
    expect(barb.defenses.resistances).toEqual(
      expect.arrayContaining(['Bludgeoning', 'Piercing', 'Slashing'])
    );
    expect(barb.savingThrows.str.advantage).toBe(true);
    expect(barb.skills.find((s) => s.key === 'athletics')?.advantage).toBe(true);

    // 2. Rogue Lv 5 with Sneak Attack (+3d6 on Rapier finesse, NOT on Mace)
    const rogue = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'rogue-xphb', subclassId: null, level: 5 }],
        baseAbilities: { str: 12, dex: 18, con: 14, int: 10, wis: 10, cha: 10 },
        inventory: [
          { instanceId: 'rap', itemId: rapier.id, quantity: 1, equipped: true },
          { instanceId: 'mac', itemId: mace.id, quantity: 1, equipped: true },
        ],
        activeBuffs: ['sneak-attack'],
      }),
      compendium
    );
    expect(rogue.attacks.find((a) => a.name === 'Rapier')?.damage).toBe('1d8 + 4 + 3d6');
    expect(rogue.attacks.find((a) => a.name === 'Mace')?.damage).toBe('1d6 + 1');

    // 3. Bladesinger Wizard with Bladesong + Mage Armor + Shield of Faith + Bless + War Caster
    const wizardCls = compendium.classes.find((c) => c.id === 'wizard-phb')!;
    const bladesingerSub = wizardCls.subclasses.find((s) =>
      s.shortName.toLowerCase().includes('bladesing')
    )!;
    const warCaster = compendium.feats.find(
      (f) => f.edition === '2014' && f.name === 'War Caster'
    )!;
    const bs = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'elf-phb',
        classes: [{ classId: 'wizard-phb', subclassId: bladesingerSub.id, level: 4 }],
        baseAbilities: { str: 8, dex: 14, con: 14, int: 18, wis: 10, cha: 10 }, // Elf +2 DEX -> 16 (+3)
        activeBuffs: ['bladesong', 'mage-armor', 'shield-of-faith', 'bless'],
        concentratingSpell: 'Haste',
        choices: {
          selections: {},
          asiChoices: { 'asi-wizard-phb-lv-4': { mode: 'feat', featId: warCaster.id } },
        },
      }),
      compendium
    );
    // Mage Armor (13 + 3 DEX = 16) + Bladesong (+4 INT) + Shield of Faith (+2) = 22 AC
    expect(bs.armorClass).toBe(22);
    expect(bs.speed.walk).toBe(40); // 30 + 10 Bladesong
    expect(bs.skills.find((s) => s.key === 'acrobatics')?.advantage).toBe(true);
    expect(bs.savingThrows.con.bonusDieNote).toBe('+1d4');
    expect(bs.attacks[0].bonusDieNote).toBe('+1d4');
    // Concentration meta: CON (+2) + Bladesong (+4) = +6, Advantage (War Caster), Bless (+1d4)
    expect(bs.concentrationMeta.conSaveBonus).toBe(6);
    expect(bs.concentrationMeta.hasAdvantage).toBe(true);
    expect(bs.concentrationMeta.advantageSources).toContain('War Caster');
    expect(bs.concentrationMeta.bonusNotes).toEqual(
      expect.arrayContaining(['Bladesong (+4)', 'Bless (+1d4)'])
    );
  });

  it('generates valid campaign join codes, normalizes initiative state, and sorts combatants with tie-breakers', () => {
    const code = generateJoinCode(6);
    expect(code).toMatch(/^[A-Z0-9]{6}$/);

    const sorted = sortCombatants([
      { id: '1', name: 'Goblin 1', initiative: 14, initModifier: 2, type: 'monster' },
      { id: '2', name: 'Aelindra', initiative: 14, initModifier: 4, type: 'pc' },
      { id: '3', name: 'Owlbear', initiative: 19, initModifier: 1, type: 'monster' },
    ]);
    expect(sorted.map((c) => c.name)).toEqual(['Owlbear', 'Aelindra', 'Goblin 1']);

    const normInit = normalizeInitiativeState({
      round: 0,
      activeIndex: 99,
      combatants: sorted,
    });
    expect(normInit.round).toBe(1);
    expect(normInit.activeIndex).toBe(2); // Clamped to last valid index
    expect(normInit.combatants).toHaveLength(3);

    const legacyChar = normalizeCharacterState({
      id: 'c1',
      name: 'Legacy Hero',
      ruleset: '2024',
      notes: 'Old session notes',
    });
    expect(legacyChar.campaignId).toBeNull();
    expect(legacyChar.ownerUsername).toBeNull();
    expect(legacyChar.rpNotes?.sessionScratchpad).toBe('Old session notes');
    expect(legacyChar.rpNotes?.activeQuests).toBe('');
    expect(legacyChar.rpNotes?.personalityTraits).toBe('');

    const passiveCheck = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        baseAbilities: { str: 10, dex: 10, con: 10, int: 14, wis: 16, cha: 10 },
        choices: {
          selections: { 'class-skills': ['insight', 'perception'] },
          asiChoices: {},
        },
        customItems: [{ id: 'quest-key', name: 'Silver Key', category: 'gear' }],
        inventory: [
          {
            instanceId: 'inv-key',
            itemId: 'quest-key',
            quantity: 1,
            equipped: false,
            isQuestItem: true,
          },
        ],
      }),
      compendium
    );
    // WIS +3 (+2 PB on Insight/Perception = +5 -> Passive 15), INT +2 -> Passive Investigation 12
    expect(passiveCheck.passivePerception).toBe(15);
    expect(passiveCheck.passiveInsight).toBe(15);
    expect(passiveCheck.passiveInvestigation).toBe(12);
    expect(passiveCheck.inventory[0].isQuestItem).toBe(true);
  });

  it('parses upcast scaling, cantrip scaling, and eligible spell/pact slot options', () => {
    const fireball = compendium.spells.find((s) => s.id === 'fireball-phb')!;
    const fireballLv4 = computeSpellUpcastSummary(fireball, 4);
    expect(fireballLv4.isUpcast).toBe(true);
    expect(fireballLv4.scaledFormula).toBe('9d6');
    expect(fireballLv4.deltaNote).toBe('+1d6');

    const cure2014 = compendium.spells.find((s) => s.id === 'cure-wounds-phb')!;
    const cure2014Lv3 = computeSpellUpcastSummary(cure2014, 3);
    expect(cure2014Lv3.scaledFormula).toBe('3d8 + MOD');
    expect(cure2014Lv3.deltaNote).toBe('+2d8');

    const cure2024 = compendium.spells.find((s) => s.id === 'cure-wounds-xphb')!;
    const cure2024Lv3 = computeSpellUpcastSummary(cure2024, 3);
    expect(cure2024Lv3.scaledFormula).toBe('6d8 + MOD');
    expect(cure2024Lv3.deltaNote).toBe('+4d8');

    const magicMissile = compendium.spells.find((s) => s.id === 'magic-missile-xphb')!;
    const mmLv3 = computeSpellUpcastSummary(magicMissile, 3);
    expect(mmLv3.scaledFormula).toBe('5 darts (1d4 + 1 each)');
    expect(mmLv3.deltaNote).toBe('+2 darts');

    const agathys = compendium.spells.find((s) => s.id === 'armor-of-agathys-xphb')!;
    const agathysLv3 = computeSpellUpcastSummary(agathys, 3);
    expect(agathysLv3.scaledFormula).toBe('15 Temp HP & Dmg');
    expect(agathysLv3.deltaNote).toBe('+10');

    const fireBolt = compendium.spells.find((s) => s.id === 'fire-bolt-xphb')!;
    expect(computeCantripScaling(fireBolt, 1)).toBe('1d10');
    expect(computeCantripScaling(fireBolt, 11)).toBe('3d10');

    // Multiclass Wizard 5 / Warlock 3: standard Lv 1-3 slots + Pact Lv 2 slots
    const multiclassCaster = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [
          { classId: 'wizard-xphb', subclassId: null, level: 5 },
          { classId: 'warlock-xphb', subclassId: null, level: 3 },
        ],
        expendedSpellSlots: { 2: 3 }, // Lv 2 standard slots depleted (0/3)
        expendedPactSlots: 0, // Lv 2 pact slots available (2/2)
      }),
      compendium
    );
    const lv2Options = getAvailableCastSlotOptions(multiclassCaster, 2);
    expect(lv2Options.map((o) => `${o.kind}:${o.slotLevel}:${o.remaining}/${o.total}`)).toEqual([
      'standard:2:0/3',
      'standard:3:2/2',
      'pact:2:2/2',
    ]);
    // Lowest available Lv >= 2 slot should pick Pact Lv 2 since Standard Lv 2 is depleted
    const defaultOpt = getDefaultCastSlotOption(lv2Options);
    expect(defaultOpt?.kind).toBe('pact');
    expect(defaultOpt?.slotLevel).toBe(2);
  });

  it('detects spellcasting blockers for non-proficient armor/shield, active Rage, and incapacitating conditions', () => {
    const plate = compendium.items.find(
      (i) => i.edition === '2024' && i.name === 'Plate Armor'
    )!;
    const shield = compendium.items.find((i) => i.edition === '2024' && i.name === 'Shield')!;

    // Wizard wearing Plate Armor & Shield (non-proficient) + Stunned
    const blockedWizard = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: null, level: 5 }],
        inventory: [
          { instanceId: 'a1', itemId: plate.id, quantity: 1, equipped: true },
          { instanceId: 's1', itemId: shield.id, quantity: 1, equipped: true },
        ],
        conditions: ['Stunned', 'Poisoned'],
      }),
      compendium
    );
    expect(blockedWizard.spellcastingBlockedReasons).toEqual([
      'Wearing Heavy Armor without proficiency',
      'Using a Shield without proficiency',
      'Cannot cast spells while Stunned',
    ]);

    // Barbarian / Cleric multiclass with active Rage (proficient with Shield, not Heavy Armor)
    const ragingMulticlass = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [
          { classId: 'barbarian-xphb', subclassId: null, level: 3 },
          { classId: 'cleric-xphb', subclassId: null, level: 2 },
        ],
        activeBuffs: ['rage'],
        inventory: [{ instanceId: 's1', itemId: shield.id, quantity: 1, equipped: true }],
      }),
      compendium
    );
    expect(ragingMulticlass.spellcastingBlockedReasons).toEqual([
      'Cannot cast spells while Raging',
    ]);

    // Normal proficient caster with no blockers
    const unblockedCleric = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'cleric-xphb', subclassId: null, level: 3 }],
        inventory: [{ instanceId: 's1', itemId: shield.id, quantity: 1, equipped: true }],
        conditions: ['Prone'],
      }),
      compendium
    );
    expect(unblockedCleric.spellcastingBlockedReasons).toEqual([]);
  });

  it('supports Barbarian, Cleric, Druid, Monk, Paladin, Ranger, Rogue, Sorcerer, and Wizard subclass suites', () => {
    const longsword = compendium.items.find((i) => i.edition === '2024' && i.name === 'Longsword')!;
    const rapier = compendium.items.find((i) => i.edition === '2024' && i.name === 'Rapier')!;
    const shieldSpell = compendium.spells.find((s) => s.edition === '2024' && s.name === 'Shield')!;
    const cure2014 = compendium.spells.find((s) => s.id === 'cure-wounds-phb')!;

    // 1. Barbarian: Totem Bear (2014), Wild Heart Bear (2024), Zealot, Giant, Wild Magic
    const bear2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'barbarian-phb', subclassId: 'barbarian-totem-warrior-phb', level: 5 }],
        activeBuffs: ['rage'],
      }),
      compendium
    );
    expect(bear2014.defenses.resistances).toContain('All Damage except Psychic');

    const giant6 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'barbarian-xphb', subclassId: 'barbarian-giant-bgg', level: 6 }],
        activeBuffs: ['rage', 'giant-elemental-cleaver'],
        inventory: [{ instanceId: 'w1', itemId: longsword.id, quantity: 1, equipped: true }],
      }),
      compendium
    );
    expect(giant6.subclassMeta.giant?.rageSize).toBe('Large');
    expect(giant6.attacks[0].notes?.some((n) => n.includes('+5 ft Reach'))).toBe(true);
    expect(giant6.attacks[0].notes?.some((n) => n.includes('Elemental Cleaver'))).toBe(true);

    const wildBarb6 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'barbarian-xphb', subclassId: 'barbarian-wild-magic-tce', level: 6 }],
        activeBuffs: ['rage'],
        subclassTrackers: { wildMagicSurgeRoll: 6 },
      }),
      compendium
    );
    expect(wildBarb6.resources.find((r) => r.id === 'barbarian-bolstering-magic')?.max).toBe(3);

    // 2. Cleric: Life (Disciple of Life), Twilight (300 ft DV + Vigilant Blessing), Peace, Light
    const lifeDisciple = computeSpellUpcastSummary(cure2014, 3, { discipleOfLife: true });
    expect(lifeDisciple.discipleOfLifeBonus).toBe(5);
    expect(lifeDisciple.scaledFormula).toContain('+ 5 (Disciple)');

    const twilightCleric = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'cleric-phb', subclassId: 'cleric-twilight-tce', level: 4 }],
      }),
      compendium
    );
    expect(twilightCleric.senses).toContain('Darkvision 300 ft');
    expect(twilightCleric.subclassMeta.initiativeAdvantageSources).toContain('Vigilant Blessing');
    expect(twilightCleric.subclassMeta.twilightSanctuary?.formula).toBe('1d6 + 4');

    const lightCleric2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'cleric-xphb', subclassId: 'cleric-light-xphb', level: 6 }],
        baseAbilities: { str: 10, dex: 10, con: 10, int: 10, wis: 18, cha: 10 },
      }),
      compendium
    );
    const flare = lightCleric2024.resources.find((r) => r.id === 'cleric-warding-flare');
    expect(flare?.max).toBe(4);
    expect(flare?.recharge).toBe('short');

    // 3. Druid: Moon, Stars, Wildfire
    const moon2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'druid-xphb', subclassId: 'druid-moon-xphb', level: 6 }],
        baseAbilities: { str: 10, dex: 10, con: 10, int: 10, wis: 18, cha: 10 },
        activeBuffs: ['moon-wild-shape'],
      }),
      compendium
    );
    expect(moon2024.subclassMeta.moonDruid?.maxCr).toBe(2);
    expect(moon2024.subclassMeta.moonDruid?.moonlightTempHp).toBe(18);
    expect(moon2024.armorClass).toBe(17); // 13 + 4 WIS

    const starsDruid = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'druid-xphb', subclassId: 'druid-stars-xphb', level: 5 }],
        subclassTrackers: { starryForm: 'archer' },
      }),
      compendium
    );
    expect(starsDruid.spellcasting.innateSpells.some((s) => s.name === 'Guiding Bolt')).toBe(true);
    expect(starsDruid.resources.find((r) => r.id === 'druid-star-map-guiding-bolt')?.max).toBe(3);
    expect(starsDruid.attacks.some((a) => a.name.includes('Luminous Arrow'))).toBe(true);

    const wildfireDruid = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'druid-phb', subclassId: 'druid-wildfire-tce', level: 4 }],
      }),
      compendium
    );
    expect(wildfireDruid.subclassMeta.companion?.name).toBe('Wildfire Spirit');
    expect(wildfireDruid.subclassMeta.companion?.maxHp).toBe(25);

    // 4. Monk: Mercy, Shadow, Open Hand
    const mercyMonk = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'monk-xphb', subclassId: 'monk-mercy-xphb', level: 5 }],
      }),
      compendium
    );
    expect(mercyMonk.attacks.some((a) => a.name === 'Hands of Healing')).toBe(true);
    expect(mercyMonk.attacks.some((a) => a.name === 'Hands of Harm')).toBe(true);

    const shadowMonk = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'monk-phb', subclassId: 'monk-shadow-phb', level: 3 }],
      }),
      compendium
    );
    expect(shadowMonk.spellcasting.innateSpells.some((s) => s.name === 'Pass without Trace')).toBe(true);

    // 5. Paladin: Watchers Lv 7 (+PB Initiative) & Ancients Lv 7 (Aura of Warding) & Devotion Lv 7 (Charmed immune)
    const watchersPal = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'paladin-phb', subclassId: 'paladin-watchers-tce', level: 7 }],
        baseAbilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 16 },
      }),
      compendium
    );
    // DEX +1 + PB +3 = +4
    expect(watchersPal.initiative).toBe(4);
    expect(watchersPal.attacks.some((a) => a.name.includes("Watcher's Will"))).toBe(true);

    const devotionPal = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'paladin-xphb', subclassId: 'paladin-devotion-xphb', level: 7 }],
      }),
      compendium
    );
    expect(devotionPal.defenses.conditionImmunities).toContain('Charmed');

    // 6. Ranger: Gloom Stalker (+WIS Init, +60 ft DV in 2024), Beast Master Companion (13 + WIS AC in 2024)
    const gloomRanger = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'elf-xphb',
        classes: [{ classId: 'ranger-xphb', subclassId: 'ranger-gloom-stalker-xphb', level: 5 }],
        baseAbilities: { str: 10, dex: 16, con: 12, int: 10, wis: 16, cha: 10 },
      }),
      compendium
    );
    expect(gloomRanger.initiative).toBe(6); // DEX +3 + WIS +3
    expect(gloomRanger.senses.some((s) => /Darkvision (120|180) ft/.test(s))).toBe(true);

    const beastMaster = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'ranger-xphb', subclassId: 'ranger-beast-master-xphb', level: 5 }],
        baseAbilities: { str: 10, dex: 14, con: 12, int: 10, wis: 16, cha: 10 },
        subclassTrackers: { beastMasterForm: 'land' },
      }),
      compendium
    );
    expect(beastMaster.subclassMeta.companion?.maxHp).toBe(30); // 5 + 5*5
    expect(beastMaster.subclassMeta.companion?.ac).toBe(16); // 13 + 3 WIS (2024)

    // 7. Rogue: Swashbuckler (+CHA Init), Soulknife (Psionic Dice + Psychic Blades), Assassin (2024 Init Adv)
    const swashRogue = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'rogue-phb', subclassId: 'rogue-swashbuckler-xge', level: 4 }],
        baseAbilities: { str: 10, dex: 16, con: 12, int: 10, wis: 10, cha: 16 },
        inventory: [{ instanceId: 'w1', itemId: rapier.id, quantity: 1, equipped: true }],
      }),
      compendium
    );
    expect(swashRogue.initiative).toBe(6); // DEX +3 + CHA +3
    expect(swashRogue.attacks[0].notes?.some((n) => n.includes('Rakish Audacity'))).toBe(true);

    const soulknifeRogue = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'rogue-xphb', subclassId: 'rogue-soulknife-xphb', level: 5 }],
      }),
      compendium
    );
    expect(soulknifeRogue.resources.find((r) => r.id === 'rogue-psionic-energy-dice')?.max).toBe(6);
    expect(soulknifeRogue.attacks.some((a) => a.name === 'Psychic Blades')).toBe(true);

    // 8. Sorcerer: 2014 TCoE Clockwork Soul Bonus Spell Swap & Wild Magic Tides of Chaos
    const clockworkSorc = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'sorcerer-phb', subclassId: 'sorcerer-clockwork-soul-tce', level: 3 }],
        subclassTrackers: {
          sorcererBonusSpellSwaps: { alarm: shieldSpell.id },
        },
      }),
      compendium
    );
    expect(clockworkSorc.spellcasting.subclassSpells.some((s) => s.id === shieldSpell.id)).toBe(true);
    expect(clockworkSorc.spellcasting.subclassSpells.some((s) => s.name === 'Alarm')).toBe(false);

    // 9. Wizard: Abjuration Arcane Ward, Divination Portent, Chronurgy (+INT Init & Chronal Shift), War Magic
    const abjurer = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: 'wizard-abjurer-xphb', level: 5 }],
        baseAbilities: { str: 8, dex: 14, con: 14, int: 18, wis: 12, cha: 10 },
      }),
      compendium
    );
    expect(abjurer.subclassMeta.arcaneWard?.maxHp).toBe(14); // 2*5 + 4 INT

    const diviner14 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: 'wizard-diviner-xphb', level: 14 }],
      }),
      compendium
    );
    expect(diviner14.subclassMeta.portent?.slotCount).toBe(3);

    const chronurgist = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'wizard-phb', subclassId: 'wizard-chronurgy-egw', level: 4 }],
        baseAbilities: { str: 8, dex: 14, con: 14, int: 18, wis: 10, cha: 10 },
      }),
      compendium
    );
    expect(chronurgist.initiative).toBe(6); // DEX +2 + INT +4
    expect(chronurgist.resources.find((r) => r.id === 'wizard-chronal-shift')?.max).toBe(2);
  });

  it('supports Artificer (5), Barbarian (6), and Bard (9) subclass suites', () => {
    const longsword = compendium.items.find((i) => i.edition === '2024' && i.name === 'Longsword')!;
    const plate = compendium.items.find((i) => i.edition === '2024' && i.name === 'Plate Armor')!;
    const fireball = compendium.spells.find((s) => s.id === 'fireball-phb')!;

    // 1. Artificer: Alchemist, Armorer (Guardian/Infiltrator), Artillerist, Battle Smith, Cartographer
    const alchemist = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'artificer-tce', subclassId: 'artificer-alchemist-tce', level: 6 }],
        baseAbilities: { str: 10, dex: 12, con: 14, int: 18, wis: 10, cha: 10 },
      }),
      compendium
    );
    expect(alchemist.subclassMeta.alchemist?.freeElixirCount).toBe(2);
    expect(alchemist.subclassMeta.alchemist?.alchemicalSavantBonus).toBe(4);
    const savantFireball = computeSpellUpcastSummary(fireball, 3, {
      alchemicalSavantBonus: 4,
    });
    expect(savantFireball.scaledFormula).toContain('+ 4 (Savant)');

    const armorerGuardian = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'artificer-tce', subclassId: 'artificer-armorer-tce', level: 5 }],
        baseAbilities: { str: 10, dex: 12, con: 14, int: 18, wis: 10, cha: 10 },
        subclassTrackers: { armorerModel: 'guardian' },
      }),
      compendium
    );
    expect(armorerGuardian.attacks.some((a) => a.name === 'Thunder Gauntlets')).toBe(true);
    expect(armorerGuardian.resources.find((r) => r.id === 'artificer-defensive-field')?.max).toBe(3);

    const armorerInfiltrator = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'artificer-efa', subclassId: 'artificer-armorer-efa', level: 5 }],
        baseAbilities: { str: 15, dex: 12, con: 14, int: 18, wis: 10, cha: 10 },
        inventory: [{ instanceId: 'a1', itemId: plate.id, quantity: 1, equipped: true }],
        subclassTrackers: { armorerModel: 'infiltrator' },
      }),
      compendium
    );
    expect(armorerInfiltrator.attacks.some((a) => a.name === 'Lightning Launcher')).toBe(true);
    expect(armorerInfiltrator.speed.walk).toBe(35); // Base 30 + 5 Infiltrator
    // Heavy armor Stealth disadvantage is cancelled by Infiltrator Dampening Field
    expect(armorerInfiltrator.skills.find((s) => s.key === 'stealth')?.disadvantage).toBeUndefined();

    const artillerist = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'artificer-tce', subclassId: 'artificer-artillerist-tce', level: 5 }],
        activeBuffs: ['arcane-firearm'],
        subclassTrackers: { artilleristCannonMode: 'protector' },
      }),
      compendium
    );
    expect(artillerist.subclassMeta.companion?.kind).toBe('eldritch-cannon');
    expect(artillerist.subclassMeta.companion?.maxHp).toBe(25);
    expect(artillerist.subclassMeta.artillerist?.arcaneFirearmActive).toBe(true);

    const battleSmith = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'artificer-tce', subclassId: 'artificer-battle-smith-tce', level: 5 }],
        baseAbilities: { str: 10, dex: 12, con: 14, int: 18, wis: 10, cha: 10 },
        customItems: [
          {
            id: 'magic-blade',
            name: '+1 Longsword',
            category: 'weapon',
            weaponCategory: 'martial',
            weaponRangeType: 'melee',
            damage: '1d8',
            damageType: 'Slashing',
            magicBonus: 1,
          },
        ],
        inventory: [{ instanceId: 'mb1', itemId: 'magic-blade', quantity: 1, equipped: true }],
      }),
      compendium
    );
    expect(battleSmith.subclassMeta.companion?.name).toBe('Steel Defender');
    expect(battleSmith.subclassMeta.companion?.maxHp).toBe(31); // 2 + 4 INT + 25
    expect(battleSmith.attacks[0].abilityUsed).toBe('int');
    expect(battleSmith.attacks[0].notes?.includes('Battle Ready (INT)')).toBe(true);

    const cartographer = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'artificer-efa', subclassId: 'artificer-cartographer-efa', level: 5 }],
        baseAbilities: { str: 10, dex: 12, con: 14, int: 18, wis: 10, cha: 10 },
      }),
      compendium
    );
    expect(cartographer.proficiencies.tools).toContain("Cartographer's Tools");
    expect(cartographer.resources.find((r) => r.id === 'artificer-illuminated-cartography')?.max).toBe(4);
    expect(cartographer.spellcasting.innateSpells.some((s) => s.name === 'Faerie Fire')).toBe(true);

    // 2. Barbarian: Berserker, World Tree, Ancestral Guardian, Beast, Storm Herald, Battlerager
    const berserker2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'barbarian-xphb', subclassId: 'barbarian-berserker-xphb', level: 9 }],
        activeBuffs: ['rage', 'reckless-attack', 'berserker-frenzy'],
        inventory: [{ instanceId: 'w1', itemId: longsword.id, quantity: 1, equipped: true }],
      }),
      compendium
    );
    expect(berserker2024.attacks[0].damage).toContain('+ 3d6'); // Lv 9 Rage dmg = 3 -> +3d6 Frenzy

    const worldTree = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'barbarian-xphb', subclassId: 'barbarian-world-tree-xphb', level: 5 }],
        activeBuffs: ['rage'],
      }),
      compendium
    );
    expect(worldTree.subclassMeta.worldTree?.selfTempHp).toBe(5);
    expect(worldTree.subclassMeta.worldTree?.allyTempHpDice).toBe('2d6');

    const beastBarb = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'barbarian-phb', subclassId: 'barbarian-beast-tce', level: 4 }],
        activeBuffs: ['rage'],
        subclassTrackers: { beastFormWeapon: 'tail' },
      }),
      compendium
    );
    expect(beastBarb.attacks.some((a) => a.name === 'Form of the Beast: Tail')).toBe(true);

    const battlerager = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'barbarian-phb', subclassId: 'barbarian-battlerager-scag', level: 6 }],
        baseAbilities: { str: 16, dex: 12, con: 16, int: 8, wis: 10, cha: 10 },
      }),
      compendium
    );
    expect(battlerager.attacks.some((a) => a.name === 'Spiked Armor')).toBe(true);
    expect(battlerager.subclassMeta.battlerager?.recklessAbandonTempHp).toBe(3);

    // 3. Bard: Dance, Eloquence, Glamour, Valor, Swords, Creation, Spirits, Whispers, Moon
    const danceBard = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'bard-xphb', subclassId: 'bard-dance-xphb', level: 5 }],
        baseAbilities: { str: 8, dex: 16, con: 12, int: 10, wis: 10, cha: 18 },
      }),
      compendium
    );
    expect(danceBard.armorClass).toBe(17); // 10 + 3 DEX + 4 CHA
    const unarmedDance = danceBard.attacks.find((a) => a.isUnarmedStrike)!;
    expect(unarmedDance.abilityUsed).toBe('dex');
    expect(unarmedDance.damage).toContain('1d8 + 3'); // Lv 5 BI die = 1d8 + 3 DEX

    const eloquenceBard = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'bard-phb', subclassId: 'bard-eloquence-tce', level: 3 }],
      }),
      compendium
    );
    expect(eloquenceBard.skills.find((s) => s.key === 'persuasion')?.minRoll).toBe(10);
    expect(eloquenceBard.skills.find((s) => s.key === 'deception')?.minRoll).toBe(10);

    const valorBard = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'bard-xphb', subclassId: 'bard-valor-xphb', level: 3 }],
      }),
      compendium
    );
    expect(valorBard.armorProficiencies.medium).toBe(true);
    expect(valorBard.armorProficiencies.shield).toBe(true);
    expect(valorBard.proficiencies.weapons).toContain('martial');

    const swordsBard = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'bard-phb', subclassId: 'bard-swords-xge', level: 3 }],
      }),
      compendium
    );
    expect(swordsBard.armorProficiencies.medium).toBe(true);
    expect(swordsBard.choiceSlots.some((s) => s.id === 'fighting-style-bard-phb-swords')).toBe(true);

    const creationBard = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'bard-phb', subclassId: 'bard-creation-tce', level: 6 }],
      }),
      compendium
    );
    expect(creationBard.subclassMeta.companion?.name).toBe('Dancing Item');
    expect(creationBard.subclassMeta.companion?.maxHp).toBe(40); // 10 + 5*6

    const whispersBard = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'bard-phb', subclassId: 'bard-whispers-xge', level: 10 }],
        activeBuffs: ['whispers-psychic-blades'],
        inventory: [{ instanceId: 'w1', itemId: longsword.id, quantity: 1, equipped: true }],
      }),
      compendium
    );
    expect(whispersBard.attacks[0].damage).toContain('+ 5d6');

    const moonBard = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'bard-xphb', subclassId: 'bard-moon-frhof', level: 6 }],
      }),
      compendium
    );
    expect(moonBard.proficiencies.languages).toContain('Druidic');
    expect(moonBard.choiceSlots.some((s) => s.id === 'cantrip-moon-bard-bard-xphb')).toBe(true);
    expect(moonBard.resources.find((r) => r.id === 'bard-blessing-of-moonlight')?.max).toBe(1);
    expect(moonBard.spellcasting.subclassSpells.some((s) => s.name === 'Moonbeam')).toBe(true);
  });

  it('supports Cleric (10), Druid (5), Fighter (Banneret), and Paladin (Noble Genies) subclass suites', () => {
    const plate = compendium.items.find((i) => i.edition === '2024' && i.name === 'Plate Armor')!;
    const longsword = compendium.items.find((i) => i.edition === '2024' && i.name === 'Longsword')!;
    const fireBolt = compendium.spells.find((s) => s.edition === '2014' && s.name === 'Fire Bolt')!;
    const chillTouch = compendium.spells.find(
      (s) => s.edition === '2014' && s.name === 'Chill Touch'
    )!;

    // 1. Cleric: Forge, Grave, Tempest, War, Trickery, Knowledge, Nature, Order, Arcana, Death
    const forgeCleric = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'cleric-phb', subclassId: 'cleric-forge-xge', level: 6 }],
        baseAbilities: { str: 16, dex: 10, con: 14, int: 10, wis: 16, cha: 10 },
        inventory: [{ instanceId: 'a1', itemId: plate.id, quantity: 1, equipped: true }],
        subclassTrackers: { forgeBlessingMode: 'armor' },
      }),
      compendium
    );
    expect(forgeCleric.armorProficiencies.heavy).toBe(true);
    expect(forgeCleric.armorClass).toBe(20); // Plate 18 + Blessing +1 + Soul of Forge +1
    expect(forgeCleric.defenses.resistances).toContain('Fire');

    const graveCleric = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'cleric-phb', subclassId: 'cleric-grave-xge', level: 3 }],
        baseAbilities: { str: 10, dex: 12, con: 14, int: 10, wis: 18, cha: 10 },
      }),
      compendium
    );
    expect(graveCleric.resources.find((r) => r.id === 'cleric-eyes-of-the-grave')?.max).toBe(4);
    expect(graveCleric.attacks.some((a) => a.name.includes('Path to the Grave'))).toBe(true);

    const warCleric2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'cleric-xphb', subclassId: 'cleric-war-xphb', level: 3 }],
        baseAbilities: { str: 16, dex: 10, con: 14, int: 10, wis: 16, cha: 10 },
      }),
      compendium
    );
    const warPriest = warCleric2024.resources.find((r) => r.id === 'cleric-war-priest');
    expect(warPriest?.max).toBe(3);
    expect(warPriest?.recharge).toBe('short');

    const trickeryCleric = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'cleric-xphb', subclassId: 'cleric-trickery-xphb', level: 3 }],
        activeBuffs: ['trickery-blessing', 'trickery-invoke-duplicity'],
      }),
      compendium
    );
    expect(trickeryCleric.skills.find((s) => s.key === 'stealth')?.advantage).toBe(true);

    const knowledgeCleric = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'cleric-phb', subclassId: 'cleric-knowledge-phb', level: 3 }],
        choices: {
          selections: { 'expertise-knowledge-cleric-cleric-phb': ['arcana', 'history'] },
          asiChoices: {},
        },
      }),
      compendium
    );
    expect(knowledgeCleric.skills.find((s) => s.key === 'arcana')?.proficiency).toBe('expertise');
    expect(knowledgeCleric.skills.find((s) => s.key === 'history')?.proficiency).toBe('expertise');

    const arcanaCleric = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'cleric-phb', subclassId: 'cleric-arcana-scag', level: 17 }],
        choices: {
          selections: { 'cantrip-arcana-cleric-cleric-phb': [fireBolt.id] },
          asiChoices: {},
        },
      }),
      compendium
    );
    expect(arcanaCleric.skills.find((s) => s.key === 'arcana')?.proficiency).toBe('proficient');
    expect(arcanaCleric.spellcasting.innateSpells.some((s) => s.name === 'Fire Bolt')).toBe(true);
    expect(arcanaCleric.choiceSlots.some((s) => s.id === 'arcane-mastery-cleric-phb-lv-9')).toBe(
      true
    );

    const deathCleric = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'cleric-phb', subclassId: 'cleric-death-dmg', level: 5 }],
        choices: {
          selections: { 'cantrip-death-cleric-cleric-phb': [chillTouch.id] },
          asiChoices: {},
        },
      }),
      compendium
    );
    expect(deathCleric.spellcasting.innateSpells.some((s) => s.name === 'Chill Touch')).toBe(true);
    expect(deathCleric.attacks.some((a) => a.name.includes('Touch of Death') && a.damage === '+15')).toBe(
      true
    );

    // 2. Druid: Land (2024 terrain switch & Lv 6 Natural Recovery), Spores, Sea (Lv 6 Swim, Lv 10 Stormborn), Dreams, Shepherd
    const land2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'druid-xphb', subclassId: 'druid-land-xphb', level: 6 }],
        subclassTrackers: { landDruidTerrain: 'arid' },
      }),
      compendium
    );
    expect(land2024.spellcasting.subclassSpells.some((s) => s.name === 'Fireball')).toBe(true);
    expect(land2024.spellcasting.subclassSpells.some((s) => s.name === 'Lightning Bolt')).toBe(false);
    expect(land2024.resources.find((r) => r.id === 'druid-natural-recovery')?.max).toBe(1);

    const sporesDruid = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'druid-phb', subclassId: 'druid-spores-tce', level: 6 }],
        activeBuffs: ['spores-symbiotic-entity'],
        inventory: [{ instanceId: 'w1', itemId: longsword.id, quantity: 1, equipped: true }],
      }),
      compendium
    );
    expect(sporesDruid.subclassMeta.sporesDruid?.symbioticTempHp).toBe(24);
    expect(sporesDruid.subclassMeta.sporesDruid?.haloDice).toBe('2d6');
    expect(sporesDruid.attacks[0].damage).toContain('+ 1d6');

    const seaDruid6 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'druid-xphb', subclassId: 'druid-sea-xphb', level: 6 }],
      }),
      compendium
    );
    expect(seaDruid6.speed.swim).toBe(seaDruid6.speed.walk);
    expect(seaDruid6.defenses.resistances).not.toContain('Cold');

    const seaDruid10 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'druid-xphb', subclassId: 'druid-sea-xphb', level: 10 }],
        activeBuffs: ['sea-wrath-of-the-sea'],
      }),
      compendium
    );
    expect(seaDruid10.defenses.resistances).toEqual(
      expect.arrayContaining(['Cold', 'Lightning', 'Thunder'])
    );
    expect(seaDruid10.speed.fly).toBe(seaDruid10.speed.walk);

    const dreamsDruid = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'druid-phb', subclassId: 'druid-dreams-xge', level: 7 }],
      }),
      compendium
    );
    expect(dreamsDruid.resources.find((r) => r.id === 'druid-balm-of-the-summer-court')?.max).toBe(7);

    const shepherdDruid = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'druid-phb', subclassId: 'druid-shepherd-xge', level: 5 }],
        subclassTrackers: { shepherdTotem: 'bear' },
      }),
      compendium
    );
    expect(shepherdDruid.resources.find((r) => r.id === 'druid-spirit-totem')?.max).toBe(1);
    expect(shepherdDruid.subclassMeta.shepherdDruid?.bearTempHp).toBe(10);

    // 3. Fighter: Banneret / Purple Dragon Knight
    const banneret = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'fighter-phb', subclassId: 'fighter-purple-dragon-knight-banneret-scag', level: 10 }],
      }),
      compendium
    );
    expect(banneret.subclassMeta.banneret?.rallyingCryHeal).toBe(10);
    expect(banneret.subclassMeta.banneret?.inspiringSurgeAllies).toBe(1);

    // 4. Paladin: Oath of the Noble Genies (FRHoF)
    const nobleGenies = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'paladin-xphb', subclassId: 'paladin-noble-genies-frhof', level: 7 }],
        baseAbilities: { str: 14, dex: 16, con: 14, int: 10, wis: 10, cha: 18 },
        subclassTrackers: { nobleGeniesAuraElement: 'Lightning' },
      }),
      compendium
    );
    expect(nobleGenies.armorClass).toBe(17); // Genie's Splendor 10 + 3 DEX + 4 CHA
    expect(nobleGenies.defenses.resistances).toContain('Lightning');
    expect(nobleGenies.attacks.some((a) => a.name.includes("Efreeti's Fury"))).toBe(true);
    expect(nobleGenies.choiceSlots.some((s) => s.id === 'skill-noble-genies-paladin-xphb')).toBe(
      true
    );
  });

  it('supports Monk (7), Ranger (6), and Rogue (6) subclass suites', () => {
    const longsword = compendium.items.find((i) => i.edition === '2014' && i.name === 'Longsword')!;
    const rapier = compendium.items.find((i) => i.edition === '2024' && i.name === 'Rapier')!;

    // 1. Monk: Elements 2024, Astral Self, Ascendant Dragon, Kensei, Drunken Master, Long Death, Sun Soul
    const elemMonk2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'monk-xphb', subclassId: 'monk-elements-xphb', level: 5 }],
        activeBuffs: ['monk-elemental-attunement'],
        subclassTrackers: { monkElementType: 'Lightning' },
      }),
      compendium
    );
    const elemUnarmed = elemMonk2024.attacks.find((a) => a.isUnarmedStrike)!;
    expect(elemUnarmed.damageType).toBe('Lightning');
    expect(elemUnarmed.properties).toContain('Reach (+10 ft)');

    const astralMonk = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'monk-phb', subclassId: 'monk-astral-self-tce', level: 5 }],
        baseAbilities: { str: 10, dex: 14, con: 14, int: 10, wis: 18, cha: 8 },
        activeBuffs: ['monk-astral-arms'],
      }),
      compendium
    );
    const astralUnarmed = astralMonk.attacks.find((a) => a.isUnarmedStrike)!;
    expect(astralUnarmed.abilityUsed).toBe('wis');
    expect(astralUnarmed.damageType).toBe('Force');
    expect(astralMonk.savingThrows.str.bonus).toBe(7); // WIS +4 + PB +3

    const dragonMonk = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'monk-phb', subclassId: 'monk-ascendant-dragon-ftd', level: 5 }],
        subclassTrackers: { ascendantDragonElement: 'Fire' },
      }),
      compendium
    );
    expect(dragonMonk.resources.find((r) => r.id === 'monk-breath-of-the-dragon')?.max).toBe(3);
    expect(dragonMonk.attacks.find((a) => a.isUnarmedStrike)?.damageType).toBe('Fire');

    const kenseiMonk = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'monk-phb', subclassId: 'monk-kensei-xge', level: 5 }],
        baseAbilities: { str: 10, dex: 18, con: 14, int: 10, wis: 16, cha: 8 },
        activeBuffs: ['monk-agile-parry'],
        choices: {
          selections: { 'kensei-melee-monk-phb': ['longsword'] },
          asiChoices: {},
        },
        inventory: [{ instanceId: 'k1', itemId: longsword.id, quantity: 1, equipped: true }],
      }),
      compendium
    );
    expect(kenseiMonk.armorClass).toBe(19); // 10 + 4 DEX + 3 WIS + 2 Agile Parry
    expect(kenseiMonk.attacks[0].abilityUsed).toBe('dex');
    expect(kenseiMonk.attacks[0].proficient).toBe(true);

    const drunkenMonk = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'monk-phb', subclassId: 'monk-drunken-master-xge', level: 3 }],
      }),
      compendium
    );
    expect(drunkenMonk.skills.find((s) => s.key === 'performance')?.proficiency).toBe('proficient');
    expect(drunkenMonk.proficiencies.tools).toContain("Brewer's Supplies");

    const longDeathMonk = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'monk-phb', subclassId: 'monk-long-death-scag', level: 5 }],
        baseAbilities: { str: 10, dex: 16, con: 14, int: 10, wis: 16, cha: 8 },
      }),
      compendium
    );
    expect(longDeathMonk.subclassMeta.longDeathMonk?.touchOfDeathTempHp).toBe(8); // 3 WIS + 5 Lv

    const sunSoulMonk = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'monk-phb', subclassId: 'monk-sun-soul-xge', level: 5 }],
      }),
      compendium
    );
    expect(sunSoulMonk.attacks.some((a) => a.name === 'Radiant Sun Bolt')).toBe(true);

    // 2. Ranger: Fey Wanderer, Swarmkeeper, Horizon Walker, Monster Slayer, Winter Walker, Hollow Warden
    const feyRanger = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'ranger-xphb', subclassId: 'ranger-fey-wanderer-xphb', level: 5 }],
        baseAbilities: { str: 10, dex: 16, con: 14, int: 10, wis: 16, cha: 12 },
        activeBuffs: ['ranger-dreadful-strikes'],
        inventory: [{ instanceId: 'r1', itemId: rapier.id, quantity: 1, equipped: true }],
      }),
      compendium
    );
    // Persuasion: +1 CHA + 3 WIS (Otherworldly Glamour) = +4
    expect(feyRanger.skills.find((s) => s.key === 'persuasion')?.bonus).toBe(4);
    expect(feyRanger.attacks[0].damage).toContain('+ 1d4');

    const horizonRanger = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'ranger-phb', subclassId: 'ranger-horizon-walker-xge', level: 11 }],
        activeBuffs: ['ranger-planar-warrior'],
        inventory: [{ instanceId: 'r1', itemId: rapier.id, quantity: 1, equipped: true }],
      }),
      compendium
    );
    expect(horizonRanger.resources.find((r) => r.id === 'ranger-detect-portal')?.max).toBe(1);
    expect(horizonRanger.attacks[0].damage).toContain('+ 2d8');

    const winterRanger = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'ranger-xphb', subclassId: 'ranger-winter-walker-frhof', level: 11 }],
        baseAbilities: { str: 10, dex: 16, con: 14, int: 10, wis: 16, cha: 10 },
      }),
      compendium
    );
    expect(winterRanger.defenses.resistances).toContain('Cold');
    expect(winterRanger.resources.find((r) => r.id === 'ranger-fortifying-soul')?.max).toBe(1);
    expect(winterRanger.resources.find((r) => r.id === 'ranger-chilling-retribution')?.max).toBe(3);

    const hollowRanger = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'ranger-xphb', subclassId: 'ranger-hollow-warden-rhw', level: 7 }],
        baseAbilities: { str: 10, dex: 16, con: 14, int: 10, wis: 16, cha: 10 },
        activeBuffs: ['ranger-wrath-of-the-wild'],
      }),
      compendium
    );
    expect(hollowRanger.armorClass).toBe(14); // 10 + 3 DEX + 1 Ancient Armor
    expect(hollowRanger.savingThrows.con.bonus).toBe(5); // +2 CON + 3 WIS Hungering Might

    // 3. Rogue: Thief, Scout, Phantom, Inquisitive, Mastermind, Scion of the Three
    const thiefRogue = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'rogue-xphb', subclassId: 'rogue-thief-xphb', level: 3 }],
      }),
      compendium
    );
    expect(thiefRogue.speed.climb).toBe(thiefRogue.speed.walk);

    const scoutRogue = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'rogue-phb', subclassId: 'rogue-scout-xge', level: 3 }],
      }),
      compendium
    );
    expect(scoutRogue.skills.find((s) => s.key === 'nature')?.proficiency).toBe('expertise');
    expect(scoutRogue.skills.find((s) => s.key === 'survival')?.proficiency).toBe('expertise');

    const phantomRogue = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'rogue-phb', subclassId: 'rogue-phantom-tce', level: 9 }],
        subclassTrackers: { phantomWhisperProficiency: 'arcana' },
      }),
      compendium
    );
    expect(phantomRogue.skills.find((s) => s.key === 'arcana')?.proficiency).toBe('proficient');
    expect(phantomRogue.resources.find((r) => r.id === 'rogue-wails-from-the-grave')?.max).toBe(4);
    expect(phantomRogue.resources.find((r) => r.id === 'rogue-soul-trinkets')?.max).toBe(4);

    const inquisitiveRogue = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'rogue-phb', subclassId: 'rogue-inquisitive-xge', level: 3 }],
      }),
      compendium
    );
    expect(inquisitiveRogue.skills.find((s) => s.key === 'insight')?.minRoll).toBe(8);

    const mastermindRogue = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'rogue-phb', subclassId: 'rogue-mastermind-xge', level: 3 }],
      }),
      compendium
    );
    expect(mastermindRogue.proficiencies.tools).toEqual(
      expect.arrayContaining(['Disguise Kit', 'Forgery Kit', 'Gaming Set'])
    );

    const scionRogue = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'rogue-xphb', subclassId: 'rogue-scion-of-the-three-frhof', level: 5 }],
        baseAbilities: { str: 10, dex: 16, con: 14, int: 16, wis: 10, cha: 10 },
        subclassTrackers: { scionAllegiance: 'myrkul' },
      }),
      compendium
    );
    expect(scionRogue.defenses.resistances).toContain('Necrotic');
    expect(scionRogue.spellcasting.innateSpells.some((s) => s.name === 'Chill Touch')).toBe(true);
    expect(scionRogue.resources.find((r) => r.id === 'rogue-bloodthirst')?.max).toBe(3);
  });

  it('supports Sorcerer (5), Warlock (9), and Wizard (8) subclass suites', () => {
    const longsword = compendium.items.find((i) => i.edition === '2014' && i.name === 'Longsword')!;
    const fireball = compendium.spells.find((s) => s.id === 'fireball-phb')!;

    // 1. Sorcerer: Divine Soul, Shadow Magic, Lunar Sorcery, Storm Sorcery, Spellfire Sorcery
    const divineSoul = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'sorcerer-phb', subclassId: 'sorcerer-divine-soul-xge', level: 3 }],
        subclassTrackers: { divineSoulAffinity: 'law' },
      }),
      compendium
    );
    expect(divineSoul.spellcasting.subclassSpells.some((s) => s.name === 'Bless')).toBe(true);
    expect(divineSoul.resources.find((r) => r.id === 'sorcerer-favored-by-the-gods')?.max).toBe(1);
    const sorcSpellSlot = divineSoul.choiceSlots.find((s) => s.id === 'spells-sorcerer-phb');
    expect(sorcSpellSlot?.options.some((o) => o.label.includes('Spiritual Weapon'))).toBe(true);

    const shadowSorc = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'sorcerer-phb', subclassId: 'sorcerer-shadow-xge', level: 6 }],
      }),
      compendium
    );
    expect(shadowSorc.senses).toContain('Darkvision 120 ft');
    expect(shadowSorc.resources.find((r) => r.id === 'sorcerer-strength-of-the-grave')?.max).toBe(1);
    expect(shadowSorc.subclassMeta.companion?.kind).toBe('hound-of-ill-omen');
    expect(shadowSorc.subclassMeta.companion?.maxHp).toBe(37);

    const lunarSorc = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'sorcerer-phb', subclassId: 'sorcerer-lunar-dsotdq', level: 6 }],
        subclassTrackers: { lunarPhase: 'new' },
      }),
      compendium
    );
    expect(
      lunarSorc.spellcasting.subclassSpells.some(
        (s) => s.name === 'Ray of Sickness' && s.subclassName.includes('★ New Moon')
      )
    ).toBe(true);
    expect(lunarSorc.resources.find((r) => r.id === 'sorcerer-lunar-free-cast')?.max).toBe(3);
    expect(lunarSorc.spellcasting.innateSpells.some((s) => s.name === 'Sacred Flame')).toBe(true);

    const stormSorc = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'sorcerer-phb', subclassId: 'sorcerer-storm-xge', level: 6 }],
      }),
      compendium
    );
    expect(stormSorc.defenses.resistances).toEqual(expect.arrayContaining(['Lightning', 'Thunder']));

    const spellfireSorc = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'sorcerer-xphb', subclassId: 'sorcerer-spellfire-frhof', level: 18 }],
        baseAbilities: { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 18 },
      }),
      compendium
    );
    expect(spellfireSorc.subclassMeta.spellfireSorcery?.bolsteringFlatBonus).toBe(22); // 4 CHA + 18 Lv
    expect(spellfireSorc.subclassMeta.spellfireSorcery?.radiantFireDice).toBe('1d8');
    expect(spellfireSorc.resources.find((r) => r.id === 'sorcerer-crown-of-spellfire')?.max).toBe(1);

    // 2. Warlock: Hexblade, Fiend, Celestial, Genie, Fathomless, Archfey, GOO, Undead, Undying
    const hexblade = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'warlock-phb', subclassId: 'warlock-hexblade-xge', level: 5 }],
        baseAbilities: { str: 10, dex: 12, con: 14, int: 10, wis: 10, cha: 18 },
        inventory: [{ instanceId: 'hb-w1', itemId: longsword.id, quantity: 1, equipped: true }],
        activeBuffs: ['hexblades-curse'],
      }),
      compendium
    );
    expect(hexblade.armorProficiencies.medium).toBe(true);
    expect(hexblade.armorProficiencies.shield).toBe(true);
    expect(hexblade.attacks[0].abilityUsed).toBe('cha');
    expect(hexblade.attacks[0].critRange).toBe(19);
    expect(hexblade.attacks[0].damage).toBe('1d8 + 7'); // +4 CHA + 3 PB
    expect(hexblade.resources.find((r) => r.id === 'warlock-hexblades-curse')?.max).toBe(1);

    const fiend2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'warlock-xphb', subclassId: 'warlock-fiend-xphb', level: 6 }],
        baseAbilities: { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 18 },
      }),
      compendium
    );
    expect(fiend2024.subclassMeta.fiendWarlock?.darkOnesBlessingTempHp).toBe(10); // 4 CHA + 6 Lv
    expect(fiend2024.resources.find((r) => r.id === 'warlock-dark-ones-own-luck')?.max).toBe(4);
    expect(fiend2024.resources.find((r) => r.id === 'warlock-dark-ones-own-luck')?.recharge).toBe(
      'long'
    );

    const celestial = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'warlock-xphb', subclassId: 'warlock-celestial-xphb', level: 6 }],
        baseAbilities: { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 18 },
      }),
      compendium
    );
    expect(celestial.resources.find((r) => r.id === 'warlock-healing-light')?.max).toBe(7);
    expect(celestial.defenses.resistances).toContain('Radiant');
    expect(celestial.subclassMeta.celestialWarlock?.radiantSoulBonus).toBe(4);
    const radiantFireball = computeSpellUpcastSummary(fireball, 3, { radiantSoulBonus: 4 });
    expect(radiantFireball.scaledFormula).toContain('+ 4 (Radiant Soul)');

    const genie = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'warlock-phb', subclassId: 'warlock-genie-tce', level: 6 }],
        subclassTrackers: { genieKind: 'dao' },
        activeBuffs: ['genies-wrath'],
      }),
      compendium
    );
    expect(genie.defenses.resistances).toContain('Bludgeoning');
    expect(genie.resources.find((r) => r.id === 'warlock-elemental-gift-fly')?.max).toBe(3);

    const fathomless = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'warlock-phb', subclassId: 'warlock-fathomless-tce', level: 6 }],
      }),
      compendium
    );
    expect(fathomless.speed.swim).toBe(40);
    expect(fathomless.defenses.resistances).toContain('Cold');
    expect(fathomless.attacks.some((a) => a.name === 'Tentacle of the Deeps')).toBe(true);
    expect(fathomless.resources.find((r) => r.id === 'warlock-tentacle-of-the-deeps')?.max).toBe(3);

    const archfey2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'warlock-xphb', subclassId: 'warlock-archfey-xphb', level: 3 }],
        baseAbilities: { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 18 },
      }),
      compendium
    );
    expect(archfey2024.resources.find((r) => r.id === 'warlock-steps-of-the-fey')?.max).toBe(4);
    expect(archfey2024.spellcasting.innateSpells.some((s) => s.name === 'Misty Step')).toBe(true);

    const goo2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'warlock-phb', subclassId: 'warlock-great-old-one-phb', level: 6 }],
      }),
      compendium
    );
    expect(goo2014.senses).toContain('Telepathy 30 ft (Awakened Mind)');
    expect(goo2014.resources.find((r) => r.id === 'warlock-entropic-ward')?.max).toBe(1);

    const undead = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'warlock-phb', subclassId: 'warlock-undead-vrgr', level: 5 }],
        activeBuffs: ['undead-form-of-dread'],
      }),
      compendium
    );
    expect(undead.defenses.conditionImmunities).toContain('Frightened');
    expect(undead.resources.find((r) => r.id === 'warlock-form-of-dread')?.max).toBe(3);

    const undying = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'warlock-phb', subclassId: 'warlock-undying-scag', level: 6 }],
      }),
      compendium
    );
    expect(undying.spellcasting.innateSpells.some((s) => s.name === 'Spare the Dying')).toBe(true);
    expect(undying.resources.find((r) => r.id === 'warlock-defy-death')?.max).toBe(1);

    // 3. Wizard: Evocation, Scribes, Necromancy, Illusion, Conjuration, Enchantment, Transmutation, Graviturgy
    const evoker = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: 'wizard-evoker-xphb', level: 10 }],
        baseAbilities: { str: 8, dex: 14, con: 14, int: 20, wis: 12, cha: 10 },
      }),
      compendium
    );
    expect(evoker.subclassMeta.evocationWizard?.empoweredIntBonus).toBe(5);
    const evocFireball = computeSpellUpcastSummary(fireball, 3, { empoweredEvocationBonus: 5 });
    expect(evocFireball.scaledFormula).toContain('+ 5 (Evoker)');

    const scribes = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'wizard-phb', subclassId: 'wizard-scribes-tce', level: 6 }],
      }),
      compendium
    );
    expect(scribes.subclassMeta.companion?.kind).toBe('manifest-mind');
    expect(scribes.resources.find((r) => r.id === 'wizard-manifest-mind-casts')?.max).toBe(3);

    const necromancer = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'wizard-phb', subclassId: 'wizard-necromancy-phb', level: 6 }],
      }),
      compendium
    );
    expect(necromancer.subclassMeta.necromancyWizard?.hasUndeadThralls).toBe(true);

    const illusionist = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: 'wizard-illusionist-xphb', level: 10 }],
      }),
      compendium
    );
    expect(illusionist.spellcasting.innateSpells.some((s) => s.name === 'Minor Illusion')).toBe(true);
    expect(illusionist.resources.find((r) => r.id === 'wizard-illusory-self')?.max).toBe(1);

    const conjurer = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'wizard-phb', subclassId: 'wizard-conjuration-phb', level: 10 }],
      }),
      compendium
    );
    expect(conjurer.resources.find((r) => r.id === 'wizard-benign-transposition')?.max).toBe(1);
    expect(
      conjurer.concentrationMeta.bonusNotes.some((n) => n.includes('Focused Conjuration'))
    ).toBe(true);

    const enchanter = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'wizard-phb', subclassId: 'wizard-enchantment-phb', level: 6 }],
      }),
      compendium
    );
    expect(enchanter.subclassMeta.enchantmentWizard?.hasInstinctiveCharm).toBe(true);

    const transmuterCon = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'wizard-phb', subclassId: 'wizard-transmutation-phb', level: 6 }],
        baseAbilities: { str: 8, dex: 14, con: 14, int: 18, wis: 10, cha: 10 },
        subclassTrackers: { transmutersStone: 'con-save' },
      }),
      compendium
    );
    expect(transmuterCon.savingThrows.con.proficient).toBe(true);
    expect(transmuterCon.savingThrows.con.bonus).toBe(5); // +2 CON + 3 PB
    expect(transmuterCon.concentrationMeta.conSaveBonus).toBe(5);

    const transmuterFire = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'wizard-phb', subclassId: 'wizard-transmutation-phb', level: 6 }],
        subclassTrackers: { transmutersStone: 'fire' },
      }),
      compendium
    );
    expect(transmuterFire.defenses.resistances).toContain('Fire');

    const graviturgyHalve = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'wizard-phb', subclassId: 'wizard-graviturgy-egw', level: 6 }],
        activeBuffs: ['graviturgy-adjust-density'],
        subclassTrackers: { adjustDensityMode: 'halve' },
      }),
      compendium
    );
    expect(graviturgyHalve.speed.walk).toBe(40); // 30 + 10
    expect(graviturgyHalve.savingThrows.str.disadvantage).toBe(true);
    expect(graviturgyHalve.skills.find((s) => s.key === 'athletics')?.disadvantage).toBe(true);

    const graviturgyDouble = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'wizard-phb', subclassId: 'wizard-graviturgy-egw', level: 6 }],
        activeBuffs: ['graviturgy-adjust-density'],
        subclassTrackers: { adjustDensityMode: 'double' },
      }),
      compendium
    );
    expect(graviturgyDouble.speed.walk).toBe(20); // 30 - 10
    expect(graviturgyDouble.savingThrows.str.advantage).toBe(true);
    expect(graviturgyDouble.skills.find((s) => s.key === 'athletics')?.advantage).toBe(true);
  });

  it('enforces 2024 Level 3 unlock levels, per-subclass edition checks, Pyromancer, and Vestige Patron', () => {
    // 1. 2024 Level 3 Subclass Gating (even for legacy Lv 1 subclasses on a 2024 class)
    const sorc2024Lv2 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'sorcerer-xphb', subclassId: 'sorcerer-divine-soul-xge', level: 2 }],
      }),
      compendium
    );
    expect(sorc2024Lv2.subclassMeta.divineSoul).toBeUndefined();
    expect(sorc2024Lv2.spellcasting.subclassSpells).toHaveLength(0);
    const sorc2024Lv2Spells = sorc2024Lv2.choiceSlots.find((s) => s.id === 'spells-sorcerer-xphb');
    expect(sorc2024Lv2Spells?.options.some((o) => o.label.includes('Cure Wounds'))).toBe(false);

    const sorc2014Lv1 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'sorcerer-phb', subclassId: 'sorcerer-divine-soul-xge', level: 1 }],
      }),
      compendium
    );
    expect(sorc2014Lv1.subclassMeta.divineSoul?.bonusSpellName).toBe('Cure Wounds');

    // 2. Per-subclass edition checks: Legacy 2014 Warlock subclass on a 2024 Warlock uses 2014 features
    const legacyArchfeyOn2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'warlock-xphb', subclassId: 'warlock-archfey-phb', level: 3 }],
      }),
      compendium
    );
    expect(legacyArchfeyOn2024.resources.some((r) => r.id === 'warlock-fey-presence')).toBe(true);
    expect(legacyArchfeyOn2024.resources.some((r) => r.id === 'warlock-steps-of-the-fey')).toBe(
      false
    );

    const legacyFiendOn2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'warlock-xphb', subclassId: 'warlock-fiend-phb', level: 6 }],
        baseAbilities: { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 18 },
      }),
      compendium
    );
    expect(legacyFiendOn2024.resources.find((r) => r.id === 'warlock-dark-ones-own-luck')?.max).toBe(
      1
    );
    expect(
      legacyFiendOn2024.resources.find((r) => r.id === 'warlock-dark-ones-own-luck')?.recharge
    ).toBe('short');

    // 3. 2024 Wizard Unlock Levels (Evoker, Conjurer, Transmuter, Enchanter, Illusionist)
    const evoker2024Lv3 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: 'wizard-evoker-xphb', level: 3 }],
      }),
      compendium
    );
    expect(evoker2024Lv3.subclassMeta.evocationWizard?.hasPotentCantrip).toBe(true);
    expect(evoker2024Lv3.subclassMeta.evocationWizard?.hasSculptSpells).toBe(false);

    const conjurer2024Lv3 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: 'wizard-conjurer-au', level: 3 }],
      }),
      compendium
    );
    expect(conjurer2024Lv3.resources.find((r) => r.id === 'wizard-benign-transposition')?.max).toBe(
      1
    );

    const transmuter2024Lv3 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: 'wizard-transmuter-au', level: 3 }],
        subclassTrackers: { transmutersStone: 'con-save' },
      }),
      compendium
    );
    expect(transmuter2024Lv3.subclassMeta.transmutationWizard?.hasStone).toBe(true);
    expect(transmuter2024Lv3.savingThrows.con.proficient).toBe(true);

    const enchanter2024Lv6 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: 'wizard-enchanter-au', level: 6 }],
      }),
      compendium
    );
    expect(enchanter2024Lv6.subclassMeta.enchantmentWizard?.hasSplitEnchantment).toBe(true);
    expect(enchanter2024Lv6.subclassMeta.enchantmentWizard?.hasInstinctiveCharm).toBe(false);

    const illusionist2024Lv6 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: 'wizard-illusionist-xphb', level: 6 }],
      }),
      compendium
    );
    expect(illusionist2024Lv6.subclassMeta.illusionWizard?.hasPhantasmalCreatures).toBe(true);
    expect(illusionist2024Lv6.subclassMeta.illusionWizard?.hasMalleable).toBe(false);

    // 4. Sorcerer Pyromancer (PSK)
    const pyro6 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'sorcerer-phb', subclassId: 'sorcerer-pyromancer-psk-psk', level: 6 }],
      }),
      compendium
    );
    expect(pyro6.defenses.resistances).toContain('Fire');
    expect(pyro6.subclassMeta.pyromancerSorcery?.heartOfFireDamage).toBe(3);

    const pyro18 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'sorcerer-phb', subclassId: 'sorcerer-pyromancer-psk-psk', level: 18 }],
      }),
      compendium
    );
    expect(pyro18.defenses.immunities).toContain('Fire');
    expect(pyro18.subclassMeta.pyromancerSorcery?.pyromancersFuryDamage).toBe(18);

    // 5. Warlock Vestige Patron (AU)
    const vestige = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'warlock-xphb', subclassId: 'warlock-vestige-au', level: 10 }],
        subclassTrackers: { vestigeDomain: 'life', vestigeType: 'undead' },
      }),
      compendium
    );
    expect(vestige.spellcasting.subclassSpells.some((s) => s.name === 'Revivify')).toBe(true);
    expect(vestige.spellcasting.subclassSpells.some((s) => s.name === 'Fireball')).toBe(false);
    expect(vestige.defenses.resistances).toContain('Necrotic');
    expect(vestige.subclassMeta.companion?.kind).toBe('vestige-companion');
    expect(vestige.subclassMeta.companion?.maxHp).toBe(55); // 5 + 5*10
    expect(vestige.resources.find((r) => r.id === 'warlock-vestige-divine-power')?.recharge).toBe(
      'short'
    );
    expect(vestige.resources.find((r) => r.id === 'warlock-vestige-recovery')?.max).toBe(1);
  });

  it('enforces Critical Rules Fixes C1–C16 accurately', () => {
    const longsword = compendium.items.find((i) => i.edition === '2014' && i.name === 'Longsword')!;
    const plate2014 = compendium.items.find(
      (i) => i.edition === '2014' && i.name === 'Plate Armor'
    )!;
    const shield2014 = compendium.items.find((i) => i.edition === '2014' && i.name === 'Shield')!;
    const fireBolt2014 = compendium.spells.find(
      (s) => s.edition === '2014' && s.name === 'Fire Bolt'
    )!;

    // C1 & C2: 2014 Wizard, Paladin, and Artificer prepared spell limits
    const wiz2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'wizard-phb', subclassId: 'wizard-evocation-phb', level: 5 }],
        baseAbilities: { str: 8, dex: 14, con: 14, int: 18, wis: 10, cha: 10 },
      }),
      compendium
    );
    expect(wiz2014.spellcasting.spellsLimit).toBe(9); // Lv 5 + 4 INT (NOT 2!)

    const pal2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'paladin-phb', subclassId: 'paladin-devotion-phb', level: 5 }],
        baseAbilities: { str: 16, dex: 10, con: 14, int: 8, wis: 10, cha: 16 },
      }),
      compendium
    );
    expect(pal2014.spellcasting.spellsLimit).toBe(5); // floor(5/2)=2 + 3 CHA (NOT 8!)

    const art2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'artificer-tce', subclassId: 'artificer-alchemist-tce', level: 5 }],
        baseAbilities: { str: 10, dex: 12, con: 14, int: 18, wis: 10, cha: 10 },
      }),
      compendium
    );
    expect(art2014.spellcasting.spellsLimit).toBe(6); // floor(5/2)=2 + 4 INT (NOT 9!)

    // C3: 2024 Acolyte / Guide / Sage Origin Feat ("Magic Initiate; Cleric/Druid/Wizard")
    const acolyte2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        backgroundId: 'acolyte-xphb',
        classes: [{ classId: 'fighter-xphb', subclassId: null, level: 1 }],
      }),
      compendium
    );
    expect(acolyte2024.activeFeats.some((f) => f.name === 'Magic Initiate')).toBe(true);
    expect(
      acolyte2024.choiceSlots.some(
        (s) => s.id === 'magic-initiate-cantrips' && s.title.includes('Cleric')
      )
    ).toBe(true);
    expect(acolyte2024.resources.some((r) => r.id === 'feat-magic-initiate')).toBe(true);

    // C4: 2014 Variant subraces replace base ASIs instead of double-stacking
    const zarielTiefling = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'tiefling-phb',
        speciesSubOptionId: 'tiefling-zariel-mtf',
        baseAbilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
        classes: [{ classId: 'fighter-phb', subclassId: null, level: 1 }],
      }),
      compendium
    );
    expect(zarielTiefling.abilities.cha.total).toBe(12); // +2 CHA (NOT +4)
    expect(zarielTiefling.abilities.str.total).toBe(11); // +1 STR
    expect(zarielTiefling.abilities.int.total).toBe(10); // base +1 INT replaced!

    const stormHalfElf = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'half-elf-phb',
        speciesSubOptionId: 'half-elf-variant-mark-of-storm-erlw',
        baseAbilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
        classes: [{ classId: 'fighter-phb', subclassId: null, level: 1 }],
      }),
      compendium
    );
    expect(stormHalfElf.abilities.cha.total).toBe(12); // +2 CHA (NOT +4)
    expect(stormHalfElf.abilities.dex.total).toBe(11); // +1 DEX
    expect(stormHalfElf.choiceSlots.some((s) => s.id === 'species-ability')).toBe(false);

    // Classic additive subrace (Hill Dwarf) still adds cleanly
    const hillDwarf = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'dwarf-phb',
        speciesSubOptionId: 'dwarf-hill-phb',
        baseAbilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
        classes: [{ classId: 'fighter-phb', subclassId: null, level: 1 }],
      }),
      compendium
    );
    expect(hillDwarf.abilities.con.total).toBe(12);
    expect(hillDwarf.abilities.wis.total).toBe(11);

    // C5: 2014 Paladin 3 / Ranger 1 (Ranger Lv 1 has no Spellcasting yet) keeps 3 Lv 1 slots
    const pal3Rng1 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [
          { classId: 'paladin-phb', subclassId: 'paladin-devotion-phb', level: 3 },
          { classId: 'ranger-phb', subclassId: null, level: 1 },
        ],
      }),
      compendium
    );
    expect(pal3Rng1.spellcasting.spellSlots[0]).toBe(3);

    // C6 & C7: Conditions & Non-Proficient Armor mechanics
    const paralyzedPoisoned = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'fighter-phb', subclassId: null, level: 5 }],
        inventory: [{ instanceId: 'w1', itemId: longsword.id, quantity: 1, equipped: true }],
        conditions: ['Paralyzed', 'Poisoned'],
      }),
      compendium
    );
    expect(paralyzedPoisoned.speed.walk).toBe(0);
    expect(paralyzedPoisoned.savingThrows.str.autoFail).toBe(true);
    expect(paralyzedPoisoned.savingThrows.dex.autoFail).toBe(true);
    expect(paralyzedPoisoned.attacks[0].disadvantage).toBe(true);
    expect(paralyzedPoisoned.attacks[0].disadvantageReason).toContain('Poisoned');
    expect(paralyzedPoisoned.skills.find((s) => s.key === 'perception')?.disadvantage).toBe(true);

    // C8: Passive scores apply ±5 for Disadvantage/Advantage & 2014 Observant adds +5 to Investigation too
    expect(paralyzedPoisoned.passivePerception).toBe(
      10 + paralyzedPoisoned.skills.find((s) => s.key === 'perception')!.bonus - 5
    );
    const observantWiz = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'wizard-phb', subclassId: 'wizard-evocation-phb', level: 4 }],
        baseAbilities: { str: 8, dex: 12, con: 12, int: 16, wis: 14, cha: 10 },
        choices: {
          selections: {},
          asiChoices: {
            'asi-wizard-phb-lv-4': { mode: 'feat', featId: 'observant-phb' },
          },
        },
      }),
      compendium
    );
    expect(observantWiz.passivePerception).toBe(10 + 2 + 5);
    expect(observantWiz.passiveInvestigation).toBe(10 + 3 + 5);

    // C7: Non-proficient heavy armor imposes Disadvantage on STR/DEX saves, checks, attacks, Initiative
    const wizardInPlate = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'wizard-phb', subclassId: null, level: 1 }],
        inventory: [
          { instanceId: 'a1', itemId: plate2014.id, quantity: 1, equipped: true },
          { instanceId: 'w1', itemId: longsword.id, quantity: 1, equipped: true },
        ],
      }),
      compendium
    );
    expect(wizardInPlate.savingThrows.str.disadvantage).toBe(true);
    expect(wizardInPlate.savingThrows.dex.disadvantage).toBe(true);
    expect(wizardInPlate.skills.find((s) => s.key === 'acrobatics')?.disadvantage).toBe(true);
    expect(wizardInPlate.attacks[0].disadvantage).toBe(true);
    expect(wizardInPlate.subclassMeta.initiativeDisadvantageSources?.length).toBeGreaterThan(0);

    // C10: Multiclass Unarmored Defense (Barbarian first, then Monk with higher WIS) keeps Barbarian ONLY
    const barbMonk = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [
          { classId: 'barbarian-phb', subclassId: null, level: 1 },
          { classId: 'monk-phb', subclassId: null, level: 1 },
        ],
        baseAbilities: { str: 14, dex: 14, con: 12, int: 10, wis: 20, cha: 10 },
      }),
      compendium
    );
    expect(barbMonk.armorClass).toBe(13); // 10 + 2 DEX + 1 CON (NOT Monk's 17!)

    // C10b: Species Natural Armor (Tortle flat 17, Shield -> 19)
    const tortle = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'tortle-mpmm',
        classes: [{ classId: 'cleric-phb', subclassId: 'cleric-life-phb', level: 1 }],
        baseAbilities: { str: 14, dex: 8, con: 14, int: 10, wis: 16, cha: 10 },
        inventory: [{ instanceId: 's1', itemId: shield2014.id, quantity: 1, equipped: true }],
      }),
      compendium
    );
    expect(tortle.armorClass).toBe(19); // 17 Natural Armor + 2 Shield

    // C11: Bladesong suppressed when wielding Shield; 2024 Moon Druid Wild Shape replaces worn Plate AC
    const bladesingerWithShield = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'wizard-phb', subclassId: 'wizard-bladesinging-tce', level: 2 }],
        baseAbilities: { str: 8, dex: 14, con: 12, int: 18, wis: 10, cha: 10 },
        inventory: [{ instanceId: 's1', itemId: shield2014.id, quantity: 1, equipped: true }],
        activeBuffs: ['bladesong'],
      }),
      compendium
    );
    expect(bladesingerWithShield.armorClass).toBe(14); // 10 + 2 DEX + 2 Shield (Bladesong +4 suppressed)
    expect(bladesingerWithShield.speed.walk).toBe(30); // No +10 ft Bladesong speed

    const moonWildShapePlate = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'druid-xphb', subclassId: 'druid-moon-xphb', level: 3 }],
        baseAbilities: { str: 15, dex: 10, con: 14, int: 10, wis: 16, cha: 10 },
        inventory: [{ instanceId: 'a1', itemId: plate2014.id, quantity: 1, equipped: true }],
        activeBuffs: ['moon-wild-shape'],
      }),
      compendium
    );
    expect(moonWildShapePlate.armorClass).toBe(16); // 13 + 3 WIS (replaces Plate AC 18!)

    // C12: 2014 Jack of All Trades + Remarkable Athlete do NOT stack on Initiative
    const bardChamp = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [
          { classId: 'bard-phb', subclassId: null, level: 2 },
          { classId: 'fighter-phb', subclassId: 'fighter-champion-phb', level: 7 },
        ],
        baseAbilities: { str: 14, dex: 14, con: 12, int: 10, wis: 10, cha: 14 },
      }),
      compendium
    );
    // Lv 9 -> PB +4 -> both JoaT and RA are +2 -> must be DEX (+2) + single best (+2) = +4 (NOT +6!)
    expect(bardChamp.initiative).toBe(4);

    // C13: 2014 Cantrip scaling ("5th level (2d10), 11th level (3d10), and 17th level (4d10)")
    expect(computeCantripScaling(fireBolt2014, 1)).toBe('1d10');
    expect(computeCantripScaling(fireBolt2014, 5)).toBe('2d10');
    expect(computeCantripScaling(fireBolt2014, 11)).toBe('3d10');
    expect(computeCantripScaling(fireBolt2014, 17)).toBe('4d10');

    // C14: 2024 Exhaustion subtracts -2*lv from spellAttackBonus (not DC) & reduces all speeds (including fly)
    const exhCaster = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'aarakocra-mpmm',
        classes: [{ classId: 'wizard-xphb', subclassId: null, level: 1 }],
        baseAbilities: { str: 8, dex: 14, con: 12, int: 16, wis: 10, cha: 10 },
        exhaustion: 2,
      }),
      compendium
    );
    expect(exhCaster.spellcasting.spellSaveDC).toBe(13); // 8 + 2 PB + 3 INT (unchanged)
    expect(exhCaster.spellcasting.spellAttackBonus).toBe(1); // 2 PB + 3 INT - 4 Exhaustion
    expect(exhCaster.speed.walk).toBe(20); // 30 - 10
    if (exhCaster.speed.fly !== undefined) {
      expect(exhCaster.speed.fly).toBeLessThan(30);
    }

    // C15: Ascendant Dragon breathDice formats cleanly ("2d6" / "3d8", never "21d6")
    const ascMonk5 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'monk-phb', subclassId: 'monk-ascendant-dragon-ftd', level: 5 }],
      }),
      compendium
    );
    expect(ascMonk5.subclassMeta.ascendantDragonMonk?.breathDice).toBe('2d6');

    const ascMonk11 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'monk-phb', subclassId: 'monk-ascendant-dragon-ftd', level: 11 }],
      }),
      compendium
    );
    expect(ascMonk11.subclassMeta.ascendantDragonMonk?.breathDice).toBe('3d8');

    // C16: Multiclass with 2 companion subclasses keeps BOTH companions with independent HP
    const dualComp = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [
          { classId: 'artificer-tce', subclassId: 'artificer-battle-smith-tce', level: 3 },
          { classId: 'druid-phb', subclassId: 'druid-wildfire-tce', level: 2 },
        ],
        baseAbilities: { str: 10, dex: 12, con: 14, int: 16, wis: 14, cha: 10 },
        subclassTrackers: {
          companionHpById: { 'steel-defender': 12, 'wildfire-spirit': 7 },
        },
      }),
      compendium
    );
    expect(dualComp.subclassMeta.companions).toHaveLength(2);
    expect(dualComp.subclassMeta.companions?.find((c) => c.id === 'steel-defender')?.currentHp).toBe(12);
    expect(dualComp.subclassMeta.companions?.find((c) => c.id === 'wildfire-spirit')?.currentHp).toBe(7);
  });

  it('enforces 2014 vs 2024 Edition Accuracy E1–E17', () => {
    const longsword2014 = compendium.items.find((i) => i.edition === '2014' && i.name === 'Longsword')!;
    const scimitar2024 = compendium.items.find((i) => i.edition === '2024' && i.name === 'Scimitar')!;
    const greatclub2014 = compendium.items.find((i) => i.edition === '2014' && i.name === 'Greatclub')!;
    const epicBoon = compendium.feats.find(
      (f) =>
        f.edition === '2024' &&
        f.category === 'EB' &&
        f.abilityBonuses?.some((ab) => ab.choose?.from.includes('str'))
    )!;
    const fightingStyleFeat = compendium.feats.find(
      (f) => f.edition === '2024' && (f.category === 'FS' || f.category?.startsWith('FS:'))
    )!;
    const shieldSpell2024 = compendium.spells.find((s) => s.edition === '2024' && s.name === 'Shield')!;
    const emptyChoices = {
      selections: {},
      asiChoices: {},
      backgroundAbilityMode: '2-1' as const,
      backgroundAbilityBonuses: {},
      speciesAbilityBonuses: {},
    };

    // E1: 2024 Lv 19 Epic Boon slot, EB/FS filtering on Lv 4–16 ASIs, and per-ability cap 30
    const fighter19 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'fighter-xphb', subclassId: null, level: 19 }],
        baseAbilities: { str: 20, dex: 20, con: 14, int: 10, wis: 10, cha: 10 },
        choices: {
          ...emptyChoices,
          asiChoices: {
            'asi-fighter-xphb-lv-4': { mode: 'asi', asiIncreases: { dex: 2 } },
            'asi-fighter-xphb-lv-19': {
              mode: 'feat',
              featId: epicBoon.id,
              featAbilityBonus: 'str',
            },
          },
        },
      }),
      compendium
    );
    const lv4Asi = fighter19.choiceSlots.find((s) => s.id === 'asi-fighter-xphb-lv-4')!;
    const lv19Boon = fighter19.choiceSlots.find((s) => s.id === 'asi-fighter-xphb-lv-19')!;
    expect(lv19Boon).toBeDefined();
    expect(lv19Boon.title).toContain('Epic Boon');
    // Lv 4 ASI must NOT offer Epic Boons or Fighting Styles
    expect(lv4Asi.options.some((o) => o.id === epicBoon.id)).toBe(false);
    expect(lv4Asi.options.some((o) => o.id === fightingStyleFeat.id)).toBe(false);
    // Lv 19 slot DOES offer Epic Boons
    expect(lv19Boon.options.some((o) => o.id === epicBoon.id)).toBe(true);
    // Epic Boon cap-to-30 applies ONLY to the stat boosted by the Epic Boon (STR -> 21), NOT DEX (stays 20)
    expect(fighter19.abilities.str.total).toBe(21);
    expect(fighter19.abilities.dex.total).toBe(20);

    // E2: 2024 Barbarian Lv 20 gets 6 Rages (NOT 99 / unlimited); 2014 Barbarian Lv 20 gets Unlimited
    const barb20_2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'barbarian-xphb', subclassId: null, level: 20 }],
        baseAbilities: { str: 20, dex: 14, con: 20, int: 8, wis: 10, cha: 8 },
      }),
      compendium
    );
    const rage2024 = barb20_2024.resources.find((r) => r.id === 'barbarian-rage')!;
    expect(rage2024.max).toBe(6);
    expect(rage2024.unlimited).toBe(false);
    // E14: 2024 Primal Champion raises STR & CON cap to 25 (20 + 4 = 24; with +2 reaches 25!)
    const barb20_2024_25 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'barbarian-xphb', subclassId: null, level: 20 }],
        baseAbilities: { str: 20, dex: 14, con: 20, int: 8, wis: 10, cha: 8 },
        choices: {
          ...emptyChoices,
          asiChoices: {
            'asi-barbarian-xphb-lv-4': { mode: 'asi', asiIncreases: { str: 2 } },
          },
        },
      }),
      compendium
    );
    expect(barb20_2024_25.abilities.str.total).toBe(25);
    expect(barb20_2024_25.abilities.con.total).toBe(24);

    const barb20_2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'barbarian-phb', subclassId: null, level: 20 }],
        baseAbilities: { str: 20, dex: 14, con: 20, int: 8, wis: 10, cha: 8 },
        choices: {
          ...emptyChoices,
          asiChoices: {
            'asi-barbarian-phb-lv-4': { mode: 'asi', asiIncreases: { str: 2 } },
          },
        },
      }),
      compendium
    );
    expect(barb20_2014.resources.find((r) => r.id === 'barbarian-rage')?.unlimited).toBe(true);
    expect(barb20_2014.abilities.str.total).toBe(24); // 2014 Primal Champion caps at 24

    // E14: 2024 Monk Lv 20 Body and Mind (+4 DEX & +4 WIS, cap 25)
    const monk20_2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'monk-xphb', subclassId: null, level: 20 }],
        baseAbilities: { str: 10, dex: 20, con: 14, int: 10, wis: 20, cha: 8 },
        choices: {
          ...emptyChoices,
          asiChoices: {
            'asi-monk-xphb-lv-4': { mode: 'asi', asiIncreases: { dex: 2 } },
          },
        },
      }),
      compendium
    );
    expect(monk20_2024.abilities.dex.total).toBe(25);
    expect(monk20_2024.abilities.wis.total).toBe(24);

    // E3: 2024 Cleric Lv 18 gets 4 Channel Divinity uses (2014 Lv 18 gets 3)
    const cleric18_2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'cleric-xphb', subclassId: null, level: 18 }],
      }),
      compendium
    );
    expect(cleric18_2024.resources.find((r) => r.id === 'cleric-channel-divinity')?.max).toBe(4);
    const cleric18_2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'cleric-phb', subclassId: null, level: 18 }],
      }),
      compendium
    );
    expect(cleric18_2014.resources.find((r) => r.id === 'cleric-channel-divinity')?.max).toBe(3);

    // E5: 2024 Sorcerer Innate Sorcery active buff -> +1 Spell Save DC & Advantage on Sorcerer Spell Attacks
    const sorcInnateOff = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'sorcerer-xphb', subclassId: null, level: 5 }],
        baseAbilities: { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 18 },
      }),
      compendium
    );
    const sorcInnateOn = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'sorcerer-xphb', subclassId: null, level: 5 }],
        baseAbilities: { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 18 },
        activeBuffs: ['innate-sorcery'],
      }),
      compendium
    );
    expect(sorcInnateOff.availableBuffs.some((b) => b.id === 'innate-sorcery')).toBe(true);
    expect(sorcInnateOn.spellcasting.spellSaveDC).toBe((sorcInnateOff.spellcasting.spellSaveDC ?? 0) + 1);
    expect(sorcInnateOn.spellcasting.casters[0].spellAttackAdvantage).toBe('Innate Sorcery');

    // E6: 2024 Wild Heart Bear grants published PHB resistances (All except Force, Necrotic, Psychic, & Radiant)
    const wildHeartBear2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'barbarian-xphb', subclassId: 'barbarian-wild-heart-xphb', level: 5 }],
        activeBuffs: ['rage'],
      }),
      compendium
    );
    expect(wildHeartBear2024.defenses.resistances).toContain(
      'All Damage except Force, Necrotic, Psychic, & Radiant'
    );

    // E7: 2024 Beast Master Primal Companion scales AC & Damage off WIS (13 + WIS), while 2014 TCoE scales off PB
    const bm2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'ranger-xphb', subclassId: 'ranger-beast-master-xphb', level: 5 }],
        baseAbilities: { str: 10, dex: 14, con: 12, int: 10, wis: 18, cha: 10 },
      }),
      compendium
    );
    expect(bm2024.subclassMeta.companion?.ac).toBe(17); // 13 + 4 WIS (PB is 3)
    expect(bm2024.subclassMeta.companion?.attackDamage).toContain('1d8 + 2 + 4');

    const bm2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'ranger-phb', subclassId: 'ranger-beast-master-phb', level: 5 }],
        baseAbilities: { str: 10, dex: 14, con: 12, int: 10, wis: 18, cha: 10 },
      }),
      compendium
    );
    expect(bm2014.subclassMeta.companion?.ac).toBe(16); // 13 + 3 PB (2014)
    expect(bm2014.subclassMeta.companion?.attackDamage).toContain('1d8 + 2 + 3');

    // E8: 2024 Sea Druid Stormborn resistances & Fly speed only at Lv 10 while Wrath of the Sea is active
    const seaDruid10Inactive = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'druid-xphb', subclassId: 'druid-sea-xphb', level: 10 }],
      }),
      compendium
    );
    expect(seaDruid10Inactive.defenses.resistances).not.toContain('Cold');
    expect(seaDruid10Inactive.speed.fly).toBeUndefined();

    // E9: 2024 Land Druid Natural Recovery unlocks at Lv 6 (NOT Lv 3–5), while 2014 unlocks at Lv 2
    const land2024Lv5 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'druid-xphb', subclassId: 'druid-land-xphb', level: 5 }],
      }),
      compendium
    );
    expect(land2024Lv5.resources.find((r) => r.id === 'druid-natural-recovery')).toBeUndefined();
    expect(land2024Lv5.subclassMeta.landDruid?.naturalRecoveryMaxLevels).toBe(0);

    // E10: 2014 Pact of the Blade (non-Hexblade) does NOT switch weapon attacks to CHA; 2024 does
    const fiendBlade2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'warlock-phb', subclassId: 'warlock-fiend-phb', level: 3 }],
        baseAbilities: { str: 12, dex: 10, con: 12, int: 10, wis: 10, cha: 18 },
        choices: {
          ...emptyChoices,
          selections: { 'pact-boon-warlock-phb': ['pact-of-the-blade-phb'] },
        },
        inventory: [
          { instanceId: 'pw1', itemId: longsword2014.id, quantity: 1, equipped: true, isPactWeapon: true },
        ],
      }),
      compendium
    );
    expect(fiendBlade2014.attacks[0].abilityUsed).toBe('str');
    expect(fiendBlade2014.attacks[0].proficient).toBe(true);

    // E11: 2014 Ritual Casting restriction (Sorcerer/Ranger false; Wizard/Cleric true; 2024 all true)
    const sorc2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'sorcerer-phb', subclassId: null, level: 3 }],
      }),
      compendium
    );
    expect(sorc2014.spellcasting.casters[0].canRitualCast).toBe(false);
    expect(sorc2014.spellcasting.canRitualCast).toBe(false);

    const wiz2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'wizard-phb', subclassId: null, level: 3 }],
      }),
      compendium
    );
    expect(wiz2014.spellcasting.casters[0].canRitualCast).toBe(true);
    expect(sorcInnateOff.spellcasting.casters[0].canRitualCast).toBe(true);

    // E12: 2024 Psi Warrior & Soulknife Psionic Energy Dice scale by class level (not PB*2)
    const multiPsi2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [
          { classId: 'fighter-xphb', subclassId: 'fighter-psi-warrior-xphb', level: 3 },
          { classId: 'rogue-xphb', subclassId: 'rogue-soulknife-xphb', level: 3 },
        ],
      }),
      compendium
    );
    // Total level 6 -> PB +3 (PB*2 = 6), but each class is Lv 3 -> 4 dice each in 2024!
    expect(multiPsi2024.resources.find((r) => r.id === 'fighter-psionic-energy-dice')?.max).toBe(4);
    expect(multiPsi2024.resources.find((r) => r.id === 'rogue-psionic-energy-dice')?.max).toBe(4);

    // E13: 2024 Champion Remarkable Athlete grants Adv on Initiative & Athletics; legacy 2014 Champion on 2024 Fighter uses 2014 math
    const champ2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'fighter-xphb', subclassId: 'fighter-champion-xphb', level: 3 }],
      }),
      compendium
    );
    expect(champ2024.subclassMeta.initiativeAdvantageSources).toContain('Remarkable Athlete');
    expect(champ2024.skills.find((s) => s.key === 'athletics')?.advantage).toBe(true);

    const legacyChampOn2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'fighter-xphb', subclassId: 'fighter-champion-phb', level: 7 }],
        baseAbilities: { str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      }),
      compendium
    );
    expect(legacyChampOn2024.subclassMeta.initiativeAdvantageSources).toBeUndefined();
    expect(legacyChampOn2024.initiative).toBe(3); // DEX +1 + ceil(3/2)=2 from 2014 Remarkable Athlete

    // E15: 2024 Ranger Lv 2 Deft Explorer Expertise (1 pick) + Monk weapon eligibility (2024 Scimitar vs 2014 Greatclub)
    const ranger2_2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'ranger-xphb', subclassId: null, level: 2 }],
      }),
      compendium
    );
    const ranger2Exp = ranger2_2024.choiceSlots.find((s) => s.id === 'expertise-ranger-xphb-lv-2');
    expect(ranger2Exp?.maxSelections).toBe(1);

    const monkScimitar2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'monk-xphb', subclassId: null, level: 5 }],
        baseAbilities: { str: 10, dex: 18, con: 14, int: 10, wis: 16, cha: 10 },
        inventory: [{ instanceId: 'w1', itemId: scimitar2024.id, quantity: 1, equipped: true }],
      }),
      compendium
    );
    expect(monkScimitar2024.attacks[0].abilityUsed).toBe('dex');
    expect(monkScimitar2024.attacks[0].damage).toContain('1d8 + 4'); // Lv 5 2024 MA die overrides 1d6

    const monkGreatclub2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'monk-phb', subclassId: null, level: 5 }],
        baseAbilities: { str: 10, dex: 18, con: 14, int: 10, wis: 16, cha: 10 },
        inventory: [{ instanceId: 'w1', itemId: greatclub2014.id, quantity: 1, equipped: true }],
      }),
      compendium
    );
    // 2014 excludes Two-Handed simple weapons (Greatclub) from Monk Weapons -> uses STR, not DEX!
    expect(monkGreatclub2014.attacks[0].abilityUsed).toBe('str');

    // E16: 2024 Gloom Stalker Lv 11 (2d8), 2024 Warrior of Shadow DV, 2024 Clockwork no swaps, 2024 Artillerist Lv 9 Protector 2d8
    const gloom11 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'ranger-xphb', subclassId: 'ranger-gloom-stalker-xphb', level: 11 }],
      }),
      compendium
    );
    expect(gloom11.resources.find((r) => r.id === 'ranger-dreadful-strike')?.note).toContain('2d8');

    const shadowMonk2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'elf-xphb',
        classes: [{ classId: 'monk-xphb', subclassId: 'monk-shadow-xphb', level: 3 }],
      }),
      compendium
    );
    expect(shadowMonk2024.senses.some((s) => /Darkvision (120|180) ft/.test(s))).toBe(true);

    const clockwork2024NoSwap = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'sorcerer-xphb', subclassId: 'sorcerer-clockwork-xphb', level: 3 }],
        subclassTrackers: { sorcererBonusSpellSwaps: { alarm: shieldSpell2024.id } },
      }),
      compendium
    );
    expect(clockwork2024NoSwap.spellcasting.subclassSpells.some((s) => s.name === 'Alarm')).toBe(true);

    const artillerist9_2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'artificer-efa', subclassId: 'artificer-artillerist-efa', level: 9 }],
        baseAbilities: { str: 10, dex: 12, con: 14, int: 18, wis: 10, cha: 10 },
        subclassTrackers: { artilleristCannonMode: 'protector' },
      }),
      compendium
    );
    expect(artillerist9_2024.subclassMeta.companion?.tempHpAction?.dieCount).toBe(2);
    expect(artillerist9_2024.subclassMeta.companion?.tempHpAction?.label).toBe('2d8 + 4 Temp HP');

    // E17: 2024 Multiclass half-caster rounds UP (Paladin 3 / Wizard 3 -> ceil(3/2)=2 + 3 = ECL 5; 2014 -> floor(3/2)=1 + 3 = ECL 4)
    const palWiz2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [
          { classId: 'paladin-xphb', subclassId: null, level: 3 },
          { classId: 'wizard-xphb', subclassId: null, level: 3 },
        ],
      }),
      compendium
    );
    expect(palWiz2024.spellcasting.effectiveCasterLevel).toBe(5);

    const palWiz2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [
          { classId: 'paladin-phb', subclassId: null, level: 3 },
          { classId: 'wizard-phb', subclassId: null, level: 3 },
        ],
      }),
      compendium
    );
    expect(palWiz2014.spellcasting.effectiveCasterLevel).toBe(4);
  });

  it('enforces Minor Discrepancies & Edge Cases M1–M7', () => {
    const emptyChoices = {
      selections: {},
      asiChoices: {},
      backgroundAbilityMode: '2-1' as const,
      backgroundAbilityBonuses: {},
      speciesAbilityBonuses: {},
    };

    // M1: Upcast regexes for "for every slot level" (2024 Spiritual Weapon) and "increase by an additional 5" (2014 Aid)
    const spiritualWeapon2024 = compendium.spells.find(
      (s) => s.edition === '2024' && s.name === 'Spiritual Weapon'
    )!;
    const swUpcast = computeSpellUpcastSummary(spiritualWeapon2024, 4);
    expect(swUpcast.deltaNote).toBe('+2d8');
    expect(swUpcast.scaledFormula).toContain('3d8');

    const aid2014 = compendium.spells.find((s) => s.edition === '2014' && s.name === 'Aid')!;
    const aidUpcast = computeSpellUpcastSummary(aid2014, 4);
    expect(aidUpcast.deltaNote).toBe('+10');
    expect(aidUpcast.scaledFormula).toBe('15 HP');

    // M2: Weapon Mastery — Club does NOT match Greatclub; Barbarian Melee-only; proficiency & slice count enforced
    const club2024 = compendium.items.find((i) => i.edition === '2024' && i.name === 'Club')!;
    const greatclub2024 = compendium.items.find((i) => i.edition === '2024' && i.name === 'Greatclub')!;
    const longbow2024 = compendium.items.find((i) => i.edition === '2024' && i.name === 'Longbow')!;
    const barbMastery = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'barbarian-xphb', subclassId: null, level: 1 }], // 2 Melee masteries
        choices: {
          ...emptyChoices,
          selections: { 'weapon-masteries': ['club', 'longbow', 'greatclub'] }, // 3rd is stale; longbow is ranged
        },
        inventory: [
          { instanceId: 'w1', itemId: club2024.id, quantity: 1, equipped: true },
          { instanceId: 'w2', itemId: greatclub2024.id, quantity: 1, equipped: true },
          { instanceId: 'w3', itemId: longbow2024.id, quantity: 1, equipped: true },
        ],
      }),
      compendium
    );
    expect(barbMastery.attacks.find((a) => a.name === 'Club')?.masteryName).toBeTruthy();
    expect(barbMastery.attacks.find((a) => a.name === 'Greatclub')?.masteryName).toBeUndefined();
    expect(barbMastery.attacks.find((a) => a.name === 'Longbow')?.masteryName).toBeUndefined();
    const barbMasterySlot = barbMastery.choiceSlots.find((s) => s.id === 'weapon-masteries')!;
    expect(barbMasterySlot.options.some((o) => o.id === 'longbow')).toBe(false);

    // M3: Power Word Fortify is NOT flagged as a Healing spell
    expect(
      isHealingSpell({
        name: 'Power Word Fortify',
        level: 7,
        description: 'You fortify up to six creatures you can see within range with 120 Temporary Hit Points.',
      })
    ).toBe(false);

    // M4: 2014 Twilight Cleric (Heavy Armor + Martial Weapons), Armorer ignores Heavy Armor STR req,
    // Medium Armor Master (+3 DEX cap & 2014 Stealth Disadv removal), Monk Lv 14 & Rogue Lv 15 saves
    const twilight2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'cleric-phb', subclassId: 'cleric-twilight-tce', level: 1 }],
      }),
      compendium
    );
    expect(twilight2014.armorProficiencies.heavy).toBe(true);
    expect(twilight2014.proficiencies.weapons).toContain('martial');

    const plate2014 = compendium.items.find((i) => i.edition === '2014' && i.name === 'Plate Armor')!;
    const armorerLowStr = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'artificer-tce', subclassId: 'artificer-armorer-tce', level: 3 }],
        baseAbilities: { str: 8, dex: 12, con: 14, int: 16, wis: 10, cha: 10 },
        inventory: [{ instanceId: 'a1', itemId: plate2014.id, quantity: 1, equipped: true }],
      }),
      compendium
    );
    expect(armorerLowStr.speed.walk).toBe(30); // Arcane Armor removes STR 15 penalty

    const halfPlate2014 = compendium.items.find((i) => i.edition === '2014' && i.name === 'Half Plate Armor')!;
    const mamFeat2014 = compendium.feats.find(
      (f) => f.edition === '2014' && f.name === 'Medium Armor Master'
    )!;
    const mamFighter = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'fighter-phb', subclassId: null, level: 4 }],
        baseAbilities: { str: 10, dex: 16, con: 14, int: 10, wis: 10, cha: 10 },
        choices: {
          ...emptyChoices,
          asiChoices: {
            'asi-fighter-phb-lv-4': { mode: 'feat', featId: mamFeat2014.id },
          },
        },
        inventory: [{ instanceId: 'a1', itemId: halfPlate2014.id, quantity: 1, equipped: true }],
      }),
      compendium
    );
    expect(mamFighter.armorClass).toBe(18); // 15 Half Plate + 3 DEX (Medium Armor Master)
    expect(mamFighter.skills.find((s) => s.key === 'stealth')?.disadvantage).toBeUndefined();

    const monk14 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'monk-phb', subclassId: null, level: 14 }],
      }),
      compendium
    );
    expect(Object.values(monk14.savingThrows).every((s) => s.proficient)).toBe(true);

    const rogue15_2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'rogue-xphb', subclassId: null, level: 15 }],
      }),
      compendium
    );
    expect(rogue15_2024.savingThrows.wis.proficient).toBe(true);
    expect(rogue15_2024.savingThrows.cha.proficient).toBe(true);

    // M5: Drakewarden Lv 15 (+2d6), Swarmkeeper Lv 11 (1d8), 2024 Ranger Lv 20 Foe Slayer (1d10),
    // 2024 Zealot Warrior of the Gods, Bladesinger resource, Hexblade negative CHA min 1, Glory Inspiring Smite, Recovery notes
    const drake15 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'ranger-phb', subclassId: 'ranger-drakewarden-ftd', level: 15 }],
        subclassTrackers: { drakeEssence: 'Lightning' },
      }),
      compendium
    );
    expect(drake15.subclassMeta.companion?.attackDamage).toContain('+ 2d6 Lightning');

    const longsword2024 = compendium.items.find((i) => i.edition === '2024' && i.name === 'Longsword')!;
    const ranger20Swarm = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'ranger-xphb', subclassId: 'ranger-swarmkeeper-tce', level: 20 }],
        activeBuffs: ['hunters-mark', 'ranger-gathered-swarm'],
        subclassTrackers: { swarmkeeperMode: 'damage' },
        inventory: [{ instanceId: 'w1', itemId: longsword2024.id, quantity: 1, equipped: true }],
      }),
      compendium
    );
    expect(ranger20Swarm.attacks[0].damage).toContain('+ 1d10');
    expect(ranger20Swarm.attacks[0].damage).toContain('+ 1d8');

    const zealot12_2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'barbarian-xphb', subclassId: 'barbarian-zealot-xphb', level: 12 }],
      }),
      compendium
    );
    expect(zealot12_2024.resources.find((r) => r.id === 'barbarian-warrior-of-the-gods')?.max).toBe(6);

    const bladesingerFrhof = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: 'wizard-bladesinger-frhof', level: 5 }],
        baseAbilities: { str: 8, dex: 14, con: 12, int: 18, wis: 10, cha: 10 },
      }),
      compendium
    );
    expect(bladesingerFrhof.resources.find((r) => r.id === 'wizard-bladesong')?.max).toBe(4); // INT mod
    expect(bladesingerFrhof.resources.find((r) => r.id === 'wizard-arcane-recovery')?.note).toContain(
      'max 5th-lv slot'
    );

    const hexNegCha = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'warlock-phb', subclassId: 'warlock-hexblade-xge', level: 1 }],
        baseAbilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 6 }, // CHA -2
      }),
      compendium
    );
    // Lv 1 + (-2) = -1 -> clamped to min 1 (NOT 1 + max(1, -2) = 2!)
    expect(hexNegCha.subclassMeta.hexblade?.curseHealOnKill).toBe(1);

    const glory2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'paladin-xphb', subclassId: 'paladin-glory-xphb', level: 3 }],
      }),
      compendium
    );
    expect(
      glory2024.attacks.find((a) => a.name.includes('Inspiring Smite'))?.properties
    ).toContain('After Divine Smite');

    // M6: Cross-bucket defense cleanup (Fire Immunity removes Fire Resistance; Bear Totem omits redundant B/P/S)
    const tieflingPyro18 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'tiefling-phb',
        classes: [{ classId: 'sorcerer-phb', subclassId: 'sorcerer-pyromancer-psk-psk', level: 18 }],
      }),
      compendium
    );
    expect(tieflingPyro18.defenses.immunities).toContain('Fire');
    expect(tieflingPyro18.defenses.resistances).not.toContain('Fire');

    const bearRage = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'barbarian-phb', subclassId: 'barbarian-totem-warrior-phb', level: 3 }],
        activeBuffs: ['rage'],
      }),
      compendium
    );
    expect(bearRage.defenses.resistances).toContain('All Damage except Psychic');
    expect(bearRage.defenses.resistances).not.toContain('Bludgeoning');

    // M7: Legacy armor presets enforce STR req & Stealth Disadv; Multiclass prereq checks natural ability scores;
    // Edition-aware Stunned summary; Sea Druid + Fathomless swim speed takes max (40 ft)
    const legacyPlateLowStr = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'fighter-phb', subclassId: null, level: 1 }],
        baseAbilities: { str: 10, dex: 10, con: 14, int: 10, wis: 10, cha: 10 },
        armorId: 'plate',
        inventory: [],
      }),
      compendium
    );
    expect(legacyPlateLowStr.speed.walk).toBe(20); // 30 - 10 STR req
    expect(legacyPlateLowStr.skills.find((s) => s.key === 'stealth')?.disadvantage).toBe(true);

    const gauntletsOfOgrePower = compendium.items.find(
      (i) => i.name.toLowerCase() === 'gauntlets of ogre power'
    )!;
    const mcMagicOverride = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [
          { classId: 'wizard-phb', subclassId: null, level: 3 },
          { classId: 'barbarian-phb', subclassId: null, level: 1 },
        ],
        baseAbilities: { str: 8, dex: 12, con: 14, int: 16, wis: 10, cha: 10 },
        inventory: [
          {
            instanceId: 'g1',
            itemId: gauntletsOfOgrePower.id,
            quantity: 1,
            equipped: true,
            attuned: true,
          },
        ],
      }),
      compendium
    );
    expect(mcMagicOverride.abilities.str.total).toBe(19);
    // Natural STR is 8 (< 13), so Barbarian multiclass prerequisite warning MUST still fire!
    expect(mcMagicOverride.multiclassWarnings.some((w) => w.includes('Barbarian'))).toBe(true);

    expect(getConditionSummary('Stunned', '2014')).toContain('cannot move');
    expect(getConditionSummary('Stunned', '2024')).not.toContain('cannot move');

    const seaFathomless = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [
          { classId: 'druid-xphb', subclassId: 'druid-sea-xphb', level: 6 },
          { classId: 'warlock-xphb', subclassId: 'warlock-fathomless-tce', level: 3 },
        ],
      }),
      compendium
    );
    expect(seaFathomless.speed.swim).toBe(40);

    // B12: Duplicate class rows in corrupted/legacy saves are defensively merged instead of double-counted
    const dupClassSheet = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [
          { classId: 'fighter-xphb', subclassId: 'fighter-champion-xphb', level: 4 },
          { classId: 'fighter-xphb', subclassId: null, level: 2 },
        ],
      }),
      compendium
    );
    expect(dupClassSheet.classes).toHaveLength(1);
    expect(dupClassSheet.classes[0].level).toBe(6);
    expect(dupClassSheet.totalLevel).toBe(6);
  });

  it('enforces Remaining Rules Fixes R1–R13 accurately', () => {
    const emptyChoices = { selections: {}, asiChoices: {} };

    // R1: Warlock Lv 11-20 normal spells known/prepared are capped at Pact slot level (max 5),
    // while 6th-9th level spells remain exclusively in Mystic Arcanum slots.
    const warlock17 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'warlock-xphb', subclassId: null, level: 17 }],
      }),
      compendium
    );
    const warlockSpellsSlot = warlock17.choiceSlots.find((s) => s.id === 'spells-warlock-xphb')!;
    expect(warlockSpellsSlot.meta?.maxSpellLevel).toBe(5);
    expect(warlockSpellsSlot.options.every((o) => !/\(Lv [6-9]\)/.test(o.label))).toBe(true);
    expect(warlock17.choiceSlots.some((s) => s.id === 'mystic-arcanum-warlock-xphb-lv-9')).toBe(
      true
    );

    // R2: Supplement spells (XGE/TCE) have accurate class lists — Chaos Bolt is Sorcerer-only (not Cleric),
    // and Mind Sliver is available to Sorcerer/Warlock/Wizard.
    const chaosBolt = compendium.spells.find((s) => s.id === 'chaos-bolt-xge');
    expect(chaosBolt?.classes).toContain('sorcerer');
    expect(chaosBolt?.classes).not.toContain('cleric');
    const mindSliver2014 = compendium.spells.find((s) => s.id === 'mind-sliver-tce');
    expect(mindSliver2014?.classes).toEqual(expect.arrayContaining(['sorcerer', 'warlock', 'wizard']));
    const cleric2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'cleric-phb', subclassId: null, level: 3 }],
      }),
      compendium
    );
    const clericSpellsSlot = cleric2014.choiceSlots.find((s) => s.id === 'spells-cleric-phb')!;
    expect(clericSpellsSlot.options.some((o) => o.id === 'chaos-bolt-xge')).toBe(false);

    // R3: Weapon Masteries excludes magic weapons, attaches source, and disables non-proficient weapons
    // (including 2024 Rogue conditional Martial finesse/light proficiency: Rapier enabled, Greatsword disabled)
    const rogue2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'rogue-xphb', subclassId: null, level: 1 }],
      }),
      compendium
    );
    const wmSlot = rogue2024.choiceSlots.find((s) => s.id === 'weapon-masteries')!;
    expect(wmSlot).toBeDefined();
    expect(wmSlot.options.length).toBeLessThan(60); // Non-magic weapons only (no 261 XDMG magic weapons)
    expect(wmSlot.options.every((o) => Boolean(o.source))).toBe(true);
    expect(wmSlot.options.find((o) => o.id === 'greatsword')?.disabled).toBe(true);
    expect(wmSlot.options.find((o) => o.id === 'rapier')?.disabled).toBe(false);

    // R4: Wizard Prepared Spells filters out stale cross-edition spellbook IDs
    const oldFireball = compendium.spells.find((s) => s.id === 'fireball-phb')!;
    const newFireball = compendium.spells.find((s) => s.id === 'fireball-xphb')!;
    const wiz2024StaleBook = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: null, level: 5 }],
        wizardSpellbook: [oldFireball.id, newFireball.id],
      }),
      compendium
    );
    const wizPrepSlot = wiz2024StaleBook.choiceSlots.find((s) => s.id === 'spells-wizard-xphb')!;
    expect(wizPrepSlot.options.some((o) => o.id === oldFireball.id)).toBe(false);
    expect(wizPrepSlot.options.some((o) => o.id === newFireball.id)).toBe(true);

    // R5: Barbarian Rage is suppressed while wearing Heavy Armor (no dmg bonus, no resistances, no STR save Adv)
    const plate2024 = compendium.items.find((i) => i.edition === '2024' && i.name === 'Plate Armor')!;
    const longsword2024 = compendium.items.find((i) => i.edition === '2024' && i.name === 'Longsword')!;
    const heavyArmorBarb = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'barbarian-xphb', subclassId: null, level: 5 }],
        baseAbilities: { str: 16, dex: 12, con: 14, int: 8, wis: 10, cha: 8 },
        activeBuffs: ['rage'],
        inventory: [
          { instanceId: 'a1', itemId: plate2024.id, quantity: 1, equipped: true },
          { instanceId: 'w1', itemId: longsword2024.id, quantity: 1, equipped: true },
        ],
      }),
      compendium
    );
    expect(heavyArmorBarb.defenses.resistances).not.toContain('Bludgeoning');
    expect(heavyArmorBarb.savingThrows.str.advantage).toBeUndefined();
    expect(heavyArmorBarb.attacks[0].damage).toBe('1d8 + 3'); // No +2 Rage bonus
    expect(heavyArmorBarb.activeMechanics.some((m) => m.featureId === 'buff-rage-blocked')).toBe(true);

    // R6: 2024 Multiclass Lv 19-20 (Fighter 16 / Rogue 4) unlocks Epic Boons in Builder UI
    const epicBoon = compendium.feats.find((f) => f.edition === '2024' && f.category === 'EB')!;
    const multi20 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [
          { classId: 'fighter-xphb', subclassId: null, level: 16 },
          { classId: 'rogue-xphb', subclassId: null, level: 4 },
        ],
      }),
      compendium
    );
    const rogueLv4Asi = multi20.choiceSlots.find((s) => s.id === 'asi-rogue-xphb-lv-4')!;
    expect(rogueLv4Asi.options.some((o) => o.id === epicBoon.id)).toBe(true);

    // R7: 2014 Cleric + Paladin multiclass shares ONE Channel Divinity pool = max(cleric, paladin);
    // 2024 Cleric + Paladin keeps TWO separate pools.
    const clericPal2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [
          { classId: 'cleric-phb', subclassId: null, level: 6 }, // 2 uses
          { classId: 'paladin-phb', subclassId: null, level: 3 }, // 1 use
        ],
      }),
      compendium
    );
    const cd2014 = clericPal2014.resources.filter((r) => r.name === 'Channel Divinity');
    expect(cd2014).toHaveLength(1);
    expect(cd2014[0].id).toBe('channel-divinity');
    expect(cd2014[0].max).toBe(2);

    const clericPal2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [
          { classId: 'cleric-xphb', subclassId: null, level: 6 },
          { classId: 'paladin-xphb', subclassId: null, level: 3 },
        ],
      }),
      compendium
    );
    const cd2024 = clericPal2024.resources.filter((r) => r.name === 'Channel Divinity');
    expect(cd2024).toHaveLength(2);

    // R8: 2014 Bard Lv 20 regular Spells Known subtracts the 6 Magical Secrets picks (16 + 6 = 22 total)
    const bard20_2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'bard-phb', subclassId: null, level: 20 }],
      }),
      compendium
    );
    const bardSpellsSlot = bard20_2014.choiceSlots.find((s) => s.id === 'spells-bard-phb')!;
    expect(bardSpellsSlot.maxSelections).toBe(16); // 22 - 6 Magical Secrets (Lv 10/14/18)

    // R9: Duplicate Fighting Styles are disabled in second multiclass slot & alias IDs never double-stack
    expect(normalizeOverlayFeatureId('fighting-style-defense')).toBe('defense');
    expect(normalizeOverlayFeatureId('defense-phb')).toBe('defense');
    const fighterPal2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [
          { classId: 'fighter-phb', subclassId: null, level: 2 },
          { classId: 'paladin-phb', subclassId: null, level: 2 },
        ],
        armorId: 'chain-mail',
        inventory: [],
        choices: {
          ...emptyChoices,
          selections: {
            'fighting-style-fighter-phb-lv-1': ['defense-phb'],
            'fighting-style-paladin-phb-lv-2': ['defense-phb'],
          },
        },
      }),
      compendium
    );
    // Chain Mail (16) + Defense (+1 once, NEVER +2) = 17
    expect(fighterPal2014.armorClass).toBe(17);
    const palFsSlot = fighterPal2014.choiceSlots.find(
      (s) => s.id === 'fighting-style-paladin-phb-lv-2'
    )!;
    const defenseOptInPal = palFsSlot.options.find(
      (o) => o.label.toLowerCase() === 'defense'
    )!;
    expect(defenseOptInPal.disabled).toBe(true);

    // R10: Attunement requirements warn when unmet (bypassed by Artificer Lv 14) & custom items require explicit attuned: true
    const wizardOnlyItem = compendium.items.find(
      (i) =>
        i.requiresAttunement &&
        i.attunementRequirement?.toLowerCase().includes('wizard') &&
        !i.attunementRequirement?.toLowerCase().includes('fighter')
    )!;
    const fighterAttuneTest = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'fighter-xphb', subclassId: null, level: 5 }],
        customItems: [
          {
            id: 'custom-ring',
            name: 'Custom Ring of Guarding',
            category: 'gear',
            acBonus: 2,
            requiresAttunement: true,
          },
        ],
        inventory: [
          { instanceId: 'w-item', itemId: wizardOnlyItem.id, quantity: 1, equipped: true, attuned: true },
          // attuned is undefined -> must NOT grant +2 AC or count as attuned!
          { instanceId: 'c-ring', itemId: 'custom-ring', quantity: 1, equipped: true },
        ],
      }),
      compendium
    );
    expect(fighterAttuneTest.inventory.find((i) => i.instanceId === 'w-item')?.attunementWarning).toBeDefined();
    expect(fighterAttuneTest.attunement.count).toBe(1); // Only w-item, NOT unattuned custom ring
    expect(fighterAttuneTest.armorClass).toBe(12); // Base 10 + 2 DEX (no +2 AC from unattuned custom ring)

    const art14Attune = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'artificer-tce', subclassId: null, level: 14 }],
        inventory: [
          { instanceId: 'w-item', itemId: wizardOnlyItem.id, quantity: 1, equipped: true, attuned: true },
        ],
      }),
      compendium
    );
    expect(art14Attune.inventory.find((i) => i.instanceId === 'w-item')?.attunementWarning).toBeUndefined();

    // R11 (Concentration ONLY — no encumbrance): 2014 Exhaustion Lv 3+ imposes Disadvantage on Concentration
    // and cancels War Caster Advantage.
    const warCaster = compendium.feats.find(
      (f) => f.edition === '2014' && f.name.toLowerCase() === 'war caster'
    )!;
    const exhaustedCaster = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'wizard-phb', subclassId: null, level: 4 }],
        exhaustion: 3,
      }),
      compendium
    );
    expect(exhaustedCaster.concentrationMeta.hasDisadvantage).toBe(true);
    expect(exhaustedCaster.concentrationMeta.disadvantageReason).toContain('Exhaustion');

    const exhaustedWarCaster = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'wizard-phb', subclassId: null, level: 4 }],
        exhaustion: 3,
        choices: {
          ...emptyChoices,
          asiChoices: {
            'asi-wizard-phb-lv-4': { mode: 'feat', featId: warCaster.id },
          },
        },
      }),
      compendium
    );
    // Advantage (War Caster) + Disadvantage (Exhaustion Lv 3) cancel out to a straight roll!
    expect(exhaustedWarCaster.concentrationMeta.hasAdvantage).toBe(false);
    expect(exhaustedWarCaster.concentrationMeta.hasDisadvantage).toBeFalsy();

    // R12: Legacy 2014 Cleric domain on a 2024 Cleric grants its subclass proficiencies;
    // Extra Attack multiclass emits non-stacking notice.
    const legacyTempestOn2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'cleric-xphb', subclassId: 'cleric-tempest-phb', level: 3 }],
      }),
      compendium
    );
    expect(legacyTempestOn2024.armorProficiencies.heavy).toBe(true);
    expect(legacyTempestOn2024.proficiencies.weapons).toContain('martial');

    const doubleExtraAttack = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [
          { classId: 'fighter-xphb', subclassId: null, level: 5 },
          { classId: 'paladin-xphb', subclassId: null, level: 5 },
        ],
      }),
      compendium
    );
    expect(doubleExtraAttack.activeMechanics.some((m) => m.featureId === 'multiclass-extra-attack')).toBe(true);

    // R13: Hexblade kill heal note uses max(1, level + CHA) and split 2024 Agonizing/Repelling Blast emits both cantrips
    const hexLowCha = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'warlock-phb', subclassId: 'warlock-the-hexblade-xge', level: 1 }],
        baseAbilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 8 }, // -1 CHA
        activeBuffs: ['hexblades-curse'],
      }),
      compendium
    );
    const hexNote = hexLowCha.activeMechanics.find((m) => m.featureId === 'sub-warlock-hexblade')!;
    expect(hexNote.effect).toContain('heal 1 on kill'); // max(1, 1 + (-1)) = 1, NOT 1 + 1 = 2

    const eb2024 = compendium.spells.find((s) => s.id === 'eldritch-blast-xphb')!;
    const chillTouch2024 = compendium.spells.find((s) => s.id === 'chill-touch-xphb')!;
    const splitBlastWarlock = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'warlock-xphb', subclassId: null, level: 5 }],
        choices: {
          ...emptyChoices,
          selections: {
            'eldritch-invocations-warlock-xphb': ['agonizing-blast-xphb', 'repelling-blast-xphb'],
            'agonizing-blast-cantrip': [eb2024.id],
            'repelling-blast-cantrip': [chillTouch2024.id],
          },
        },
      }),
      compendium
    );
    expect(splitBlastWarlock.attacks.some((a) => a.itemId === eb2024.id && a.notes?.some((n) => n.includes('Agonizing Blast')))).toBe(true);
    expect(splitBlastWarlock.attacks.some((a) => a.itemId === chillTouch2024.id && a.notes?.some((n) => n.includes('Repelling Blast')))).toBe(true);
  });

  it('guards against NaN/Infinity inputs, negative beast HP, and invalid subclass tracker keys (P6)', () => {
    const anyWeapon = compendium.items.find((i) => i.edition === '2024' && i.category === 'weapon')!;
    const poisoned = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'druid-xphb', subclassId: 'druid-circle-of-the-moon-xphb', level: 3 }],
        baseAbilities: {
          str: Number.NaN,
          dex: Number.POSITIVE_INFINITY,
          con: Number.NEGATIVE_INFINITY,
          int: 10,
          wis: 14,
          cha: 10,
        },
        hpMethod: 'custom',
        customBaseHp: Number.POSITIVE_INFINITY,
        currentHp: Number.NaN,
        tempHp: Number.POSITIVE_INFINITY,
        exhaustion: Number.NaN,
        inventory: [
          { instanceId: 'inv-nan', itemId: anyWeapon.id, quantity: Number.NaN, equipped: false },
        ],
        subclassTrackers: {
          moonBeastHpMax: Number.NaN,
          moonBeastHpCurrent: -15,
          scionAllegiance: 'bogus-allegiance' as unknown as 'bane',
          divineSoulAffinity: 'bogus-affinity' as unknown as 'good',
          lunarPhase: 'bogus-phase' as unknown as 'full',
          genieKind: 'bogus-genie' as unknown as 'efreeti',
          vestigeDomain: 'bogus-domain' as unknown as 'war',
          vestigeType: 'bogus-type' as unknown as 'celestial',
        },
      }),
      compendium
    );

    expect(Number.isFinite(poisoned.abilities.str.total)).toBe(true);
    expect(poisoned.abilities.str.total).toBe(10);
    expect(poisoned.abilities.dex.total).toBe(10);
    expect(poisoned.abilities.con.total).toBe(10);
    expect(Number.isFinite(poisoned.maxHp)).toBe(true);
    expect(Number.isFinite(poisoned.currentHp)).toBe(true);
    expect(poisoned.tempHp).toBe(0);
    expect(Number.isFinite(poisoned.totalWeight)).toBe(true);
    expect(poisoned.subclassMeta.moonDruid?.beastHpMax).toBe(34);
    expect(poisoned.subclassMeta.moonDruid?.beastHpCurrent).toBe(0);
  });

  it('generates Tool/Instrument/Gaming Set pickers for Backgrounds & Feats, wires picks into proficiencies, exposes ASI caps, and defaults new characters to John Dungeon', () => {
    // 1. Default character ("John Dungeon", Fighter Lv 1, unselected Species & Background)
    const defChar = createDefaultCharacter(compendium, '2024');
    expect(defChar.name).toBe('John Dungeon');
    expect(defChar.speciesId).toBeNull();
    expect(defChar.backgroundId).toBeNull();
    expect(defChar.classes).toHaveLength(1);
    expect(defChar.classes[0].level).toBe(1);
    expect(defChar.classes[0].classId).toContain('fighter');
    expect(defChar.inventory).toEqual([]);
    expect(defChar.armorId).toBe('none');
    expect(defChar.hasShield).toBe(false);
    expect(defChar.currency).toEqual({ cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 });
    const defSheet = computeCharacterSheet(defChar, compendium);
    expect(defSheet.species).toBeNull();
    expect(defSheet.backgroundName).toBeNull();
    expect(defSheet.classSummaryLabel).toContain('Fighter 1');

    // 2. 2024 Entertainer (Background Musical Instrument + Musician Origin Feat 3 Musical Instruments)
    const entertainer = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        backgroundId: 'entertainer-xphb',
        choices: {
          asiChoices: {},
          selections: {
            'bg-tool-entertainer-xphb-musical': ['Lute'],
            'feat-musician-instruments': ['Flute', 'Lyre', 'Drum'],
          },
        },
      }),
      compendium
    );
    const bgMusicalSlot = entertainer.choiceSlots.find(
      (s) => s.id === 'bg-tool-entertainer-xphb-musical'
    );
    const musicianSlot = entertainer.choiceSlots.find((s) => s.id === 'feat-musician-instruments');
    expect(bgMusicalSlot?.kind).toBe('tool-proficiency');
    expect(bgMusicalSlot?.maxSelections).toBe(1);
    expect(musicianSlot?.kind).toBe('tool-proficiency');
    expect(musicianSlot?.maxSelections).toBe(3);
    expect(entertainer.proficiencies.tools).toEqual(
      expect.arrayContaining(['Lute', 'Flute', 'Lyre', 'Drum'])
    );

    // 3. 2024 Artisan (Background Artisan's Tools + Crafter Origin Feat 3 Fast Crafting Tools)
    const artisan = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        backgroundId: 'artisan-xphb',
        choices: {
          asiChoices: {},
          selections: {
            'bg-tool-artisan-xphb-artisan': ["Alchemist's Supplies"],
            'feat-crafter-tools': ["Smith's Tools", "Carpenter's Tools", "Tinker's Tools"],
          },
        },
      }),
      compendium
    );
    const crafterSlot = artisan.choiceSlots.find((s) => s.id === 'feat-crafter-tools');
    expect(crafterSlot?.maxSelections).toBe(3);
    expect(artisan.proficiencies.tools).toEqual(
      expect.arrayContaining([
        "Alchemist's Supplies",
        "Smith's Tools",
        "Carpenter's Tools",
        "Tinker's Tools",
      ])
    );

    // 4. Skilled feat (mixed Skills + Tools) + Soldier Gaming Set
    const skilled = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'human-xphb',
        backgroundId: 'soldier-xphb',
        choices: {
          asiChoices: {},
          selections: {
            'species-bonus-feat': ['skilled-xphb'],
            'bg-tool-soldier-xphb-gaming': ['Dragonchess'],
            'feat-skilled-proficiencies': ['skill:arcana', 'skill:stealth', "Thieves' Tools"],
          },
        },
      }),
      compendium
    );
    expect(skilled.choiceSlots.some((s) => s.id === 'bg-tool-soldier-xphb-gaming')).toBe(true);
    expect(skilled.choiceSlots.some((s) => s.id === 'feat-skilled-proficiencies')).toBe(true);
    expect(skilled.proficiencies.tools).toEqual(
      expect.arrayContaining(['Dragonchess', "Thieves' Tools"])
    );
    expect(skilled.skills.find((s) => s.key === 'arcana')?.proficiency).toBe('proficient');
    expect(skilled.skills.find((s) => s.key === 'stealth')?.proficiency).toBe('proficient');

    // 5. Effective naturalTotal & cap exposed on abilities (including Primal Champion & magic item override separation)
    const beltCloud = compendium.items.find(
      (i) => i.name === 'Belt of Cloud Giant Strength' && i.edition === '2024'
    )!;
    const cappedHero = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'fighter-xphb', subclassId: null, level: 4 }],
        baseAbilities: { str: 16, dex: 20, con: 14, int: 10, wis: 10, cha: 10 },
        inventory: [
          { instanceId: 'belt-1', itemId: beltCloud.id, quantity: 1, equipped: true, attuned: true },
        ],
      }),
      compendium
    );
    expect(cappedHero.abilities.dex.naturalTotal).toBe(20);
    expect(cappedHero.abilities.dex.cap).toBe(20);
    // Belt sets total STR to 27, while naturalTotal remains 16 (cap 20) so ASI isn't falsely blocked
    expect(cappedHero.abilities.str.total).toBe(27);
    expect(cappedHero.abilities.str.naturalTotal).toBe(16);
    expect(cappedHero.abilities.str.cap).toBe(20);

    // 6. Cross-slot & fixed-proficiency deduplication for Tool / Instrument / Gaming Set pickers
    // Bard (3 instruments) + Entertainer (1 instrument + Musician 3 instruments)
    const bardEntertainer = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'bard-xphb', subclassId: null, level: 1 }],
        backgroundId: 'entertainer-xphb',
        choices: {
          asiChoices: {},
          selections: {
            'bg-tool-entertainer-xphb-musical': ['Lute'],
            'class-tool-bard-instruments': ['Flute', 'Drum', 'Horn'],
            'feat-musician-instruments': ['Lyre', 'Viol'],
          },
        },
      }),
      compendium
    );
    const bardSlot = bardEntertainer.choiceSlots.find((s) => s.id === 'class-tool-bard-instruments')!;
    const bgSlot = bardEntertainer.choiceSlots.find((s) => s.id === 'bg-tool-entertainer-xphb-musical')!;
    const musSlot = bardEntertainer.choiceSlots.find((s) => s.id === 'feat-musician-instruments')!;
    // Lute (picked in Entertainer) is disabled in Bard & Musician slots, but NOT disabled in Entertainer slot itself
    expect(bgSlot.options.find((o) => o.id === 'Lute')?.disabled).toBeFalsy();
    expect(bardSlot.options.find((o) => o.id === 'Lute')?.disabled).toBe(true);
    expect(bardSlot.options.find((o) => o.id === 'Lute')?.disabledReason).toBe('Selected in another slot');
    expect(musSlot.options.find((o) => o.id === 'Lute')?.disabled).toBe(true);
    expect(musSlot.options.find((o) => o.id === 'Flute')?.disabled).toBe(true);
    expect(musSlot.options.find((o) => o.id === 'Lyre')?.disabled).toBeFalsy();
    expect(musSlot.options.find((o) => o.id === 'Bagpipes')?.disabled).toBeFalsy();

    // Fixed proficiency dedup: Rogue (Thieves' Tools) + Wayfarer (Thieves' Tools) + Skilled
    const rogueSkilled = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'human-xphb',
        classes: [{ classId: 'rogue-xphb', subclassId: null, level: 1 }],
        backgroundId: 'wayfarer-xphb',
        choices: {
          asiChoices: {},
          selections: {
            'species-bonus-feat': ['skilled-xphb'],
          },
        },
      }),
      compendium
    );
    const skilledSlot = rogueSkilled.choiceSlots.find((s) => s.id === 'feat-skilled-proficiencies')!;
    const thievesOpt = skilledSlot.options.find((o) => o.id === "Thieves' Tools")!;
    expect(thievesOpt.disabled).toBe(true);
    expect(thievesOpt.disabledReason).toBe('Already proficient');
    expect(rogueSkilled.proficiencies.tools).toContain("Thieves' Tools");
  });

  it('filters redundant base-class Subclass and Ability Score Improvement placeholders while keeping real subclass features', () => {
    const fighter2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [
          {
            classId: 'fighter-xphb',
            subclassId: 'fighter-battle-master-xphb',
            level: 8,
          },
        ],
      }),
      compendium
    );
    const names2024 = fighter2024.activeFeatures.map((f) => f.name.toLowerCase());
    expect(names2024).not.toContain('fighter subclass');
    expect(names2024).not.toContain('subclass feature');
    expect(names2024).not.toContain('ability score improvement');
    // Real class & subclass features remain intact
    expect(names2024).toContain('second wind');
    expect(names2024).toContain('action surge');
    expect(fighter2024.activeFeatures.some((f) => f.className.includes('Battle Master'))).toBe(true);

    const wizard2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [
          {
            classId: 'wizard-phb',
            subclassId: 'wizard-school-of-evocation-phb',
            level: 8,
          },
        ],
      }),
      compendium
    );
    const names2014 = wizard2014.activeFeatures.map((f) => f.name.toLowerCase());
    expect(names2014).not.toContain('arcane tradition');
    expect(names2014).not.toContain('arcane tradition feature');
    expect(names2014).not.toContain('ability score improvement');
    expect(names2014).toContain('arcane recovery');
    expect(names2014).toContain('sculpt spells');
  });

  it('applies shared vitals math consistently for sheet & initiative HP/Temp HP/Death Saves sync', () => {
    const start = makeBaseState({
      currentHp: 18,
      tempHp: 7,
      concentratingSpell: 'Bless',
      deathSaves: { successes: 0, failures: 0 },
    });

    // Damage absorbs Temp HP first before reducing Current HP
    const afterPartial = applyCharacterVitalsAction(start, 24, { kind: 'damage', amount: 10 });
    expect(afterPartial.tempHp).toBe(0);
    expect(afterPartial.currentHp).toBe(15);
    expect(afterPartial.concentratingSpell).toBe('Bless');

    // Dropping to 0 HP clamps at 0 and clears concentratingSpell
    const downed = applyCharacterVitalsAction(afterPartial, 24, { kind: 'damage', amount: 30 });
    expect(downed.currentHp).toBe(0);
    expect(downed.concentratingSpell).toBeNull();

    // Toggling Death Saves increments & decrements cleanly (0..3)
    const ds1 = applyCharacterVitalsAction(downed, 24, {
      kind: 'toggleDeathSave',
      saveKind: 'successes',
      index: 1,
    });
    expect(ds1.deathSaves).toEqual({ successes: 2, failures: 0 });
    const ds2 = applyCharacterVitalsAction(ds1, 24, {
      kind: 'toggleDeathSave',
      saveKind: 'failures',
      index: 2,
    });
    expect(ds2.deathSaves).toEqual({ successes: 2, failures: 3 });
    const dsUndo = applyCharacterVitalsAction(ds2, 24, {
      kind: 'toggleDeathSave',
      saveKind: 'failures',
      index: 2,
    });
    expect(dsUndo.deathSaves).toEqual({ successes: 2, failures: 2 });

    // Healing from 0 HP to > 0 HP automatically resets Death Saves and caps at maxHp
    const healed = applyCharacterVitalsAction(dsUndo, 24, { kind: 'heal', amount: 50 });
    expect(healed.currentHp).toBe(24);
    expect(healed.deathSaves).toEqual({ successes: 0, failures: 0 });

    // Direct HP edit to 0 clears concentration; setting Temp HP clamps >= 0
    const withConc = { ...healed, concentratingSpell: 'Spirit Guardians' };
    const zeroed = applyCharacterVitalsAction(withConc, 24, {
      kind: 'setHp',
      currentHp: 0,
      clampToMax: true,
    });
    expect(zeroed.currentHp).toBe(0);
    expect(zeroed.concentratingSpell).toBeNull();

    const withTemp = applyCharacterVitalsAction(zeroed, 24, { kind: 'setTempHp', tempHp: 12 });
    expect(withTemp.tempHp).toBe(12);
    const clampedTemp = applyCharacterVitalsAction(withTemp, 24, { kind: 'setTempHp', tempHp: -5 });
    expect(clampedTemp.tempHp).toBe(0);
  });

  it('auto-detects and computes level-scaled Find Familiar and pet subclass companion stats', () => {
    // 1. Wizard with Find Familiar (2024)
    const findFamiliar2024 = compendium.spells.find(
      (s) => s.name.toLowerCase() === 'find familiar' && s.source === 'XPHB'
    );
    expect(findFamiliar2024).toBeDefined();
    const wizardSheet = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', level: 3 }],
        wizardSpellbook: [findFamiliar2024!.id],
      }),
      compendium
    );
    const wizSuggested = detectSuggestedCompanions(wizardSheet);
    expect(wizSuggested.some((t) => t.templateId === 'find-familiar')).toBe(true);
    const owl = createCompanionFromTemplate('find-familiar', wizardSheet);
    expect(owl.kind).toBe('familiar');
    expect(owl.monsterId).toBe('Owl|XMM');
    expect(owl.creatureType).toBe('Fey');

    // 2. Beast Master Ranger Lv 5 (WIS 16 -> +3, PB +3, Spell Atk +6): Land, Sky, Sea
    const beastMasterSheet = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'ranger-xphb', subclassId: 'ranger-beast-master-xphb', level: 5 }],
        baseAbilities: { str: 10, dex: 16, con: 14, int: 10, wis: 16, cha: 10 },
      }),
      compendium
    );
    expect(
      detectSuggestedCompanions(beastMasterSheet).some((t) => t.templateId === 'beast-master-primal')
    ).toBe(true);
    const landBeast = {
      ...createCompanionFromTemplate('beast-master-primal', beastMasterSheet),
      form: 'land',
    };
    const landStats = computeCompanionStats(landBeast, beastMasterSheet);
    expect(landStats.ac).toBe(16); // 13 + PB(3)
    expect(landStats.maxHp).toBe(30); // 5 + 5 * 5
    expect(landStats.attacks[0].toHit).toBe('+6');
    expect(landStats.attacks[0].damage).toContain('1d8 + 5'); // 2 + PB(3)

    const skyStats = computeCompanionStats({ ...landBeast, form: 'sky' }, beastMasterSheet);
    expect(skyStats.maxHp).toBe(24); // 4 + 4 * 5
    expect(skyStats.attacks[0].damage).toContain('1d4 + 6'); // 3 + PB(3)

    // 3. Battle Smith Artificer Lv 5 & Lv 15 (INT 18 -> +4)
    const bs5Sheet = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'artificer-tce', subclassId: 'artificer-battle-smith-tce', level: 5 }],
        baseAbilities: { str: 10, dex: 14, con: 14, int: 18, wis: 10, cha: 10 },
      }),
      compendium
    );
    const defender5 = createCompanionFromTemplate('battle-smith-defender', bs5Sheet);
    const sd5Stats = computeCompanionStats(defender5, bs5Sheet);
    expect(sd5Stats.ac).toBe(15);
    expect(sd5Stats.maxHp).toBe(31); // 2 + INT(4) + 5 * 5
    expect(sd5Stats.attacks[0].damage).toBe('1d8 + 3 force');

    const bs15Sheet = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'artificer-tce', subclassId: 'artificer-battle-smith-tce', level: 15 }],
        baseAbilities: { str: 10, dex: 14, con: 14, int: 20, wis: 10, cha: 10 },
      }),
      compendium
    );
    const sd15Stats = computeCompanionStats(defender5, bs15Sheet);
    expect(sd15Stats.ac).toBe(17); // Improved Defender at Lv 15
    expect(sd15Stats.maxHp).toBe(82); // 2 + INT(5) + 5 * 15

    // 4. Drakewarden Ranger Lv 7 (PB +3) with Lightning essence
    const drakeSheet = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'ranger-phb', subclassId: 'ranger-drakewarden-ftd', level: 7 }],
      }),
      compendium
    );
    const drake = {
      ...createCompanionFromTemplate('drakewarden-drake', drakeSheet),
      essence: 'Lightning' as const,
    };
    const drakeStats = computeCompanionStats(drake, drakeSheet);
    expect(drakeStats.ac).toBe(17); // 14 + PB(3)
    expect(drakeStats.maxHp).toBe(40); // 5 + 5 * 7
    expect(drakeStats.immunities).toContain('Lightning');
    expect(drakeStats.attacks[0].damage.toLowerCase()).toContain('1d6 lightning');

    // 5. Circle of Wildfire Druid Lv 6 (WIS 18 -> +4, PB +3, Spell Atk +7, DC 15)
    const wildfireSheet = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'druid-phb', subclassId: 'druid-wildfire-tce', level: 6 }],
        baseAbilities: { str: 10, dex: 14, con: 14, int: 10, wis: 18, cha: 10 },
      }),
      compendium
    );
    const spirit = createCompanionFromTemplate('wildfire-spirit', wildfireSheet);
    const spiritStats = computeCompanionStats(spirit, wildfireSheet);
    expect(spiritStats.ac).toBe(13);
    expect(spiritStats.maxHp).toBe(35); // 5 + 5 * 6
    expect(spiritStats.attacks[0].toHit).toBe('+7');
    expect(spiritStats.attacks[0].damage).toBe('1d6 + 3 fire');
    expect(
      spiritStats.traits.some(
        (t) => t.name === 'Fiery Teleportation' && t.text.includes('DC 15')
      )
    ).toBe(true);

    // 6. Artillerist Artificer Lv 9 (INT 18 -> +4, PB +4)
    const artilleristSheet = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'artificer-tce', subclassId: 'artificer-artillerist-tce', level: 9 }],
        baseAbilities: { str: 10, dex: 14, con: 14, int: 18, wis: 10, cha: 10 },
      }),
      compendium
    );
    const cannon = {
      ...createCompanionFromTemplate('artillerist-cannon', artilleristSheet),
      form: 'force-ballista',
    };
    const cannonStats = computeCompanionStats(cannon, artilleristSheet);
    expect(cannonStats.ac).toBe(18);
    expect(cannonStats.maxHp).toBe(45); // 5 * 9
    expect(cannonStats.attacks[0].damage).toContain('3d8 force'); // Explosive Cannon at Lv 9

    // 7. College of Creation Bard Lv 6 (CHA 18 -> +4, PB +3)
    const creationSheet = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'bard-phb', subclassId: 'bard-creation-tce', level: 6 }],
        baseAbilities: { str: 10, dex: 14, con: 14, int: 10, wis: 10, cha: 18 },
      }),
      compendium
    );
    const item = createCompanionFromTemplate('creation-dancing-item', creationSheet);
    const itemStats = computeCompanionStats(item, creationSheet);
    expect(itemStats.ac).toBe(16);
    expect(itemStats.maxHp).toBe(40); // 10 + 5 * 6
    expect(itemStats.attacks[0].damage).toBe('1d10 + 3 force');

    // 8. Shadow Magic Sorcerer Lv 7 -> Dire Wolf + floor(7 / 2) = 3 Temp HP
    const shadowSheet = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'sorcerer-phb', subclassId: 'sorcerer-shadow-xge', level: 7 }],
      }),
      compendium
    );
    const hound = createCompanionFromTemplate('shadow-hound', shadowSheet);
    const houndStats = computeCompanionStats(hound, shadowSheet);
    expect(hound.monsterId).toBe('Dire Wolf|MM');
    expect(houndStats.maxHp).toBe(37);
    expect(houndStats.recommendedTempHp).toBe(3);
  });

  it('normalizes punctuation & ranks search results before slicing and enables 2024 backward-compatible 2014 options', () => {
    // 1. Shared search normalization & ranking
    expect(normalizeSearchText("Tasha's Hideous Laughter")).toBe('tashas hideous laughter');
    expect(normalizeSearchText("Will-o'-Wisp")).toBe('will o wisp');
    expect(normalizeSearchText('Yuan-ti Pureblood')).toBe('yuan ti pureblood');

    const sample = [
      { name: 'Adult Red Dragon' },
      { name: 'Yuan-ti Pureblood' },
      { name: "Tasha's Hideous Laughter" },
      { name: "Will-o'-Wisp" },
      { name: "Thieves' Tools" },
      { name: 'Dragon' },
      { name: 'Young Red Dragon' },
    ];
    expect(filterAndRankBySearch(sample, 'yuan ti', (x) => x.name)[0]?.name).toBe('Yuan-ti Pureblood');
    expect(filterAndRankBySearch(sample, 'yuanti', (x) => x.name)[0]?.name).toBe('Yuan-ti Pureblood');
    expect(filterAndRankBySearch(sample, 'tashas', (x) => x.name)[0]?.name).toBe("Tasha's Hideous Laughter");
    expect(filterAndRankBySearch(sample, 'will o wisp', (x) => x.name)[0]?.name).toBe("Will-o'-Wisp");
    expect(filterAndRankBySearch(sample, 'thieves tools', (x) => x.name)[0]?.name).toBe("Thieves' Tools");
    // Exact match ranks above word-boundary / prefix matches even before slicing
    expect(filterAndRankBySearch(sample, 'dragon', (x) => x.name, { limit: 1 })[0]?.name).toBe('Dragon');

    // 2. 2024 backward-compatibility: includes 2014-only species & spells without 2024 reprints,
    //    while preferring 2024 reprints when both exist
    const races2024 = selectEntriesForRuleset(compendium.races, '2024');
    expect(races2024.some((r) => r.id === 'yuan-ti-mpmm')).toBe(true);
    expect(races2024.filter((r) => r.name.toLowerCase() === 'elf').every((r) => r.edition === '2024')).toBe(true);

    const spells2024 = selectEntriesForRuleset(compendium.spells, '2024');
    expect(spells2024.some((s) => s.name === 'Absorb Elements')).toBe(true);
    expect(spells2024.some((s) => s.name === 'Silvery Barbs')).toBe(true);
    expect(spells2024.filter((s) => s.name === 'Fireball').map((s) => s.source)).toEqual(['XPHB']);

    // 2024 character can actually select a 2014-only MPMM species and compute cleanly
    const yuanTi2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'yuan-ti-mpmm',
        classes: [{ classId: 'wizard-xphb', subclassId: null, level: 3 }],
      }),
      compendium
    );
    expect(yuanTi2024.species?.id).toBe('yuan-ti-mpmm');
    expect(yuanTi2024.species?.name).toBe('Yuan-Ti');
    // 2024 Wizard cantrips slot includes 2014-only Booming Blade while preferring 2024 Fire Bolt
    const cantripSlot = yuanTi2024.choiceSlots.find((s) => s.id === 'cantrips-wizard-xphb')!;
    expect(cantripSlot.options.some((o) => o.label === 'Booming Blade')).toBe(true);
    expect(
      cantripSlot.options.filter((o) => o.label === 'Fire Bolt').map((o) => o.source)
    ).toEqual(['XPHB']);
  });

  it('enforces Phase 2 & Phase 3 rules: excluded noise, VRGR lineages, subrace overwrites, background choices, Mystic Arts sorcerer list, and Divine Soul / Genie variant filtering', () => {
    // 1. WoW homebrew, UATheMysticClass, and DMG NPC Race templates excluded; RHW/AU tagged 2024
    expect(compendium.classes.some((c) => c.source === 'WoW' || c.source === 'UATheMysticClass')).toBe(false);
    expect(compendium.races.some((r) => r.source === 'DMG' && r.name !== 'Aasimar')).toBe(false);
    expect(compendium.races.find((r) => r.name === 'Dhampir' && r.source === 'RHW')?.edition).toBe('2024');
    expect(compendium.manifest?.monsterSources).toContain('MPP');
    expect(compendium.manifest?.sourceLabels?.MPP).toBe("Morte's Planar Parade");

    // 2. VRGR-lineage species expose flexible ASI & Common + 1 language choice
    const yuanTi = compendium.races.find((r) => r.id === 'yuan-ti-mpmm')!;
    expect(yuanTi.abilityChoice).toEqual({
      from: ['str', 'dex', 'con', 'int', 'wis', 'cha'],
      count: 3,
      amount: 1,
    });
    expect(yuanTi.languages).toEqual(['Common']);
    expect(yuanTi.languageChoices).toEqual([{ choose: 1, pool: 'any' }]);

    // 3. Subrace overwrite metadata suppresses replaced base traits (MTF Tiefling replaces Infernal Legacy)
    const dispaterTiefling = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'tiefling-phb',
        speciesSubOptionId: 'tiefling-phb-dispater',
        classes: [{ classId: 'warlock-phb', subclassId: null, level: 3 }],
      }),
      compendium
    );
    expect(dispaterTiefling.species?.traits.some((t) => t.name === 'Infernal Legacy')).toBe(false);
    expect(dispaterTiefling.species?.traits.some((t) => t.name === 'Legacy of Dis')).toBe(true);

    // 4. RHW Dark Gift background offers category-filtered Origin Feat choice slot
    const mistWanderer = compendium.backgrounds.find((b) => b.name === 'Mist Wanderer' && b.source === 'RHW')!;
    expect(mistWanderer.originFeatCategory).toBe('DG');
    const rhwSheet = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        backgroundId: mistWanderer.id,
        classes: [{ classId: 'fighter-xphb', subclassId: null, level: 1 }],
      }),
      compendium
    );
    const dgSlot = rhwSheet.choiceSlots.find((s) => s.id === 'background-origin-feat');
    expect(dgSlot).toBeDefined();
    expect(dgSlot!.options.length).toBeGreaterThan(0);

    // 5. Monk: Warrior of the Mystic Arts [AU] uses Sorcerer spell list (not Wizard)
    const monk2024 = compendium.classes.find((c) => c.id === 'monk-xphb')!;
    const mysticArts = monk2024.subclasses.find((s) => /mystic[\s-]?arts/i.test(s.name));
    if (mysticArts) {
      const mysticSheet = computeCharacterSheet(
        makeBaseState({
          ruleset: '2024',
          classes: [{ classId: monk2024.id, subclassId: mysticArts.id, level: 3 }],
        }),
        compendium
      );
      const mysticSpellSlot = mysticSheet.choiceSlots.find((s) => s.id === `spells-${monk2024.id}`);
      expect(mysticSpellSlot?.meta?.spellListLabel).toBe('sorcerer');
    }

    // 6. Divine Soul Sorcerer filters bonus spell strictly by divineSoulAffinity
    const goodSorc = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'sorcerer-phb', subclassId: 'sorcerer-divine-soul-xge', level: 1 }],
        subclassTrackers: { divineSoulAffinity: 'good' },
      }),
      compendium
    );
    expect(goodSorc.spellcasting.subclassSpells.map((s) => s.name)).toEqual(['Cure Wounds']);

    const evilSorc = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'sorcerer-phb', subclassId: 'sorcerer-divine-soul-xge', level: 1 }],
        subclassTrackers: { divineSoulAffinity: 'evil' },
      }),
      compendium
    );
    expect(evilSorc.spellcasting.subclassSpells.map((s) => s.name)).toEqual(['Inflict Wounds']);

    // 7. Genie Warlock filters expanded patron spells strictly by genieKind (no 4x duplication)
    const daoWarlock = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'warlock-phb', subclassId: 'warlock-genie-tce', level: 3 }],
        subclassTrackers: { genieKind: 'dao' },
      }),
      compendium
    );
    const daoExpandedNames = daoWarlock.spellcasting.expandedPatronSpells.map((s) => s.name);
    expect(daoExpandedNames).toContain('Sanctuary');
    expect(daoExpandedNames).toContain('Spike Growth');
    expect(daoExpandedNames).not.toContain('Burning Hands');
    expect(daoExpandedNames).not.toContain('Fog Cloud');
    expect(new Set(daoExpandedNames).size).toBe(daoExpandedNames.length);

    // 8. EGW Dunamancy spells carry wizard class & cantrips emit scalingLevelDice
    const egwSpells = compendium.spells.filter((s) => s.source === 'EGW');
    expect(egwSpells.length).toBe(15);
    expect(egwSpells.every((s) => s.classes.includes('wizard'))).toBe(true);
    const fireBolt = compendium.spells.find((s) => s.name === 'Fire Bolt' && s.edition === '2024');
    expect(fireBolt?.scalingLevelDice).toBeDefined();
  });

  it('enforces edition-accurate 2024 (5.5e) and 2014 (5e) language rules, cross-slot deduping, and custom languages', () => {
    // 1. 2024 (5.5e): Ignores species/background languages (even legacy 2014 Elf + Acolyte),
    //    auto-grants Common, generates Starting Languages (2) with Standard + collapsible Rare,
    //    plus Druid (Druidic), Rogue (Thieves' Cant + 1 choice), and Ranger Lv 2 (Deft Explorer +2 choices).
    const hero2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'elf-phb', // 2014 Elf grants Elvish -> MUST be ignored in 2024
        backgroundId: 'acolyte-phb', // 2014 Acolyte grants +2 languages -> MUST be ignored in 2024
        classes: [
          { classId: 'druid-xphb', subclassId: null, level: 1 },
          { classId: 'rogue-xphb', subclassId: null, level: 1 },
          { classId: 'ranger-xphb', subclassId: null, level: 2 },
        ],
        customLanguages: ['Quori'],
        choices: {
          selections: {
            'languages-starting-2024': ['Dwarvish', 'Draconic'],
            'languages-rogue-thieves-cant-rogue-xphb': ['Sylvan'],
            'languages-ranger-deft-explorer-ranger-xphb': ['Celestial', 'Undercommon'],
          },
          asiChoices: {},
        },
      }),
      compendium
    );

    // Must NOT include legacy Elvish or background slot
    expect(hero2024.proficiencies.languages).not.toContain('Elvish');
    expect(hero2024.choiceSlots.some((s) => s.id.startsWith('languages-species'))).toBe(false);
    expect(hero2024.choiceSlots.some((s) => s.id.startsWith('languages-background'))).toBe(false);

    // Starting Languages slot: max 2, Common excluded, Standard + collapsible Rare group
    const startSlot = hero2024.choiceSlots.find((s) => s.id === 'languages-starting-2024')!;
    expect(startSlot).toBeDefined();
    expect(startSlot.kind).toBe('language');
    expect(startSlot.maxSelections).toBe(2);
    expect(startSlot.options.some((o) => o.id === 'Common')).toBe(false);
    expect(startSlot.options.some((o) => o.id === 'Common Sign Language' && o.group === 'Standard')).toBe(true);
    expect(startSlot.options.some((o) => o.id === 'Draconic' && o.group === 'Standard')).toBe(true);
    expect(startSlot.options.some((o) => o.id === 'Sylvan' && o.group === 'Rare')).toBe(true);
    expect(startSlot.meta?.secondaryGroupCollapsible).toBe(true);
    // Druidic & Thieves' Cant already known -> disabled; Sylvan selected in Rogue slot -> disabled in Starting slot
    expect(startSlot.options.find((o) => o.id === 'Druidic')?.disabled).toBe(true);
    expect(startSlot.options.find((o) => o.id === "Thieves' Cant")?.disabled).toBe(true);
    expect(startSlot.options.find((o) => o.id === 'Sylvan')?.disabled).toBe(true);

    // Rogue & Ranger bonus slots present and disable Dwarvish/Draconic already picked in Starting slot
    const rogueLangSlot = hero2024.choiceSlots.find((s) => s.id === 'languages-rogue-thieves-cant-rogue-xphb')!;
    expect(rogueLangSlot?.maxSelections).toBe(1);
    expect(rogueLangSlot.options.find((o) => o.id === 'Dwarvish')?.disabled).toBe(true);
    const rangerLangSlot = hero2024.choiceSlots.find((s) => s.id === 'languages-ranger-deft-explorer-ranger-xphb')!;
    expect(rangerLangSlot?.maxSelections).toBe(2);

    // Deduplicated & alphabetically sorted final list including custom language Quori
    expect(hero2024.proficiencies.languages).toEqual([
      'Celestial',
      'Common',
      'Draconic',
      'Druidic',
      'Dwarvish',
      'Quori',
      'Sylvan',
      "Thieves' Cant",
      'Undercommon',
    ]);

    // 2. 2014 (5e): Uses Species (fixed + choice), Background (fixed + choice), Class, Subclass & Feat (Linguist)
    const linguistFeat = compendium.feats.find((f) => f.id === 'linguist-phb')!;
    const hero2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'half-elf-phb', // Common, Elvish + 1 Standard choice
        backgroundId: 'acolyte-phb', // +2 Standard choices
        classes: [
          { classId: 'cleric-phb', subclassId: 'cleric-knowledge-phb', level: 4 }, // Knowledge +2 choices
        ],
        choices: {
          selections: {
            'languages-species': ['Gnomish'],
            'languages-background': ['Dwarvish', 'Giant'],
            'languages-knowledge-cleric-cleric-phb': ['Celestial', 'Infernal'],
            [`languages-feat-${linguistFeat.id}`]: ['Draconic', 'Primordial', 'Sylvan'],
          },
          asiChoices: {
            'asi-cleric-phb-lv-4': { mode: 'feat', featId: linguistFeat.id },
          },
        },
      }),
      compendium
    );

    // No 2024 starting languages slot in 2014 mode
    expect(hero2014.choiceSlots.some((s) => s.id === 'languages-starting-2024')).toBe(false);
    // In 2014 tables, Draconic is Exotic (not Standard)
    const speciesLangSlot = hero2014.choiceSlots.find((s) => s.id === 'languages-species')!;
    expect(speciesLangSlot.maxSelections).toBe(1);
    expect(speciesLangSlot.options.find((o) => o.id === 'Draconic')?.group).toBe('Exotic');
    expect(speciesLangSlot.options.find((o) => o.id === 'Elvish')?.disabled).toBe(true);
    expect(speciesLangSlot.options.find((o) => o.id === 'Common')?.disabled).toBe(true);

    const bgLangSlot = hero2014.choiceSlots.find((s) => s.id === 'languages-background')!;
    expect(bgLangSlot.maxSelections).toBe(2);
    expect(bgLangSlot.options.find((o) => o.id === 'Gnomish')?.disabled).toBe(true);

    expect(hero2014.proficiencies.languages).toEqual([
      'Celestial',
      'Common',
      'Draconic',
      'Dwarvish',
      'Elvish',
      'Giant',
      'Gnomish',
      'Infernal',
      'Primordial',
      'Sylvan',
    ]);
  });

  it('wires 2024 Wizard Lv 2 Scholar Expertise slot, applies 2x PB, filters existing Expertise, and revokes cleanly', () => {
    // 1. Not unlocked at Wizard Lv 1 or in 2014 Wizard Lv 2
    const wizLv1 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: null, level: 1 }],
        choices: { selections: { 'class-skills': ['arcana', 'history'] }, asiChoices: {} },
      }),
      compendium
    );
    expect(wizLv1.choiceSlots.some((s) => s.id === 'expertise-wizard-scholar-wizard-xphb')).toBe(false);

    const wiz2014Lv2 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'wizard-phb', subclassId: null, level: 2 }],
        choices: { selections: { 'class-skills': ['arcana', 'history'] }, asiChoices: {} },
      }),
      compendium
    );
    expect(wiz2014Lv2.choiceSlots.some((s) => s.id.startsWith('expertise-wizard-scholar-'))).toBe(false);

    // 2. Empty state when not proficient in any of the 6 Scholar skills -> shows helper note
    const wizNoScholarSkills = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: null, level: 2 }],
        choices: { selections: { 'class-skills': ['insight'] }, asiChoices: {} },
      }),
      compendium
    );
    const emptySlot = wizNoScholarSkills.choiceSlots.find(
      (s) => s.id === 'expertise-wizard-scholar-wizard-xphb'
    )!;
    expect(emptySlot).toBeDefined();
    expect(emptySlot.options).toEqual([]);
    expect(emptySlot.meta?.reminderNote).toContain('Arcana');

    // 3. Proficient in Arcana + History, Rogue Lv 1 already has Expertise in Arcana ->
    //    Scholar offers only History (excludes Arcana already having Expertise & Insight not in Scholar list),
    //    and selecting History applies 2x PB (+4 PB + INT mod).
    const wizRogue = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        baseAbilities: { str: 8, dex: 14, con: 12, int: 16, wis: 10, cha: 10 }, // INT +3
        classes: [
          { classId: 'wizard-xphb', subclassId: null, level: 2 },
          { classId: 'rogue-xphb', subclassId: null, level: 1 },
        ],
        choices: {
          selections: {
            'class-skills': ['arcana', 'history'],
            'expertise-rogue-xphb-lv-1': ['arcana'],
            'expertise-wizard-scholar-wizard-xphb': ['history'],
          },
          asiChoices: {},
        },
      }),
      compendium
    );
    const scholarSlot = wizRogue.choiceSlots.find(
      (s) => s.id === 'expertise-wizard-scholar-wizard-xphb'
    )!;
    expect(scholarSlot.options.map((o) => o.id)).toEqual(['history']);
    const historySkill = wizRogue.skills.find((s) => s.key === 'history')!;
    expect(historySkill.proficiency).toBe('expertise');
    expect(historySkill.bonus).toBe(7); // INT +3 + 2 * PB(2)
    expect(historySkill.sources).toContain('Scholar (Expertise)');

    // 4. Revocation: losing proficiency in History OR dropping Wizard level below 2 revokes Expertise
    const lostProf = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        baseAbilities: { str: 8, dex: 14, con: 12, int: 16, wis: 10, cha: 10 },
        classes: [{ classId: 'wizard-xphb', subclassId: null, level: 2 }],
        choices: {
          selections: {
            'class-skills': ['arcana', 'insight'], // History removed
            'expertise-wizard-scholar-wizard-xphb': ['history'],
          },
          asiChoices: {},
        },
      }),
      compendium
    );
    expect(lostProf.skills.find((s) => s.key === 'history')?.proficiency).toBe('none');
    expect(lostProf.skills.find((s) => s.key === 'history')?.bonus).toBe(3);

    const droppedLevel = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        baseAbilities: { str: 8, dex: 14, con: 12, int: 16, wis: 10, cha: 10 },
        classes: [{ classId: 'wizard-xphb', subclassId: null, level: 1 }],
        choices: {
          selections: {
            'class-skills': ['history'],
            'expertise-wizard-scholar-wizard-xphb': ['history'],
          },
          asiChoices: {},
        },
      }),
      compendium
    );
    expect(droppedLevel.skills.find((s) => s.key === 'history')?.proficiency).toBe('proficient');
    expect(droppedLevel.skills.find((s) => s.key === 'history')?.bonus).toBe(5); // INT +3 + 1 * PB(2)
  });

  it('enforces Eldritch Invocation prerequisites (Warlock level, Pact Boon, required Invocations, Spells & Damage Cantrips)', () => {
    // 1. Multiclass Fighter 4 / Warlock 1 (total Lv 5, Warlock Lv 1):
    //    Level-2+ & Level-5+ invocations MUST stay locked based on Warlock class level (not total level)
    const multi2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [
          { classId: 'fighter-xphb', subclassId: null, level: 4 },
          { classId: 'warlock-xphb', subclassId: null, level: 1 },
        ],
      }),
      compendium
    );
    const multiSlot = multi2024.choiceSlots.find((s) => s.id === 'eldritch-invocations-warlock-xphb')!;
    const thirstingMulti = multiSlot.options.find((o) => o.id === 'thirsting-blade-xphb')!;
    expect(thirstingMulti.disabled).toBe(true);
    expect(thirstingMulti.disabledReason).toContain('Requires Warlock 5');
    expect(thirstingMulti.disabledReason).toContain('Requires Pact of the Blade');

    // 2. 2024 Warlock Lv 5 without damage cantrip or Pact of the Blade:
    //    Agonizing Blast, Repelling Blast, and Thirsting Blade are all locked
    const warlock5NoPrereqs = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'warlock-xphb', subclassId: null, level: 5 }],
        choices: {
          selections: {
            'cantrips-warlock-xphb': ['mage-hand-xphb'], // non-damage cantrip
            'eldritch-invocations-warlock-xphb': ['thirsting-blade-xphb'], // already selected without Pact of the Blade
          },
          asiChoices: {},
        },
      }),
      compendium
    );
    const w5Slot = warlock5NoPrereqs.choiceSlots.find((s) => s.id === 'eldritch-invocations-warlock-xphb')!;
    expect(w5Slot.options.find((o) => o.id === 'agonizing-blast-xphb')?.disabled).toBe(true);
    expect(w5Slot.options.find((o) => o.id === 'repelling-blast-xphb')?.disabled).toBe(true);
    // Already-selected Thirsting Blade is still flagged as disabled with unmet reason so UI highlights it for removal
    const unmetSelected = w5Slot.options.find((o) => o.id === 'thirsting-blade-xphb')!;
    expect(unmetSelected.disabled).toBe(true);
    expect(unmetSelected.disabledReason).toContain('Requires Pact of the Blade');

    // 3. 2024 Warlock Lv 5 WITH Eldritch Blast + Pact of the Blade selected:
    //    Agonizing Blast, Repelling Blast, and Thirsting Blade all unlock cleanly!
    const warlock5Met = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'warlock-xphb', subclassId: null, level: 5 }],
        choices: {
          selections: {
            'cantrips-warlock-xphb': ['eldritch-blast-xphb'],
            'eldritch-invocations-warlock-xphb': ['pact-of-the-blade-xphb'],
          },
          asiChoices: {},
        },
      }),
      compendium
    );
    const w5MetSlot = warlock5Met.choiceSlots.find((s) => s.id === 'eldritch-invocations-warlock-xphb')!;
    expect(w5MetSlot.options.find((o) => o.id === 'agonizing-blast-xphb')?.disabled).toBe(false);
    expect(w5MetSlot.options.find((o) => o.id === 'repelling-blast-xphb')?.disabled).toBe(false);
    expect(w5MetSlot.options.find((o) => o.id === 'thirsting-blade-xphb')?.disabled).toBe(false);
    expect(w5MetSlot.options.find((o) => o.id === 'devouring-blade-xphb')?.disabled).toBe(true);

    // 4. 2014 Warlock Lv 5: Pact Boon (Pact of the Blade) & Eldritch Blast unlock 2014 invocations
    const warlock2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'warlock-phb', subclassId: null, level: 5 }],
        choices: {
          selections: {
            'pact-boon-warlock-phb': ['pact-of-the-blade-phb'],
            'cantrips-warlock-phb': ['eldritch-blast-phb'],
          },
          asiChoices: {},
        },
      }),
      compendium
    );
    const w14Slot = warlock2014.choiceSlots.find((s) => s.id === 'eldritch-invocations-warlock-phb')!;
    expect(w14Slot.options.find((o) => o.id === 'agonizing-blast-phb')?.disabled).toBe(false);
    expect(w14Slot.options.find((o) => o.id === 'thirsting-blade-phb')?.disabled).toBe(false);
    expect(w14Slot.options.find((o) => o.id === 'improved-pact-weapon-xge')?.disabled).toBe(false);
    expect(w14Slot.options.find((o) => o.id === 'book-of-ancient-secrets-phb')?.disabled).toBe(true);
    expect(w14Slot.options.find((o) => o.id === 'book-of-ancient-secrets-phb')?.disabledReason).toContain(
      'Requires Pact of the Tome'
    );
  });

  it('computes structured Species Attacks & Actions and rest-tracked resources across 2014 and 2024 species', () => {
    // 1. 2024 Dragonborn Lv 5 (Red -> Fire): Breath Weapon DC = 8 + PB(3) + CON(+2) = 13, 2d10 Fire, 3/LR resource
    const dragonborn = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'dragonborn-xphb',
        speciesSubOptionId: 'dragonborn-xphb-red',
        baseAbilities: { str: 16, dex: 10, con: 14, int: 10, wis: 10, cha: 12 },
        classes: [{ classId: 'fighter-xphb', subclassId: null, level: 5 }],
      }),
      compendium
    );
    const breath = dragonborn.speciesActions.find((a) => a.name.startsWith('Breath Weapon'))!;
    expect(breath).toBeDefined();
    expect(breath.saveDc).toBe(13);
    expect(breath.saveAbility).toBe('DEX');
    expect(breath.damageOrEffect).toBe('2d10 Fire');
    expect(dragonborn.resources.find((r) => r.id === breath.resourceId)?.max).toBe(3);
    expect(dragonborn.speciesActions.some((a) => a.name === 'Draconic Flight')).toBe(true);

    // 2. 2024 Aasimar Lv 5: Healing Hands (3d4 HP, 1/LR) + Celestial Revelation (CHA DC = 8 + 3 + 3 = 14)
    const aasimar = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'aasimar-xphb',
        baseAbilities: { str: 10, dex: 12, con: 14, int: 10, wis: 10, cha: 16 },
        classes: [{ classId: 'paladin-xphb', subclassId: null, level: 5 }],
      }),
      compendium
    );
    expect(aasimar.speciesActions.find((a) => a.name === 'Healing Hands')?.damageOrEffect).toBe('Heal 3d4 HP');
    const rev = aasimar.speciesActions.find((a) => a.name === 'Celestial Revelation')!;
    expect(rev.saveDc).toBe(14);
    expect(rev.saveAbility).toBe('CHA');

    // 3. Dhampir (CON-based Vampiric Bite): PB(2) + CON(+3) = +5 to hit, 1d4 + 3 Piercing
    const dhampir = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'dhampir-rhw',
        baseAbilities: { str: 8, dex: 12, con: 16, int: 10, wis: 10, cha: 12 },
        classes: [{ classId: 'rogue-xphb', subclassId: null, level: 3 }],
      }),
      compendium
    );
    const bite = dhampir.speciesActions.find((a) => a.name === 'Vampiric Bite')!;
    expect(bite.attackBonus).toBe(5);
    expect(bite.abilityUsed).toBe('con');
    expect(bite.damageOrEffect).toBe('1d4 + 3 Piercing');

    // 4. 2024 Goliath (Fire Giant): Fire's Burn (+1d10 Fire, PB/LR)
    const goliath = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'goliath-xphb',
        speciesSubOptionId: 'goliath-xphb-fires-burn-fire-giant',
        classes: [{ classId: 'barbarian-xphb', subclassId: null, level: 3 }],
      }),
      compendium
    );
    expect(goliath.speciesActions.some((a) => a.name === "Fire's Burn")).toBe(true);

    // 5. 2014 Lizardfolk (Bite + Hungry Jaws) & 2024 Orc (Adrenaline Rush) & Leonin (Claws + Daunting Roar)
    const lizardfolk = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'lizardfolk-mpmm',
        baseAbilities: { str: 16, dex: 12, con: 14, int: 10, wis: 12, cha: 8 },
        classes: [{ classId: 'fighter-phb', subclassId: null, level: 3 }],
      }),
      compendium
    );
    expect(lizardfolk.speciesActions.find((a) => a.name === 'Bite')?.attackBonus).toBe(5);
    expect(lizardfolk.speciesActions.some((a) => a.name === 'Hungry Jaws')).toBe(true);

    const leonin = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'leonin-mot',
        baseAbilities: { str: 16, dex: 12, con: 16, int: 10, wis: 10, cha: 10 },
        classes: [{ classId: 'fighter-phb', subclassId: null, level: 3 }],
      }),
      compendium
    );
    expect(leonin.speciesActions.find((a) => a.name === 'Claws')?.attackBonus).toBe(5);
    expect(leonin.speciesActions.find((a) => a.name === 'Daunting Roar')?.saveDc).toBe(14); // 8 + 2 PB + 4 CON (16 + 2 Leonin ASI)

    const orc = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'orc-xphb',
        classes: [{ classId: 'fighter-xphb', subclassId: null, level: 3 }],
      }),
      compendium
    );
    expect(orc.speciesActions.find((a) => a.name === 'Adrenaline Rush')?.actionType).toBe('Bonus Action');
  });

  it('implements all 12 Pass 1 fixes: edition source presets, 2024 Ranger/Paladin/Barbarian/Gnome/Warlock rules, and WoW feature cleanup', () => {
    // #1: Native Edition Source Presets (All 2024 vs All 2014)
    const available = collectAvailableSources(compendium);
    const all2024 = getEditionSources(available, '2024', compendium.manifest?.sources2024);
    const all2014 = getEditionSources(available, '2014', compendium.manifest?.sources2024);
    expect(all2024).toContain('XPHB');
    expect(all2024).toContain('XDMG');
    expect(all2024).toContain('XMM');
    expect(all2024).not.toContain('PHB');
    expect(all2014).toContain('PHB');
    expect(all2014).toContain('XGE');
    expect(all2014).not.toContain('XPHB');
    expect(all2014.length + all2024.length).toBe(available.length);

    // #28, #29, #30, #31: 2024 Ranger (Favored Enemy, 3 Expertises, Roving + WoW cleanup, Feral Sense)
    const rangerClass = compendium.classes.find((c) => c.id === 'ranger-xphb')!;
    expect(rangerClass.features.some((f) => /pet specialization/i.test(f.name))).toBe(false);

    const rangerLv1 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'human-xphb',
        classes: [{ classId: 'ranger-xphb', subclassId: null, level: 1 }],
      }),
      compendium
    );
    const hmSpellLv1 = rangerLv1.spellcasting.subclassSpells.find((s) => s.name === "Hunter's Mark");
    expect(hmSpellLv1).toBeDefined();
    expect(hmSpellLv1?.freeCastBadge).toBe('2 Free/LR');
    expect(rangerLv1.resources.find((r) => r.id === 'ranger-favored-enemy')?.max).toBe(2);
    // Lv 1 Ranger must NOT have any Expertise slot yet (Deft Explorer Expertise is at Lv 2)
    expect(rangerLv1.choiceSlots.filter((s) => s.kind === 'expertise')).toHaveLength(0);

    const rangerLv18 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'human-xphb',
        classes: [{ classId: 'ranger-xphb', subclassId: null, level: 18 }],
      }),
      compendium
    );
    // #28: Lv 17-20 Favored Enemy = 6 free casts / LR
    expect(rangerLv18.resources.find((r) => r.id === 'ranger-favored-enemy')?.max).toBe(6);
    expect(
      rangerLv18.spellcasting.subclassSpells.find((s) => s.name === "Hunter's Mark")?.freeCastBadge
    ).toBe('6 Free/LR');
    // #29: Exactly 3 total Expertises: Lv 2 (1) + Lv 9 (2)
    const rangerExpSlots = rangerLv18.choiceSlots.filter((s) => s.kind === 'expertise');
    expect(rangerExpSlots.map((s) => ({ lv: s.unlockLevel, max: s.maxSelections }))).toEqual([
      { lv: 2, max: 1 },
      { lv: 9, max: 2 },
    ]);
    // #30: Roving (+10 ft Speed, Climb & Swim = Speed when not wearing Heavy Armor)
    expect(rangerLv18.speed.walk).toBe(40);
    expect(rangerLv18.speed.climb).toBe(40);
    expect(rangerLv18.speed.swim).toBe(40);
    // Roving suppressed in Heavy Armor
    const plateItem = compendium.items.find((i) => i.name === 'Plate Armor' && i.edition === '2024')!;
    const rangerHeavy = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'human-xphb',
        classes: [{ classId: 'ranger-xphb', subclassId: null, level: 6 }],
        baseAbilities: { str: 16, dex: 14, con: 12, int: 10, wis: 14, cha: 10 },
        inventory: [{ instanceId: 'heavy1', itemId: plateItem.id, quantity: 1, equipped: true }],
      }),
      compendium
    );
    expect(rangerHeavy.speed.walk).toBe(30);
    expect(rangerHeavy.speed.climb).toBeUndefined();
    expect(rangerHeavy.speed.swim).toBeUndefined();
    // #31: Feral Sense (Lv 18) -> Blindsight 30 ft in Senses & Active Mechanics
    expect(rangerLv18.senses).toContain('Blindsight 30 ft');
    expect(rangerLv18.activeMechanics.some((m) => m.label.includes('Feral Sense'))).toBe(true);

    // #3 & #4: 2024 Paladin Always-Prepared Divine Smite (Lv 2) & Find Steed (Lv 5) + 1 Free/LR trackers
    const paladin5 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'paladin-xphb', subclassId: null, level: 5 }],
      }),
      compendium
    );
    const smiteSp = paladin5.spellcasting.subclassSpells.find((s) => s.name === 'Divine Smite');
    const steedSp = paladin5.spellcasting.subclassSpells.find((s) => s.name === 'Find Steed');
    expect(smiteSp?.freeCastBadge).toBe('1 Free/LR');
    expect(steedSp?.freeCastBadge).toBe('1 Free/LR');
    expect(paladin5.resources.find((r) => r.id === 'paladin-free-divine-smite')?.max).toBe(1);
    expect(paladin5.resources.find((r) => r.id === 'paladin-faithful-steed')?.max).toBe(1);

    // #10, #11, #13, #14: 2024 Gnome Barbarian Lv 7 (Gnomish Cunning, Danger Sense, Primal Knowledge, Feral Instinct)
    const barbClass = compendium.classes.find((c) => c.id === 'barbarian-xphb')!;
    expect(barbClass.features.some((f) => /totems/i.test(f.name) && f.level === 3)).toBe(false);

    const gnomeBarb7 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'gnome-xphb',
        classes: [{ classId: 'barbarian-xphb', subclassId: null, level: 7 }],
        choices: {
          selections: {
            'class-skills': ['athletics', 'perception'],
            'skill-primal-knowledge-barbarian-xphb': ['survival'],
          },
          asiChoices: {},
        },
      }),
      compendium
    );
    // #10: Gnomish Cunning Adv on INT, WIS, CHA saves
    expect(gnomeBarb7.savingThrows.int.advantage).toBe(true);
    expect(gnomeBarb7.savingThrows.wis.advantage).toBe(true);
    expect(gnomeBarb7.savingThrows.cha.advantage).toBe(true);
    expect(gnomeBarb7.savingThrows.int.advantageReason).toContain('Gnomish Cunning');
    // #11: Danger Sense Adv on DEX save (unless Incapacitated)
    expect(gnomeBarb7.savingThrows.dex.advantage).toBe(true);
    expect(gnomeBarb7.savingThrows.dex.advantageReason).toContain('Danger Sense');
    // #13: Primal Knowledge choice slot + skill proficiency applied
    const pkSlot = gnomeBarb7.choiceSlots.find((s) => s.id === 'skill-primal-knowledge-barbarian-xphb')!;
    expect(pkSlot).toBeDefined();
    expect(pkSlot.maxSelections).toBe(1);
    expect(pkSlot.options.find((o) => o.id === 'athletics')?.disabled).toBe(true);
    expect(gnomeBarb7.skills.find((s) => s.key === 'survival')?.proficiency).toBe('proficient');
    // #14: Feral Instinct Adv on Initiative + Active Mechanics
    expect(gnomeBarb7.subclassMeta.initiativeAdvantageSources).toContain('Feral Instinct');
    expect(gnomeBarb7.activeMechanics.some((m) => m.label.includes('Feral Instinct'))).toBe(true);

    // #34: 2024 Warlock Lv 20 Eldritch Master updates Magical Cunning resource note
    const warlock19 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'warlock-xphb', subclassId: null, level: 19 }],
      }),
      compendium
    );
    expect(warlock19.resources.find((r) => r.id === 'warlock-magical-cunning')?.note).toContain('half');

    const warlock20 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'warlock-xphb', subclassId: null, level: 20 }],
      }),
      compendium
    );
    const mc20 = warlock20.resources.find((r) => r.id === 'warlock-magical-cunning')!;
    expect(mc20.max).toBe(1);
    expect(mc20.recharge).toBe('long');
    expect(mc20.note).toContain('all expended Pact Magic');
  });

  it('implements all 8 Pass 2 fixes: Elemental Fury, Blessed Strikes, Radiant Strikes, Class Actions, Brutal Strike, Ability Check Adv, and Consolidated Paladin Aura', () => {
    const longsword2024 = compendium.items.find((i) => i.name === 'Longsword' && i.edition === '2024')!;
    const longbow2024 = compendium.items.find((i) => i.name === 'Longbow' && i.edition === '2024')!;
    const starryWisp = compendium.spells.find((s) => s.name === 'Starry Wisp' && s.edition === '2024')!;
    const produceFlame = compendium.spells.find((s) => s.name === 'Produce Flame' && s.edition === '2024')!;

    // #25: 2024 Druid Lv 7 / Lv 15 Elemental Fury (Potent Spellcasting & Primal Strike)
    const druidPotent15 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        baseAbilities: { str: 10, dex: 12, con: 14, int: 10, wis: 18, cha: 10 }, // WIS +4
        classes: [{ classId: 'druid-xphb', subclassId: null, level: 15 }],
        choices: {
          selections: {
            'druid-elemental-fury': ['potent-spellcasting'],
            'cantrips-druid-xphb': [starryWisp.id, produceFlame.id],
          },
          asiChoices: {},
        },
      }),
      compendium
    );
    expect(druidPotent15.choiceSlots.some((s) => s.id === 'druid-elemental-fury')).toBe(true);
    expect(druidPotent15.cantripBonuses[0]).toMatchObject({
      className: 'Druid',
      damageBonus: 4,
      rangeBoostFt: 300,
    });
    const boostedCantrip = druidPotent15.spellcasting.selectedCantrips.find((c) => c.id === starryWisp.id)!;
    expect(boostedCantrip.range).toContain('360');
    const selfCantrip = druidPotent15.spellcasting.selectedCantrips.find((c) => c.id === produceFlame.id)!;
    expect(selfCantrip.range).toBe('Self');

    const druidPrimal7 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'druid-xphb', subclassId: null, level: 7 }],
        choices: { selections: { 'druid-elemental-fury': ['primal-strike'] }, asiChoices: {} },
      }),
      compendium
    );
    expect(druidPrimal7.onHitBonuses[0]?.damage).toBe('+1d8');

    const druidPrimal15 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'druid-xphb', subclassId: null, level: 15 }],
        choices: { selections: { 'druid-elemental-fury': ['primal-strike'] }, asiChoices: {} },
      }),
      compendium
    );
    expect(druidPrimal15.onHitBonuses[0]?.damage).toBe('+2d8');

    // #21 & #22: 2024 Cleric Lv 7 / Lv 14 Blessed Strikes + Lv 10 / Lv 20 Divine Intervention
    const clericPotent14 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        baseAbilities: { str: 10, dex: 12, con: 14, int: 10, wis: 20, cha: 10 }, // WIS +5
        classes: [{ classId: 'cleric-xphb', subclassId: null, level: 14 }],
        choices: { selections: { 'cleric-blessed-strikes': ['potent-spellcasting'] }, asiChoices: {} },
      }),
      compendium
    );
    expect(clericPotent14.choiceSlots.some((s) => s.id === 'cleric-blessed-strikes')).toBe(true);
    expect(clericPotent14.cantripBonuses[0]).toMatchObject({
      className: 'Cleric',
      damageBonus: 5,
      tempHpGrant: 10, // 2 * WIS(5)
    });
    expect(clericPotent14.classActions.find((a) => a.name === 'Divine Intervention')?.actionType).toBe('Action');
    expect(clericPotent14.resources.find((r) => r.id === 'cleric-divine-intervention')?.max).toBe(1);

    const clericDivine20 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'cleric-xphb', subclassId: null, level: 20 }],
        choices: { selections: { 'cleric-blessed-strikes': ['divine-strike'] }, asiChoices: {} },
      }),
      compendium
    );
    expect(clericDivine20.onHitBonuses[0]?.damage).toBe('+2d8');
    const greaterDi = clericDivine20.classActions.find((a) => a.name === 'Greater Divine Intervention')!;
    expect(greaterDi.summary).toContain('Wish');
    expect(greaterDi.summary).toContain('2d4 Long Rests');

    // #19: 2024 Bard Lv 7 Countercharm Reaction
    const bard7 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'bard-xphb', subclassId: null, level: 7 }],
      }),
      compendium
    );
    const countercharm = bard7.classActions.find((a) => a.name === 'Countercharm')!;
    expect(countercharm.actionType).toBe('Reaction');
    expect(countercharm.rangeOrArea).toBe('30 ft.');

    // #8 & #6: 2024 Paladin Lv 11 Radiant Strikes (Melee & Unarmed only) + Consolidated Paladin Aura (10 ft -> 30 ft at Lv 18)
    const paladin11 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        baseAbilities: { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 18 }, // CHA +4
        classes: [{ classId: 'paladin-xphb', subclassId: 'paladin-devotion-xphb', level: 11 }],
        inventory: [
          { instanceId: 'w1', itemId: longsword2024.id, quantity: 1, equipped: true },
          { instanceId: 'w2', itemId: longbow2024.id, quantity: 1, equipped: true },
        ],
      }),
      compendium
    );
    expect(paladin11.attacks.find((a) => a.name === 'Longsword')?.damage).toContain('+ 1d8 Radiant');
    expect(paladin11.attacks.find((a) => a.isUnarmedStrike)?.damage).toContain('+ 1d8 Radiant');
    expect(paladin11.attacks.find((a) => a.name === 'Longbow')?.damage).not.toContain('Radiant');

    const aura11 = paladin11.activeMechanics.find((m) => m.featureId === 'aura-of-protection')!;
    expect(aura11.label).toBe('Aura of Protection (10 ft)');
    expect(aura11.subItems?.map((s) => s.label)).toEqual(
      expect.arrayContaining(['Aura of Protection', 'Aura of Courage', 'Aura of Devotion'])
    );

    const paladin18 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        baseAbilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 18 },
        classes: [{ classId: 'paladin-xphb', subclassId: 'paladin-devotion-xphb', level: 18 }],
      }),
      compendium
    );
    expect(paladin18.activeMechanics.find((m) => m.featureId === 'aura-of-protection')?.label).toBe(
      'Aura of Protection (30 ft)'
    );

    // #15 & #9: 2024 Barbarian Brutal Strike (Lv 9 -> Lv 13 -> Lv 17, STR-only, live half-Speed) + Rage STR Check Advantage
    const barb9Brutal = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'human-xphb', // 30 ft + 10 ft Fast Movement = 40 ft -> half-Speed = 20 ft
        baseAbilities: { str: 18, dex: 14, con: 14, int: 8, wis: 10, cha: 10 },
        classes: [{ classId: 'barbarian-xphb', subclassId: null, level: 9 }],
        activeBuffs: ['rage', 'reckless-attack', 'brutal-strike'],
        subclassTrackers: { brutalStrikeRiders: ['forceful'] },
        inventory: [
          { instanceId: 'w1', itemId: longsword2024.id, quantity: 1, equipped: true },
          { instanceId: 'w2', itemId: longbow2024.id, quantity: 1, equipped: true },
        ],
      }),
      compendium
    );
    // #9: Rage grants Ability Check Advantage on STR
    expect(barb9Brutal.abilities.str.checkAdvantage).toBe(true);
    expect(barb9Brutal.abilities.str.checkAdvantageSources).toContain('Rage');
    expect(barb9Brutal.abilities.dex.checkAdvantage).toBeUndefined();
    // #15: Lv 9 Brutal Strike: +1d10 on STR melee & STR unarmed, swaps Adv -> Forgo Adv (1/turn), DEX Longbow untouched
    expect(barb9Brutal.brutalStrikeMeta?.bonusDie).toBe('1d10');
    expect(barb9Brutal.brutalStrikeMeta?.maxRiders).toBe(1);
    expect(barb9Brutal.brutalStrikeMeta?.availableRiders).toHaveLength(2);
    expect(
      barb9Brutal.brutalStrikeMeta?.availableRiders.find((r) => r.id === 'forceful')?.summary
    ).toContain('20 ft'); // live half-Speed of 40 ft
    const swordAtk = barb9Brutal.attacks.find((a) => a.name === 'Longsword')!;
    expect(swordAtk.damage).toContain('+ 1d10');
    expect(swordAtk.advantage).toBeUndefined();
    expect(swordAtk.forgoAdvantageNote).toBe('Forgo Adv (1/turn)');
    const bowAtk = barb9Brutal.attacks.find((a) => a.name === 'Longbow')!;
    expect(bowAtk.damage).not.toContain('1d10');
    expect(bowAtk.forgoAdvantageNote).toBeUndefined();

    // Lv 17 Barbarian upgrades to +2d10, 4 riders unlocked, up to 2 simultaneous riders
    const barb17Brutal = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        baseAbilities: { str: 20, dex: 14, con: 16, int: 8, wis: 10, cha: 10 },
        classes: [{ classId: 'barbarian-xphb', subclassId: null, level: 17 }],
        activeBuffs: ['reckless-attack', 'brutal-strike'],
        subclassTrackers: { brutalStrikeRiders: ['staggering', 'sundering'] },
        inventory: [{ instanceId: 'w1', itemId: longsword2024.id, quantity: 1, equipped: true }],
      }),
      compendium
    );
    expect(barb17Brutal.brutalStrikeMeta?.bonusDie).toBe('2d10');
    expect(barb17Brutal.brutalStrikeMeta?.maxRiders).toBe(2);
    expect(barb17Brutal.brutalStrikeMeta?.availableRiders).toHaveLength(4);
    expect(barb17Brutal.brutalStrikeMeta?.selectedRiders).toEqual(['staggering', 'sundering']);
    expect(barb17Brutal.attacks.find((a) => a.name === 'Longsword')?.damage).toContain('+ 2d10');
  });

  it('implements Pass 3 2024 Druid Wild Shape Known Forms, Circle of the Moon scaling, and Wild Companion (#24)', () => {
    // 1. 2024 Druid Lv 1: Wild Shape & Wild Companion not yet unlocked
    const druid1 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'druid-xphb', subclassId: null, level: 1 }],
      }),
      compendium
    );
    expect(get2024WildShapeLimits(druid1).unlocked).toBe(false);
    expect(detectWildCompanionAccess(druid1)).toBe(false);
    expect(druid1.resources.some((r) => r.id === 'druid-wild-shape')).toBe(false);

    // 2. 2024 Druid Lv 2 (Land / base): 4 Known Forms, Max CR 1/4, No Fly, 2 Wild Shape uses ('short-1-long-all'), Wild Companion unlocked
    const druid2 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        baseAbilities: { str: 10, dex: 14, con: 14, int: 10, wis: 16, cha: 10 },
        classes: [{ classId: 'druid-xphb', subclassId: null, level: 2 }],
      }),
      compendium
    );
    const lim2 = get2024WildShapeLimits(druid2);
    expect(lim2.unlocked).toBe(true);
    expect(lim2.maxKnownForms).toBe(4);
    expect(lim2.maxCrLabel).toBe('1/4');
    expect(lim2.maxCrNumeric).toBe(0.25);
    expect(lim2.allowFlySpeed).toBe(false);
    expect(lim2.tempHp).toBe(2);
    expect(lim2.durationHours).toBe(1);
    expect(lim2.isCircleOfTheMoon).toBe(false);
    const ws2 = druid2.resources.find((r) => r.id === 'druid-wild-shape')!;
    expect(ws2.max).toBe(2);
    expect(ws2.recharge).toBe('short-1-long-all');

    // Wild Companion unlocks automatically at 2024 Druid Lv 2 without Find Familiar prepared
    expect(detectWildCompanionAccess(druid2)).toBe(true);
    expect(detectSuggestedCompanions(druid2).some((s) => s.templateId === 'wild-companion')).toBe(
      true
    );
    const wildComp = createCompanionFromTemplate('wild-companion', druid2);
    expect(wildComp.summonSource).toBe('wild-companion');
    expect(wildComp.creatureType).toBe('Fey');
    const wildCompStats = computeCompanionStats(wildComp, druid2);
    expect(wildCompStats.typeBadge).toContain('Fey');

    // 3. 2024 Druid Lv 4 & Lv 8 scaling (6 -> 8 Known Forms, CR 1/2 -> CR 1, Fly unlocked at Lv 8, uses 2 -> 3)
    const druid4 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'druid-xphb', subclassId: null, level: 4 }],
      }),
      compendium
    );
    const lim4 = get2024WildShapeLimits(druid4);
    expect(lim4.maxKnownForms).toBe(6);
    expect(lim4.maxCrLabel).toBe('1/2');
    expect(lim4.allowFlySpeed).toBe(false);
    expect(lim4.tempHp).toBe(4);
    expect(lim4.durationHours).toBe(2);

    const druid8 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'druid-xphb', subclassId: null, level: 8 }],
      }),
      compendium
    );
    const lim8 = get2024WildShapeLimits(druid8);
    expect(lim8.maxKnownForms).toBe(8);
    expect(lim8.maxCrLabel).toBe('1');
    expect(lim8.allowFlySpeed).toBe(true);
    expect(lim8.tempHp).toBe(8);
    expect(lim8.durationHours).toBe(4);
    expect(druid8.resources.find((r) => r.id === 'druid-wild-shape')?.max).toBe(3);

    // Lv 17 Druid scales Wild Shape uses to 4
    const druid17 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'druid-xphb', subclassId: null, level: 17 }],
      }),
      compendium
    );
    expect(druid17.resources.find((r) => r.id === 'druid-wild-shape')?.max).toBe(4);

    // 4. 2024 Circle of the Moon override: Max CR = max(1, floor(lv/3)), Temp HP = 3 * lv, AC floor = 13 + WIS
    const moon6 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        baseAbilities: { str: 10, dex: 12, con: 14, int: 10, wis: 18, cha: 10 }, // WIS +4 -> AC floor 17
        classes: [{ classId: 'druid-xphb', subclassId: 'druid-moon-xphb', level: 6 }],
      }),
      compendium
    );
    const limMoon6 = get2024WildShapeLimits(moon6);
    expect(limMoon6.isCircleOfTheMoon).toBe(true);
    expect(limMoon6.maxKnownForms).toBe(6);
    expect(limMoon6.maxCrNumeric).toBe(2);
    expect(limMoon6.maxCrLabel).toBe('2');
    expect(limMoon6.tempHp).toBe(18); // 3 * 6
    expect(limMoon6.moonAcFloor).toBe(17); // 13 + 4 WIS
    expect(limMoon6.allowFlySpeed).toBe(false); // Still no Fly until Lv 8
    expect(computeWildShapeEffectiveAc(11, limMoon6)).toBe(17);
    expect(computeWildShapeEffectiveAc(18, limMoon6)).toBe(18);

    const moon3 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'druid-xphb', subclassId: 'druid-moon-xphb', level: 3 }],
      }),
      compendium
    );
    expect(get2024WildShapeLimits(moon3).maxCrNumeric).toBe(1);
    expect(get2024WildShapeLimits(moon3).tempHp).toBe(9);

    // 5. Monster filtering for Wild Shape & Wild Companion
    const wolf = {
      id: 'Wolf|XMM',
      name: 'Wolf',
      source: 'XMM',
      edition: '2024' as const,
      cr: '1/4',
      type: 'Beast',
      size: 'Medium',
      ac: 13,
      hp: 11,
      dexMod: 2,
      speed: '40 ft.',
    };
    const owl = {
      id: 'Owl|XMM',
      name: 'Owl',
      source: 'XMM',
      edition: '2024' as const,
      cr: '0',
      type: 'Beast',
      size: 'Tiny',
      ac: 11,
      hp: 1,
      dexMod: 1,
      speed: '5 ft., fly 60 ft.',
      hasFlySpeed: true,
    };
    const brownBear = {
      id: 'Brown Bear|XMM',
      name: 'Brown Bear',
      source: 'XMM',
      edition: '2024' as const,
      cr: '1',
      type: 'Beast',
      size: 'Large',
      ac: 11,
      hp: 22,
      dexMod: 1,
      speed: '40 ft., climb 30 ft.',
    };
    const swarmOfBats = {
      id: 'Swarm of Bats|XMM',
      name: 'Swarm of Bats',
      source: 'XMM',
      edition: '2024' as const,
      cr: '1/4',
      type: 'Swarm of Tiny Beasts',
      size: 'Medium',
      ac: 12,
      hp: 11,
      dexMod: 2,
      speed: '5 ft., fly 30 ft.',
      hasFlySpeed: true,
    };
    const giantEagle = {
      id: 'Giant Eagle|XMM',
      name: 'Giant Eagle',
      source: 'XMM',
      edition: '2024' as const,
      cr: '1',
      type: 'Celestial',
      size: 'Large',
      ac: 13,
      hp: 26,
      dexMod: 3,
      speed: '10 ft., fly 80 ft.',
      hasFlySpeed: true,
    };

    expect(isMonsterEligibleForWildShape(wolf, lim2)).toBe(true);
    expect(isMonsterEligibleForWildShape(owl, lim2)).toBe(false); // Fly blocked before Lv 8
    expect(isMonsterEligibleForWildShape(owl, lim8)).toBe(true); // Fly unlocked at Lv 8
    expect(isMonsterEligibleForWildShape(brownBear, lim2)).toBe(false); // CR 1 > 1/4
    expect(isMonsterEligibleForWildShape(brownBear, limMoon6)).toBe(true); // Moon Lv 6 allows CR 2
    expect(isMonsterEligibleForWildShape(brownBear, lim8)).toBe(true); // Base Lv 8 allows CR 1
    expect(isMonsterEligibleForWildShape(swarmOfBats, lim8)).toBe(false); // Swarms excluded
    expect(isMonsterEligibleForWildShape(giantEagle, lim8)).toBe(false); // Non-Beast excluded

    // Wild Companion strictly allows CR 0 non-swarm Beasts (flying OK, e.g. Owl)
    expect(isMonsterEligibleForWildCompanion(owl)).toBe(true);
    expect(isMonsterEligibleForWildCompanion(wolf)).toBe(false); // CR 1/4 != 0
    expect(isMonsterEligibleForWildCompanion(swarmOfBats)).toBe(false);
    expect(isMonsterEligibleForWildCompanion(giantEagle)).toBe(false);
  });

  it('implements Pass 4 Tier 3-4 features: Relentless Rage, Persistent Rage, Spell Mastery, and Signature Spells (#16, #17, #36, #37)', () => {
    // 1. #16: 2024 Barbarian Lv 11 Relentless Rage (DC starts at 10, +5 steps, 2xLv HP)
    const barb10 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'barbarian-xphb', subclassId: null, level: 10 }],
        activeBuffs: ['rage'],
      }),
      compendium
    );
    expect(barb10.relentlessRageMeta).toBeUndefined();

    const barb11 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        baseAbilities: { str: 18, dex: 14, con: 16, int: 8, wis: 10, cha: 10 }, // CON +3 + PB +4 = +7
        classes: [{ classId: 'barbarian-xphb', subclassId: null, level: 11 }],
        activeBuffs: ['rage'],
      }),
      compendium
    );
    expect(barb11.relentlessRageMeta?.unlocked).toBe(true);
    expect(barb11.relentlessRageMeta?.rageActive).toBe(true);
    expect(barb11.relentlessRageMeta?.dc).toBe(10);
    expect(barb11.relentlessRageMeta?.conSaveBonus).toBe(7);
    expect(barb11.relentlessRageMeta?.recoveryHp).toBe(22); // 2 * 11
    expect(barb11.relentlessRageMeta?.hasPersistentRage).toBe(false);
    expect(barb11.activeMechanics.some((m) => m.featureId === 'barbarian-relentless-rage')).toBe(
      true
    );

    const dc2 = incrementRelentlessRageDc(10);
    const dc3 = incrementRelentlessRageDc(dc2);
    expect(dc2).toBe(15);
    expect(dc3).toBe(20);

    const barb11Step = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'barbarian-xphb', subclassId: null, level: 11 }],
        activeBuffs: ['rage'],
        relentlessRageDc: dc2,
      }),
      compendium
    );
    expect(barb11Step.relentlessRageMeta?.dc).toBe(15);

    // 2. #17: 2024 Barbarian Lv 15 Persistent Rage (1/LR resource + one-click refill)
    const barb14 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'barbarian-xphb', subclassId: null, level: 14 }],
      }),
      compendium
    );
    expect(barb14.resources.some((r) => r.id === 'barbarian-persistent-rage')).toBe(false);

    const barb15 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'barbarian-xphb', subclassId: null, level: 15 }],
        activeBuffs: ['rage'],
        expendedResources: { 'barbarian-rage': 3 },
      }),
      compendium
    );
    const prRes = barb15.resources.find((r) => r.id === 'barbarian-persistent-rage')!;
    expect(prRes.max).toBe(1);
    expect(prRes.recharge).toBe('long');
    expect(barb15.relentlessRageMeta?.hasPersistentRage).toBe(true);
    expect(barb15.relentlessRageMeta?.recoveryHp).toBe(30); // 2 * 15
    expect(barb15.resources.find((r) => r.id === 'barbarian-rage')?.note).toContain('Persistent');

    // Refill restores all Rage uses & expends Persistent Rage (1/LR)
    const noRefillWhenFull = applyPersistentRageRefill({ 'barbarian-rage': 0 });
    expect(noRefillWhenFull.changed).toBe(false);

    const refill = applyPersistentRageRefill({ 'barbarian-rage': 3 });
    expect(refill.changed).toBe(true);
    expect(refill.nextExpendedResources['barbarian-rage']).toBe(0);
    expect(refill.nextExpendedResources['barbarian-persistent-rage']).toBe(1);

    // Cannot refill a second time once Persistent Rage is expended
    const secondRefill = applyPersistentRageRefill({
      'barbarian-rage': 2,
      'barbarian-persistent-rage': 1,
    });
    expect(secondRefill.changed).toBe(false);

    // 3. #36 & #37: 2024 Wizard Lv 18 Spell Mastery & Lv 20 Signature Spells
    const magicMissile = compendium.spells.find(
      (s) => s.edition === '2024' && s.name === 'Magic Missile'
    )!;
    const shieldSpell = compendium.spells.find(
      (s) => s.edition === '2024' && s.name === 'Shield'
    )!;
    const webSpell = compendium.spells.find((s) => s.edition === '2024' && s.name === 'Web')!;
    const mistyStep = compendium.spells.find(
      (s) => s.edition === '2024' && s.name === 'Misty Step'
    )!;
    const fireball = compendium.spells.find((s) => s.edition === '2024' && s.name === 'Fireball')!;
    const counterspell = compendium.spells.find(
      (s) => s.edition === '2024' && s.name === 'Counterspell'
    )!;
    const mageArmor = compendium.spells.find(
      (s) => s.edition === '2024' && s.name === 'Mage Armor'
    )!;

    // Lv 17 Wizard does NOT unlock Spell Mastery or Signature Spells
    const wiz17 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: null, level: 17 }],
        wizardSpellbook: [magicMissile.id, shieldSpell.id, webSpell.id, mistyStep.id, fireball.id],
      }),
      compendium
    );
    expect(wiz17.choiceSlots.some((s) => s.id === 'wizard-spell-mastery-1')).toBe(false);
    expect(wiz17.choiceSlots.some((s) => s.id === 'wizard-signature-spells')).toBe(false);

    // Lv 20 Wizard with Spellbook containing Action, Reaction, and Bonus Action spells
    const wiz20 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: null, level: 20 }],
        wizardSpellbook: [
          magicMissile.id,
          shieldSpell.id,
          mageArmor.id,
          webSpell.id,
          mistyStep.id,
          fireball.id,
          counterspell.id,
        ],
        choices: {
          selections: {
            'spells-wizard-xphb': [magicMissile.id, shieldSpell.id, fireball.id],
            'wizard-spell-mastery-1': [magicMissile.id],
            'wizard-spell-mastery-2': [webSpell.id],
            'wizard-signature-spells': [fireball.id, counterspell.id],
          },
          asiChoices: {},
        },
        expendedResources: {
          [`wizard-signature-${fireball.id}`]: 1,
        },
      }),
      compendium
    );

    // Spell Mastery Lv 1 & Lv 2 filter strictly to 1-Action spells from Spellbook
    const sm1Slot = wiz20.choiceSlots.find((s) => s.id === 'wizard-spell-mastery-1')!;
    expect(sm1Slot.maxSelections).toBe(1);
    expect(sm1Slot.options.map((o) => o.id)).toContain(magicMissile.id);
    expect(sm1Slot.options.map((o) => o.id)).toContain(mageArmor.id);
    expect(sm1Slot.options.map((o) => o.id)).not.toContain(shieldSpell.id); // Reaction excluded!

    const sm2Slot = wiz20.choiceSlots.find((s) => s.id === 'wizard-spell-mastery-2')!;
    expect(sm2Slot.maxSelections).toBe(1);
    expect(sm2Slot.options.map((o) => o.id)).toContain(webSpell.id);
    expect(sm2Slot.options.map((o) => o.id)).not.toContain(mistyStep.id); // Bonus Action excluded!

    // Signature Spells Lv 20 filters strictly to 3rd-level spells from Spellbook (any casting time)
    const sigSlot = wiz20.choiceSlots.find((s) => s.id === 'wizard-signature-spells')!;
    expect(sigSlot.maxSelections).toBe(2);
    expect(sigSlot.options.map((o) => o.id)).toEqual(
      expect.arrayContaining([fireball.id, counterspell.id])
    );
    expect(sigSlot.options.map((o) => o.id)).not.toContain(magicMissile.id);
    expect(sigSlot.options.map((o) => o.id)).not.toContain(webSpell.id);

    // Spell Mastery & Signature Spells are Always Prepared (free) and do NOT count against prepared spells
    expect(wiz20.spellcasting.selectedSpells.map((s) => s.id)).toEqual([shieldSpell.id]);
    const sm1Always = wiz20.spellcasting.subclassSpells.find((s) => s.id === magicMissile.id)!;
    expect(sm1Always.freeCastBadge).toBe('Spell Mastery • At-Will');
    expect(sm1Always.spellMasteryAtWill).toBe(true);
    const sm2Always = wiz20.spellcasting.subclassSpells.find((s) => s.id === webSpell.id)!;
    expect(sm2Always.freeCastBadge).toBe('Spell Mastery • At-Will');
    expect(sm2Always.spellMasteryAtWill).toBe(true);

    // Spell Mastery spells also appear in classActions (Attacks & Actions)
    expect(
      wiz20.classActions.some(
        (a) => a.name === 'Magic Missile' && a.sourceLabel === 'Spell Mastery • At-Will'
      )
    ).toBe(true);

    // Signature Spells: Always Prepared with independent 1/SR resources
    const sigFire = wiz20.spellcasting.subclassSpells.find((s) => s.id === fireball.id)!;
    const sigCounter = wiz20.spellcasting.subclassSpells.find((s) => s.id === counterspell.id)!;
    expect(sigFire.freeCastBadge).toBe('Signature • 1/SR');
    expect(sigCounter.freeCastBadge).toBe('Signature • 1/SR');

    const fireRes = wiz20.resources.find((r) => r.id === `wizard-signature-${fireball.id}`)!;
    const counterRes = wiz20.resources.find((r) => r.id === `wizard-signature-${counterspell.id}`)!;
    expect(fireRes.recharge).toBe('short');
    expect(fireRes.remaining).toBe(0); // expended
    expect(counterRes.recharge).toBe('short');
    expect(counterRes.remaining).toBe(1); // independent!
  });

  it('splits Wizard Spellbook into Level-Up (capped), Subclass Savant (free), and Copied Spells (uncapped) with unified eligibility', () => {
    const wizLv1Spells = compendium.spells.filter(
      (s) => s.edition === '2024' && s.level === 1 && s.classes.includes('wizard')
    );
    const detectMagic = compendium.spells.find(
      (s) => s.edition === '2024' && s.name === 'Detect Magic'
    )!;
    const magicMissile = compendium.spells.find(
      (s) => s.edition === '2024' && s.name === 'Magic Missile'
    )!;
    const webSpell = compendium.spells.find((s) => s.edition === '2024' && s.name === 'Web')!;
    const fireball = compendium.spells.find((s) => s.edition === '2024' && s.name === 'Fireball')!;
    const counterspell = compendium.spells.find(
      (s) => s.edition === '2024' && s.name === 'Counterspell'
    )!;
    const burningHands = compendium.spells.find(
      (s) => s.edition === '2024' && s.name === 'Burning Hands'
    )!;
    const scorchingRay = compendium.spells.find(
      (s) => s.edition === '2024' && s.name === 'Scorching Ray'
    )!;

    // 1. Level-Up cap (6 at Lv 1) independent of uncapped copiedSpells + duplicate prevention
    const sixBase = wizLv1Spells
      .filter(
        (s) =>
          s.id !== detectMagic.id && s.id !== magicMissile.id && s.id !== burningHands.id
      )
      .slice(0, 6)
      .map((s) => s.id);
    const lv1Wiz = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: null, level: 1 }],
        wizardSpellbook: sixBase,
        // Include a duplicate of sixBase[0] to verify cross-bucket deduplication
        copiedSpells: [sixBase[0], detectMagic.id, magicMissile.id],
      }),
      compendium
    );
    expect(lv1Wiz.spellcasting.wizardLevelUpCap).toBe(6);
    expect(lv1Wiz.spellcasting.wizardLevelUpCount).toBe(6);
    expect(lv1Wiz.spellcasting.wizardCopiedSpellCount).toBe(2); // duplicate sixBase[0] excluded
    expect(lv1Wiz.spellcasting.wizardSpellbook).toHaveLength(8);
    expect(lv1Wiz.spellcasting.wizardSpellbook.find((s) => s.id === sixBase[0])?.origin).toBe(
      'level-up'
    );
    const copiedDm = lv1Wiz.spellcasting.wizardSpellbook.find((s) => s.id === detectMagic.id)!;
    expect(copiedDm.origin).toBe('copied');
    expect(copiedDm.ritual).toBe(true);
    expect(copiedDm.prepared).toBe(false); // Unprepared ritual castable from unified spellbook

    // Copied spells are eligible in Prepared Spells choice slot
    const prepSlot = lv1Wiz.choiceSlots.find((s) => s.id === 'spells-wizard-xphb')!;
    expect(prepSlot.options.map((o) => o.id)).toContain(detectMagic.id);
    expect(prepSlot.options.map((o) => o.id)).toContain(magicMissile.id);

    // 2. 2024 Evoker Lv 3 Savant spells do NOT consume the 6 + 2 * (3 - 1) = 10 Level-Up cap
    const evoker3 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: 'wizard-evoker-xphb', level: 3 }],
        wizardSpellbook: sixBase,
        choices: {
          selections: {
            'wizard-savant-spells': [burningHands.id, scorchingRay.id],
          },
          asiChoices: {},
        },
      }),
      compendium
    );
    expect(evoker3.spellcasting.wizardLevelUpCap).toBe(10);
    expect(evoker3.spellcasting.wizardLevelUpCount).toBe(6);
    expect(evoker3.spellcasting.wizardSubclassSpellCount).toBe(2);
    expect(evoker3.spellcasting.wizardSavantSchool).toBe('Evocation');
    expect(evoker3.spellcasting.wizardSavantIs2024).toBe(true);
    expect(
      evoker3.spellcasting.wizardSpellbook.find((s) => s.id === scorchingRay.id)?.origin
    ).toBe('subclass');

    // 3. Multiclass Wizard 3 / Cleric 5: Wizard max spell level is strictly Lv 2 (Wizard level alone)
    const multiWiz = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [
          { classId: 'wizard-xphb', subclassId: null, level: 3 },
          { classId: 'cleric-xphb', subclassId: null, level: 5 },
        ],
        copiedSpells: [webSpell.id, fireball.id],
      }),
      compendium
    );
    expect(multiWiz.spellcasting.wizardMaxSpellLevel).toBe(2);
    const multiPrepSlot = multiWiz.choiceSlots.find((s) => s.id === 'spells-wizard-xphb')!;
    expect(multiPrepSlot.options.map((o) => o.id)).toContain(webSpell.id);
    expect(multiPrepSlot.options.map((o) => o.id)).not.toContain(fireball.id);

    // 4. Copied spells work for Lv 18 Spell Mastery & Lv 20 Signature Spells
    const copiedArchmage = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: null, level: 20 }],
        wizardSpellbook: sixBase,
        copiedSpells: [magicMissile.id, webSpell.id, fireball.id, counterspell.id],
        choices: {
          selections: {
            'wizard-spell-mastery-1': [magicMissile.id],
            'wizard-spell-mastery-2': [webSpell.id],
            'wizard-signature-spells': [fireball.id, counterspell.id],
          },
          asiChoices: {},
        },
      }),
      compendium
    );
    expect(
      copiedArchmage.choiceSlots
        .find((s) => s.id === 'wizard-spell-mastery-1')
        ?.options.map((o) => o.id)
    ).toContain(magicMissile.id);
    expect(
      copiedArchmage.choiceSlots
        .find((s) => s.id === 'wizard-spell-mastery-2')
        ?.options.map((o) => o.id)
    ).toContain(webSpell.id);
    expect(
      copiedArchmage.choiceSlots
        .find((s) => s.id === 'wizard-signature-spells')
        ?.options.map((o) => o.id)
    ).toEqual(expect.arrayContaining([fireball.id, counterspell.id]));
    expect(
      copiedArchmage.spellcasting.subclassSpells.some(
        (s) => s.id === magicMissile.id && s.spellMasteryAtWill
      )
    ).toBe(true);
    expect(
      copiedArchmage.spellcasting.subclassSpells.some(
        (s) => s.id === webSpell.id && s.spellMasteryAtWill
      )
    ).toBe(true);
    expect(
      copiedArchmage.resources.some((r) => r.id === `wizard-signature-${fireball.id}`)
    ).toBe(true);
    expect(
      copiedArchmage.resources.some((r) => r.id === `wizard-signature-${counterspell.id}`)
    ).toBe(true);
  });

  it('enforces per-spell-level cumulative budgets for Wizard Level-Up Spellbook and 2024 Savant picks', () => {
    // 1. Artificer 1 / Diviner Wizard 4 (multiclass Lv 5 caster -> has 3rd-level slots, but Wizard Lv 4 only!)
    const divinerMulti = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [
          { classId: 'artificer-efa', subclassId: null, level: 1 },
          { classId: 'wizard-xphb', subclassId: 'wizard-diviner-xphb', level: 4 },
        ],
      }),
      compendium
    );
    expect(divinerMulti.spellcasting.spellSlots[2]).toBe(2); // Multiclass has 3rd-level spell slots
    expect(divinerMulti.spellcasting.wizardLevel).toBe(4);
    expect(divinerMulti.spellcasting.wizardMaxSpellLevel).toBe(2);

    // Base Level-Up Spellbook at Wizard 4: 12 total, max 4 Lv 2, at least 8 Lv 1, blocks all Lv 3
    const bWiz4Empty = computeWizardSpellbookBudget(4, []);
    expect(bWiz4Empty.totalCap).toBe(12);
    expect(bWiz4Empty.minRequiredLevel1).toBe(8);
    expect(bWiz4Empty.capAtLeast[2]).toBe(4);
    expect(bWiz4Empty.capAtLeast[3]).toBe(0);
    expect(bWiz4Empty.canAddLevel[1]).toBe(true);
    expect(bWiz4Empty.canAddLevel[2]).toBe(true);
    expect(bWiz4Empty.canAddLevel[3]).toBe(false);
    expect(getWizardSpellBudgetBlockReason(bWiz4Empty, 3, 'level-up')).toBe('Requires Wizard Lv 5');

    // Picking 4 Lv 2 spells blocks a 5th Lv 2 spell while leaving 8 Lv 1 slots open (8-12 Lv 1 total)
    const bWiz4FourLv2 = computeWizardSpellbookBudget(4, [2, 2, 2, 2]);
    expect(bWiz4FourLv2.remainingForLevel[2]).toBe(0);
    expect(bWiz4FourLv2.canAddLevel[2]).toBe(false);
    expect(getWizardSpellBudgetBlockReason(bWiz4FourLv2, 2, 'level-up')).toBe(
      'Lv 2 cap reached (4/4)'
    );
    expect(bWiz4FourLv2.remainingForLevel[1]).toBe(8);
    expect(bWiz4FourLv2.canAddLevel[1]).toBe(true);

    // Picking 12 Lv 1 spells is completely valid
    const bWiz4TwelveLv1 = computeWizardSpellbookBudget(4, Array(12).fill(1));
    expect(bWiz4TwelveLv1.isOverCap).toBe(false);
    expect(bWiz4TwelveLv1.totalRemaining).toBe(0);

    // Divination Savant at Wizard 4: 2 spells max Lv 2, blocks Lv 3 spells despite multiclass slots
    const savantSlot4 = divinerMulti.choiceSlots.find((s) => s.id === 'wizard-savant-spells')!;
    expect(savantSlot4.maxSelections).toBe(2);
    const clairvoyance = compendium.spells.find(
      (s) => s.edition === '2024' && s.name === 'Clairvoyance'
    )!;
    expect(savantSlot4.options.map((o) => o.id)).not.toContain(clairvoyance.id);
    const bSavant4 = computeWizardSavantBudget(4, []);
    expect(bSavant4.totalCap).toBe(2);
    expect(bSavant4.capAtLeast[2]).toBe(2);
    expect(bSavant4.canAddLevel[3]).toBe(false);

    // 2. Wizard 5 Diviner Savant: 3 total, max 1 Lv 3 -> picking 1 Lv 3 locks other Lv 3 options
    const diviner5 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: 'wizard-diviner-xphb', level: 5 }],
        choices: {
          selections: { 'wizard-savant-spells': [clairvoyance.id] },
          asiChoices: {},
        },
      }),
      compendium
    );
    const savantSlot5 = diviner5.choiceSlots.find((s) => s.id === 'wizard-savant-spells')!;
    const tongues = compendium.spells.find((s) => s.edition === '2024' && s.name === 'Tongues')!;
    const detectThoughts = compendium.spells.find(
      (s) => s.edition === '2024' && s.name === 'Detect Thoughts'
    )!;
    const tonguesOpt = savantSlot5.options.find((o) => o.id === tongues.id)!;
    const dtOpt = savantSlot5.options.find((o) => o.id === detectThoughts.id)!;
    expect(tonguesOpt.disabled).toBe(true);
    expect(tonguesOpt.disabledReason).toContain('Lv 3 cap reached (1/1)');
    expect(dtOpt.disabled).toBeUndefined();

    // 3. Wizard 5 cascading cap:
    // 6 Lv 2 spells consumes BOTH Lv 3 slots and locks Lv 3 picks while leaving 8 Lv 1 slots open
    const bWiz5SixLv2 = computeWizardSpellbookBudget(5, [2, 2, 2, 2, 2, 2]);
    expect(bWiz5SixLv2.totalCap).toBe(14);
    expect(bWiz5SixLv2.capAtLeast[2]).toBe(6);
    expect(bWiz5SixLv2.capAtLeast[3]).toBe(2);
    expect(bWiz5SixLv2.remainingForLevel[3]).toBe(0);
    expect(bWiz5SixLv2.canAddLevel[3]).toBe(false);
    expect(getWizardSpellBudgetBlockReason(bWiz5SixLv2, 3, 'level-up')).toBe(
      'Lv 2+ cap reached (6/6)'
    );
    expect(bWiz5SixLv2.remainingForLevel[2]).toBe(0);
    expect(bWiz5SixLv2.remainingForLevel[1]).toBe(8);

    // 2 Lv 3 spells locks Lv 3 while leaving 4 Lv 2 slots and 8+ (up to 12) Lv 1 slots open
    const bWiz5TwoLv3 = computeWizardSpellbookBudget(5, [3, 3]);
    expect(bWiz5TwoLv3.remainingForLevel[3]).toBe(0);
    expect(bWiz5TwoLv3.canAddLevel[3]).toBe(false);
    expect(bWiz5TwoLv3.remainingForLevel[2]).toBe(4);
    expect(bWiz5TwoLv3.canAddLevel[2]).toBe(true);
    expect(bWiz5TwoLv3.remainingForLevel[1]).toBe(12);
    expect(bWiz5TwoLv3.minRequiredLevel1).toBe(8);

    // 4. Lowering Wizard level highlights over-cap spells (overBudget: true) instead of deleting them
    const wizLv1Six = compendium.spells
      .filter((s) => s.edition === '2024' && s.level === 1 && s.classes.includes('wizard'))
      .slice(0, 6);
    const wizLv2Six = compendium.spells
      .filter((s) => s.edition === '2024' && s.level === 2 && s.classes.includes('wizard'))
      .slice(0, 6);
    const overCapWiz4 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'wizard-xphb', subclassId: null, level: 4 }],
        wizardSpellbook: [...wizLv2Six.map((s) => s.id), ...wizLv1Six.map((s) => s.id)],
      }),
      compendium
    );
    expect(overCapWiz4.spellcasting.wizardSpellbook).toHaveLength(12); // nothing silently deleted
    const overFlagged = overCapWiz4.spellcasting.wizardSpellbook.filter((s) => s.overBudget);
    expect(overFlagged).toHaveLength(2);
    expect(overFlagged.every((s) => s.level === 2)).toBe(true);
  });

  it('harmonizes subclass pet formulas across calculator and companions panel, computes deathSaveMeta, emits source on all spell choiceSlots, and applies applyHpDelta', () => {
    // 1. Beast Master Primal Companion: 2024 (XPHB) uses WIS (+4), 2014 (PHB) uses PB (+3) on BOTH sheet & companions panel
    const bm2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'ranger-xphb', subclassId: 'ranger-beast-master-xphb', level: 5 }],
        baseAbilities: { str: 10, dex: 14, con: 12, int: 10, wis: 18, cha: 10 },
      }),
      compendium
    );
    const bm2024Panel = computeCompanionStats(
      { ...createCompanionFromTemplate('beast-master-primal', bm2024), form: 'land' },
      bm2024
    );
    expect(bm2024.subclassMeta.companion?.ac).toBe(17); // 13 + WIS(4)
    expect(bm2024Panel.ac).toBe(17);
    expect(bm2024.subclassMeta.companion?.attackDamage).toContain('1d8 + 2 + 4');
    expect(bm2024Panel.attacks[0].damage).toContain('1d8 + 6');

    const bm2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'ranger-phb', subclassId: 'ranger-beast-master-phb', level: 5 }],
        baseAbilities: { str: 10, dex: 14, con: 12, int: 10, wis: 18, cha: 10 },
      }),
      compendium
    );
    const bm2014Panel = computeCompanionStats(
      { ...createCompanionFromTemplate('beast-master-primal', bm2014), form: 'land' },
      bm2014
    );
    expect(bm2014.subclassMeta.companion?.ac).toBe(16); // 13 + PB(3)
    expect(bm2014Panel.ac).toBe(16);
    expect(bm2014.subclassMeta.companion?.attackDamage).toContain('1d8 + 2 + 3');
    expect(bm2014Panel.attacks[0].damage).toContain('1d8 + 5');

    // 2. Battle Smith Steel Defender: 2014 (TCE) AC 15 -> 17 at Lv 15; 2024 (EFA) AC 12 + INT on BOTH sheet & panel
    const bs2014Lv5 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'artificer-tce', subclassId: 'artificer-battle-smith-tce', level: 5 }],
        baseAbilities: { str: 10, dex: 12, con: 14, int: 18, wis: 10, cha: 10 },
      }),
      compendium
    );
    expect(bs2014Lv5.subclassMeta.companion?.ac).toBe(15);
    expect(
      computeCompanionStats(createCompanionFromTemplate('battle-smith-defender', bs2014Lv5), bs2014Lv5).ac
    ).toBe(15);

    const bs2014Lv15 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'artificer-tce', subclassId: 'artificer-battle-smith-tce', level: 15 }],
        baseAbilities: { str: 10, dex: 12, con: 14, int: 20, wis: 10, cha: 10 },
      }),
      compendium
    );
    expect(bs2014Lv15.subclassMeta.companion?.ac).toBe(17);
    expect(
      computeCompanionStats(createCompanionFromTemplate('battle-smith-defender', bs2014Lv15), bs2014Lv15).ac
    ).toBe(17);

    const bs2024Lv5 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'artificer-efa', subclassId: 'artificer-battle-smith-efa', level: 5 }],
        baseAbilities: { str: 10, dex: 12, con: 14, int: 18, wis: 10, cha: 10 },
      }),
      compendium
    );
    expect(bs2024Lv5.subclassMeta.companion?.ac).toBe(16); // 12 + INT(4)
    expect(
      computeCompanionStats(createCompanionFromTemplate('battle-smith-defender', bs2024Lv5), bs2024Lv5).ac
    ).toBe(16);

    // 3. Artillerist Protector Cannon: 2024 (EFA) Lv 9 -> 2d8 + INT on BOTH sheet & panel; 2014 (TCE) Lv 9 -> 1d8 + INT
    const art2024Lv9 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'artificer-efa', subclassId: 'artificer-artillerist-efa', level: 9 }],
        baseAbilities: { str: 10, dex: 12, con: 14, int: 18, wis: 10, cha: 10 },
        subclassTrackers: { artilleristCannonMode: 'protector' },
      }),
      compendium
    );
    const art2024Panel = computeCompanionStats(
      { ...createCompanionFromTemplate('artillerist-cannon', art2024Lv9), form: 'protector' },
      art2024Lv9
    );
    expect(art2024Lv9.subclassMeta.companion?.attackDamage).toBe('2d8 + 4 Temp HP');
    expect(art2024Panel.attacks[0].damage).toBe('2d8 + 4 Temp HP');

    const art2014Lv9 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'artificer-tce', subclassId: 'artificer-artillerist-tce', level: 9 }],
        baseAbilities: { str: 10, dex: 12, con: 14, int: 18, wis: 10, cha: 10 },
        subclassTrackers: { artilleristCannonMode: 'protector' },
      }),
      compendium
    );
    const art2014Panel = computeCompanionStats(
      { ...createCompanionFromTemplate('artillerist-cannon', art2014Lv9), form: 'protector' },
      art2014Lv9
    );
    expect(art2014Lv9.subclassMeta.companion?.attackDamage).toBe('1d8 + 4 Temp HP');
    expect(art2014Panel.attacks[0].damage).toBe('1d8 + 4 Temp HP');

    // 4. Shared applyHpDelta & resolveNonStackingTempHp
    expect(applyHpDelta({ currentHp: 20, maxHp: 30, tempHp: 7 }, 'damage', 10)).toEqual({
      currentHp: 17,
      tempHp: 0,
    });
    expect(applyHpDelta({ currentHp: 5, maxHp: 30, tempHp: 2 }, 'damage', 12)).toEqual({
      currentHp: 0,
      tempHp: 0,
    });
    expect(applyHpDelta({ currentHp: 25, maxHp: 30, tempHp: 4 }, 'heal', 12)).toEqual({
      currentHp: 30,
      tempHp: 4,
    });
    expect(resolveNonStackingTempHp(8, 5)).toBe(8);
    expect(resolveNonStackingTempHp(8, 12)).toBe(12);

    // 5. Precomputed deathSaveMeta (Monk Lv 14 + Exhaustion 2014/2024)
    const monk14Exh2024 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'monk-xphb', subclassId: null, level: 14 }],
        exhaustion: 2,
      }),
      compendium
    );
    expect(monk14Exh2024.deathSaveMeta.proficient).toBe(true);
    expect(monk14Exh2024.deathSaveMeta.exhaustionPenalty).toBe(4);
    expect(monk14Exh2024.deathSaveMeta.bonus).toBe(1); // +5 PB - 4 exhaustion
    expect(monk14Exh2024.deathSaveMeta.badges.map((b) => b.label)).toEqual(['−4', '+5']);

    const exh3_2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'fighter-phb', subclassId: null, level: 5 }],
        exhaustion: 3,
      }),
      compendium
    );
    expect(exh3_2014.deathSaveMeta.disadvantage).toBe(true);
    expect(exh3_2014.deathSaveMeta.badges.map((b) => b.label)).toEqual(['Disadv']);

    // 6. All spell/cantrip choiceSlots include `source` (including formerly missing Thaumaturge & Magical Secrets)
    const thaumCleric = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        classes: [{ classId: 'cleric-xphb', subclassId: null, level: 1 }],
        choices: { selections: { 'cleric-divine-order': ['thaumaturge'] }, asiChoices: {} },
      }),
      compendium
    );
    const thaumSlot = thaumCleric.choiceSlots.find((s) => s.id === 'cleric-thaumaturge-cantrip')!;
    expect(thaumSlot.options.length).toBeGreaterThan(0);
    expect(thaumSlot.options.every((o) => Boolean(o.source))).toBe(true);

    const loreBard10 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        classes: [{ classId: 'bard-phb', subclassId: 'bard-lore-phb', level: 10 }],
      }),
      compendium
    );
    const msSlot = loreBard10.choiceSlots.find((s) => s.id === 'magical-secrets-bard-phb-lv-10')!;
    expect(msSlot.options.length).toBeGreaterThan(0);
    expect(msSlot.options.every((o) => Boolean(o.source))).toBe(true);
  });

  it('Pass 2: computeCharacterSheetCore / includeChoiceSlots:false matches full sheet and caches selectEntriesForRuleset', () => {
    const wizArt2024 = makeBaseState({
      ruleset: '2024',
      speciesId: 'gnome-xphb',
      backgroundId: 'sage-xphb',
      classes: [
        { classId: 'wizard-xphb', subclassId: 'wizard-diviner-xphb', level: 5 },
        { classId: 'cleric-xphb', subclassId: null, level: 1 },
      ],
      baseAbilities: { str: 8, dex: 14, con: 14, int: 17, wis: 13, cha: 10 },
      wizardSpellbook: ['shield-xphb', 'magic-missile-xphb', 'misty-step-xphb', 'fireball-xphb'],
      copiedSpells: ['detect-magic-xphb'],
      choices: {
        selections: {
          'wizard-prepared-wizard-xphb': ['shield-xphb', 'fireball-xphb'],
          'cleric-divine-order': ['thaumaturge'],
        },
        asiChoices: {},
      },
    });

    const full2024 = computeCharacterSheet(wizArt2024, compendium);
    const noSlots2024 = computeCharacterSheet(wizArt2024, compendium, { includeChoiceSlots: false });
    const core2024 = computeCharacterSheetCore(wizArt2024, compendium);

    expect(full2024.choiceSlots.length).toBeGreaterThan(0);
    expect(noSlots2024.choiceSlots).toEqual([]);
    expect(core2024.choiceSlots).toEqual([]);

    for (const candidate of [noSlots2024, core2024]) {
      expect(candidate.abilities).toEqual(full2024.abilities);
      expect(candidate.savingThrows).toEqual(full2024.savingThrows);
      expect(candidate.skills).toEqual(full2024.skills);
      expect(candidate.maxHp).toBe(full2024.maxHp);
      expect(candidate.armorClass).toEqual(full2024.armorClass);
      expect(candidate.initiative).toEqual(full2024.initiative);
      expect(candidate.speed).toEqual(full2024.speed);
      expect(candidate.attacks).toEqual(full2024.attacks);
      expect(candidate.spellcasting).toEqual(full2024.spellcasting);
      expect(candidate.resources).toEqual(full2024.resources);
      expect(candidate.defenses).toEqual(full2024.defenses);
      expect(candidate.speciesActions).toEqual(full2024.speciesActions);
      expect(candidate.classActions).toEqual(full2024.classActions);
      expect(candidate.subclassMeta).toEqual(full2024.subclassMeta);
      expect(candidate.deathSaveMeta).toEqual(full2024.deathSaveMeta);
      expect(candidate.activeMechanics).toEqual(full2024.activeMechanics);
    }

    // Lazy resolveSheetChoiceSlots on core sheet matches full calculation & caches result
    const lazySlots1 = resolveSheetChoiceSlots(core2024);
    const lazySlots2 = resolveSheetChoiceSlots(core2024);
    expect(lazySlots1).toBe(lazySlots2);
    expect(lazySlots1.map((s) => ({ id: s.id, maxSelections: s.maxSelections, count: s.options.length }))).toEqual(
      full2024.choiceSlots.map((s) => ({ id: s.id, maxSelections: s.maxSelections, count: s.options.length }))
    );

    // 2014 parity check
    const pal2014 = makeBaseState({
      ruleset: '2014',
      speciesId: 'dragonborn-phb',
      classes: [{ classId: 'paladin-phb', subclassId: 'paladin-devotion-phb', level: 7 }],
      baseAbilities: { str: 16, dex: 10, con: 14, int: 8, wis: 10, cha: 16 },
    });
    const full2014 = computeCharacterSheet(pal2014, compendium);
    const core2014 = computeCharacterSheetCore(pal2014, compendium);
    expect(core2014.choiceSlots).toEqual([]);
    expect(core2014.savingThrows).toEqual(full2014.savingThrows);
    expect(core2014.resources).toEqual(full2014.resources);
    expect(core2014.spellcasting).toEqual(full2014.spellcasting);
    expect(core2014.speciesActions).toEqual(full2014.speciesActions);
    expect(resolveSheetChoiceSlots(core2014).map((s) => s.id)).toEqual(
      full2014.choiceSlots.map((s) => s.id)
    );

    // Cached selectEntriesForRuleset: exact results for 2014 & 2024, reference reuse unfiltered, distinct when filtered
    const spells2014A = selectEntriesForRuleset(compendium.spells, '2014');
    const spells2014B = selectEntriesForRuleset(compendium.spells, '2014');
    const spells2024A = selectEntriesForRuleset(compendium.spells, '2024');
    const spells2024B = selectEntriesForRuleset(compendium.spells, '2024');
    expect(spells2014A).toBe(spells2014B);
    expect(spells2024A).toBe(spells2024B);
    expect(spells2014A).not.toBe(spells2024A);
    expect(spells2014A.every((s) => s.edition === '2014')).toBe(true);
    expect(spells2024A.some((s) => s.edition === '2024')).toBe(true);

    const phbOnly2014 = selectEntriesForRuleset(compendium.spells, '2014', new Set(['PHB']));
    expect(phbOnly2014).not.toBe(spells2014A);
    expect(phbOnly2014.length).toBeLessThan(spells2014A.length);
    expect(phbOnly2014.every((s) => s.source === 'PHB')).toBe(true);
  });

  it('applies Custom / Homebrew Escape Hatch overrides, custom actions/resources, and custom spells across casters and non-casters (3c)', () => {
    // 1. Baseline Wizard (Lv 5) vs Wizard with full homebrew overrides
    const wizBase = makeBaseState({
      ruleset: '2024',
      speciesId: 'human-xphb',
      classes: [{ classId: 'wizard-xphb', subclassId: 'wizard-evoker-xphb', level: 5 }],
      baseAbilities: { str: 8, dex: 14, con: 14, int: 18, wis: 12, cha: 10 },
    });
    const baseSheet = computeCharacterSheet(wizBase, compendium);

    const wizWithBonus = computeCharacterSheet(
      {
        ...wizBase,
        homebrew: {
          overrides: {
            acBonus: 2,
            maxHpBonus: 12,
            speedBonus: 10,
            initiativeBonus: 3,
            allSavesBonus: 2,
            spellAttackBonus: 2,
            spellSaveDcBonus: 1,
            customResistances: ['Force', 'Psychic'],
            customImmunities: ['Psychic', 'Poison'],
            customLanguages: ['Qualith'],
            customProficiencies: ['Airships', 'Runesmith Tools'],
          },
          customFeatures: [
            {
              id: 'hb-fey-blink',
              name: 'Fey Blink',
              sourceLabel: 'Archfey Boon',
              description: 'Teleport up to 15 feet to an unoccupied space you can see.',
              actionType: 'bonus',
              maxUses: 2,
              recharge: 'short',
            },
            {
              id: 'hb-passive-blessing',
              name: 'Starlit Resilience',
              description: 'You glow faintly in darkness.',
              actionType: 'passive',
            },
          ],
          customSpells: [
            {
              id: 'hb-starbolt',
              name: 'Starbolt',
              level: 2,
              school: 'Evocation',
              castingTime: '1 Action',
              range: '120 feet',
              components: 'V, S',
              duration: 'Instantaneous',
              description: 'Hurl a bolt of starlight.',
              alwaysPrepared: true,
              damageOrEffect: '3d8 Radiant',
            },
            {
              id: 'hb-spark',
              name: 'Aether Spark',
              level: 0,
              castingTime: '1 Action',
              range: '60 feet',
              components: 'V',
              duration: 'Instantaneous',
              description: 'A quick flicker of force.',
            },
          ],
        },
        expendedResources: {
          'homebrew:hb-fey-blink': 1,
        },
      },
      compendium
    );

    expect(wizWithBonus.armorClass).toBe(baseSheet.armorClass + 2);
    expect(wizWithBonus.acFormula).toContain('Custom');
    expect(wizWithBonus.maxHp).toBe(baseSheet.maxHp + 12);
    expect(wizWithBonus.speed.walk).toBe(baseSheet.speed.walk + 10);
    expect(wizWithBonus.initiative).toBe(baseSheet.initiative + 3);
    for (const ab of ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const) {
      expect(wizWithBonus.savingThrows[ab].bonus).toBe(baseSheet.savingThrows[ab].bonus + 2);
      expect(wizWithBonus.savingThrows[ab].breakdown).toContain('Custom');
    }
    expect(wizWithBonus.spellcasting.casters[0].spellAttackBonus).toBe(
      baseSheet.spellcasting.casters[0].spellAttackBonus + 2
    );
    expect(wizWithBonus.spellcasting.casters[0].spellSaveDC).toBe(
      baseSheet.spellcasting.casters[0].spellSaveDC + 1
    );
    // Immunity supersedes resistance for Psychic
    expect(wizWithBonus.defenses.immunities).toEqual(expect.arrayContaining(['Psychic', 'Poison']));
    expect(wizWithBonus.defenses.resistances).toContain('Force');
    expect(wizWithBonus.defenses.resistances).not.toContain('Psychic');
    expect(wizWithBonus.proficiencies.languages).toContain('Qualith');
    expect(wizWithBonus.proficiencies.custom).toEqual(['Airships', 'Runesmith Tools']);

    // Custom Features, Actions & Short-Rest Resource tracking
    expect(wizWithBonus.customFeatures).toHaveLength(2);
    expect(wizWithBonus.customActions).toHaveLength(1);
    expect(wizWithBonus.customActions[0]).toMatchObject({
      name: 'Fey Blink',
      actionType: 'Bonus Action',
      resourceId: 'homebrew:hb-fey-blink',
      usesLabel: '2/SR',
    });
    const hbRes = wizWithBonus.resources.find((r) => r.id === 'homebrew:hb-fey-blink');
    expect(hbRes).toMatchObject({
      name: 'Fey Blink',
      sourceLabel: 'Archfey Boon',
      max: 2,
      expended: 1,
      remaining: 1,
      recharge: 'short',
    });

    // Clearing short-rest expended resources resets Fey Blink to 2/2
    const afterShortRest = computeCharacterSheet(
      { ...wizWithBonus.state, expendedResources: {} },
      compendium
    );
    expect(
      afterShortRest.resources.find((r) => r.id === 'homebrew:hb-fey-blink')?.remaining
    ).toBe(2);

    // Custom Spells sorted by level then name
    expect(wizWithBonus.spellcasting.customSpells.map((s) => `${s.level}:${s.name}`)).toEqual([
      '0:Aether Spark',
      '2:Starbolt',
    ]);

    // Parity with includeChoiceSlots: false (Play Mode / Roster / Initiative)
    const noSlots = computeCharacterSheet(wizWithBonus.state, compendium, {
      includeChoiceSlots: false,
    });
    expect(noSlots.armorClass).toBe(wizWithBonus.armorClass);
    expect(noSlots.maxHp).toBe(wizWithBonus.maxHp);
    expect(noSlots.savingThrows).toEqual(wizWithBonus.savingThrows);
    expect(noSlots.customActions).toEqual(wizWithBonus.customActions);
    expect(noSlots.spellcasting.customSpells).toEqual(wizWithBonus.spellcasting.customSpells);

    // 2. Hard acOverride takes precedence over acBonus; negative maxHpBonus/speedBonus clamp cleanly
    const wizOverride = computeCharacterSheet(
      {
        ...wizBase,
        homebrew: {
          overrides: {
            acOverride: 20,
            acBonus: 5,
            maxHpBonus: -500,
            speedBonus: -60,
          },
        },
      },
      compendium
    );
    expect(wizOverride.armorClass).toBe(20);
    expect(wizOverride.acFormula).toBe('Custom Override (20)');
    expect(wizOverride.maxHp).toBe(1);
    expect(wizOverride.speed.walk).toBe(0);

    // 3. Non-caster Fighter with a Custom Spell enables spellcasting cleanly without crashing
    const fighterWithCustomSpell = computeCharacterSheet(
      makeBaseState({
        ruleset: '2024',
        speciesId: 'human-xphb',
        classes: [{ classId: 'fighter-xphb', subclassId: null, level: 3 }],
        homebrew: {
          customSpells: [
            {
              id: 'hb-iron-ward',
              name: 'Iron Ward',
              level: 1,
              castingTime: '1 Reaction',
              range: 'Self',
              components: 'S',
              duration: '1 round',
              description: 'Brief spectral armor deflects an incoming strike.',
              alwaysPrepared: true,
            },
          ],
        },
      }),
      compendium
    );
    expect(fighterWithCustomSpell.spellcasting.enabled).toBe(true);
    expect(fighterWithCustomSpell.spellcasting.casters).toEqual([]);
    expect(fighterWithCustomSpell.spellcasting.customSpells).toHaveLength(1);
    expect(fighterWithCustomSpell.spellcasting.customSpells[0].name).toBe('Iron Ward');
  });
});

describe('2014 Edition Regression Suite', () => {
  it('1. 2014 Barbarian Lv 15: no Weapon Mastery, no Brutal Strike, no Persistent Rage refill resource, 1 HP Relentless Rage', () => {
    const barb2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'human-phb',
        classes: [{ classId: 'barbarian-phb', subclassId: 'barbarian-berserker-phb', level: 15 }],
        baseAbilities: { str: 18, dex: 14, con: 16, int: 8, wis: 10, cha: 10 },
        activeBuffs: ['rage', 'brutal-strike'],
      }),
      compendium
    );

    // No 2024 Weapon Mastery, Primal Knowledge, or Brutal Strike
    expect(barb2014.choiceSlots.some((s) => s.kind === 'weapon-mastery')).toBe(false);
    expect(barb2014.choiceSlots.some((s) => s.id.startsWith('skill-primal-knowledge-'))).toBe(false);
    expect(barb2014.brutalStrikeMeta).toBeUndefined();

    // No 2024 Persistent Rage 1/LR refill resource; Rage recharges strictly on Long Rest
    expect(barb2014.resources.some((r) => r.id === 'barbarian-persistent-rage')).toBe(false);
    const rageRes = barb2014.resources.find((r) => r.id === 'barbarian-rage');
    expect(rageRes).toMatchObject({ max: 5, recharge: 'long' });

    // Relentless Rage recovers 1 HP in 2014 (NOT 2 * level = 30 HP) and starts at DC 10
    expect(barb2014.relentlessRageMeta).toMatchObject({
      unlocked: true,
      rageActive: true,
      dc: 10,
      recoveryHp: 1,
      hasPersistentRage: false,
      is2024: false,
    });
    expect(
      barb2014.activeMechanics.some(
        (m) => m.featureId === 'barbarian-relentless-rage' && m.effect.includes('drop to 1 HP')
      )
    ).toBe(true);
    // 2014 Rage buff summary reflects passive 2014 Persistent Rage (no 10-min 2024 wording)
    const rageBuff = barb2014.availableBuffs.find((b) => b.id === 'rage');
    expect(rageBuff?.summary).toContain('Unconscious');
    expect(rageBuff?.summary).not.toContain('10 min');
  });

  it('2. 2014 Paladin Lv 5 (+ Cleric multiclass): no auto-prepared Divine Smite / Find Steed, Action Lay on Hands, no Weapon Mastery, shared Channel Divinity', () => {
    const pal2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'human-phb',
        classes: [{ classId: 'paladin-phb', subclassId: 'paladin-devotion-phb', level: 5 }],
        baseAbilities: { str: 16, dex: 10, con: 14, int: 8, wis: 10, cha: 16 },
      }),
      compendium
    );

    expect(pal2014.choiceSlots.some((s) => s.kind === 'weapon-mastery')).toBe(false);
    expect(pal2014.resources.some((r) => r.id === 'paladin-free-divine-smite')).toBe(false);
    expect(pal2014.resources.some((r) => r.id === 'paladin-faithful-steed')).toBe(false);
    expect(
      pal2014.spellcasting.subclassSpells.some((s) =>
        /divine smite|find steed/i.test(s.name)
      )
    ).toBe(false);

    // Lay on Hands is an Action in 2014 (not 2024 Bonus Action)
    const loh = pal2014.resources.find((r) => r.id === 'paladin-lay-on-hands');
    expect(loh?.max).toBe(25);
    expect(loh?.note).toContain('Action');
    expect(loh?.note).not.toContain('Bonus Action');

    // 2014 Channel Divinity recharges fully on Short Rest (1 use) and shares a single pool with Cleric
    const cd = pal2014.resources.find((r) => r.id === 'paladin-channel-divinity');
    expect(cd).toMatchObject({ max: 1, recharge: 'short' });

    const palCleric2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'human-phb',
        classes: [
          { classId: 'paladin-phb', subclassId: 'paladin-devotion-phb', level: 3 },
          { classId: 'cleric-phb', subclassId: 'cleric-life-phb', level: 6 },
        ],
        baseAbilities: { str: 14, dex: 10, con: 14, int: 8, wis: 16, cha: 14 },
      }),
      compendium
    );
    const sharedCd = palCleric2014.resources.filter((r) => /channel-divinity/i.test(r.id));
    expect(sharedCd).toHaveLength(1);
    expect(sharedCd[0]).toMatchObject({ id: 'channel-divinity', max: 2, recharge: 'short' });
  });

  it('3. 2014 Druid Lv 4: subclass unlocks at Lv 2, no 2024 Wild Shape Known Forms/Temp HP/Moon AC, full Short Rest Wild Shape recovery, no auto Wild Companion', () => {
    const druid2014Lv2 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'human-phb',
        classes: [{ classId: 'druid-phb', subclassId: 'druid-moon-phb', level: 2 }],
        baseAbilities: { str: 10, dex: 14, con: 14, int: 10, wis: 16, cha: 10 },
      }),
      compendium
    );
    // Subclass unlocks at Druid Lv 2 in 2014
    expect(druid2014Lv2.activeFeatures.some((f) => /combat wild shape|circle forms/i.test(f.name))).toBe(
      true
    );

    const druid2014Lv4 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'human-phb',
        classes: [{ classId: 'druid-phb', subclassId: 'druid-moon-phb', level: 4 }],
        baseAbilities: { str: 10, dex: 14, con: 14, int: 10, wis: 18, cha: 10 },
      }),
      compendium
    );

    // No 2024 Wild Shape Known Forms limits, Temp HP, or Moon AC override
    expect(druid2014Lv4.wildShapeLimits2024).toMatchObject({
      unlocked: false,
      maxKnownForms: 0,
      tempHp: 0,
      moonAcFloor: null,
    });
    expect(get2024WildShapeLimits(druid2014Lv4).unlocked).toBe(false);

    // Wild Shape recovers ALL uses on Short Rest ('short', not 'short-1-long-all')
    const wsRes = druid2014Lv4.resources.find((r) => r.id === 'druid-wild-shape');
    expect(wsRes).toMatchObject({ max: 2, recharge: 'short' });

    // No 2024 Primal Order, Elemental Fury, or auto-unlocked Wild Companion / Familiar
    expect(druid2014Lv4.choiceSlots.some((s) => s.id === 'druid-primal-order')).toBe(false);
    expect(druid2014Lv4.choiceSlots.some((s) => s.id === 'druid-elemental-fury')).toBe(false);
    expect(detectWildCompanionAccess(druid2014Lv4)).toBe(false);
    expect(
      detectSuggestedCompanions(druid2014Lv4).some(
        (s) => s.templateId === 'wild-companion' || s.templateId === 'find-familiar'
      )
    ).toBe(false);
  });

  it('4. 2014 Ranger Lv 5 (+ TCE Beast Master): no 2024 Favored Enemy Hunter Mark, no Weapon Mastery, PB-scaled Primal Companion', () => {
    const ranger2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'human-phb',
        classes: [{ classId: 'ranger-phb', subclassId: 'ranger-beast-master-phb', level: 5 }],
        baseAbilities: { str: 10, dex: 16, con: 14, int: 10, wis: 18, cha: 10 },
      }),
      compendium
    );

    expect(ranger2014.choiceSlots.some((s) => s.kind === 'weapon-mastery')).toBe(false);
    expect(ranger2014.resources.some((r) => r.id === 'ranger-favored-enemy')).toBe(false);
    expect(
      ranger2014.spellcasting.subclassSpells.some((s) => /hunter's mark/i.test(s.name))
    ).toBe(false);

    // 2014 TCE Beast Master Primal Companion scales with PB (+3 at Lv 5 -> AC 13 + 3 = 16, dmg 1d8 + 2 + 3 = 1d8 + 5; not 2024 WIS)
    const landBeast = {
      ...createCompanionFromTemplate('beast-master-primal', ranger2014),
      form: 'land',
    };
    const beastStats = computeCompanionStats(landBeast, ranger2014);
    expect(beastStats.ac).toBe(13 + ranger2014.proficiencyBonus);
    expect(beastStats.attacks[0]?.damage).toContain(`1d8 + ${2 + ranger2014.proficiencyBonus}`);
  });

  it('5. 2014 Divination Wizard Lv 4: subclass unlocks at Lv 2, zero 2024 Savant free spellbook slots, 12 base level-up cap enforced', () => {
    const diviner2014Lv2 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'human-phb',
        classes: [{ classId: 'wizard-phb', subclassId: 'wizard-divination-phb', level: 2 }],
        baseAbilities: { str: 8, dex: 14, con: 14, int: 16, wis: 12, cha: 10 },
      }),
      compendium
    );
    expect(diviner2014Lv2.activeFeatures.some((f) => /portent/i.test(f.name))).toBe(true);
    expect(diviner2014Lv2.choiceSlots.some((s) => s.id.startsWith('expertise-wizard-scholar-'))).toBe(
      false
    );

    const diviner2014Lv4 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'human-phb',
        classes: [{ classId: 'wizard-phb', subclassId: 'wizard-divination-phb', level: 4 }],
        baseAbilities: { str: 8, dex: 14, con: 14, int: 16, wis: 12, cha: 10 },
      }),
      compendium
    );

    // Zero 2024 Savant bonus spellbook slots; 2014 Divination Savant detected for half-cost copying note
    expect(diviner2014Lv4.choiceSlots.some((s) => s.id === 'wizard-savant-spells')).toBe(false);
    expect(diviner2014Lv4.spellcasting.wizardSavantSchool).toBe('Divination');
    expect(diviner2014Lv4.spellcasting.wizardSavantIs2024).toBe(false);
    expect(computeWizardSavantBudget(4, [], false).totalCap).toBe(0);

    // Base level-up cap = 6 + 2 * (4 - 1) = 12 with max 4 Lv 2 spells
    expect(diviner2014Lv4.spellcasting.wizardLevelUpCap).toBe(12);
    expect(diviner2014Lv4.spellcasting.wizardLevelUpBudget?.totalCap).toBe(12);
    expect(diviner2014Lv4.spellcasting.wizardLevelUpBudget?.capAtLeast[2]).toBe(4);
  });

  it('6. 2014 Artificer Lv 1 & Lv 9: INT + floor(lv/2) prepared spells, no Tinker Magic Mending, 2014 Battle Smith & Artillerist scaling', () => {
    const art1 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'human-phb',
        classes: [{ classId: 'artificer-tce', subclassId: null, level: 1 }],
        baseAbilities: { str: 10, dex: 14, con: 14, int: 16, wis: 10, cha: 10 },
      }),
      compendium
    );
    // 2014 Artificer Lv 1, INT +3 -> floor(1/2) + 3 = 3 prepared spells (NOT 2024 EFA table's 2)
    expect(art1.spellcasting.spellsLimit).toBe(3);
    expect(
      art1.spellcasting.innateSpells.some((s) => s.name.toLowerCase() === 'mending')
    ).toBe(false);

    const battleSmith9 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'human-phb',
        classes: [{ classId: 'artificer-tce', subclassId: 'artificer-battle-smith-tce', level: 9 }],
        baseAbilities: { str: 10, dex: 14, con: 14, int: 18, wis: 10, cha: 10 },
      }),
      compendium
    );
    // Lv 9, INT +4 -> floor(9/2) + 4 = 8 prepared spells (NOT 2024 EFA table's 9)
    expect(battleSmith9.spellcasting.spellsLimit).toBe(8);
    const defender = createCompanionFromTemplate('battle-smith-defender', battleSmith9);
    expect(computeCompanionStats(defender, battleSmith9).ac).toBe(15);

    const artillerist9 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'human-phb',
        classes: [{ classId: 'artificer-tce', subclassId: 'artificer-artillerist-tce', level: 9 }],
        baseAbilities: { str: 10, dex: 14, con: 14, int: 18, wis: 10, cha: 10 },
      }),
      compendium
    );
    const protectorCannon = {
      ...createCompanionFromTemplate('artillerist-cannon', artillerist9),
      form: 'protector',
    };
    const cannonStats = computeCompanionStats(protectorCannon, artillerist9);
    // 2014 Artillerist Protector stays 1d8 + INT at Lv 9 (NOT 2024 EFA's 2d8 + INT)
    expect(cannonStats.attacks[0]?.damage).toBe('1d8 + 4 Temp HP');
  });

  it('7. 2014 Gnome (magic-only Gnome Cunning), 2014 6-tier Exhaustion, and 2014 core class subclass unlock levels', () => {
    const gnome2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'gnome-phb',
        classes: [{ classId: 'cleric-phb', subclassId: 'cleric-life-phb', level: 1 }],
        baseAbilities: { str: 10, dex: 12, con: 14, int: 12, wis: 16, cha: 10 },
      }),
      compendium
    );
    // 2014 Gnome does NOT receive blanket Adv badges on INT/WIS/CHA saves (only against magic via Active Mechanics)
    expect(gnome2014.savingThrows.int.advantage).toBeUndefined();
    expect(gnome2014.savingThrows.wis.advantage).toBeUndefined();
    expect(gnome2014.savingThrows.cha.advantage).toBeUndefined();
    expect(
      gnome2014.activeMechanics.some(
        (m) => m.label === 'Gnome Cunning' && /against magic/i.test(m.effect)
      )
    ).toBe(true);
    // 2014 Cleric unlocks subclass at Lv 1 with no 2024 Divine Order
    expect(gnome2014.activeFeatures.some((f) => /disciple of life/i.test(f.name))).toBe(true);
    expect(gnome2014.choiceSlots.some((s) => s.id === 'cleric-divine-order')).toBe(false);

    // 2014 Sorcerer & Warlock unlock subclass at Lv 1 with no 2024 Innate Sorcery / Magical Cunning
    const sorcWarlock2014 = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'human-phb',
        classes: [
          { classId: 'sorcerer-phb', subclassId: 'sorcerer-draconic-phb', level: 1 },
          { classId: 'warlock-phb', subclassId: 'warlock-fiend-phb', level: 2 },
        ],
        baseAbilities: { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 16 },
      }),
      compendium
    );
    expect(sorcWarlock2014.resources.some((r) => r.id === 'sorcerer-innate-sorcery')).toBe(false);
    expect(sorcWarlock2014.resources.some((r) => r.id === 'warlock-magical-cunning')).toBe(false);
    expect(sorcWarlock2014.activeFeatures.some((f) => /draconic resilience/i.test(f.name))).toBe(true);
    expect(sorcWarlock2014.activeFeatures.some((f) => /dark one's blessing/i.test(f.name))).toBe(true);

    // 2014 Exhaustion: Lv 1 Check Disadv, Lv 2 Speed Halved, Lv 3 Save/Attack Disadv, Lv 4 Max HP Halved, Lv 5 Speed 0 — NO 2024 -2*level d20 penalty
    const longsword2014 = compendium.items.find(
      (i) => i.edition === '2014' && i.name === 'Longsword' && !i.isMagic
    )!;
    const baseFighter = computeCharacterSheet(
      makeBaseState({
        ruleset: '2014',
        speciesId: 'human-phb',
        classes: [{ classId: 'fighter-phb', subclassId: null, level: 4 }],
        baseAbilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
        inventory: [{ instanceId: 'w1', itemId: longsword2014.id, quantity: 1, equipped: true }],
        exhaustion: 0,
      }),
      compendium
    );
    const exh4Fighter = computeCharacterSheet(
      { ...baseFighter.state, exhaustion: 4 },
      compendium
    );
    expect(exh4Fighter.skills.every((sk) => sk.disadvantage === true)).toBe(true);
    expect(exh4Fighter.savingThrows.str.disadvantage).toBe(true);
    expect(exh4Fighter.attacks[0].disadvantage).toBe(true);
    // Flat d20 modifiers must NOT have 2024's -8 (-2 * 4) penalty applied!
    expect(exh4Fighter.savingThrows.str.bonus).toBe(baseFighter.savingThrows.str.bonus);
    expect(exh4Fighter.attacks[0].attackBonus).toBe(baseFighter.attacks[0].attackBonus);
    expect(exh4Fighter.speed.walk).toBe(Math.floor(baseFighter.speed.walk / 2));
    expect(exh4Fighter.maxHp).toBe(Math.floor(baseFighter.maxHp / 2));

    const exh5Fighter = computeCharacterSheet(
      { ...baseFighter.state, exhaustion: 5 },
      compendium
    );
    expect(exh5Fighter.speed.walk).toBe(0);
  });
});
