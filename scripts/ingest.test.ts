import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  detectEdition,
  flattenEntries,
  ingestFiveToolsData,
  resolveCopyInheritance,
  stripFiveToolsTags,
  transformMonsters,
} from './ingest.ts';

describe('scripts/ingest.ts', () => {
  it('strips and converts nested 5etools {@tag ...} formatting into clean text', () => {
    expect(stripFiveToolsTags('Cast {@spell fireball|phb} for {@damage 8d6} fire damage ({@dc 15}).')).toBe(
      'Cast fireball for 8d6 fire damage (DC 15).'
    );
    expect(stripFiveToolsTags('{@b {@spell Shield|XPHB|Shield}} gives {@hit 5} AC.')).toBe(
      'Shield gives +5 AC.'
    );
    expect(stripFiveToolsTags('{@atk mw} {@hit +7} to hit. {@h}{@damage 1d8 + 4} slashing.')).toBe(
      'Melee Weapon Attack: +7 to hit. Hit: 1d8 + 4 slashing.'
    );
    expect(stripFiveToolsTags('Breath Weapon {@recharge 5}, {@skill Perception|xphb}, {@condition blinded|phb}.')).toBe(
      'Breath Weapon (Recharge 5-6), Perception, blinded.'
    );
  });

  it('detects 2014 vs 2024 editions accurately from edition field and source', () => {
    expect(detectEdition({ source: 'PHB' })).toBe('2014');
    expect(detectEdition({ source: 'XGE' })).toBe('2014');
    expect(detectEdition({ source: 'XPHB' })).toBe('2024');
    expect(detectEdition({ source: 'XDMG' })).toBe('2024');
    expect(detectEdition({ source: 'CustomBook', edition: 'one' })).toBe('2024');
    expect(detectEdition({ source: 'XPHB', edition: 'classic' })).toBe('2014');
  });

  it('resolves _copy inheritance including _mod mutations and cycles', () => {
    const raw = [
      {
        name: 'Soldier',
        source: 'PHB',
        skillProficiencies: [{ athletics: true, intimidation: true }],
        entries: ['Trained for war.', { name: 'Feature: Military Rank', entries: ['You have a rank.'] }],
      },
      {
        name: 'Veteran Guard',
        source: 'XPHB',
        _copy: {
          name: 'Soldier',
          source: 'PHB',
          _mod: {
            entries: [
              { mode: 'replaceTxt', replace: 'war', with: 'city watch' },
              { mode: 'appendArr', items: ['Always vigilant.'] },
            ],
          },
        },
      },
    ];

    const resolved = resolveCopyInheritance(raw, (x) => `${x.name}|${x.source}`);
    expect(resolved).toHaveLength(2);
    expect(resolved[1].skillProficiencies).toEqual([{ athletics: true, intimidation: true }]);
    expect(flattenEntries(resolved[1].entries)).toContain('Trained for city watch.');
    expect(flattenEntries(resolved[1].entries)).toContain('Always vigilant.');
    expect(resolved[1]._copy).toBeUndefined();
  });

  it('runs end-to-end ingestion from a mock 5etools data directory into split JSON files', async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'session-zero-ingest-'));
    const dataDir = path.join(tmpRoot, 'data');
    const outDir = path.join(tmpRoot, 'out');

    await fs.mkdir(path.join(dataDir, 'class'), { recursive: true });
    await fs.mkdir(path.join(dataDir, 'spells'), { recursive: true });

    await fs.writeFile(
      path.join(dataDir, 'class', 'index.json'),
      JSON.stringify({ fighter: 'class-fighter.json' })
    );
    await fs.writeFile(
      path.join(dataDir, 'class', 'class-fighter.json'),
      JSON.stringify({
        class: [
          {
            name: 'Fighter',
            source: 'PHB',
            edition: 'classic',
            hd: { number: 1, faces: 10 },
            proficiency: ['str', 'con'],
            startingProficiencies: {
              armor: ['light', 'medium', 'heavy', 'shields'],
              weapons: ['simple', 'martial'],
              skills: [{ choose: { from: ['athletics', 'perception'], count: 2 } }],
            },
            subclassTitle: 'Martial Archetype',
            classFeatures: [
              'Fighting Style|Fighter|PHB|1',
              { classFeature: 'Martial Archetype|Fighter|PHB|3', gainSubclassFeature: true },
              'Ability Score Improvement|Fighter|PHB|4',
            ],
          },
          {
            name: 'Fighter',
            source: 'XPHB',
            edition: 'one',
            _copy: { name: 'Fighter', source: 'PHB' },
            subclassTitle: 'Fighter Subclass',
          },
        ],
        subclass: [
          {
            name: 'Champion',
            shortName: 'Champion',
            source: 'PHB',
            className: 'Fighter',
            classSource: 'PHB',
            subclassFeatures: ['Improved Critical|Fighter|PHB|Champion|PHB|3'],
          },
        ],
        classFeature: [
          {
            name: 'Fighting Style',
            className: 'Fighter',
            classSource: 'PHB',
            source: 'PHB',
            level: 1,
            entries: ['Adopt a {@optfeature Defense|PHB} style.'],
          },
        ],
        subclassFeature: [
          {
            name: 'Improved Critical',
            className: 'Fighter',
            classSource: 'PHB',
            subclassShortName: 'Champion',
            subclassSource: 'PHB',
            source: 'PHB',
            level: 3,
            entries: ['Crit on {@dice 19-20}.'],
          },
        ],
      })
    );

    await fs.writeFile(
      path.join(dataDir, 'races.json'),
      JSON.stringify({
        race: [
          {
            name: 'Elf',
            source: 'PHB',
            size: ['M'],
            speed: 30,
            darkvision: 60,
            ability: [{ dex: 2 }],
            skillProficiencies: [{ perception: true }],
            languageProficiencies: [{ common: true, elvish: true }],
            entries: [{ name: 'Fey Ancestry', entries: ['Advantage vs {@condition charmed|phb}.'] }],
          },
          {
            name: 'Elf',
            source: 'XPHB',
            edition: 'one',
            size: ['M'],
            speed: { walk: 30, fly: true },
            darkvision: 60,
            entries: [{ name: 'Trance', entries: ['Meditate for 4 hours.'] }],
          },
        ],
        subrace: [
          {
            name: 'Drow',
            source: 'PHB',
            raceName: 'Elf',
            raceSource: 'PHB',
            ability: [{ cha: 1 }],
            darkvision: 120,
            entries: [{ name: 'Superior Darkvision', entries: ['120 ft darkvision.'] }],
          },
        ],
      })
    );

    await fs.writeFile(
      path.join(dataDir, 'backgrounds.json'),
      JSON.stringify({
        background: [
          {
            name: 'Farmer',
            source: 'XPHB',
            skillProficiencies: [{ 'animal handling': true, nature: true }],
            ability: [{ choose: { weighted: { from: ['str', 'con', 'wis'], weights: [2, 1] } } }],
            feats: [{ 'tough|xphb': true }],
            entries: ['Worked the fields.'],
          },
        ],
      })
    );

    await fs.writeFile(
      path.join(dataDir, 'feats.json'),
      JSON.stringify({
        feat: [
          {
            name: 'Tough',
            source: 'XPHB',
            category: 'O',
            entries: ['Gain {@b +2} HP per level.'],
          },
        ],
      })
    );

    await fs.writeFile(
      path.join(dataDir, 'optionalfeatures.json'),
      JSON.stringify({
        optionalfeature: [
          {
            name: 'Defense',
            source: 'PHB',
            featureType: ['FS:F'],
            entries: ['While wearing armor, gain {@hit 1} bonus to AC.'],
          },
        ],
      })
    );

    await fs.writeFile(
      path.join(dataDir, 'spells', 'index.json'),
      JSON.stringify({ PHB: 'spells-phb.json' })
    );
    await fs.writeFile(
      path.join(dataDir, 'spells', 'sources.json'),
      JSON.stringify({
        PHB: {
          Fireball: { class: [{ name: 'Wizard', source: 'PHB' }, { name: 'Sorcerer', source: 'PHB' }] },
        },
      })
    );
    await fs.writeFile(
      path.join(dataDir, 'spells', 'spells-phb.json'),
      JSON.stringify({
        spell: [
          {
            name: 'Fireball',
            source: 'PHB',
            level: 3,
            school: 'V',
            time: [{ number: 1, unit: 'action' }],
            range: { type: 'point', distance: { type: 'feet', amount: 150 } },
            components: { v: true, s: true, m: 'bat guano' },
            duration: [{ type: 'instant' }],
            entries: ['Deals {@damage 8d6} fire damage on a failed save.'],
          },
        ],
      })
    );

    const manifest = await ingestFiveToolsData(dataDir, outDir);
    expect(manifest.sourceType).toBe('5etools-src');
    expect(manifest.counts).toEqual({
      classes: 2,
      subclasses: 1,
      races: 2,
      backgrounds: 1,
      feats: 1,
      spells: 1,
      optionalFeatures: 1,
      items: 0,
      magicItems: 0,
    });

    const races = JSON.parse(await fs.readFile(path.join(outDir, 'races.json'), 'utf-8'));
    const phbElf = races.find((r: { id: string }) => r.id === 'elf-phb');
    expect(phbElf.edition).toBe('2014');
    expect(phbElf.abilityBonuses).toEqual({ dex: 2 });
    expect(phbElf.skillProficiencies).toEqual(['perception']);
    expect(phbElf.subOptions[0].id).toBe('elf-drow-phb');
    expect(phbElf.subOptions[0].darkvision).toBe(120);
    expect(phbElf.subOptions[0].abilityBonuses).toEqual({ cha: 1 });
    const xphbElf = races.find((r: { id: string }) => r.id === 'elf-xphb');
    expect(xphbElf.edition).toBe('2024');
    expect(xphbElf.speed).toEqual({ walk: 30, fly: 30 });

    const classes = JSON.parse(await fs.readFile(path.join(outDir, 'classes.json'), 'utf-8'));
    expect(classes.map((c: { edition: string }) => c.edition).sort()).toEqual(['2014', '2024']);
    const phbFighter = classes.find((c: { source: string }) => c.source === 'PHB');
    expect(phbFighter.fightingStyleLevels).toEqual([1]);
    expect(phbFighter.asiLevels).toEqual([4]);
    expect(phbFighter.subclasses[0].features[0].description).toBe('Crit on 19-20.');

    const spells = JSON.parse(await fs.readFile(path.join(outDir, 'spells.json'), 'utf-8'));
    expect(spells[0].classes).toEqual(['sorcerer', 'wizard']);
    expect(spells[0].school).toBe('Evocation');
    expect(spells[0].description).toContain('Deals 8d6 fire damage');

    const backgrounds = JSON.parse(await fs.readFile(path.join(outDir, 'backgrounds.json'), 'utf-8'));
    expect(backgrounds[0].edition).toBe('2024');
    expect(backgrounds[0].abilityOptions).toEqual(['str', 'con', 'wis']);
    expect(backgrounds[0].originFeat).toBe('Tough');

    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  it('transforms 5etools monsters with _copy inheritance, 2024 tag cleaning, and source chunking', () => {
    const { index, bySource } = transformMonsters([
      {
        name: 'Goblin',
        source: 'MM',
        size: ['S'],
        type: { type: 'humanoid', tags: ['goblinoid'] },
        ac: [{ ac: 15, from: ['{@item leather armor|phb}', '{@item shield|phb}'] }],
        hp: { average: 7, formula: '2d6' },
        speed: { walk: 30 },
        str: 8,
        dex: 14,
        con: 10,
        int: 10,
        wis: 8,
        cha: 8,
        skill: { stealth: '+6' },
        senses: ['darkvision 60 ft.'],
        passive: 9,
        languages: ['Common', 'Goblin'],
        cr: '1/4',
        action: [
          {
            name: 'Scimitar',
            entries: ['{@atk mw} {@hit 4} to hit, reach 5 ft. {@h}5 ({@damage 1d6 + 2}) slashing damage.'],
          },
        ],
      },
      {
        name: 'Goblin Boss',
        source: 'XMM',
        _copy: { name: 'Goblin', source: 'MM' },
        hp: { average: 21, formula: '6d6' },
        cr: { cr: '1' },
        trait: [
          {
            name: 'Redirect',
            entries: ['{@actSave dex} {@dc 12}. {@actSaveFail} Target is {@condition prone|XPHB}.'],
          },
        ],
      },
    ]);

    expect(index).toHaveLength(2);
    const goblinIdx = index.find((m) => m.id === 'Goblin|MM');
    expect(goblinIdx).toEqual({
      id: 'Goblin|MM',
      name: 'Goblin',
      source: 'MM',
      cr: '1/4',
      type: 'Humanoid (Goblinoid)',
      size: 'Small',
      ac: 15,
      hp: 7,
      hpFormula: '2d6',
      dexMod: 2,
    });

    const bossBlock = bySource['XMM']?.['Goblin Boss|XMM'];
    expect(bossBlock).toBeDefined();
    // Inherited from MM Goblin via _copy
    expect(bossBlock.ac).toBe(15);
    expect(bossBlock.dexMod).toBe(2);
    expect(bossBlock.actions[0].text).toContain('Melee Weapon Attack: +4 to hit');
    expect(bossBlock.actions[0].text).toContain('Hit: 5 (1d6 + 2) slashing damage.');
    // 2024 tags cleaned
    expect(bossBlock.traits[0].text).toBe(
      'Dexterity Saving Throw: DC 12. Failure: Target is prone.'
    );
  });
});
