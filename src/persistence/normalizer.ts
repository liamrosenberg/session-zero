import type { AbilityKey, Ruleset } from '../types/compendium';
import type {
  AlchemistElixirEntry,
  ArmorPresetId,
  AsiChoiceValue,
  BackgroundAbilityBonusChoice,
  CharacterClassEntry,
  CharacterCompanion,
  CharacterFamiliarState,
  CharacterHomebrew,
  CharacterRpNotes,
  CharacterState,
  CompanionCreatureType,
  CompanionEssence,
  CurrencyPouch,
  CustomItemDefinition,
  CustomResourceEntry,
  HomebrewActionType,
  HomebrewFeature,
  HomebrewOverrides,
  HomebrewSpell,
  HpMethod,
  InventoryItemEntry,
  PendingCharacterTransfer,
  PortentDieEntry,
  SubclassTrackerState,
  WildShapeKnownForm,
} from '../types/character';
import { generateCharacterId } from '../data/defaultCharacter';
import { migrateWizardSpellbookByBudget } from '../engine/spellCasting';
import {
  applyFamiliarToCompanions,
  familiarStateFromCompanion,
  findPrimaryFindFamiliarCompanion,
} from '../rules/companions';
import {
  ASCENDANT_DRAGON_ELEMENTS,
  DIVINE_SOUL_AFFINITIES,
  DRAKE_ESSENCE_TYPES,
  ELEMENTAL_DAMAGE_TYPES,
  GENIE_KINDS,
  LUNAR_PHASES,
  SCION_DREAD_ALLEGIANCES,
  TRANSMUTERS_STONE_MODES,
  VESTIGE_COMPANION_TYPES,
  VESTIGE_DOMAINS,
} from '../engine/subclassMechanics';
import { normalizeUsernameList } from './sanitize';

export type SpellLevelLookup =
  | Record<string, number>
  | Map<string, number>
  | ((spellId: string) => number | undefined);

export interface NormalizeCharacterOptions {
  spellLevelById?: SpellLevelLookup;
}

let defaultSpellLevelLookup: SpellLevelLookup | null = null;

/** Register a global spell-ID -> spell-level lookup (called once compendium loads) for tier-aware Wizard spellbook normalization. */
export function setNormalizerSpellLevelLookup(lookup: SpellLevelLookup | null): void {
  defaultSpellLevelLookup = lookup;
}

function makeSpellLevelResolver(
  lookup?: SpellLevelLookup | null
): ((spellId: string) => number | undefined) | undefined {
  const effective = lookup ?? defaultSpellLevelLookup;
  if (!effective) return undefined;
  if (typeof effective === 'function') return effective;
  if (effective instanceof Map) return (id) => effective.get(id);
  return (id) => effective[id];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type RawAny = Record<string, any>;

const VALID_ABILITIES = new Set<AbilityKey>(['str', 'dex', 'con', 'int', 'wis', 'cha']);

function isAbilityKey(value: unknown): value is AbilityKey {
  return typeof value === 'string' && VALID_ABILITIES.has(value as AbilityKey);
}

function toFiniteInt(
  value: unknown,
  fallback: number,
  min = -Infinity,
  max = Infinity
): number {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

function toOptionalFiniteInt(
  value: unknown,
  min = 0,
  max = Number.MAX_SAFE_INTEGER
): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function pickEnum<T extends string>(value: unknown, allowed: ReadonlySet<T>): T | undefined {
  return typeof value === 'string' && allowed.has(value as T) ? (value as T) : undefined;
}

const VALID_ZEALOT_DAMAGE_TYPES = new Set<'Radiant' | 'Necrotic'>(['Radiant', 'Necrotic']);
const VALID_ELEMENTAL_DAMAGE_TYPES = new Set<string>(ELEMENTAL_DAMAGE_TYPES);
const VALID_ASCENDANT_DRAGON_ELEMENTS = new Set<string>([
  'Bludgeoning',
  ...ASCENDANT_DRAGON_ELEMENTS,
]);
const VALID_DRAKE_ESSENCES = new Set<string>(DRAKE_ESSENCE_TYPES);
const VALID_BEAST_WEAPONS = new Set<'bite' | 'claws' | 'tail'>(['bite', 'claws', 'tail']);
const VALID_STORM_HERALD_AURAS = new Set<'desert' | 'sea' | 'tundra'>(['desert', 'sea', 'tundra']);
const VALID_ARMORER_MODELS = new Set<'guardian' | 'infiltrator'>(['guardian', 'infiltrator']);
const VALID_ARTILLERIST_MODES = new Set<'flamethrower' | 'force-ballista' | 'protector'>([
  'flamethrower',
  'force-ballista',
  'protector',
]);
const VALID_FORGE_MODES = new Set<'none' | 'armor' | 'weapon'>(['none', 'armor', 'weapon']);
const VALID_SHEPHERD_TOTEMS = new Set<'bear' | 'hawk' | 'unicorn'>(['bear', 'hawk', 'unicorn']);
const VALID_SWARMKEEPER_MODES = new Set<'damage' | 'push' | 'move'>(['damage', 'push', 'move']);
const VALID_SCION_ALLEGIANCES = new Set<string>(Object.keys(SCION_DREAD_ALLEGIANCES));
const VALID_DIVINE_SOUL_AFFINITIES = new Set<string>(Object.keys(DIVINE_SOUL_AFFINITIES));
const VALID_LUNAR_PHASES = new Set<string>(Object.keys(LUNAR_PHASES));
const VALID_GENIE_KINDS = new Set<string>(Object.keys(GENIE_KINDS));
const VALID_TRANSMUTERS_STONES = new Set<string>(Object.keys(TRANSMUTERS_STONE_MODES));
const VALID_ADJUST_DENSITY_MODES = new Set<'halve' | 'double'>(['halve', 'double']);
const VALID_STARRY_FORMS = new Set<'archer' | 'chalice' | 'dragon'>([
  'archer',
  'chalice',
  'dragon',
]);
const VALID_BEAST_MASTER_FORMS = new Set<'land' | 'sky' | 'sea'>(['land', 'sky', 'sea']);
const VALID_VESTIGE_DOMAINS = new Set<string>(Object.keys(VESTIGE_DOMAINS));
const VALID_VESTIGE_TYPES = new Set<string>(Object.keys(VESTIGE_COMPANION_TYPES));
const VALID_BRUTAL_STRIKE_RIDERS = new Set<'forceful' | 'hamstring' | 'staggering' | 'sundering'>([
  'forceful',
  'hamstring',
  'staggering',
  'sundering',
]);

function toOptionalFiniteNumber(
  value: unknown,
  min = -Infinity,
  max = Infinity
): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return undefined;
  return Math.max(min, Math.min(max, n));
}

function sanitizeAsiChoice(raw: unknown): AsiChoiceValue | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as RawAny;
  const mode: AsiChoiceValue['mode'] = obj.mode === 'feat' ? 'feat' : 'asi';
  const out: AsiChoiceValue = { mode };
  if (obj.asiIncreases && typeof obj.asiIncreases === 'object') {
    const inc: Partial<Record<AbilityKey, number>> = {};
    for (const [k, v] of Object.entries(obj.asiIncreases as RawAny)) {
      if (!isAbilityKey(k)) continue;
      const n = toFiniteInt(v, 0, 0, 2);
      if (n > 0) inc[k] = n;
    }
    if (Object.keys(inc).length > 0) out.asiIncreases = inc;
  }
  if (typeof obj.featId === 'string' && obj.featId.trim()) {
    out.featId = obj.featId.trim();
  }
  if (isAbilityKey(obj.featAbilityBonus)) {
    out.featAbilityBonus = obj.featAbilityBonus;
  }
  return out;
}

