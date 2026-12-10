import type {
  AbilityKey,
  CompendiumClass,
  CompendiumFeat,
  CompendiumSubclass,
  Ruleset,
} from '../types/compendium';
import type {
  ComputedAbility,
  ComputedHitDiePool,
  ComputedResource,
} from '../types/character';
import { normalizeOverlayFeatureId } from './mechanicsOverlay';
import { getEffectiveSubclassUnlockLevel, isSubclass2024 } from './subclassMechanics';

export interface ResourceClassEntry {
  cls: CompendiumClass;
  subclass: CompendiumSubclass | null;
  level: number;
}

/**
 * Pure, deterministic class & subclass resource pool calculator.
 * Computes limited-use pools (Rage, Action Surge, Second Wind, Focus/Ki, Sorcery Points,
 * Bardic Inspiration, Channel Divinity, Lay on Hands, Wild Shape, Arcane Recovery, etc.)
 * with exact 2014 vs 2024 scaling and recharge rules.
 */
export interface MagicItemChargeResource {
  id: string;
  name: string;
  charges: number;
  rechargeNote?: string;
}

export function computeClassResources(
  resolvedClasses: ResourceClassEntry[],
  abilities: Record<AbilityKey, ComputedAbility>,
  ruleset: Ruleset,
  expendedResources: Record<string, number>,
  activeFeats: CompendiumFeat[] = [],
  proficiencyBonus = 2,
  magicChargeResources: MagicItemChargeResource[] = [],
  signatureSpells: Array<{ id: string; name: string }> = []
): ComputedResource[] {
  const resources: ComputedResource[] = [];

  const push = (spec: {
    id: string;
    name: string;
    sourceLabel: string;
    max: number;
    recharge: ComputedResource['recharge'];
    note?: string;
    useCounter?: boolean;
    unlimited?: boolean;
  }) => {
    const expended = spec.unlimited
      ? 0
      : Math.max(0, Math.min(spec.max, Math.floor(expendedResources[spec.id] ?? 0)));
    resources.push({
      ...spec,
      expended,
      remaining: spec.unlimited ? spec.max : Math.max(0, spec.max - expended),
      useCounter: spec.useCounter ?? spec.max > 10,
    });
  };

  for (const { cls, subclass, level } of resolvedClasses) {
    const className = cls.name.toLowerCase();
    const subName = `${subclass?.id ?? ''} ${subclass?.shortName ?? ''} ${subclass?.name ?? ''}`.toLowerCase();
    const subclassUnlocked = Boolean(
      subclass && level >= getEffectiveSubclassUnlockLevel(cls, ruleset)
    );
    const clsIs2024 = cls.edition ? cls.edition === '2024' : ruleset === '2024';
    const subIs2024 = isSubclass2024(subclass, ruleset);

    // 1. Barbarian
    if (className === 'barbarian') {
      const rageMax =
        !clsIs2024 && level >= 20
          ? 99
          : level >= 17
            ? 6
            : level >= 12
              ? 5
              : level >= 6
                ? 4
                : level >= 3
                  ? 3
                  : 2;
      const rageDmg = level >= 16 ? 4 : level >= 9 ? 3 : 2;
      const hasPersistentRage = clsIs2024 && level >= 15;
      push({
        id: 'barbarian-rage',
        name: 'Rage',
        sourceLabel: `Barbarian Lv ${level}`,
        max: rageMax,
        recharge: clsIs2024 ? 'short-1-long-all' : 'long',
        note: hasPersistentRage
          ? `+${rageDmg} Rage Damage · 10 min (Persistent)`
          : `+${rageDmg} Rage Damage`,
        unlimited: !clsIs2024 && level >= 20,
      });

      if (hasPersistentRage) {
        push({
          id: 'barbarian-persistent-rage',
          name: 'Persistent Rage',
          sourceLabel: `Barbarian Lv ${level} (2024)`,
          max: 1,
          recharge: 'long',
          note: 'Roll Initiative: regain all Rage uses · lasts 10 min without upkeep',
        });
      }

      if (subclassUnlocked && subName.includes('wild magic') && level >= 6) {
        push({
          id: 'barbarian-bolstering-magic',
          name: 'Bolstering Magic',
          sourceLabel: 'Path of Wild Magic',
          max: proficiencyBonus,
          recharge: 'long',
          note: '+1d3 attacks/checks or restore 1d3 slot',
        });
      }

      if (subclassUnlocked && subName.includes('zealot') && subIs2024) {
        const wogDice = level >= 17 ? 7 : level >= 12 ? 6 : level >= 6 ? 5 : 4;
        push({
          id: 'barbarian-warrior-of-the-gods',
          name: 'Warrior of the Gods',
          sourceLabel: 'Path of the Zealot (2024)',
          max: wogDice,
          recharge: 'long',
          note: 'd12 Bonus Action self-healing pool',
        });
      }
    }

    // 2. Fighter
    if (className === 'fighter') {
      const swMax =
        clsIs2024 ? (level >= 10 ? 4 : level >= 4 ? 3 : 2) : 1;
      const isBanneret =
        subclassUnlocked &&
        (subName.includes('banneret') || subName.includes('purple dragon'));
      push({
        id: 'fighter-second-wind',
        name: 'Second Wind',
        sourceLabel: `Fighter Lv ${level}`,
        max: swMax,
        recharge: clsIs2024 ? 'short-1-long-all' : 'short',
        note: isBanneret
          ? `1d10 + ${level} HP · Rallying Cry (+${level} HP to 3 allies)`
          : `1d10 + ${level} HP`,
      });

      if (level >= 2) {
        push({
          id: 'fighter-action-surge',
          name: 'Action Surge',
          sourceLabel: `Fighter Lv ${level}`,
          max: level >= 17 ? 2 : 1,
          recharge: 'short',
        });
      }

      if (level >= 9) {
        push({
          id: 'fighter-indomitable',
          name: 'Indomitable',
          sourceLabel: `Fighter Lv ${level}`,
          max: level >= 17 ? 3 : level >= 13 ? 2 : 1,
          recharge: 'long',
        });
      }

      if (subName.includes('battle master') && level >= 3) {
        const supDice = level >= 15 ? 6 : level >= 7 ? 5 : 4;
        const supDie = level >= 18 ? 'd12' : level >= 10 ? 'd10' : 'd8';
        push({
          id: 'fighter-superiority-dice',
          name: 'Superiority Dice',
          sourceLabel: 'Battle Master',
          max: supDice,
          recharge: 'short',
          note: supDie,
        });
      }

      if (subName.includes('psi warrior') && level >= 3) {
        const psiCount = subIs2024
          ? level >= 17
            ? 12
            : level >= 13
              ? 10
              : level >= 9
                ? 8
                : level >= 5
                  ? 6
                  : 4
          : proficiencyBonus * 2;
        const psiDie = level >= 17 ? 'd12' : level >= 11 ? 'd10' : level >= 5 ? 'd8' : 'd6';
        push({
          id: 'fighter-psionic-energy-dice',
          name: 'Psionic Energy Dice',
          sourceLabel: 'Psi Warrior',
          max: psiCount,
          recharge: 'short-1-long-all',
          note: `${psiDie} (INT mod ${abilities.int.modifier >= 0 ? '+' : ''}${abilities.int.modifier})`,
        });
      }

      if (subName.includes('rune knight') && level >= 3) {
        const gmDie = level >= 18 ? '1d10' : level >= 10 ? '1d8' : '1d6';
        push({
          id: 'fighter-giants-might',
          name: "Giant's Might",
          sourceLabel: 'Rune Knight',
          max: proficiencyBonus,
          recharge: 'long',
          note: `Large · +${gmDie} dmg`,
        });
        if (level >= 7) {
          push({
            id: 'fighter-runic-shield',
            name: 'Runic Shield',
            sourceLabel: 'Rune Knight',
            max: proficiencyBonus,
            recharge: 'long',
            note: 'Reaction reroll',
          });
        }
      }

      if (subName.includes('arcane archer') && level >= 3) {
        const saveDc = 8 + proficiencyBonus + abilities.int.modifier;
        push({
          id: 'fighter-arcane-shots',
          name: 'Arcane Shot',
          sourceLabel: 'Arcane Archer',
          max: 2,
          recharge: 'short',
          note: `Save DC ${saveDc}`,
        });
      }

      if (subName.includes('samurai') && level >= 3) {
        const tempHp = level >= 15 ? 15 : level >= 10 ? 10 : 5;
        push({
          id: 'fighter-fighting-spirit',
          name: 'Fighting Spirit',
          sourceLabel: 'Samurai',
          max: 3,
          recharge: 'long',
          note: `Adv. + ${tempHp} Temp HP`,
        });
      }

      if (subName.includes('echo knight') && level >= 3) {
        push({
          id: 'fighter-unleash-incarnation',
          name: 'Unleash Incarnation',
          sourceLabel: 'Echo Knight',
          max: Math.max(1, abilities.con.modifier),
          recharge: 'long',
          note: 'Extra attack via Echo',
        });
        if (level >= 10) {
          push({
            id: 'fighter-shadow-martyr',
            name: 'Shadow Martyr',
            sourceLabel: 'Echo Knight',
            max: 1,
            recharge: 'short',
            note: 'Redirect attack to Echo',
          });
        }
      }

      if (subName.includes('cavalier') && level >= 3) {
        push({
          id: 'fighter-unwavering-mark',
          name: 'Unwavering Mark (Special Attack)',
          sourceLabel: 'Cavalier',
          max: Math.max(1, abilities.str.modifier),
          recharge: 'long',
        });
        if (level >= 7) {
          push({
            id: 'fighter-warding-maneuver',
            name: 'Warding Maneuver',
            sourceLabel: 'Cavalier',
            max: Math.max(1, abilities.con.modifier),
            recharge: 'long',
            note: '+1d8 AC (Reaction)',
          });
        }
      }
    }

    // 3. Monk
    if (className === 'monk' && level >= 2) {
      const maDie =
        clsIs2024
          ? level >= 17
            ? 'd12'
            : level >= 11
              ? 'd10'
              : level >= 5
                ? 'd8'
                : 'd6'
          : level >= 17
            ? 'd10'
            : level >= 11
              ? 'd8'
              : level >= 5
                ? 'd6'
                : 'd4';
      push({
        id: 'monk-focus-points',
        name: clsIs2024 ? 'Focus Points' : 'Ki Points',
        sourceLabel: `Monk Lv ${level}`,
        max: level,
        recharge: 'short',
        note: `Martial Arts ${maDie}`,
      });

      if (subclassUnlocked && subName.includes('open hand') && level >= 6) {
        if (subIs2024) {
          push({
            id: 'monk-wholeness-of-body',
            name: 'Wholeness of Body',
            sourceLabel: 'Open Hand (2024)',
            max: Math.max(1, abilities.wis.modifier),
            recharge: 'long',
            note: `BA heal ${maDie} + ${abilities.wis.modifier} WIS`,
          });
        } else {
          push({
            id: 'monk-wholeness-of-body',
            name: 'Wholeness of Body',
            sourceLabel: 'Way of the Open Hand',
            max: 1,
            recharge: 'long',
            note: `Heal ${3 * level} HP`,
          });
        }
      }

      if (subclassUnlocked && subName.includes('ascendant dragon')) {
        const breathCount = level >= 11 ? 3 : 2;
        push({
          id: 'monk-breath-of-the-dragon',
          name: 'Breath of the Dragon',
          sourceLabel: 'Ascendant Dragon',
          max: proficiencyBonus,
          recharge: 'long',
          note: `${breathCount}${maDie} cone/line (DEX DC ${8 + proficiencyBonus + abilities.wis.modifier})`,
        });
      }
    }

    // 4. Sorcerer
    if (className === 'sorcerer') {
      if (clsIs2024) {
        push({
          id: 'sorcerer-innate-sorcery',
          name: 'Innate Sorcery',
          sourceLabel: 'Sorcerer (2024)',
          max: 2,
          recharge: 'long',
          note: '+1 Spell DC & Adv. on spell attacks',
        });
      }
      if (level >= 2) {
        push({
          id: 'sorcerer-sorcery-points',
          name: 'Sorcery Points',
          sourceLabel: `Sorcerer Lv ${level}`,
          max: level,
          recharge: 'long',
        });
      }
      if (subclassUnlocked && /\bwild\b/.test(subName)) {
        push({
          id: 'sorcerer-tides-of-chaos',
          name: 'Tides of Chaos',
          sourceLabel: 'Wild Magic',
          max: 1,
          recharge: 'long',
          note: 'Adv. on 1 d20 · resets on Surge',
        });
      }
      if (subclassUnlocked && /divine[\s-]?soul/.test(subName)) {
        push({
          id: 'sorcerer-favored-by-the-gods',
          name: 'Favored by the Gods',
          sourceLabel: 'Divine Soul',
          max: 1,
          recharge: 'short',
          note: '+2d4 to failed save or missed attack',
        });
      }
      if (subclassUnlocked && /\bshadow\b/.test(subName)) {
        push({
          id: 'sorcerer-strength-of-the-grave',
          name: 'Strength of the Grave',
          sourceLabel: 'Shadow Magic',
          max: 1,
          recharge: 'long',
          note: 'CHA save (DC 5 + dmg) to drop to 1 HP',
        });
      }
      if (subclassUnlocked && /\blunar\b/.test(subName)) {
        push({
          id: 'sorcerer-lunar-free-cast',
          name: 'Lunar Embodiment (Free Cast)',
          sourceLabel: 'Lunar Sorcery',
          max: level >= 6 ? 3 : 1,
          recharge: 'long',
          note: 'Free 1st-lv spell from active Lunar Phase',
        });
      }
      if (subclassUnlocked && subName.includes('spellfire') && level >= 18) {
        push({
          id: 'sorcerer-crown-of-spellfire',
          name: 'Crown of Spellfire',
          sourceLabel: 'Spellfire Sorcery',
          max: 1,
          recharge: 'long',
          note: 'BA: 60 ft Fly, spell resistance & radiant aura',
        });
      }
    }

    // 5. Bard
    if (className === 'bard') {
      const biDie = level >= 15 ? 'd12' : level >= 10 ? 'd10' : level >= 5 ? 'd8' : 'd6';
      push({
        id: 'bard-inspiration',
        name: 'Bardic Inspiration',
        sourceLabel: `Bard Lv ${level}`,
        max: Math.max(1, abilities.cha.modifier),
        recharge: level >= 5 ? 'short' : 'long',
        note: biDie,
      });

      if (subclassUnlocked && /\bmoon\b/.test(subName) && level >= 6) {
        push({
          id: 'bard-blessing-of-moonlight',
          name: 'Blessing of Moonlight',
          sourceLabel: 'College of the Moon',
          max: 1,
          recharge: 'long',
          note: 'Free Moonbeam · glow heal 2d4',
        });
      }
    }

    // 6. Cleric
    if (className === 'cleric') {
      if (level >= 2) {
        const cdMax =
          clsIs2024
            ? level >= 18
              ? 4
              : level >= 6
                ? 3
                : 2
            : level >= 18
              ? 3
              : level >= 6
                ? 2
                : 1;
        push({
          id: 'cleric-channel-divinity',
          name: 'Channel Divinity',
          sourceLabel: `Cleric Lv ${level}`,
          max: cdMax,
          recharge: clsIs2024 ? 'short-1-long-all' : 'short',
        });
      }

      if (clsIs2024 && level >= 10) {
        const isGreater = level >= 20;
        push({
          id: 'cleric-divine-intervention',
          name: isGreater ? 'Greater Divine Intervention' : 'Divine Intervention',
          sourceLabel: isGreater ? 'Cleric Lv 20 (2024)' : 'Cleric Lv 10 (2024)',
          max: 1,
          recharge: 'long',
          note: isGreater
            ? 'Cast Lv ≤5 Cleric spell free, or Wish (2d4 Long Rests cooldown if Wish)'
            : 'Cast any Lv ≤5 Cleric spell (no Reaction) without slot or Material components',
        });
      }

      if (subclassUnlocked && /\bpeace\b/.test(subName)) {
        push({
          id: 'cleric-emboldening-bond',
          name: 'Emboldening Bond',
          sourceLabel: 'Peace Domain',
          max: proficiencyBonus,
          recharge: 'long',
          note: '+1d4 once/turn (10 min)',
        });
      }

      if (subclassUnlocked && /\blight\b/.test(subName) && !subName.includes('twilight')) {
        push({
          id: 'cleric-warding-flare',
          name: 'Warding Flare',
          sourceLabel: 'Light Domain',
          max: Math.max(1, abilities.wis.modifier),
          recharge: subIs2024 && level >= 6 ? 'short' : 'long',
          note: 'Reaction: impose Disadv.',
        });
      }

      if (subclassUnlocked && /\bgrave\b/.test(subName)) {
        push({
          id: 'cleric-eyes-of-the-grave',
          name: 'Eyes of the Grave',
          sourceLabel: 'Grave Domain',
          max: Math.max(1, abilities.wis.modifier),
          recharge: 'long',
          note: 'Detect Undead (60 ft)',
        });
      }

      if (subclassUnlocked && /\btempest\b/.test(subName)) {
        push({
          id: 'cleric-wrath-of-the-storm',
          name: 'Wrath of the Storm',
          sourceLabel: 'Tempest Domain',
          max: Math.max(1, abilities.wis.modifier),
          recharge: 'long',
          note: 'Reaction: 2d8 Lightning/Thunder',
        });
      }

      if (subclassUnlocked && /\bwar\b/.test(subName)) {
        push({
          id: 'cleric-war-priest',
          name: 'War Priest',
          sourceLabel: 'War Domain',
          max: Math.max(1, abilities.wis.modifier),
          recharge: subIs2024 ? 'short' : 'long',
          note: 'BA weapon/unarmed attack',
        });
      }
    }

    // 7. Paladin
    if (className === 'paladin') {
      push({
        id: 'paladin-lay-on-hands',
        name: 'Lay on Hands',
        sourceLabel: `Paladin Lv ${level}`,
        max: level * 5,
        recharge: 'long',
        note: 'HP pool',
        useCounter: true,
      });

      if (clsIs2024 && level >= 2) {
        push({
          id: 'paladin-free-divine-smite',
          name: "Paladin's Smite (Free Cast)",
          sourceLabel: 'Paladin Lv 2 (2024)',
          max: 1,
          recharge: 'long',
          note: 'Cast Divine Smite without a spell slot',
        });
      }

      if (level >= 3) {
        const cdMax = clsIs2024 ? (level >= 11 ? 3 : 2) : 1;
        push({
          id: 'paladin-channel-divinity',
          name: 'Channel Divinity',
          sourceLabel: `Paladin Lv ${level}`,
          max: cdMax,
          recharge: clsIs2024 ? 'short-1-long-all' : 'short',
        });
      }

      if (clsIs2024 && level >= 5) {
        push({
          id: 'paladin-faithful-steed',
          name: 'Faithful Steed (Free Cast)',
          sourceLabel: 'Paladin Lv 5 (2024)',
          max: 1,
          recharge: 'long',
          note: 'Cast Find Steed without a spell slot',
        });
      }

      if (subclassUnlocked && /noble[\s-]?genies/.test(subName) && level >= 20) {
        push({
          id: 'paladin-noble-scion',
          name: 'Noble Scion',
          sourceLabel: 'Oath of the Noble Genies',
          max: 1,
          recharge: 'long',
          note: 'Fly 60 ft · Minor Wish (10 min)',
        });
      }
    }

    // 8. Druid
    if (className === 'druid' && level >= 2) {
      const wsMax =
        clsIs2024 ? (level >= 17 ? 4 : level >= 6 ? 3 : 2) : 2;
      push({
        id: 'druid-wild-shape',
        name: 'Wild Shape',
        sourceLabel: `Druid Lv ${level}`,
        max: wsMax,
        recharge: clsIs2024 ? 'short-1-long-all' : 'short',
        note: clsIs2024 ? 'Regain 1 on Short Rest · all on Long Rest' : undefined,
        unlimited: !clsIs2024 && level >= 20,
      });

      if (subclassUnlocked && /\bstars\b/.test(subName)) {
        push({
          id: 'druid-star-map-guiding-bolt',
          name: 'Star Map (Guiding Bolt)',
          sourceLabel: 'Circle of Stars',
          max: proficiencyBonus,
          recharge: 'long',
          note: 'Free Guiding Bolt casts',
        });
      }

      if (subclassUnlocked && /\bland\b/.test(subName) && (!subIs2024 || level >= 6)) {
        push({
          id: 'druid-natural-recovery',
          name: 'Natural Recovery',
          sourceLabel: 'Circle of the Land',
          max: 1,
          recharge: 'long',
          note: `Recover up to ${Math.ceil(level / 2)} slot lv (max 5th-lv slot)`,
        });
      }

      if (subclassUnlocked && /\bdreams\b/.test(subName)) {
        push({
          id: 'druid-balm-of-the-summer-court',
          name: 'Balm of the Summer Court',
          sourceLabel: 'Circle of Dreams',
          max: level,
          recharge: 'long',
          note: 'd6 healing pool (BA 120 ft)',
        });
      }

      if (subclassUnlocked && /\bshepherd\b/.test(subName)) {
        push({
          id: 'druid-spirit-totem',
          name: 'Spirit Totem',
          sourceLabel: 'Circle of the Shepherd',
          max: 1,
          recharge: 'short',
          note: 'Bear / Hawk / Unicorn (60 ft)',
        });
      }
    }

    // 9. Wizard
    if (className === 'wizard') {
      push({
        id: 'wizard-arcane-recovery',
        name: 'Arcane Recovery',
        sourceLabel: `Wizard Lv ${level}`,
        max: 1,
        recharge: 'long',
        note: `Up to ${Math.ceil(level / 2)} slot lv (max 5th-lv slot)`,
      });

      if (subclassUnlocked && subName.includes('bladesing')) {
        push({
          id: 'wizard-bladesong',
          name: 'Bladesong',
          sourceLabel: subIs2024 ? 'Bladesinger (2024)' : 'Bladesinging',
          max: subIs2024 ? Math.max(1, abilities.int.modifier) : proficiencyBonus,
          recharge: 'long',
          note: `+${Math.max(1, abilities.int.modifier)} AC/Conc. · +10 ft Speed (1 min)`,
        });
      }

      if (subclassUnlocked && subName.includes('chronurgy')) {
        push({
          id: 'wizard-chronal-shift',
          name: 'Chronal Shift',
          sourceLabel: 'Chronurgy Magic',
          max: 2,
          recharge: 'long',
          note: 'Reaction: force reroll (30 ft)',
        });
      }
      if (subclassUnlocked && subName.includes('scribes') && level >= 6) {
        push({
          id: 'wizard-manifest-mind-casts',
          name: 'Manifest Mind Casts',
          sourceLabel: 'Order of Scribes',
          max: proficiencyBonus,
          recharge: 'long',
          note: 'Cast Wizard spell from Manifest Mind space',
        });
      }
      if (subclassUnlocked && /\billus/.test(subName) && level >= 10) {
        push({
          id: 'wizard-illusory-self',
          name: 'Illusory Self',
          sourceLabel: 'School of Illusion',
          max: 1,
          recharge: 'short',
          note: 'Reaction: interpose duplicate so attack misses',
        });
      }
      if (subclassUnlocked && /\bconjur/.test(subName) && level >= (subIs2024 ? 3 : 6)) {
        push({
          id: 'wizard-benign-transposition',
          name: 'Benign Transposition',
          sourceLabel: subIs2024 ? 'Conjurer (2024)' : 'School of Conjuration',
          max: 1,
          recharge: 'long',
          note: 'Teleport 30 ft or swap with ally (resets on Conj. spell)',
        });
      }
      if (clsIs2024 && level >= 20 && signatureSpells.length > 0) {
        for (const sig of signatureSpells) {
          push({
            id: `wizard-signature-${sig.id}`,
            name: `Signature: ${sig.name}`,
            sourceLabel: 'Wizard Lv 20 · Signature Spells',
            max: 1,
            recharge: 'short',
            note: '1 free 3rd-level cast / SR or LR',
          });
        }
      }
    }

    // 10. Warlock
    if (className === 'warlock') {
      if (clsIs2024 && level >= 2) {
        const isEldritchMaster = level >= 20;
        push({
          id: 'warlock-magical-cunning',
          name: isEldritchMaster ? 'Magical Cunning (Eldritch Master)' : 'Magical Cunning',
          sourceLabel: isEldritchMaster ? 'Warlock Lv 20 (2024)' : 'Warlock (2024)',
          max: 1,
          recharge: 'long',
          note: isEldritchMaster
            ? 'Recover all expended Pact Magic spell slots'
            : 'Recover half Pact slots (rounded up)',
        });
      }
      if (subclassUnlocked && subName.includes('hexblade')) {
        push({
          id: 'warlock-hexblades-curse',
          name: "Hexblade's Curse",
          sourceLabel: 'The Hexblade',
          max: 1,
          recharge: 'short',
          note: `BA 30 ft: crit 19–20, +${proficiencyBonus} dmg, heal ${Math.max(1, level + abilities.cha.modifier)} on kill`,
        });
      }
      if (subclassUnlocked && /\bfiend\b/.test(subName) && level >= 6) {
        push({
          id: 'warlock-dark-ones-own-luck',
          name: "Dark One's Own Luck",
          sourceLabel: subIs2024 ? 'Fiend Patron (2024)' : 'The Fiend',
          max: subIs2024 ? Math.max(1, abilities.cha.modifier) : 1,
          recharge: subIs2024 ? 'long' : 'short',
          note: '+1d10 to an ability check or saving throw',
        });
      }
      if (subclassUnlocked && subName.includes('celestial')) {
        const hlMax = 1 + level;
        push({
          id: 'warlock-healing-light',
          name: 'Healing Light',
          sourceLabel: 'The Celestial',
          max: hlMax,
          recharge: 'long',
          note: `d6 BA heal pool (60 ft · max ${Math.max(1, abilities.cha.modifier)}d6/use)`,
          useCounter: hlMax > 10,
        });
      }
      if (subclassUnlocked && /\bgenie\b/.test(subName) && level >= 6) {
        push({
          id: 'warlock-elemental-gift-fly',
          name: 'Elemental Gift (Flight)',
          sourceLabel: 'The Genie',
          max: proficiencyBonus,
          recharge: 'long',
          note: 'BA: 30 ft Fly + Hover (10 min)',
        });
      }
      if (subclassUnlocked && subName.includes('fathomless')) {
        push({
          id: 'warlock-tentacle-of-the-deeps',
          name: 'Tentacle of the Deeps',
          sourceLabel: 'The Fathomless',
          max: proficiencyBonus,
          recharge: 'long',
          note: `BA 60 ft: ${level >= 10 ? '2d8' : '1d8'} Cold & -10 ft speed`,
        });
      }
      if (subclassUnlocked && subName.includes('archfey')) {
        if (subIs2024) {
          push({
            id: 'warlock-steps-of-the-fey',
            name: 'Steps of the Fey (Misty Step)',
            sourceLabel: 'Archfey (2024)',
            max: Math.max(1, abilities.cha.modifier),
            recharge: 'long',
            note: 'Free Misty Step + Refreshing/Taunting Step',
          });
        } else {
          push({
            id: 'warlock-fey-presence',
            name: 'Fey Presence',
            sourceLabel: 'The Archfey',
            max: 1,
            recharge: 'short',
            note: '10 ft cube: WIS save or Charmed/Frightened',
          });
        }
      }
      if (subclassUnlocked && subName.includes('great old one') && !subIs2024 && level >= 6) {
        push({
          id: 'warlock-entropic-ward',
          name: 'Entropic Ward',
          sourceLabel: 'Great Old One',
          max: 1,
          recharge: 'short',
          note: 'Reaction: Disadv. on attack; if miss, Adv. on next attack',
        });
      }
      if (subclassUnlocked && /\bundead\b/.test(subName)) {
        push({
          id: 'warlock-form-of-dread',
          name: 'Form of Dread',
          sourceLabel: 'The Undead',
          max: proficiencyBonus,
          recharge: 'long',
          note: `BA: 1d10+${level} Temp HP, Frighten on hit, Frightened immune`,
        });
      }
      if (subclassUnlocked && /\bundying\b/.test(subName) && level >= 6) {
        push({
          id: 'warlock-defy-death',
          name: 'Defy Death',
          sourceLabel: 'The Undying',
          max: 1,
          recharge: 'long',
          note: `Regain 1d8+${Math.max(1, abilities.con.modifier)} HP on Death Save / Spare the Dying`,
        });
      }
      if (subclassUnlocked && /\bvestige\b/.test(subName)) {
        push({
          id: 'warlock-vestige-divine-power',
          name: 'Vestige Divine Power',
          sourceLabel: 'Vestige Patron',
          max: 1,
          recharge: level >= 6 ? 'short' : 'long',
          note: 'BA: Vestige Companion Divine Power (recharges on Magical Cunning at Lv 6+)',
        });
        if (level >= 10) {
          push({
            id: 'warlock-vestige-recovery',
            name: 'Vestige Recovery',
            sourceLabel: 'Vestige Patron Lv 10',
            max: 1,
            recharge: 'long',
            note: 'Reaction + Pact slot: restore Vestige to max HP & teleport 30 ft',
          });
        }
        if (level >= 14) {
          push({
            id: 'warlock-vestige-semblance',
            name: 'Semblance of Life',
            sourceLabel: 'Vestige Patron Lv 14',
            max: 1,
            recharge: 'long',
            note: 'Action: transform Vestige into Celestial/Fiendish/Undead Spirit (1 hr)',
          });
        }
      }
    }

    // 11. Ranger (2024 Favored Enemy free Hunter's Mark casts & Subclass Pools)
    if (className === 'ranger') {
      if (clsIs2024) {
        const hmUses =
          level >= 17 ? 6 : level >= 13 ? 5 : level >= 9 ? 4 : level >= 5 ? 3 : 2;
        push({
          id: 'ranger-favored-enemy',
          name: "Favored Enemy (Hunter's Mark)",
          sourceLabel: `Ranger Lv ${level}`,
          max: hmUses,
          recharge: 'long',
          note: "Free Hunter's Mark casts (always prepared)",
        });
      }

      if (subclassUnlocked && subName.includes('gloom stalker') && subIs2024) {
        push({
          id: 'ranger-dreadful-strike',
          name: 'Dreadful Strike',
          sourceLabel: 'Gloom Stalker (2024)',
          max: Math.max(1, abilities.wis.modifier),
          recharge: 'long',
          note: `+${level >= 11 ? '2d8' : '2d6'} Psychic on hit (1/turn)`,
        });
      }

      if (subclassUnlocked && subName.includes('horizon walker')) {
        push({
          id: 'ranger-detect-portal',
          name: 'Detect Portal',
          sourceLabel: 'Horizon Walker',
          max: 1,
          recharge: 'short',
          note: 'Sense planar portal (1 mile)',
        });
      }

      if (subclassUnlocked && subName.includes('monster slayer')) {
        push({
          id: 'ranger-hunters-sense',
          name: "Hunter's Sense",
          sourceLabel: 'Monster Slayer',
          max: Math.max(1, abilities.wis.modifier),
          recharge: 'long',
          note: 'Learn immunities/resistances (60 ft)',
        });
      }

      if (subclassUnlocked && subName.includes('winter walker')) {
        if (level >= 7) {
          push({
            id: 'ranger-fortifying-soul',
            name: 'Fortifying Soul',
            sourceLabel: 'Winter Walker',
            max: 1,
            recharge: 'long',
            note: `Heal ${Math.max(1, abilities.wis.modifier)} allies 1d10+${level} HP`,
          });
        }
        if (level >= 11) {
          push({
            id: 'ranger-chilling-retribution',
            name: 'Chilling Retribution',
            sourceLabel: 'Winter Walker',
            max: Math.max(1, abilities.wis.modifier),
            recharge: 'long',
            note: 'Reaction: WIS save or Stunned',
          });
        }
        if (level >= 15) {
          push({
            id: 'ranger-frozen-haunt',
            name: 'Frozen Haunt',
            sourceLabel: 'Winter Walker',
            max: 1,
            recharge: 'long',
            note: "Ghostly form on Hunter's Mark",
          });
        }
      }
    }

    // 11b. Rogue Subclass Pools (Soulknife, Phantom, Scion of the Three)
    if (className === 'rogue' && subclassUnlocked) {
      if (subName.includes('soulknife')) {
        const psiCount = subIs2024
          ? level >= 17
            ? 12
            : level >= 13
              ? 10
              : level >= 9
                ? 8
                : level >= 5
                  ? 6
                  : 4
          : proficiencyBonus * 2;
        const psiDie = level >= 17 ? 'd12' : level >= 11 ? 'd10' : level >= 5 ? 'd8' : 'd6';
        push({
          id: 'rogue-psionic-energy-dice',
          name: 'Psionic Energy Dice',
          sourceLabel: 'Soulknife',
          max: psiCount,
          recharge: 'short-1-long-all',
          note: psiDie,
        });
      }

      if (subName.includes('phantom')) {
        const halfSneak = Math.max(1, Math.ceil(Math.ceil(level / 2) / 2));
        push({
          id: 'rogue-wails-from-the-grave',
          name: 'Wails from the Grave',
          sourceLabel: 'Phantom',
          max: proficiencyBonus,
          recharge: 'long',
          note: `${halfSneak}d6 Necrotic to 2nd target (30 ft)`,
        });
        if (level >= 9) {
          push({
            id: 'rogue-soul-trinkets',
            name: 'Soul Trinkets',
            sourceLabel: 'Phantom Lv 9',
            max: proficiencyBonus,
            recharge: 'long',
            note: 'Adv. CON & Death saves · fuel Wails',
          });
        }
      }

      if (subName.includes('scion of the three')) {
        push({
          id: 'rogue-bloodthirst',
          name: 'Bloodthirst',
          sourceLabel: 'Scion of the Three',
          max: Math.max(1, abilities.int.modifier),
          recharge: level >= 17 ? 'short-1-long-all' : 'long',
          note: 'Reaction: teleport 30 ft to Bloodied foe & melee atk',
        });
      }
    }

    // 12. Artificer (Flash of Genius at Level 7+ & Subclass Pools)
    if (className === 'artificer') {
      if (level >= 7) {
        push({
          id: 'artificer-flash-of-genius',
          name: 'Flash of Genius',
          sourceLabel: `Artificer Lv ${level}`,
          max: Math.max(1, abilities.int.modifier),
          recharge: 'long',
          note: `+${Math.max(1, abilities.int.modifier)} to check/save (Reaction)`,
        });
      }
      if (subclassUnlocked && subName.includes('armorer')) {
        push({
          id: 'artificer-defensive-field',
          name: 'Defensive Field (Guardian)',
          sourceLabel: 'Armorer',
          max: proficiencyBonus,
          recharge: 'long',
          note: `BA: ${level} Temp HP`,
        });
      }
      if (subclassUnlocked && subName.includes('artillerist')) {
        push({
          id: 'artificer-eldritch-cannon-free',
          name: 'Eldritch Cannon (Free)',
          sourceLabel: 'Artillerist',
          max: 1,
          recharge: 'long',
          note: 'Extra summons cost 1 slot',
        });
      }
      if (subclassUnlocked && subName.includes('cartographer')) {
        push({
          id: 'artificer-illuminated-cartography',
          name: 'Illuminated Cartography',
          sourceLabel: 'Cartographer',
          max: Math.max(1, abilities.int.modifier),
          recharge: 'long',
          note: 'Free Faerie Fire casts',
        });
      }
    }
  }

  // 12. Feat-Granted Resources (Origin Feats & General Feats)
  const seenFeatResources = new Set<string>();
  for (const feat of activeFeats) {
    const key = normalizeOverlayFeatureId(feat.id || feat.name);
    if (seenFeatResources.has(key)) continue;
    seenFeatResources.add(key);

    if (key === 'lucky') {
      push({
        id: 'feat-lucky',
        name: 'Luck Points',
        sourceLabel: 'Lucky Feat',
        max: ruleset === '2024' ? proficiencyBonus : 3,
        recharge: 'long',
        note: ruleset === '2024' ? 'Adv. / impose Disadv.' : 'Reroll d20',
      });
    } else if (key === 'fey-touched') {
      push({
        id: 'feat-fey-touched-misty',
        name: 'Fey Touched (Misty Step)',
        sourceLabel: 'Fey Touched Feat',
        max: 1,
        recharge: 'long',
      });
      push({
        id: 'feat-fey-touched-spell',
        name: 'Fey Touched (1st-Lv Spell)',
        sourceLabel: 'Fey Touched Feat',
        max: 1,
        recharge: 'long',
      });
    } else if (key === 'shadow-touched') {
      push({
        id: 'feat-shadow-touched-invis',
        name: 'Shadow Touched (Invisibility)',
        sourceLabel: 'Shadow Touched Feat',
        max: 1,
        recharge: 'long',
      });
      push({
        id: 'feat-shadow-touched-spell',
        name: 'Shadow Touched (1st-Lv Spell)',
        sourceLabel: 'Shadow Touched Feat',
        max: 1,
        recharge: 'long',
      });
    } else if (key === 'magic-initiate') {
      push({
        id: 'feat-magic-initiate',
        name: 'Magic Initiate (Free 1st-Lv Cast)',
        sourceLabel: 'Magic Initiate Feat',
        max: 1,
        recharge: 'long',
      });
    } else if (key === 'martial-adept') {
      push({
        id: 'feat-martial-adept',
        name: 'Superiority Die (Martial Adept)',
        sourceLabel: 'Martial Adept Feat',
        max: 1,
        recharge: 'short',
        note: 'd6',
      });
    } else if (key === 'metamagic-adept') {
      push({
        id: 'feat-metamagic-adept',
        name: 'Sorcery Points (Metamagic Adept)',
        sourceLabel: 'Metamagic Adept Feat',
        max: 2,
        recharge: 'long',
      });
    } else if (key === 'chef') {
      push({
        id: 'feat-chef',
        name: 'Chef Special Treats',
        sourceLabel: 'Chef Feat',
        max: proficiencyBonus,
        recharge: 'long',
        note: `+${proficiencyBonus} Temp HP each`,
      });
    } else if (key === 'healer' && ruleset === '2014') {
      push({
        id: 'feat-healer',
        name: "Healer's Kit Uses",
        sourceLabel: 'Healer Feat',
        max: 10,
        recharge: 'long',
        note: '1d6 + 4 + HD HP',
      });
    }
  }

  // 13. Equipped/Attuned Charge-Based Magic Items (e.g., Staff of Power, Wand of Fireballs)
  for (const itemRes of magicChargeResources) {
    push({
      id: itemRes.id,
      name: `${itemRes.name} Charges`,
      sourceLabel: 'Magic Item',
      max: itemRes.charges,
      recharge: 'long',
      note: itemRes.rechargeNote,
    });
  }

  // R7: In 2014 PHB (p. 164), multiclass Cleric + Paladin share a single Channel Divinity pool
  // equal to max(clericMax, paladinMax). In 2024 rules, they remain separate pools.
  if (ruleset === '2014') {
    const clericCdIdx = resources.findIndex((r) => r.id === 'cleric-channel-divinity');
    const paladinCdIdx = resources.findIndex((r) => r.id === 'paladin-channel-divinity');
    if (clericCdIdx >= 0 && paladinCdIdx >= 0) {
      const clericCd = resources[clericCdIdx];
      const paladinCd = resources[paladinCdIdx];
      const sharedMax = Math.max(clericCd.max, paladinCd.max);
      const expended = Math.min(
        sharedMax,
        Math.max(
          0,
          Math.floor(
            expendedResources['channel-divinity'] ??
              expendedResources['cleric-channel-divinity'] ??
              expendedResources['paladin-channel-divinity'] ??
              0
          )
        )
      );
      const firstIdx = Math.min(clericCdIdx, paladinCdIdx);
      const secondIdx = Math.max(clericCdIdx, paladinCdIdx);
      resources.splice(secondIdx, 1);
      resources[firstIdx] = {
        id: 'channel-divinity',
        name: 'Channel Divinity',
        sourceLabel: `${clericCd.sourceLabel} / ${paladinCd.sourceLabel} (Shared)`,
        max: sharedMax,
        expended,
        remaining: Math.max(0, sharedMax - expended),
        recharge: 'short',
        note: '2014 Multiclass: Cleric & Paladin share uses',
      };
    }
  }

  return resources;
}

