import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  CompendiumBackground,
  CompendiumClass,
  CompendiumFeat,
  CompendiumItem,
  CompendiumManifest,
  CompendiumOptionalFeature,
  CompendiumRace,
  CompendiumSpell,
  Ruleset,
  SkillKey,
} from '../src/types/compendium.ts';

const ALL_SKILLS: SkillKey[] = [
  'acrobatics',
  'animal_handling',
  'arcana',
  'athletics',
  'deception',
  'history',
  'insight',
  'intimidation',
  'investigation',
  'medicine',
  'nature',
  'perception',
  'performance',
  'persuasion',
  'religion',
  'sleight_of_hand',
  'stealth',
  'survival',
];

function featEntry(id: string, name: string, level: number, edition: Ruleset, description: string, isSubclassFeature?: boolean) {
  return {
    id,
    name,
    level,
    source: edition === '2024' ? 'XPHB' : 'PHB',
    edition,
    description,
    isSubclassFeature,
  };
}

function buildClasses(): CompendiumClass[] {
  const editions: Ruleset[] = ['2014', '2024'];
  const classes: CompendiumClass[] = [];

  for (const ed of editions) {
    const src = ed === '2024' ? 'XPHB' : 'PHB';
    const suf = src.toLowerCase();

    // 1. Barbarian
    classes.push({
      id: `barbarian-${suf}`,
      name: 'Barbarian',
      source: src,
      edition: ed,
      hitDie: 12,
      primaryAbilities: ['str'],
      savingThrows: ['str', 'con'],
      armorProficiencies: ['light', 'medium', 'shields'],
      weaponProficiencies: ['simple', 'martial'],
      skillChoices: {
        choose: 2,
        from: ['animal_handling', 'athletics', 'intimidation', 'nature', 'perception', 'survival'],
      },
      multiclassProficiencies: { armor: ['shields'], weapons: ['simple', 'martial'], tools: [] },
      subclassTitle: ed === '2024' ? 'Barbarian Subclass' : 'Primal Path',
      subclassLevel: 3,
      casterProgression: 'none',
      asiLevels: [4, 8, 12, 16, 19],
      fightingStyleLevels: [],
      expertiseLevels: [],
      preparesSpells: 'none',
      features: [
        featEntry('rage', 'Rage', 1, ed, 'Enter a primal fury as a Bonus Action for extra melee damage and resistance to Bludgeoning, Piercing, and Slashing damage.'),
        featEntry('unarmored-defense', 'Unarmored Defense', 1, ed, 'While not wearing armor, your base Armor Class equals 10 + DEX modifier + CON modifier. You can use a shield and still gain this benefit.'),
        featEntry('reckless-attack', 'Reckless Attack', 2, ed, 'Gain advantage on Strength melee attack rolls this turn, while attacks against you have advantage until your next turn.'),
        featEntry('danger-sense', 'Danger Sense', 2, ed, 'Advantage on Dexterity saving throws against effects you can see.'),
        featEntry('primal-path', ed === '2024' ? 'Barbarian Subclass' : 'Primal Path', 3, ed, 'Choose a Barbarian subclass.', true),
        featEntry('extra-attack', 'Extra Attack', 5, ed, 'You can attack twice, rather than once, whenever you take the Attack action on your turn.'),
        featEntry('fast-movement', 'Fast Movement', 5, ed, 'Your speed increases by 10 feet while you aren’t wearing heavy armor.'),
        featEntry('feral-instinct', 'Feral Instinct', 7, ed, 'You have advantage on initiative rolls.'),
      ],
      subclasses: [
        {
          id: `barbarian-berserker-${suf}`,
          name: 'Path of the Berserker',
          shortName: 'Berserker',
          className: 'Barbarian',
          classSource: src,
          source: src,
          edition: ed,
          features: [
            featEntry('frenzy', 'Frenzy', 3, ed, ed === '2024' ? 'Deal extra d6 Rage damage on your first Reckless hit each turn.' : 'Make a single melee weapon attack as a bonus action on each turn while raging.', true),
            featEntry('mindless-rage', 'Mindless Rage', 6, ed, 'You have immunity to the Charmed and Frightened conditions while raging.', true),
          ],
        },
        {
          id: `barbarian-zealot-${suf}`,
          name: ed === '2024' ? 'Path of the World Tree' : 'Path of the Totem Warrior',
          shortName: ed === '2024' ? 'World Tree' : 'Totem Warrior',
          className: 'Barbarian',
          classSource: src,
          source: src,
          edition: ed,
          features: [
            featEntry(ed === '2024' ? 'vitality-of-the-tree' : 'totem-spirit', ed === '2024' ? 'Vitality of the Tree' : 'Totem Spirit', 3, ed, ed === '2024' ? 'Gain temporary hit points when you Rage and bolster nearby allies.' : 'Channel a primal spirit (Bear, Eagle, or Wolf) while raging.', true),
          ],
        },
      ],
    });

    // 2. Bard
    classes.push({
      id: `bard-${suf}`,
      name: 'Bard',
      source: src,
      edition: ed,
      hitDie: 8,
      primaryAbilities: ['cha'],
      savingThrows: ['dex', 'cha'],
      armorProficiencies: ['light'],
      weaponProficiencies: ed === '2024' ? ['simple'] : ['simple', 'hand crossbows', 'longswords', 'rapiers', 'shortswords'],
      skillChoices: { choose: 3, from: [...ALL_SKILLS] },
      multiclassProficiencies: { armor: ['light'], weapons: [], tools: [], skills: { choose: 1, from: [...ALL_SKILLS] } },
      subclassTitle: 'Bard College',
      subclassLevel: 3,
      spellcastingAbility: 'cha',
      casterProgression: 'full',
      asiLevels: [4, 8, 12, 16, 19],
      fightingStyleLevels: [],
      expertiseLevels: ed === '2024' ? [{ level: 2, count: 2 }, { level: 9, count: 2 }] : [{ level: 3, count: 2 }, { level: 10, count: 2 }],
      cantripProgression: [2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
      spellsKnownProgression: [4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 15, 16, 18, 19, 19, 20, 22, 22, 22],
      preparesSpells: ed === '2024' ? 'table' : 'known',
      features: [
        featEntry('bardic-inspiration', 'Bardic Inspiration', 1, ed, 'Inspire allies with a Bardic Inspiration die (d6, scaling to d8/d10/d12).'),
        featEntry('spellcasting', 'Spellcasting', 1, ed, 'Cast Bard spells using Charisma.'),
        featEntry('jack-of-all-trades', 'Jack of All Trades', 2, ed, 'Add half your Proficiency Bonus (rounded down) to any ability check you make that doesn’t already include your Proficiency Bonus.'),
        featEntry('expertise', 'Expertise', ed === '2024' ? 2 : 3, ed, 'Double your Proficiency Bonus for two chosen skill proficiencies.'),
        featEntry('bard-college', 'Bard College', 3, ed, 'Choose a Bard College.', true),
        featEntry('font-of-inspiration', 'Font of Inspiration', 5, ed, 'Regain all expended uses of Bardic Inspiration on a Short or Long Rest.'),
      ],
      subclasses: [
        {
          id: `bard-lore-${suf}`,
          name: 'College of Lore',
          shortName: 'Lore',
          className: 'Bard',
          classSource: src,
          source: src,
          edition: ed,
          features: [
            featEntry('cutting-words', 'Cutting Words', 3, ed, 'Use your Reaction and a Bardic Inspiration die to subtract from an enemy’s roll.', true),
            featEntry('magical-discoveries', ed === '2024' ? 'Magical Discoveries' : 'Additional Magical Secrets', 6, ed, 'Learn two spells from any class spell list.', true),
          ],
        },
        {
          id: `bard-valor-${suf}`,
          name: 'College of Valor',
          shortName: 'Valor',
          className: 'Bard',
          classSource: src,
          source: src,
          edition: ed,
          features: [
            featEntry('combat-inspiration', 'Combat Inspiration', 3, ed, 'Allies can add Bardic Inspiration to weapon damage or AC as a reaction.', true),
            featEntry('extra-attack', 'Extra Attack', 6, ed, 'Attack twice whenever you take the Attack action.', true),
          ],
        },
      ],
    });

    // 3. Cleric
    classes.push({
      id: `cleric-${suf}`,
      name: 'Cleric',
      source: src,
      edition: ed,
      hitDie: 8,
      primaryAbilities: ['wis'],
      savingThrows: ['wis', 'cha'],
      armorProficiencies: ['light', 'medium', 'shields'],
      weaponProficiencies: ['simple'],
      skillChoices: {
        choose: 2,
        from: ['history', 'insight', 'medicine', 'persuasion', 'religion'],
      },
      multiclassProficiencies: { armor: ['light', 'medium', 'shields'], weapons: [], tools: [] },
      subclassTitle: 'Divine Domain',
      subclassLevel: ed === '2024' ? 3 : 1,
      spellcastingAbility: 'wis',
      casterProgression: 'full',
      asiLevels: [4, 8, 12, 16, 19],
      fightingStyleLevels: [],
      expertiseLevels: [],
      cantripProgression: [3, 3, 3, 4, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5],
      spellsKnownProgression: ed === '2024' ? [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22] : undefined,
      preparesSpells: ed === '2024' ? 'table' : 'full',
      features: [
        featEntry('spellcasting', 'Spellcasting', 1, ed, 'Prepare and cast Cleric spells using Wisdom.'),
        featEntry('divine-domain', 'Divine Domain', ed === '2024' ? 3 : 1, ed, 'Choose a Divine Domain.', true),
        featEntry('channel-divinity', 'Channel Divinity', 2, ed, 'Channel divine energy for Turn Undead and domain effects.'),
      ],
      subclasses: [
        {
          id: `cleric-life-${suf}`,
          name: 'Life Domain',
          shortName: 'Life',
          className: 'Cleric',
          classSource: src,
          source: src,
          edition: ed,
          features: [
            featEntry('disciple-of-life', 'Disciple of Life', ed === '2024' ? 3 : 1, ed, 'Healing spells restore an additional 2 + the spell’s level Hit Points.', true),
            featEntry('preserve-life', 'Preserve Life', ed === '2024' ? 3 : 2, ed, 'Use Channel Divinity to restore up to 5 × Cleric level Hit Points among bloodied creatures.', true),
          ],
        },
        {
          id: `cleric-light-${suf}`,
          name: 'Light Domain',
          shortName: 'Light',
          className: 'Cleric',
          classSource: src,
          source: src,
          edition: ed,
          features: [
            featEntry('warding-flare', 'Warding Flare', ed === '2024' ? 3 : 1, ed, 'Impose disadvantage on an attacker within 30 feet as a Reaction.', true),
          ],
        },
      ],
    });

    // 4. Fighter
    classes.push({
      id: `fighter-${suf}`,
      name: 'Fighter',
      source: src,
      edition: ed,
      hitDie: 10,
      primaryAbilities: ['str', 'dex'],
      savingThrows: ['str', 'con'],
      armorProficiencies: ['light', 'medium', 'heavy', 'shields'],
      weaponProficiencies: ['simple', 'martial'],
      skillChoices: {
        choose: 2,
        from: ['acrobatics', 'animal_handling', 'athletics', 'history', 'insight', 'intimidation', 'perception', 'survival'],
      },
      multiclassProficiencies: { armor: ['light', 'medium', 'shields'], weapons: ['simple', 'martial'], tools: [] },
      subclassTitle: ed === '2024' ? 'Fighter Subclass' : 'Martial Archetype',
      subclassLevel: 3,
      casterProgression: 'none',
      asiLevels: [4, 6, 8, 12, 14, 16, 19],
      fightingStyleLevels: [1],
      expertiseLevels: [],
      preparesSpells: 'none',
      features: [
        featEntry('fighting-style', 'Fighting Style', 1, ed, 'Adopt a particular style of fighting as your specialty.'),
        featEntry('second-wind', 'Second Wind', 1, ed, 'Regain 1d10 + Fighter level Hit Points as a Bonus Action.'),
        featEntry('action-surge', 'Action Surge', 2, ed, 'Take one additional action on your turn once per Short or Long Rest.'),
        featEntry('martial-archetype', ed === '2024' ? 'Fighter Subclass' : 'Martial Archetype', 3, ed, 'Choose a Fighter subclass.', true),
        featEntry('extra-attack', 'Extra Attack', 5, ed, 'Attack twice whenever you take the Attack action (three times at level 11, four at level 20).'),
        featEntry('indomitable', 'Indomitable', 9, ed, 'Reroll a failed saving throw once per Long Rest.'),
      ],
      subclasses: [
        {
          id: `fighter-champion-${suf}`,
          name: 'Champion',
          shortName: 'Champion',
          className: 'Fighter',
          classSource: src,
          source: src,
          edition: ed,
          features: [
            featEntry('improved-critical', 'Improved Critical', 3, ed, 'Your attack rolls score a Critical Hit on a roll of 19 or 20.', true),
            featEntry('remarkable-athlete', 'Remarkable Athlete', ed === '2024' ? 3 : 7, ed, ed === '2024' ? 'Advantage on Initiative rolls and Strength (Athletics) checks.' : 'Add half your Proficiency Bonus (rounded up) to any STR, DEX, or CON check you aren’t proficient in, including Initiative.', true),
          ],
        },
        {
          id: `fighter-battle-master-${suf}`,
          name: 'Battle Master',
          shortName: 'Battle Master',
          className: 'Fighter',
          classSource: src,
          source: src,
          edition: ed,
          features: [
            featEntry('combat-superiority', 'Combat Superiority', 3, ed, 'Gain four d8 Superiority Dice and three tactical maneuvers.', true),
          ],
        },
        {
          id: `fighter-eldritch-knight-${suf}`,
          name: 'Eldritch Knight',
          shortName: 'Eldritch Knight',
          className: 'Fighter',
          classSource: src,
          source: src,
          edition: ed,
          spellcastingAbility: 'int',
          casterProgression: 'third',
          features: [
            featEntry('spellcasting-ek', 'Spellcasting', 3, ed, 'Cast Wizard spells using Intelligence.', true),
            featEntry('weapon-bond', ed === '2024' ? 'War Bond' : 'Weapon Bond', 3, ed, 'Bond with up to two weapons; you cannot be disarmed of them and can summon them as a Bonus Action.', true),
          ],
        },
      ],
    });

    // 5. Monk
    classes.push({
      id: `monk-${suf}`,
      name: 'Monk',
      source: src,
      edition: ed,
      hitDie: 8,
      primaryAbilities: ['dex', 'wis'],
      savingThrows: ['str', 'dex'],
      armorProficiencies: [],
      weaponProficiencies: ['simple', 'shortswords'],
      skillChoices: {
        choose: 2,
        from: ['acrobatics', 'athletics', 'history', 'insight', 'religion', 'stealth'],
      },
      multiclassProficiencies: { armor: [], weapons: ['simple', 'shortswords'], tools: [] },
      subclassTitle: ed === '2024' ? 'Monk Subclass' : 'Monastic Tradition',
      subclassLevel: 3,
      casterProgression: 'none',
      asiLevels: [4, 8, 12, 16, 19],
      fightingStyleLevels: [],
      expertiseLevels: [],
      preparesSpells: 'none',
      features: [
        featEntry('unarmored-defense-monk', 'Unarmored Defense', 1, ed, 'While wearing no armor and not wielding a shield, your AC equals 10 + DEX modifier + WIS modifier.'),
        featEntry('martial-arts', 'Martial Arts', 1, ed, 'Use Dexterity for unarmed strikes and monk weapons, roll a Martial Arts die, and make a bonus unarmed strike.'),
        featEntry('unarmored-movement', 'Unarmored Movement', 2, ed, 'Your speed increases by 10 feet while you are not wearing armor or wielding a shield (scales up at levels 6, 10, 14, and 18).'),
        featEntry('monastic-tradition', ed === '2024' ? 'Monk Subclass' : 'Monastic Tradition', 3, ed, 'Choose a Monk subclass.', true),
        featEntry('extra-attack', 'Extra Attack', 5, ed, 'Attack twice whenever you take the Attack action.'),
      ],
      subclasses: [
        {
          id: `monk-open-hand-${suf}`,
          name: ed === '2024' ? 'Warrior of the Open Hand' : 'Way of the Open Hand',
          shortName: 'Open Hand',
          className: 'Monk',
          classSource: src,
          source: src,
          edition: ed,
          features: [
            featEntry('open-hand-technique', 'Open Hand Technique', 3, ed, 'Impose Prone, Push, or Addle effects with Flurry of Blows.', true),
          ],
        },
      ],
    });

    // 6. Paladin
    classes.push({
      id: `paladin-${suf}`,
      name: 'Paladin',
      source: src,
      edition: ed,
      hitDie: 10,
      primaryAbilities: ['str', 'cha'],
      savingThrows: ['wis', 'cha'],
      armorProficiencies: ['light', 'medium', 'heavy', 'shields'],
      weaponProficiencies: ['simple', 'martial'],
      skillChoices: {
        choose: 2,
        from: ['athletics', 'insight', 'intimidation', 'medicine', 'persuasion', 'religion'],
      },
      multiclassProficiencies: { armor: ['light', 'medium', 'shields'], weapons: ['simple', 'martial'], tools: [] },
      subclassTitle: 'Sacred Oath',
      subclassLevel: 3,
      spellcastingAbility: 'cha',
      casterProgression: 'half',
      asiLevels: [4, 8, 12, 16, 19],
      fightingStyleLevels: [2],
      expertiseLevels: [],
      spellsKnownProgression: ed === '2024' ? [2, 3, 4, 5, 6, 6, 7, 7, 9, 9, 10, 10, 11, 11, 12, 12, 14, 14, 15, 15] : undefined,
      preparesSpells: ed === '2024' ? 'table' : 'half',
      features: [
        featEntry('lay-on-hands', 'Lay on Hands', 1, ed, 'Restore a pool of Hit Points equal to 5 × your Paladin level.'),
        featEntry('spellcasting', 'Spellcasting', ed === '2024' ? 1 : 2, ed, 'Prepare and cast Paladin spells using Charisma.'),
        featEntry('fighting-style', 'Fighting Style', 2, ed, 'Adopt a Fighting Style specialty.'),
        featEntry('divine-smite', ed === '2024' ? 'Paladin’s Smite' : 'Divine Smite', 2, ed, 'Expend a spell slot to deal extra radiant damage on a melee hit.'),
        featEntry('sacred-oath', 'Sacred Oath', 3, ed, 'Swear a Sacred Oath.', true),
        featEntry('extra-attack', 'Extra Attack', 5, ed, 'Attack twice whenever you take the Attack action.'),
        featEntry('aura-of-protection', 'Aura of Protection', 6, ed, 'You and allies within 10 feet add your Charisma modifier (minimum +1) to all saving throws.'),
      ],
      subclasses: [
        {
          id: `paladin-devotion-${suf}`,
          name: 'Oath of Devotion',
          shortName: 'Devotion',
          className: 'Paladin',
          classSource: src,
          source: src,
          edition: ed,
          features: [
            featEntry('sacred-weapon', 'Sacred Weapon', 3, ed, 'Add your Charisma modifier to attack rolls with one weapon for 1 minute (10 minutes in 2024).', true),
          ],
        },
      ],
    });

    // 7. Ranger
    classes.push({
      id: `ranger-${suf}`,
      name: 'Ranger',
      source: src,
      edition: ed,
      hitDie: 10,
      primaryAbilities: ['dex', 'wis'],
      savingThrows: ['str', 'dex'],
      armorProficiencies: ['light', 'medium', 'shields'],
      weaponProficiencies: ['simple', 'martial'],
      skillChoices: {
        choose: 3,
        from: ['animal_handling', 'athletics', 'insight', 'investigation', 'nature', 'perception', 'stealth', 'survival'],
      },
      multiclassProficiencies: {
        armor: ['light', 'medium', 'shields'],
        weapons: ['simple', 'martial'],
        tools: [],
        skills: { choose: 1, from: ['animal_handling', 'athletics', 'insight', 'investigation', 'nature', 'perception', 'stealth', 'survival'] },
      },
      subclassTitle: ed === '2024' ? 'Ranger Subclass' : 'Ranger Archetype',
      subclassLevel: 3,
      spellcastingAbility: 'wis',
      casterProgression: 'half',
      asiLevels: [4, 8, 12, 16, 19],
      fightingStyleLevels: [2],
      expertiseLevels: ed === '2024' ? [{ level: 1, count: 1 }, { level: 9, count: 2 }] : [],
      spellsKnownProgression: ed === '2024'
        ? [2, 3, 4, 5, 6, 6, 7, 7, 9, 9, 10, 10, 11, 11, 12, 12, 14, 14, 15, 15]
        : [0, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11],
      preparesSpells: ed === '2024' ? 'table' : 'known',
      features: [
        featEntry('spellcasting', 'Spellcasting', ed === '2024' ? 1 : 2, ed, 'Cast Ranger spells using Wisdom.'),
        featEntry('fighting-style', 'Fighting Style', 2, ed, 'Adopt a Fighting Style specialty.'),
        featEntry('ranger-archetype', ed === '2024' ? 'Ranger Subclass' : 'Ranger Archetype', 3, ed, 'Choose a Ranger subclass.', true),
        featEntry('extra-attack', 'Extra Attack', 5, ed, 'Attack twice whenever you take the Attack action.'),
      ],
      subclasses: [
        {
          id: `ranger-hunter-${suf}`,
          name: 'Hunter',
          shortName: 'Hunter',
          className: 'Ranger',
          classSource: src,
          source: src,
          edition: ed,
          features: [
            featEntry('hunters-prey', 'Hunter’s Prey', 3, ed, 'Choose Colossus Slayer (+1d8 damage to injured targets) or Horde Breaker.', true),
          ],
        },
      ],
    });

    // 8. Rogue
    classes.push({
      id: `rogue-${suf}`,
      name: 'Rogue',
      source: src,
      edition: ed,
      hitDie: 8,
      primaryAbilities: ['dex'],
      savingThrows: ['dex', 'int'],
      armorProficiencies: ['light'],
      weaponProficiencies: ['simple', 'finesse/light martial'],
      skillChoices: {
        choose: 4,
        from: ['acrobatics', 'athletics', 'deception', 'insight', 'intimidation', 'investigation', 'perception', 'performance', 'persuasion', 'sleight_of_hand', 'stealth'],
      },
      multiclassProficiencies: {
        armor: ['light'],
        weapons: [],
        tools: ["thieves' tools"],
        skills: { choose: 1, from: ['acrobatics', 'athletics', 'deception', 'insight', 'intimidation', 'investigation', 'perception', 'performance', 'persuasion', 'sleight_of_hand', 'stealth'] },
      },
      subclassTitle: ed === '2024' ? 'Rogue Subclass' : 'Roguish Archetype',
      subclassLevel: 3,
      casterProgression: 'none',
      asiLevels: [4, 8, 10, 12, 16, 19],
      fightingStyleLevels: [],
      expertiseLevels: [{ level: 1, count: 2 }, { level: 6, count: 2 }],
      preparesSpells: 'none',
      features: [
        featEntry('expertise', 'Expertise', 1, ed, 'Double your Proficiency Bonus for two chosen skill proficiencies (and two more at level 6).'),
        featEntry('sneak-attack', 'Sneak Attack', 1, ed, 'Once per turn deal extra d6 damage when you have Advantage or an ally within 5 feet of the target.'),
        featEntry('cunning-action', 'Cunning Action', 2, ed, 'Take Dash, Disengage, or Hide as a Bonus Action.'),
        featEntry('roguish-archetype', ed === '2024' ? 'Rogue Subclass' : 'Roguish Archetype', 3, ed, 'Choose a Rogue subclass.', true),
        featEntry('uncanny-dodge', 'Uncanny Dodge', 5, ed, 'Halve the damage of an attack that hits you as a Reaction.'),
        featEntry('evasion', 'Evasion', 7, ed, 'Take no damage on a successful Dexterity save and half on a failure.'),
      ],
      subclasses: [
        {
          id: `rogue-thief-${suf}`,
          name: 'Thief',
          shortName: 'Thief',
          className: 'Rogue',
          classSource: src,
          source: src,
          edition: ed,
          features: [
            featEntry('fast-hands', 'Fast Hands', 3, ed, 'Use Cunning Action for Sleight of Hand or Utilize an object.', true),
          ],
        },
        {
          id: `rogue-arcane-trickster-${suf}`,
          name: 'Arcane Trickster',
          shortName: 'Arcane Trickster',
          className: 'Rogue',
          classSource: src,
          source: src,
          edition: ed,
          spellcastingAbility: 'int',
          casterProgression: 'third',
          features: [
            featEntry('spellcasting-at', 'Spellcasting', 3, ed, 'Cast Wizard spells using Intelligence.', true),
          ],
        },
      ],
    });

    // 9. Sorcerer
    classes.push({
      id: `sorcerer-${suf}`,
      name: 'Sorcerer',
      source: src,
      edition: ed,
      hitDie: 6,
      primaryAbilities: ['cha'],
      savingThrows: ['con', 'cha'],
      armorProficiencies: [],
      weaponProficiencies: ['simple'],
      skillChoices: {
        choose: 2,
        from: ['arcana', 'deception', 'insight', 'intimidation', 'persuasion', 'religion'],
      },
      multiclassProficiencies: { armor: [], weapons: [], tools: [] },
      subclassTitle: ed === '2024' ? 'Sorcerer Subclass' : 'Sorcerous Origin',
      subclassLevel: ed === '2024' ? 3 : 1,
      spellcastingAbility: 'cha',
      casterProgression: 'full',
      asiLevels: [4, 8, 12, 16, 19],
      fightingStyleLevels: [],
      expertiseLevels: [],
      cantripProgression: [4, 4, 4, 5, 5, 5, 5, 5, 5, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6],
      spellsKnownProgression: ed === '2024'
        ? [2, 4, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22]
        : [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 12, 13, 13, 14, 14, 15, 15, 15, 15],
      preparesSpells: ed === '2024' ? 'table' : 'known',
      features: [
        featEntry('spellcasting', 'Spellcasting', 1, ed, 'Cast Sorcerer spells using Charisma.'),
        featEntry('font-of-magic', 'Font of Magic', 2, ed, 'Tap into a wellspring of Sorcery Points equal to your Sorcerer level.'),
        featEntry('metamagic', 'Metamagic', ed === '2024' ? 2 : 3, ed, 'Twist your spells with Metamagic options.'),
      ],
      subclasses: [
        {
          id: `sorcerer-draconic-${suf}`,
          name: ed === '2024' ? 'Draconic Sorcery' : 'Draconic Bloodline',
          shortName: 'Draconic',
          className: 'Sorcerer',
          classSource: src,
          source: src,
          edition: ed,
          features: [
            featEntry(
              'draconic-resilience',
              'Draconic Resilience',
              ed === '2024' ? 3 : 1,
              ed,
              ed === '2024'
                ? 'Your Hit Point maximum increases by 1 per Sorcerer level, and while unarmored your base AC equals 10 + DEX modifier + CHA modifier.'
                : 'Your Hit Point maximum increases by 1 per Sorcerer level, and while unarmored your AC equals 13 + DEX modifier.',
              true
            ),
          ],
        },
      ],
    });

    // 10. Warlock
    classes.push({
      id: `warlock-${suf}`,
      name: 'Warlock',
      source: src,
      edition: ed,
      hitDie: 8,
      primaryAbilities: ['cha'],
      savingThrows: ['wis', 'cha'],
      armorProficiencies: ['light'],
      weaponProficiencies: ['simple'],
      skillChoices: {
        choose: 2,
        from: ['arcana', 'deception', 'history', 'intimidation', 'investigation', 'nature', 'religion'],
      },
      multiclassProficiencies: { armor: ['light'], weapons: ['simple'], tools: [] },
      subclassTitle: ed === '2024' ? 'Warlock Subclass' : 'Otherworldly Patron',
      subclassLevel: ed === '2024' ? 3 : 1,
      spellcastingAbility: 'cha',
      casterProgression: 'pact',
      asiLevels: [4, 8, 12, 16, 19],
      fightingStyleLevels: [],
      expertiseLevels: [],
      cantripProgression: [2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
      spellsKnownProgression: [2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15],
      preparesSpells: ed === '2024' ? 'table' : 'known',
      features: [
        featEntry('pact-magic', 'Pact Magic', 1, ed, 'Cast Warlock spells using Charisma. Pact Magic spell slots recharge on a Short Rest.'),
        featEntry('eldritch-invocations', 'Eldritch Invocations', ed === '2024' ? 1 : 2, ed, 'Unearth forbidden eldritch abilities.'),
      ],
      subclasses: [
        {
          id: `warlock-fiend-${suf}`,
          name: ed === '2024' ? 'Fiend Patron' : 'The Fiend',
          shortName: 'Fiend',
          className: 'Warlock',
          classSource: src,
          source: src,
          edition: ed,
          features: [
            featEntry('dark-ones-blessing', 'Dark One’s Blessing', ed === '2024' ? 3 : 1, ed, 'Gain CHA mod + Warlock level Temporary Hit Points when a hostile creature dies.', true),
          ],
        },
      ],
    });

    // 11. Wizard
    classes.push({
      id: `wizard-${suf}`,
      name: 'Wizard',
      source: src,
      edition: ed,
      hitDie: 6,
      primaryAbilities: ['int'],
      savingThrows: ['int', 'wis'],
      armorProficiencies: [],
      weaponProficiencies: ['simple'],
      skillChoices: {
        choose: 2,
        from: ['arcana', 'history', 'insight', 'investigation', 'medicine', 'religion'],
      },
      multiclassProficiencies: { armor: [], weapons: [], tools: [] },
      subclassTitle: ed === '2024' ? 'Wizard Subclass' : 'Arcane Tradition',
      subclassLevel: ed === '2024' ? 3 : 2,
      spellcastingAbility: 'int',
      casterProgression: 'full',
      asiLevels: [4, 8, 12, 16, 19],
      fightingStyleLevels: [],
      expertiseLevels: [],
      cantripProgression: [3, 3, 3, 4, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5],
      spellsKnownProgression: ed === '2024' ? [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22] : undefined,
      preparesSpells: ed === '2024' ? 'table' : 'full',
      features: [
        featEntry('spellcasting', 'Spellcasting', 1, ed, 'Prepare and cast Wizard spells from your spellbook using Intelligence.'),
        featEntry('arcane-recovery', 'Arcane Recovery', 1, ed, 'Once per day after a Short Rest, recover spell slots with combined level up to half your Wizard level (rounded up).'),
        featEntry('arcane-tradition', ed === '2024' ? 'Wizard Subclass' : 'Arcane Tradition', ed === '2024' ? 3 : 2, ed, 'Choose a Wizard subclass.', true),
      ],
      subclasses: [
        {
          id: `wizard-evocation-${suf}`,
          name: ed === '2024' ? 'Evoker' : 'School of Evocation',
          shortName: 'Evocation',
          className: 'Wizard',
          classSource: src,
          source: src,
          edition: ed,
          features: [
            featEntry('sculpt-spells', 'Sculpt Spells', ed === '2024' ? 3 : 2, ed, 'Protect allies from the areas of your Evocation spells.', true),
          ],
        },
        {
          id: `wizard-abjuration-${suf}`,
          name: ed === '2024' ? 'Abjurer' : 'School of Abjuration',
          shortName: 'Abjuration',
          className: 'Wizard',
          classSource: src,
          source: src,
          edition: ed,
          features: [
            featEntry('arcane-ward', 'Arcane Ward', ed === '2024' ? 3 : 2, ed, 'Create a protective ward with HP equal to 2 × Wizard level + INT modifier.', true),
          ],
        },
      ],
    });
  }

  return classes;
}

function buildBackgrounds(): CompendiumBackground[] {
  return [
    // 2014 PHB Backgrounds
    {
      id: 'acolyte-phb',
      name: 'Acolyte',
      source: 'PHB',
      edition: '2014',
      skillProficiencies: ['insight', 'religion'],
      toolProficiencies: [],
      featureName: 'Shelter of the Faithful',
      description: 'You have spent your life in the service of a temple to a specific god or pantheon.',
    },
    {
      id: 'criminal-phb',
      name: 'Criminal',
      source: 'PHB',
      edition: '2014',
      skillProficiencies: ['deception', 'stealth'],
      toolProficiencies: ["thieves' tools", 'gaming set'],
      featureName: 'Criminal Contact',
      description: 'You are an experienced criminal with a history of breaking the law and reliable underworld contacts.',
    },
    {
      id: 'folk-hero-phb',
      name: 'Folk Hero',
      source: 'PHB',
      edition: '2014',
      skillProficiencies: ['animal_handling', 'survival'],
      toolProficiencies: ["artisan's tools", 'vehicles (land)'],
      featureName: 'Rustic Hospitality',
      description: 'You come from a humble social rank, yet common folk regard you as a champion.',
    },
    {
      id: 'noble-phb',
      name: 'Noble',
      source: 'PHB',
      edition: '2014',
      skillProficiencies: ['history', 'persuasion'],
      toolProficiencies: ['gaming set'],
      featureName: 'Position of Privilege',
      description: 'You understand wealth, power, and privilege, carrying a noble title.',
    },
    {
      id: 'sage-phb',
      name: 'Sage',
      source: 'PHB',
      edition: '2014',
      skillProficiencies: ['arcana', 'history'],
      toolProficiencies: [],
      featureName: 'Researcher',
      description: 'You spent years learning the lore of the multiverse.',
    },
    {
      id: 'soldier-phb',
      name: 'Soldier',
      source: 'PHB',
      edition: '2014',
      skillProficiencies: ['athletics', 'intimidation'],
      toolProficiencies: ['gaming set', 'vehicles (land)'],
      featureName: 'Military Rank',
      description: 'War has been your life for as long as you care to remember.',
    },

    // 2024 XPHB Backgrounds (with abilityOptions + Origin Feat)
    {
      id: 'acolyte-xphb',
      name: 'Acolyte',
      source: 'XPHB',
      edition: '2024',
      skillProficiencies: ['insight', 'religion'],
      toolProficiencies: ["calligrapher's supplies"],
      abilityOptions: ['int', 'wis', 'cha'],
      originFeat: 'Magic Initiate',
      description: 'Devoted to temple service. Grants Magic Initiate (Cleric) Origin Feat and ability bonuses from INT, WIS, CHA.',
    },
    {
      id: 'criminal-xphb',
      name: 'Criminal',
      source: 'XPHB',
      edition: '2024',
      skillProficiencies: ['sleight_of_hand', 'stealth'],
      toolProficiencies: ["thieves' tools"],
      abilityOptions: ['dex', 'con', 'int'],
      originFeat: 'Alert',
      description: 'Ekings out a living in dark alleyways. Grants the Alert Origin Feat and ability bonuses from DEX, CON, INT.',
    },
    {
      id: 'farmer-xphb',
      name: 'Farmer',
      source: 'XPHB',
      edition: '2024',
      skillProficiencies: ['animal_handling', 'nature'],
      toolProficiencies: ["carpenter's tools"],
      abilityOptions: ['str', 'con', 'wis'],
      originFeat: 'Tough',
      description: 'Grew up working the land. Grants the Tough Origin Feat (+2 HP per level) and ability bonuses from STR, CON, WIS.',
    },
    {
      id: 'guard-xphb',
      name: 'Guard',
      source: 'XPHB',
      edition: '2024',
      skillProficiencies: ['athletics', 'perception'],
      toolProficiencies: ['gaming set'],
      abilityOptions: ['str', 'int', 'wis'],
      originFeat: 'Alert',
      description: 'Trained to stand watch. Grants the Alert Origin Feat and ability bonuses from STR, INT, WIS.',
    },
    {
      id: 'noble-xphb',
      name: 'Noble',
      source: 'XPHB',
      edition: '2024',
      skillProficiencies: ['history', 'persuasion'],
      toolProficiencies: ['gaming set'],
      abilityOptions: ['str', 'int', 'cha'],
      originFeat: 'Skilled',
      description: 'Raised in a castle with refined manners. Grants the Skilled Origin Feat and ability bonuses from STR, INT, CHA.',
    },
    {
      id: 'sage-xphb',
      name: 'Sage',
      source: 'XPHB',
      edition: '2024',
      skillProficiencies: ['arcana', 'history'],
      toolProficiencies: ["calligrapher's supplies"],
      abilityOptions: ['con', 'int', 'wis'],
      originFeat: 'Magic Initiate',
      description: 'Dedicated to scholarly pursuits. Grants Magic Initiate (Wizard) Origin Feat and ability bonuses from CON, INT, WIS.',
    },
    {
      id: 'soldier-xphb',
      name: 'Soldier',
      source: 'XPHB',
      edition: '2024',
      skillProficiencies: ['athletics', 'intimidation'],
      toolProficiencies: ['gaming set'],
      abilityOptions: ['str', 'dex', 'con'],
      originFeat: 'Savage Attacker',
      description: 'Trained for war from youth. Grants the Savage Attacker Origin Feat and ability bonuses from STR, DEX, CON.',
    },
    {
      id: 'wayfarer-xphb',
      name: 'Wayfarer',
      source: 'XPHB',
      edition: '2024',
      skillProficiencies: ['insight', 'stealth'],
      toolProficiencies: ["thieves' tools"],
      abilityOptions: ['dex', 'wis', 'cha'],
      originFeat: 'Lucky',
      description: 'Survived on the streets through grit and fortune. Grants the Lucky Origin Feat and ability bonuses from DEX, WIS, CHA.',
    },
  ];
}

function buildFeats(): CompendiumFeat[] {
  const feats: CompendiumFeat[] = [];
  for (const ed of ['2014', '2024'] as Ruleset[]) {
    const src = ed === '2024' ? 'XPHB' : 'PHB';
    const suf = src.toLowerCase();

    feats.push(
      {
        id: `tough-${suf}`,
        name: 'Tough',
        source: src,
        edition: ed,
        category: ed === '2024' ? 'O' : undefined,
        description: 'Your Hit Point maximum increases by an amount equal to twice your character level when you gain this feat, and by +2 Hit Points every time you gain a level thereafter.',
      },
      {
        id: `alert-${suf}`,
        name: 'Alert',
        source: src,
        edition: ed,
        category: ed === '2024' ? 'O' : undefined,
        description:
          ed === '2024'
            ? 'Add your Proficiency Bonus to Initiative rolls, and you can swap your Initiative with a willing ally.'
            : 'Gain a +5 bonus to Initiative, you cannot be surprised while conscious, and unseen attackers do not gain advantage on attacks against you.',
      },
      {
        id: `lucky-${suf}`,
        name: 'Lucky',
        source: src,
        edition: ed,
        category: ed === '2024' ? 'O' : undefined,
        description: 'Gain Luck Points to grant yourself Advantage on d20 Tests or impose Disadvantage on an attack roll against you.',
      },
      {
        id: `savage-attacker-${suf}`,
        name: 'Savage Attacker',
        source: src,
        edition: ed,
        category: ed === '2024' ? 'O' : undefined,
        description: 'Once per turn when you hit a target with a weapon, roll the weapon’s damage dice twice and use either roll.',
      },
      {
        id: `magic-initiate-${suf}`,
        name: 'Magic Initiate',
        source: src,
        edition: ed,
        category: ed === '2024' ? 'O' : undefined,
        description: 'Learn two cantrips and one 1st-level spell from Cleric, Druid, or Wizard.',
      },
      {
        id: `skilled-${suf}`,
        name: 'Skilled',
        source: src,
        edition: ed,
        category: ed === '2024' ? 'O' : undefined,
        description: 'Gain proficiency in any combination of three skills or tools of your choice.',
      },
      {
        id: `war-caster-${suf}`,
        name: 'War Caster',
        source: src,
        edition: ed,
        category: ed === '2024' ? 'G' : undefined,
        prerequisite: 'Spellcasting',
        abilityBonuses: ed === '2024' ? [{ choose: { from: ['int', 'wis', 'cha'], count: 1, amount: 1 } }] : undefined,
        description: 'Advantage on CON saving throws to maintain Concentration; perform somatic components with hands full; cast a spell as an Opportunity Attack.',
      },
      {
        id: `resilient-${suf}`,
        name: 'Resilient',
        source: src,
        edition: ed,
        category: ed === '2024' ? 'G' : undefined,
        abilityBonuses: [{ choose: { from: ['str', 'dex', 'con', 'int', 'wis', 'cha'], count: 1, amount: 1 } }],
        description: 'Increase one chosen ability score by 1 and gain proficiency in saving throws using that ability.',
      },
      {
        id: `great-weapon-master-${suf}`,
        name: 'Great Weapon Master',
        source: src,
        edition: ed,
        category: ed === '2024' ? 'G' : undefined,
        prerequisite: ed === '2024' ? 'Level 4; STR 13+' : undefined,
        abilityBonuses: ed === '2024' ? [{ fixed: { str: 1 } }] : undefined,
        description:
          ed === '2024'
            ? '+1 STR. Add your Proficiency Bonus to damage rolls with Heavy weapons during your Attack action, plus Hew bonus attack on crit or kill.'
            : 'Make a bonus melee attack on a crit or kill; optionally take -5 to hit with a heavy weapon for +10 damage.',
      },
      {
        id: `sharpshooter-${suf}`,
        name: 'Sharpshooter',
        source: src,
        edition: ed,
        category: ed === '2024' ? 'G' : undefined,
        prerequisite: ed === '2024' ? 'Level 4; DEX 13+' : undefined,
        abilityBonuses: ed === '2024' ? [{ fixed: { dex: 1 } }] : undefined,
        description:
          ed === '2024'
            ? '+1 DEX. Ignore Half and Three-Quarters Cover, no disadvantage at long range or in melee with ranged weapons.'
            : 'Ignore cover and long-range disadvantage; optionally take -5 to hit with a ranged weapon for +10 damage.',
      },
      {
        id: `sentinel-${suf}`,
        name: 'Sentinel',
        source: src,
        edition: ed,
        category: ed === '2024' ? 'G' : undefined,
        abilityBonuses: ed === '2024' ? [{ choose: { from: ['str', 'dex'], count: 1, amount: 1 } }] : undefined,
        description: 'Opportunity attacks reduce target speed to 0; punish foes who Disengage or attack allies.',
      },
      {
        id: `observant-${suf}`,
        name: 'Observant',
        source: src,
        edition: ed,
        category: ed === '2024' ? 'G' : undefined,
        abilityBonuses: [{ choose: { from: ['int', 'wis'], count: 1, amount: 1 } }],
        description: ed === '2024' ? '+1 INT or WIS; gain Proficiency or Expertise in Insight, Investigation, or Perception.' : '+1 INT or WIS; +5 bonus to Passive Perception and Passive Investigation.',
      }
    );
  }
  return feats;
}

function buildOptionalFeatures(): CompendiumOptionalFeature[] {
  const opts: CompendiumOptionalFeature[] = [];
  for (const ed of ['2014', '2024'] as Ruleset[]) {
    const src = ed === '2024' ? 'XPHB' : 'PHB';
    const suf = src.toLowerCase();

    opts.push(
      {
        id: `defense-${suf}`,
        name: 'Defense',
        source: src,
        edition: ed,
        featureTypes: ['FS:F', 'FS:P', 'FS:R'],
        description: 'While you are wearing Light, Medium, or Heavy armor, you gain a +1 bonus to Armor Class.',
      },
      {
        id: `archery-${suf}`,
        name: 'Archery',
        source: src,
        edition: ed,
        featureTypes: ['FS:F', 'FS:R'],
        description: 'You gain a +2 bonus to attack rolls you make with ranged weapons.',
      },
      {
        id: `dueling-${suf}`,
        name: 'Dueling',
        source: src,
        edition: ed,
        featureTypes: ['FS:F', 'FS:P', 'FS:R'],
        description: 'When wielding a melee weapon in one hand and no other weapons, gain a +2 bonus to damage rolls with that weapon.',
      },
      {
        id: `great-weapon-fighting-${suf}`,
        name: 'Great Weapon Fighting',
        source: src,
        edition: ed,
        featureTypes: ['FS:F', 'FS:P'],
        description:
          ed === '2024'
            ? 'When rolling damage for a Two-Handed or Versatile melee weapon held in two hands, treat any 1 or 2 on a damage die as a 3.'
            : 'Reroll 1s and 2s on damage dice for Two-Handed or Versatile melee weapons held in two hands.',
      },
      {
        id: `two-weapon-fighting-${suf}`,
        name: 'Two-Weapon Fighting',
        source: src,
        edition: ed,
        featureTypes: ['FS:F', 'FS:R'],
        description: 'Add your ability modifier to the damage of the extra attack made with Light weapons.',
      },
      {
        id: `protection-${suf}`,
        name: 'Protection',
        source: src,
        edition: ed,
        featureTypes: ['FS:F', 'FS:P'],
        description: 'When a creature you can see attacks an ally within 5 feet, use your Reaction with a shield to impose Disadvantage.',
      },
      {
        id: `blind-fighting-${suf}`,
        name: 'Blind Fighting',
        source: src,
        edition: ed,
        featureTypes: ['FS:F', 'FS:P', 'FS:R'],
        description: 'You have Blindsight with a range of 10 feet.',
      },
      {
        id: `armor-of-shadows-${suf}`,
        name: 'Armor of Shadows',
        source: src,
        edition: ed,
        featureTypes: ['EI'],
        description: 'You can cast Mage Armor on yourself without expending a spell slot (base AC 13 + DEX modifier while unarmored).',
      },
      {
        id: `agonizing-blast-${suf}`,
        name: 'Agonizing Blast',
        source: src,
        edition: ed,
        featureTypes: ['EI'],
        description: 'Add your Charisma modifier to the damage you deal with Eldritch Blast (or a chosen damaging Warlock cantrip in 2024).',
      },
      {
        id: `devils-sight-${suf}`,
        name: "Devil's Sight",
        source: src,
        edition: ed,
        featureTypes: ['EI'],
        description: 'You can see normally in Dim Light and Darkness—both magical and nonmagical—to a distance of 120 feet.',
      }
    );
  }
  return opts;
}

function buildSpells(): CompendiumSpell[] {
  const baseSpells: Array<Omit<CompendiumSpell, 'id' | 'source' | 'edition'>> = [
    // Cantrips (Level 0)
    { name: 'Fire Bolt', level: 0, school: 'Evocation', castingTime: '1 action', range: '120 feet', components: 'V, S', duration: 'Instantaneous', concentration: false, ritual: false, classes: ['sorcerer', 'wizard'], description: 'Hurl a mote of fire dealing 1d10 fire damage (scales at levels 5, 11, 17).' },
    { name: 'Eldritch Blast', level: 0, school: 'Evocation', castingTime: '1 action', range: '120 feet', components: 'V, S', duration: 'Instantaneous', concentration: false, ritual: false, classes: ['warlock'], description: 'A beam of crackling energy deals 1d10 force damage (multiple beams at higher levels).' },
    { name: 'Sacred Flame', level: 0, school: 'Evocation', castingTime: '1 action', range: '60 feet', components: 'V, S', duration: 'Instantaneous', concentration: false, ritual: false, classes: ['cleric'], description: 'Flame-like radiance descends on a creature; DEX save or take 1d8 radiant damage.' },
    { name: 'Guidance', level: 0, school: 'Divination', castingTime: '1 action', range: 'Touch', components: 'V, S', duration: 'Concentration, up to 1 minute', concentration: true, ritual: false, classes: ['cleric', 'druid'], description: 'Add 1d4 to one ability check.' },
    { name: 'Vicious Mockery', level: 0, school: 'Enchantment', castingTime: '1 action', range: '60 feet', components: 'V', duration: 'Instantaneous', concentration: false, ritual: false, classes: ['bard'], description: 'WIS save or take psychic damage and have disadvantage on the next attack roll.' },
    { name: 'Mage Hand', level: 0, school: 'Conjuration', castingTime: '1 action', range: '30 feet', components: 'V, S', duration: '1 minute', concentration: false, ritual: false, classes: ['bard', 'sorcerer', 'warlock', 'wizard'], description: 'A spectral, floating hand manipulates objects at range.' },
    { name: 'Prestidigitation', level: 0, school: 'Transmutation', castingTime: '1 action', range: '10 feet', components: 'V, S', duration: '1 hour', concentration: false, ritual: false, classes: ['bard', 'sorcerer', 'warlock', 'wizard'], description: 'Perform minor magical tricks and sensory effects.' },
    { name: 'Minor Illusion', level: 0, school: 'Illusion', castingTime: '1 action', range: '30 feet', components: 'S, M', duration: '1 minute', concentration: false, ritual: false, classes: ['bard', 'sorcerer', 'warlock', 'wizard'], description: 'Create a sound or an image of an object within range.' },
    { name: 'Ray of Frost', level: 0, school: 'Evocation', castingTime: '1 action', range: '60 feet', components: 'V, S', duration: 'Instantaneous', concentration: false, ritual: false, classes: ['sorcerer', 'wizard'], description: 'Deal 1d8 cold damage and reduce target speed by 10 feet.' },
    { name: 'Thaumaturgy', level: 0, school: 'Transmutation', castingTime: '1 action', range: '30 feet', components: 'V', duration: '1 minute', concentration: false, ritual: false, classes: ['cleric'], description: 'Manifest a minor wonder or sign of supernatural power.' },

    // Level 1
    { name: 'Shield', level: 1, school: 'Abjuration', castingTime: '1 reaction', range: 'Self', components: 'V, S', duration: '1 round', concentration: false, ritual: false, classes: ['sorcerer', 'wizard'], description: 'Gain +5 bonus to AC until the start of your next turn, including against the triggering attack.' },
    { name: 'Magic Missile', level: 1, school: 'Evocation', castingTime: '1 action', range: '120 feet', components: 'V, S', duration: 'Instantaneous', concentration: false, ritual: false, classes: ['sorcerer', 'wizard'], description: 'Create three glowing darts of force that automatically hit for 1d4 + 1 each.' },
    { name: 'Mage Armor', level: 1, school: 'Abjuration', castingTime: '1 action', range: 'Touch', components: 'V, S, M', duration: '8 hours', concentration: false, ritual: false, classes: ['sorcerer', 'wizard'], description: 'Unarmored target’s base AC becomes 13 + DEX modifier.' },
    { name: 'Bless', level: 1, school: 'Enchantment', castingTime: '1 action', range: '30 feet', components: 'V, S, M', duration: 'Concentration, up to 1 minute', concentration: true, ritual: false, classes: ['cleric', 'paladin'], description: 'Up to three creatures add 1d4 to attack rolls and saving throws.' },
    { name: 'Healing Word', level: 1, school: 'Evocation', castingTime: '1 bonus action', range: '60 feet', components: 'V', duration: 'Instantaneous', concentration: false, ritual: false, classes: ['bard', 'cleric', 'druid'], description: 'Restore Hit Points to a creature you can see within range.' },
    { name: 'Cure Wounds', level: 1, school: 'Evocation', castingTime: '1 action', range: 'Touch', components: 'V, S', duration: 'Instantaneous', concentration: false, ritual: false, classes: ['bard', 'cleric', 'druid', 'paladin', 'ranger'], description: 'Restore Hit Points to a creature you touch.' },
    { name: 'Guiding Bolt', level: 1, school: 'Evocation', castingTime: '1 action', range: '120 feet', components: 'V, S', duration: '1 round', concentration: false, ritual: false, classes: ['cleric'], description: 'Deal 4d6 radiant damage; the next attack roll against the target has Advantage.' },
    { name: "Hunter's Mark", level: 1, school: 'Divination', castingTime: '1 bonus action', range: '90 feet', components: 'V', duration: 'Concentration, up to 1 hour', concentration: true, ritual: false, classes: ['ranger'], description: 'Deal an extra 1d6 damage whenever you hit the marked creature with an attack.' },
    { name: 'Hex', level: 1, school: 'Enchantment', castingTime: '1 bonus action', range: '90 feet', components: 'V, S, M', duration: 'Concentration, up to 1 hour', concentration: true, ritual: false, classes: ['warlock'], description: 'Deal an extra 1d6 necrotic damage on hits and impose disadvantage on checks with one chosen ability.' },
    { name: 'Faerie Fire', level: 1, school: 'Evocation', castingTime: '1 action', range: '60 feet', components: 'V', duration: 'Concentration, up to 1 minute', concentration: true, ritual: false, classes: ['bard', 'druid'], description: 'Outline creatures in light; attacks against affected targets have Advantage.' },
    { name: 'Detect Magic', level: 1, school: 'Divination', castingTime: '1 action', range: 'Self', components: 'V, S', duration: 'Concentration, up to 10 minutes', concentration: true, ritual: true, classes: ['bard', 'cleric', 'druid', 'paladin', 'ranger', 'sorcerer', 'wizard'], description: 'Sense the presence of magic within 30 feet.' },
    { name: 'Goodberry', level: 1, school: 'Conjuration', castingTime: '1 action', range: 'Touch', components: 'V, S, M', duration: '24 hours', concentration: false, ritual: false, classes: ['druid', 'ranger'], description: 'Conjure up to ten berries that each restore 1 HP and provide nourishment.' },
    { name: 'Armor of Agathys', level: 1, school: 'Abjuration', castingTime: '1 action', range: 'Self', components: 'V, S, M', duration: '1 hour', concentration: false, ritual: false, classes: ['warlock'], description: 'Gain 5 Temporary HP; melee attackers take 5 cold damage while the temp HP lasts.' },
    { name: 'Divine Smite', level: 1, school: 'Evocation', castingTime: '1 bonus action', range: 'Self', components: 'V', duration: 'Instantaneous', concentration: false, ritual: false, classes: ['paladin'], description: 'Deal an extra 2d8 radiant damage immediately after hitting with a melee attack.' },

    // Level 2
    { name: 'Misty Step', level: 2, school: 'Conjuration', castingTime: '1 bonus action', range: 'Self', components: 'V', duration: 'Instantaneous', concentration: false, ritual: false, classes: ['sorcerer', 'warlock', 'wizard'], description: 'Teleport up to 30 feet to an unoccupied space you can see.' },
    { name: 'Invisibility', level: 2, school: 'Illusion', castingTime: '1 action', range: 'Touch', components: 'V, S, M', duration: 'Concentration, up to 1 hour', concentration: true, ritual: false, classes: ['bard', 'sorcerer', 'warlock', 'wizard'], description: 'A creature you touch becomes Invisible until it attacks or casts a spell.' },
    { name: 'Spiritual Weapon', level: 2, school: 'Evocation', castingTime: '1 bonus action', range: '60 feet', components: 'V, S', duration: '1 minute', concentration: false, ritual: false, classes: ['cleric'], description: 'Create a floating spectral weapon that attacks for 1d8 + spellcasting modifier force damage.' },
    { name: 'Hold Person', level: 2, school: 'Enchantment', castingTime: '1 action', range: '60 feet', components: 'V, S, M', duration: 'Concentration, up to 1 minute', concentration: true, ritual: false, classes: ['bard', 'cleric', 'druid', 'sorcerer', 'warlock', 'wizard'], description: 'WIS save or a humanoid is Paralyzed.' },
    { name: 'Pass without Trace', level: 2, school: 'Abjuration', castingTime: '1 action', range: 'Self', components: 'V, S, M', duration: 'Concentration, up to 1 hour', concentration: true, ritual: false, classes: ['druid', 'ranger'], description: 'Nearby allies gain a +10 bonus to Stealth checks.' },
    { name: 'Find Steed', level: 2, school: 'Conjuration', castingTime: '10 minutes', range: '30 feet', components: 'V, S', duration: 'Instantaneous', concentration: false, ritual: false, classes: ['paladin'], description: 'Summon an otherworldly steed with an instinctive bond to you.' },

    // Level 3
    { name: 'Fireball', level: 3, school: 'Evocation', castingTime: '1 action', range: '150 feet', components: 'V, S, M', duration: 'Instantaneous', concentration: false, ritual: false, classes: ['sorcerer', 'wizard'], description: '20-foot-radius sphere; DEX save or take 8d6 fire damage (half on success).' },
    { name: 'Counterspell', level: 3, school: 'Abjuration', castingTime: '1 reaction', range: '60 feet', components: 'S', duration: 'Instantaneous', concentration: false, ritual: false, classes: ['sorcerer', 'warlock', 'wizard'], description: 'Attempt to interrupt a creature casting a spell.' },
    { name: 'Spirit Guardians', level: 3, school: 'Conjuration', castingTime: '1 action', range: 'Self', components: 'V, S, M', duration: 'Concentration, up to 10 minutes', concentration: true, ritual: false, classes: ['cleric'], description: 'Spirits flit around you in a 15-foot emanation, halving enemy speed and dealing 3d8 radiant/necrotic damage.' },
    { name: 'Hypnotic Pattern', level: 3, school: 'Illusion', castingTime: '1 action', range: '120 feet', components: 'S, M', duration: 'Concentration, up to 1 minute', concentration: true, ritual: false, classes: ['bard', 'sorcerer', 'warlock', 'wizard'], description: '30-foot cube; WIS save or Charmed and Incapacitated.' },
    { name: 'Revivify', level: 3, school: 'Necromancy', castingTime: '1 action', range: 'Touch', components: 'V, S, M (300 gp diamonds)', duration: 'Instantaneous', concentration: false, ritual: false, classes: ['cleric', 'paladin', 'ranger'], description: 'Return a creature that died within the last minute to life with 1 Hit Point.' },
    { name: 'Fly', level: 3, school: 'Transmutation', castingTime: '1 action', range: 'Touch', components: 'V, S, M', duration: 'Concentration, up to 10 minutes', concentration: true, ritual: false, classes: ['sorcerer', 'warlock', 'wizard'], description: 'Target gains a Flying Speed of 60 feet.' },

    // Level 4
    { name: 'Dimension Door', level: 4, school: 'Conjuration', castingTime: '1 action', range: '500 feet', components: 'V', duration: 'Instantaneous', concentration: false, ritual: false, classes: ['bard', 'sorcerer', 'warlock', 'wizard'], description: 'Teleport yourself and one willing creature up to 500 feet.' },
    { name: 'Polymorph', level: 4, school: 'Transmutation', castingTime: '1 action', range: '60 feet', components: 'V, S, M', duration: 'Concentration, up to 1 hour', concentration: true, ritual: false, classes: ['bard', 'druid', 'sorcerer', 'wizard'], description: 'Transform a creature into a Beast.' },
    { name: 'Banishment', level: 4, school: 'Abjuration', castingTime: '1 action', range: '60 feet', components: 'V, S, M', duration: 'Concentration, up to 1 minute', concentration: true, ritual: false, classes: ['cleric', 'paladin', 'sorcerer', 'warlock', 'wizard'], description: 'CHA save or banish the target to another plane of existence.' },

    // Level 5
    { name: 'Wall of Force', level: 5, school: 'Evocation', castingTime: '1 action', range: '120 feet', components: 'V, S, M', duration: 'Concentration, up to 10 minutes', concentration: true, ritual: false, classes: ['wizard'], description: 'Create an invisible, impenetrable wall of force.' },
    { name: 'Greater Restoration', level: 5, school: 'Abjuration', castingTime: '1 action', range: 'Touch', components: 'V, S, M (100 gp diamond dust)', duration: 'Instantaneous', concentration: false, ritual: false, classes: ['bard', 'cleric', 'druid', 'paladin', 'ranger'], description: 'End a debilitating condition, curse, or reduction on a creature.' },
    { name: 'Synaptic Static', level: 5, school: 'Enchantment', castingTime: '1 action', range: '120 feet', components: 'V, S', duration: 'Instantaneous', concentration: false, ritual: false, classes: ['bard', 'sorcerer', 'warlock', 'wizard'], description: 'INT save or take 8d6 psychic damage and subtract 1d6 from attack rolls and ability checks.' },

    // Level 6+
    { name: 'Heal', level: 6, school: 'Evocation', castingTime: '1 action', range: '60 feet', components: 'V, S', duration: 'Instantaneous', concentration: false, ritual: false, classes: ['cleric', 'druid'], description: 'Restore 70 Hit Points and end Blinded, Deafened, and Poisoned conditions.' },
    { name: 'Forcecage', level: 7, school: 'Evocation', castingTime: '1 action', range: '100 feet', components: 'V, S, M', duration: '1 hour', concentration: false, ritual: false, classes: ['bard', 'warlock', 'wizard'], description: 'Trap creatures inside an immobile invisible prison of magical force.' },
    { name: 'Maze', level: 8, school: 'Conjuration', castingTime: '1 action', range: '60 feet', components: 'V, S', duration: 'Concentration, up to 10 minutes', concentration: true, ritual: false, classes: ['wizard'], description: 'Banish a creature into a labyrinthine demiplane.' },
    { name: 'Wish', level: 9, school: 'Conjuration', castingTime: '1 action', range: 'Self', components: 'V', duration: 'Instantaneous', concentration: false, ritual: false, classes: ['sorcerer', 'wizard'], description: 'Duplicate any spell of 8th level or lower or reshape reality itself.' },
  ];

  const spells: CompendiumSpell[] = [];
  for (const ed of ['2014', '2024'] as Ruleset[]) {
    const src = ed === '2024' ? 'XPHB' : 'PHB';
    const suf = src.toLowerCase();
    for (const sp of baseSpells) {
      const slug = sp.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      spells.push({
        ...sp,
        id: `${slug}-${suf}`,
        source: src,
        edition: ed,
      });
    }
  }
  return spells;
}

function buildRaces(): CompendiumRace[] {
  return [
    {
      id: 'human-phb',
      name: 'Human',
      baseRaceName: 'Human',
      source: 'PHB',
      edition: '2014',
      size: 'Medium',
      speed: { walk: 30 },
      languages: ['Common', 'Any 1 language'],
      abilityBonuses: { str: 1, dex: 1, con: 1, int: 1, wis: 1, cha: 1 },
      skillProficiencies: [],
      weaponProficiencies: [],
      armorProficiencies: [],
      traits: [{ name: 'Versatile', description: 'All ability scores increase by 1.' }],
    },
    {
      id: 'elf-phb',
      name: 'Elf',
      baseRaceName: 'Elf',
      source: 'PHB',
      edition: '2014',
      size: 'Medium',
      speed: { walk: 30 },
      darkvision: 60,
      languages: ['Common', 'Elvish'],
      abilityBonuses: { dex: 2 },
      skillProficiencies: ['perception'],
      weaponProficiencies: [],
      armorProficiencies: [],
      traits: [
        { name: 'Fey Ancestry', description: 'Advantage on saving throws against being charmed, and magic cannot put you to sleep.' },
        { name: 'Trance', description: 'Elves do not need to sleep; meditate deeply for 4 hours a day.' },
      ],
      subOptionLabel: 'Subrace',
      subOptions: [
        {
          id: 'elf-high-phb',
          name: 'High Elf',
          source: 'PHB',
          kind: 'subrace',
          abilityBonuses: { int: 1 },
          languages: ['Any 1 language'],
          weaponProficiencies: ['longsword', 'shortsword', 'shortbow', 'longbow'],
          traits: [{ name: 'Cantrip', description: 'You know one cantrip of your choice from the wizard spell list.' }],
        },
      ],
    },
    {
      id: 'human-xphb',
      name: 'Human',
      baseRaceName: 'Human',
      source: 'XPHB',
      edition: '2024',
      size: 'Small or Medium',
      speed: { walk: 30 },
      languages: ['Common'],
      skillProficiencies: [],
      weaponProficiencies: [],
      armorProficiencies: [],
      traits: [
        { name: 'Resourceful', description: 'Gain Heroic Inspiration whenever you finish a Long Rest.' },
        { name: 'Skillful', description: 'Gain proficiency in one skill of your choice.' },
      ],
    },
    {
      id: 'elf-xphb',
      name: 'Elf',
      baseRaceName: 'Elf',
      source: 'XPHB',
      edition: '2024',
      size: 'Medium',
      speed: { walk: 30 },
      darkvision: 60,
      languages: ['Common'],
      skillProficiencies: [],
      skillChoices: { choose: 1, from: ['insight', 'perception', 'survival'] },
      weaponProficiencies: [],
      armorProficiencies: [],
      traits: [
        { name: 'Fey Ancestry', description: 'Advantage on saving throws to avoid or end the Charmed condition.' },
        { name: 'Trance', description: 'Finish a Long Rest in 4 hours of semiconscious meditation.' },
      ],
    },
  ];
}

function buildItems(): CompendiumItem[] {
  return [
    { id: 'chain-mail-xphb', name: 'Chain Mail', source: 'XPHB', edition: '2024', category: 'armor', armorCategory: 'heavy', ac: 16, maxDexBonus: 0, strengthReq: 13, stealthDisadvantage: true, weight: 55, valueCp: 7500 },
    { id: 'shield-xphb', name: 'Shield', source: 'XPHB', edition: '2024', category: 'shield', armorCategory: 'shield', ac: 2, weight: 6, valueCp: 1000 },
    { id: 'longsword-xphb', name: 'Longsword', source: 'XPHB', edition: '2024', category: 'weapon', weaponCategory: 'martial', weaponRangeType: 'melee', damage: '1d8', versatileDamage: '1d10', damageType: 'Slashing', properties: ['Versatile'], weight: 3, valueCp: 1500 },
  ];
}

async function seed() {
  const outputDir = path.resolve('public/data');
  await fs.mkdir(outputDir, { recursive: true });

  const classes = buildClasses();
  const races = buildRaces();
  const backgrounds = buildBackgrounds();
  const feats = buildFeats();
  const spells = buildSpells();
  const optionalFeatures = buildOptionalFeatures();
  const items = buildItems();

  const payloads: Record<string, unknown> = {
    'classes.json': classes,
    'races.json': races,
    'backgrounds.json': backgrounds,
    'feats.json': feats,
    'spells.json': spells,
    'optionalfeatures.json': optionalFeatures,
    'items.json': items,
  };

  const files: Record<string, { bytes: number }> = {};
  for (const [filename, data] of Object.entries(payloads)) {
    const json = JSON.stringify(data);
    files[filename] = { bytes: Buffer.byteLength(json, 'utf-8') };
    await fs.writeFile(path.join(outputDir, filename), json, 'utf-8');
  }

  const manifest: CompendiumManifest = {
    generatedAt: new Date().toISOString(),
    sourceType: 'starter-seed',
    counts: {
      classes: classes.length,
      subclasses: classes.reduce((sum, c) => sum + c.subclasses.length, 0),
      races: races.length,
      backgrounds: backgrounds.length,
      feats: feats.length,
      spells: spells.length,
      optionalFeatures: optionalFeatures.length,
      items: items.length,
    },
    files,
  };

  await fs.writeFile(path.join(outputDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf-8');
  console.log('[seed-starter] Wrote starter dataset to public/data:', manifest.counts);
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