function sanitizeBackgroundAbilityBonus(raw: unknown): BackgroundAbilityBonusChoice | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as RawAny;
  const mode: BackgroundAbilityBonusChoice['mode'] =
    obj.mode === '+1/+1/+1' ? '+1/+1/+1' : '+2/+1';
  const out: BackgroundAbilityBonusChoice = { mode };
  if (isAbilityKey(obj.plusTwo)) out.plusTwo = obj.plusTwo;
  if (isAbilityKey(obj.plusOne)) out.plusOne = obj.plusOne;
  if (Array.isArray(obj.threeOnes)) {
    const valid = [...new Set(obj.threeOnes.filter(isAbilityKey))].slice(0, 3);
    if (valid.length > 0) out.threeOnes = valid;
  }
  return out;
}

function sanitizeCustomItem(raw: unknown, seenIds: Set<string>): CustomItemDefinition | null {
  if (!raw || typeof raw !== 'object') return null;
  const x = raw as RawAny;
  if (typeof x.id !== 'string' || !x.id.trim() || typeof x.name !== 'string' || !x.name.trim()) {
    return null;
  }
  const cleanId = x.id.trim();
  if (seenIds.has(cleanId)) return null;
  seenIds.add(cleanId);

  const category: CustomItemDefinition['category'] =
    x.category === 'weapon' ||
    x.category === 'armor' ||
    x.category === 'shield' ||
    x.category === 'gear'
      ? x.category
      : 'gear';

  const armorCategory =
    x.armorCategory === 'light' || x.armorCategory === 'medium' || x.armorCategory === 'heavy'
      ? x.armorCategory
      : undefined;

  const weaponCategory =
    x.weaponCategory === 'simple' || x.weaponCategory === 'martial' ? x.weaponCategory : undefined;

  const weaponRangeType =
    x.weaponRangeType === 'melee' || x.weaponRangeType === 'ranged' ? x.weaponRangeType : undefined;

  const properties = Array.isArray(x.properties)
    ? x.properties.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
    : undefined;

  const maxDexRaw =
    x.maxDexBonus === null ? null : toOptionalFiniteNumber(x.maxDexBonus, 0, 10);

  return {
    id: cleanId,
    name: x.name.trim(),
    category,
    armorCategory,
    baseAc: toOptionalFiniteNumber(x.baseAc, 0, 40),
    maxDexBonus: maxDexRaw,
    weaponCategory,
    weaponRangeType,
    damage: typeof x.damage === 'string' ? x.damage : undefined,
    versatileDamage: typeof x.versatileDamage === 'string' ? x.versatileDamage : undefined,
    damageType: typeof x.damageType === 'string' ? x.damageType : undefined,
    properties,
    mastery: typeof x.mastery === 'string' ? x.mastery : undefined,
    range: typeof x.range === 'string' ? x.range : undefined,
    magicBonus: toOptionalFiniteNumber(x.magicBonus, -10, 10),
    acBonus: toOptionalFiniteNumber(x.acBonus, -10, 20),
    savingThrowBonus: toOptionalFiniteNumber(x.savingThrowBonus, -10, 20),
    weight: toOptionalFiniteNumber(x.weight, 0, 100000),
    requiresAttunement: typeof x.requiresAttunement === 'boolean' ? x.requiresAttunement : undefined,
    description: typeof x.description === 'string' ? x.description : undefined,
  };
}

const VALID_COMPANION_CREATURE_TYPES = new Set<CompanionCreatureType>([
  'Celestial',
  'Fey',
  'Fiend',
  'Beast',
  'Construct',
  'Dragon',
  'Elemental',
]);

const VALID_COMPANION_ESSENCES = new Set<CompanionEssence>([
  'Acid',
  'Cold',
  'Fire',
  'Lightning',
  'Poison',
]);

const VALID_HOMEBREW_ACTION_TYPES = new Set<HomebrewActionType>([
  'passive',
  'action',
  'bonus',
  'reaction',
]);
const VALID_HOMEBREW_RECHARGES = new Set<'short' | 'long'>(['short', 'long']);

function sanitizeStringTagList(raw: unknown, maxItems = 30, maxLen = 60): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, maxLen);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
    if (out.length >= maxItems) break;
  }
  return out.length > 0 ? out : undefined;
}

