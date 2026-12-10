import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type {
  AbilityKey,
  ArmorCategory,
  CasterProgression,
  CompendiumBackground,
  CompendiumClass,
  CompendiumFeat,
  CompendiumFeature,
  CompendiumItem,
  CompendiumManifest,
  CompendiumOptionalFeature,
  CompendiumRace,
  CompendiumSpell,
  CompendiumSubclass,
  DefenseProfile,
  InnateSpellGrant,
  InvocationPrerequisiteData,
  ItemCategory,
  LanguageChoiceSpec,
  MulticlassProficiencies,
  Ruleset,
  SkillKey,
  SpeciesSpeed,
  SpeciesSubOption,
  SpeciesTrait,
  StartingEquipmentPackage,
  SubclassSpellGrant,
} from '../src/types/compendium.ts';
import type {
  MonsterEntryBlock,
  MonsterIndexEntry,
  MonsterSpellcastingBlock,
  MonsterStatBlock,
} from '../src/types/monster.ts';

const WARN_FILE_BYTES = 15 * 1024 * 1024;
const MAX_FILE_BYTES = 24 * 1024 * 1024;

const SOURCES_2024 = new Set([
  'XPHB',
  'XDMG',
  'XMM',
  'XScreen',
  'FreeRules2024',
  'FRAiF',
  'FRHoF',
  'EFA',
  'LFL',
  'ABH',
  'RHW',
  'AU',
  'PL',
]);

/** Non-official homebrew / UA sources excluded at ingest */
const EXCLUDED_SOURCES = new Set(['WOW', 'UATHEMYSTICCLASS']);

export function isExcludedSource(source: unknown): boolean {
  if (typeof source !== 'string') return false;
  return EXCLUDED_SOURCES.has(source.trim().toUpperCase());
}

const ABILITY_KEYS: readonly AbilityKey[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

const SKILL_MAP: Record<string, SkillKey> = {
  acrobatics: 'acrobatics',
  'animal handling': 'animal_handling',
  animal_handling: 'animal_handling',
  arcana: 'arcana',
  athletics: 'athletics',
  deception: 'deception',
  history: 'history',
  insight: 'insight',
  intimidation: 'intimidation',
  investigation: 'investigation',
  medicine: 'medicine',
  nature: 'nature',
  perception: 'perception',
  performance: 'performance',
  persuasion: 'persuasion',
  religion: 'religion',
  'sleight of hand': 'sleight_of_hand',
  sleight_of_hand: 'sleight_of_hand',
  stealth: 'stealth',
  survival: 'survival',
};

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

const SPELL_SCHOOL_MAP: Record<string, string> = {
  A: 'Abjuration',
  C: 'Conjuration',
  D: 'Divination',
  E: 'Enchantment',
  V: 'Evocation',
  I: 'Illusion',
  N: 'Necromancy',
  T: 'Transmutation',
};

const DAMAGE_TYPE_MAP: Record<string, string> = {
  A: 'Acid',
  B: 'Bludgeoning',
  C: 'Cold',
  F: 'Fire',
  O: 'Force',
  L: 'Lightning',
  N: 'Necrotic',
  P: 'Piercing',
  I: 'Poison',
  Y: 'Psychic',
  R: 'Radiant',
  S: 'Slashing',
  T: 'Thunder',
};

const WEAPON_PROPERTY_MAP: Record<string, string> = {
  A: 'Ammunition',
  F: 'Finesse',
  H: 'Heavy',
  L: 'Light',
  LD: 'Loading',
  R: 'Reach',
  RLD: 'Reload',
  S: 'Special',
  T: 'Thrown',
  '2H': 'Two-Handed',
  V: 'Versatile',
};

const SIZE_MAP: Record<string, string> = {
  T: 'Tiny',
  S: 'Small',
  M: 'Medium',
  L: 'Large',
  H: 'Huge',
  G: 'Gargantuan',
  V: 'Small or Medium',
};

const ALIGNMENT_MAP: Record<string, string> = {
  L: 'Lawful',
  N: 'Neutral',
  NX: 'Neutral',
  NY: 'Neutral',
  C: 'Chaotic',
  G: 'Good',
  E: 'Evil',
  U: 'Unaligned',
  A: 'Any Alignment',
};

const ABILITY_FULL_NAME_MAP: Record<string, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};

const SKIPPED_RACE_ENTRY_NAMES = new Set(['age', 'alignment', 'size', 'speed', 'languages']);

const COPY_NON_INHERITED_FIELDS = new Set([
  '_copy',
  'page',
  'otherSources',
  'reprintedAs',
  'srd',
  'srd52',
  'basicRules',
  'basicRules2024',
  'fluff',
]);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type RawRecord = Record<string, any>;

type EntryRefResolver = (kind: 'classFeature' | 'subclassFeature', ref: string) => RawRecord | null;

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function titleCase(str: string): string {
  return str
    .split(/\s+/)
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

export function detectEdition(entry: RawRecord, fallbackSource?: string): Ruleset {
  if (entry.edition === 'one') return '2024';
  if (entry.edition === 'classic') return '2014';
  if (entry.basicRules2024 === true) return '2024';
  const source = String(entry.source ?? fallbackSource ?? '');
  if (SOURCES_2024.has(source)) return '2024';
  if (Array.isArray(entry.otherSources)) {
    for (const os of entry.otherSources) {
      const osSrc = typeof os === 'string' ? os : String((os as RawRecord)?.source ?? '');
      if (SOURCES_2024.has(osSrc)) return '2024';
    }
  }
  return '2014';
}

export function stripFiveToolsTags(text: string): string {
  if (!text || !text.includes('{@')) return text;

  let current = text;
  const tagRegex = /\{@([a-zA-Z0-9]+)(?:\s+([^{}]*))?\}/g;

  for (let pass = 0; pass < 10; pass++) {
    let changed = false;
    current = current.replace(tagRegex, (_match, rawTag: string, rawBody = '') => {
      changed = true;
      const tag = rawTag.toLowerCase();
      const body = rawBody.trim();
      const parts = body.split('|');

      switch (tag) {
        case 'h':
          return 'Hit: ';
        case 'm':
          return 'Miss: ';
        case 'hom':
          return 'Hit or Miss: ';
        case 'dc':
          return `DC ${parts[0] ?? ''}`;
        case 'hit': {
          const val = parts[0] ?? '0';
          return val.startsWith('+') || val.startsWith('-') ? val : `+${val}`;
        }
        case 'hityourspellattack':
          return parts[0] || 'your spell attack modifier';
        case 'atk': {
          const code = (parts[0] ?? '').toLowerCase();
          const map: Record<string, string> = {
            mw: 'Melee Weapon Attack:',
            rw: 'Ranged Weapon Attack:',
            ms: 'Melee Spell Attack:',
            rs: 'Ranged Spell Attack:',
            'mw,rw': 'Melee or Ranged Weapon Attack:',
            'ms,rs': 'Melee or Ranged Spell Attack:',
            'mw,rs': 'Melee Weapon or Ranged Spell Attack:',
            'rw,ms': 'Ranged Weapon or Melee Spell Attack:',
            aw: 'Area Weapon Attack:',
          };
          return map[code] ?? 'Attack:';
        }
        case 'atkr': {
          const code = (parts[0] ?? '').toLowerCase();
          const map: Record<string, string> = {
            m: 'Melee Attack Roll:',
            r: 'Ranged Attack Roll:',
            'm,r': 'Melee or Ranged Attack Roll:',
            ms: 'Melee Spell Attack Roll:',
            rs: 'Ranged Spell Attack Roll:',
            'ms,rs': 'Melee or Ranged Spell Attack Roll:',
          };
          return map[code] ?? 'Attack Roll:';
        }
        case 'actsave': {
          const ab = (parts[0] ?? '').toLowerCase();
          const full = ABILITY_FULL_NAME_MAP[ab] ?? ab.toUpperCase();
          return `${full} Saving Throw:`;
        }
        case 'actsavefail':
          return 'Failure:';
        case 'actsavesuccess':
          return 'Success:';
        case 'actsavesuccessorfail':
          return 'Failure or Success:';
        case 'actsavefailby':
          return `Failure by ${parts[0] || '5'} or More:`;
        case 'acttrigger':
          return 'Trigger:';
        case 'actresponse':
          return parts[0] === 'd' ? 'Response—' : 'Response:';
        case 'recharge':
          return parts[0] ? `(Recharge ${parts[0]}-6)` : '(Recharge 6)';
        case 'chance':
          return `${parts[0] ?? ''}%`;
        case 'scaledamage':
        case 'scaledice':
          return parts[2] ?? parts[0] ?? '';
        case 'dice':
        case 'damage':
        case 'd20':
          return parts[1] || parts[0] || '';
        case 'link':
        case '5etools':
        case 'filter':
          return parts[0] ?? '';
        case 'note':
          return parts[0] ? `(${parts[0]})` : '';
        case 'b':
        case 'bold':
        case 'i':
        case 'italic':
        case 'u':
        case 's':
        case 'strike':
        case 'code':
        case 'color':
        case 'highlight':
          return parts[0] ?? '';
        case 'classfeature':
        case 'subclassfeature':
          return parts[4] || parts[0] || '';
        default:
          return parts[2] || parts[0] || '';
      }
    });

    if (!changed) break;
  }

  return current.replace(/\s{2,}/g, ' ').trim();
}

/** Recursively flatten 5etools `entries` structures, optionally dereferencing refClassFeature / refSubclassFeature */
export function flattenEntries(
  entries: unknown,
  depth = 0,
  refResolver?: EntryRefResolver,
  seenRefs: Set<string> = new Set()
): string {
  if (!entries || depth > 12) return '';
  if (typeof entries === 'string') return stripFiveToolsTags(entries);
  if (Array.isArray(entries)) {
    return entries
      .map((item) => flattenEntries(item, depth, refResolver, seenRefs))
      .filter(Boolean)
      .join('\n\n');
  }

  if (typeof entries === 'object') {
    const obj = entries as RawRecord;
    const parts: string[] = [];

    if (obj.type === 'list' && Array.isArray(obj.items)) {
      const lines = obj.items
        .map((item: unknown) => {
          if (typeof item === 'string') return `• ${stripFiveToolsTags(item)}`;
          if (item && typeof item === 'object') {
            const rec = item as RawRecord;
            const heading = rec.name ? `${stripFiveToolsTags(String(rec.name))}: ` : '';
            const body = rec.entry
              ? flattenEntries(rec.entry, depth + 1, refResolver, seenRefs)
              : flattenEntries(rec.entries, depth + 1, refResolver, seenRefs);
            return `• ${heading}${body}`.trim();
          }
          return '';
        })
        .filter(Boolean);
      return lines.join('\n');
    }

    if (obj.type === 'table') {
      const caption = obj.caption ? `${stripFiveToolsTags(String(obj.caption))}\n` : '';
      const headers = Array.isArray(obj.colLabels)
        ? obj.colLabels.map((h: unknown) => stripFiveToolsTags(String(h))).join(' | ')
        : '';
      const rows = Array.isArray(obj.rows)
        ? obj.rows
            .map((row: unknown) =>
              Array.isArray(row)
                ? row
                    .map((cell) =>
                      typeof cell === 'string' || typeof cell === 'number'
                        ? stripFiveToolsTags(String(cell))
                        : flattenEntries(cell, depth + 1, refResolver, seenRefs)
                    )
                    .join(' | ')
                : ''
            )
            .filter(Boolean)
            .join('\n')
        : '';
      return [caption.trim(), headers, rows].filter(Boolean).join('\n');
    }

    if (obj.type === 'refClassFeature' || obj.type === 'refSubclassFeature') {
      const refKind = obj.type === 'refClassFeature' ? 'classFeature' : 'subclassFeature';
      const ref = String(obj.classFeature ?? obj.subclassFeature ?? '');
      const name = ref.split('|')[0];
      if (refResolver && ref && !seenRefs.has(ref.toLowerCase())) {
        seenRefs.add(ref.toLowerCase());
        const target = refResolver(refKind, ref);
        if (target && target.entries) {
          const body = flattenEntries(target.entries, depth + 1, refResolver, seenRefs);
          return body ? `${name}.\n${body}` : name;
        }
      }
      return name ? `${name}` : '';
    }

    if (obj.type === 'refOptionalfeature') {
      const ref = String(obj.optionalfeature ?? '');
      const name = ref.split('|')[0];
      return name ? `${name}` : '';
    }

    if (obj.type === 'refFeat') {
      const ref = String(obj.feat ?? '');
      const name = ref.split('|')[0];
      return name ? `${name}` : '';
    }

    if (obj.name) {
      parts.push(`${stripFiveToolsTags(String(obj.name))}.`);
    }
    if (obj.entry) {
      parts.push(flattenEntries(obj.entry, depth + 1, refResolver, seenRefs));
    }
    if (obj.entries) {
      parts.push(flattenEntries(obj.entries, depth + 1, refResolver, seenRefs));
    }
    if (obj.items) {
      parts.push(flattenEntries({ type: 'list', items: obj.items }, depth + 1, refResolver, seenRefs));
    }

    return parts.filter(Boolean).join(' ');
  }

  return '';
}

function deepClone<T>(val: T): T {
  return JSON.parse(JSON.stringify(val));
}

function applySingleMod(target: unknown, mod: RawRecord | string): unknown {
  if (mod === 'remove') return undefined;
  if (!mod || typeof mod !== 'object') return target;

  const mode = mod.mode;

  if (mode === 'replaceTxt' && typeof mod.replace === 'string') {
    const flags = typeof mod.flags === 'string' ? mod.flags : 'g';
    const re = new RegExp(mod.replace, flags);
    const replacement = String(mod.with ?? '');
    const transform = (node: unknown): unknown => {
      if (typeof node === 'string') return node.replace(re, replacement);
      if (Array.isArray(node)) return node.map(transform);
      if (node && typeof node === 'object') {
        const out: RawRecord = {};
        for (const [k, v] of Object.entries(node as RawRecord)) {
          out[k] = transform(v);
        }
        return out;
      }
      return node;
    };
    return transform(target);
  }

  const arr = Array.isArray(target) ? [...target] : [];
  const items = Array.isArray(mod.items) ? mod.items : mod.items !== undefined ? [mod.items] : [];

  switch (mode) {
    case 'appendArr':
      return [...arr, ...items];
    case 'prependArr':
      return [...items, ...arr];
    case 'appendIfNotExistsArr': {
      const existing = new Set(arr.map((x) => JSON.stringify(x)));
      for (const item of items) {
        const key = JSON.stringify(item);
        if (!existing.has(key)) {
          arr.push(item);
          existing.add(key);
        }
      }
      return arr;
    }
    case 'insertArr': {
      const idx =
        typeof mod.index === 'number' ? Math.max(0, Math.min(arr.length, mod.index)) : arr.length;
      arr.splice(idx, 0, ...items);
      return arr;
    }
    case 'removeArr': {
      const names = new Set(
        (Array.isArray(mod.names) ? mod.names : mod.names ? [mod.names] : []).map((n: unknown) =>
          String(n).toLowerCase()
        )
      );
      const itemStrings = new Set(items.map((x: unknown) => JSON.stringify(x)));
      return arr.filter((el) => {
        if (el && typeof el === 'object' && 'name' in (el as RawRecord)) {
          if (names.has(String((el as RawRecord).name).toLowerCase())) return false;
        }
        if (typeof el === 'string' && names.has(el.toLowerCase())) return false;
        if (itemStrings.has(JSON.stringify(el))) return false;
        return true;
      });
    }
    case 'replaceArr': {
      const targetName =
        typeof mod.replace === 'string'
          ? mod.replace.toLowerCase()
          : mod.replace && typeof mod.replace === 'object' && 'name' in mod.replace
            ? String(mod.replace.name).toLowerCase()
            : null;
      const idx =
        typeof mod.replace === 'object' && mod.replace !== null && typeof mod.replace.index === 'number'
          ? mod.replace.index
          : arr.findIndex((el) => {
              if (!targetName) return false;
              if (typeof el === 'string') return el.toLowerCase() === targetName;
              if (el && typeof el === 'object' && 'name' in (el as RawRecord)) {
                return String((el as RawRecord).name).toLowerCase() === targetName;
              }
              return false;
            });
      if (idx >= 0 && idx < arr.length) {
        arr.splice(idx, 1, ...items);
      }
      return arr;
    }
    default:
      return target;
  }
}

const MONSTER_SKILL_ABILITY: Record<string, AbilityKey> = {
  acrobatics: 'dex',
  'animal handling': 'wis',
  arcana: 'int',
  athletics: 'str',
  deception: 'cha',
  history: 'int',
  insight: 'wis',
  intimidation: 'cha',
  investigation: 'int',
  medicine: 'wis',
  nature: 'int',
  perception: 'wis',
  performance: 'cha',
  persuasion: 'cha',
  religion: 'int',
  'sleight of hand': 'dex',
  stealth: 'dex',
  survival: 'wis',
};

function crToProficiencyBonus(rawCr: unknown): number {
  const crStr =
    typeof rawCr === 'string'
      ? rawCr
      : rawCr && typeof rawCr === 'object' && 'cr' in (rawCr as RawRecord)
        ? String((rawCr as RawRecord).cr)
        : '0';
  const val = crStr.includes('/')
    ? Number(crStr.split('/')[0]) / (Number(crStr.split('/')[1]) || 1)
    : Number(crStr) || 0;
  if (val >= 29) return 9;
  if (val >= 25) return 8;
  if (val >= 21) return 7;
  if (val >= 17) return 6;
  if (val >= 13) return 5;
  if (val >= 9) return 4;
  if (val >= 5) return 3;
  return 2;
}

function applyRootObjectMod(record: RawRecord, mod: RawRecord | string): void {
  if (!mod || typeof mod !== 'object') return;
  const mode = mod.mode;

  if (mode === 'setProp' && typeof mod.prop === 'string' && mod.prop) {
    if (mod.value === null || mod.value === undefined) {
      delete record[mod.prop];
    } else {
      record[mod.prop] = deepClone(mod.value);
    }
    return;
  }

  if (mode === 'addSkills' && mod.skills && typeof mod.skills === 'object') {
    const pb = crToProficiencyBonus(record.cr);
    const skillObj: RawRecord =
      record.skill && typeof record.skill === 'object' ? { ...record.skill } : {};
    for (const [skillName, mult] of Object.entries(mod.skills as RawRecord)) {
      if (typeof mult === 'string' && /^[+-]\d+$/.test(mult.trim())) {
        skillObj[skillName.toLowerCase()] = mult.trim();
        continue;
      }
      const abKey = MONSTER_SKILL_ABILITY[skillName.toLowerCase()];
      const score = abKey && typeof record[abKey] === 'number' ? Number(record[abKey]) : 10;
      const abMod = Math.floor((score - 10) / 2);
      const total = abMod + Math.round(Number(mult || 1) * pb);
      skillObj[skillName.toLowerCase()] = total >= 0 ? `+${total}` : `${total}`;
    }
    record.skill = skillObj;
    return;
  }

  if (
    (mode === 'replaceSpells' || mode === 'addSpells' || mode === 'removeSpells') &&
    Array.isArray(record.spellcasting) &&
    record.spellcasting.length > 0
  ) {
    const scList = record.spellcasting as RawRecord[];
    const targetSc = scList[0];

    const normSpellKey = (s: string) =>
      stripFiveToolsTags(String(s)).split('|')[0].trim().toLowerCase();

    if (mode === 'replaceSpells') {
      const replaceInArray = (arr: unknown, reps: RawRecord[]) => {
        if (!Array.isArray(arr)) return arr;
        return arr.map((el) => {
          if (typeof el !== 'string') return el;
          const elKey = normSpellKey(el);
          for (const rep of reps) {
            if (typeof rep.replace === 'string' && normSpellKey(rep.replace) === elKey) {
              return typeof rep.with === 'string' ? rep.with : el;
            }
          }
          return el;
        });
      };

      if (mod.spells && typeof mod.spells === 'object' && targetSc.spells && typeof targetSc.spells === 'object') {
        for (const [lv, reps] of Object.entries(mod.spells as RawRecord)) {
          const repList = Array.isArray(reps) ? reps : [reps];
          if (targetSc.spells[lv]?.spells) {
            targetSc.spells[lv].spells = replaceInArray(targetSc.spells[lv].spells, repList);
          }
        }
      }
      for (const bucket of ['will', 'daily', 'rest', 'ritual'] as const) {
        if (!mod[bucket] || !targetSc[bucket]) continue;
        if (Array.isArray(targetSc[bucket])) {
          const repList = Array.isArray(mod[bucket]) ? mod[bucket] : [mod[bucket]];
          targetSc[bucket] = replaceInArray(targetSc[bucket], repList);
        } else if (typeof targetSc[bucket] === 'object' && typeof mod[bucket] === 'object') {
          for (const [freq, reps] of Object.entries(mod[bucket] as RawRecord)) {
            const repList = Array.isArray(reps) ? reps : [reps];
            if (targetSc[bucket][freq]) {
              targetSc[bucket][freq] = replaceInArray(targetSc[bucket][freq], repList);
            }
          }
        }
      }
      return;
    }

    if (mode === 'addSpells') {
      if (mod.spells && typeof mod.spells === 'object') {
        if (!targetSc.spells || typeof targetSc.spells !== 'object') targetSc.spells = {};
        for (const [lv, spec] of Object.entries(mod.spells as RawRecord)) {
          const toAdd = Array.isArray((spec as RawRecord)?.spells)
            ? ((spec as RawRecord).spells as string[])
            : Array.isArray(spec)
              ? (spec as string[])
              : [];
          if (!targetSc.spells[lv]) targetSc.spells[lv] = { spells: [] };
          const cur = Array.isArray(targetSc.spells[lv].spells)
            ? [...targetSc.spells[lv].spells]
            : [];
          const seen = new Set(cur.map((s) => normSpellKey(String(s))));
          for (const sp of toAdd) {
            if (!seen.has(normSpellKey(sp))) {
              cur.push(sp);
              seen.add(normSpellKey(sp));
            }
          }
          targetSc.spells[lv].spells = cur;
        }
      }
      for (const bucket of ['will', 'daily', 'rest'] as const) {
        if (!mod[bucket]) continue;
        if (bucket === 'will' && Array.isArray(mod.will)) {
          const cur = Array.isArray(targetSc.will) ? [...targetSc.will] : [];
          for (const sp of mod.will) if (!cur.includes(sp)) cur.push(sp);
          targetSc.will = cur;
        } else if (typeof mod[bucket] === 'object') {
          if (!targetSc[bucket] || typeof targetSc[bucket] !== 'object') targetSc[bucket] = {};
          for (const [freq, list] of Object.entries(mod[bucket] as RawRecord)) {
            if (!Array.isArray(list)) continue;
            const cur = Array.isArray(targetSc[bucket][freq]) ? [...targetSc[bucket][freq]] : [];
            for (const sp of list) if (!cur.includes(sp)) cur.push(sp);
            targetSc[bucket][freq] = cur;
          }
        }
      }
      return;
    }

    if (mode === 'removeSpells') {
      const filterOut = (arr: unknown, remList: unknown) => {
        if (!Array.isArray(arr) || !Array.isArray(remList)) return arr;
        const remSet = new Set(remList.map((s) => normSpellKey(String(s))));
        return arr.filter((el) => typeof el !== 'string' || !remSet.has(normSpellKey(el)));
      };
      if (mod.spells && typeof mod.spells === 'object' && targetSc.spells) {
        for (const [lv, rem] of Object.entries(mod.spells as RawRecord)) {
          if (targetSc.spells[lv]?.spells) {
            targetSc.spells[lv].spells = filterOut(targetSc.spells[lv].spells, rem);
          }
        }
      }
      for (const bucket of ['will', 'daily', 'rest'] as const) {
        if (!mod[bucket] || !targetSc[bucket]) continue;
        if (Array.isArray(targetSc[bucket])) {
          targetSc[bucket] = filterOut(targetSc[bucket], mod[bucket]);
        } else if (typeof targetSc[bucket] === 'object' && typeof mod[bucket] === 'object') {
          for (const [freq, rem] of Object.entries(mod[bucket] as RawRecord)) {
            if (targetSc[bucket][freq]) {
              targetSc[bucket][freq] = filterOut(targetSc[bucket][freq], rem);
            }
          }
        }
      }
    }
  }
}

function applyCopyMods(record: RawRecord, mods: RawRecord): void {
  for (const [prop, modSpec] of Object.entries(mods)) {
    if (prop === '_') {
      const modList = Array.isArray(modSpec) ? modSpec : [modSpec];
      for (const singleMod of modList) {
        applyRootObjectMod(record, singleMod);
      }
      continue;
    }

    if (prop === '*') {
      const modList = Array.isArray(modSpec) ? modSpec : [modSpec];
      for (const singleMod of modList) {
        for (const key of Object.keys(record)) {
          record[key] = applySingleMod(record[key], singleMod);
        }
      }
      continue;
    }

    const modList = Array.isArray(modSpec) ? modSpec : [modSpec];
    let value = record[prop];
    for (const singleMod of modList) {
      value = applySingleMod(value, singleMod);
    }
    if (value === undefined) {
      delete record[prop];
    } else {
      record[prop] = value;
    }
  }
}

export function resolveCopyInheritance(
  items: RawRecord[],
  keyFn: (item: RawRecord) => string
): RawRecord[] {
  const byKey = new Map<string, RawRecord>();
  for (const item of items) {
    byKey.set(keyFn(item), item);
  }

  const cache = new Map<string, RawRecord>();

  const resolveItem = (item: RawRecord, visiting: Set<string>): RawRecord => {
    const key = keyFn(item);
    const cached = cache.get(key);
    if (cached) return deepClone(cached);

    if (!item._copy || typeof item._copy !== 'object') {
      const clean = deepClone(item);
      cache.set(key, clean);
      return deepClone(clean);
    }

    if (visiting.has(key)) {
      const fallback = deepClone(item);
      delete fallback._copy;
      return fallback;
    }

    visiting.add(key);

    const copySpec = item._copy as RawRecord;
    const parentLookup: RawRecord = {
      name: copySpec.name ?? item.name,
      source: copySpec.source ?? item.source,
      raceName: copySpec.raceName ?? item.raceName,
      raceSource: copySpec.raceSource ?? item.raceSource,
      className: copySpec.className ?? item.className,
      classSource: copySpec.classSource ?? item.classSource,
      shortName: copySpec.shortName ?? item.shortName,
      subclassShortName: copySpec.subclassShortName ?? item.subclassShortName,
      subclassSource: copySpec.subclassSource ?? item.subclassSource,
      level: copySpec.level ?? item.level,
    };

    const parentKey = keyFn(parentLookup);
    const rawParent = byKey.get(parentKey);

    let base: RawRecord = {};
    if (rawParent) {
      base = resolveItem(rawParent, visiting);
      const preserve = (copySpec._preserve ?? {}) as Record<string, boolean>;
      for (const field of COPY_NON_INHERITED_FIELDS) {
        if (!preserve[field]) {
          delete base[field];
        }
      }
    }

    if (copySpec._mod && typeof copySpec._mod === 'object') {
      applyCopyMods(base, copySpec._mod as RawRecord);
    }

    for (const [field, value] of Object.entries(item)) {
      if (field === '_copy') continue;
      base[field] = deepClone(value);
    }

    visiting.delete(key);
    cache.set(key, base);
    return deepClone(base);
  };

  return items.map((item) => resolveItem(item, new Set()));
}

function normalizeSkill(raw: string): SkillKey | null {
  const cleaned = raw.trim().toLowerCase();
  return SKILL_MAP[cleaned] ?? null;
}

function mapCasterProgression(raw?: string): CasterProgression {
  switch (raw) {
    case 'full':
      return 'full';
    case '1/2':
      return 'half';
    case '1/3':
      return 'third';
    case 'pact':
      return 'pact';
    case 'artificer':
      return 'artificer';
    default:
      return 'none';
  }
}

function normalizeAbilityList(raw: unknown): AbilityKey[] {
  if (!Array.isArray(raw)) return [];
  const out: AbilityKey[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && ABILITY_KEYS.includes(item as AbilityKey)) {
      out.push(item as AbilityKey);
    } else if (item && typeof item === 'object') {
      for (const k of Object.keys(item as RawRecord)) {
        if (ABILITY_KEYS.includes(k as AbilityKey) && !out.includes(k as AbilityKey)) {
          out.push(k as AbilityKey);
        }
      }
    }
  }
  return out;
}