/**
 * Compute updated `expendedHitDice` after a Long Rest:
 * - 2024 rules: recovers ALL spent Hit Dice.
 * - 2014 rules: recovers half total Hit Dice (rounded down, minimum 1), prioritizing largest dice first.
 */
export function computeHitDiceAfterLongRest(
  pools: ComputedHitDiePool[],
  ruleset: Ruleset
): Record<string, number> {
  if (ruleset === '2024') return {};

  const totalDice = pools.reduce((sum, p) => sum + p.total, 0);
  let toRecover = Math.max(1, Math.floor(totalDice / 2));

  // Pools are sorted largest die -> smallest die
  const sorted = [...pools].sort((a, b) => b.faces - a.faces);
  const nextExpended: Record<string, number> = {};

  for (const pool of sorted) {
    const recoveredHere = Math.min(pool.expended, toRecover);
    const remainingExpended = pool.expended - recoveredHere;
    toRecover -= recoveredHere;
    if (remainingExpended > 0) {
      nextExpended[pool.die] = remainingExpended;
    }
  }

  return nextExpended;
}

/**
 * 2024 Barbarian Lv 15 Persistent Rage refill helper:
 * When Persistent Rage is unused (0 expended) and Rage has expended uses (> 0),
 * expends Persistent Rage (1/Long Rest) and restores all Rage uses to full (0 expended).
 */
export function applyPersistentRageRefill(
  expendedResources: Record<string, number>
): { changed: boolean; nextExpendedResources: Record<string, number> } {
  const persistentExpended = expendedResources['barbarian-persistent-rage'] ?? 0;
  const rageExpended = expendedResources['barbarian-rage'] ?? 0;
  if (persistentExpended >= 1 || rageExpended <= 0) {
    return { changed: false, nextExpendedResources: expendedResources };
  }
  return {
    changed: true,
    nextExpendedResources: {
      ...expendedResources,
      'barbarian-persistent-rage': 1,
      'barbarian-rage': 0,
    },
  };
}

/**
 * 2024 Barbarian Lv 11 Relentless Rage DC stepper:
 * Starts at DC 10 and increases by +5 after each trigger (capped reasonably at 50),
 * resetting to 10 on Short or Long Rest.
 */
export function incrementRelentlessRageDc(currentDc?: number): number {
  const base =
    typeof currentDc === 'number' && Number.isFinite(currentDc)
      ? Math.max(10, Math.floor(currentDc))
      : 10;
  return Math.min(50, base + 5);
}
