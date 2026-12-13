import fs from 'node:fs/promises';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CompendiumData } from '../types/compendium';
import type { CharacterState } from '../types/character';
import { createDefaultCharacter } from '../data/defaultCharacter';
import { computeLevelUpDiff, createLevelUpDraft } from './levelUp';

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
    fs.readFile(path.join(dir, 'manifest.json'), 'utf8').then(JSON.parse),
    fs.readFile(path.join(dir, 'classes.json'), 'utf8').then(JSON.parse),
    fs.readFile(path.join(dir, 'races.json'), 'utf8').then(JSON.parse),
    fs.readFile(path.join(dir, 'backgrounds.json'), 'utf8').then(JSON.parse),
    fs.readFile(path.join(dir, 'feats.json'), 'utf8').then(JSON.parse),
    fs.readFile(path.join(dir, 'spells.json'), 'utf8').then(JSON.parse),
    fs.readFile(path.join(dir, 'optionalfeatures.json'), 'utf8').then(JSON.parse),
    fs.readFile(path.join(dir, 'items.json'), 'utf8').then(JSON.parse),
    fs
      .readFile(path.join(dir, 'magic-items.json'), 'utf8')
      .then(JSON.parse)
      .catch(() => []),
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

describe('levelUp engine — pure draft creation and sheet diffing', () => {
  it('2024 Fighter Lv 2 -> 3: handles average vs clamped physical roll, unlocks Subclass, updates features on subclass pick, and never mutates baseCharacter', () => {
    const base: CharacterState = {
      ...createDefaultCharacter(compendium, '2024', 'Rowan'),
      classes: [{ classId: 'fighter-xphb', subclassId: null, level: 2 }],
      baseAbilities: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 },
      hpMethod: 'average',
      currentHp: 15,
    };
    const baseSnapshot = JSON.stringify(base);

    // 1. Take Average (d10 avg = 6, CON +2 -> +8 Max HP; Lv 2 avg = 12 + 8 = 20 -> Lv 3 = 28)
    const avgDraft = createLevelUpDraft(
      base,
      { kind: 'existing', classIndex: 0 },
      { mode: 'average' },
      compendium,
      { addGainToCurrentHp: true }
    );
    const avgDiff = computeLevelUpDiff(base, avgDraft, compendium);

    expect(avgDiff.previousTotalLevel).toBe(2);
    expect(avgDiff.nextTotalLevel).toBe(3);
    expect(avgDiff.previousClassLevel).toBe(2);
    expect(avgDiff.nextClassLevel).toBe(3);
    expect(avgDiff.previousMaxHp).toBe(20);
    expect(avgDiff.nextMaxHp).toBe(28);
    expect(avgDiff.hpGain).toBe(8);
    expect(avgDraft.currentHp).toBe(23); // 15 + 8
    expect(avgDraft.hpMethod).toBe('average');
    expect(avgDiff.subclassPrompt).not.toBeNull();
    expect(avgDiff.subclassPrompt?.unlockLevel).toBe(3);
    expect(avgDiff.hasFeaturesOrChoicesStep).toBe(true);

    // 2. Manual physical roll clamping (1..10): 15 clamps to 10 (+12 HP), -2 clamps to 1 (+3 HP)
    const highDraft = createLevelUpDraft(
      base,
      { kind: 'existing', classIndex: 0 },
      { mode: 'manual', roll: 15 },
      compendium
    );
    expect(highDraft.hpMethod).toBe('rolled');
    expect(highDraft.hpRolls).toEqual([10, 6, 10]);
    expect(computeLevelUpDiff(base, highDraft, compendium).nextMaxHp).toBe(32);

    const lowDraft = createLevelUpDraft(
      base,
      { kind: 'existing', classIndex: 0 },
      { mode: 'manual', roll: -2 },
      compendium
    );
    expect(lowDraft.hpRolls).toEqual([10, 6, 1]);
    expect(computeLevelUpDiff(base, lowDraft, compendium).nextMaxHp).toBe(23);

    // 3. Selecting a Subclass on the draft immediately surfaces that subclass's Lv 3 features
    const championOpt = avgDiff.subclassPrompt!.options.find((sc) =>
      sc.name.toLowerCase().includes('champion')
    );
    expect(championOpt).toBeDefined();
    const withSubclassDraft: CharacterState = {
      ...avgDraft,
      classes: avgDraft.classes.map((c, idx) =>
        idx === 0 ? { ...c, subclassId: championOpt!.id } : c
      ),
    };
    const withSubclassDiff = computeLevelUpDiff(base, withSubclassDraft, compendium);
    expect(
      withSubclassDiff.newFeatures.some((f) =>
        f.name.toLowerCase().includes('improved critical')
      )
    ).toBe(true);

    // Base character must remain completely unmutated
    expect(JSON.stringify(base)).toBe(baseSnapshot);
  });

  it('2024 Wizard Lv 1 -> 2: increases Level-Up spellbook budget 6 -> 8, sets hasSpellStep true, and adds 2 spells cleanly', () => {
    const base: CharacterState = {
      ...createDefaultCharacter(compendium, '2024', 'Elara'),
      classes: [{ classId: 'wizard-xphb', subclassId: null, level: 1 }],
      baseAbilities: { str: 8, dex: 14, con: 14, int: 16, wis: 12, cha: 10 },
      wizardSpellbook: [],
    };

    const draft = createLevelUpDraft(
      base,
      { kind: 'existing', classIndex: 0 },
      { mode: 'average' },
      compendium
    );
    const diff = computeLevelUpDiff(base, draft, compendium);

    expect(diff.hasSpellStep).toBe(true);
    expect(diff.spellcastingChanges.wizardLevelUpCapBefore).toBe(6);
    expect(diff.spellcastingChanges.wizardLevelUpCapAfter).toBe(8);
    expect(diff.spellcastingChanges.wizardLevelUpDelta).toBe(2);
    expect(diff.spellcastingChanges.hasWizardSpellbookStep).toBe(true);
    // Scholar Lv 2 Expertise choice slot unlocked
    expect(diff.newOrExpandedChoiceSlots.some((s) => s.id.includes('scholar'))).toBe(true);

    // Adding 2 Wizard spells updates the draft without mutating base
    const lv1WizSpells = compendium.spells
      .filter((sp) => sp.level === 1 && sp.edition === '2024' && sp.classes.includes('wizard'))
      .slice(0, 2);
    expect(lv1WizSpells).toHaveLength(2);
    const draftWithSpells: CharacterState = {
      ...draft,
      wizardSpellbook: lv1WizSpells.map((s) => s.id),
    };
    const afterSpellsDiff = computeLevelUpDiff(base, draftWithSpells, compendium);
    expect(afterSpellsDiff.afterSheet.spellcasting.wizardLevelUpCount).toBe(2);
    expect(base.wizardSpellbook).toEqual([]);
  });

  it('2014 Druid Lv 1 -> 2: unlocks Subclass at Lv 2 per 2014 rules with zero 2024 bleed-through', () => {
    const base: CharacterState = {
      ...createDefaultCharacter(compendium, '2014', 'Sylvara'),
      ruleset: '2014',
      classes: [{ classId: 'druid-phb', subclassId: null, level: 1 }],
      baseAbilities: { str: 10, dex: 14, con: 14, int: 12, wis: 16, cha: 8 },
    };

    const draft = createLevelUpDraft(
      base,
      { kind: 'existing', classIndex: 0 },
      { mode: 'average' },
      compendium
    );
    const diff = computeLevelUpDiff(base, draft, compendium);

    expect(diff.nextTotalLevel).toBe(2);
    expect(diff.subclassPrompt).not.toBeNull();
    expect(diff.subclassPrompt?.unlockLevel).toBe(2);
    // Zero 2024 bleed-through: 2014 Druid does not unlock 2024 Wild Shape Known Forms caps
    expect(diff.afterSheet.wildShapeLimits2024.unlocked).toBe(false);
  });

  it('surfaces non-blocking multiclassWarnings on unmet prerequisites and enforces the Level 20 cap', () => {
    // Fighter with INT 8 multiclassing into Wizard (requires INT 13)
    const lowIntFighter: CharacterState = {
      ...createDefaultCharacter(compendium, '2024', 'Grog'),
      classes: [{ classId: 'fighter-xphb', subclassId: null, level: 2 }],
      baseAbilities: { str: 16, dex: 12, con: 14, int: 8, wis: 10, cha: 8 },
    };

    const mcDraft = createLevelUpDraft(
      lowIntFighter,
      { kind: 'multiclass', classId: 'wizard-xphb' },
      { mode: 'average' },
      compendium
    );
    const mcDiff = computeLevelUpDiff(lowIntFighter, mcDraft, compendium);

    expect(mcDraft.classes).toHaveLength(2);
    expect(mcDiff.nextTotalLevel).toBe(3);
    expect(mcDiff.multiclassWarnings.length).toBeGreaterThan(0);
    expect(mcDiff.multiclassWarnings.some((w) => /Wizard|INT 13/i.test(w))).toBe(true);

    // Level 20 cap prevents leveling past 20
    const lv20Char: CharacterState = {
      ...lowIntFighter,
      classes: [{ classId: 'fighter-xphb', subclassId: null, level: 20 }],
    };
    const cappedDraft = createLevelUpDraft(
      lv20Char,
      { kind: 'existing', classIndex: 0 },
      { mode: 'average' },
      compendium
    );
    expect(cappedDraft.classes[0].level).toBe(20);
    expect(
      createLevelUpDraft(
        lv20Char,
        { kind: 'multiclass', classId: 'wizard-xphb' },
        { mode: 'average' },
        compendium
      ).classes
    ).toHaveLength(1);
  });
});