function parseProficiencyList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      if (typeof entry === 'string') return stripFiveToolsTags(entry);
      if (entry && typeof entry === 'object' && 'proficiency' in (entry as RawRecord)) {
        return stripFiveToolsTags(String((entry as RawRecord).proficiency));
      }
      return '';
    })
    .filter(Boolean);
}

function parseClassSkillChoices(startingProfs: RawRecord | undefined): {
  choose: number;
  from: SkillKey[];
} {
  const skills = startingProfs?.skills;
  if (!Array.isArray(skills) || skills.length === 0) {
    return { choose: 2, from: [...ALL_SKILLS] };
  }

  for (const entry of skills) {
    if (entry && typeof entry === 'object') {
      if (entry.any && typeof entry.any === 'number') {
        return { choose: entry.any, from: [...ALL_SKILLS] };
      }
      if (entry.choose && typeof entry.choose === 'object') {
        const count = Number(entry.choose.count ?? 2);
        const from = Array.isArray(entry.choose.from)
          ? (entry.choose.from as string[])
              .map(normalizeSkill)
              .filter((s): s is SkillKey => s !== null)
          : [...ALL_SKILLS];
        return { choose: count, from: from.length > 0 ? from : [...ALL_SKILLS] };
      }
    }
  }

  return { choose: 2, from: [...ALL_SKILLS] };
}

function parseDefenseValues(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string') {
      out.add(titleCase(stripFiveToolsTags(item)));
    } else if (item && typeof item === 'object') {
      const rec = item as RawRecord;
      if (Array.isArray(rec.resist)) {
        for (const r of parseDefenseValues(rec.resist)) out.add(r);
      }
      if (Array.isArray(rec.immune)) {
        for (const r of parseDefenseValues(rec.immune)) out.add(r);
      }
    }
  }
  return [...out];
}

function extractDefenseProfile(rec: RawRecord): Partial<DefenseProfile> | undefined {
  const resistances = parseDefenseValues(rec.resist);
  const immunities = parseDefenseValues(rec.immune);
  const vulnerabilities = parseDefenseValues(rec.vulnerable);
  const conditionImmunities = parseDefenseValues(rec.conditionImmune);
  if (
    resistances.length === 0 &&
    immunities.length === 0 &&
    vulnerabilities.length === 0 &&
    conditionImmunities.length === 0
  ) {
    return undefined;
  }
  return {
    resistances: resistances.length > 0 ? resistances : undefined,
    immunities: immunities.length > 0 ? immunities : undefined,
    vulnerabilities: vulnerabilities.length > 0 ? vulnerabilities : undefined,
    conditionImmunities: conditionImmunities.length > 0 ? conditionImmunities : undefined,
  };
}

function extractRaceBonusFeat(
  rec: RawRecord,
  edition: Ruleset
): 'origin' | 'any' | undefined {
  if (!Array.isArray(rec.feats) || rec.feats.length === 0) return undefined;
  for (const f of rec.feats) {
    if (!f || typeof f !== 'object') continue;
    const obj = f as RawRecord;
    if (obj.anyFromCategory && Array.isArray(obj.anyFromCategory.category)) {
      if (obj.anyFromCategory.category.includes('O')) return 'origin';
      return 'any';
    }
    if (obj.any) {
      return edition === '2024' ? 'origin' : 'any';
    }
  }
  return undefined;
}

const EQUIPMENT_TYPE_DEFAULTS: Record<string, string> = {
  weaponSimple: 'Simple Weapon',
  weaponSimpleMelee: 'Quarterstaff',
  weaponMartial: 'Longsword',
  weaponMartialMelee: 'Longsword',
  focusArcane: 'Arcane Focus',
  focusDruidic: 'Druidic Focus',
  focusHoly: 'Holy Symbol',
  instrumentMusical: 'Lute',
  setGaming: 'Dice Set',
  toolArtisan: "Artisan's Tools",
};

function parseEquipmentEntries(
  rawList: unknown
): { items: Array<{ name: string; quantity: number }>; goldCp: number } {
  const items: Array<{ name: string; quantity: number }> = [];
  let goldCp = 0;
  if (!Array.isArray(rawList)) return { items, goldCp };

  for (const entry of rawList) {
    if (typeof entry === 'string') {
      const name = titleCase(stripFiveToolsTags(entry.split('|')[0]));
      if (name) items.push({ name, quantity: 1 });
    } else if (entry && typeof entry === 'object') {
      const rec = entry as RawRecord;
      if (typeof rec.value === 'number') {
        goldCp += rec.value;
      }
      if (typeof rec.containsValue === 'number') {
        goldCp += rec.containsValue;
      }
      if (typeof rec.item === 'string') {
        const cleanName = rec.displayName
          ? stripFiveToolsTags(String(rec.displayName))
          : titleCase(stripFiveToolsTags(rec.item.split('|')[0]));
        const qty = Math.max(1, Number(rec.quantity ?? 1));
        if (cleanName) items.push({ name: cleanName, quantity: qty });
      } else if (typeof rec.special === 'string') {
        const cleanName = stripFiveToolsTags(rec.special);
        const qty = Math.max(1, Number(rec.quantity ?? 1));
        if (cleanName) items.push({ name: titleCase(cleanName), quantity: qty });
      } else if (typeof rec.equipmentType === 'string') {
        const fallback =
          EQUIPMENT_TYPE_DEFAULTS[rec.equipmentType] ?? titleCase(rec.equipmentType);
        const qty = Math.max(1, Number(rec.quantity ?? 1));
        items.push({ name: fallback, quantity: qty });
      }
    }
  }

  return { items, goldCp };
}

function parseStartingEquipmentPackages(
  rawDefaultData: unknown,
  goldAlternative?: string
): StartingEquipmentPackage[] {
  if (!Array.isArray(rawDefaultData) || rawDefaultData.length === 0) return [];

  // Case 1: 2024 XPHB style — single object with uppercase keys "A", "B", "C"
  if (
    rawDefaultData.length === 1 &&
    rawDefaultData[0] &&
    typeof rawDefaultData[0] === 'object'
  ) {
    const first = rawDefaultData[0] as RawRecord;
    const upperKeys = Object.keys(first).filter((k) => /^[A-Z]$/.test(k));
    if (upperKeys.length > 0) {
      return upperKeys.map((k) => {
        const parsed = parseEquipmentEntries(first[k]);
        const gp = Math.floor(parsed.goldCp / 100);
        const label =
          parsed.items.length === 0 && gp > 0
            ? `Option ${k} (${gp} GP)`
            : `Option ${k}${gp > 0 ? ` (+${gp} GP)` : ''}`;
        return {
          id: k,
          label,
          items: parsed.items,
          goldCp: parsed.goldCp,
        };
      });
    }
  }

  // Case 2: 2014 PHB style — array of { "_", "a", "b", "c" } choice blocks
  const pkgA = { items: [] as Array<{ name: string; quantity: number }>, goldCp: 0 };
  const pkgB = { items: [] as Array<{ name: string; quantity: number }>, goldCp: 0 };
  let hasB = false;

  for (const block of rawDefaultData) {
    if (!block || typeof block !== 'object') continue;
    const rec = block as RawRecord;
    if (rec._) {
      const fixed = parseEquipmentEntries(rec._);
      pkgA.items.push(...fixed.items);
      pkgA.goldCp += fixed.goldCp;
      pkgB.items.push(...fixed.items);
      pkgB.goldCp += fixed.goldCp;
    }
    if (rec.a) {
      const aParsed = parseEquipmentEntries(rec.a);
      pkgA.items.push(...aParsed.items);
      pkgA.goldCp += aParsed.goldCp;
    }
    if (rec.b) {
      hasB = true;
      const bParsed = parseEquipmentEntries(rec.b);
      pkgB.items.push(...bParsed.items);
      pkgB.goldCp += bParsed.goldCp;
    } else if (rec.a) {
      const aParsed = parseEquipmentEntries(rec.a);
      pkgB.items.push(...aParsed.items);
      pkgB.goldCp += aParsed.goldCp;
    }
  }

  const packages: StartingEquipmentPackage[] = [];
  if (pkgA.items.length > 0 || pkgA.goldCp > 0) {
    const gp = Math.floor(pkgA.goldCp / 100);
    packages.push({
      id: 'A',
      label: hasB
        ? `Package A${gp > 0 ? ` (+${gp} GP)` : ''}`
        : `Standard Gear${gp > 0 ? ` (+${gp} GP)` : ''}`,
      items: pkgA.items,
      goldCp: pkgA.goldCp,
    });
  }
  if (hasB && (pkgB.items.length > 0 || pkgB.goldCp > 0)) {
    const gp = Math.floor(pkgB.goldCp / 100);
    packages.push({
      id: 'B',
      label: `Package B${gp > 0 ? ` (+${gp} GP)` : ''}`,
      items: pkgB.items,
      goldCp: pkgB.goldCp,
    });
  }

  // Optional 2014 starting gold alternative (average of e.g. 5d4 * 10 = 125 GP)
  if (goldAlternative) {
    const cleanGold = stripFiveToolsTags(goldAlternative);
    const match = cleanGold.match(/(\d+)d(\d+)\s*[×x*]\s*(\d+)/i);
    if (match) {
      const dice = Number(match[1]);
      const faces = Number(match[2]);
      const mult = Number(match[3]);
      const avgGp = Math.round(dice * ((faces + 1) / 2) * mult);
      packages.push({
        id: 'GOLD',
        label: `Starting Gold (~${avgGp} GP)`,
        items: [],
        goldCp: avgGp * 100,
      });
    }
  }

  return packages;
}

function parseMulticlassProficiencies(mc: RawRecord | undefined): MulticlassProficiencies {
  const gained = mc?.proficienciesGained as RawRecord | undefined;
  if (!gained) {
    return { armor: [], weapons: [], tools: [] };
  }

  const armor = parseProficiencyList(gained.armor);
  const weapons = parseProficiencyList(gained.weapons);
  const tools = parseProficiencyList(gained.tools);

  let skills: MulticlassProficiencies['skills'];
  if (Array.isArray(gained.skills) && gained.skills.length > 0) {
    skills = parseClassSkillChoices({ skills: gained.skills });
  }

  return { armor, weapons, tools, skills };
}

function cleanSpellRefName(raw: string): { name: string; isCantrip: boolean } | null {
  if (!raw || typeof raw !== 'string') return null;
  const isCantrip = raw.includes('#c');
  const beforeHash = raw.split('#')[0];
  const beforePipe = beforeHash.split('|')[0].trim();
  if (!beforePipe || beforePipe.includes('=')) return null;
  return { name: titleCase(beforePipe), isCantrip };
}

/**
 * Parse a single 5etools `additionalSpells` block into normalized `InnateSpellGrant[]`.
 * Handles `known`, `innate`, `will`, `daily`, `rest`, `ritual`, and level keys (`"_"`, `"1"`, `"3"`, `"5"`, ...).
 */
export function parseAdditionalSpellBlock(block: RawRecord): InnateSpellGrant[] {
  const grants: InnateSpellGrant[] = [];
  const seen = new Set<string>();

  const pushGrant = (rawSpell: string, unlockLevel: number, usage: string) => {
    const parsed = cleanSpellRefName(rawSpell);
    if (!parsed) return;
    const finalUsage = parsed.isCantrip && usage === 'Known' ? 'Cantrip' : usage;
    const dedupe = `${parsed.name.toLowerCase()}|${unlockLevel}|${finalUsage}`;
    if (seen.has(dedupe)) return;
    seen.add(dedupe);
    grants.push({
      spellName: parsed.name,
      unlockLevel,
      usage: finalUsage,
    });
  };

  const formatDailyKey = (key: string): string => {
    const clean = key.replace(/e$/i, '');
    if (clean.toLowerCase() === 'pb') return 'PB/Long Rest';
    return `${clean}/Long Rest`;
  };

  const formatRestKey = (key: string): string => {
    const clean = key.replace(/e$/i, '');
    return `${clean}/Short or Long Rest`;
  };

  const walkLevelNode = (node: unknown, unlockLevel: number, defaultUsage: string) => {
    if (!node) return;
    if (typeof node === 'string') {
      pushGrant(node, unlockLevel, defaultUsage);
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) {
        if (typeof item === 'string') pushGrant(item, unlockLevel, defaultUsage);
      }
      return;
    }
    if (typeof node === 'object') {
      const rec = node as RawRecord;
      if (Array.isArray(rec._)) {
        walkLevelNode(rec._, unlockLevel, defaultUsage);
      }
      if (rec.will) {
        walkLevelNode(rec.will, unlockLevel, 'At-will');
      }
      if (rec.ritual) {
        walkLevelNode(rec.ritual, unlockLevel, 'Ritual');
      }
      if (rec.daily && typeof rec.daily === 'object') {
        for (const [freq, spells] of Object.entries(rec.daily as RawRecord)) {
          walkLevelNode(spells, unlockLevel, formatDailyKey(freq));
        }
      }
      if (rec.rest && typeof rec.rest === 'object') {
        for (const [freq, spells] of Object.entries(rec.rest as RawRecord)) {
          walkLevelNode(spells, unlockLevel, formatRestKey(freq));
        }
      }
    }
  };

  const parseSection = (section: unknown, defaultUsage: string) => {
    if (!section || typeof section !== 'object') return;
    for (const [lvKey, node] of Object.entries(section as RawRecord)) {
      const unlockLevel = lvKey === '_' ? 1 : Math.max(1, Number(lvKey) || 1);
      walkLevelNode(node, unlockLevel, defaultUsage);
    }
  };

  parseSection(block.known, 'Known');
  parseSection(block.prepared, 'Prepared');
  parseSection(block.innate, 'At-will');

  return grants.sort((a, b) => a.unlockLevel - b.unlockLevel || a.spellName.localeCompare(b.spellName));
}

