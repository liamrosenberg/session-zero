import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type {
  AbilityKey,
  CasterProgression,
  CompendiumBackground,
  CompendiumClass,
  CompendiumFeat,
  CompendiumFeature,
  CompendiumManifest,
  CompendiumOptionalFeature,
  CompendiumSpell,
  CompendiumSubclass,
  Ruleset,
  SkillKey,
} from '../src/types/compendium.ts';

// 25 MiB Cloudflare Pages hard limit; warn above 15 MiB and fail above 24 MiB
const WARN_FILE_BYTES = 15 * 1024 * 1024;
const MAX_FILE_BYTES = 24 * 1024 * 1024;

/** Known 2024 ("One D&D" / 5.24e) 5etools source codes */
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
]);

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

/** Normalize any feature or entity name into a stable slug ID */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Determine whether a raw 5etools record belongs to the 2014 or 2024 ruleset */
export function detectEdition(entry: RawRecord, fallbackSource?: string): Ruleset {
  if (entry.edition === 'one') return '2024';
  if (entry.edition === 'classic') return '2014';
  if (entry.basicRules2024 === true) return '2024';
  const source = String(entry.source ?? fallbackSource ?? '');
  if (SOURCES_2024.has(source)) return '2024';
  return '2014';
}

/**
 * Strip or convert 5etools `{@tag ...}` inline markup into clean readable text.
 * Resolves innermost tags first to support nested tags like `{@b {@spell Shield|XPHB}}`.
 */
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
        case 'dc':
          return `DC ${parts[0] ?? ''}`;
        case 'hit': {
          const val = parts[0] ?? '0';
          return val.startsWith('+') || val.startsWith('-') ? val : `+${val}`;
        }
        case 'atk': {
          const code = (parts[0] ?? '').toLowerCase();
          const map: Record<string, string> = {
            mw: 'Melee Weapon Attack:',
            rw: 'Ranged Weapon Attack:',
            ms: 'Melee Spell Attack:',
            rs: 'Ranged Spell Attack:',
            'mw,rw': 'Melee or Ranged Weapon Attack:',
            'ms,rs': 'Melee or Ranged Spell Attack:',
          };
          return map[code] ?? 'Attack:';
        }
        case 'recharge':
          return parts[0] ? `(Recharge ${parts[0]}-6)` : '(Recharge 6)';
        case 'chance':
          return `${parts[0] ?? ''}%`;
        case 'scaledamage':
        case 'scaledice':
          // {@scaledamage 8d6|3-9|1d6} -> 1d6
          return parts[2] ?? parts[0] ?? '';
        case 'dice':
        case 'damage':
        case 'd20':
          // {@dice 1d8|1d8} or {@damage 2d6}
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
          // {@classFeature Action Surge|Fighter|PHB|2|display} -> display or Action Surge
          return parts[4] || parts[0] || '';
        case 'optfeature':
        case 'spell':
        case 'item':
        case 'feat':
        case 'background':
        case 'race':
        case 'class':
        case 'subclass':
        case 'condition':
        case 'skill':
        case 'action':
        case 'sense':
        case 'status':
        case 'creature':
        case 'variantrule':
        case 'book':
        case 'adventure':
        case 'table':
        case 'hazard':
        case 'disease':
        case 'language':
        case 'deity':
        case 'deck':
        case 'card':
        case 'vehicle':
        case 'object':
        case 'trap':
        case 'reward':
        case 'psionic':
        case 'cult':
        case 'boon':
        case 'charoption':
        case 'recipe':
        case 'bastion':
          // Usually {@tag Name|Source|DisplayText}
          return parts[2] || parts[0] || '';
        default:
          return parts[2] || parts[0] || '';
      }
    });

    if (!changed) break;
  }

  return current.replace(/\s{2,}/g, ' ').trim();
}

