import type { AbilityKey, Ruleset } from '../types/compendium';
import type {
  AlchemistElixirEntry,
  ArmorPresetId,
  AsiChoiceValue,
  CharacterClassEntry,
  CharacterRpNotes,
  CharacterState,
  CurrencyPouch,
  CustomItemDefinition,
  CustomResourceEntry,
  HpMethod,
  InventoryItemEntry,
  PortentDieEntry,
  SubclassTrackerState,
} from '../types/character';
import { generateCharacterId } from '../data/defaultCharacter';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type RawAny = Record<string, any>;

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
export function normalizeCharacterState(rawInput: unknown, fallbackId?: string): CharacterState {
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
      if (!v || typeof v !== 'object') continue;
      if (/^asi-lv-\d+$/.test(k)) {
        const lv = k.replace('asi-lv-', '');
        asiChoices[`asi-${startClassId}-lv-${lv}`] = v as AsiChoiceValue;
      } else {
        asiChoices[k] = v as AsiChoiceValue;
      }
    }
  }

  // 3. Base ability scores
  const rawAbilities: RawAny =
    raw.baseAbilities && typeof raw.baseAbilities === 'object' ? raw.baseAbilities : {};
  const baseAbilities: Record<AbilityKey, number> = {
    str: Number(rawAbilities.str) || DEFAULT_ABILITIES.str,
    dex: Number(rawAbilities.dex) || DEFAULT_ABILITIES.dex,
    con: Number(rawAbilities.con) || DEFAULT_ABILITIES.con,
    int: Number(rawAbilities.int) || DEFAULT_ABILITIES.int,
    wis: Number(rawAbilities.wis) || DEFAULT_ABILITIES.wis,
    cha: Number(rawAbilities.cha) || DEFAULT_ABILITIES.cha,
  };

  // 4. Inventory & Currency (migrating legacy armorId / hasShield if inventory absent)
  const legacyArmorId = (typeof raw.armorId === 'string' ? raw.armorId : 'none') as ArmorPresetId;
  const legacyHasShield = Boolean(raw.hasShield);

  let inventory: InventoryItemEntry[] = [];
  if (Array.isArray(raw.inventory)) {
    inventory = raw.inventory
      .filter((x): x is RawAny => Boolean(x && typeof x === 'object' && typeof x.itemId === 'string'))
      .map((x) => ({
        instanceId:
          typeof x.instanceId === 'string' && x.instanceId
            ? x.instanceId
            : generateCharacterId(),
        itemId: String(x.itemId),
        quantity: Math.max(1, Math.floor(Number(x.quantity) || 1)),
        equipped: Boolean(x.equipped),
        attuned: typeof x.attuned === 'boolean' ? x.attuned : undefined,
        isPactWeapon: Boolean(x.isPactWeapon) || undefined,
        isBondedWeapon: Boolean(x.isBondedWeapon) || undefined,
        isQuestItem: Boolean(x.isQuestItem) || undefined,
      }));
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
    cp: Math.max(0, Math.floor(Number(rawCurrency.cp) || 0)),
    sp: Math.max(0, Math.floor(Number(rawCurrency.sp) || 0)),
    ep: Math.max(0, Math.floor(Number(rawCurrency.ep) || 0)),
    gp: Math.max(0, Math.floor(Number(rawCurrency.gp) || 0)),
    pp: Math.max(0, Math.floor(Number(rawCurrency.pp) || 0)),
  };

  // 5. HP Method
  let hpMethod: HpMethod = 'average';
  if (raw.hpMethod === 'rolled' || raw.hpMethod === 'custom' || raw.hpMethod === 'average') {
    hpMethod = raw.hpMethod;
  }

  const hpRolls = Array.isArray(raw.hpRolls)
    ? raw.hpRolls.map((n: unknown) => Math.max(1, Math.floor(Number(n) || 1)))
    : [];

  const customBaseHp =
    typeof raw.customBaseHp === 'number' && !Number.isNaN(raw.customBaseHp)
      ? Math.max(1, Math.floor(raw.customBaseHp))
      : null;

  const customItems: CustomItemDefinition[] = Array.isArray(raw.customItems)
    ? raw.customItems.filter(
        (x): x is CustomItemDefinition =>
          Boolean(x && typeof x === 'object' && typeof x.id === 'string' && typeof x.name === 'string')
      )
    : [];

  const currentHp =
    typeof raw.currentHp === 'number' && !Number.isNaN(raw.currentHp)
      ? Math.max(0, Math.floor(raw.currentHp))
      : null;

  const tempHp =
    typeof raw.tempHp === 'number' && !Number.isNaN(raw.tempHp)
      ? Math.max(0, Math.floor(raw.tempHp))
      : 0;

  const expendedSpellSlots: Record<number, number> = {};
  if (raw.expendedSpellSlots && typeof raw.expendedSpellSlots === 'object') {
    for (const [k, v] of Object.entries(raw.expendedSpellSlots as RawAny)) {
      const lv = Number(k);
      const count = Math.max(0, Math.floor(Number(v) || 0));
      if (lv >= 1 && lv <= 9 && count > 0) expendedSpellSlots[lv] = count;
    }
  }

  const expendedPactSlots =
    typeof raw.expendedPactSlots === 'number' && !Number.isNaN(raw.expendedPactSlots)
      ? Math.max(0, Math.floor(raw.expendedPactSlots))
      : 0;

  const rawDeath: RawAny =
    raw.deathSaves && typeof raw.deathSaves === 'object' ? raw.deathSaves : {};
  const deathSaves = {
    successes: Math.max(0, Math.min(3, Math.floor(Number(rawDeath.successes) || 0))),
    failures: Math.max(0, Math.min(3, Math.floor(Number(rawDeath.failures) || 0))),
  };

  const conditions: string[] = Array.isArray(raw.conditions)
    ? [...new Set(raw.conditions.filter((c): c is string => typeof c === 'string' && c.trim().length > 0))]
    : [];

  const exhaustion =
    typeof raw.exhaustion === 'number' && !Number.isNaN(raw.exhaustion)
      ? Math.max(0, Math.min(6, Math.floor(raw.exhaustion)))
      : 0;

  const expendedResources: Record<string, number> = {};
  if (raw.expendedResources && typeof raw.expendedResources === 'object') {
    for (const [k, v] of Object.entries(raw.expendedResources as RawAny)) {
      const n = Math.max(0, Math.floor(Number(v) || 0));
      if (k && n > 0) expendedResources[k] = n;
    }
  }

  const expendedHitDice: Record<string, number> = {};
  if (raw.expendedHitDice && typeof raw.expendedHitDice === 'object') {
    for (const [k, v] of Object.entries(raw.expendedHitDice as RawAny)) {
      const n = Math.max(0, Math.floor(Number(v) || 0));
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

  const wizardSpellbook: string[] = Array.isArray(raw.wizardSpellbook)
    ? [...new Set(raw.wizardSpellbook.filter((s): s is string => typeof s === 'string' && s.length > 0))]
    : [];

  const customResources: CustomResourceEntry[] = Array.isArray(raw.customResources)
    ? raw.customResources
        .filter((x): x is RawAny => Boolean(x && typeof x === 'object' && typeof x.name === 'string'))
        .map((x) => {
          const max = Math.max(1, Math.floor(Number(x.max) || 1));
          const current = Math.max(0, Math.min(max, Math.floor(Number(x.current ?? max))));
          const recharge: CustomResourceEntry['recharge'] =
            x.recharge === 'short' || x.recharge === 'long' || x.recharge === 'none'
              ? x.recharge
              : 'long';
          return {
            id: typeof x.id === 'string' && x.id ? x.id : generateCharacterId(),
            name: String(x.name).trim() || 'Resource',
            max,
            current,
            recharge,
          };
        })
    : [];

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
    editorUsernames: (() => {
      const source = Array.isArray(raw.editorUsernames)
        ? raw.editorUsernames
        : Array.isArray(raw.editor_usernames)
          ? raw.editor_usernames
          : [];
      const ownerLower =
        typeof raw.ownerUsername === 'string' ? raw.ownerUsername.trim().toLowerCase() : '';
      const seen = new Set<string>();
      const out: string[] = [];
      for (const item of source) {
        if (typeof item !== 'string') continue;
        const cleaned = item.trim().replace(/^@+/, '').trim();
        if (!cleaned) continue;
        const lower = cleaned.toLowerCase();
        if (ownerLower && lower === ownerLower) continue;
        if (seen.has(lower)) continue;
        seen.add(lower);
        out.push(cleaned);
      }
      return out;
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
      if (Array.isArray(st.barbarianBear2024Resistances)) {
        out.barbarianBear2024Resistances = st.barbarianBear2024Resistances
          .filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
          .slice(0, 2);
      }
      if (st.zealotDamageType === 'Radiant' || st.zealotDamageType === 'Necrotic') {
        out.zealotDamageType = st.zealotDamageType;
      }
      if (
        st.giantElementType === 'Acid' ||
        st.giantElementType === 'Cold' ||
        st.giantElementType === 'Fire' ||
        st.giantElementType === 'Lightning' ||
        st.giantElementType === 'Thunder'
      ) {
        out.giantElementType = st.giantElementType;
      }
      if (
        typeof st.wildMagicSurgeRoll === 'number' &&
        st.wildMagicSurgeRoll >= 1 &&
        st.wildMagicSurgeRoll <= 8
      ) {
        out.wildMagicSurgeRoll = Math.floor(st.wildMagicSurgeRoll);
      } else if (st.wildMagicSurgeRoll === null) {
        out.wildMagicSurgeRoll = null;
      }
      if (
        st.beastFormWeapon === 'bite' ||
        st.beastFormWeapon === 'claws' ||
        st.beastFormWeapon === 'tail'
      ) {
        out.beastFormWeapon = st.beastFormWeapon;
      }
      if (
        st.stormHeraldAura === 'desert' ||
        st.stormHeraldAura === 'sea' ||
        st.stormHeraldAura === 'tundra'
      ) {
        out.stormHeraldAura = st.stormHeraldAura;
      }
      if (Array.isArray(st.alchemistElixirs)) {
        out.alchemistElixirs = st.alchemistElixirs
          .filter((e: RawAny) => Boolean(e && typeof e === 'object'))
          .slice(0, 12)
          .map((e: RawAny): AlchemistElixirEntry => ({
            id: typeof e.id === 'string' && e.id ? e.id : generateCharacterId(),
            roll: Math.max(1, Math.min(6, Math.floor(Number(e.roll) || 1))),
            used: Boolean(e.used),
          }));
      }
      if (st.armorerModel === 'guardian' || st.armorerModel === 'infiltrator') {
        out.armorerModel = st.armorerModel;
      }
      if (
        st.artilleristCannonMode === 'flamethrower' ||
        st.artilleristCannonMode === 'force-ballista' ||
        st.artilleristCannonMode === 'protector'
      ) {
        out.artilleristCannonMode = st.artilleristCannonMode;
      }
      if (
        typeof st.spiritsActiveTaleRoll === 'number' &&
        st.spiritsActiveTaleRoll >= 1 &&
        st.spiritsActiveTaleRoll <= 12
      ) {
        out.spiritsActiveTaleRoll = Math.floor(st.spiritsActiveTaleRoll);
      } else if (st.spiritsActiveTaleRoll === null) {
        out.spiritsActiveTaleRoll = null;
      }
      if (
        st.forgeBlessingMode === 'none' ||
        st.forgeBlessingMode === 'armor' ||
        st.forgeBlessingMode === 'weapon'
      ) {
        out.forgeBlessingMode = st.forgeBlessingMode;
      }
      if (typeof st.landDruidTerrain === 'string' && st.landDruidTerrain.trim()) {
        out.landDruidTerrain = st.landDruidTerrain.trim().toLowerCase();
      }
      if (
        st.shepherdTotem === 'bear' ||
        st.shepherdTotem === 'hawk' ||
        st.shepherdTotem === 'unicorn'
      ) {
        out.shepherdTotem = st.shepherdTotem;
      }
      if (
        st.nobleGeniesAuraElement === 'Acid' ||
        st.nobleGeniesAuraElement === 'Cold' ||
        st.nobleGeniesAuraElement === 'Fire' ||
        st.nobleGeniesAuraElement === 'Lightning' ||
        st.nobleGeniesAuraElement === 'Thunder'
      ) {
        out.nobleGeniesAuraElement = st.nobleGeniesAuraElement;
      }
      if (
        st.monkElementType === 'Acid' ||
        st.monkElementType === 'Cold' ||
        st.monkElementType === 'Fire' ||
        st.monkElementType === 'Lightning' ||
        st.monkElementType === 'Thunder'
      ) {
        out.monkElementType = st.monkElementType;
      }
      if (
        st.ascendantDragonElement === 'Bludgeoning' ||
        st.ascendantDragonElement === 'Acid' ||
        st.ascendantDragonElement === 'Cold' ||
        st.ascendantDragonElement === 'Fire' ||
        st.ascendantDragonElement === 'Lightning' ||
        st.ascendantDragonElement === 'Poison'
      ) {
        out.ascendantDragonElement = st.ascendantDragonElement;
      }
      if (
        st.swarmkeeperMode === 'damage' ||
        st.swarmkeeperMode === 'push' ||
        st.swarmkeeperMode === 'move'
      ) {
        out.swarmkeeperMode = st.swarmkeeperMode;
      }
      if (typeof st.phantomWhisperProficiency === 'string' && st.phantomWhisperProficiency.trim()) {
        out.phantomWhisperProficiency = st.phantomWhisperProficiency.trim();
      }
      if (
        st.scionAllegiance === 'bane' ||
        st.scionAllegiance === 'bhaal' ||
        st.scionAllegiance === 'myrkul'
      ) {
        out.scionAllegiance = st.scionAllegiance;
      }
      if (
        st.divineSoulAffinity === 'good' ||
        st.divineSoulAffinity === 'evil' ||
        st.divineSoulAffinity === 'law' ||
        st.divineSoulAffinity === 'chaos' ||
        st.divineSoulAffinity === 'neutral'
      ) {
        out.divineSoulAffinity = st.divineSoulAffinity;
      }
      if (st.lunarPhase === 'full' || st.lunarPhase === 'new' || st.lunarPhase === 'crescent') {
        out.lunarPhase = st.lunarPhase;
      }
      if (
        st.genieKind === 'dao' ||
        st.genieKind === 'djinni' ||
        st.genieKind === 'efreeti' ||
        st.genieKind === 'marid'
      ) {
        out.genieKind = st.genieKind;
      }
      if (
        st.transmutersStone === 'darkvision' ||
        st.transmutersStone === 'speed' ||
        st.transmutersStone === 'con-save' ||
        st.transmutersStone === 'acid' ||
        st.transmutersStone === 'cold' ||
        st.transmutersStone === 'fire' ||
        st.transmutersStone === 'lightning' ||
        st.transmutersStone === 'thunder'
      ) {
        out.transmutersStone = st.transmutersStone;
      }
      if (st.adjustDensityMode === 'halve' || st.adjustDensityMode === 'double') {
        out.adjustDensityMode = st.adjustDensityMode;
      }
      if (typeof st.moonBeastHpCurrent === 'number' && !Number.isNaN(st.moonBeastHpCurrent)) {
        out.moonBeastHpCurrent = Math.max(0, Math.floor(st.moonBeastHpCurrent));
      }
      if (typeof st.moonBeastHpMax === 'number' && !Number.isNaN(st.moonBeastHpMax)) {
        out.moonBeastHpMax = Math.max(1, Math.floor(st.moonBeastHpMax));
      }
      if (typeof st.moonBeastFormName === 'string') {
        out.moonBeastFormName = st.moonBeastFormName;
      }
      if (
        st.starryForm === 'archer' ||
        st.starryForm === 'chalice' ||
        st.starryForm === 'dragon' ||
        st.starryForm === null
      ) {
        out.starryForm = st.starryForm;
      }
      if (typeof st.companionHp === 'number' && !Number.isNaN(st.companionHp)) {
        out.companionHp = Math.max(0, Math.floor(st.companionHp));
      } else if (st.companionHp === null) {
        out.companionHp = null;
      }
      if (st.companionHpById && typeof st.companionHpById === 'object') {
        const hpMap: Record<string, number | null> = {};
        for (const [k, v] of Object.entries(st.companionHpById as RawAny)) {
          if (typeof v === 'number' && !Number.isNaN(v)) {
            hpMap[k] = Math.max(0, Math.floor(v));
          } else if (v === null) {
            hpMap[k] = null;
          }
        }
        out.companionHpById = hpMap;
      }
      if (
        st.beastMasterForm === 'land' ||
        st.beastMasterForm === 'sky' ||
        st.beastMasterForm === 'sea'
      ) {
        out.beastMasterForm = st.beastMasterForm;
      }
      if (
        st.drakeEssence === 'Acid' ||
        st.drakeEssence === 'Cold' ||
        st.drakeEssence === 'Fire' ||
        st.drakeEssence === 'Lightning' ||
        st.drakeEssence === 'Poison'
      ) {
        out.drakeEssence = st.drakeEssence;
      }
      if (st.sorcererBonusSpellSwaps && typeof st.sorcererBonusSpellSwaps === 'object') {
        const swaps: Record<string, string> = {};
        for (const [k, v] of Object.entries(st.sorcererBonusSpellSwaps as RawAny)) {
          if (typeof v === 'string' && v.trim()) {
            swaps[k.toLowerCase()] = v.trim();
          }
        }
        out.sorcererBonusSpellSwaps = swaps;
      }
      if (typeof st.arcaneWardHp === 'number' && !Number.isNaN(st.arcaneWardHp)) {
        out.arcaneWardHp = Math.max(0, Math.floor(st.arcaneWardHp));
      } else if (st.arcaneWardHp === null) {
        out.arcaneWardHp = null;
      }
      if (Array.isArray(st.portentDice)) {
        out.portentDice = st.portentDice.slice(0, 3).map((d: RawAny): PortentDieEntry => {
          const r =
            typeof d?.roll === 'number' && d.roll >= 1 && d.roll <= 20
              ? Math.floor(d.roll)
              : null;
          return { roll: r, used: Boolean(d?.used) };
        });
      }
      if (
        st.vestigeDomain === 'life' ||
        st.vestigeDomain === 'light' ||
        st.vestigeDomain === 'trickery' ||
        st.vestigeDomain === 'war'
      ) {
        out.vestigeDomain = st.vestigeDomain;
      }
      if (
        st.vestigeType === 'celestial' ||
        st.vestigeType === 'fiend' ||
        st.vestigeType === 'undead'
      ) {
        out.vestigeType = st.vestigeType;
      }
      return out;
    })(),
    choices: {
      selections,
      asiChoices,
      backgroundAbilityBonus: rawChoices.backgroundAbilityBonus,
      bonusFeatAbility:
        typeof rawChoices.bonusFeatAbility === 'string'
          ? (rawChoices.bonusFeatAbility as AbilityKey)
          : undefined,
    },
  };
}