function parseSubclassAdditionalSpells(raw: unknown): SubclassSpellGrant[] {
  if (!Array.isArray(raw)) return [];
  const grants: SubclassSpellGrant[] = [];
  const seen = new Set<string>();

  const push = (
    rawSpell: string,
    unlockLevel: number,
    mode: SubclassSpellGrant['mode'],
    usage?: string,
    variant?: string
  ) => {
    const parsed = cleanSpellRefName(rawSpell);
    if (!parsed) return;
    const key = `${parsed.name.toLowerCase()}|${unlockLevel}|${mode}|${(variant ?? '').toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    grants.push({
      spellName: parsed.name,
      unlockLevel,
      mode,
      usage,
      ...(variant ? { variant } : {}),
    });
  };

  const formatFreq = (freq: string, suffix: string): string => {
    const clean = freq.replace(/e$/i, '');
    if (['str', 'dex', 'con', 'int', 'wis', 'cha', 'pb'].includes(clean.toLowerCase())) {
      return `${clean.toUpperCase()}/${suffix}`;
    }
    return `${clean}/${suffix}`;
  };

  const walkNode = (
    node: unknown,
    unlockLevel: number,
    mode: SubclassSpellGrant['mode'],
    defaultUsage?: string,
    variant?: string
  ) => {
    if (!node) return;
    if (typeof node === 'string') {
      push(node, unlockLevel, mode, defaultUsage, variant);
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) {
        if (typeof item === 'string') push(item, unlockLevel, mode, defaultUsage, variant);
      }
      return;
    }
    if (typeof node === 'object') {
      const rec = node as RawRecord;
      if (Array.isArray(rec._)) walkNode(rec._, unlockLevel, mode, defaultUsage, variant);
      if (rec.will) walkNode(rec.will, unlockLevel, mode, 'At-will', variant);
      if (rec.ritual) walkNode(rec.ritual, unlockLevel, mode, 'Ritual', variant);
      if (rec.daily && typeof rec.daily === 'object') {
        for (const [freq, spells] of Object.entries(rec.daily as RawRecord)) {
          walkNode(spells, unlockLevel, mode, formatFreq(freq, 'Long Rest'), variant);
        }
      }
      if (rec.rest && typeof rec.rest === 'object') {
        for (const [freq, spells] of Object.entries(rec.rest as RawRecord)) {
          walkNode(spells, unlockLevel, mode, formatFreq(freq, 'Short Rest'), variant);
        }
      }
    }
  };

  const hasMultipleNamedBlocks =
    raw.filter((b) => b && typeof b === 'object' && typeof (b as RawRecord).name === 'string' && (b as RawRecord).name.trim())
      .length > 1;

  for (const block of raw) {
    if (!block || typeof block !== 'object') continue;
    const rec = block as RawRecord;
    const variant =
      hasMultipleNamedBlocks && typeof rec.name === 'string' && rec.name.trim()
        ? rec.name.trim()
        : undefined;

    if (rec.prepared && typeof rec.prepared === 'object') {
      for (const [lvKey, node] of Object.entries(rec.prepared as RawRecord)) {
        const lv = lvKey === '_' ? 1 : Math.max(1, Number(lvKey.replace(/^s/i, '')) || 1);
        walkNode(node, lv, 'prepared', undefined, variant);
      }
    }
    if (rec.known && typeof rec.known === 'object') {
      for (const [lvKey, node] of Object.entries(rec.known as RawRecord)) {
        const lv = lvKey === '_' ? 1 : Math.max(1, Number(lvKey.replace(/^s/i, '')) || 1);
        walkNode(node, lv, 'known', undefined, variant);
      }
    }
    if (rec.expanded && typeof rec.expanded === 'object') {
      for (const [lvKey, node] of Object.entries(rec.expanded as RawRecord)) {
        const spellLv = Math.max(1, Number(lvKey.replace(/^s/i, '')) || 1);
        walkNode(node, spellLv, 'expanded', undefined, variant);
      }
    }
    if (rec.innate && typeof rec.innate === 'object') {
      for (const [lvKey, node] of Object.entries(rec.innate as RawRecord)) {
        const lv = lvKey === '_' ? 1 : Math.max(1, Number(lvKey.replace(/^s/i, '')) || 1);
        walkNode(node, lv, 'innate', 'At-will', variant);
      }
    }
  }

  return grants.sort(
    (a, b) => a.unlockLevel - b.unlockLevel || a.spellName.localeCompare(b.spellName)
  );
}

/** Collect any nested `refSubclassFeature` / `refClassFeature` references inside an entries tree */
function collectNestedFeatureRefs(
  entries: unknown,
  refType: 'refSubclassFeature' | 'refClassFeature'
): string[] {
  const out: string[] = [];
  const walk = (node: unknown) => {
    if (!node) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (typeof node === 'object') {
      const rec = node as RawRecord;
      if (rec.type === refType) {
        const ref = String(
          refType === 'refSubclassFeature' ? rec.subclassFeature ?? '' : rec.classFeature ?? ''
        );
        if (ref) out.push(ref);
      }
      if (rec.entries) walk(rec.entries);
      if (rec.items) walk(rec.items);
    }
  };
  walk(entries);
  return out;
}

/** Recursively strip refSubclassFeature / refClassFeature nodes when child features are emitted individually */
function stripRefNodes(entries: unknown): unknown {
  if (!entries) return entries;
  if (Array.isArray(entries)) {
    const out: unknown[] = [];
    for (const node of entries) {
      if (
        node &&
        typeof node === 'object' &&
        ((node as RawRecord).type === 'refSubclassFeature' ||
          (node as RawRecord).type === 'refClassFeature')
      ) {
        continue;
      }
      out.push(stripRefNodes(node));
    }
    return out;
  }
  if (typeof entries === 'object') {
    const rec = entries as RawRecord;
    const copy: RawRecord = { ...rec };
    if (rec.entries !== undefined) copy.entries = stripRefNodes(rec.entries);
    if (rec.items !== undefined) copy.items = stripRefNodes(rec.items);
    return copy;
  }
  return entries;
}

function parseAdditionalSpellsArray(raw: unknown): InnateSpellGrant[] {
  if (!Array.isArray(raw)) return [];
  const all: InnateSpellGrant[] = [];
  for (const block of raw) {
    if (block && typeof block === 'object') {
      all.push(...parseAdditionalSpellBlock(block as RawRecord));
    }
  }
  return all;
}

function parseFeatureRefString(
  ref: string,
  defaultClassName: string,
  defaultClassSource: string
): { name: string; className: string; classSource: string; level: number; source: string } {
  const parts = ref.split('|');
  const name = parts[0] ?? '';
  const className = parts[1] || defaultClassName;
  const classSource = parts[2] || defaultClassSource;
  const level = Number(parts[3] ?? 1);
  const source = parts[4] || classSource;
  return { name, className, classSource, level, source };
}

function parseSubclassFeatureRef(
  ref: string,
  defaultClassName: string,
  defaultClassSource: string,
  defaultSubclassShort: string,
  defaultSubclassSource: string
): {
  name: string;
  className: string;
  classSource: string;
  subclassShortName: string;
  subclassSource: string;
  level: number;
  source: string;
} {
  const parts = ref.split('|');
  const name = parts[0] ?? '';
  const className = parts[1] || defaultClassName;
  const classSource = parts[2] || defaultClassSource;
  const subclassShortName = parts[3] || defaultSubclassShort;
  const subclassSource = parts[4] || defaultSubclassSource;
  const level = Number(parts[5] ?? 3);
  const source = parts[6] || subclassSource;
  return { name, className, classSource, subclassShortName, subclassSource, level, source };
}

function extractPreparedMode(cls: RawRecord): CompendiumClass['preparesSpells'] {
  if (!cls.casterProgression && !cls.spellcastingAbility) return 'none';
  if (Array.isArray(cls.preparedSpellsProgression) && cls.preparedSpellsProgression.length > 0) {
    return 'table';
  }
  if (typeof cls.preparedSpells === 'string') {
    const prog = String(cls.casterProgression ?? '').toLowerCase();
    return /\/\s*2|half/i.test(cls.preparedSpells) || prog === 'half' || prog === 'artificer'
      ? 'half'
      : 'full';
  }
  if (Array.isArray(cls.spellsKnownProgression) && cls.spellsKnownProgression.length > 0) {
    return 'known';
  }
  return 'none';
}

function extractSpellsProgression(cls: RawRecord): number[] | undefined {
  if (Array.isArray(cls.preparedSpellsProgression)) {
    return cls.preparedSpellsProgression.map((n: unknown) => Number(n) || 0);
  }
  if (Array.isArray(cls.spellsKnownProgression)) {
    return cls.spellsKnownProgression.map((n: unknown) => Number(n) || 0);
  }
  // 2014 Wizard has `spellsKnownProgressionFixed` for spellbook additions while preparing via `preparedSpells`
  if (typeof cls.preparedSpells !== 'string' && Array.isArray(cls.spellsKnownProgressionFixed)) {
    return cls.spellsKnownProgressionFixed.map((n: unknown) => Number(n) || 0);
  }
  return undefined;
}

function formatSpellTime(timeArr: unknown): string {
  if (!Array.isArray(timeArr) || timeArr.length === 0) return '1 action';
  const t = timeArr[0] as RawRecord;
  const base = `${t.number ?? 1} ${t.unit ?? 'action'}`;
  if (typeof t.condition === 'string' && t.condition.trim()) {
    return `${base}, ${stripFiveToolsTags(t.condition.trim())}`;
  }
  return base;
}

function formatSpellRange(range: RawRecord | undefined): string {
  if (!range) return 'Self';
  if (range.type === 'special') return 'Special';
  const dist = range.distance as RawRecord | undefined;
  if (!dist) return String(range.type ?? 'Self');
  const shape = typeof range.type === 'string' ? range.type.toLowerCase() : 'point';
  if (dist.type === 'self' || dist.type === 'touch' || dist.type === 'sight' || dist.type === 'unlimited') {
    return dist.type.charAt(0).toUpperCase() + dist.type.slice(1);
  }
  const distStr = `${dist.amount ?? ''} ${dist.type ?? ''}`.trim();
  if (shape && shape !== 'point') {
    const singularUnit = String(dist.type ?? 'feet')
      .replace(/^feet$/i, 'foot')
      .replace(/^miles$/i, 'mile');
    return `Self (${dist.amount ?? ''}-${singularUnit} ${shape})`;
  }
  return distStr;
}

function formatSpellComponents(comp: RawRecord | undefined): string {
  if (!comp) return '';
  const list: string[] = [];
  if (comp.v) list.push('V');
  if (comp.s) list.push('S');
  if (comp.m) {
    if (typeof comp.m === 'string') list.push(`M (${stripFiveToolsTags(comp.m)})`);
    else if (typeof comp.m === 'object' && comp.m.text) {
      list.push(`M (${stripFiveToolsTags(String(comp.m.text))})`);
    } else {
      list.push('M');
    }
  }
  return list.join(', ');
}

function formatSpellDuration(durArr: unknown): { duration: string; concentration: boolean } {
  if (!Array.isArray(durArr) || durArr.length === 0) {
    return { duration: 'Instantaneous', concentration: false };
  }
  const d = durArr[0] as RawRecord;
  const concentration = Boolean(d.concentration);
  if (d.type === 'instant') return { duration: 'Instantaneous', concentration };
  if (d.type === 'permanent') {
    const ends = Array.isArray(d.ends) ? d.ends.map(String) : [];
    return {
      duration: ends.includes('trigger') ? 'Until dispelled or triggered' : 'Until dispelled',
      concentration,
    };
  }
  if (d.type === 'special') return { duration: 'Special', concentration };
  if (d.type === 'timed' && d.duration) {
    const amount = d.duration.amount ?? 1;
    const type = d.duration.type ?? 'minute';
    const suffix = amount === 1 ? type : `${type}s`;
    const prefix = concentration ? 'Concentration, up to ' : '';
    return { duration: `${prefix}${amount} ${suffix}`, concentration };
  }
  return { duration: 'Instantaneous', concentration };
}

function formatPrerequisite(prereqs: unknown): string | undefined {
  if (!Array.isArray(prereqs) || prereqs.length === 0) return undefined;
  const parts: string[] = [];
  const FEAT_CAT_NAMES: Record<string, string> = {
    O: 'Origin',
    G: 'General',
    FS: 'Fighting Style',
    EB: 'Epic Boon',
    D: 'Dragonmark',
    DG: 'Dark Gift',
  };
  for (const p of prereqs) {
    if (!p || typeof p !== 'object') continue;
    const rec = p as RawRecord;
    if (rec.level) {
      if (typeof rec.level === 'number') parts.push(`Level ${rec.level}+`);
      else if (typeof rec.level === 'object') {
        const cls = rec.level.class?.name ? ` ${rec.level.class.name}` : '';
        parts.push(`Level ${rec.level.level ?? 1}+${cls}`);
      }
    }
    if (rec.ability && Array.isArray(rec.ability)) {
      const abilText = rec.ability
        .map((a: RawRecord) =>
          Object.entries(a)
            .map(([k, v]) => `${k.toUpperCase()} ${v}+`)
            .join(' or ')
        )
        .join(', ');
      if (abilText) parts.push(abilText);
    }
    if (rec.race && Array.isArray(rec.race)) {
      const races = rec.race
        .map((r: RawRecord) => {
          const base = r?.name ? titleCase(String(r.name)) : '';
          const sub = r?.subrace ? ` (${titleCase(String(r.subrace))})` : '';
          return `${base}${sub}`.trim();
        })
        .filter(Boolean);
      if (races.length > 0) parts.push(races.join(' or '));
    }
    if (rec.background && Array.isArray(rec.background)) {
      const bgs = rec.background
        .map((b: RawRecord) => (b?.displayEntry ? stripFiveToolsTags(String(b.displayEntry)) : b?.name ? titleCase(String(b.name)) : ''))
        .filter(Boolean);
      if (bgs.length > 0) parts.push(`Background: ${bgs.join(' or ')}`);
    }
    if (rec.feat && Array.isArray(rec.feat)) {
      const feats = rec.feat
        .map((f: string) => {
          const split = String(f).split('|');
          return titleCase(stripFiveToolsTags(split[2] || split[0]));
        })
        .filter(Boolean);
      if (feats.length > 0) parts.push(`Feat: ${feats.join(' or ')}`);
    }
    if (rec.featCategory && Array.isArray(rec.featCategory)) {
      const cats = rec.featCategory.map((c: string) => FEAT_CAT_NAMES[c] ?? c).filter(Boolean);
      if (cats.length > 0) parts.push(`${cats.join(' or ')} Feat`);
    }
    if (rec.exclusiveFeatCategory && Array.isArray(rec.exclusiveFeatCategory)) {
      const cats = rec.exclusiveFeatCategory.map((c: string) => FEAT_CAT_NAMES[c] ?? c).filter(Boolean);
      if (cats.length > 0) parts.push(`No other ${cats.join('/')} feat`);
    }
    if (rec.proficiency && Array.isArray(rec.proficiency)) {
      const profs: string[] = [];
      for (const pr of rec.proficiency) {
        if (!pr || typeof pr !== 'object') continue;
        for (const [k, v] of Object.entries(pr as RawRecord)) {
          if (k === 'armor') profs.push(`${titleCase(String(v))} Armor proficiency`);
          else if (k === 'weapon') profs.push(`${titleCase(String(v))} Weapon proficiency`);
          else if (k === 'weaponGroup') profs.push(`${titleCase(String(v))} Weapon proficiency`);
          else if (v === true) profs.push(`${titleCase(k)} proficiency`);
        }
      }
      if (profs.length > 0) parts.push(profs.join(' or '));
    }
    if (rec.pact) {
      parts.push(`Pact of the ${titleCase(String(rec.pact))}`);
    }
    if (rec.spell && Array.isArray(rec.spell)) {
      const sps = rec.spell
        .map((s: string) => titleCase(stripFiveToolsTags(String(s).split('#')[0].split('|')[0])))
        .filter(Boolean);
      if (sps.length > 0) parts.push(`Spell: ${sps.join(' or ')}`);
    }
    if (rec.optionalfeature && Array.isArray(rec.optionalfeature)) {
      const opts = rec.optionalfeature
        .map((o: string) => titleCase(stripFiveToolsTags(String(o).split('|')[0])))
        .filter(Boolean);
      if (opts.length > 0) parts.push(opts.join(' or '));
    }
    if (rec.item && Array.isArray(rec.item)) {
      const its = rec.item
        .map((it: string) => titleCase(stripFiveToolsTags(String(it).split('|')[0])))
        .filter(Boolean);
      if (its.length > 0) parts.push(`Item: ${its.join(' or ')}`);
    }
    if (rec.spellcasting || rec.spellcasting2020 || rec.spellcastingFeature) {
      parts.push('Spellcasting');
    }
    if (rec.feature && Array.isArray(rec.feature)) {
      parts.push(rec.feature.map((f: string) => stripFiveToolsTags(f)).join(', '));
    }
    if (rec.campaign && Array.isArray(rec.campaign)) {
      parts.push(`${rec.campaign.map((c: string) => stripFiveToolsTags(String(c))).join(' or ')} Campaign`);
    }
    if (rec.otherSummary && typeof rec.otherSummary === 'object') {
      const sum = rec.otherSummary.entrySummary || rec.otherSummary.entry;
      if (sum) parts.push(stripFiveToolsTags(String(sum)));
    }
    if (rec.other) parts.push(stripFiveToolsTags(String(rec.other)));
  }
  return parts.length > 0 ? parts.join('; ') : undefined;
}

async function readJsonFile<T = RawRecord>(filePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** Transform raw 5etools class/subclass/feature arrays into lightweight CompendiumClass entries with full descriptions */
export function transformClasses(
  rawClasses: RawRecord[],
  rawSubclasses: RawRecord[],
  rawClassFeatures: RawRecord[],
  rawSubclassFeatures: RawRecord[]
): CompendiumClass[] {
  const classes = resolveCopyInheritance(
    rawClasses,
    (c) => `${String(c.name).toLowerCase()}|${String(c.source).toLowerCase()}`
  );
  const subclasses = resolveCopyInheritance(
    rawSubclasses,
    (sc) =>
      `${String(sc.className).toLowerCase()}|${String(sc.classSource).toLowerCase()}|${String(sc.shortName ?? sc.name).toLowerCase()}|${String(sc.source).toLowerCase()}`
  );
  const classFeatures = resolveCopyInheritance(
    rawClassFeatures,
    (f) =>
      `${String(f.name).toLowerCase()}|${String(f.className).toLowerCase()}|${String(f.classSource).toLowerCase()}|${Number(f.level ?? 1)}|${String(f.source).toLowerCase()}`
  );
  const subclassFeatures = resolveCopyInheritance(
    rawSubclassFeatures,
    (f) =>
      `${String(f.name).toLowerCase()}|${String(f.className).toLowerCase()}|${String(f.classSource).toLowerCase()}|${String(f.subclassShortName).toLowerCase()}|${String(f.subclassSource).toLowerCase()}|${Number(f.level ?? 3)}|${String(f.source).toLowerCase()}`
  );

  // Build multi-granularity lookup maps so omitted sources still match reliably
  const classFeatureMap = new Map<string, RawRecord>();
  for (const cf of classFeatures) {
    if (isExcludedSource(cf.source)) continue;
    const n = String(cf.name).toLowerCase();
    const cn = String(cf.className).toLowerCase();
    const cs = String(cf.classSource ?? 'PHB').toLowerCase();
    const lv = Number(cf.level ?? 1);
    const s = String(cf.source ?? cs).toLowerCase();
    classFeatureMap.set(`${n}|${cn}|${cs}|${lv}|${s}`, cf);
    if (!classFeatureMap.has(`${n}|${cn}|${cs}|${lv}`)) {
      classFeatureMap.set(`${n}|${cn}|${cs}|${lv}`, cf);
    }
    if (!classFeatureMap.has(`${n}|${cn}|${lv}`)) {
      classFeatureMap.set(`${n}|${cn}|${lv}`, cf);
    }
  }

  const subclassFeatureMap = new Map<string, RawRecord>();
  for (const sf of subclassFeatures) {
    if (isExcludedSource(sf.source) || isExcludedSource(sf.subclassSource)) continue;
    const n = String(sf.name).toLowerCase();
    const cn = String(sf.className).toLowerCase();
    const cs = String(sf.classSource ?? 'PHB').toLowerCase();
    const sn = String(sf.subclassShortName).toLowerCase();
    const ss = String(sf.subclassSource ?? cs).toLowerCase();
    const lv = Number(sf.level ?? 3);
    const s = String(sf.source ?? ss).toLowerCase();

    subclassFeatureMap.set(`${n}|${cn}|${cs}|${sn}|${ss}|${lv}|${s}`, sf);
    if (!subclassFeatureMap.has(`${n}|${cn}|${cs}|${sn}|${ss}|${lv}`)) {
      subclassFeatureMap.set(`${n}|${cn}|${cs}|${sn}|${ss}|${lv}`, sf);
    }
    if (!subclassFeatureMap.has(`${n}|${cn}|${sn}|${ss}|${lv}`)) {
      subclassFeatureMap.set(`${n}|${cn}|${sn}|${ss}|${lv}`, sf);
    }
    if (!subclassFeatureMap.has(`${n}|${cn}|${sn}|${lv}`)) {
      subclassFeatureMap.set(`${n}|${cn}|${sn}|${lv}`, sf);
    }
  }

  const lookupClassFeature = (
    name: string,
    className: string,
    classSource: string,
    level: number,
    source: string
  ): RawRecord | null => {
    const n = name.toLowerCase();
    const cn = className.toLowerCase();
    const cs = classSource.toLowerCase();
    const s = source.toLowerCase();
    return (
      classFeatureMap.get(`${n}|${cn}|${cs}|${level}|${s}`) ??
      classFeatureMap.get(`${n}|${cn}|${cs}|${level}`) ??
      classFeatureMap.get(`${n}|${cn}|phb|${level}`) ??
      classFeatureMap.get(`${n}|${cn}|${level}`) ??
      null
    );
  };

  const lookupSubclassFeature = (
    name: string,
    className: string,
    classSource: string,
    subclassShortName: string,
    subclassSource: string,
    level: number,
    source: string
  ): RawRecord | null => {
    const n = name.toLowerCase();
    const cn = className.toLowerCase();
    const cs = classSource.toLowerCase();
    const sn = subclassShortName.toLowerCase();
    const ss = subclassSource.toLowerCase();
    const s = source.toLowerCase();
    return (
      subclassFeatureMap.get(`${n}|${cn}|${cs}|${sn}|${ss}|${level}|${s}`) ??
      subclassFeatureMap.get(`${n}|${cn}|${cs}|${sn}|${ss}|${level}`) ??
      subclassFeatureMap.get(`${n}|${cn}|${sn}|${ss}|${level}`) ??
      subclassFeatureMap.get(`${n}|${cn}|phb|${sn}|${ss}|${level}`) ??
      subclassFeatureMap.get(`${n}|${cn}|${sn}|${level}`) ??
      null
    );
  };

  // Recursive resolver so refClassFeature / refSubclassFeature inside entries expand to full descriptions
  const makeRefResolver = (
    defaultClassName: string,
    defaultClassSource: string,
    defaultSubclassShort = '',
    defaultSubclassSource = ''
  ): EntryRefResolver => {
    return (kind, ref) => {
      if (kind === 'classFeature') {
        const p = parseFeatureRefString(ref, defaultClassName, defaultClassSource);
        return lookupClassFeature(p.name, p.className, p.classSource, p.level, p.source);
      }
      const p = parseSubclassFeatureRef(
        ref,
        defaultClassName,
        defaultClassSource,
        defaultSubclassShort,
        defaultSubclassSource
      );
      return lookupSubclassFeature(
        p.name,
        p.className,
        p.classSource,
        p.subclassShortName,
        p.subclassSource,
        p.level,
        p.source
      );
    };
  };

  const subclassesByClass = new Map<string, CompendiumSubclass[]>();
  for (const sc of subclasses) {
    const scEdition = detectEdition(sc);
    const scClassName = String(sc.className ?? '');
    const scClassSource = String(sc.classSource ?? (scEdition === '2024' ? 'XPHB' : 'PHB'));
    const scShortName = String(sc.shortName ?? sc.name ?? '');
    const scSource = String(sc.source ?? scClassSource);
    if (isExcludedSource(scSource) || isExcludedSource(scClassSource)) continue;
    const resolver = makeRefResolver(scClassName, scClassSource, scShortName, scSource);

    const scFeats: CompendiumFeature[] = [];
    const seenScFeatKeys = new Set<string>();

    const pushScFeat = (ref: string, depth = 0, minLevel = 0) => {
      if (depth > 4) return;
      const parsed = parseSubclassFeatureRef(
        ref,
        scClassName,
        scClassSource,
        scShortName,
        scSource
      );
      // Clamp legacy-on-2024 child feature levels to at least the parent container's level (e.g. Lv 3)
      const effectiveLevel = Math.max(parsed.level, minLevel);
      const dedupeKey = `${slugify(parsed.name)}|${effectiveLevel}`;
      if (seenScFeatKeys.has(dedupeKey)) return;
      seenScFeatKeys.add(dedupeKey);

      const featRec = lookupSubclassFeature(
        parsed.name,
        parsed.className,
        parsed.classSource,
        parsed.subclassShortName,
        parsed.subclassSource,
        parsed.level,
        parsed.source
      );

      const nestedRefs = featRec
        ? collectNestedFeatureRefs(featRec.entries, 'refSubclassFeature')
        : [];
      const ownEntries =
        featRec && nestedRefs.length > 0 ? stripRefNodes(featRec.entries) : featRec?.entries;
      const ownDesc = ownEntries ? flattenEntries(ownEntries, 0, resolver) : '';

      // Emit the feature itself (skip container only if it has no own prose and has children)
      if (ownDesc || nestedRefs.length === 0) {
        scFeats.push({
          id: slugify(parsed.name),
          name: parsed.name,
          level: effectiveLevel,
          source: parsed.source,
          edition: scEdition,
          description: ownDesc || (featRec ? flattenEntries(featRec.entries, 0, resolver) : ''),
          isSubclassFeature: true,
        });
      }

      // Emit each referenced child subclassFeature (e.g., Draconic Resilience, Combat Superiority, Remarkable Athlete)
      for (const childRef of nestedRefs) {
        pushScFeat(childRef, depth + 1, effectiveLevel);
      }
    };

    if (Array.isArray(sc.subclassFeatures)) {
      for (const ref of sc.subclassFeatures) {
        if (typeof ref === 'string') pushScFeat(ref, 0);
      }
    }

    const additionalSpells = parseSubclassAdditionalSpells(sc.additionalSpells);

    const mappedSubclass: CompendiumSubclass = {
      id: `${slugify(scClassName)}-${slugify(scShortName)}-${slugify(scSource)}`,
      name: String(sc.name ?? scShortName),
      shortName: scShortName,
      className: scClassName,
      classSource: scClassSource,
      source: scSource,
      edition: scEdition,
      spellcastingAbility: ABILITY_KEYS.includes(sc.spellcastingAbility)
        ? (sc.spellcastingAbility as AbilityKey)
        : undefined,
      casterProgression: sc.casterProgression
        ? mapCasterProgression(String(sc.casterProgression))
        : undefined,
      additionalSpells: additionalSpells.length > 0 ? additionalSpells : undefined,
      features: scFeats.sort((a, b) => a.level - b.level),
    };

    const groupKey = `${scClassName.toLowerCase()}|${scClassSource.toLowerCase()}`;
    const list = subclassesByClass.get(groupKey) ?? [];
    list.push(mappedSubclass);
    subclassesByClass.set(groupKey, list);
  }

  const out: CompendiumClass[] = [];

  for (const cls of classes) {
    if (cls.isSidekick) continue;

    const edition = detectEdition(cls);
    const name = String(cls.name ?? '');
    const source = String(cls.source ?? (edition === '2024' ? 'XPHB' : 'PHB'));
    if (isExcludedSource(source)) continue;
    const hitDie = Number(cls.hd?.faces ?? 8);
    const resolver = makeRefResolver(name, source);

    const features: CompendiumFeature[] = [];
    const asiLevels: number[] = [];
    const fightingStyleLevels: number[] = [];
    const expertiseLevels: Array<{ level: number; count: number }> = [];
    let subclassLevel = 3;
    let foundSubclassLevel = false;

    if (Array.isArray(cls.classFeatures)) {
      for (const rawRef of cls.classFeatures) {
        const refString =
          typeof rawRef === 'string'
            ? rawRef
            : rawRef && typeof rawRef === 'object'
              ? String((rawRef as RawRecord).classFeature ?? '')
              : '';
        if (!refString) continue;

        const gainSubclass =
          typeof rawRef === 'object' &&
          rawRef !== null &&
          Boolean((rawRef as RawRecord).gainSubclassFeature);

        const parsed = parseFeatureRefString(refString, name, source);
        if (isExcludedSource(parsed.source)) continue;
        if (gainSubclass && !foundSubclassLevel) {
          subclassLevel = parsed.level;
          foundSubclassLevel = true;
        }

        const featRec = lookupClassFeature(
          parsed.name,
          parsed.className,
          parsed.classSource,
          parsed.level,
          parsed.source
        );
        if (featRec && isExcludedSource(featRec.source)) continue;

        const lowerName = parsed.name.toLowerCase();
        if (lowerName === 'ability score improvement' || lowerName === 'epic boon') {
          if (!asiLevels.includes(parsed.level)) asiLevels.push(parsed.level);
        }
        if (lowerName === 'fighting style' || lowerName === 'additional fighting style') {
          if (!fightingStyleLevels.includes(parsed.level)) fightingStyleLevels.push(parsed.level);
        }
        if (
          lowerName === 'expertise' ||
          (name.toLowerCase() === 'ranger' &&
            edition === '2024' &&
            lowerName === 'deft explorer')
        ) {
          const count =
            name.toLowerCase() === 'ranger' && edition === '2024' && lowerName === 'deft explorer'
              ? 1
              : 2;
          if (!expertiseLevels.some((e) => e.level === parsed.level)) {
            expertiseLevels.push({ level: parsed.level, count });
          }
        }

        features.push({
          id: slugify(parsed.name),
          name: parsed.name,
          level: parsed.level,
          source: parsed.source,
          edition,
          description: featRec ? flattenEntries(featRec.entries, 0, resolver) : '',
          isSubclassFeature: gainSubclass || undefined,
        });
      }
    }

    const groupKey = `${name.toLowerCase()}|${source.toLowerCase()}`;
    const matchedSubclasses = (subclassesByClass.get(groupKey) ?? []).sort((a, b) =>
      a.name.localeCompare(b.name)
    );

    out.push({
      id: `${slugify(name)}-${slugify(source)}`,
      name,
      source,
      edition,
      hitDie,
      primaryAbilities: normalizeAbilityList(cls.primaryAbility),
      savingThrows: normalizeAbilityList(cls.proficiency),
      armorProficiencies: parseProficiencyList(cls.startingProficiencies?.armor),
      weaponProficiencies: parseProficiencyList(cls.startingProficiencies?.weapons),
      skillChoices: parseClassSkillChoices(cls.startingProficiencies),
      multiclassProficiencies: parseMulticlassProficiencies(cls.multiclassing),
      startingEquipment: (() => {
        const pkgs = parseStartingEquipmentPackages(
          cls.startingEquipment?.defaultData,
          typeof cls.startingEquipment?.goldAlternative === 'string'
            ? cls.startingEquipment.goldAlternative
            : undefined
        );
        return pkgs.length > 0 ? pkgs : undefined;
      })(),
      subclassTitle: String(cls.subclassTitle ?? 'Subclass'),
      subclassLevel,
      spellcastingAbility: ABILITY_KEYS.includes(cls.spellcastingAbility)
        ? (cls.spellcastingAbility as AbilityKey)
        : undefined,
      casterProgression: mapCasterProgression(cls.casterProgression),
      asiLevels: asiLevels.sort((a, b) => a - b),
      fightingStyleLevels: fightingStyleLevels.sort((a, b) => a - b),
      expertiseLevels: expertiseLevels.sort((a, b) => a.level - b.level),
      cantripProgression: Array.isArray(cls.cantripProgression)
        ? cls.cantripProgression.map((n: unknown) => Number(n) || 0)
        : undefined,
      spellsKnownProgression: extractSpellsProgression(cls),
      preparesSpells: extractPreparedMode(cls),
      features: features.sort((a, b) => a.level - b.level),
      subclasses: matchedSubclasses,
    });
  }

  return out.sort((a, b) => a.name.localeCompare(b.name) || a.edition.localeCompare(b.edition));
}

export function transformBackgrounds(rawBackgrounds: RawRecord[]): CompendiumBackground[] {
  const resolved = resolveCopyInheritance(
    rawBackgrounds,
    (b) => `${String(b.name).toLowerCase()}|${String(b.source).toLowerCase()}`
  );

  return resolved
    .filter((bg) => !isExcludedSource(bg.source))
    .map((bg): CompendiumBackground => {
      const edition = detectEdition(bg);
      const name = String(bg.name ?? '');
      const source = String(bg.source ?? (edition === '2024' ? 'XPHB' : 'PHB'));

      const { skillProficiencies: skills, skillChoices } = parseRaceSkills(bg.skillProficiencies);

      const toolSet = new Set<string>();
      if (Array.isArray(bg.toolProficiencies)) {
        for (const obj of bg.toolProficiencies) {
          if (!obj || typeof obj !== 'object') continue;
          for (const [k, v] of Object.entries(obj as RawRecord)) {
            if (v === true) {
              toolSet.add(k);
            } else if (k === 'anyArtisansTool' && typeof v === 'number' && v > 0) {
              toolSet.add("artisan's tools");
            } else if (k === 'anyMusicalInstrument' && typeof v === 'number' && v > 0) {
              toolSet.add('musical instrument');
            } else if (k === 'anyGamingSet' && typeof v === 'number' && v > 0) {
              toolSet.add('gaming set');
            } else if (k === 'any' && typeof v === 'number' && v > 0) {
              toolSet.add(v === 1 ? 'any tool' : `any ${v} tools`);
            } else if (k === 'choose' && v && typeof v === 'object') {
              const from = Array.isArray((v as RawRecord).from)
                ? ((v as RawRecord).from as string[])
                : [];
              for (const item of from) {
                const lower = String(item).toLowerCase();
                if (lower === 'anyartisanstool') toolSet.add("artisan's tools");
                else if (lower === 'anymusicalinstrument') toolSet.add('musical instrument');
                else if (lower === 'anygamingset') toolSet.add('gaming set');
                else if (item) toolSet.add(stripFiveToolsTags(String(item).split('|')[0]));
              }
            }
          }
        }
      }
      const tools = [...toolSet];

      const abilityOptionsSet = new Set<AbilityKey>();
      if (Array.isArray(bg.ability)) {
        for (const item of bg.ability) {
          const from = item?.choose?.weighted?.from ?? item?.choose?.from;
          if (Array.isArray(from)) {
            for (const ab of from) {
              if (ABILITY_KEYS.includes(ab as AbilityKey)) {
                abilityOptionsSet.add(ab as AbilityKey);
              }
            }
          }
        }
      }

      let originFeat: string | undefined;
      let originFeatCategory: string | undefined;
      if (Array.isArray(bg.feats)) {
        for (const featObj of bg.feats) {
          if (featObj && typeof featObj === 'object') {
            const rec = featObj as RawRecord;
            const firstKey = Object.keys(rec).find((k) => rec[k] === true);
            if (firstKey) {
              originFeat = firstKey.split('|')[0].replace(/\b\w/g, (ch) => ch.toUpperCase());
              break;
            }
            if (rec.anyFromCategory && typeof rec.anyFromCategory === 'object') {
              const cats = (rec.anyFromCategory as RawRecord).category;
              if (Array.isArray(cats) && cats.length > 0) {
                originFeatCategory = String(cats[0]);
                break;
              }
            }
          }
        }
      }

      let featureName: string | undefined;
      if (Array.isArray(bg.entries)) {
        const featEntry = bg.entries.find(
          (e: RawRecord) => e && typeof e === 'object' && e.data?.isFeature
        );
        if (featEntry?.name) {
          featureName = stripFiveToolsTags(String(featEntry.name));
        }
      }

      const startingEquipment = parseStartingEquipmentPackages(bg.startingEquipment);
      const { languages: bgLanguages, languageChoices: bgLanguageChoices } =
        parseLanguageProficiencies(bg.languageProficiencies);

      return {
        id: `${slugify(name)}-${slugify(source)}`,
        name,
        source,
        edition,
        skillProficiencies: skills,
        ...(skillChoices ? { skillChoices } : {}),
        toolProficiencies: tools,
        ...(bgLanguages.length > 0 ? { languages: bgLanguages } : {}),
        ...(bgLanguageChoices.length > 0 ? { languageChoices: bgLanguageChoices } : {}),
        abilityOptions: abilityOptionsSet.size > 0 ? [...abilityOptionsSet] : undefined,
        originFeat,
        ...(originFeatCategory ? { originFeatCategory } : {}),
        featureName,
        startingEquipment: startingEquipment.length > 0 ? startingEquipment : undefined,
        description: flattenEntries(bg.entries),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.edition.localeCompare(b.edition));
}

export function transformFeats(rawFeats: RawRecord[]): CompendiumFeat[] {
  const resolved = resolveCopyInheritance(
    rawFeats,
    (f) => `${String(f.name).toLowerCase()}|${String(f.source).toLowerCase()}`
  );

  return resolved
    .filter((feat) => !isExcludedSource(feat.source))
    .map((feat): CompendiumFeat => {
      const edition = detectEdition(feat);
      const name = String(feat.name ?? '');
      const source = String(feat.source ?? (edition === '2024' ? 'XPHB' : 'PHB'));

      const abilityBonuses: CompendiumFeat['abilityBonuses'] = [];
      if (Array.isArray(feat.ability)) {
        for (const ab of feat.ability) {
          if (!ab || typeof ab !== 'object') continue;
          const fixed: Partial<Record<AbilityKey, number>> = {};
          for (const key of ABILITY_KEYS) {
            if (typeof ab[key] === 'number') fixed[key] = ab[key];
          }
          if (Object.keys(fixed).length > 0) {
            abilityBonuses.push({ fixed });
          }
          if (ab.choose && Array.isArray(ab.choose.from)) {
            const from = ab.choose.from.filter((k: string): k is AbilityKey =>
              ABILITY_KEYS.includes(k as AbilityKey)
            );
            if (from.length > 0) {
              abilityBonuses.push({
                choose: {
                  from,
                  count: Number(ab.choose.count ?? 1),
                  amount: Number(ab.choose.amount ?? 1),
                },
              });
            }
          }
        }
      }

      const { languages: featLanguages, languageChoices: featLanguageChoices } =
        parseLanguageProficiencies(feat.languageProficiencies);

      return {
        id: `${slugify(name)}-${slugify(source)}`,
        name,
        source,
        edition,
        category: typeof feat.category === 'string' ? feat.category : undefined,
        prerequisite: formatPrerequisite(feat.prerequisite),
        abilityBonuses: abilityBonuses.length > 0 ? abilityBonuses : undefined,
        ...(featLanguages.length > 0 ? { languages: featLanguages } : {}),
        ...(featLanguageChoices.length > 0 ? { languageChoices: featLanguageChoices } : {}),
        description: flattenEntries(feat.entries),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.edition.localeCompare(b.edition));
}

function parseInvocationPrerequisiteData(rawPrereq: unknown): InvocationPrerequisiteData | undefined {
  if (!Array.isArray(rawPrereq) || rawPrereq.length === 0) return undefined;
  let warlockLevel: number | undefined;
  let pactBoon: string | undefined;
  const requiredInvocations = new Set<string>();
  const requiredSpells = new Set<string>();
  let damageCantrip = false;
  let damageCantripAttackRoll = false;

  const titleCaseName = (raw: string) =>
    raw
      .split(/\s+/)
      .map((w) => {
        const lower = w.toLowerCase();
        if (['of', 'the', 'and', 'with', 'in', 'a', 'an'].includes(lower)) return lower;
        return lower.charAt(0).toUpperCase() + lower.slice(1);
      })
      .join(' ')
      .replace(/^[a-z]/, (ch) => ch.toUpperCase());

  for (const p of rawPrereq) {
    if (!p || typeof p !== 'object') continue;
    const rec = p as RawRecord;

    if (rec.level) {
      const lv =
        typeof rec.level === 'number'
          ? rec.level
          : typeof rec.level === 'object' && typeof (rec.level as RawRecord).level === 'number'
            ? Number((rec.level as RawRecord).level)
            : undefined;
      if (lv !== undefined && lv > 0) {
        warlockLevel = warlockLevel !== undefined ? Math.max(warlockLevel, lv) : lv;
      }
    }

    if (typeof rec.pact === 'string' && rec.pact.trim()) {
      pactBoon = rec.pact.trim();
    }

    if (Array.isArray(rec.optionalfeature)) {
      for (const item of rec.optionalfeature) {
        if (typeof item !== 'string') continue;
        const base = stripFiveToolsTags(item).split('|')[0].trim();
        if (base) requiredInvocations.add(titleCaseName(base));
      }
    }

    if (Array.isArray(rec.spell)) {
      for (const sp of rec.spell) {
        if (typeof sp === 'string') {
          const base = stripFiveToolsTags(sp).split('#')[0].split('|')[0].trim();
          if (!base) continue;
          if (/^hex\/curse$/i.test(base)) {
            requiredSpells.add('Hex');
          } else {
            requiredSpells.add(titleCaseName(base));
          }
        } else if (sp && typeof sp === 'object') {
          const spRec = sp as RawRecord;
          const chooseStr = String(spRec.choose ?? '');
          const entryStr = String(spRec.entrySummary ?? spRec.entry ?? '');
          if (/level=0/i.test(chooseStr) && /damage/i.test(entryStr)) {
            damageCantrip = true;
            if (/spell attack/i.test(chooseStr) || /attack roll/i.test(entryStr)) {
              damageCantripAttackRoll = true;
            }
          } else if (entryStr) {
            requiredSpells.add(stripFiveToolsTags(entryStr));
          }
        }
      }
    }
  }

  const out: InvocationPrerequisiteData = {};
  if (warlockLevel !== undefined) out.warlockLevel = warlockLevel;
  if (pactBoon) out.pactBoon = pactBoon;
  if (requiredInvocations.size > 0) out.requiredInvocations = [...requiredInvocations];
  if (requiredSpells.size > 0) out.requiredSpells = [...requiredSpells];
  if (damageCantrip) out.damageCantrip = true;
  if (damageCantripAttackRoll) out.damageCantripAttackRoll = true;

  return Object.keys(out).length > 0 ? out : undefined;
}

export function transformOptionalFeatures(
  rawFeatures: RawRecord[]
): CompendiumOptionalFeature[] {
  const resolved = resolveCopyInheritance(
    rawFeatures,
    (f) => `${String(f.name).toLowerCase()}|${String(f.source).toLowerCase()}`
  );

  return resolved
    .filter((opt) => !isExcludedSource(opt.source))
    .map((opt): CompendiumOptionalFeature => {
      const edition = detectEdition(opt);
      const name = String(opt.name ?? '');
      const source = String(opt.source ?? (edition === '2024' ? 'XPHB' : 'PHB'));
      const innateSpells = parseAdditionalSpellsArray(opt.additionalSpells);
      const description = flattenEntries(opt.entries);

      let costLabel: string | undefined;
      if (opt.consumes && typeof opt.consumes === 'object') {
        const amt = opt.consumes.amount;
        const amtMin = opt.consumes.amountMin;
        const amtMax = opt.consumes.amountMax;
        const resName = String(opt.consumes.name ?? '').trim();
        if (/sorcery point/i.test(resName)) {
          if (typeof amt === 'number') {
            costLabel = `${amt} SP`;
          } else if (typeof amtMin === 'number' && typeof amtMax === 'number') {
            costLabel = `${amtMin}–${amtMax} SP`;
          } else {
            costLabel = '1 SP';
          }
        } else if (resName) {
          const effAmt = typeof amt === 'number' ? amt : 1;
          costLabel = `${effAmt} ${resName}`;
        }
      } else if (
        Array.isArray(opt.featureType) &&
        opt.featureType.includes('MM') &&
        description
      ) {
        if (/number of sorcery points equal to the spell/i.test(description)) {
          costLabel = 'Spell Lv SP (min 1)';
        } else {
          const spMatch = description.match(/spend\s+(\d+)\s+sorcery points?/i);
          if (spMatch) costLabel = `${spMatch[1]} SP`;
        }
      }

      const featureTypes = Array.isArray(opt.featureType)
        ? opt.featureType.map(String)
        : opt.featureType
          ? [String(opt.featureType)]
          : [];
      const prerequisiteData = featureTypes.includes('EI')
        ? parseInvocationPrerequisiteData(opt.prerequisite)
        : undefined;

      return {
        id: `${slugify(name)}-${slugify(source)}`,
        name,
        source,
        edition,
        featureTypes,
        prerequisite: formatPrerequisite(opt.prerequisite),
        ...(prerequisiteData ? { prerequisiteData } : {}),
        costLabel,
        innateSpells: innateSpells.length > 0 ? innateSpells : undefined,
        description,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.edition.localeCompare(b.edition));
}

function normalizeScalingLevelDice(
  raw: unknown
): CompendiumSpell['scalingLevelDice'] | undefined {
  if (!raw) return undefined;
  const pickBlock = (obj: unknown): CompendiumSpell['scalingLevelDice'] | undefined => {
    if (!obj || typeof obj !== 'object') return undefined;
    const rec = obj as RawRecord;
    if (!rec.scaling || typeof rec.scaling !== 'object') return undefined;
    const scaling: Record<string, string> = {};
    for (const [lv, dice] of Object.entries(rec.scaling as RawRecord)) {
      if (typeof dice === 'string' && dice.trim()) {
        scaling[lv] = stripFiveToolsTags(dice.trim());
      }
    }
    if (Object.keys(scaling).length === 0) return undefined;
    return {
      ...(typeof rec.label === 'string' && rec.label.trim()
        ? { label: stripFiveToolsTags(rec.label.trim()) }
        : {}),
      scaling,
    };
  };
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const parsed = pickBlock(item);
      if (parsed) return parsed;
    }
    return undefined;
  }
  return pickBlock(raw);
}

export function transformSpells(
  rawSpells: RawRecord[],
  spellSourcesLookup: RawRecord | null = null,
  generatedSpellLookup: RawRecord | null = null
): CompendiumSpell[] {
  const resolved = resolveCopyInheritance(
    rawSpells,
    (s) => `${String(s.name).toLowerCase()}|${String(s.source).toLowerCase()}`
  );

  return resolved
    .filter((sp) => !isExcludedSource(sp.source))
    .map((sp): CompendiumSpell => {
      const edition = detectEdition(sp);
      const name = String(sp.name ?? '');
      const source = String(sp.source ?? (edition === '2024' ? 'XPHB' : 'PHB'));
      const { duration, concentration } = formatSpellDuration(sp.duration);

      const classSet = new Set<string>();
      const addClassRef = (c: RawRecord | null | undefined) => {
        if (!c?.name) return;
        if (c.source && isExcludedSource(c.source)) return;
        classSet.add(String(c.name).toLowerCase());
      };

      const fromList = sp.classes?.fromClassList;
      if (Array.isArray(fromList)) {
        for (const c of fromList) addClassRef(c);
      }
      const fromVariantList = sp.classes?.fromClassListVariant;
      if (Array.isArray(fromVariantList)) {
        for (const c of fromVariantList) addClassRef(c);
      }

      if (spellSourcesLookup) {
        const sourceBucket = spellSourcesLookup[source] ?? spellSourcesLookup[source.toLowerCase()];
        const entryLookup = sourceBucket?.[name] ?? sourceBucket?.[name.toLowerCase()];
        if (entryLookup) {
          if (Array.isArray(entryLookup.class)) {
            for (const c of entryLookup.class) addClassRef(c);
          }
          if (Array.isArray(entryLookup.classVariant)) {
            for (const c of entryLookup.classVariant) addClassRef(c);
          }
        }
      }

      // Recover subclass-granted / background-granted class associations (e.g. EGW Dunamancy -> Wizard)
      if (classSet.size === 0 && generatedSpellLookup) {
        const genBucket =
          generatedSpellLookup[source.toLowerCase()] ?? generatedSpellLookup[source];
        const genEntry = genBucket?.[name.toLowerCase()] ?? genBucket?.[name];
        if (genEntry && typeof genEntry === 'object') {
          const rec = genEntry as RawRecord;
          if (rec.class && typeof rec.class === 'object') {
            for (const [clsSrc, clsMap] of Object.entries(rec.class as RawRecord)) {
              if (isExcludedSource(clsSrc) || !clsMap || typeof clsMap !== 'object') continue;
              for (const clsName of Object.keys(clsMap as RawRecord)) {
                classSet.add(clsName.toLowerCase());
              }
            }
          }
          if (classSet.size === 0 && rec.subclass && typeof rec.subclass === 'object') {
            for (const [clsSrc, clsMap] of Object.entries(rec.subclass as RawRecord)) {
              if (isExcludedSource(clsSrc) || !clsMap || typeof clsMap !== 'object') continue;
              for (const clsName of Object.keys(clsMap as RawRecord)) {
                classSet.add(clsName.toLowerCase());
              }
            }
          }
        }
      }

      const description = flattenEntries(sp.entries);
      const rawHigher = sp.entriesHigherLevel ? flattenEntries(sp.entriesHigherLevel) : '';
      const atHigherLevels = rawHigher
        .replace(/^(At Higher Levels|Using a Higher-Level Spell Slot|Cantrip Upgrade)\.\s*/i, '')
        .trim();
      const scalingLevelDice = normalizeScalingLevelDice(sp.scalingLevelDice);

      return {
        id: `${slugify(name)}-${slugify(source)}`,
        name,
        source,
        edition,
        level: Number(sp.level ?? 0),
        school: SPELL_SCHOOL_MAP[String(sp.school ?? '')] ?? String(sp.school ?? 'Unknown'),
        castingTime: formatSpellTime(sp.time),
        range: formatSpellRange(sp.range),
        components: formatSpellComponents(sp.components),
        duration,
        concentration,
        ritual: Boolean(sp.meta?.ritual),
        classes: [...classSet].sort(),
        description,
        atHigherLevels: atHigherLevels || undefined,
        ...(scalingLevelDice ? { scalingLevelDice } : {}),
      };
    })
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
}

function parseRaceSize(rawSize: unknown): string {
  if (!Array.isArray(rawSize) || rawSize.length === 0) return 'Medium';
  const mapped = [...new Set(rawSize.map((s) => SIZE_MAP[String(s)] ?? String(s)))];
  if (mapped.includes('Small') && mapped.includes('Medium')) return 'Small or Medium';
  return mapped.join(' or ');
}

function parseRaceSpeed(rawSpeed: unknown): SpeciesSpeed {
  if (typeof rawSpeed === 'number') return { walk: rawSpeed };
  if (rawSpeed && typeof rawSpeed === 'object') {
    const rec = rawSpeed as RawRecord;
    const walk = typeof rec.walk === 'number' ? rec.walk : 30;
    const resolveMode = (v: unknown): number | undefined => {
      if (typeof v === 'number') return v;
      if (v === true) return walk;
      if (v && typeof v === 'object' && typeof (v as RawRecord).number === 'number') {
        return (v as RawRecord).number;
      }
      return undefined;
    };
    const out: SpeciesSpeed = { walk };
    const fly = resolveMode(rec.fly);
    const swim = resolveMode(rec.swim);
    const climb = resolveMode(rec.climb);
    if (fly !== undefined) out.fly = fly;
    if (swim !== undefined) out.swim = swim;
    if (climb !== undefined) out.climb = climb;
    return out;
  }
  return { walk: 30 };
}

function formatLanguageKey(rawKey: string): string {
  const cleaned = stripFiveToolsTags(rawKey).split('|')[0].trim().replace(/\u2019/g, "'");
  if (!cleaned) return '';
  if (cleaned.toLowerCase() === "thieves' cant" || cleaned.toLowerCase() === 'thieves cant') {
    return "Thieves' Cant";
  }
  return cleaned.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

function parseLanguageProficiencies(rawLangs: unknown): {
  languages: string[];
  languageChoices: LanguageChoiceSpec[];
} {
  if (!Array.isArray(rawLangs) || rawLangs.length === 0) {
    return { languages: [], languageChoices: [] };
  }
  const primary = rawLangs.find((obj) => obj && typeof obj === 'object') as RawRecord | undefined;
  if (!primary) return { languages: [], languageChoices: [] };

  const langs = new Set<string>();
  const languageChoices: LanguageChoiceSpec[] = [];

  for (const [k, v] of Object.entries(primary)) {
    if (k === 'other') continue;
    if (k === 'anyStandard' && typeof v === 'number' && v > 0) {
      languageChoices.push({ choose: Math.floor(v), pool: 'standard' });
    } else if (k === 'any' && typeof v === 'number' && v > 0) {
      languageChoices.push({ choose: Math.floor(v), pool: 'any' });
    } else if (k === 'choose' && v && typeof v === 'object') {
      const rec = v as RawRecord;
      const count = Math.max(1, Math.floor(Number(rec.count ?? 1)));
      const from = Array.isArray(rec.from)
        ? (rec.from as string[])
            .filter((item) => String(item).trim().toLowerCase() !== 'other')
            .map((item) => formatLanguageKey(String(item)))
            .filter(Boolean)
        : [];
      if (from.length > 0) {
        languageChoices.push({ choose: count, from });
      } else {
        languageChoices.push({ choose: count, pool: 'any' });
      }
    } else if (v === true) {
      const formatted = formatLanguageKey(k);
      if (formatted) langs.add(formatted);
    }
  }

  return { languages: [...langs], languageChoices };
}

function parseRaceAbilities(rawAbility: unknown): {
  abilityBonuses?: Partial<Record<AbilityKey, number>>;
  abilityChoice?: { from: AbilityKey[]; count: number; amount: number };
} {
  if (!Array.isArray(rawAbility) || rawAbility.length === 0) return {};
  const fixed: Partial<Record<AbilityKey, number>> = {};
  let abilityChoice: { from: AbilityKey[]; count: number; amount: number } | undefined;

  for (const item of rawAbility) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as RawRecord;
    for (const key of ABILITY_KEYS) {
      if (typeof rec[key] === 'number') {
        fixed[key] = (fixed[key] ?? 0) + rec[key];
      }
    }
    if (rec.choose && typeof rec.choose === 'object') {
      const from = Array.isArray(rec.choose.from)
        ? (rec.choose.from as string[]).filter((k): k is AbilityKey =>
            ABILITY_KEYS.includes(k as AbilityKey)
          )
        : [...ABILITY_KEYS];
      if (from.length > 0 && !abilityChoice) {
        abilityChoice = {
          from,
          count: Number(rec.choose.count ?? 1),
          amount: Number(rec.choose.amount ?? 1),
        };
      }
    }
  }

  return {
    abilityBonuses: Object.keys(fixed).length > 0 ? fixed : undefined,
    abilityChoice,
  };
}

function parseRaceSkills(rawSkills: unknown): {
  skillProficiencies: SkillKey[];
  skillChoices?: { choose: number; from: SkillKey[] };
} {
  const fixed = new Set<SkillKey>();
  let skillChoices: { choose: number; from: SkillKey[] } | undefined;

  if (Array.isArray(rawSkills)) {
    for (const obj of rawSkills) {
      if (!obj || typeof obj !== 'object') continue;
      const rec = obj as RawRecord;
      if (typeof rec.any === 'number') {
        skillChoices = { choose: rec.any, from: [...ALL_SKILLS] };
      } else if (rec.choose && typeof rec.choose === 'object') {
        const from = Array.isArray(rec.choose.from)
          ? (rec.choose.from as string[])
              .map(normalizeSkill)
              .filter((s): s is SkillKey => s !== null)
          : [...ALL_SKILLS];
        skillChoices = {
          choose: Number(rec.choose.count ?? 1),
          from: from.length > 0 ? from : [...ALL_SKILLS],
        };
      } else {
        for (const [k, v] of Object.entries(rec)) {
          if (v === true) {
            const norm = normalizeSkill(k);
            if (norm) fixed.add(norm);
          }
        }
      }
    }
  }

  return { skillProficiencies: [...fixed], skillChoices };
}

function parseRecordProficiencyKeys(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<string>();
  for (const obj of raw) {
    if (!obj || typeof obj !== 'object') continue;
    for (const [k, v] of Object.entries(obj as RawRecord)) {
      if (v === true) {
        out.add(stripFiveToolsTags(k.split('|')[0]));
      }
    }
  }
  return [...out];
}

function extractRaceTraits(rawEntries: unknown): SpeciesTrait[] {
  if (!Array.isArray(rawEntries)) return [];
  const traits: SpeciesTrait[] = [];

  for (const entry of rawEntries) {
    if (typeof entry === 'string') {
      const cleaned = stripFiveToolsTags(entry);
      if (cleaned) traits.push({ name: 'Trait', description: cleaned });
    } else if (entry && typeof entry === 'object') {
      const rec = entry as RawRecord;
      const name = rec.name ? stripFiveToolsTags(String(rec.name)) : '';
      if (name && SKIPPED_RACE_ENTRY_NAMES.has(name.toLowerCase())) continue;
      const desc = flattenEntries(rec.entries ?? rec.entry ?? rec.items);
      if (name && desc) traits.push({ name, description: desc });
    }
  }

  return traits;
}

/**
 * Extract 2024 (`XPHB`) lineage / legacy / ancestry sub-options from a race record:
 * 1) Named `additionalSpells` lineages (Tiefling Fiendish Legacies, Elf Lineages, Gnome Lineages)
 * 2) `Draconic Ancestry` table (Dragonborn)
 * 3) `Giant Ancestry` list (Goliath)
 */
function extractLineageSubOptions(
  race: RawRecord,
  baseId: string,
  source: string
): { label?: string; options: SpeciesSubOption[] } {
  const options: SpeciesSubOption[] = [];
  let label: string | undefined;

  // Helper to locate a table row OR list item describing a named lineage (e.g. Fiendish Legacies / Elven Lineages / Gnomish Lineage)
  const findLineageTableDetail = (lineageName: string): string | null => {
    if (!Array.isArray(race.entries)) return null;
    const targetLower = lineageName.toLowerCase();
    for (const entry of race.entries) {
      if (!entry || typeof entry !== 'object') continue;
      const subEntries = (entry as RawRecord).entries;
      if (!Array.isArray(subEntries)) continue;
      for (const node of subEntries) {
        if (!node || typeof node !== 'object') continue;
        const rec = node as RawRecord;
        if (rec.type === 'table') {
          const rows = rec.rows as unknown[][];
          const cols = (rec.colLabels as string[]) ?? [];
          if (!Array.isArray(rows)) continue;
          const match = rows.find(
            (r) =>
              Array.isArray(r) &&
              stripFiveToolsTags(String(r[0] ?? '')).toLowerCase() === targetLower
          );
          if (match) {
            return match
              .slice(1)
              .map((cell, idx) => {
                const header = cols[idx + 1] ? `${stripFiveToolsTags(cols[idx + 1])}: ` : '';
                return `${header}${stripFiveToolsTags(String(cell))}`;
              })
              .join(' | ');
          }
        } else if (rec.type === 'list' && Array.isArray(rec.items)) {
          for (const item of rec.items as RawRecord[]) {
            if (!item || typeof item !== 'object' || !item.name) continue;
            const itemName = stripFiveToolsTags(String(item.name)).replace(/\.$/, '').trim();
            if (itemName.toLowerCase() === targetLower) {
              const desc = flattenEntries(item.entries ?? item.entry);
              if (desc) return desc;
            }
          }
        }
      }
    }
    return null;
  };

  // 1. Named `additionalSpells` lineages (Tiefling, Elf, Gnome, etc.)
  if (Array.isArray(race.additionalSpells)) {
    const namedBlocks = (race.additionalSpells as RawRecord[]).filter(
      (b) => b && typeof b === 'object' && typeof b.name === 'string' && b.name.trim()
    );
    if (namedBlocks.length > 1) {
      const entryNames = Array.isArray(race.entries)
        ? (race.entries as RawRecord[]).map((e) => String(e?.name ?? ''))
        : [];
      label =
        entryNames.find((n) => /lineage|legacy|ancestry|heritage/i.test(n)) || 'Lineage';

      for (const block of namedBlocks) {
        const optName = String(block.name).trim();
        const innateSpells = parseAdditionalSpellBlock(block);
        const detail = findLineageTableDetail(optName);

        // Extract mechanical speed/darkvision/resistance overrides mentioned in 2024 lineage table rows
        let darkvision: number | undefined;
        let speed: Partial<SpeciesSpeed> | undefined;
        let resistances: string[] | undefined;
        if (detail) {
          const dvMatch = detail.match(/Darkvision[^\d]*(\d+)\s*feet/i);
          if (dvMatch) darkvision = Number(dvMatch[1]);
          const spdMatch = detail.match(/Speed increases to (\d+)\s*feet/i);
          if (spdMatch) speed = { walk: Number(spdMatch[1]) };
          const resMatch = detail.match(/Resistance to ([A-Za-z]+) damage/i);
          if (resMatch) resistances = [titleCase(resMatch[1])];
        }

        options.push({
          id: `${baseId}-${slugify(optName)}`,
          name: optName,
          source,
          kind: 'lineage',
          darkvision,
          speed,
          defenses: resistances ? { resistances } : undefined,
          traits: detail
            ? [{ name: `${optName} (${label})`, description: detail }]
            : [],
          innateSpells: innateSpells.length > 0 ? innateSpells : undefined,
        });
      }
      return { label, options };
    }
  }

  // 2. Draconic / Chromatic / Gem / Metallic Ancestry table (Dragonborn PHB, XPHB & FTD)
  if (Array.isArray(race.entries)) {
    const draconicEntry = (race.entries as RawRecord[]).find(
      (e) =>
        e &&
        typeof e === 'object' &&
        /^(draconic|chromatic|gem|metallic)\s+ancestry$/i.test(String(e.name ?? '').trim())
    );
    if (draconicEntry && Array.isArray(draconicEntry.entries)) {
      const tbl = (draconicEntry.entries as RawRecord[]).find((n) => n?.type === 'table');
      if (tbl && Array.isArray(tbl.rows)) {
        label = stripFiveToolsTags(String(draconicEntry.name ?? 'Draconic Ancestry'));
        for (const row of tbl.rows as unknown[][]) {
          if (!Array.isArray(row) || row.length < 2) continue;
          const dragon = stripFiveToolsTags(String(row[0]));
          const dmgType = stripFiveToolsTags(String(row[1]));
          const breath = row[2] ? ` · Breath Weapon: ${stripFiveToolsTags(String(row[2]))}` : '';
          options.push({
            id: `${baseId}-${slugify(dragon)}`,
            name: `${dragon} (${dmgType})`,
            source,
            kind: 'ancestry',
            defenses: dmgType ? { resistances: [titleCase(dmgType)] } : undefined,
            traits: [
              {
                name: `${dragon} ${label}`,
                description: `Damage Resistance & Breath Weapon Type: ${dmgType}${breath}.`,
              },
            ],
          });
        }
        if (options.length > 0) return { label, options };
      }
    }

    // 3. Giant Ancestry list (2024 Goliath)
    const giantEntry = (race.entries as RawRecord[]).find(
      (e) => e && typeof e === 'object' && /giant ancestry/i.test(String(e.name ?? ''))
    );
    if (giantEntry && Array.isArray(giantEntry.entries)) {
      const listNode = (giantEntry.entries as RawRecord[]).find((n) => n?.type === 'list');
      if (listNode && Array.isArray(listNode.items)) {
        label = 'Giant Ancestry';
        for (const item of listNode.items as RawRecord[]) {
          if (!item || typeof item !== 'object' || !item.name) continue;
          const boonName = stripFiveToolsTags(String(item.name));
          const boonDesc = flattenEntries(item.entries ?? item.entry);
          options.push({
            id: `${baseId}-${slugify(boonName)}`,
            name: boonName,
            source,
            kind: 'ancestry',
            traits: [{ name: boonName, description: boonDesc }],
          });
        }
        if (options.length > 0) return { label, options };
      }
    }
  }

  // 4. 5etools `_versions` sub-options (Aasimar [MPMM], Shifter [MPMM/EFA], Kobold [MPMM], Custom Lineage [TCE], Faerie/Kithkin [LFL])
  if (Array.isArray(race._versions) && race._versions.length > 0) {
    const versionEntries: RawRecord[] = [];
    for (const ver of race._versions as RawRecord[]) {
      if (!ver || typeof ver !== 'object') continue;
      if (typeof ver.name === 'string' && ver.name.trim()) {
        versionEntries.push(ver);
      } else if (ver._abstract && Array.isArray(ver._implementations)) {
        for (const impl of ver._implementations as RawRecord[]) {
          const vars = (impl._variables ?? {}) as RawRecord;
          const tplName = String(ver._abstract.name ?? '').replace(
            /\{\{([^}]+)\}\}/g,
            (_m, k: string) => String(vars[k] ?? '')
          );
          if (tplName.trim()) {
            versionEntries.push({ ...ver._abstract, ...impl, name: tplName });
          }
        }
      }
    }

    if (versionEntries.length > 0) {
      const baseTitle = String(race.name ?? '').trim();
      const firstModReplace = versionEntries[0]?._mod?.entries;
      const firstRepName = Array.isArray(firstModReplace)
        ? firstModReplace.find((m: RawRecord) => typeof m?.replace === 'string')?.replace
        : typeof firstModReplace?.replace === 'string'
          ? firstModReplace.replace
          : undefined;
      label = firstRepName ? stripFiveToolsTags(String(firstRepName)) : 'Lineage';

      const seenVerIds = new Set<string>();
      for (const ver of versionEntries) {
        const rawVerName = String(ver.name ?? '').trim();
        const optName = rawVerName.includes(';')
          ? rawVerName.split(';').slice(1).join(';').trim()
          : rawVerName.replace(new RegExp(`^${baseTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[-—:]*\\s*`, 'i'), '').trim() || rawVerName;
        if (!optName) continue;

        let verId = `${baseId}-${slugify(optName)}`;
        let idx = 2;
        while (seenVerIds.has(verId)) verId = `${baseId}-${slugify(optName)}-${idx++}`;
        seenVerIds.add(verId);

        const traits: SpeciesTrait[] = [];
        const modEntries = ver._mod?.entries;
        const modList = Array.isArray(modEntries) ? modEntries : modEntries ? [modEntries] : [];
        for (const m of modList) {
          if (!m || typeof m !== 'object') continue;
          const itemList = Array.isArray(m.items) ? m.items : m.items ? [m.items] : [];
          for (const it of itemList) {
            if (it && typeof it === 'object' && it.name) {
              const tName = stripFiveToolsTags(String(it.name));
              const tDesc = flattenEntries(it.entries ?? it.entry);
              if (tName && tDesc) traits.push({ name: tName, description: tDesc });
            }
          }
        }

        // Fall back to matching list item inside race.entries (e.g. Faerie/Kithkin [LFL])
        if (traits.length === 0) {
          const fallbackDetail = findLineageTableDetail(optName);
          if (fallbackDetail) {
            traits.push({ name: optName, description: fallbackDetail });
          }
        }

        const verSkills = parseRaceSkills(ver.skillProficiencies);
        const verSpells = parseAdditionalSpellsArray(ver.additionalSpells);
        const verDarkvision = typeof ver.darkvision === 'number' ? ver.darkvision : undefined;
        const verSpeed = ver.speed !== undefined ? parseRaceSpeed(ver.speed) : undefined;

        options.push({
          id: verId,
          name: optName,
          source: String(ver.source ?? source),
          kind: 'lineage',
          darkvision: verDarkvision,
          speed: verSpeed,
          skillProficiencies:
            verSkills.skillProficiencies.length > 0 ? verSkills.skillProficiencies : undefined,
          skillChoices: verSkills.skillChoices,
          defenses: extractDefenseProfile(ver),
          traits,
          innateSpells: verSpells.length > 0 ? verSpells : undefined,
        });
      }

      if (options.length > 0) return { label, options };
    }
  }

  return { options: [] };
}

/**
 * Transform raw 5etools races + subraces into `CompendiumRace[]` where:
 * - 2014 subraces attach cleanly as `subOptions[]` under their base race
 * - 2024 lineages / ancestries attach cleanly as `subOptions[]`
 * - `additionalSpells` are extracted as `innateSpells[]`
 */
export function transformRaces(
  rawRaces: RawRecord[],
  rawSubraces: RawRecord[] = []
): CompendiumRace[] {
  const races = resolveCopyInheritance(
    rawRaces,
    (r) => `${String(r.name).toLowerCase()}|${String(r.source).toLowerCase()}`
  );
  const subraces = resolveCopyInheritance(
    rawSubraces,
    (sr) =>
      `${String(sr.raceName).toLowerCase()}|${String(sr.raceSource).toLowerCase()}|${String(sr.name ?? '').toLowerCase()}|${String(sr.source).toLowerCase()}`
  );

  const namedSubsByRace = new Map<string, RawRecord[]>();
  const unnamedSubByRace = new Map<string, RawRecord>();

  for (const sr of subraces) {
    const parentKey = `${String(sr.raceName ?? '').toLowerCase()}|${String(sr.raceSource ?? 'PHB').toLowerCase()}`;
    if (!sr.name) {
      unnamedSubByRace.set(parentKey, sr);
    } else {
      const list = namedSubsByRace.get(parentKey) ?? [];
      list.push(sr);
      namedSubsByRace.set(parentKey, list);
    }
  }

  const out: CompendiumRace[] = [];
  const seenIds = new Set<string>();

  for (const race of races) {
    const baseName = String(race.name ?? '');
    if (!baseName) continue;
    const edition = detectEdition(race);
    const source = String(race.source ?? (edition === '2024' ? 'XPHB' : 'PHB'));
    if (isExcludedSource(source)) continue;
    // Exclude DMG NPC monster-race templates (Skeleton, Zombie, Gnoll, etc.) from player species picker
    if (
      Array.isArray(race.traitTags) &&
      race.traitTags.some((t: unknown) => String(t).toLowerCase() === 'npc race')
    ) {
      continue;
    }
    const parentKey = `${baseName.toLowerCase()}|${source.toLowerCase()}`;

    // Merge unnamed subrace metadata if present
    const unnamedSub = unnamedSubByRace.get(parentKey);
    const effectiveBase = unnamedSub ? { ...race, ...unnamedSub, name: baseName, source } : race;

    const idBase = `${slugify(baseName)}-${slugify(source)}`;
    let id = idBase;
    let suffix = 2;
    while (seenIds.has(id)) {
      id = `${idBase}-${suffix++}`;
    }
    seenIds.add(id);

    let { abilityBonuses, abilityChoice } = parseRaceAbilities(effectiveBase.ability);
    const { skillProficiencies, skillChoices } = parseRaceSkills(effectiveBase.skillProficiencies);
    const parsedBaseLangs = parseLanguageProficiencies(effectiveBase.languageProficiencies);
    let languages = parsedBaseLangs.languages;
    const languageChoices: LanguageChoiceSpec[] = [...parsedBaseLangs.languageChoices];

    // 5etools `lineage: "VRGR"` (MPMM, AAG, VRGR, FTD, WBtW, DSotDQ, SCC) encodes flexible ASI (+2/+1 or +1/+1/+1)
    // and Common + 1 extra language
    const isFlexibleLineage = effectiveBase.lineage === 'VRGR' || effectiveBase.lineage === true;
    if (isFlexibleLineage) {
      if (!abilityBonuses && !abilityChoice && edition === '2014') {
        abilityChoice = { from: [...ABILITY_KEYS], count: 3, amount: 1 };
      }
      if (languages.length === 0 && languageChoices.length === 0) {
        languages = ['Common'];
        languageChoices.push({ choose: 1, pool: 'any' });
      }
    }

    // Build subOptions from 2014 named subraces AND/OR lineages/ancestries (e.g. Dragonborn [PHB] has both EGW subraces and 10 PHB Draconic Ancestries)
    const namedSubs = (namedSubsByRace.get(parentKey) ?? []).filter(
      (sr) => !isExcludedSource(sr.source ?? source)
    );
    let subOptionLabel: string | undefined;
    let subOptions: SpeciesSubOption[] | undefined;
    let baseInnateSpells: InnateSpellGrant[] = [];

    if (namedSubs.length > 0) {
      subOptionLabel = 'Subrace';
      const seenSubIds = new Set<string>();
      subOptions = namedSubs
        .map((sub): SpeciesSubOption => {
          const subName = String(sub.name);
          const subSource = String(sub.source ?? source);
          let subId = `${slugify(baseName)}-${slugify(subName)}-${slugify(subSource)}`;
          let sIdx = 2;
          while (seenSubIds.has(subId)) subId = `${subId}-${sIdx++}`;
          seenSubIds.add(subId);

          const subAb = parseRaceAbilities(sub.ability);
          const subSk = parseRaceSkills(sub.skillProficiencies);
          const subLangMeta = parseLanguageProficiencies(sub.languageProficiencies);
          const subSpells = parseAdditionalSpellsArray(sub.additionalSpells);

          const ow = sub.overwrite && typeof sub.overwrite === 'object' ? (sub.overwrite as RawRecord) : null;
          const replacedTraits: string[] = [];
          if (Array.isArray(sub.entries)) {
            for (const ent of sub.entries as RawRecord[]) {
              if (ent && typeof ent === 'object' && ent.data?.overwrite) {
                replacedTraits.push(stripFiveToolsTags(String(ent.data.overwrite)));
              }
            }
          }

          return {
            id: subId,
            name: subName,
            source: subSource,
            kind: 'subrace',
            speed: sub.speed !== undefined ? parseRaceSpeed(sub.speed) : undefined,
            darkvision: typeof sub.darkvision === 'number' ? sub.darkvision : undefined,
            languages: subLangMeta.languages.length > 0 ? subLangMeta.languages : undefined,
            ...(subLangMeta.languageChoices.length > 0
              ? { languageChoices: subLangMeta.languageChoices }
              : {}),
            abilityBonuses: subAb.abilityBonuses,
            abilityChoice: subAb.abilityChoice,
            skillProficiencies: subSk.skillProficiencies.length > 0 ? subSk.skillProficiencies : undefined,
            skillChoices: subSk.skillChoices,
            weaponProficiencies: parseRecordProficiencyKeys(sub.weaponProficiencies),
            armorProficiencies: parseRecordProficiencyKeys(sub.armorProficiencies),
            defenses: extractDefenseProfile(sub),
            bonusFeat: extractRaceBonusFeat(sub, detectEdition(sub, subSource)),
            traits: extractRaceTraits(sub.entries),
            innateSpells: subSpells.length > 0 ? subSpells : undefined,
            ...(ow?.ability ? { replacesAbilities: true } : {}),
            ...(ow?.languageProficiencies ? { replacesLanguages: true } : {}),
            ...(ow?.skillProficiencies ? { replacesSkills: true } : {}),
            ...(replacedTraits.length > 0 ? { replacesTraitNames: replacedTraits } : {}),
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));

      // Also include Draconic Ancestry options if the base race defines a Draconic Ancestry table (e.g. Dragonborn [PHB])
      const extraLineages = extractLineageSubOptions(effectiveBase, id, source);
      if (extraLineages.options.length > 0 && extraLineages.options.every((o) => o.kind === 'ancestry')) {
        subOptionLabel = `${extraLineages.label ?? 'Ancestry'} / Subrace`;
        subOptions = [...extraLineages.options, ...subOptions];
      }

      // Unnamed/shared additionalSpells on the base race
      baseInnateSpells = parseAdditionalSpellsArray(effectiveBase.additionalSpells);
    } else {
      const lineages = extractLineageSubOptions(effectiveBase, id, source);
      if (lineages.options.length > 0) {
        subOptionLabel = lineages.label;
        subOptions = lineages.options;
        // Include only unnamed base-level additionalSpells (named ones belong to their lineage subOption)
        if (Array.isArray(effectiveBase.additionalSpells)) {
          const unnamedBlocks = (effectiveBase.additionalSpells as RawRecord[]).filter(
            (b) => b && typeof b === 'object' && !b.name
          );
          baseInnateSpells = parseAdditionalSpellsArray(unnamedBlocks);
        }
      } else {
        baseInnateSpells = parseAdditionalSpellsArray(effectiveBase.additionalSpells);
      }
    }

    out.push({
      id,
      name: baseName,
      baseRaceName: baseName,
      source,
      edition,
      size: parseRaceSize(effectiveBase.size),
      speed: parseRaceSpeed(effectiveBase.speed),
      darkvision: typeof effectiveBase.darkvision === 'number' ? effectiveBase.darkvision : undefined,
      languages: languages.length > 0 ? languages : ['Common'],
      ...(languageChoices.length > 0 ? { languageChoices } : {}),
      abilityBonuses,
      abilityChoice,
      skillProficiencies,
      skillChoices,
      weaponProficiencies: parseRecordProficiencyKeys(effectiveBase.weaponProficiencies),
      armorProficiencies: parseRecordProficiencyKeys(effectiveBase.armorProficiencies),
      defenses: extractDefenseProfile(effectiveBase),
      bonusFeat: extractRaceBonusFeat(effectiveBase, edition),
      traits: extractRaceTraits(effectiveBase.entries),
      innateSpells: baseInnateSpells.length > 0 ? baseInnateSpells : undefined,
      subOptionLabel,
      subOptions,
    });
  }

  return out.sort((a, b) => a.name.localeCompare(b.name) || a.edition.localeCompare(b.edition));
}

function mapItemType(rawType: unknown): {
  category: ItemCategory;
  armorCategory?: ArmorCategory;
  maxDexBonus?: number | null;
  weaponRangeType?: 'melee' | 'ranged';
} {
  const code = String(rawType ?? '').split('|')[0].toUpperCase();
  switch (code) {
    case 'LA':
      return { category: 'armor', armorCategory: 'light', maxDexBonus: null };
    case 'MA':
      return { category: 'armor', armorCategory: 'medium', maxDexBonus: 2 };
    case 'HA':
      return { category: 'armor', armorCategory: 'heavy', maxDexBonus: 0 };
    case 'S':
      return { category: 'shield', armorCategory: 'shield', maxDexBonus: null };
    case 'M':
      return { category: 'weapon', weaponRangeType: 'melee' };
    case 'R':
      return { category: 'weapon', weaponRangeType: 'ranged' };
    default:
      return { category: 'gear' };
  }
}

/** Transform raw 5etools items-base + non-magic items + weapon mastery definitions into CompendiumItem[] */
export function transformItems(
  rawBaseItems: RawRecord[],
  rawItems: RawRecord[] = [],
  rawMasteries: RawRecord[] = []
): CompendiumItem[] {
  const masteryDescMap = new Map<string, string>();
  for (const m of rawMasteries) {
    if (m && typeof m === 'object' && m.name) {
      const mName = String(m.name).trim().toLowerCase();
      const mDesc = flattenEntries(m.entries);
      if (mDesc) masteryDescMap.set(mName, mDesc);
    }
  }

  const baseResolved = resolveCopyInheritance(
    rawBaseItems,
    (i) => `${String(i.name).toLowerCase()}|${String(i.source).toLowerCase()}`
  );
  // Resolve _copy across ALL rawItems BEFORE filtering by rarity so magic _copy items inherit their parent's rarity
  // and never leak into non-magic items.json with broken/empty descriptions
  const allItemsResolved = resolveCopyInheritance(
    rawItems,
    (i) => `${String(i.name).toLowerCase()}|${String(i.source).toLowerCase()}`
  );
  const gearResolved = allItemsResolved.filter((i) => {
    const r = String(i.rarity ?? '').toLowerCase().trim();
    return !r || r === 'none' || r === 'unknown';
  });

  // Filter out firearms/futuristic/modern items unless core PHB/XPHB, keep standard fantasy gear
  const EXCLUDED_TYPES = new Set(['AIR', 'SHP', 'VEH', 'SPC', 'MNT', 'TAH', 'TG', '$', '$A', '$C', '$G']);

  const combined = [...baseResolved, ...gearResolved];
  const out: CompendiumItem[] = [];
  const seenIds = new Set<string>();

  for (const item of combined) {
    const name = String(item.name ?? '').trim();
    if (!name) continue;
    if (item.age && item.age !== 'renaissance' && !['PHB', 'XPHB'].includes(String(item.source ?? ''))) {
      continue;
    }

    const rawTypeCode = String(item.type ?? '').split('|')[0].toUpperCase();
    if (EXCLUDED_TYPES.has(rawTypeCode)) continue;

    const edition = detectEdition(item);
    const source = String(item.source ?? (edition === '2024' ? 'XPHB' : 'PHB'));
    if (isExcludedSource(source)) continue;
    const id = `${slugify(name)}-${slugify(source)}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const mapped = mapItemType(item.type);
    const props: string[] = Array.isArray(item.property)
      ? item.property
          .map((p: unknown) => {
            const pCode = String(p).split('|')[0].toUpperCase();
            return WEAPON_PROPERTY_MAP[pCode] ?? pCode;
          })
          .filter(Boolean)
      : [];

    const weaponCategory =
      item.weaponCategory === 'simple' || item.weaponCategory === 'martial'
        ? item.weaponCategory
        : undefined;

    const strengthReq = item.strength ? Number(item.strength) || undefined : undefined;
    const desc = flattenEntries(item.entries);

    let mastery: string | undefined;
    let masteryDescription: string | undefined;
    if (Array.isArray(item.mastery) && item.mastery.length > 0) {
      const rawMastery = String(item.mastery[0]).split('|')[0].trim();
      if (rawMastery) {
        mastery = rawMastery;
        masteryDescription = masteryDescMap.get(rawMastery.toLowerCase());
      }
    }

    out.push({
      id,
      name,
      source,
      edition,
      category: mapped.category,
      armorCategory: mapped.armorCategory,
      ac: typeof item.ac === 'number' ? item.ac : mapped.category === 'shield' ? 2 : undefined,
      maxDexBonus: mapped.category === 'armor' ? mapped.maxDexBonus : undefined,
      strengthReq,
      stealthDisadvantage: item.stealth ? true : undefined,
      weaponCategory,
      weaponRangeType: mapped.weaponRangeType,
      damage: typeof item.dmg1 === 'string' ? item.dmg1 : undefined,
      versatileDamage: typeof item.dmg2 === 'string' ? item.dmg2 : undefined,
      damageType: item.dmgType ? DAMAGE_TYPE_MAP[String(item.dmgType)] ?? String(item.dmgType) : undefined,
      properties: props.length > 0 ? props : undefined,
      mastery,
      masteryDescription,
      range: typeof item.range === 'string' ? item.range : undefined,
      weight: typeof item.weight === 'number' ? item.weight : undefined,
      valueCp: typeof item.value === 'number' ? item.value : undefined,
      description: desc || undefined,
    });
  }

  return out.sort((a, b) => a.name.localeCompare(b.name) || a.edition.localeCompare(b.edition));
}

function parseSignedBonus(val: unknown): number | undefined {
  if (typeof val === 'number' && !Number.isNaN(val) && val !== 0) return val;
  if (typeof val === 'string') {
    const m = val.match(/^([+-]?\d+)$/);
    if (m) {
      const n = Number(m[1]);
      if (n !== 0) return n;
    }
  }
  return undefined;
}

function parseItemAbilityOverrides(
  rawAbility: unknown
): Partial<Record<AbilityKey, number>> | undefined {
  if (!rawAbility || typeof rawAbility !== 'object') return undefined;
  const staticObj = (rawAbility as RawRecord).static;
  if (!staticObj || typeof staticObj !== 'object') return undefined;
  const out: Partial<Record<AbilityKey, number>> = {};
  for (const ab of ABILITY_KEYS) {
    const val = (staticObj as RawRecord)[ab];
    if (typeof val === 'number' && val > 0) {
      out[ab] = val;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function parseItemRecharge(recharge: unknown, rechargeAmount: unknown): string | undefined {
  const parts: string[] = [];
  if (typeof recharge === 'string' && recharge.trim()) {
    parts.push(titleCase(recharge.trim()));
  }
  if (rechargeAmount !== undefined && rechargeAmount !== null) {
    const amt = stripFiveToolsTags(String(rechargeAmount)).trim();
    if (amt) parts.push(`(${amt})`);
  }
  return parts.length > 0 ? parts.join(' ') : undefined;
}

function parseItemAttachedSpells(
  rawAttached: unknown
): Array<{ spellName: string; usage: string }> | undefined {
  if (!rawAttached) return undefined;
  const out: Array<{ spellName: string; usage: string }> = [];
  const seen = new Set<string>();

  const pushSpell = (raw: unknown, usage: string) => {
    if (typeof raw !== 'string') return;
    const clean = stripFiveToolsTags(raw.split('|')[0].split('#')[0]).trim();
    if (!clean) return;
    const formatted = clean
      .split(/\s+/)
      .map((w) => (['of', 'the', 'and', 'to', 'in', 'on', 'with', 'from', 'or'].includes(w.toLowerCase()) ? w.toLowerCase() : titleCase(w)))
      .join(' ')
      .replace(/^./, (c) => c.toUpperCase());
    const key = formatted.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ spellName: formatted, usage });
  };

  if (Array.isArray(rawAttached)) {
    for (const s of rawAttached) pushSpell(s, 'Charges / Item');
  } else if (typeof rawAttached === 'object') {
    const rec = rawAttached as RawRecord;
    if (Array.isArray(rec.will)) {
      for (const s of rec.will) pushSpell(s, 'At-will');
    }
    if (rec.charges && typeof rec.charges === 'object') {
      for (const [cost, list] of Object.entries(rec.charges as RawRecord)) {
        if (Array.isArray(list)) {
          const c = Number(cost);
          const usage = c === 1 ? '1 charge' : `${cost} charges`;
          for (const s of list) pushSpell(s, usage);
        }
      }
    }
    if (rec.daily && typeof rec.daily === 'object') {
      for (const [freq, list] of Object.entries(rec.daily as RawRecord)) {
        if (Array.isArray(list)) {
          const n = freq.replace(/[^0-9]/g, '') || '1';
          for (const s of list) pushSpell(s, `${n}/Day`);
        }
      }
    }
    if (rec.limited && typeof rec.limited === 'object') {
      for (const [freq, list] of Object.entries(rec.limited as RawRecord)) {
        if (Array.isArray(list)) {
          for (const s of list) pushSpell(s, `${freq}/Use`);
        }
      }
    }
    if (rec.other && Array.isArray(rec.other)) {
      for (const s of rec.other) pushSpell(s, 'Item');
    }
  }

  return out.length > 0 ? out : undefined;
}

const CORE_MAGIC_VARIANT_NAMES = new Set([
  '+1 weapon',
  '+2 weapon',
  '+3 weapon',
  '+1 armor',
  '+2 armor',
  '+3 armor',
  '+1 shield (*)',
  '+2 shield (*)',
  '+3 shield (*)',
  'flame tongue',
  'mithral armor',
  'adamantine armor',
  'vicious weapon',
  'weapon of warning',
]);

/** Expand core magic variants for BOTH 2024 (XDMG/XPHB) and 2014 (DMG/PHB),
 *  plus emit compact generic/base entries for all remaining official magicvariants.json items */
function expandCoreMagicVariants(
  baseResolved: RawRecord[],
  rawVariants: RawRecord[],
  masteryDescMap: Map<string, string>,
  seenIds: Set<string>
): CompendiumItem[] {
  if (!Array.isArray(rawVariants) || rawVariants.length === 0) return [];

  const isCoreEquipType = (b: RawRecord): boolean => {
    const code = String(b.type ?? '').split('|')[0].toUpperCase();
    return ['LA', 'MA', 'HA', 'S', 'M', 'R'].includes(code);
  };

  // Core base weapons, armor, and shields partitioned by edition (2024 XPHB & 2014 PHB)
  const coreBases2024 = baseResolved.filter(
    (b) => String(b.source ?? '') === 'XPHB' && isCoreEquipType(b)
  );
  const coreBases2014 = baseResolved.filter(
    (b) => String(b.source ?? '') === 'PHB' && isCoreEquipType(b)
  );

  // Strict requirement matcher supporting all 5etools magicvariants.json requirement keys.
  // Returns false on unknown keys so weapon-only variants never leak onto armor/shields.
  const matchesRequirement = (base: RawRecord, req: RawRecord): boolean => {
    const baseType = String(base.type ?? '').split('|')[0].toUpperCase();
    const baseName = String(base.name ?? '');
    const baseNameLower = baseName.toLowerCase();
    const isWeapon = baseType === 'M' || baseType === 'R' || base.weapon === true;
    const isArmor = ['LA', 'MA', 'HA'].includes(baseType) || base.armor === true;
    const basePropCodes = new Set(
      (Array.isArray(base.property) ? base.property : []).map((p: unknown) =>
        String(p).split('|')[0].toUpperCase()
      )
    );

    for (const [k, v] of Object.entries(req)) {
      if (k === 'weapon') {
        if (Boolean(v) !== isWeapon) return false;
      } else if (k === 'armor') {
        if (Boolean(v) !== isArmor) return false;
      } else if (k === 'type' && typeof v === 'string') {
        const reqCode = v.split('|')[0].toUpperCase();
        if (baseType !== reqCode) return false;
      } else if (k === 'weaponCategory' && typeof v === 'string') {
        if (!isWeapon || String(base.weaponCategory ?? '').toLowerCase() !== v.toLowerCase()) {
          return false;
        }
      } else if (k === 'property' && typeof v === 'string') {
        const reqProp = v.split('|')[0].toUpperCase();
        if (!basePropCodes.has(reqProp)) return false;
      } else if (k === 'dmgType' && typeof v === 'string') {
        if (String(base.dmgType ?? '').toUpperCase() !== v.toUpperCase()) return false;
      } else if (k === 'sword') {
        const isSword =
          base.sword === true || /sword|scimitar|rapier|greatsword|shortsword/i.test(baseName);
        if (Boolean(v) !== isSword) return false;
      } else if (k === 'axe') {
        const isAxe = base.axe === true || /axe|halberd/i.test(baseName);
        if (Boolean(v) !== isAxe) return false;
      } else if (k === 'bow') {
        const isBow = base.bow === true || /shortbow|longbow/i.test(baseName);
        if (Boolean(v) !== isBow) return false;
      } else if (k === 'crossbow') {
        const isXbow = base.crossbow === true || /crossbow/i.test(baseName);
        if (Boolean(v) !== isXbow) return false;
      } else if (k === 'spear') {
        const isSpear = base.spear === true || /\bspear\b|\bpike\b|\btrident\b|\bjavelin\b/i.test(baseName);
        if (Boolean(v) !== isSpear) return false;
      } else if (k === 'polearm') {
        const isPolearm =
          base.polearm === true || /glaive|halberd|pike|quarterstaff|spear/i.test(baseName);
        if (Boolean(v) !== isPolearm) return false;
      } else if (k === 'arrow') {
        const isArrow = base.arrow === true || /arrow/i.test(baseName);
        if (Boolean(v) !== isArrow) return false;
      } else if (k === 'bolt') {
        const isBolt = base.bolt === true || /bolt/i.test(baseName);
        if (Boolean(v) !== isBolt) return false;
      } else if (k === 'net') {
        const isNet = base.net === true || baseNameLower === 'net';
        if (Boolean(v) !== isNet) return false;
      } else if (k === 'name' && typeof v === 'string') {
        if (baseNameLower !== v.toLowerCase()) return false;
      } else if (k === 'source' && typeof v === 'string') {
        if (String(base.source ?? '').toUpperCase() !== v.toUpperCase()) return false;
      } else if (k === 'scfType' && typeof v === 'string') {
        if (String(base.scfType ?? '').toLowerCase() !== v.toLowerCase()) return false;
      } else {
        // Unknown requirement key: fail closed to prevent invalid cross-category expansions
        return false;
      }
    }
    return true;
  };

  const matchesExclude = (base: RawRecord, excludes: RawRecord): boolean => {
    const baseNameLower = String(base.name ?? '').toLowerCase();
    const basePropCodes = new Set(
      (Array.isArray(base.property) ? base.property : []).map((p: unknown) =>
        String(p).split('|')[0].toUpperCase()
      )
    );
    if (excludes.name) {
      const names = Array.isArray(excludes.name) ? excludes.name : [excludes.name];
      if (names.some((n) => baseNameLower === String(n).toLowerCase())) return true;
    }
    if (excludes.net === true && (base.net === true || baseNameLower === 'net')) {
      return true;
    }
    if (excludes.property) {
      const props = Array.isArray(excludes.property) ? excludes.property : [excludes.property];
      if (props.some((p) => basePropCodes.has(String(p).split('|')[0].toUpperCase()))) {
        return true;
      }
    }
    if (excludes.bulletFirearm === true && base.bulletFirearm === true) return true;
    if (excludes.cellEnergy === true && base.cellEnergy === true) return true;
    return false;
  };

  const inferGenericCategory = (
    requires: RawRecord[],
    variantName: string
  ): CompendiumItem['category'] => {
    const hasReqKey = (keys: string[]) =>
      requires.some((r) => keys.some((k) => r[k] !== undefined && r[k] !== false));
    const reqTypes = new Set(
      requires
        .map((r) => (typeof r.type === 'string' ? r.type.split('|')[0].toUpperCase() : ''))
        .filter(Boolean)
    );
    if (
      hasReqKey(['weapon', 'weaponCategory', 'sword', 'axe', 'bow', 'crossbow', 'spear', 'polearm', 'net', 'dmgType']) ||
      reqTypes.has('M') ||
      reqTypes.has('R')
    ) {
      return 'weapon';
    }
    if (reqTypes.has('S')) return 'shield';
    if (hasReqKey(['armor']) || reqTypes.has('LA') || reqTypes.has('MA') || reqTypes.has('HA')) {
      return 'armor';
    }
    if (hasReqKey(['arrow', 'bolt']) || reqTypes.has('A') || reqTypes.has('AF')) {
      return 'gear';
    }
    // Fall back to resolving explicit base item names (e.g. Frost Brand, Oathbow, Dwarven Plate)
    for (const r of requires) {
      if (typeof r.name === 'string' && r.name.trim()) {
        const targetLower = r.name.trim().toLowerCase();
        const matchedBase = baseResolved.find(
          (b) => String(b.name ?? '').trim().toLowerCase() === targetLower
        );
        if (matchedBase) {
          return mapItemType(matchedBase.type).category;
        }
      }
    }
    if (/armor|plate|chain|mail/i.test(variantName)) return 'armor';
    if (/shield/i.test(variantName)) return 'shield';
    if (/weapon|sword|blade|axe|bow|spear|dagger|hammer|mace|lance|arrow|ammunition/i.test(variantName)) {
      return 'weapon';
    }
    return 'gear';
  };

  const out: CompendiumItem[] = [];

  for (const variant of rawVariants) {
    const rawVName = String(variant.name ?? '').trim();
    if (!rawVName) continue;
    const vNameLower = rawVName.toLowerCase();
    const inherits: RawRecord = variant.inherits ?? {};
    const requires: RawRecord[] = Array.isArray(variant.requires) ? variant.requires : [];
    const excludes: RawRecord = variant.excludes ?? {};
    const source = String(inherits.source ?? variant.source ?? 'DMG');
    if (isExcludedSource(source)) continue;
    const edition = detectEdition({ source, edition: inherits.edition ?? variant.edition });
    const rawRarity = String(inherits.rarity ?? variant.rarity ?? 'uncommon').toLowerCase().trim();
    const rarity = rawRarity === 'unknown (magic)' ? 'unknown' : rawRarity || 'uncommon';

    const bonusWeapon = parseSignedBonus(inherits.bonusWeapon);
    const bonusAc = parseSignedBonus(inherits.bonusAc);
    const savingThrowBonus = parseSignedBonus(inherits.bonusSavingThrow);
    const spellAttackBonus = parseSignedBonus(inherits.bonusSpellAttack);
    const spellSaveDcBonus = parseSignedBonus(inherits.bonusSpellSaveDc);
    const requiresAttunement = Boolean(inherits.reqAttune);
    const attunementRequirement =
      typeof inherits.reqAttune === 'string' && inherits.reqAttune.trim()
        ? stripFiveToolsTags(inherits.reqAttune.trim())
        : undefined;
    const abilityOverrides = parseItemAbilityOverrides(inherits.ability);
    const charges =
      typeof inherits.charges === 'number' && inherits.charges > 0 ? inherits.charges : undefined;
    const rechargeNote = parseItemRecharge(inherits.recharge, inherits.rechargeAmount);
    const attachedSpells = parseItemAttachedSpells(inherits.attachedSpells);

    const rawDesc = flattenEntries(inherits.entries ?? variant.entries)
      .replace(/\{=bonusWeapon\}/g, String(inherits.bonusWeapon ?? ''))
      .replace(/\{=bonusAc\}/g, String(inherits.bonusAc ?? ''))
      .replace(/\{=dmgType\}/g, String(inherits.dmgType ?? ''));

    // 1. Expand core variants onto BOTH 2024 (XDMG + XPHB bases) and 2014 (DMG + PHB bases)
    if (CORE_MAGIC_VARIANT_NAMES.has(vNameLower) && (source === 'XDMG' || source === 'DMG')) {
      const targetBases = source === 'XDMG' ? coreBases2024 : coreBases2014;
      const namePrefix = typeof inherits.namePrefix === 'string' ? inherits.namePrefix : '';
      const nameSuffix = typeof inherits.nameSuffix === 'string' ? inherits.nameSuffix : '';

      for (const base of targetBases) {
        const baseName = String(base.name ?? '').trim();
        if (!baseName) continue;
        if (matchesExclude(base, excludes)) continue;
        if (requires.length > 0 && !requires.some((req) => matchesRequirement(base, req))) {
          continue;
        }

        const fullName = `${namePrefix}${baseName}${nameSuffix}`.trim();
        const id = `${slugify(fullName)}-${slugify(source)}`;
        if (seenIds.has(id)) continue;
        seenIds.add(id);

        const mapped = mapItemType(base.type);
        const props: string[] = Array.isArray(base.property)
          ? base.property
              .map((p: unknown) => {
                const pCode = String(p).split('|')[0].toUpperCase();
                return WEAPON_PROPERTY_MAP[pCode] ?? pCode;
              })
              .filter(Boolean)
          : [];
        const weaponCategory =
          base.weaponCategory === 'simple' || base.weaponCategory === 'martial'
            ? base.weaponCategory
            : undefined;

        let mastery: string | undefined;
        let masteryDescription: string | undefined;
        if (Array.isArray(base.mastery) && base.mastery.length > 0) {
          const rawM = String(base.mastery[0]).split('|')[0].trim();
          if (rawM) {
            mastery = rawM;
            masteryDescription = masteryDescMap.get(rawM.toLowerCase());
          }
        }

        const strengthReq =
          inherits.strength === null
            ? undefined
            : base.strength
              ? Number(base.strength) || undefined
              : undefined;
        const stealthDisadvantage =
          inherits.stealth === false ? undefined : base.stealth ? true : undefined;

        const isArmorOrShield = mapped.category === 'armor' || mapped.category === 'shield';
        const magicBonus =
          mapped.category === 'weapon' ? bonusWeapon : isArmorOrShield ? bonusAc : undefined;
        const acBonus = !isArmorOrShield ? bonusAc : undefined;

        out.push({
          id,
          name: fullName,
          source,
          edition,
          category: mapped.category,
          armorCategory: mapped.armorCategory,
          ac: typeof base.ac === 'number' ? base.ac : mapped.category === 'shield' ? 2 : undefined,
          maxDexBonus: mapped.category === 'armor' ? mapped.maxDexBonus : undefined,
          strengthReq,
          stealthDisadvantage,
          weaponCategory,
          weaponRangeType: mapped.weaponRangeType,
          damage: typeof base.dmg1 === 'string' ? base.dmg1 : undefined,
          versatileDamage: typeof base.dmg2 === 'string' ? base.dmg2 : undefined,
          damageType: base.dmgType
            ? DAMAGE_TYPE_MAP[String(base.dmgType)] ?? String(base.dmgType)
            : undefined,
          properties: props.length > 0 ? props : undefined,
          mastery,
          masteryDescription,
          range: typeof base.range === 'string' ? base.range : undefined,
          weight: typeof base.weight === 'number' ? base.weight : undefined,
          description: rawDesc || undefined,
          isMagic: true,
          rarity,
          requiresAttunement: requiresAttunement || undefined,
          attunementRequirement,
          magicBonus,
          acBonus,
          savingThrowBonus,
          spellAttackBonus,
          spellSaveDcBonus,
          abilityOverrides,
          charges,
          rechargeNote,
          attachedSpells,
        });
      }
      continue;
    }

    // 2. For all remaining official magic variants (Holy Avenger, Vorpal Sword, Armor of Resistance,
    //    Dragon's Wrath Weapon, Enspelled Weapon/Armor, Moon-Touched Sword, etc.), emit 1 clean generic entry
    const cleanName = rawVName.replace(/\s*\(\*\)\s*$/, '').trim();
    if (!cleanName) continue;
    const id = `${slugify(cleanName)}-${slugify(source)}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const category = inferGenericCategory(requires, cleanName);
    const isArmorOrShield = category === 'armor' || category === 'shield';
    const magicBonus =
      category === 'weapon' ? bonusWeapon : isArmorOrShield ? bonusAc : undefined;
    const acBonus = !isArmorOrShield ? bonusAc : undefined;

    out.push({
      id,
      name: cleanName,
      source,
      edition,
      category,
      ac: category === 'shield' ? 2 : undefined,
      description: rawDesc || undefined,
      isMagic: true,
      rarity,
      requiresAttunement: requiresAttunement || undefined,
      attunementRequirement,
      magicBonus,
      acBonus,
      savingThrowBonus,
      spellAttackBonus,
      spellSaveDcBonus,
      abilityOverrides,
      charges,
      rechargeNote,
      attachedSpells,
    });
  }

  return out;
}

/** Transform magic items from 5etools items.json + expanded magicvariants.json */
export function transformMagicItems(
  rawBaseItems: RawRecord[],
  rawItems: RawRecord[],
  rawMasteries: RawRecord[] = [],
  rawMagicVariants: RawRecord[] = []
): CompendiumItem[] {
  const masteryDescMap = new Map<string, string>();
  for (const m of rawMasteries) {
    if (m && typeof m === 'object' && m.name) {
      const mName = String(m.name).trim().toLowerCase();
      const mDesc = flattenEntries(m.entries);
      if (mDesc) masteryDescMap.set(mName, mDesc);
    }
  }

  const baseResolved = resolveCopyInheritance(
    rawBaseItems,
    (i) => `${String(i.name).toLowerCase()}|${String(i.source).toLowerCase()}`
  );
  const baseByKey = new Map<string, RawRecord>();
  const baseByName = new Map<string, RawRecord>();
  for (const b of baseResolved) {
    const n = String(b.name ?? '').toLowerCase();
    const s = String(b.source ?? '').toLowerCase();
    if (n) {
      baseByKey.set(`${n}|${s}`, b);
      if (!baseByName.has(n)) baseByName.set(n, b);
    }
  }

  const allResolved = resolveCopyInheritance(
    rawItems,
    (i) => `${String(i.name).toLowerCase()}|${String(i.source).toLowerCase()}`
  );

  const EXCLUDED_TYPES = new Set(['AIR', 'SHP', 'VEH', 'SPC', 'MNT', 'TAH', 'TG', '$', '$A', '$C', '$G']);
  const NON_MAGIC_RARITIES = new Set(['', 'none', 'unknown']);

  const out: CompendiumItem[] = [];
  const seenIds = new Set<string>();

  for (const item of allResolved) {
    const name = String(item.name ?? '').trim();
    if (!name) continue;

    const rawRarity = String(item.rarity ?? '').toLowerCase().trim();
    if (NON_MAGIC_RARITIES.has(rawRarity)) continue;

    const rawTypeCode = String(item.type ?? '').split('|')[0].toUpperCase();
    if (EXCLUDED_TYPES.has(rawTypeCode)) continue;

    const edition = detectEdition(item);
    const source = String(item.source ?? (edition === '2024' ? 'XDMG' : 'DMG'));
    if (isExcludedSource(source)) continue;
    const id = `${slugify(name)}-${slugify(source)}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    // Resolve optional baseItem (e.g., "longsword|xphb") for inherited weapon/armor stats
    let baseRec: RawRecord | undefined;
    if (typeof item.baseItem === 'string' && item.baseItem.trim()) {
      const [bName, bSrc] = item.baseItem.split('|').map((s: string) => s.trim().toLowerCase());
      baseRec = (bSrc ? baseByKey.get(`${bName}|${bSrc}`) : undefined) ?? baseByName.get(bName);
    }

    const effectiveType = item.type ?? baseRec?.type;
    const mapped = mapItemType(effectiveType);

    const rawProps = item.property ?? baseRec?.property;
    const props: string[] = Array.isArray(rawProps)
      ? rawProps
          .map((p: unknown) => {
            const pCode = String(p).split('|')[0].toUpperCase();
            return WEAPON_PROPERTY_MAP[pCode] ?? pCode;
          })
          .filter(Boolean)
      : [];

    const effWeaponCat = item.weaponCategory ?? baseRec?.weaponCategory;
    const weaponCategory =
      effWeaponCat === 'simple' || effWeaponCat === 'martial' ? effWeaponCat : undefined;

    const effAc = typeof item.ac === 'number' ? item.ac : typeof baseRec?.ac === 'number' ? baseRec.ac : undefined;
    const effDmg1 = typeof item.dmg1 === 'string' ? item.dmg1 : typeof baseRec?.dmg1 === 'string' ? baseRec.dmg1 : undefined;
    const effDmg2 = typeof item.dmg2 === 'string' ? item.dmg2 : typeof baseRec?.dmg2 === 'string' ? baseRec.dmg2 : undefined;
    const effDmgType = item.dmgType ?? baseRec?.dmgType;
    const effRange = typeof item.range === 'string' ? item.range : typeof baseRec?.range === 'string' ? baseRec.range : undefined;
    const effWeight = typeof item.weight === 'number' ? item.weight : typeof baseRec?.weight === 'number' ? baseRec.weight : undefined;
    const effStr = item.strength ?? baseRec?.strength;
    const strengthReq = effStr ? Number(effStr) || undefined : undefined;

    let mastery: string | undefined;
    let masteryDescription: string | undefined;
    const rawMasteryArr = item.mastery ?? baseRec?.mastery;
    if (Array.isArray(rawMasteryArr) && rawMasteryArr.length > 0) {
      const rawMastery = String(rawMasteryArr[0]).split('|')[0].trim();
      if (rawMastery) {
        mastery = rawMastery;
        masteryDescription = masteryDescMap.get(rawMastery.toLowerCase());
      }
    }

    const bonusWeapon = parseSignedBonus(item.bonusWeapon);
    const bonusAc = parseSignedBonus(item.bonusAc);
    const savingThrowBonus = parseSignedBonus(item.bonusSavingThrow);
    const spellAttackBonus = parseSignedBonus(item.bonusSpellAttack);
    const spellSaveDcBonus = parseSignedBonus(item.bonusSpellSaveDc);

    const isArmorOrShield = mapped.category === 'armor' || mapped.category === 'shield';
    const magicBonus =
      mapped.category === 'weapon'
        ? bonusWeapon
        : isArmorOrShield
          ? bonusAc
          : undefined;
    const acBonus = !isArmorOrShield ? bonusAc : undefined;

    const requiresAttunement = Boolean(item.reqAttune);
    const attunementRequirement =
      typeof item.reqAttune === 'string' && item.reqAttune.trim()
        ? stripFiveToolsTags(item.reqAttune.trim())
        : undefined;

    const rarity = rawRarity === 'unknown (magic)' ? 'unknown' : rawRarity;
    const desc = flattenEntries(item.entries);
    const abilityOverrides = parseItemAbilityOverrides(item.ability);
    const charges =
      typeof item.charges === 'number' && item.charges > 0 ? item.charges : undefined;
    const rechargeNote = parseItemRecharge(item.recharge, item.rechargeAmount);
    const attachedSpells = parseItemAttachedSpells(item.attachedSpells);

    out.push({
      id,
      name,
      source,
      edition,
      category: mapped.category,
      armorCategory: mapped.armorCategory,
      ac: effAc ?? (mapped.category === 'shield' ? 2 : undefined),
      maxDexBonus: mapped.category === 'armor' ? mapped.maxDexBonus : undefined,
      strengthReq: item.strength === null ? undefined : strengthReq,
      stealthDisadvantage:
        item.stealth === false ? undefined : item.stealth || baseRec?.stealth ? true : undefined,
      weaponCategory,
      weaponRangeType: mapped.weaponRangeType,
      damage: effDmg1,
      versatileDamage: effDmg2,
      damageType: effDmgType ? DAMAGE_TYPE_MAP[String(effDmgType)] ?? String(effDmgType) : undefined,
      properties: props.length > 0 ? props : undefined,
      mastery,
      masteryDescription,
      range: effRange,
      weight: effWeight,
      valueCp: typeof item.value === 'number' ? item.value : undefined,
      description: desc || undefined,
      isMagic: true,
      rarity,
      requiresAttunement: requiresAttunement || undefined,
      attunementRequirement,
      magicBonus,
      acBonus,
      savingThrowBonus,
      spellAttackBonus,
      spellSaveDcBonus,
      abilityOverrides,
      charges,
      rechargeNote,
      attachedSpells,
    });
  }

  // Expand generic magic variants (+1/+2/+3 Weapons/Armor/Shields, Flame Tongue, Mithral, Adamantine)
  const expandedVariants = expandCoreMagicVariants(
    baseResolved,
    rawMagicVariants,
    masteryDescMap,
    seenIds
  );
  out.push(...expandedVariants);

  return out.sort((a, b) => a.name.localeCompare(b.name) || a.edition.localeCompare(b.edition));
}

function formatMonsterSize(rawSize: unknown): string {
  const arr = Array.isArray(rawSize) ? rawSize : rawSize ? [rawSize] : [];
  const mapped = arr
    .map((s) => SIZE_MAP[String(s).toUpperCase()] ?? String(s))
    .filter(Boolean);
  return mapped.length > 0 ? mapped.join(' or ') : 'Medium';
}

function formatMonsterType(rawType: unknown): string {
  if (!rawType) return 'Creature';
  if (typeof rawType === 'string') return titleCase(stripFiveToolsTags(rawType));
  if (typeof rawType === 'object') {
    const obj = rawType as RawRecord;
    let base = typeof obj.type === 'string'
      ? titleCase(stripFiveToolsTags(obj.type))
      : obj.type && typeof obj.type === 'object' && Array.isArray((obj.type as RawRecord).choose)
        ? (obj.type as RawRecord).choose.map((t: unknown) => titleCase(String(t))).join(' or ')
        : 'Creature';
    if (obj.swarmSize) {
      const swSize = SIZE_MAP[String(obj.swarmSize).toUpperCase()] ?? String(obj.swarmSize);
      base = `Swarm of ${swSize} ${base}s`;
    }
    if (Array.isArray(obj.tags) && obj.tags.length > 0) {
      const tags = obj.tags
        .map((t: unknown) => {
          if (typeof t === 'string') return titleCase(stripFiveToolsTags(t));
          if (t && typeof t === 'object') {
            const tr = t as RawRecord;
            return [tr.prefix, tr.tag].filter(Boolean).map((x) => titleCase(String(x))).join(' ');
          }
          return '';
        })
        .filter(Boolean);
      if (tags.length > 0) {
        base = `${base} (${tags.join(', ')})`;
      }
    }
    return base;
  }
  return 'Creature';
}

function formatMonsterAlignment(rawAlignment: unknown): string | undefined {
  if (!Array.isArray(rawAlignment) || rawAlignment.length === 0) return undefined;
  const parts: string[] = [];
  for (const item of rawAlignment) {
    if (typeof item === 'string') {
      parts.push(ALIGNMENT_MAP[item.toUpperCase()] ?? item);
    } else if (item && typeof item === 'object') {
      const rec = item as RawRecord;
      if (typeof rec.special === 'string') {
        parts.push(stripFiveToolsTags(rec.special));
      } else if (Array.isArray(rec.alignment)) {
        const sub = rec.alignment
          .map((a: unknown) => ALIGNMENT_MAP[String(a).toUpperCase()] ?? String(a))
          .join(' ');
        if (sub) parts.push(sub);
      }
    }
  }
  const joined = parts.join(' ').trim();
  return joined || undefined;
}

function parseMonsterAc(rawAc: unknown): { ac: number; acNote?: string } {
  const list = Array.isArray(rawAc) ? rawAc : rawAc !== undefined ? [rawAc] : [];
  if (list.length === 0) return { ac: 10 };
  const first = list[0];
  if (typeof first === 'number' && Number.isFinite(first)) {
    return { ac: Math.floor(first) };
  }
  if (first && typeof first === 'object') {
    const rec = first as RawRecord;
    const acVal = typeof rec.ac === 'number' && Number.isFinite(rec.ac) ? Math.floor(rec.ac) : 10;
    const noteParts: string[] = [];
    if (Array.isArray(rec.from) && rec.from.length > 0) {
      noteParts.push(rec.from.map((f: unknown) => stripFiveToolsTags(String(f))).join(', '));
    }
    if (typeof rec.condition === 'string' && rec.condition.trim()) {
      noteParts.push(stripFiveToolsTags(rec.condition));
    }
    if (typeof rec.special === 'string' && rec.special.trim()) {
      noteParts.push(stripFiveToolsTags(rec.special));
    }
    return {
      ac: acVal,
      acNote: noteParts.length > 0 ? noteParts.join('; ') : undefined,
    };
  }
  return { ac: 10 };
}

function parseMonsterHp(rawHp: unknown): { hp: number; hpFormula?: string } {
  if (typeof rawHp === 'number' && Number.isFinite(rawHp)) {
    return { hp: Math.max(1, Math.floor(rawHp)) };
  }
  if (rawHp && typeof rawHp === 'object') {
    const rec = rawHp as RawRecord;
    const formula =
      typeof rec.formula === 'string' && rec.formula.trim()
        ? stripFiveToolsTags(rec.formula.trim())
        : undefined;
    if (typeof rec.average === 'number' && Number.isFinite(rec.average)) {
      return { hp: Math.max(1, Math.floor(rec.average)), hpFormula: formula };
    }
    if (typeof rec.special === 'string') {
      const m = rec.special.match(/\d+/);
      return {
        hp: m ? Math.max(1, Number(m[0])) : 1,
        hpFormula: formula ?? stripFiveToolsTags(rec.special),
      };
    }
  }
  return { hp: 1 };
}

function parseMonsterCr(rawCr: unknown): string {
  if (typeof rawCr === 'string' && rawCr.trim()) return rawCr.trim();
  if (typeof rawCr === 'number' && Number.isFinite(rawCr)) return String(rawCr);
  if (rawCr && typeof rawCr === 'object') {
    const rec = rawCr as RawRecord;
    if (typeof rec.cr === 'string' && rec.cr.trim()) return rec.cr.trim();
    if (typeof rec.cr === 'number' && Number.isFinite(rec.cr)) return String(rec.cr);
  }
  return '—';
}

function formatMonsterSpeed(rawSpeed: unknown): string {
  if (typeof rawSpeed === 'string') return stripFiveToolsTags(rawSpeed);
  if (!rawSpeed || typeof rawSpeed !== 'object') return '30 ft.';
  const rec = rawSpeed as RawRecord;
  const parts: string[] = [];
  const order = ['walk', 'burrow', 'climb', 'fly', 'swim'] as const;
  for (const mode of order) {
    const val = rec[mode];
    if (val === undefined || val === null || val === false) continue;
    let num: number | null = null;
    let cond = '';
    if (typeof val === 'number') {
      num = val;
    } else if (typeof val === 'object') {
      const vObj = val as RawRecord;
      if (typeof vObj.number === 'number') num = vObj.number;
      if (typeof vObj.condition === 'string' && vObj.condition.trim()) {
        cond = ` ${stripFiveToolsTags(vObj.condition.trim())}`;
      }
    }
    if (num !== null) {
      const hoverSuffix = mode === 'fly' && rec.canHover && !/hover/i.test(cond) ? ' (hover)' : '';
      const prefix = mode === 'walk' ? '' : `${mode} `;
      parts.push(`${prefix}${num} ft.${hoverSuffix}${cond}`);
    }
  }
  if (parts.length === 0 && typeof rec.special === 'string') {
    return stripFiveToolsTags(rec.special);
  }
  return parts.length > 0 ? parts.join(', ') : '0 ft.';
}

function formatMonsterDefenseList(rawList: unknown, nestedKey: string): string[] {
  if (!Array.isArray(rawList)) return [];
  const out: string[] = [];
  for (const entry of rawList) {
    if (typeof entry === 'string') {
      const cleaned = titleCase(stripFiveToolsTags(entry));
      if (cleaned) out.push(cleaned);
    } else if (entry && typeof entry === 'object') {
      const rec = entry as RawRecord;
      if (typeof rec.special === 'string' && rec.special.trim()) {
        out.push(stripFiveToolsTags(rec.special.trim()));
        continue;
      }
      const nested = Array.isArray(rec[nestedKey])
        ? rec[nestedKey]
            .map((x: unknown) =>
              typeof x === 'string' ? titleCase(stripFiveToolsTags(x)) : ''
            )
            .filter(Boolean)
        : [];
      if (nested.length > 0) {
        const pre = typeof rec.preNote === 'string' && rec.preNote.trim()
          ? `${stripFiveToolsTags(rec.preNote.trim())} `
          : '';
        const note = typeof rec.note === 'string' && rec.note.trim()
          ? ` ${stripFiveToolsTags(rec.note.trim())}`
          : '';
        out.push(`${pre}${nested.join(', ')}${note}`.trim());
      }
    }
  }
  return out;
}

function transformMonsterEntries(rawList: unknown): MonsterEntryBlock[] {
  if (!Array.isArray(rawList)) return [];
  const blocks: MonsterEntryBlock[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as RawRecord;
    const name = typeof rec.name === 'string' ? stripFiveToolsTags(rec.name) : '';
    const text = flattenEntries(rec.entries);
    if (!name && !text) continue;
    blocks.push({ name: name || 'Feature', text });
  }
  return blocks;
}

function formatSpellUsageKey(key: string): string {
  const k = key.trim().toLowerCase();
  const numMatch = k.match(/^(\d+)(e?)$/);
  if (numMatch) {
    return numMatch[2] === 'e' ? `${numMatch[1]}/day each` : `${numMatch[1]}/day`;
  }
  return key;
}

function cleanSpellList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (typeof item === 'string') return stripFiveToolsTags(item);
      if (item && typeof item === 'object' && 'entry' in (item as RawRecord)) {
        return stripFiveToolsTags(String((item as RawRecord).entry));
      }
      return '';
    })
    .filter(Boolean);
}