/** Recursively flatten 5etools `entries` structures into clean plain text */
export function flattenEntries(entries: unknown, depth = 0): string {
  if (!entries) return '';
  if (typeof entries === 'string') return stripFiveToolsTags(entries);
  if (Array.isArray(entries)) {
    return entries
      .map((item) => flattenEntries(item, depth))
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
              ? flattenEntries(rec.entry, depth + 1)
              : flattenEntries(rec.entries, depth + 1);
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
                        : flattenEntries(cell, depth + 1)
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
      const ref = String(obj.classFeature ?? obj.subclassFeature ?? '');
      const name = ref.split('|')[0];
      return name ? `Feature: ${name}` : '';
    }

    if (obj.type === 'refOptionalfeature') {
      const ref = String(obj.optionalfeature ?? '');
      const name = ref.split('|')[0];
      return name ? `Option: ${name}` : '';
    }

    if (obj.name) {
      parts.push(`${stripFiveToolsTags(String(obj.name))}.`);
    }
    if (obj.entry) {
      parts.push(flattenEntries(obj.entry, depth + 1));
    }
    if (obj.entries) {
      parts.push(flattenEntries(obj.entries, depth + 1));
    }
    if (obj.items) {
      parts.push(flattenEntries({ type: 'list', items: obj.items }, depth + 1));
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
      const idx = typeof mod.index === 'number' ? Math.max(0, Math.min(arr.length, mod.index)) : arr.length;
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

function applyCopyMods(record: RawRecord, mods: RawRecord): void {
  for (const [prop, modSpec] of Object.entries(mods)) {
    if (prop === '*') {
      // Wildcard text replacement across the entire record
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

/**
 * Resolve `_copy` inheritance across a homogeneous collection of 5etools records.
 * Supports chained `_copy`, `_preserve`, and `_mod` operations safely without cycles.
 */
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

    // Overlay child fields on top of resolved parent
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
    return cls.preparedSpells.includes('/2') ? 'half' : 'full';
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
  if (Array.isArray(cls.spellsKnownProgressionFixed)) {
    return cls.spellsKnownProgressionFixed.map((n: unknown) => Number(n) || 0);
  }
  return undefined;
}

function formatSpellTime(timeArr: unknown): string {
  if (!Array.isArray(timeArr) || timeArr.length === 0) return '1 action';
  const t = timeArr[0] as RawRecord;
  return `${t.number ?? 1} ${t.unit ?? 'action'}`;
}

function formatSpellRange(range: RawRecord | undefined): string {
  if (!range) return 'Self';
  if (range.type === 'special') return 'Special';
  const dist = range.distance as RawRecord | undefined;
  if (!dist) return String(range.type ?? 'Self');
  if (dist.type === 'self' || dist.type === 'touch' || dist.type === 'sight' || dist.type === 'unlimited') {
    return dist.type.charAt(0).toUpperCase() + dist.type.slice(1);
  }
  return `${dist.amount ?? ''} ${dist.type ?? ''}`.trim();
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
  if (d.type === 'permanent') return { duration: 'Until dispelled', concentration };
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
  for (const p of prereqs) {
    if (!p || typeof p !== 'object') continue;
    const rec = p as RawRecord;
    if (rec.level) {
      if (typeof rec.level === 'number') parts.push(`Level ${rec.level}`);
      else if (typeof rec.level === 'object') {
        const cls = rec.level.class?.name ? ` ${rec.level.class.name}` : '';
        parts.push(`Level ${rec.level.level ?? 1}${cls}`);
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
    if (rec.spellcasting || rec.spellcasting2020 || rec.spellcastingFeature) {
      parts.push('Spellcasting');
    }
    if (rec.feature && Array.isArray(rec.feature)) {
      parts.push(rec.feature.map((f: string) => stripFiveToolsTags(f)).join(', '));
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

/** Transform raw 5etools class/subclass/feature arrays into lightweight CompendiumClass entries */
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

  const classFeatureMap = new Map<string, RawRecord>();
  for (const cf of classFeatures) {
    const exactKey = `${String(cf.name).toLowerCase()}|${String(cf.className).toLowerCase()}|${String(cf.classSource).toLowerCase()}|${Number(cf.level ?? 1)}|${String(cf.source).toLowerCase()}`;
    const looseKey = `${String(cf.name).toLowerCase()}|${String(cf.className).toLowerCase()}|${String(cf.classSource).toLowerCase()}|${Number(cf.level ?? 1)}`;
    classFeatureMap.set(exactKey, cf);
    if (!classFeatureMap.has(looseKey)) classFeatureMap.set(looseKey, cf);
  }

  const subclassFeatureMap = new Map<string, RawRecord>();
  for (const sf of subclassFeatures) {
    const exactKey = `${String(sf.name).toLowerCase()}|${String(sf.className).toLowerCase()}|${String(sf.classSource).toLowerCase()}|${String(sf.subclassShortName).toLowerCase()}|${String(sf.subclassSource).toLowerCase()}|${Number(sf.level ?? 3)}|${String(sf.source).toLowerCase()}`;
    const looseKey = `${String(sf.name).toLowerCase()}|${String(sf.className).toLowerCase()}|${String(sf.classSource).toLowerCase()}|${String(sf.subclassShortName).toLowerCase()}|${String(sf.subclassSource).toLowerCase()}|${Number(sf.level ?? 3)}`;
    subclassFeatureMap.set(exactKey, sf);
    if (!subclassFeatureMap.has(looseKey)) subclassFeatureMap.set(looseKey, sf);
  }

  // Group subclasses by (className, classSource)
  const subclassesByClass = new Map<string, CompendiumSubclass[]>();
  for (const sc of subclasses) {
    const scEdition = detectEdition(sc);
    const scClassName = String(sc.className ?? '');
    const scClassSource = String(sc.classSource ?? (scEdition === '2024' ? 'XPHB' : 'PHB'));
    const scShortName = String(sc.shortName ?? sc.name ?? '');
    const scSource = String(sc.source ?? scClassSource);

    const scFeats: CompendiumFeature[] = [];
    if (Array.isArray(sc.subclassFeatures)) {
      for (const ref of sc.subclassFeatures) {
        if (typeof ref !== 'string') continue;
        const parsed = parseSubclassFeatureRef(
          ref,
          scClassName,
          scClassSource,
          scShortName,
          scSource
        );
        const exactKey = `${parsed.name.toLowerCase()}|${parsed.className.toLowerCase()}|${parsed.classSource.toLowerCase()}|${parsed.subclassShortName.toLowerCase()}|${parsed.subclassSource.toLowerCase()}|${parsed.level}|${parsed.source.toLowerCase()}`;
        const looseKey = `${parsed.name.toLowerCase()}|${parsed.className.toLowerCase()}|${parsed.classSource.toLowerCase()}|${parsed.subclassShortName.toLowerCase()}|${parsed.subclassSource.toLowerCase()}|${parsed.level}`;
        const featRec = subclassFeatureMap.get(exactKey) ?? subclassFeatureMap.get(looseKey);
        scFeats.push({
          id: slugify(parsed.name),
          name: parsed.name,
          level: parsed.level,
          source: parsed.source,
          edition: scEdition,
          description: featRec ? flattenEntries(featRec.entries) : '',
          isSubclassFeature: true,
        });
      }
    }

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
      features: scFeats.sort((a, b) => a.level - b.level),
    };

    const groupKey = `${scClassName.toLowerCase()}|${scClassSource.toLowerCase()}`;
    const list = subclassesByClass.get(groupKey) ?? [];
    list.push(mappedSubclass);
    subclassesByClass.set(groupKey, list);
  }

  const out: CompendiumClass[] = [];

  for (const cls of classes) {
    // Skip Sidekick pseudo-classes if present
    if (cls.isSidekick) continue;

    const edition = detectEdition(cls);
    const name = String(cls.name ?? '');
    const source = String(cls.source ?? (edition === '2024' ? 'XPHB' : 'PHB'));
    const hitDie = Number(cls.hd?.faces ?? 8);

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
          typeof rawRef === 'object' && rawRef !== null && Boolean((rawRef as RawRecord).gainSubclassFeature);

        const parsed = parseFeatureRefString(refString, name, source);
        if (gainSubclass && !foundSubclassLevel) {
          subclassLevel = parsed.level;
          foundSubclassLevel = true;
        }

        const exactKey = `${parsed.name.toLowerCase()}|${parsed.className.toLowerCase()}|${parsed.classSource.toLowerCase()}|${parsed.level}|${parsed.source.toLowerCase()}`;
        const looseKey = `${parsed.name.toLowerCase()}|${parsed.className.toLowerCase()}|${parsed.classSource.toLowerCase()}|${parsed.level}`;
        const featRec = classFeatureMap.get(exactKey) ?? classFeatureMap.get(looseKey);

        const lowerName = parsed.name.toLowerCase();
        if (lowerName === 'ability score improvement') {
          if (!asiLevels.includes(parsed.level)) asiLevels.push(parsed.level);
        }
        if (lowerName === 'fighting style' || lowerName === 'additional fighting style') {
          if (!fightingStyleLevels.includes(parsed.level)) fightingStyleLevels.push(parsed.level);
        }
        if (lowerName === 'expertise') {
          const count = name.toLowerCase() === 'ranger' && edition === '2024' && parsed.level === 1 ? 1 : 2;
          expertiseLevels.push({ level: parsed.level, count });
        }

        features.push({
          id: slugify(parsed.name),
          name: parsed.name,
          level: parsed.level,
          source: parsed.source,
          edition,
          description: featRec ? flattenEntries(featRec.entries) : '',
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
    .map((bg): CompendiumBackground => {
      const edition = detectEdition(bg);
      const name = String(bg.name ?? '');
      const source = String(bg.source ?? (edition === '2024' ? 'XPHB' : 'PHB'));

      const skills = new Set<SkillKey>();
      if (Array.isArray(bg.skillProficiencies)) {
        for (const obj of bg.skillProficiencies) {
          if (obj && typeof obj === 'object') {
            for (const [k, v] of Object.entries(obj as RawRecord)) {
              if (v === true) {
                const norm = normalizeSkill(k);
                if (norm) skills.add(norm);
              }
            }
          }
        }
      }

      const tools: string[] = [];
      if (Array.isArray(bg.toolProficiencies)) {
        for (const obj of bg.toolProficiencies) {
          if (obj && typeof obj === 'object') {
            for (const [k, v] of Object.entries(obj as RawRecord)) {
              if (v === true) tools.push(k);
            }
          }
        }
      }

      // 2024 background ability options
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

      // 2024 background Origin Feat
      let originFeat: string | undefined;
      if (Array.isArray(bg.feats)) {
        for (const featObj of bg.feats) {
          if (featObj && typeof featObj === 'object') {
            const firstKey = Object.keys(featObj as RawRecord).find(
              (k) => (featObj as RawRecord)[k] === true
            );
            if (firstKey) {
              originFeat = firstKey
                .split('|')[0]
                .replace(/\b\w/g, (ch) => ch.toUpperCase());
              break;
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

      return {
        id: `${slugify(name)}-${slugify(source)}`,
        name,
        source,
        edition,
        skillProficiencies: [...skills],
        toolProficiencies: tools,
        abilityOptions: abilityOptionsSet.size > 0 ? [...abilityOptionsSet] : undefined,
        originFeat,
        featureName,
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

      return {
        id: `${slugify(name)}-${slugify(source)}`,
        name,
        source,
        edition,
        category: typeof feat.category === 'string' ? feat.category : undefined,
        prerequisite: formatPrerequisite(feat.prerequisite),
        abilityBonuses: abilityBonuses.length > 0 ? abilityBonuses : undefined,
        description: flattenEntries(feat.entries),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.edition.localeCompare(b.edition));
}

export function transformOptionalFeatures(
  rawFeatures: RawRecord[]
): CompendiumOptionalFeature[] {
  const resolved = resolveCopyInheritance(
    rawFeatures,
    (f) => `${String(f.name).toLowerCase()}|${String(f.source).toLowerCase()}`
  );

  return resolved
    .map((opt): CompendiumOptionalFeature => {
      const edition = detectEdition(opt);
      const name = String(opt.name ?? '');
      const source = String(opt.source ?? (edition === '2024' ? 'XPHB' : 'PHB'));

      return {
        id: `${slugify(name)}-${slugify(source)}`,
        name,
        source,
        edition,
        featureTypes: Array.isArray(opt.featureType)
          ? opt.featureType.map(String)
          : opt.featureType
            ? [String(opt.featureType)]
            : [],
        prerequisite: formatPrerequisite(opt.prerequisite),
        description: flattenEntries(opt.entries),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.edition.localeCompare(b.edition));
}

export function transformSpells(
  rawSpells: RawRecord[],
  spellSourcesLookup: RawRecord | null = null
): CompendiumSpell[] {
  const resolved = resolveCopyInheritance(
    rawSpells,
    (s) => `${String(s.name).toLowerCase()}|${String(s.source).toLowerCase()}`
  );

  return resolved
    .map((sp): CompendiumSpell => {
      const edition = detectEdition(sp);
      const name = String(sp.name ?? '');
      const source = String(sp.source ?? (edition === '2024' ? 'XPHB' : 'PHB'));
      const { duration, concentration } = formatSpellDuration(sp.duration);

      const classSet = new Set<string>();
      const fromList = sp.classes?.fromClassList;
      if (Array.isArray(fromList)) {
        for (const c of fromList) {
          if (c?.name) classSet.add(String(c.name).toLowerCase());
        }
      }

      // Also check 5etools data/spells/sources.json lookup table
      if (spellSourcesLookup) {
        const sourceBucket = spellSourcesLookup[source] ?? spellSourcesLookup[source.toLowerCase()];
        const entryLookup = sourceBucket?.[name] ?? sourceBucket?.[name.toLowerCase()];
        if (entryLookup && Array.isArray(entryLookup.class)) {
          for (const c of entryLookup.class) {
            if (c?.name) classSet.add(String(c.name).toLowerCase());
          }
        }
      }

      const bodyParts = [flattenEntries(sp.entries)];
      if (sp.entriesHigherLevel) {
        bodyParts.push(flattenEntries(sp.entriesHigherLevel));
      }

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
        description: bodyParts.filter(Boolean).join('\n\n'),
      };
    })
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
}

async function writeSplitOutput(
  outputDir: string,
  payloads: Record<string, unknown>,
  sourceType: CompendiumManifest['sourceType'],
  counts: CompendiumManifest['counts']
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
  };

  await fs.writeFile(
    path.join(outputDir, 'manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf-8'
  );

  return manifest;
}

/** Run the full ingestion pipeline from a 5etools `data/` directory into `public/data/` */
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

  // 2. Backgrounds
  const rawBackgroundJson = await readJsonFile<RawRecord>(path.join(dataDir, 'backgrounds.json'));
  const backgrounds = transformBackgrounds(
    Array.isArray(rawBackgroundJson?.background) ? rawBackgroundJson.background : []
  );

  // 3. Feats
  const rawFeatsJson = await readJsonFile<RawRecord>(path.join(dataDir, 'feats.json'));
  const feats = transformFeats(Array.isArray(rawFeatsJson?.feat) ? rawFeatsJson.feat : []);

  // 4. Optional features
  const rawOptJson = await readJsonFile<RawRecord>(path.join(dataDir, 'optionalfeatures.json'));
  const optionalFeatures = transformOptionalFeatures(
    Array.isArray(rawOptJson?.optionalfeature) ? rawOptJson.optionalfeature : []
  );

  // 5. Spells
  const spellIndex = await readJsonFile<Record<string, string>>(
    path.join(dataDir, 'spells', 'index.json')
  );
  const spellSourcesLookup = await readJsonFile<RawRecord>(
    path.join(dataDir, 'spells', 'sources.json')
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
  const spells = transformSpells(rawSpells, spellSourcesLookup);

  const subclassCount = classes.reduce((sum, c) => sum + c.subclasses.length, 0);

  return writeSplitOutput(
    outputDir,
    {
      'classes.json': classes,
      'backgrounds.json': backgrounds,
      'feats.json': feats,
      'spells.json': spells,
      'optionalfeatures.json': optionalFeatures,
    },
    '5etools-src',
    {
      classes: classes.length,
      subclasses: subclassCount,
      backgrounds: backgrounds.length,
      feats: feats.length,
      spells: spells.length,
      optionalFeatures: optionalFeatures.length,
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