function sanitizeCharacterHomebrew(raw: unknown): CharacterHomebrew | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const hb = raw as RawAny;

  let overrides: HomebrewOverrides | undefined;
  if (hb.overrides && typeof hb.overrides === 'object') {
    const ov = hb.overrides as RawAny;
    const nextOv: HomebrewOverrides = {};
    const acBonus = toOptionalFiniteInt(ov.acBonus, -30, 30);
    if (acBonus !== undefined && acBonus !== 0) nextOv.acBonus = acBonus;
    if (ov.acOverride === null) {
      nextOv.acOverride = null;
    } else {
      const acOverride = toOptionalFiniteInt(ov.acOverride, 1, 40);
      if (acOverride !== undefined) nextOv.acOverride = acOverride;
    }
    const maxHpBonus = toOptionalFiniteInt(ov.maxHpBonus, -500, 500);
    if (maxHpBonus !== undefined && maxHpBonus !== 0) nextOv.maxHpBonus = maxHpBonus;
    const speedBonus = toOptionalFiniteInt(ov.speedBonus, -60, 120);
    if (speedBonus !== undefined && speedBonus !== 0) nextOv.speedBonus = speedBonus;
    const initiativeBonus = toOptionalFiniteInt(ov.initiativeBonus, -30, 30);
    if (initiativeBonus !== undefined && initiativeBonus !== 0) {
      nextOv.initiativeBonus = initiativeBonus;
    }
    const allSavesBonus = toOptionalFiniteInt(ov.allSavesBonus, -30, 30);
    if (allSavesBonus !== undefined && allSavesBonus !== 0) nextOv.allSavesBonus = allSavesBonus;
    const spellAttackBonus = toOptionalFiniteInt(ov.spellAttackBonus, -30, 30);
    if (spellAttackBonus !== undefined && spellAttackBonus !== 0) {
      nextOv.spellAttackBonus = spellAttackBonus;
    }
    const spellSaveDcBonus = toOptionalFiniteInt(ov.spellSaveDcBonus, -30, 30);
    if (spellSaveDcBonus !== undefined && spellSaveDcBonus !== 0) {
      nextOv.spellSaveDcBonus = spellSaveDcBonus;
    }
    const customResistances = sanitizeStringTagList(ov.customResistances);
    if (customResistances) nextOv.customResistances = customResistances;
    const customImmunities = sanitizeStringTagList(ov.customImmunities);
    if (customImmunities) nextOv.customImmunities = customImmunities;
    const customLanguages = sanitizeStringTagList(ov.customLanguages);
    if (customLanguages) nextOv.customLanguages = customLanguages;
    const customProficiencies = sanitizeStringTagList(ov.customProficiencies);
    if (customProficiencies) nextOv.customProficiencies = customProficiencies;

    if (
      Object.keys(nextOv).some(
        (k) => nextOv[k as keyof HomebrewOverrides] !== undefined && nextOv[k as keyof HomebrewOverrides] !== null
      )
    ) {
      overrides = nextOv;
    }
  }

  let customFeatures: HomebrewFeature[] | undefined;
  if (Array.isArray(hb.customFeatures)) {
    const seenIds = new Set<string>();
    const list: HomebrewFeature[] = [];
    for (const entry of hb.customFeatures) {
      if (!entry || typeof entry !== 'object') continue;
      const f = entry as RawAny;
      const name = typeof f.name === 'string' ? f.name.trim().slice(0, 120) : '';
      if (!name) continue;
      const rawId = typeof f.id === 'string' && f.id.trim() ? f.id.trim().slice(0, 80) : generateCharacterId();
      const id = seenIds.has(rawId) ? generateCharacterId() : rawId;
      seenIds.add(id);
      const sourceLabel =
        typeof f.sourceLabel === 'string' && f.sourceLabel.trim()
          ? f.sourceLabel.trim().slice(0, 60)
          : undefined;
      const description =
        typeof f.description === 'string' ? f.description.trim().slice(0, 4000) : '';
      const actionType = pickEnum(f.actionType, VALID_HOMEBREW_ACTION_TYPES) ?? 'passive';
      const maxUses = toOptionalFiniteInt(f.maxUses, 1, 99);
      const recharge = pickEnum(f.recharge, VALID_HOMEBREW_RECHARGES);
      list.push({
        id,
        name,
        ...(sourceLabel ? { sourceLabel } : {}),
        description,
        actionType,
        ...(maxUses !== undefined ? { maxUses, recharge: recharge ?? 'long' } : {}),
      });
      if (list.length >= 60) break;
    }
    if (list.length > 0) customFeatures = list;
  }

  let customSpells: HomebrewSpell[] | undefined;
  if (Array.isArray(hb.customSpells)) {
    const seenIds = new Set<string>();
    const list: HomebrewSpell[] = [];
    for (const entry of hb.customSpells) {
      if (!entry || typeof entry !== 'object') continue;
      const s = entry as RawAny;
      const name = typeof s.name === 'string' ? s.name.trim().slice(0, 120) : '';
      if (!name) continue;
      const rawId = typeof s.id === 'string' && s.id.trim() ? s.id.trim().slice(0, 80) : generateCharacterId();
      const id = seenIds.has(rawId) ? generateCharacterId() : rawId;
      seenIds.add(id);
      const level = toFiniteInt(s.level, 0, 0, 9);
      const school =
        typeof s.school === 'string' && s.school.trim() ? s.school.trim().slice(0, 40) : undefined;
      const castingTime =
        typeof s.castingTime === 'string' && s.castingTime.trim()
          ? s.castingTime.trim().slice(0, 80)
          : '1 Action';
      const range =
        typeof s.range === 'string' && s.range.trim() ? s.range.trim().slice(0, 80) : 'Self';
      const components =
        typeof s.components === 'string' && s.components.trim()
          ? s.components.trim().slice(0, 80)
          : 'V, S';
      const duration =
        typeof s.duration === 'string' && s.duration.trim()
          ? s.duration.trim().slice(0, 80)
          : 'Instantaneous';
      const description =
        typeof s.description === 'string' ? s.description.trim().slice(0, 4000) : '';
      const damageOrEffect =
        typeof s.damageOrEffect === 'string' && s.damageOrEffect.trim()
          ? s.damageOrEffect.trim().slice(0, 120)
          : undefined;
      list.push({
        id,
        name,
        level,
        ...(school ? { school } : {}),
        castingTime,
        range,
        components,
        duration,
        ...(s.concentration ? { concentration: true } : {}),
        ...(s.ritual ? { ritual: true } : {}),
        description,
        ...(s.alwaysPrepared ? { alwaysPrepared: true } : {}),
        ...(damageOrEffect ? { damageOrEffect } : {}),
      });
      if (list.length >= 60) break;
    }
    if (list.length > 0) customSpells = list;
  }

  if (!overrides && !customFeatures && !customSpells) return undefined;
  return {
    ...(overrides ? { overrides } : {}),
    ...(customFeatures ? { customFeatures } : {}),
    ...(customSpells ? { customSpells } : {}),
  };
}

function sanitizeCharacterFamiliar(raw: unknown): CharacterFamiliarState | null {
  if (!raw || typeof raw !== 'object') return null;
  const x = raw as RawAny;
  const monsterId = typeof x.monsterId === 'string' ? x.monsterId.trim().slice(0, 120) : '';
  if (!monsterId) return null;
  const [fallbackName, fallbackSource] = monsterId.split('|');
  const monsterName =
    typeof x.monsterName === 'string' && x.monsterName.trim()
      ? x.monsterName.trim().slice(0, 80)
      : (fallbackName || 'Owl').trim().slice(0, 80);
  const monsterSource =
    typeof x.monsterSource === 'string' && x.monsterSource.trim()
      ? x.monsterSource.trim().slice(0, 24)
      : (fallbackSource || 'XMM').trim().slice(0, 24);
  const customName =
    typeof x.customName === 'string' && x.customName.trim()
      ? x.customName.trim().slice(0, 80)
      : undefined;
  const creatureType: CompanionCreatureType =
    typeof x.creatureType === 'string' &&
    VALID_COMPANION_CREATURE_TYPES.has(x.creatureType as CompanionCreatureType)
      ? (x.creatureType as CompanionCreatureType)
      : 'Fey';
  const maxHp = toOptionalFiniteInt(x.maxHp, 1, 9999);
  const currentHp = toOptionalFiniteInt(x.currentHp, 0, maxHp ?? 9999);
  const tempHp = toOptionalFiniteInt(x.tempHp, 0, 9999);
  const ac = toOptionalFiniteInt(x.ac, 0, 99);
  const speed =
    typeof x.speed === 'string' && x.speed.trim() ? x.speed.trim().slice(0, 120) : undefined;
  const dismissed = Boolean(x.dismissed);

  return {
    monsterId,
    monsterSource,
    monsterName,
    ...(customName ? { customName } : {}),
    creatureType,
    ...(currentHp !== undefined ? { currentHp } : {}),
    ...(maxHp !== undefined ? { maxHp } : {}),
    ...(tempHp !== undefined ? { tempHp } : {}),
    ...(ac !== undefined ? { ac } : {}),
    ...(speed ? { speed } : {}),
    dismissed,
  };
}