function transformMonsterSpellcasting(rawList: unknown): MonsterSpellcastingBlock[] {
  if (!Array.isArray(rawList)) return [];
  const out: MonsterSpellcastingBlock[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as RawRecord;
    const name = typeof rec.name === 'string' ? stripFiveToolsTags(rec.name) : 'Spellcasting';
    const header = rec.headerEntries ? flattenEntries(rec.headerEntries) : undefined;
    const footer = rec.footerEntries ? flattenEntries(rec.footerEntries) : undefined;
    const will = Array.isArray(rec.will) ? cleanSpellList(rec.will) : undefined;

    let daily: Record<string, string[]> | undefined;
    if (rec.daily && typeof rec.daily === 'object') {
      const map: Record<string, string[]> = {};
      for (const [k, v] of Object.entries(rec.daily as RawRecord)) {
        const list = cleanSpellList(v);
        if (list.length > 0) map[formatSpellUsageKey(k)] = list;
      }
      if (Object.keys(map).length > 0) daily = map;
    }

    let rest: Record<string, string[]> | undefined;
    if (rec.rest && typeof rec.rest === 'object') {
      const map: Record<string, string[]> = {};
      for (const [k, v] of Object.entries(rec.rest as RawRecord)) {
        const list = cleanSpellList(v);
        if (list.length > 0) map[formatSpellUsageKey(k)] = list;
      }
      if (Object.keys(map).length > 0) rest = map;
    }

    let slots: Array<{ level: number; slots?: number; spells: string[] }> | undefined;
    if (rec.spells && typeof rec.spells === 'object') {
      const slotList: Array<{ level: number; slots?: number; spells: string[] }> = [];
      for (const [lvKey, lvVal] of Object.entries(rec.spells as RawRecord)) {
        const level = Number(lvKey);
        if (!Number.isFinite(level) || !lvVal || typeof lvVal !== 'object') continue;
        const lvRec = lvVal as RawRecord;
        const spells = cleanSpellList(lvRec.spells);
        if (spells.length === 0) continue;
        slotList.push({
          level,
          slots: typeof lvRec.slots === 'number' ? lvRec.slots : undefined,
          spells,
        });
      }
      slotList.sort((a, b) => a.level - b.level);
      if (slotList.length > 0) slots = slotList;
    }

    out.push({
      name,
      ...(header ? { header } : {}),
      ...(will && will.length > 0 ? { will } : {}),
      ...(daily ? { daily } : {}),
      ...(rest ? { rest } : {}),
      ...(slots ? { slots } : {}),
      ...(footer ? { footer } : {}),
    });
  }
  return out;
}

