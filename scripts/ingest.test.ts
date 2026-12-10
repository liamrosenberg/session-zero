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
  transformItems,
  transformMagicItems,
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
      edition: '2014',
      cr: '1/4',
      type: 'Humanoid (Goblinoid)',
      size: 'Small',
      ac: 15,
      hp: 7,
      hpFormula: '2d6',
      dexMod: 2,
      speed: '30 ft.',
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

  it('prevents magic _copy item leaks, blocks bogus armor magic variants, and expands both DMG & XDMG + generic variants', () => {
    const rawBase = [
      { name: 'Longsword', source: 'XPHB', edition: 'one', type: 'M', weaponCategory: 'martial', dmg1: '1d8', dmgType: 'S', weapon: true, sword: true },
      { name: 'Plate Armor', source: 'XPHB', edition: 'one', type: 'HA', ac: 18, armor: true },
      { name: 'Longsword', source: 'PHB', edition: 'classic', type: 'M', weaponCategory: 'martial', dmg1: '1d8', dmgType: 'S', weapon: true, sword: true },
      { name: 'Plate Armor', source: 'PHB', edition: 'classic', type: 'HA', ac: 18, armor: true },
    ];
    const rawItems = [
      { name: 'Book of Vile Darkness', source: 'DMG', rarity: 'artifact', type: 'G', entries: ['Evil tome.'] },
      // Magic _copy item omitting rarity — must inherit 'artifact' and NOT leak into non-magic items.json
      { name: 'Book of Vile Darkness (Variant)', source: 'BMT', _copy: { name: 'Book of Vile Darkness', source: 'DMG' } },
      { name: 'Rope, Hempen', source: 'PHB', rarity: 'none', type: 'G', entries: ['50 feet of rope.'] },
    ];
    const rawVariants = [
      {
        name: 'Vicious Weapon',
        source: 'XDMG',
        requires: [{ weaponCategory: 'simple' }, { weaponCategory: 'martial' }],
        inherits: { source: 'XDMG', rarity: 'rare', namePrefix: 'Vicious ', entries: ['Deals extra damage.'] },
      },
      {
        name: '+1 Weapon',
        source: 'DMG',
        requires: [{ weapon: true }],
        inherits: { source: 'DMG', rarity: 'uncommon', bonusWeapon: '+1', namePrefix: '+1 ', entries: ['+1 magic weapon.'] },
      },
      {
        name: '+1 Weapon',
        source: 'XDMG',
        requires: [{ weapon: true }],
        inherits: { source: 'XDMG', rarity: 'uncommon', bonusWeapon: '+1', namePrefix: '+1 ', entries: ['+1 magic weapon.'] },
      },
      {
        name: 'Holy Avenger',
        source: 'XDMG',
        requires: [{ weaponCategory: 'simple' }, { weaponCategory: 'martial' }],
        inherits: { source: 'XDMG', rarity: 'legendary', bonusWeapon: '+3', reqAttune: 'by a paladin', entries: ['Radiant aura.'] },
      },
      {
        name: 'Frost Brand',
        source: 'XDMG',
        requires: [{ name: 'Longsword', source: 'XPHB' }],
        inherits: { source: 'XDMG', rarity: 'very rare', reqAttune: true, entries: ['Cold damage.'] },
      },
    ];

    const stdItems = transformItems(rawBase, rawItems);
    expect(stdItems.some((i) => i.name.includes('Book of Vile Darkness'))).toBe(false);
    expect(stdItems.some((i) => i.name === 'Rope, Hempen')).toBe(true);

    const magicItems = transformMagicItems(rawBase, rawItems, [], rawVariants);
    expect(magicItems.some((i) => i.name === 'Book of Vile Darkness (Variant)')).toBe(true);
    // Vicious Weapon must expand onto Longsword, NEVER onto Plate Armor
    expect(magicItems.some((i) => i.name === 'Vicious Longsword')).toBe(true);
    expect(magicItems.some((i) => i.name === 'Vicious Plate Armor')).toBe(false);
    // Both DMG (2014) and XDMG (2024) expanded core variants exist
    expect(magicItems.filter((i) => i.name === '+1 Longsword').map((i) => i.source).sort()).toEqual([
      'DMG',
      'XDMG',
    ]);
    // Non-core magic variants emit clean generic entries with accurate categories
    const holy = magicItems.find((i) => i.name === 'Holy Avenger');
    expect(holy?.category).toBe('weapon');
    expect(holy?.magicBonus).toBe(3);
    const frost = magicItems.find((i) => i.name === 'Frost Brand');
    expect(frost?.category).toBe('weapon');
  });

  it('supports Phase 2/3 edition detection, _mod._ monster mutations, mythic/lair actions, and refFeat flattening', () => {
    // 2024 sources & otherSources edition tagging
    expect(detectEdition({}, 'RHW')).toBe('2024');
    expect(detectEdition({}, 'AU')).toBe('2024');
    expect(detectEdition({}, 'PL')).toBe('2024');
    expect(detectEdition({ otherSources: [{ source: 'ABH' }] }, 'VRGR')).toBe('2024');

    // refFeat flattening (2024 Paladin Blessed Warrior / Ranger Druidic Warrior)
    expect(flattenEntries([{ type: 'refFeat', feat: 'Blessed Warrior|XPHB' }])).toBe(
      'Blessed Warrior'
    );

    // Monster _copy._mod._ (replaceSpells, addSkills, setProp), mythicActions, and legendaryGroup lairActions (with _copy)
    const { index, bySource } = transformMonsters(
      [
        {
          name: 'Archmage',
          source: 'MM',
          size: ['M'],
          type: 'humanoid',
          ac: [12],
          hp: { average: 99, formula: '18d8 + 18' },
          cr: '12',
          int: 20,
          skill: { arcana: '+13', history: '+13' },
          spellcasting: [
            {
              name: 'Spellcasting',
              spells: {
                '0': { spells: ['{@spell fire bolt}', '{@spell light}'] },
                '1': { slots: 4, spells: ['{@spell detect magic}', '{@spell magic missile}'] },
              },
            },
          ],
        },
        {
          name: 'Sylvira Savikas',
          source: 'BGDIA',
          _copy: {
            name: 'Archmage',
            source: 'MM',
            _mod: {
              _: [
                { mode: 'addSkills', skills: { religion: 2 } },
                {
                  mode: 'replaceSpells',
                  spells: {
                    '1': [{ replace: '{@spell detect magic}', with: '{@spell shield}' }],
                  },
                },
                { mode: 'setProp', prop: 'cr', value: '13' },
              ],
            },
          },
          mythicHeader: ['If Sylvira is reduced to 0 HP, she awakens.'],
          mythic: [{ name: 'Arcane Surge', entries: ['Regains a spell slot.'] }],
          legendaryGroup: { name: 'Archdevil', source: 'CoA' },
        },
      ],
      [
        {
          name: 'Fiend Lord',
          source: 'CoA',
          lairActions: [
            'On initiative count 20, the fiend takes a lair action:',
            {
              type: 'list',
              items: ['Hellfire erupts in a 20-foot radius.', 'Chains bind a creature within 60 feet.'],
            },
          ],
        },
        {
          name: 'Archdevil',
          source: 'CoA',
          _copy: { name: 'Fiend Lord', source: 'CoA' },
        },
      ]
    );

    expect(index.find((m) => m.id === 'Sylvira Savikas|BGDIA')?.cr).toBe('13');
    const sylvira = bySource['BGDIA']?.['Sylvira Savikas|BGDIA'];
    expect(sylvira?.skills.Religion).toBe('+13');
    expect(sylvira?.spellcasting[0].slots?.find((s) => s.level === 1)?.spells).toContain('shield');
    expect(sylvira?.spellcasting[0].slots?.find((s) => s.level === 1)?.spells).not.toContain(
      'detect magic'
    );
    expect(sylvira?.mythicHeader).toContain('0 HP');
    expect(sylvira?.mythicActions?.[0].name).toBe('Arcane Surge');
    expect(sylvira?.lairActionsHeader).toContain('initiative count 20');
    expect(sylvira?.lairActions).toHaveLength(2);
  });
});