function sanitizeCharacterCompanions(raw: unknown): CharacterCompanion[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: CharacterCompanion[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const x = item as RawAny;
    const rawId = typeof x.id === 'string' && x.id.trim() ? x.id.trim() : generateCharacterId();
    const id = seen.has(rawId) ? generateCharacterId() : rawId;
    seen.add(id);

    const kind: CharacterCompanion['kind'] =
      x.kind === 'familiar' || x.kind === 'subclass_pet' || x.kind === 'custom'
        ? x.kind
        : 'custom';
    const name = typeof x.name === 'string' && x.name.trim() ? x.name.trim() : 'Companion';
    const maxHp = toFiniteInt(x.maxHp, 1, 1, 9999);
    const currentHp = toFiniteInt(x.currentHp, maxHp, 0, 9999);
    const tempHp = toFiniteInt(x.tempHp, 0, 0, 9999);
    const ac = toFiniteInt(x.ac, 10, 0, 99);
    const creatureType =
      typeof x.creatureType === 'string' &&
      VALID_COMPANION_CREATURE_TYPES.has(x.creatureType as CompanionCreatureType)
        ? (x.creatureType as CompanionCreatureType)
        : undefined;
    const essence =
      typeof x.essence === 'string' &&
      VALID_COMPANION_ESSENCES.has(x.essence as CompanionEssence)
        ? (x.essence as CompanionEssence)
        : undefined;

    out.push({
      id,
      kind,
      ...(typeof x.templateId === 'string' && x.templateId.trim()
        ? { templateId: x.templateId.trim() }
        : {}),
      name,
      ...(typeof x.form === 'string' && x.form.trim() ? { form: x.form.trim() } : {}),
      ...(x.summonSource === 'wild-companion' || x.summonSource === 'find-familiar'
        ? { summonSource: x.summonSource }
        : {}),
      ...(creatureType ? { creatureType } : {}),
      ...(essence ? { essence } : {}),
      ...(typeof x.monsterId === 'string' && x.monsterId.trim()
        ? { monsterId: x.monsterId.trim() }
        : {}),
      currentHp,
      maxHp,
      tempHp,
      ac,
      ...(typeof x.notes === 'string' && x.notes.trim() ? { notes: x.notes.trim() } : {}),
      active: typeof x.active === 'boolean' ? x.active : true,
    });
  }
  return out;
}

const DEFAULT_ABILITIES: Record<AbilityKey, number> = {
  str: 10,
  dex: 10,
  con: 10,
  int: 10,
  wis: 10,
  cha: 10,
};

const LEGACY_ARMOR_SLUG_MAP: Record<string, string> = {
  padded: 'padded-armor',
  leather: 'leather-armor',
  'studded-leather': 'studded-leather-armor',
  hide: 'hide-armor',
  'chain-shirt': 'chain-shirt',
  'scale-mail': 'scale-mail',
  breastplate: 'breastplate',
  'half-plate': 'half-plate-armor',
  'ring-mail': 'ring-mail',
  'chain-mail': 'chain-mail',
  splint: 'splint-armor',
  plate: 'plate-armor',
};

/**
 * Backward-compatible normalizer for characters loaded from Supabase or localStorage.
 * Automatically upgrades:
 *  - legacy single-class saves (`classId`, `subclassId`, `level`) -> `classes[]`
 *  - legacy un-namespaced choice slot IDs -> class-namespaced IDs
 *  - legacy `armorId`/`hasShield` saves without `inventory` -> equipped inventory items
 *  - legacy `hpMethod` -> `'average' | 'rolled' | 'custom'`
 */