export function sanitizeMonsterSourceFile(source: string): string {
  return source.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
}

function parseLegendaryGroupLairActions(lg: RawRecord | undefined): {
  lairActionsHeader?: string;
  lairActions?: string[];
} {
  if (!lg || !Array.isArray(lg.lairActions) || lg.lairActions.length === 0) return {};
  const headerParts: string[] = [];
  const actions: string[] = [];
  for (const node of lg.lairActions) {
    if (typeof node === 'string') {
      const cleaned = stripFiveToolsTags(node).trim();
      if (cleaned) headerParts.push(cleaned);
    } else if (node && typeof node === 'object') {
      const rec = node as RawRecord;
      if (rec.type === 'list' && Array.isArray(rec.items)) {
        for (const item of rec.items) {
          const text = flattenEntries(item).trim();
          if (text) actions.push(text);
        }
      } else {
        const text = flattenEntries(rec).trim();
        if (text) actions.push(text);
      }
    }
  }
  if (actions.length === 0 && headerParts.length > 0) {
    return { lairActions: headerParts };
  }
  return {
    ...(headerParts.length > 0 ? { lairActionsHeader: headerParts.join(' ') } : {}),
    ...(actions.length > 0 ? { lairActions: actions } : {}),
  };
}

export function transformMonsters(
  rawMonsters: RawRecord[],
  rawLegendaryGroups: RawRecord[] = []
): {
  index: MonsterIndexEntry[];
  bySource: Record<string, Record<string, MonsterStatBlock>>;
} {
  const resolvedGroups = resolveCopyInheritance(
    rawLegendaryGroups,
    (lg) => `${String(lg.name ?? '').toLowerCase()}|${String(lg.source ?? 'MM').toLowerCase()}`
  );
  const lgByKey = new Map<string, RawRecord>();
  const lgByName = new Map<string, RawRecord>();
  for (const lg of resolvedGroups) {
    if (!lg || typeof lg !== 'object' || !lg.name) continue;
    const nameLower = String(lg.name).trim().toLowerCase();
    const srcLower = String(lg.source ?? 'MM').trim().toLowerCase();
    lgByKey.set(`${nameLower}|${srcLower}`, lg);
    if (!lgByName.has(nameLower) || (Array.isArray(lg.lairActions) && !Array.isArray(lgByName.get(nameLower)?.lairActions))) {
      lgByName.set(nameLower, lg);
    }
  }

  const resolved = resolveCopyInheritance(
    rawMonsters,
    (m) => `${String(m.name ?? '').toLowerCase()}|${String(m.source ?? '').toLowerCase()}`
  );

  const index: MonsterIndexEntry[] = [];
  const bySource: Record<string, Record<string, MonsterStatBlock>> = {};
  const seenIds = new Set<string>();

  for (const m of resolved) {
    const name = typeof m.name === 'string' ? m.name.trim() : '';
    const source = typeof m.source === 'string' ? m.source.trim() : '';
    if (!name || !source) continue;
    if (isExcludedSource(source)) continue;

    const id = `${name}|${source}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const edition = detectEdition(m, source);
    const str = typeof m.str === 'number' && Number.isFinite(m.str) ? Math.floor(m.str) : 10;
    const dex = typeof m.dex === 'number' && Number.isFinite(m.dex) ? Math.floor(m.dex) : 10;
    const con = typeof m.con === 'number' && Number.isFinite(m.con) ? Math.floor(m.con) : 10;
    const int = typeof m.int === 'number' && Number.isFinite(m.int) ? Math.floor(m.int) : 10;
    const wis = typeof m.wis === 'number' && Number.isFinite(m.wis) ? Math.floor(m.wis) : 10;
    const cha = typeof m.cha === 'number' && Number.isFinite(m.cha) ? Math.floor(m.cha) : 10;
    const dexMod = Math.floor((dex - 10) / 2);

    const { ac, acNote } = parseMonsterAc(m.ac);
    const { hp, hpFormula } = parseMonsterHp(m.hp);
    const cr = parseMonsterCr(m.cr);
    const type = formatMonsterType(m.type);
    const size = formatMonsterSize(m.size);
    const hasSpeedField = m.speed !== undefined && m.speed !== null;
    const formattedSpeed = formatMonsterSpeed(m.speed);
    const hasFlySpeed =
      (m.speed && typeof m.speed === 'object' && Boolean((m.speed as RawRecord).fly)) ||
      /\bfly\b/i.test(formattedSpeed);

    const indexEntry: MonsterIndexEntry = {
      id,
      name,
      source,
      edition,
      cr,
      type,
      size,
      ac,
      hp,
      ...(hpFormula ? { hpFormula } : {}),
      dexMod,
      ...(hasSpeedField && formattedSpeed ? { speed: formattedSpeed } : {}),
      ...(hasFlySpeed ? { hasFlySpeed: true } : {}),
    };

    const saves: Record<string, string> = {};
    if (m.save && typeof m.save === 'object') {
      for (const [k, v] of Object.entries(m.save as RawRecord)) {
        if (typeof v === 'string' && v.trim()) {
          saves[k.toLowerCase()] = stripFiveToolsTags(v.trim());
        }
      }
    }

    const skills: Record<string, string> = {};
    if (m.skill && typeof m.skill === 'object') {
      for (const [k, v] of Object.entries(m.skill as RawRecord)) {
        if (typeof v === 'string' && v.trim()) {
          skills[titleCase(k)] = stripFiveToolsTags(v.trim());
        }
      }
    }

    const senses: string[] = Array.isArray(m.senses)
      ? m.senses.map((s: unknown) => stripFiveToolsTags(String(s))).filter(Boolean)
      : [];
    const passivePerception =
      typeof m.passive === 'number' && Number.isFinite(m.passive) ? Math.floor(m.passive) : undefined;
    if (
      passivePerception !== undefined &&
      !senses.some((s) => /passive perception/i.test(s))
    ) {
      senses.push(`Passive Perception ${passivePerception}`);
    }

    const languages: string[] = Array.isArray(m.languages)
      ? m.languages.map((l: unknown) => stripFiveToolsTags(String(l))).filter(Boolean)
      : [];

    const legendaryHeader = m.legendaryHeader
      ? flattenEntries(m.legendaryHeader)
      : undefined;
    const mythicHeader = m.mythicHeader ? flattenEntries(m.mythicHeader) : undefined;
    const mythicActions = transformMonsterEntries(m.mythic);

    let lairMeta: { lairActionsHeader?: string; lairActions?: string[] } = {};
    if (m.legendaryGroup && typeof m.legendaryGroup === 'object' && m.legendaryGroup.name) {
      const lgName = String(m.legendaryGroup.name).trim().toLowerCase();
      const lgSrc = String(m.legendaryGroup.source ?? source).trim().toLowerCase();
      const matchedLg = lgByKey.get(`${lgName}|${lgSrc}`) ?? lgByName.get(lgName);
      lairMeta = parseLegendaryGroupLairActions(matchedLg);
    }

    const statBlock: MonsterStatBlock = {
      ...indexEntry,
      ...(acNote ? { acNote } : {}),
      ...(formatMonsterAlignment(m.alignment) ? { alignment: formatMonsterAlignment(m.alignment) } : {}),
      ...(passivePerception !== undefined ? { passivePerception } : {}),
      abilities: { str, dex, con, int, wis, cha },
      saves,
      skills,
      speed: formatMonsterSpeed(m.speed),
      resistances: formatMonsterDefenseList(m.resist, 'resist'),
      immunities: formatMonsterDefenseList(m.immune, 'immune'),
      vulnerabilities: formatMonsterDefenseList(m.vulnerable, 'vulnerable'),
      conditionImmunities: formatMonsterDefenseList(m.conditionImmune, 'conditionImmune'),
      senses,
      languages,
      traits: transformMonsterEntries(m.trait),
      actions: transformMonsterEntries(m.action),
      bonusActions: transformMonsterEntries(m.bonus),
      reactions: transformMonsterEntries(m.reaction),
      ...(legendaryHeader ? { legendaryHeader } : {}),
      legendaryActions: transformMonsterEntries(m.legendary),
      ...(mythicHeader ? { mythicHeader } : {}),
      ...(mythicActions.length > 0 ? { mythicActions } : {}),
      ...(lairMeta.lairActionsHeader ? { lairActionsHeader: lairMeta.lairActionsHeader } : {}),
      ...(lairMeta.lairActions && lairMeta.lairActions.length > 0
        ? { lairActions: lairMeta.lairActions }
        : {}),
      spellcasting: transformMonsterSpellcasting(m.spellcasting),
    };

    index.push(indexEntry);
    const sourceKey = sanitizeMonsterSourceFile(source);
    if (!bySource[sourceKey]) bySource[sourceKey] = {};
    bySource[sourceKey][id] = statBlock;
  }

  index.sort((a, b) => a.name.localeCompare(b.name) || a.source.localeCompare(b.source));
  return { index, bySource };
}

async function writeSplitOutput(
  outputDir: string,
  payloads: Record<string, unknown>,
  sourceType: CompendiumManifest['sourceType'],
  counts: CompendiumManifest['counts'],
  extras?: {
    monsterSources?: string[];
    sources2024?: string[];
    sourceLabels?: Record<string, string>;
  }
): Promise<CompendiumManifest> {
  await fs.mkdir(outputDir, { recursive: true });
  const files: Record<string, { bytes: number }> = {};

  for (const [filename, data] of Object.entries(payloads)) {
    const json = JSON.stringify(data);
    const bytes = Buffer.byteLength(json, 'utf-8');

    if (bytes > MAX_FILE_BYTES) {
      throw new Error(
        `Output file ${filename} is ${(bytes / (1024 * 1024)).toFixed(2)} MiB, exceeding the 24 MiB safety threshold for Cloudflare Pages (25 MiB limit).`
      );
    }
    if (bytes > WARN_FILE_BYTES) {
      console.warn(
        `[warn] ${filename} is ${(bytes / (1024 * 1024)).toFixed(2)} MiB (approaching Cloudflare Pages 25 MiB limit).`
      );
    }

    await fs.writeFile(path.join(outputDir, filename), json, 'utf-8');
    files[filename] = { bytes };
  }

  const manifest: CompendiumManifest = {
    generatedAt: new Date().toISOString(),
    sourceType,
    counts,
    files,
    ...(extras?.monsterSources && extras.monsterSources.length > 0
      ? { monsterSources: extras.monsterSources }
      : {}),
    ...(extras?.sources2024 && extras.sources2024.length > 0
      ? { sources2024: extras.sources2024 }
      : {}),
    ...(extras?.sourceLabels && Object.keys(extras.sourceLabels).length > 0
      ? { sourceLabels: extras.sourceLabels }
      : {}),
  };

  await fs.writeFile(
    path.join(outputDir, 'manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf-8'
  );

  return manifest;
}

export async function ingestFiveToolsData(
  dataDir: string,
  outputDir: string
): Promise<CompendiumManifest> {
  // 1. Classes, subclasses, class features, subclass features
  const classIndex = await readJsonFile<Record<string, string>>(
    path.join(dataDir, 'class', 'index.json')
  );
  const rawClasses: RawRecord[] = [];
  const rawSubclasses: RawRecord[] = [];
  const rawClassFeatures: RawRecord[] = [];
  const rawSubclassFeatures: RawRecord[] = [];

  if (classIndex) {
    const uniqueFiles = new Set(Object.values(classIndex));
    for (const file of uniqueFiles) {
      const json = await readJsonFile<RawRecord>(path.join(dataDir, 'class', file));
      if (!json) continue;
      if (Array.isArray(json.class)) rawClasses.push(...json.class);
      if (Array.isArray(json.subclass)) rawSubclasses.push(...json.subclass);
      if (Array.isArray(json.classFeature)) rawClassFeatures.push(...json.classFeature);
      if (Array.isArray(json.subclassFeature)) rawSubclassFeatures.push(...json.subclassFeature);
    }
  }

  const classes = transformClasses(
    rawClasses,
    rawSubclasses,
    rawClassFeatures,
    rawSubclassFeatures
  );

  // 2. Races / Species (with 2014 subraces & 2024 lineages/ancestries + innateSpells)
  const rawRacesJson = await readJsonFile<RawRecord>(path.join(dataDir, 'races.json'));
  const races = transformRaces(
    Array.isArray(rawRacesJson?.race) ? rawRacesJson.race : [],
    Array.isArray(rawRacesJson?.subrace) ? rawRacesJson.subrace : []
  );

  // 3. Backgrounds
  const rawBackgroundJson = await readJsonFile<RawRecord>(path.join(dataDir, 'backgrounds.json'));
  const backgrounds = transformBackgrounds(
    Array.isArray(rawBackgroundJson?.background) ? rawBackgroundJson.background : []
  );

  // 4. Feats
  const rawFeatsJson = await readJsonFile<RawRecord>(path.join(dataDir, 'feats.json'));
  const feats = transformFeats(Array.isArray(rawFeatsJson?.feat) ? rawFeatsJson.feat : []);

  // 5. Optional features (with additionalSpells extracted)
  const rawOptJson = await readJsonFile<RawRecord>(path.join(dataDir, 'optionalfeatures.json'));
  const optionalFeatures = transformOptionalFeatures(
    Array.isArray(rawOptJson?.optionalfeature) ? rawOptJson.optionalfeature : []
  );

  // 6. Spells
  const spellIndex = await readJsonFile<Record<string, string>>(
    path.join(dataDir, 'spells', 'index.json')
  );
  const spellSourcesLookup = await readJsonFile<RawRecord>(
    path.join(dataDir, 'spells', 'sources.json')
  );
  const generatedSpellLookup = await readJsonFile<RawRecord>(
    path.join(dataDir, 'generated', 'gendata-spell-source-lookup.json')
  );
  const rawSpells: RawRecord[] = [];
  if (spellIndex) {
    const uniqueSpellFiles = new Set(Object.values(spellIndex));
    for (const file of uniqueSpellFiles) {
      const json = await readJsonFile<RawRecord>(path.join(dataDir, 'spells', file));
      if (Array.isArray(json?.spell)) {
        rawSpells.push(...json.spell);
      }
    }
  }
  const spells = transformSpells(rawSpells, spellSourcesLookup, generatedSpellLookup);

  // 7. Standard Items & Equipment (items-base.json + non-magic items.json + mastery definitions)
  const rawItemsBaseJson = await readJsonFile<RawRecord>(path.join(dataDir, 'items-base.json'));
  const rawItemsJson = await readJsonFile<RawRecord>(path.join(dataDir, 'items.json'));
  const rawVariantsJson = await readJsonFile<RawRecord>(path.join(dataDir, 'magicvariants.json'));
  const rawMasteriesFile = await readJsonFile<RawRecord>(path.join(dataDir, 'item-masteries.json'));
  const rawMasteries: RawRecord[] = [
    ...(Array.isArray(rawItemsBaseJson?.itemMastery) ? rawItemsBaseJson.itemMastery : []),
    ...(Array.isArray(rawMasteriesFile?.itemMastery) ? rawMasteriesFile.itemMastery : []),
  ];
  const items = transformItems(
    Array.isArray(rawItemsBaseJson?.baseitem) ? rawItemsBaseJson.baseitem : [],
    Array.isArray(rawItemsJson?.item) ? rawItemsJson.item : [],
    rawMasteries
  );
  const magicItems = transformMagicItems(
    Array.isArray(rawItemsBaseJson?.baseitem) ? rawItemsBaseJson.baseitem : [],
    Array.isArray(rawItemsJson?.item) ? rawItemsJson.item : [],
    rawMasteries,
    Array.isArray(rawVariantsJson?.magicvariant) ? rawVariantsJson.magicvariant : []
  );

  // 8. Bestiary / Monsters (lightweight index + source-chunked full stat blocks under public/data/monsters/<SOURCE>.json)
  const bestiaryDir = path.join(dataDir, 'bestiary');
  const rawMonsters: RawRecord[] = [];
  try {
    const entries = await fs.readdir(bestiaryDir);
    for (const file of entries.sort()) {
      if (!file.startsWith('bestiary-') || !file.endsWith('.json')) continue;
      if (file.includes('fluff')) continue;
      const json = await readJsonFile<RawRecord>(path.join(bestiaryDir, file));
      if (Array.isArray(json?.monster)) {
        rawMonsters.push(...json.monster);
      }
    }
  } catch {
    // Optional bestiary folder (e.g. minimal unit test fixtures without bestiary/)
  }

  const rawLgJson = await readJsonFile<RawRecord>(
    path.join(bestiaryDir, 'legendarygroups.json')
  );
  const { index: monsterIndex, bySource: monstersBySource } = transformMonsters(
    rawMonsters,
    Array.isArray(rawLgJson?.legendaryGroup) ? rawLgJson.legendaryGroup : []
  );
  const monsterSources = [...new Set(monsterIndex.map((m) => m.source))].sort();

  // 9. Build complete sourceLabels map from books.json + adventures.json for all ingested sources
  const usedSourcesUpper = new Set<string>();
  const registerUsedSource = (s?: string | null) => {
    if (s && s.trim()) usedSourcesUpper.add(s.trim().toUpperCase());
  };
  for (const c of classes) {
    registerUsedSource(c.source);
    for (const sc of c.subclasses) registerUsedSource(sc.source);
  }
  for (const r of races) {
    registerUsedSource(r.source);
    for (const so of r.subOptions ?? []) registerUsedSource(so.source);
  }
  for (const b of backgrounds) registerUsedSource(b.source);
  for (const f of feats) registerUsedSource(f.source);
  for (const sp of spells) registerUsedSource(sp.source);
  for (const opt of optionalFeatures) registerUsedSource(opt.source);
  for (const it of items) registerUsedSource(it.source);
  for (const mit of magicItems) registerUsedSource(mit.source);
  for (const ms of monsterSources) registerUsedSource(ms);

  const booksJson = await readJsonFile<RawRecord>(path.join(dataDir, 'books.json'));
  const adventuresJson = await readJsonFile<RawRecord>(path.join(dataDir, 'adventures.json'));
  const sourceLabels: Record<string, string> = {};
  const bookAndAdvList: RawRecord[] = [
    ...(Array.isArray(booksJson?.book) ? booksJson.book : []),
    ...(Array.isArray(adventuresJson?.adventure) ? adventuresJson.adventure : []),
  ];
  for (const entry of bookAndAdvList) {
    const code = String(entry.source ?? entry.id ?? '').trim();
    const label = String(entry.name ?? '').trim();
    if (!code || !label) continue;
    if (usedSourcesUpper.has(code.toUpperCase())) {
      sourceLabels[code] = label;
    }
  }
  if (monsterIndex.length > 0) {
    const monstersOutDir = path.join(outputDir, 'monsters');
    await fs.rm(monstersOutDir, { recursive: true, force: true });
    await fs.mkdir(monstersOutDir, { recursive: true });
    for (const [sourceKey, chunk] of Object.entries(monstersBySource)) {
      const chunkJson = JSON.stringify(chunk);
      const chunkBytes = Buffer.byteLength(chunkJson, 'utf-8');
      if (chunkBytes > MAX_FILE_BYTES) {
        throw new Error(
          `Monster source chunk monsters/${sourceKey}.json exceeds the 24 MiB safety threshold.`
        );
      }
      await fs.writeFile(path.join(monstersOutDir, `${sourceKey}.json`), chunkJson, 'utf-8');
    }
    await fs.writeFile(
      path.join(outputDir, 'monsters-index.json'),
      JSON.stringify(monsterIndex),
      'utf-8'
    );
  }

  const subclassCount = classes.reduce((sum, c) => sum + c.subclasses.length, 0);

  return writeSplitOutput(
    outputDir,
    {
      'classes.json': classes,
      'races.json': races,
      'backgrounds.json': backgrounds,
      'feats.json': feats,
      'spells.json': spells,
      'optionalfeatures.json': optionalFeatures,
      'items.json': items,
      'magic-items.json': magicItems,
    },
    '5etools-src',
    {
      classes: classes.length,
      subclasses: subclassCount,
      races: races.length,
      backgrounds: backgrounds.length,
      feats: feats.length,
      spells: spells.length,
      optionalFeatures: optionalFeatures.length,
      items: items.length,
      magicItems: magicItems.length,
      ...(monsterIndex.length > 0 ? { monsters: monsterIndex.length } : {}),
    },
    {
      monsterSources,
      sources2024: [...SOURCES_2024],
      sourceLabels,
    }
  );
}

async function main() {
  const args = process.argv.slice(2);
  const inputIdx = args.indexOf('--input');
  const outputIdx = args.indexOf('--output');

  const dataDir =
    inputIdx >= 0 && args[inputIdx + 1]
      ? path.resolve(args[inputIdx + 1])
      : path.resolve(process.env.FIVETOOLS_DATA_DIR || '5etools-src/data');
  const outputDir =
    outputIdx >= 0 && args[outputIdx + 1]
      ? path.resolve(args[outputIdx + 1])
      : path.resolve('public/data');

  try {
    await fs.access(dataDir);
  } catch {
    console.error(`[ingest] Could not find 5etools data directory at: ${dataDir}`);
    console.error(
      `[ingest] Clone https://github.com/5etools-mirror-3/5etools-src into ./5etools-src and re-run "npm run ingest".`
    );
    process.exit(1);
  }

  console.log(`[ingest] Reading 5etools data from ${dataDir}...`);
  const manifest = await ingestFiveToolsData(dataDir, outputDir);

  console.log('[ingest] Complete! Output files in', outputDir);
  for (const [file, info] of Object.entries(manifest.files)) {
    console.log(`  - ${file}: ${(info.bytes / 1024).toFixed(1)} KiB`);
  }
  console.log('[ingest] Counts:', manifest.counts);
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  main().catch((err) => {
    console.error('[ingest] Failed:', err);
    process.exit(1);
  });
}