export function normalizeCharacterState(
  rawInput: unknown,
  fallbackId?: string,
  options?: NormalizeCharacterOptions
): CharacterState {
  const raw: RawAny =
    rawInput && typeof rawInput === 'object' ? (rawInput as RawAny) : {};

  const ruleset: Ruleset = raw.ruleset === '2014' ? '2014' : '2024';
  const suffix = ruleset === '2024' ? 'xphb' : 'phb';
  const defaultClassId = `fighter-${suffix}`;

  // 1. Normalize classes[]
  let classes: CharacterClassEntry[] = [];
  if (Array.isArray(raw.classes) && raw.classes.length > 0) {
    let remaining = 20;
    for (const item of raw.classes) {
      if (!item || typeof item !== 'object' || remaining <= 0) continue;
      const rec = item as RawAny;
      const classId = typeof rec.classId === 'string' && rec.classId ? rec.classId : defaultClassId;
      const level = Math.max(1, Math.min(remaining, Math.floor(Number(rec.level) || 1)));
      const subclassId =
        typeof rec.subclassId === 'string' && rec.subclassId ? rec.subclassId : null;
      classes.push({ classId, subclassId, level });
      remaining -= level;
    }
  }

  if (classes.length === 0) {
    const legacyClassId =
      typeof raw.classId === 'string' && raw.classId ? raw.classId : defaultClassId;
    const legacySubclassId =
      typeof raw.subclassId === 'string' && raw.subclassId ? raw.subclassId : null;
    const legacyLevel = Math.max(1, Math.min(20, Math.floor(Number(raw.level) || 1)));
    classes = [{ classId: legacyClassId, subclassId: legacySubclassId, level: legacyLevel }];
  }

  // 2. Migrate legacy un-namespaced choice slot IDs to the starting class ID
  const startClassId = classes[0].classId;
  const rawChoices: RawAny =
    raw.choices && typeof raw.choices === 'object' ? (raw.choices as RawAny) : {};

  const selections: Record<string, string[]> = {};
  if (rawChoices.selections && typeof rawChoices.selections === 'object') {
    for (const [k, v] of Object.entries(rawChoices.selections as RawAny)) {
      if (!Array.isArray(v)) continue;
      const arr = v.filter((x): x is string => typeof x === 'string');
      if (k === 'cantrips') {
        selections[`cantrips-${startClassId}`] = arr;
      } else if (k === 'spells') {
        selections[`spells-${startClassId}`] = arr;
      } else if (k === 'eldritch-invocations') {
        selections[`eldritch-invocations-${startClassId}`] = arr;
      } else if (/^fighting-style-lv-\d+$/.test(k)) {
        const lv = k.replace('fighting-style-lv-', '');
        selections[`fighting-style-${startClassId}-lv-${lv}`] = arr;
      } else if (/^expertise-lv-\d+$/.test(k)) {
        const lv = k.replace('expertise-lv-', '');
        selections[`expertise-${startClassId}-lv-${lv}`] = arr;
      } else {
        selections[k] = arr;
      }
    }
  }

  const asiChoices: Record<string, AsiChoiceValue> = {};
  if (rawChoices.asiChoices && typeof rawChoices.asiChoices === 'object') {
    for (const [k, v] of Object.entries(rawChoices.asiChoices as RawAny)) {
      const sanitized = sanitizeAsiChoice(v);
      if (!sanitized) continue;
      if (/^asi-lv-\d+$/.test(k)) {
        const lv = k.replace('asi-lv-', '');
        asiChoices[`asi-${startClassId}-lv-${lv}`] = sanitized;
      } else {
        asiChoices[k] = sanitized;
      }
    }
  }

  // 3. Base ability scores (strictly finite integers 1..30)
  const rawAbilities: RawAny =
    raw.baseAbilities && typeof raw.baseAbilities === 'object' ? raw.baseAbilities : {};
  const baseAbilities: Record<AbilityKey, number> = {
    str: toFiniteInt(rawAbilities.str, DEFAULT_ABILITIES.str, 1, 30),
    dex: toFiniteInt(rawAbilities.dex, DEFAULT_ABILITIES.dex, 1, 30),
    con: toFiniteInt(rawAbilities.con, DEFAULT_ABILITIES.con, 1, 30),
    int: toFiniteInt(rawAbilities.int, DEFAULT_ABILITIES.int, 1, 30),
    wis: toFiniteInt(rawAbilities.wis, DEFAULT_ABILITIES.wis, 1, 30),
    cha: toFiniteInt(rawAbilities.cha, DEFAULT_ABILITIES.cha, 1, 30),
  };

  // 4. Inventory & Currency (migrating legacy armorId / hasShield if inventory absent; deduplicate instanceIds)
  const legacyArmorId = (typeof raw.armorId === 'string' ? raw.armorId : 'none') as ArmorPresetId;
  const legacyHasShield = Boolean(raw.hasShield);

  let inventory: InventoryItemEntry[] = [];
  if (Array.isArray(raw.inventory)) {
    const seenInstanceIds = new Set<string>();
    inventory = raw.inventory
      .filter((x): x is RawAny => Boolean(x && typeof x === 'object' && typeof x.itemId === 'string'))
      .map((x) => {
        let instanceId =
          typeof x.instanceId === 'string' && x.instanceId.trim()
            ? x.instanceId.trim()
            : generateCharacterId();
        if (seenInstanceIds.has(instanceId)) {
          instanceId = generateCharacterId();
        }
        seenInstanceIds.add(instanceId);
        return {
          instanceId,
          itemId: String(x.itemId),
          quantity: toFiniteInt(x.quantity, 1, 1, 99999),
          equipped: Boolean(x.equipped),
          attuned: typeof x.attuned === 'boolean' ? x.attuned : undefined,
          isPactWeapon: Boolean(x.isPactWeapon) || undefined,
          isBondedWeapon: Boolean(x.isBondedWeapon) || undefined,
          isQuestItem: Boolean(x.isQuestItem) || undefined,
        };
      });
  } else {
    if (legacyArmorId !== 'none' && LEGACY_ARMOR_SLUG_MAP[legacyArmorId]) {
      inventory.push({
        instanceId: `legacy-armor-${legacyArmorId}`,
        itemId: `${LEGACY_ARMOR_SLUG_MAP[legacyArmorId]}-${suffix}`,
        quantity: 1,
        equipped: true,
      });
    }
    if (legacyHasShield) {
      inventory.push({
        instanceId: 'legacy-shield',
        itemId: `shield-${suffix}`,
        quantity: 1,
        equipped: true,
      });
    }
  }

  const rawCurrency: RawAny =
    raw.currency && typeof raw.currency === 'object' ? raw.currency : {};
  const currency: CurrencyPouch = {
    cp: toFiniteInt(rawCurrency.cp, 0, 0, 99999999),
    sp: toFiniteInt(rawCurrency.sp, 0, 0, 99999999),
    ep: toFiniteInt(rawCurrency.ep, 0, 0, 99999999),
    gp: toFiniteInt(rawCurrency.gp, 0, 0, 99999999),
    pp: toFiniteInt(rawCurrency.pp, 0, 0, 99999999),
  };

  // 5. HP Method
  let hpMethod: HpMethod = 'average';
  if (raw.hpMethod === 'rolled' || raw.hpMethod === 'custom' || raw.hpMethod === 'average') {
    hpMethod = raw.hpMethod;
  }

  const hpRolls = Array.isArray(raw.hpRolls)
    ? raw.hpRolls.map((n: unknown) => toFiniteInt(n, 1, 1, 20))
    : [];

  const customBaseHp =
    typeof raw.customBaseHp === 'number' && Number.isFinite(raw.customBaseHp)
      ? Math.max(1, Math.min(9999, Math.floor(raw.customBaseHp)))
      : null;

  const seenCustomItemIds = new Set<string>();
  const customItems: CustomItemDefinition[] = Array.isArray(raw.customItems)
    ? raw.customItems
        .map((x) => sanitizeCustomItem(x, seenCustomItemIds))
        .filter((x): x is CustomItemDefinition => x !== null)
    : [];

  const currentHp =
    typeof raw.currentHp === 'number' && Number.isFinite(raw.currentHp)
      ? Math.max(0, Math.min(9999, Math.floor(raw.currentHp)))
      : null;

  const tempHp =
    typeof raw.tempHp === 'number' && Number.isFinite(raw.tempHp)
      ? Math.max(0, Math.min(9999, Math.floor(raw.tempHp)))
      : 0;

  const expendedSpellSlots: Record<number, number> = {};
  if (raw.expendedSpellSlots && typeof raw.expendedSpellSlots === 'object') {
    for (const [k, v] of Object.entries(raw.expendedSpellSlots as RawAny)) {
      const lv = Number(k);
      const count = toFiniteInt(v, 0, 0, 99);
      if (lv >= 1 && lv <= 9 && count > 0) expendedSpellSlots[lv] = count;
    }
  }

  const expendedPactSlots =
    typeof raw.expendedPactSlots === 'number' && Number.isFinite(raw.expendedPactSlots)
      ? Math.max(0, Math.min(99, Math.floor(raw.expendedPactSlots)))
      : 0;

  const rawDeath: RawAny =
    raw.deathSaves && typeof raw.deathSaves === 'object' ? raw.deathSaves : {};
  const deathSaves = {
    successes: toFiniteInt(rawDeath.successes, 0, 0, 3),
    failures: toFiniteInt(rawDeath.failures, 0, 0, 3),
  };

  const conditions: string[] = Array.isArray(raw.conditions)
    ? [...new Set(raw.conditions.filter((c): c is string => typeof c === 'string' && c.trim().length > 0))]
    : [];

  const exhaustion =
    typeof raw.exhaustion === 'number' && Number.isFinite(raw.exhaustion)
      ? Math.max(0, Math.min(6, Math.floor(raw.exhaustion)))
      : 0;

  const expendedResources: Record<string, number> = {};
  if (raw.expendedResources && typeof raw.expendedResources === 'object') {
    for (const [k, v] of Object.entries(raw.expendedResources as RawAny)) {
      const n = toFiniteInt(v, 0, 0, 9999);
      if (k && n > 0) expendedResources[k] = n;
    }
  }

  const expendedHitDice: Record<string, number> = {};
  if (raw.expendedHitDice && typeof raw.expendedHitDice === 'object') {
    for (const [k, v] of Object.entries(raw.expendedHitDice as RawAny)) {
      const n = toFiniteInt(v, 0, 0, 99);
      if (/^d\d+$/i.test(k) && n > 0) expendedHitDice[k.toLowerCase()] = n;
    }
  }

  const heroicInspiration = Boolean(raw.heroicInspiration);

  const activeBuffs: string[] = Array.isArray(raw.activeBuffs)
    ? [...new Set(raw.activeBuffs.filter((b): b is string => typeof b === 'string' && b.trim().length > 0))]
    : [];

  const concentratingSpell =
    typeof raw.concentratingSpell === 'string' && raw.concentratingSpell.trim().length > 0
      ? raw.concentratingSpell.trim()
      : null;

  const expendedMysticArcanum: Record<number, boolean> = {};
  if (raw.expendedMysticArcanum && typeof raw.expendedMysticArcanum === 'object') {
    for (const [k, v] of Object.entries(raw.expendedMysticArcanum as RawAny)) {
      const lv = Number(k);
      if (lv >= 6 && lv <= 9 && Boolean(v)) expendedMysticArcanum[lv] = true;
    }
  }

  const rawWizardSpellbook: string[] = Array.isArray(raw.wizardSpellbook)
    ? [
        ...new Set(
          raw.wizardSpellbook
            .filter((s): s is string => typeof s === 'string')
            .map((s) => s.trim())
            .filter((s) => s.length > 0)
        ),
      ]
    : [];
  const rawCopiedSpells: string[] = Array.isArray(raw.copiedSpells)
    ? [
        ...new Set(
          raw.copiedSpells
            .filter((s): s is string => typeof s === 'string')
            .map((s) => s.trim())
            .filter((s) => s.length > 0)
        ),
      ]
    : [];

  // Split & migrate Wizard Spellbook using cumulative per-spell-level budget:
  // Prioritizes lower-level / valid-fit spells for Level-Up Spellbook and spills any spells
  // exceeding either the total cap or a spell-level tier cap into copiedSpells with zero lost spells.
  const wizardTotalLevel = classes.reduce(
    (sum, c) => (/^wizard\b/i.test(c.classId) ? sum + c.level : sum),
    0
  );
  const { wizardSpellbook, copiedSpells } = migrateWizardSpellbookByBudget(
    wizardTotalLevel,
    rawWizardSpellbook,
    rawCopiedSpells,
    makeSpellLevelResolver(options?.spellLevelById)
  );

  const seenCustomResIds = new Set<string>();
  const customResources: CustomResourceEntry[] = Array.isArray(raw.customResources)
    ? raw.customResources
        .filter((x): x is RawAny => Boolean(x && typeof x === 'object' && typeof x.name === 'string'))
        .map((x) => {
          const max = toFiniteInt(x.max, 1, 1, 9999);
          const current = toFiniteInt(x.current, max, 0, max);
          const recharge: CustomResourceEntry['recharge'] =
            x.recharge === 'short' || x.recharge === 'long' || x.recharge === 'none'
              ? x.recharge
              : 'long';
          let resId =
            typeof x.id === 'string' && x.id.trim() ? x.id.trim() : generateCharacterId();
          if (seenCustomResIds.has(resId)) {
            resId = generateCharacterId();
          }
          seenCustomResIds.add(resId);
          return {
            id: resId,
            name: String(x.name).trim() || 'Resource',
            max,
            current,
            recharge,
          };
        })
    : [];

  const sanitizedHomebrew = sanitizeCharacterHomebrew(raw.homebrew);
  const rawCompanions = sanitizeCharacterCompanions(raw.companions);
  const hasExplicitFamiliar = raw.familiar !== undefined;
  const sanitizedFamiliar = sanitizeCharacterFamiliar(raw.familiar);
  let syncedCompanions = rawCompanions;
  let syncedFamiliar: CharacterFamiliarState | null = sanitizedFamiliar;
  if (sanitizedFamiliar) {
    syncedCompanions = applyFamiliarToCompanions(rawCompanions, sanitizedFamiliar);
  } else if (!hasExplicitFamiliar) {
    const legacyFamiliar = findPrimaryFindFamiliarCompanion(rawCompanions);
    syncedFamiliar = legacyFamiliar ? familiarStateFromCompanion(legacyFamiliar) : null;
  }

  return {
    id:
      typeof raw.id === 'string' && raw.id
        ? raw.id
        : fallbackId || generateCharacterId(),
    name: typeof raw.name === 'string' ? raw.name : 'Unnamed Adventurer',
    campaignId:
      typeof raw.campaignId === 'string' && raw.campaignId.trim()
        ? raw.campaignId.trim()
        : null,
    ownerUsername:
      typeof raw.ownerUsername === 'string' && raw.ownerUsername.trim()
        ? raw.ownerUsername.trim()
        : null,
    editorUsernames: normalizeUsernameList(
      Array.isArray(raw.editorUsernames)
        ? raw.editorUsernames
        : Array.isArray(raw.editor_usernames)
          ? raw.editor_usernames
          : [],
      typeof raw.ownerUsername === 'string' ? raw.ownerUsername : null
    ),
    pendingTransfer: ((): PendingCharacterTransfer | null => {
      const pt = raw.pendingTransfer;
      if (!pt || typeof pt !== 'object') return null;
      const obj = pt as RawAny;
      const fromUsername =
        typeof obj.fromUsername === 'string'
          ? obj.fromUsername.trim().replace(/^@+/, '').trim()
          : '';
      const toUsername =
        typeof obj.toUsername === 'string'
          ? obj.toUsername.trim().replace(/^@+/, '').trim()
          : '';
      if (!fromUsername || !toUsername) return null;
      if (fromUsername.toLowerCase() === toUsername.toLowerCase()) return null;
      const requestedAt =
        typeof obj.requestedAt === 'string' && obj.requestedAt.trim()
          ? obj.requestedAt.trim()
          : new Date().toISOString();
      return { fromUsername, toUsername, requestedAt };
    })(),
    ruleset,
    speciesId: typeof raw.speciesId === 'string' && raw.speciesId ? raw.speciesId : null,
    speciesSubOptionId:
      typeof raw.speciesSubOptionId === 'string' && raw.speciesSubOptionId
        ? raw.speciesSubOptionId
        : null,
    classes,
    backgroundId:
      typeof raw.backgroundId === 'string' && raw.backgroundId ? raw.backgroundId : null,
    baseAbilities,
    armorId: legacyArmorId,
    hasShield: legacyHasShield,
    inventory,
    customItems,
    currency,
    hpMethod,
    hpRolls,
    customBaseHp,
    currentHp,
    tempHp,
    deathSaves,
    conditions,
    exhaustion,
    heroicInspiration,
    activeBuffs,
    concentratingSpell,
    expendedSpellSlots,
    expendedPactSlots,
    expendedMysticArcanum,
    expendedResources,
    expendedHitDice,
    wizardSpellbook,
    copiedSpells,
    customResources,
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    rpNotes: ((): CharacterRpNotes => {
      const r: RawAny =
        raw.rpNotes && typeof raw.rpNotes === 'object' ? (raw.rpNotes as RawAny) : {};
      const legacyNotes = typeof raw.notes === 'string' ? raw.notes : '';
      return {
        sessionScratchpad:
          typeof r.sessionScratchpad === 'string' ? r.sessionScratchpad : legacyNotes,
        npcsAndFactions: typeof r.npcsAndFactions === 'string' ? r.npcsAndFactions : '',
        activeQuests: typeof r.activeQuests === 'string' ? r.activeQuests : '',
        personalityTraits: typeof r.personalityTraits === 'string' ? r.personalityTraits : '',
        ideals: typeof r.ideals === 'string' ? r.ideals : '',
        bonds: typeof r.bonds === 'string' ? r.bonds : '',
        flaws: typeof r.flaws === 'string' ? r.flaws : '',
        appearance: typeof r.appearance === 'string' ? r.appearance : '',
      };
    })(),
    subclassTrackers: ((): SubclassTrackerState | undefined => {
      if (!raw.subclassTrackers || typeof raw.subclassTrackers !== 'object') return undefined;
      const st = raw.subclassTrackers as RawAny;
      const out: SubclassTrackerState = {};
      if (typeof st.barbarianBearAspect === 'boolean') {
        out.barbarianBearAspect = st.barbarianBearAspect;
      }
      const zealotDamageType = pickEnum(st.zealotDamageType, VALID_ZEALOT_DAMAGE_TYPES);
      if (zealotDamageType) out.zealotDamageType = zealotDamageType;
      const giantElementType = pickEnum(st.giantElementType, VALID_ELEMENTAL_DAMAGE_TYPES);
      if (giantElementType) {
        out.giantElementType = giantElementType as SubclassTrackerState['giantElementType'];
      }
      const surgeRoll = toOptionalFiniteInt(st.wildMagicSurgeRoll, 1, 8);
      if (surgeRoll !== undefined && st.wildMagicSurgeRoll >= 1 && st.wildMagicSurgeRoll <= 8) {
        out.wildMagicSurgeRoll = surgeRoll;
      } else if (st.wildMagicSurgeRoll === null) {
        out.wildMagicSurgeRoll = null;
      }
      const beastFormWeapon = pickEnum(st.beastFormWeapon, VALID_BEAST_WEAPONS);
      if (beastFormWeapon) out.beastFormWeapon = beastFormWeapon;
      const stormHeraldAura = pickEnum(st.stormHeraldAura, VALID_STORM_HERALD_AURAS);
      if (stormHeraldAura) out.stormHeraldAura = stormHeraldAura;
      if (Array.isArray(st.alchemistElixirs)) {
        out.alchemistElixirs = st.alchemistElixirs
          .filter((e: RawAny) => Boolean(e && typeof e === 'object'))
          .slice(0, 12)
          .map((e: RawAny): AlchemistElixirEntry => ({
            id: typeof e.id === 'string' && e.id ? e.id : generateCharacterId(),
            roll: toFiniteInt(e.roll, 1, 1, 6),
            used: Boolean(e.used),
          }));
      }
      const armorerModel = pickEnum(st.armorerModel, VALID_ARMORER_MODELS);
      if (armorerModel) out.armorerModel = armorerModel;
      const artilleristCannonMode = pickEnum(st.artilleristCannonMode, VALID_ARTILLERIST_MODES);
      if (artilleristCannonMode) out.artilleristCannonMode = artilleristCannonMode;
      const spiritsRoll = toOptionalFiniteInt(st.spiritsActiveTaleRoll, 1, 12);
      if (
        spiritsRoll !== undefined &&
        st.spiritsActiveTaleRoll >= 1 &&
        st.spiritsActiveTaleRoll <= 12
      ) {
        out.spiritsActiveTaleRoll = spiritsRoll;
      } else if (st.spiritsActiveTaleRoll === null) {
        out.spiritsActiveTaleRoll = null;
      }
      const forgeBlessingMode = pickEnum(st.forgeBlessingMode, VALID_FORGE_MODES);
      if (forgeBlessingMode) out.forgeBlessingMode = forgeBlessingMode;
      if (typeof st.landDruidTerrain === 'string' && st.landDruidTerrain.trim()) {
        out.landDruidTerrain = st.landDruidTerrain.trim().toLowerCase();
      }
      const shepherdTotem = pickEnum(st.shepherdTotem, VALID_SHEPHERD_TOTEMS);
      if (shepherdTotem) out.shepherdTotem = shepherdTotem;
      const nobleGeniesAuraElement = pickEnum(
        st.nobleGeniesAuraElement,
        VALID_ELEMENTAL_DAMAGE_TYPES
      );
      if (nobleGeniesAuraElement) {
        out.nobleGeniesAuraElement =
          nobleGeniesAuraElement as SubclassTrackerState['nobleGeniesAuraElement'];
      }
      const monkElementType = pickEnum(st.monkElementType, VALID_ELEMENTAL_DAMAGE_TYPES);
      if (monkElementType) {
        out.monkElementType = monkElementType as SubclassTrackerState['monkElementType'];
      }
      const ascendantDragonElement = pickEnum(
        st.ascendantDragonElement,
        VALID_ASCENDANT_DRAGON_ELEMENTS
      );
      if (ascendantDragonElement) {
        out.ascendantDragonElement =
          ascendantDragonElement as SubclassTrackerState['ascendantDragonElement'];
      }
      const swarmkeeperMode = pickEnum(st.swarmkeeperMode, VALID_SWARMKEEPER_MODES);
      if (swarmkeeperMode) out.swarmkeeperMode = swarmkeeperMode;
      if (typeof st.phantomWhisperProficiency === 'string' && st.phantomWhisperProficiency.trim()) {
        out.phantomWhisperProficiency = st.phantomWhisperProficiency.trim();
      }
      const scionAllegiance = pickEnum(st.scionAllegiance, VALID_SCION_ALLEGIANCES);
      if (scionAllegiance) {
        out.scionAllegiance = scionAllegiance as SubclassTrackerState['scionAllegiance'];
      }
      const divineSoulAffinity = pickEnum(st.divineSoulAffinity, VALID_DIVINE_SOUL_AFFINITIES);
      if (divineSoulAffinity) {
        out.divineSoulAffinity = divineSoulAffinity as SubclassTrackerState['divineSoulAffinity'];
      }
      const lunarPhase = pickEnum(st.lunarPhase, VALID_LUNAR_PHASES);
      if (lunarPhase) out.lunarPhase = lunarPhase as SubclassTrackerState['lunarPhase'];
      const genieKind = pickEnum(st.genieKind, VALID_GENIE_KINDS);
      if (genieKind) out.genieKind = genieKind as SubclassTrackerState['genieKind'];
      const transmutersStone = pickEnum(st.transmutersStone, VALID_TRANSMUTERS_STONES);
      if (transmutersStone) {
        out.transmutersStone = transmutersStone as SubclassTrackerState['transmutersStone'];
      }
      const adjustDensityMode = pickEnum(st.adjustDensityMode, VALID_ADJUST_DENSITY_MODES);
      if (adjustDensityMode) out.adjustDensityMode = adjustDensityMode;
      const moonBeastHpCurrent = toOptionalFiniteInt(st.moonBeastHpCurrent, 0, 9999);
      if (moonBeastHpCurrent !== undefined) out.moonBeastHpCurrent = moonBeastHpCurrent;
      const moonBeastHpMax = toOptionalFiniteInt(st.moonBeastHpMax, 1, 9999);
      if (moonBeastHpMax !== undefined) out.moonBeastHpMax = moonBeastHpMax;
      if (typeof st.moonBeastFormName === 'string') {
        out.moonBeastFormName = st.moonBeastFormName;
      }
      const starryForm = pickEnum(st.starryForm, VALID_STARRY_FORMS);
      if (starryForm) out.starryForm = starryForm;
      else if (st.starryForm === null) out.starryForm = null;
      const companionHp = toOptionalFiniteInt(st.companionHp, 0, 9999);
      if (companionHp !== undefined) out.companionHp = companionHp;
      else if (st.companionHp === null) out.companionHp = null;
      if (st.companionHpById && typeof st.companionHpById === 'object') {
        const hpMap: Record<string, number | null> = {};
        for (const [k, v] of Object.entries(st.companionHpById as RawAny)) {
          const validHp = toOptionalFiniteInt(v, 0, 9999);
          if (validHp !== undefined) hpMap[k] = validHp;
          else if (v === null) hpMap[k] = null;
        }
        out.companionHpById = hpMap;
      }
      const beastMasterForm = pickEnum(st.beastMasterForm, VALID_BEAST_MASTER_FORMS);
      if (beastMasterForm) out.beastMasterForm = beastMasterForm;
      const drakeEssence = pickEnum(st.drakeEssence, VALID_DRAKE_ESSENCES);
      if (drakeEssence) out.drakeEssence = drakeEssence as SubclassTrackerState['drakeEssence'];
      if (st.sorcererBonusSpellSwaps && typeof st.sorcererBonusSpellSwaps === 'object') {
        const swaps: Record<string, string> = {};
        for (const [k, v] of Object.entries(st.sorcererBonusSpellSwaps as RawAny)) {
          if (typeof v === 'string' && v.trim()) {
            swaps[k.toLowerCase()] = v.trim();
          }
        }
        out.sorcererBonusSpellSwaps = swaps;
      }
      const arcaneWardHp = toOptionalFiniteInt(st.arcaneWardHp, 0, 9999);
      if (arcaneWardHp !== undefined) out.arcaneWardHp = arcaneWardHp;
      else if (st.arcaneWardHp === null) out.arcaneWardHp = null;
      if (Array.isArray(st.portentDice)) {
        out.portentDice = st.portentDice.slice(0, 3).map((d: RawAny): PortentDieEntry => {
          const r =
            typeof d?.roll === 'number' &&
            Number.isFinite(d.roll) &&
            d.roll >= 1 &&
            d.roll <= 20
              ? Math.floor(d.roll)
              : null;
          return { roll: r, used: Boolean(d?.used) };
        });
      }
      const vestigeDomain = pickEnum(st.vestigeDomain, VALID_VESTIGE_DOMAINS);
      if (vestigeDomain) out.vestigeDomain = vestigeDomain as SubclassTrackerState['vestigeDomain'];
      const vestigeType = pickEnum(st.vestigeType, VALID_VESTIGE_TYPES);
      if (vestigeType) out.vestigeType = vestigeType as SubclassTrackerState['vestigeType'];
      if (Array.isArray(st.brutalStrikeRiders)) {
        out.brutalStrikeRiders = [
          ...new Set(
            st.brutalStrikeRiders.filter(
              (r: unknown): r is 'forceful' | 'hamstring' | 'staggering' | 'sundering' =>
                pickEnum(r, VALID_BRUTAL_STRIKE_RIDERS) !== undefined
            )
          ),
        ].slice(0, 2);
      }
      return out;
    })(),
    choices: {
      selections,
      asiChoices,
      backgroundAbilityBonus: sanitizeBackgroundAbilityBonus(rawChoices.backgroundAbilityBonus),
      bonusFeatAbility: isAbilityKey(rawChoices.bonusFeatAbility)
        ? rawChoices.bonusFeatAbility
        : undefined,
    },
    customLanguages: Array.isArray(raw.customLanguages)
      ? [
          ...new Set(
            raw.customLanguages
              .filter((x: unknown): x is string => typeof x === 'string')
              .map((s: string) => s.trim())
              .filter((s: string) => s.length > 0 && s.length <= 60)
          ),
        ]
      : [],
    wildShapeKnownForms: (() => {
      if (!Array.isArray(raw.wildShapeKnownForms)) return [];
      const seen = new Set<string>();
      const out: WildShapeKnownForm[] = [];
      for (const item of raw.wildShapeKnownForms) {
        if (!item || typeof item !== 'object') continue;
        const r = item as RawAny;
        const monsterId = typeof r.monsterId === 'string' ? r.monsterId.trim() : '';
        const name = typeof r.name === 'string' ? r.name.trim() : '';
        const source = typeof r.source === 'string' ? r.source.trim() : '';
        const cr = typeof r.cr === 'string' ? r.cr.trim() : '';
        if (!monsterId || !name || !source || !cr) continue;
        if (seen.has(monsterId)) continue;
        seen.add(monsterId);
        out.push({
          monsterId,
          name: name.slice(0, 80),
          source: source.slice(0, 24),
          cr: cr.slice(0, 12),
          ...(typeof r.size === 'string' && r.size.trim() ? { size: r.size.trim().slice(0, 24) } : {}),
          ...(typeof r.speed === 'string' && r.speed.trim()
            ? { speed: r.speed.trim().slice(0, 120) }
            : {}),
          ...(typeof r.ac === 'number' && Number.isFinite(r.ac)
            ? { ac: Math.max(0, Math.min(40, Math.floor(r.ac))) }
            : {}),
        });
      }
      return out.slice(0, 16);
    })(),
    activeWildShapeFormId:
      typeof raw.activeWildShapeFormId === 'string' && raw.activeWildShapeFormId.trim()
        ? raw.activeWildShapeFormId.trim().slice(0, 120)
        : null,
    relentlessRageDc:
      typeof raw.relentlessRageDc === 'number' && Number.isFinite(raw.relentlessRageDc)
        ? Math.max(10, Math.min(50, Math.floor(raw.relentlessRageDc)))
        : 10,
    companions: syncedCompanions,
    familiar: syncedFamiliar,
    ...(sanitizedHomebrew ? { homebrew: sanitizedHomebrew } : {}),
  };
}
