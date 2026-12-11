import type {
  AbilityKey,
  CasterProgression,
  CompendiumBackground,
  CompendiumClass,
  CompendiumData,
  CompendiumFeat,
  CompendiumFeature,
  CompendiumItem,
  CompendiumRace,
  CompendiumSpell,
  CompendiumSubclass,
  DefenseProfile,
  InnateSpellGrant,
  Ruleset,
  SkillKey,
  SpeciesSpeed,
  SpeciesSubOption,
} from '../types/compendium';
import { selectEntriesForRuleset } from '../data/sources';
import type {
  ActiveMechanicNote,
  ArmorProficiencyFlags,
  AsiChoiceValue,
  AvailableCombatBuff,
  BrutalStrikeRiderId,
  CharacterClassEntry,
  CharacterSheet,
  CharacterState,
  ComputedAbility,
  ComputedAttack,
  ComputedBrutalStrikeMeta,
  ComputedCantripBonus,
  ComputedClassAction,
  ComputedClassSpellcasting,
  ComputedClassSummary,
  ComputedRelentlessRageMeta,
  ComputedCompanionStatblock,
  ComputedHitDiePool,
  ComputedInnateSpell,
  ComputedInventoryItem,
  ComputedOnHitBonus,
  ComputedSavingThrow,
  ComputedSkill,
  ComputedSpeciesInfo,
  ComputedSpellEntry,
  ComputedSpellcasting,
  ComputedSubclassMeta,
  ConcentrationMeta,
  CustomItemDefinition,
  PortentDieEntry,
} from '../types/character';
import {
  ABILITY_LABELS,
  ABILITY_ORDER,
  ARMOR_PRESET_MAP,
  BARBARIAN_PRIMAL_KNOWLEDGE_SKILLS,
  SKILLS,
  WIZARD_SCHOLAR_SKILLS,
  WEAPON_MASTERY_DESCRIPTIONS,
  checkMulticlassPrerequisite,
  computeMulticlassSpellSlots,
  computeSpellSlotProgression,
  doesSubOptionReplaceBaseAbilities,
  formatSigned,
  formatToolProficiencyLabel,
  getAbilityModifier,
  getBackgroundToolChoiceSpecs,
  getClassToolChoiceSpecs,
  getEffectiveAsiLevels,
  getEffectiveExpertiseLevels,
  getFeatToolChoiceSpecs,
  getMonkMartialArtsDie,
  getProficiencyBonus,
  getStartingClassFixedToolProfs,
} from './constants';
import { computeClassResources, type MagicItemChargeResource } from './resources';
import { buildChoiceSlots, getWeaponMasteryCount, type ResolvedClassSlotMeta } from './choiceSlots';
import { findOverCapWizardSpellIds } from './spellCasting';
import {
  buildLanguageChoiceSlots,
  collectLanguageGrants,
  isPlaceholderLanguageString,
  normalizeLanguageName,
  sortAndDedupeLanguages,
} from '../rules/languages';
import { computeSpeciesActionsAndResources } from '../rules/speciesActions';
import {
  BARBARIAN_WILD_MAGIC_TABLE,
  DIVINE_SOUL_AFFINITIES,
  GENIE_KINDS,
  LAND_DRUID_SPELLS_2014,
  LAND_DRUID_SPELLS_2024,
  LAND_TERRAINS_2014,
  LAND_TERRAINS_2024,
  LUNAR_PHASES,
  SCION_DREAD_ALLEGIANCES,
  VESTIGE_COMPANION_TYPES,
  VESTIGE_DOMAINS,
  getBardicInspirationDie,
  getEffectiveSubclassUnlockLevel,
  getPaladinChannelDivinityActions,
  getSorcererBonusSwapRules,
  getWizardLevelUpSpellbookCap,
  getWizardSavant2024FreeSpellCount,
  getWizardSavantSchool,
  isSubclass2024,
  matchClassSubclass,
  type DivineSoulAffinityKey,
  type GenieKindKey,
  type LandTerrain2014,
  type LandTerrain2024,
  type LunarPhaseKey,
  type ScionAllegianceKey,
  type TransmutersStoneMode,
  type VestigeCompanionType,
  type VestigeDomainKey,
} from './subclassMechanics';
import {
  INVOCATION_SPELL_FALLBACKS,
  evaluateMechanicsOverlays,
  normalizeOverlayFeatureId,
} from './mechanicsOverlay';

interface ResolvedClassEntry {
  cls: CompendiumClass;
  subclass: CompendiumSubclass | null;
  level: number;
  isStarting: boolean;
}

interface UnifiedItemRecord extends CompendiumItem {
  isCustom?: boolean;
}

function slugifyId(input: string): string {
  return input
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function resolveSingleClass(
  classId: string,
  ruleset: '2014' | '2024',
  compendium: CompendiumData
): CompendiumClass {
  const editionClasses = compendium.classes.filter((c) => c.edition === ruleset);
  const exact = editionClasses.find((c) => c.id === classId);
  if (exact) return exact;

  const anyEditionExact = compendium.classes.find((c) => c.id === classId);
  if (anyEditionExact) {
    const sameName = editionClasses.find(
      (c) => c.name.toLowerCase() === anyEditionExact.name.toLowerCase()
    );
    if (sameName) return sameName;
  }

  return editionClasses[0] ?? compendium.classes[0];
}

function resolveSubclass(
  subclassId: string | null | undefined,
  level: number,
  cls: CompendiumClass,
  ruleset: '2014' | '2024'
): CompendiumSubclass | null {
  if (level < getEffectiveSubclassUnlockLevel(cls, ruleset) || !subclassId) return null;
  const exact = cls.subclasses.find((sc) => sc.id === subclassId);
  if (exact) return exact;

  const bySlug = cls.subclasses.find((sc) =>
    subclassId.includes(sc.shortName.toLowerCase().replace(/[^a-z0-9]+/g, '-'))
  );
  return bySlug ?? null;
}

function resolveSpeciesAndSubOption(
  state: CharacterState,
  compendium: CompendiumData
): { species: CompendiumRace | null; subOption: SpeciesSubOption | null } {
  if (!state.speciesId || compendium.races.length === 0) {
    return { species: null, subOption: null };
  }

  const editionRaces = selectEntriesForRuleset(compendium.races, state.ruleset);
  let species = editionRaces.find((r) => r.id === state.speciesId) ?? null;
  let subOption: SpeciesSubOption | null = null;

  if (!species) {
    for (const r of editionRaces) {
      const matchedSub = r.subOptions?.find((so) => so.id === state.speciesId);
      if (matchedSub) {
        species = r;
        subOption = matchedSub;
        break;
      }
    }
  }

  if (!species) {
    const anyRace =
      compendium.races.find((r) => r.id === state.speciesId) ??
      compendium.races.find((r) => r.subOptions?.some((so) => so.id === state.speciesId));
    if (anyRace) {
      species =
        editionRaces.find((r) => r.name.toLowerCase() === anyRace.name.toLowerCase()) ??
        editionRaces.find(
          (r) => r.baseRaceName.toLowerCase() === anyRace.baseRaceName.toLowerCase()
        ) ??
        null;
    }
  }

  if (!species) return { species: null, subOption: null };

  if (!subOption && species.subOptions && species.subOptions.length > 0 && state.speciesSubOptionId) {
    subOption =
      species.subOptions.find((so) => so.id === state.speciesSubOptionId) ??
      species.subOptions.find((so) =>
        state.speciesSubOptionId!.includes(slugifyId(so.name))
      ) ??
      null;
  }

  return { species, subOption };
}

function resolveBackground(
  state: CharacterState,
  compendium: CompendiumData
): CompendiumBackground | null {
  if (!state.backgroundId) return null;
  const editionBgs = selectEntriesForRuleset(compendium.backgrounds, state.ruleset);
  const exact = editionBgs.find((b) => b.id === state.backgroundId);
  if (exact) return exact;

  const anyExact = compendium.backgrounds.find((b) => b.id === state.backgroundId);
  if (anyExact) {
    const sameName = editionBgs.find(
      (b) => b.name.toLowerCase() === anyExact.name.toLowerCase()
    );
    if (sameName) return sameName;
  }

  return null;
}

function resolveClassEntries(
  state: CharacterState,
  compendium: CompendiumData
): ResolvedClassEntry[] {
  const rawEntries: CharacterClassEntry[] =
    Array.isArray(state.classes) && state.classes.length > 0
      ? state.classes
      : [{ classId: compendium.classes[0]?.id ?? 'fighter-xphb', subclassId: null, level: 1 }];

  const resolved: ResolvedClassEntry[] = [];
  const seenClassIndex = new Map<string, number>();
  let runningLevel = 0;

  for (let i = 0; i < rawEntries.length; i++) {
    const raw = rawEntries[i];
    const remainingBudget = 20 - runningLevel;
    if (remainingBudget <= 0) break;

    const level = Math.max(1, Math.min(remainingBudget, Math.floor(raw.level || 1)));
    const cls = resolveSingleClass(raw.classId, state.ruleset, compendium);
    const existingIdx = seenClassIndex.get(cls.id);

    if (existingIdx !== undefined) {
      // B12: Defensively merge duplicate class entries from legacy/corrupted saves
      const existing = resolved[existingIdx];
      const mergedLevel = existing.level + level;
      const mergedSubclass =
        existing.subclass ?? resolveSubclass(raw.subclassId, mergedLevel, cls, state.ruleset);
      resolved[existingIdx] = {
        ...existing,
        level: mergedLevel,
        subclass: mergedSubclass,
      };
      runningLevel += level;
      continue;
    }

    const subclass = resolveSubclass(raw.subclassId, level, cls, state.ruleset);
    seenClassIndex.set(cls.id, resolved.length);
    resolved.push({ cls, subclass, level, isStarting: resolved.length === 0 });
    runningLevel += level;
  }

  return resolved;
}

function computeSpellsLimit(
  cls: CompendiumClass,
  subclass: CompendiumSubclass | null,
  classLevel: number,
  spellMod: number,
  maxClassSpellLevel: number,
  ruleset: Ruleset
): number {
  if (maxClassSpellLevel === 0) return 0;

  if (cls.casterProgression === 'none' && subclass?.casterProgression === 'third') {
    const thirdTable = [0, 0, 3, 4, 4, 4, 5, 6, 6, 7, 8, 8, 9, 10, 10, 11, 11, 11, 12, 13];
    return thirdTable[Math.min(20, classLevel) - 1] ?? 0;
  }

  // 2014 prepared casters (Wizard, Cleric, Druid, Paladin, Artificer) compute prepared count
  // from classLevel + mod (or floor(classLevel/2) + mod for half-casters), even if 5etools data
  // also carried Wizard's spellbook learning array in `spellsKnownProgression`.
  if (cls.preparesSpells === 'full' || cls.preparesSpells === 'half') {
    const isHalfPrepared =
      cls.preparesSpells === 'half' ||
      cls.casterProgression === 'half' ||
      cls.casterProgression === 'artificer';
    return isHalfPrepared
      ? Math.max(1, Math.floor(classLevel / 2) + spellMod)
      : Math.max(1, classLevel + spellMod);
  }

  if (cls.spellsKnownProgression && cls.spellsKnownProgression.length >= classLevel) {
    let baseCount = cls.spellsKnownProgression[classLevel - 1] ?? 0;
    // R8: 2014 Bard's spellsKnownProgression already includes the Lv 10/14/18 Magical Secrets picks
    // (2/4/6), which are emitted as dedicated choice slots; subtract them here to prevent double-counting.
    // College of Lore's Lv 6 Additional Magical Secrets remains a bonus on top.
    if (cls.name.toLowerCase() === 'bard' && (cls.edition ?? ruleset) === '2014') {
      const msIncluded = classLevel >= 18 ? 6 : classLevel >= 14 ? 4 : classLevel >= 10 ? 2 : 0;
      baseCount = Math.max(0, baseCount - msIncluded);
    }
    return baseCount;
  }

  return Math.max(1, classLevel + spellMod);
}

function computeCantripsLimit(
  cls: CompendiumClass,
  subclass: CompendiumSubclass | null,
  classLevel: number
): number {
  if (cls.cantripProgression && cls.cantripProgression.length >= classLevel) {
    return cls.cantripProgression[classLevel - 1] ?? 0;
  }
  if (cls.casterProgression === 'none' && subclass?.casterProgression === 'third' && classLevel >= 3) {
    return classLevel >= 10 ? 3 : 2;
  }
  return 0;
}

function readSelection(
  selections: Record<string, string[]>,
  primaryKey: string,
  legacyKey?: string
): string[] {
  if (selections[primaryKey] !== undefined) return selections[primaryKey];
  if (legacyKey && selections[legacyKey] !== undefined) return selections[legacyKey];
  return [];
}

function readAsiChoice(
  asiChoices: Record<string, AsiChoiceValue>,
  primaryKey: string,
  legacyKey?: string
): AsiChoiceValue | undefined {
  if (asiChoices[primaryKey] !== undefined) return asiChoices[primaryKey];
  if (legacyKey && asiChoices[legacyKey] !== undefined) return asiChoices[legacyKey];
  return undefined;
}

function computeArmorProficiencies(
  rawArmorStrings: string[],
  activeFeatures: Array<CompendiumFeature & { className: string }>,
  overlayGrants: Partial<ArmorProficiencyFlags>
): ArmorProficiencyFlags {
  const flags: ArmorProficiencyFlags = {
    light: Boolean(overlayGrants.light),
    medium: Boolean(overlayGrants.medium),
    heavy: Boolean(overlayGrants.heavy),
    shield: Boolean(overlayGrants.shield),
  };

  for (const raw of rawArmorStrings) {
    const lower = raw.toLowerCase();
    if (lower.includes('light')) flags.light = true;
    if (lower.includes('medium')) flags.medium = true;
    if (lower.includes('heavy')) flags.heavy = true;
    if (lower.includes('shield')) flags.shield = true;
  }

  for (const feat of activeFeatures) {
    if (!feat.isSubclassFeature) continue;
    const text = feat.description.toLowerCase();
    if (/proficiency with[^.]*heavy armor|training with[^.]*heavy armor/i.test(text)) {
      flags.heavy = true;
    }
    if (/proficiency with[^.]*medium armor|training with[^.]*medium armor/i.test(text)) {
      flags.medium = true;
    }
    if (/proficiency with[^.]*light armor|training with[^.]*light armor/i.test(text)) {
      flags.light = true;
    }
    if (/proficiency with[^.]*shields?|training with[^.]*shields?/i.test(text)) {
      flags.shield = true;
    }
  }

  return flags;
}

function isWeaponProficient(item: UnifiedItemRecord, weaponProfStrings: string[]): boolean {
  const lowerProfs = weaponProfStrings.map((s) => s.toLowerCase());
  const itemName = item.name.toLowerCase();
  const propText = (item.properties ?? []).join(' ').toLowerCase();
  const isFinesse = propText.includes('finesse');
  const isLight = propText.includes('light');

  for (const p of lowerProfs) {
    if (item.weaponCategory === 'simple' && p.includes('simple')) return true;
    if (item.weaponCategory === 'martial' && p.includes('martial')) {
      // Handle 2024 conditional martial proficiencies (e.g., Rogue: Finesse or Light; Monk: Light)
      if (p.includes('that have') || p.includes('finesse') || p.includes('light')) {
        if (p.includes('finesse') && isFinesse) return true;
        if (p.includes('light') && isLight) return true;
        continue;
      }
      return true;
    }
    if (!p.includes('that have') && (p.includes(itemName) || itemName.includes(p.replace(/s$/, '')))) {
      return true;
    }
  }
  return false;
}

function customItemToUnified(def: CustomItemDefinition, ruleset: '2014' | '2024'): UnifiedItemRecord {
  const defaultMaxDex =
    def.maxDexBonus !== undefined
      ? def.maxDexBonus
      : def.armorCategory === 'heavy'
        ? 0
        : def.armorCategory === 'medium'
          ? 2
          : null;

  return {
    id: def.id,
    name: def.name,
    source: 'Custom',
    edition: ruleset,
    category: def.category,
    armorCategory: def.armorCategory,
    ac: def.category === 'shield' ? def.baseAc ?? 2 : def.baseAc,
    maxDexBonus: def.category === 'armor' ? defaultMaxDex : undefined,
    weaponCategory: def.weaponCategory ?? 'martial',
    weaponRangeType: def.weaponRangeType ?? 'melee',
    damage: def.damage,
    versatileDamage: def.versatileDamage,
    damageType: def.damageType ?? 'Slashing',
    properties: def.properties,
    mastery: def.mastery,
    masteryDescription: def.mastery ? WEAPON_MASTERY_DESCRIPTIONS[def.mastery] : undefined,
    range: def.range,
    weight: def.weight,
    description: def.description,
    isCustom: true,
    magicBonus: def.magicBonus,
    acBonus: def.acBonus,
    savingThrowBonus: def.savingThrowBonus,
    requiresAttunement: def.requiresAttunement,
  };
}

function summarizeItem(item: UnifiedItemRecord): string {
  const parts: string[] = [];

  if (item.category === 'armor') {
    const base = item.ac ?? 10;
    const cap =
      item.maxDexBonus === 0 ? '' : item.maxDexBonus === 2 ? ' + DEX (max 2)' : ' + DEX';
    const magic = item.magicBonus ? ` +${item.magicBonus}` : '';
    parts.push(`AC ${base}${magic}${cap}`);
    if (item.armorCategory) parts.push(item.armorCategory);
  } else if (item.category === 'shield') {
    const total = (item.ac ?? 2) + (item.magicBonus ?? 0);
    parts.push(`+${total} AC · Shield`);
  } else if (item.category === 'weapon') {
    const magic = item.magicBonus ? ` (+${item.magicBonus})` : '';
    const dmg = item.damage ? `${item.damage} ${item.damageType ?? ''}`.trim() : '';
    parts.push(`${dmg}${magic}`);
    if (item.properties?.length) parts.push(item.properties.join(', '));
  } else {
    if (item.acBonus) parts.push(`+${item.acBonus} AC`);
    if (item.savingThrowBonus) parts.push(`+${item.savingThrowBonus} Saves`);
    if (item.spellAttackBonus) parts.push(`+${item.spellAttackBonus} Spell Atk`);
    if (item.spellSaveDcBonus) parts.push(`+${item.spellSaveDcBonus} Spell DC`);
    if (parts.length === 0) parts.push(item.weight ? `${item.weight} lb` : 'Gear');
  }

  if (item.category !== 'gear') {
    if (item.acBonus) parts.push(`+${item.acBonus} AC`);
    if (item.savingThrowBonus) parts.push(`+${item.savingThrowBonus} Saves`);
    if (item.spellAttackBonus) parts.push(`+${item.spellAttackBonus} Spell Atk`);
    if (item.spellSaveDcBonus) parts.push(`+${item.spellSaveDcBonus} Spell DC`);
  }

  if (item.isMagic && item.rarity) {
    parts.push(item.rarity);
  }
  if (item.requiresAttunement) {
    parts.push('Attune');
  }

  return parts.join(' · ');
}

interface CompendiumIndexes {
  itemsById: Map<string, CompendiumItem>;
  spellsById: Map<string, CompendiumSpell>;
  spellsByEditionName: {
    '2014': Map<string, CompendiumSpell>;
    '2024': Map<string, CompendiumSpell>;
  };
  spellsByAnyName: Map<string, CompendiumSpell>;
}

const compendiumIndexCache = new WeakMap<CompendiumData, CompendiumIndexes>();

function getCompendiumIndexes(compendium: CompendiumData): CompendiumIndexes {
  const existing = compendiumIndexCache.get(compendium);
  if (existing) return existing;

  const itemsById = new Map<string, CompendiumItem>();
  for (const it of compendium.items) {
    itemsById.set(it.id, it);
  }

  const spellsById = new Map<string, CompendiumSpell>();
  const spellsBy2014 = new Map<string, CompendiumSpell>();
  const spellsBy2024 = new Map<string, CompendiumSpell>();
  const spellsByAnyName = new Map<string, CompendiumSpell>();

  for (const sp of compendium.spells) {
    spellsById.set(sp.id, sp);
    const lowerName = sp.name.toLowerCase();
    if (!spellsByAnyName.has(lowerName)) {
      spellsByAnyName.set(lowerName, sp);
    }
    if (sp.edition === '2014' && !spellsBy2014.has(lowerName)) {
      spellsBy2014.set(lowerName, sp);
    } else if (sp.edition === '2024' && !spellsBy2024.has(lowerName)) {
      spellsBy2024.set(lowerName, sp);
    }
  }

  const indexes: CompendiumIndexes = {
    itemsById,
    spellsById,
    spellsByEditionName: {
      '2014': spellsBy2014,
      '2024': spellsBy2024,
    },
    spellsByAnyName,
  };
  compendiumIndexCache.set(compendium, indexes);
  return indexes;
}

export function computeCharacterSheet(
  state: CharacterState,
  compendium: CompendiumData
): CharacterSheet {
  const compendiumIndexes = getCompendiumIndexes(compendium);
  const lookupSpellById = (id: string): CompendiumSpell | undefined =>
    compendiumIndexes.spellsById.get(id);
  const lookupSpellByName = (name: string): CompendiumSpell | undefined => {
    const lower = name.toLowerCase();
    return (
      compendiumIndexes.spellsByEditionName[state.ruleset].get(lower) ??
      compendiumIndexes.spellsByAnyName.get(lower)
    );
  };
  const resolvedClasses = resolveClassEntries(state, compendium);
  const startingClass = resolvedClasses[0];
  const totalLevel = resolvedClasses.reduce((sum, e) => sum + e.level, 0);
  const { species, subOption } = resolveSpeciesAndSubOption(state, compendium);
  const background = resolveBackground(state, compendium);
  const proficiencyBonus = getProficiencyBonus(totalLevel);

  const classLevels: Record<string, number> = {};
  for (const entry of resolvedClasses) {
    const key = entry.cls.name.toLowerCase();
    classLevels[key] = (classLevels[key] ?? 0) + entry.level;
  }

  // Merge Species + Sub-Option (honoring 5etools subrace overwrite metadata)
  const replacedTraitSet = new Set(
    (subOption?.replacesTraitNames ?? []).map((n) => n.trim().toLowerCase())
  );
  const baseSpeciesTraits = (species?.traits ?? []).filter(
    (t) => !replacedTraitSet.has(t.name.trim().toLowerCase())
  );
  const mergedSpeciesTraits = [...baseSpeciesTraits, ...(subOption?.traits ?? [])];
  const mergedSpeciesDarkvision =
    Math.max(species?.darkvision ?? 0, subOption?.darkvision ?? 0) || undefined;
  const mergedSpeciesSpeed: SpeciesSpeed = {
    walk: subOption?.speed?.walk ?? species?.speed.walk ?? 30,
    fly: subOption?.speed?.fly ?? species?.speed.fly,
    swim: subOption?.speed?.swim ?? species?.speed.swim,
    climb: subOption?.speed?.climb ?? species?.speed.climb,
  };

  // 1. Ability Score Bonuses
  const abilityBonuses: Record<AbilityKey, { total: number; sources: string[] }> = {
    str: { total: 0, sources: [] },
    dex: { total: 0, sources: [] },
    con: { total: 0, sources: [] },
    int: { total: 0, sources: [] },
    wis: { total: 0, sources: [] },
    cha: { total: 0, sources: [] },
  };

  if (state.ruleset === '2014' && species) {
    const subReplacesBaseAbilities = doesSubOptionReplaceBaseAbilities(species, subOption);
    if (species.abilityBonuses && !subReplacesBaseAbilities) {
      for (const ab of ABILITY_ORDER) {
        const inc = species.abilityBonuses[ab];
        // If sub-option explicitly specifies the same ability key (e.g. SCAG Tiefling variants),
        // let the sub-option override that key rather than double-adding.
        if (inc && inc !== 0 && !subOption?.abilityBonuses?.[ab]) {
          abilityBonuses[ab].total += inc;
          abilityBonuses[ab].sources.push(`${species.name} (${formatSigned(inc)})`);
        }
      }
    }
    if (subOption?.abilityBonuses) {
      for (const ab of ABILITY_ORDER) {
        const inc = subOption.abilityBonuses[ab];
        if (inc && inc !== 0) {
          abilityBonuses[ab].total += inc;
          abilityBonuses[ab].sources.push(`${subOption.name} (${formatSigned(inc)})`);
        }
      }
    }
    const activeChoice = subReplacesBaseAbilities
      ? subOption?.abilityChoice
      : subOption?.abilityChoice ?? species.abilityChoice;
    if (activeChoice) {
      const chosen = readSelection(state.choices.selections, 'species-ability')
        .filter((k): k is AbilityKey => activeChoice.from.includes(k as AbilityKey))
        .slice(0, activeChoice.count);
      for (const ab of chosen) {
        abilityBonuses[ab].total += activeChoice.amount;
        abilityBonuses[ab].sources.push(
          `${subOption?.name ?? species.name} (+${activeChoice.amount})`
        );
      }
    }
  }

  if (state.ruleset === '2024' && background && state.choices.backgroundAbilityBonus) {
    const bgChoice = state.choices.backgroundAbilityBonus;
    const allowed = new Set(background.abilityOptions ?? ABILITY_ORDER);

    if (bgChoice.mode === '+2/+1') {
      if (bgChoice.plusTwo && allowed.has(bgChoice.plusTwo)) {
        abilityBonuses[bgChoice.plusTwo].total += 2;
        abilityBonuses[bgChoice.plusTwo].sources.push(`${background.name} (+2)`);
      }
      if (
        bgChoice.plusOne &&
        bgChoice.plusOne !== bgChoice.plusTwo &&
        allowed.has(bgChoice.plusOne)
      ) {
        abilityBonuses[bgChoice.plusOne].total += 1;
        abilityBonuses[bgChoice.plusOne].sources.push(`${background.name} (+1)`);
      }
    } else if (bgChoice.mode === '+1/+1/+1' && Array.isArray(bgChoice.threeOnes)) {
      const unique = [...new Set(bgChoice.threeOnes)].filter((ab) => allowed.has(ab)).slice(0, 3);
      for (const ab of unique) {
        abilityBonuses[ab].total += 1;
        abilityBonuses[ab].sources.push(`${background.name} (+1)`);
      }
    }
  }

  const activeFeats: CompendiumFeat[] = [];
  const resilientSaves = new Set<AbilityKey>();

  if (state.ruleset === '2024' && background?.originFeat) {
    const rawOriginFeat = background.originFeat.trim().toLowerCase();
    const baseOriginFeat = rawOriginFeat.split(';')[0].trim();
    const originFeat =
      compendium.feats.find(
        (f) => f.edition === '2024' && f.name.toLowerCase() === rawOriginFeat
      ) ??
      compendium.feats.find(
        (f) => f.edition === '2024' && f.name.toLowerCase() === baseOriginFeat
      );
    if (originFeat) activeFeats.push(originFeat);
  } else if (state.ruleset === '2024' && background?.originFeatCategory) {
    const chosenOriginFeatId = readSelection(state.choices.selections, 'background-origin-feat')[0];
    if (chosenOriginFeatId) {
      const catUpper = background.originFeatCategory.trim().toUpperCase();
      const chosenFeat =
        compendium.feats.find(
          (f) => f.id === chosenOriginFeatId && f.category?.toUpperCase() === catUpper
        ) ?? compendium.feats.find((f) => f.id === chosenOriginFeatId);
      if (chosenFeat) activeFeats.push(chosenFeat);
    }
  }

  // Species Bonus Feat (2024 Human Versatile Origin Feat, 2014 Variant Human Level 1 Feat)
  const speciesBonusFeatMode = subOption?.bonusFeat ?? species?.bonusFeat;
  if (speciesBonusFeatMode) {
    const chosenId = readSelection(state.choices.selections, 'species-bonus-feat')[0];
    if (chosenId) {
      const bonusFeat =
        compendium.feats.find((f) => f.id === chosenId && f.edition === state.ruleset) ??
        compendium.feats.find((f) => f.id === chosenId);
      if (bonusFeat) {
        activeFeats.push(bonusFeat);
        for (const abSpec of bonusFeat.abilityBonuses ?? []) {
          if (abSpec.fixed) {
            for (const [ab, amt] of Object.entries(abSpec.fixed)) {
              const key = ab as AbilityKey;
              if (amt) {
                abilityBonuses[key].total += amt;
                abilityBonuses[key].sources.push(`${bonusFeat.name} (+${amt})`);
              }
            }
          }
          if (abSpec.choose) {
            const chosenAb =
              state.choices.bonusFeatAbility &&
              abSpec.choose.from.includes(state.choices.bonusFeatAbility)
                ? state.choices.bonusFeatAbility
                : abSpec.choose.from[0];
            if (chosenAb) {
              abilityBonuses[chosenAb].total += abSpec.choose.amount;
              abilityBonuses[chosenAb].sources.push(
                `${bonusFeat.name} (+${abSpec.choose.amount})`
              );
              if (normalizeOverlayFeatureId(bonusFeat.id) === 'resilient') {
                resilientSaves.add(chosenAb);
              }
            }
          }
        }
      }
    }
  }

  const epicBoonCap30Abilities = new Set<AbilityKey>();

  for (const entry of resolvedClasses) {
    for (const asiLevel of getEffectiveAsiLevels(entry.cls, state.ruleset)) {
      if (entry.level < asiLevel) continue;
      const primaryKey = `asi-${entry.cls.id}-lv-${asiLevel}`;
      const legacyKey = entry.isStarting ? `asi-lv-${asiLevel}` : undefined;
      const choice = readAsiChoice(state.choices.asiChoices, primaryKey, legacyKey);
      if (!choice) continue;

      if (choice.mode === 'asi' && choice.asiIncreases) {
        let spent = 0;
        for (const ab of ABILITY_ORDER) {
          const inc = Math.max(0, Math.min(2, Number(choice.asiIncreases[ab] ?? 0)));
          if (inc > 0 && spent + inc <= 2) {
            abilityBonuses[ab].total += inc;
            abilityBonuses[ab].sources.push(`${entry.cls.name} ASI Lv ${asiLevel} (+${inc})`);
            spent += inc;
          }
        }
      } else if (choice.mode === 'feat' && choice.featId) {
        const feat =
          compendium.feats.find((f) => f.id === choice.featId && f.edition === state.ruleset) ??
          compendium.feats.find((f) => f.id === choice.featId);
        if (feat) {
          const isEpicBoon = feat.category === 'EB';
          // Epic Boons require Level 19+; ignore illegally selected EB on lower-level slots
          if (isEpicBoon && asiLevel < 19 && totalLevel < 19) continue;
          activeFeats.push(feat);
          for (const abSpec of feat.abilityBonuses ?? []) {
            if (abSpec.fixed) {
              for (const [ab, amt] of Object.entries(abSpec.fixed)) {
                const key = ab as AbilityKey;
                if (amt) {
                  abilityBonuses[key].total += amt;
                  abilityBonuses[key].sources.push(`${feat.name} (+${amt})`);
                  if (isEpicBoon && state.ruleset === '2024') {
                    epicBoonCap30Abilities.add(key);
                  }
                }
              }
            }
            if (abSpec.choose && choice.featAbilityBonus) {
              if (abSpec.choose.from.includes(choice.featAbilityBonus)) {
                abilityBonuses[choice.featAbilityBonus].total += abSpec.choose.amount;
                abilityBonuses[choice.featAbilityBonus].sources.push(
                  `${feat.name} (+${abSpec.choose.amount})`
                );
                if (isEpicBoon && state.ruleset === '2024') {
                  epicBoonCap30Abilities.add(choice.featAbilityBonus);
                }
              }
            }
          }
          if (normalizeOverlayFeatureId(feat.id) === 'resilient' && choice.featAbilityBonus) {
            resilientSaves.add(choice.featAbilityBonus);
          }
        }
      }
    }
  }

  // Build Unified Item Lookup early via cached O(1) compendium index + optional custom item overlay
  const customItemMap =
    state.customItems && state.customItems.length > 0
      ? new Map<string, UnifiedItemRecord>(
          state.customItems.map((custom) => [custom.id, customItemToUnified(custom, state.ruleset)])
        )
      : null;
  const lookupItemById = (itemId: string): UnifiedItemRecord | undefined =>
    customItemMap?.get(itemId) ?? compendiumIndexes.itemsById.get(itemId);

  const resolvedInventoryEntries = (state.inventory ?? [])
    .map((entry) => ({ entry, item: lookupItemById(entry.itemId) ?? null }))
    .filter((x): x is { entry: typeof x.entry; item: UnifiedItemRecord } => x.item !== null);

  const isItemEffectivelyAttuned = (
    entry: CharacterState['inventory'][number],
    item: UnifiedItemRecord
  ): boolean => {
    if (!item.requiresAttunement) return true;
    // R10: Standardize both magic and custom items to explicit `entry.attuned === true`
    return entry.attuned === true;
  };

  // Barbarian Lv 20 Primal Champion (+4 STR & +4 CON; cap 24 in 2014, cap 25 in 2024)
  const barbClassEntry = resolvedClasses.find((e) => e.cls.name.toLowerCase() === 'barbarian') ?? null;
  const barbarianIs2024 = barbClassEntry
    ? barbClassEntry.cls.edition
      ? barbClassEntry.cls.edition === '2024'
      : state.ruleset === '2024'
    : state.ruleset === '2024';
  const hasPrimalChampion = (classLevels['barbarian'] ?? 0) >= 20;
  if (hasPrimalChampion) {
    abilityBonuses.str.total += 4;
    abilityBonuses.str.sources.push('Primal Champion (+4)');
    abilityBonuses.con.total += 4;
    abilityBonuses.con.sources.push('Primal Champion (+4)');
  }

  // 2024 Monk Lv 20 Body and Mind (+4 DEX & +4 WIS, cap 25)
  const monkClassEntry = resolvedClasses.find((e) => e.cls.name.toLowerCase() === 'monk') ?? null;
  const monkIs2024 = monkClassEntry
    ? monkClassEntry.cls.edition
      ? monkClassEntry.cls.edition === '2024'
      : state.ruleset === '2024'
    : state.ruleset === '2024';
  const hasBodyAndMind = monkIs2024 && (classLevels['monk'] ?? 0) >= 20;
  if (hasBodyAndMind) {
    abilityBonuses.dex.total += 4;
    abilityBonuses.dex.sources.push('Body and Mind (+4)');
    abilityBonuses.wis.total += 4;
    abilityBonuses.wis.sources.push('Body and Mind (+4)');
  }

  // Collect highest ability override from equipped (+ attuned if required) magic items
  const magicAbilityOverrides: Partial<Record<AbilityKey, { value: number; itemName: string }>> = {};
  for (const { entry, item } of resolvedInventoryEntries) {
    if (!entry.equipped || !isItemEffectivelyAttuned(entry, item)) continue;
    if (!item.abilityOverrides) continue;
    for (const [ab, val] of Object.entries(item.abilityOverrides)) {
      const key = ab as AbilityKey;
      if (typeof val === 'number' && val > (magicAbilityOverrides[key]?.value ?? 0)) {
        magicAbilityOverrides[key] = { value: val, itemName: item.name };
      }
    }
  }

  const abilities = {} as Record<AbilityKey, ComputedAbility>;
  const naturalAbilities = {} as Record<AbilityKey, ComputedAbility>;
  for (const key of ABILITY_ORDER) {
    const rawBase = state.baseAbilities[key];
    const base = Math.max(
      1,
      Math.min(30, Math.floor(typeof rawBase === 'number' && Number.isFinite(rawBase) ? rawBase : 10))
    );
    const bonus = abilityBonuses[key].total;
    let cap = 20;
    if (hasPrimalChampion && (key === 'str' || key === 'con')) {
      cap = Math.max(cap, barbarianIs2024 ? 25 : 24);
    }
    if (hasBodyAndMind && (key === 'dex' || key === 'wis')) {
      cap = Math.max(cap, 25);
    }
    if (epicBoonCap30Abilities.has(key)) cap = Math.max(cap, 30);

    const naturalTotal = Math.min(cap, base + bonus);
    const naturalSources = [...abilityBonuses[key].sources];
    naturalAbilities[key] = {
      key,
      label: ABILITY_LABELS[key],
      base,
      bonus: naturalTotal - base,
      total: naturalTotal,
      modifier: getAbilityModifier(naturalTotal),
      sources: naturalSources,
    };

    let total = naturalTotal;
    const sources = [...naturalSources];

    const itemOverride = magicAbilityOverrides[key];
    if (itemOverride && itemOverride.value > total) {
      total = Math.min(30, itemOverride.value);
      sources.push(`${itemOverride.itemName} (Sets ${key.toUpperCase()} to ${total})`);
    }

    abilities[key] = {
      key,
      label: ABILITY_LABELS[key],
      base,
      bonus: total - base,
      total,
      naturalTotal,
      cap,
      modifier: getAbilityModifier(total),
      sources,
    };
  }

  // 2. Active Class & Subclass Features
  // Filter generic base-class placeholders ("Subclass Feature", "[Class] Subclass", "Martial Archetype",
  // "Ability Score Improvement", etc.) while preserving all real subclass features.
  const isRedundantBaseClassPlaceholder = (f: CompendiumFeature): boolean => {
    if (f.isSubclassFeature) return true;
    const lower = f.name.trim().toLowerCase();
    if (lower === 'ability score improvement') return true;
    if (lower === 'subclass feature' || /\bsubclass\b$/i.test(lower)) return true;
    return false;
  };

  const activeFeatures: Array<CompendiumFeature & { className: string }> = [];
  for (const entry of resolvedClasses) {
    for (const f of entry.cls.features) {
      if (f.level <= entry.level && !isRedundantBaseClassPlaceholder(f)) {
        activeFeatures.push({ ...f, className: entry.cls.name });
      }
    }
    if (
      entry.subclass &&
      entry.level >= getEffectiveSubclassUnlockLevel(entry.cls, state.ruleset)
    ) {
      for (const f of entry.subclass.features) {
        if (f.level <= entry.level) {
          activeFeatures.push({
            ...f,
            className: `${entry.cls.name} (${entry.subclass.shortName})`,
          });
        }
      }
    }
  }
  activeFeatures.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));

  // 3. Active Fighting Styles & Optional Features (Invocations, Metamagic, Maneuvers, Runes, Arcane Shots)
  const activeFightingStyles: Array<{ id: string; name: string; description: string }> = [];
  const activeOptionalFeatures: Array<{
    id: string;
    name: string;
    source: string;
    description: string;
    costLabel?: string;
    categoryLabel?: string;
    innateSpells?: InnateSpellGrant[];
  }> = [];

  const pushOptFeature = (id: string, categoryLabel: string) => {
    const opt = compendium.optionalFeatures.find((o) => o.id === id);
    if (opt) {
      activeOptionalFeatures.push({
        id: opt.id,
        name: opt.name,
        source: opt.source,
        description: opt.description,
        costLabel: opt.costLabel,
        categoryLabel,
        innateSpells: opt.innateSpells,
      });
    }
  };

  let hasWeaponBond = false;
  let hasCleric2024 = false;
  let hasDruid2024 = false;

  for (const entry of resolvedClasses) {
    const clsLower = entry.cls.name.toLowerCase();
    const subLower = (entry.subclass?.shortName ?? entry.subclass?.name ?? '').toLowerCase();

    if (clsLower === 'cleric' && state.ruleset === '2024') {
      hasCleric2024 = true;
    }
    if (clsLower === 'druid' && state.ruleset === '2024') {
      hasDruid2024 = true;
    }

    for (const fsLevel of entry.cls.fightingStyleLevels) {
      if (entry.level < fsLevel) continue;
      const selectedIds = readSelection(
        state.choices.selections,
        `fighting-style-${entry.cls.id}-lv-${fsLevel}`,
        entry.isStarting ? `fighting-style-lv-${fsLevel}` : undefined
      );
      for (const id of selectedIds.slice(0, 1)) {
        const opt =
          compendium.optionalFeatures.find((o) => o.id === id) ??
          compendium.feats.find(
            (f) => f.id === id && (f.category === 'FS' || f.category?.startsWith('FS:'))
          );
        if (opt) {
          activeFightingStyles.push({ id: opt.id, name: opt.name, description: opt.description });
        }
      }
    }

    // Bard College of Swords Fighting Style (Lv 3+)
    if (
      clsLower === 'bard' &&
      entry.subclass &&
      entry.level >= getEffectiveSubclassUnlockLevel(entry.cls, state.ruleset) &&
      (entry.subclass.shortName ?? entry.subclass.name).toLowerCase().includes('swords')
    ) {
      const swordsFsIds = readSelection(
        state.choices.selections,
        `fighting-style-${entry.cls.id}-swords`
      );
      for (const id of swordsFsIds.slice(0, 1)) {
        const opt =
          compendium.optionalFeatures.find((o) => o.id === id) ??
          compendium.feats.find(
            (f) => f.id === id && (f.category === 'FS' || f.category?.startsWith('FS:'))
          );
        if (opt) {
          activeFightingStyles.push({ id: opt.id, name: opt.name, description: opt.description });
        }
      }
    }

    if (clsLower === 'warlock') {
      const invIds = readSelection(
        state.choices.selections,
        `eldritch-invocations-${entry.cls.id}`,
        entry.isStarting ? 'eldritch-invocations' : undefined
      );
      for (const id of invIds) pushOptFeature(id, 'Invocation');

      if (state.ruleset === '2014' && entry.level >= 3) {
        const boonIds = readSelection(state.choices.selections, `pact-boon-${entry.cls.id}`);
        for (const id of boonIds.slice(0, 1)) pushOptFeature(id, 'Pact Boon');
      }
    }

    if (clsLower === 'sorcerer') {
      const mmIds = readSelection(state.choices.selections, `metamagic-${entry.cls.id}`);
      for (const id of mmIds) pushOptFeature(id, 'Metamagic');
    }

    if (clsLower === 'artificer' && entry.level >= 2) {
      const infIds = readSelection(
        state.choices.selections,
        `artificer-infusions-${entry.cls.id}`
      );
      for (const id of infIds) pushOptFeature(id, 'Infusion');
    }

    if (clsLower === 'monk' && entry.subclass && entry.level >= 3 && subLower.includes('four elements')) {
      const edIds = readSelection(
        state.choices.selections,
        `elemental-disciplines-${entry.cls.id}`
      );
      for (const id of edIds) pushOptFeature(id, 'Elemental Discipline');
    }

    if (clsLower === 'fighter' && entry.subclass && entry.level >= 3) {
      if (subLower.includes('eldritch knight')) {
        hasWeaponBond = true;
      }
      if (subLower.includes('battle master')) {
        for (const id of readSelection(state.choices.selections, `maneuvers-${entry.cls.id}`)) {
          pushOptFeature(id, 'Maneuver');
        }
      }
      if (subLower.includes('rune knight')) {
        for (const id of readSelection(state.choices.selections, `runes-${entry.cls.id}`)) {
          pushOptFeature(id, 'Rune');
        }
      }
      if (subLower.includes('arcane archer')) {
        for (const id of readSelection(state.choices.selections, `arcane-shots-${entry.cls.id}`)) {
          pushOptFeature(id, 'Arcane Shot');
        }
      }
    }
  }

  const clericDivineOrder = hasCleric2024
    ? readSelection(state.choices.selections, 'cleric-divine-order')[0] ?? null
    : null;
  const druidPrimalOrder = hasDruid2024
    ? readSelection(state.choices.selections, 'druid-primal-order')[0] ?? null
    : null;

  const normalizedOptIds = new Set(
    activeOptionalFeatures.map((o) => normalizeOverlayFeatureId(o.id || o.name))
  );
  const hasPactOfTheBlade = normalizedOptIds.has('pact-of-the-blade');

  // Lessons of the First Ones -> Origin Feat
  if (normalizedOptIds.has('lessons-of-the-first-ones')) {
    const lessonsFeatId = readSelection(state.choices.selections, 'lessons-origin-feat')[0];
    if (lessonsFeatId) {
      const lessonsFeat =
        compendium.feats.find((f) => f.id === lessonsFeatId && f.edition === state.ruleset) ??
        compendium.feats.find((f) => f.id === lessonsFeatId);
      if (lessonsFeat) {
        activeFeats.push(lessonsFeat);
      }
    }
  }

  // 4. Equipped Armor & Shield Resolution
  const equippedArmorEntry =
    resolvedInventoryEntries.find((x) => x.entry.equipped && x.item.category === 'armor') ?? null;
  const equippedShieldEntry =
    resolvedInventoryEntries.find((x) => x.entry.equipped && x.item.category === 'shield') ?? null;

  const equippedArmorItem = equippedArmorEntry?.item ?? null;
  const equippedShieldItem = equippedShieldEntry?.item ?? null;

  const useLegacyArmor = resolvedInventoryEntries.length === 0;
  const legacyPreset = ARMOR_PRESET_MAP[state.armorId] ?? ARMOR_PRESET_MAP.none;

  const effectiveArmorCategory: 'none' | 'light' | 'medium' | 'heavy' = equippedArmorItem
    ? ((equippedArmorItem.armorCategory as 'light' | 'medium' | 'heavy') ?? 'light')
    : useLegacyArmor
      ? legacyPreset.category
      : 'none';

  const effectiveHasShield = equippedShieldItem
    ? true
    : useLegacyArmor
      ? state.hasShield
      : false;

  const equippedShieldMagicBonus =
    equippedShieldEntry &&
    equippedShieldItem &&
    isItemEffectivelyAttuned(equippedShieldEntry.entry, equippedShieldItem)
      ? equippedShieldItem.magicBonus ?? 0
      : 0;

  const shieldBonus = equippedShieldItem
    ? (equippedShieldItem.ac ?? 2) + equippedShieldMagicBonus
    : 2;

  // 5. Evaluate Mechanics Overlays (match by BOTH id and normalized name for maximum reliability)
  const overlayIds = [
    ...activeFeatures.flatMap((f) => [f.id, f.name]),
    ...activeFeats.flatMap((f) => [f.id, f.name]),
    ...activeFightingStyles.flatMap((f) => [f.id, f.name]),
    ...activeOptionalFeatures.flatMap((f) => [f.id, f.name]),
    ...mergedSpeciesTraits.map((t) => slugifyId(t.name)),
  ];

  const firstUnarmoredEntry = resolvedClasses.find(
    (e) =>
      e.cls.name.toLowerCase() === 'barbarian' || e.cls.name.toLowerCase() === 'monk'
  );
  const firstUnarmoredDefenseClass = firstUnarmoredEntry
    ? (firstUnarmoredEntry.cls.name.toLowerCase() as 'barbarian' | 'monk')
    : null;

  const findUnlockedSubclass = (classNameLower: string, pattern: RegExp) =>
    resolvedClasses.find(
      (e) =>
        e.level >= getEffectiveSubclassUnlockLevel(e.cls, state.ruleset) &&
        matchClassSubclass(e.cls, e.subclass, classNameLower, pattern)
    ) ?? null;

  const championEntry = findUnlockedSubclass('fighter', /champion/);
  const championIs2024 = isSubclass2024(championEntry?.subclass, state.ruleset);
  const draconicSorcEntry = findUnlockedSubclass('sorcerer', /draconic/);
  const draconicIs2024 = isSubclass2024(draconicSorcEntry?.subclass, state.ruleset);
  const warlockClassEntry = resolvedClasses.find((e) => e.cls.name.toLowerCase() === 'warlock') ?? null;
  const warlockIs2024 = warlockClassEntry
    ? warlockClassEntry.cls.edition
      ? warlockClassEntry.cls.edition === '2024'
      : state.ruleset === '2024'
    : state.ruleset === '2024';
  const sorcererClassEntry = resolvedClasses.find((e) => e.cls.name.toLowerCase() === 'sorcerer') ?? null;
  const sorcererIs2024 = sorcererClassEntry
    ? sorcererClassEntry.cls.edition
      ? sorcererClassEntry.cls.edition === '2024'
      : state.ruleset === '2024'
    : state.ruleset === '2024';

  const overlays = evaluateMechanicsOverlays(overlayIds, {
    ruleset: state.ruleset,
    totalLevel,
    classLevels,
    firstUnarmoredDefenseClass,
    speciesTraits: mergedSpeciesTraits,
    championIs2024: championEntry ? championIs2024 : undefined,
    warlockIs2024: warlockClassEntry ? warlockIs2024 : undefined,
    draconicIs2024: draconicSorcEntry ? draconicIs2024 : undefined,
    proficiencyBonus,
    abilities,
    armorCategory: effectiveArmorCategory,
    hasShield: effectiveHasShield,
  });

  // Collect equipped (+ attuned if required) magic & custom item bonuses and track attunement limit
  const artificerLevel = classLevels['artificer'] ?? 0;
  const attunementLimit =
    artificerLevel >= 18 ? 6 : artificerLevel >= 14 ? 5 : artificerLevel >= 10 ? 4 : 3;
  let attunedCount = 0;

  const customAcBonuses: Array<{ bonus: number; label: string }> = [];
  const customSaveBonuses: Array<{ bonus: number; label: string }> = [];
  const itemSpellAttackBonuses: Array<{ bonus: number; label: string }> = [];
  const itemSpellSaveDcBonuses: Array<{ bonus: number; label: string }> = [];
  const magicChargeResources: MagicItemChargeResource[] = [];
  const itemSpellGrants: Array<InnateSpellGrant & { sourceLabel: string }> = [];
  const customMechanicNotes: ActiveMechanicNote[] = [];

  // R10: Validate magic item attunement requirements (Artificer Lv 14 Magic Item Savant bypasses all requirements)
  const characterClassNamesLower = new Set(resolvedClasses.map((e) => e.cls.name.toLowerCase()));
  const characterHasSpellcastingFeature = resolvedClasses.some((e) => {
    if (e.cls.casterProgression !== 'none') return true;
    if (e.subclass?.casterProgression && e.subclass.casterProgression !== 'none') return true;
    return false;
  });
  const speciesNameLower = `${species?.name ?? ''} ${species?.baseRaceName ?? ''} ${subOption?.name ?? ''}`.toLowerCase();
  const isArtificerMagicItemSavant = artificerLevel >= 14;

  const KNOWN_ATTUNEMENT_CLASSES = [
    'artificer',
    'barbarian',
    'bard',
    'cleric',
    'druid',
    'fighter',
    'monk',
    'paladin',
    'ranger',
    'rogue',
    'sorcerer',
    'warlock',
    'wizard',
  ];
  const KNOWN_ATTUNEMENT_SPECIES = [
    'dwarf',
    'elf',
    'gnome',
    'halfling',
    'human',
    'dragonborn',
    'tiefling',
    'goliath',
    'half-orc',
    'half-elf',
    'orc',
    'warforged',
    'genasi',
    'aasimar',
    'goblin',
  ];

  const getAttunementWarning = (requirement?: string): string | undefined => {
    if (!requirement || isArtificerMagicItemSavant) return undefined;
    const reqLower = requirement.toLowerCase();
    const checks: boolean[] = [];

    if (/\bspellcaster\b/.test(reqLower)) {
      checks.push(characterHasSpellcastingFeature);
    }

    const reqClasses = KNOWN_ATTUNEMENT_CLASSES.filter((c) =>
      new RegExp(`\\b${c}\\b`).test(reqLower)
    );
    if (reqClasses.length > 0) {
      checks.push(reqClasses.some((c) => characterClassNamesLower.has(c)));
    }

    const reqSpecies = KNOWN_ATTUNEMENT_SPECIES.filter((s) =>
      new RegExp(`\\b${s}\\b`).test(reqLower)
    );
    if (reqSpecies.length > 0) {
      checks.push(reqSpecies.some((s) => speciesNameLower.includes(s)));
    }

    if (checks.length > 0 && !checks.some(Boolean)) {
      const cleanReq = requirement.trim().replace(/^requires attunement\s*/i, '');
      return `Requires attunement ${cleanReq}`;
    }
    return undefined;
  };

  for (const { entry, item } of resolvedInventoryEntries) {
    if (item.requiresAttunement && entry.attuned === true) {
      attunedCount += 1;
      const attuneWarn = getAttunementWarning(item.attunementRequirement);
      if (attuneWarn) {
        customMechanicNotes.push({
          featureId: `item-attune-warn-${entry.instanceId}`,
          label: `${item.name} (Attunement Warning)`,
          effect: `${attuneWarn} — prerequisites not met by current build`,
        });
      }
    }

    if (!entry.equipped) continue;
    if (!isItemEffectivelyAttuned(entry, item)) continue;

    if (item.charges && item.charges > 0) {
      magicChargeResources.push({
        id: `item-charges-${entry.instanceId}`,
        name: item.name,
        charges: item.charges,
        rechargeNote: item.rechargeNote,
      });
    }
    if (item.attachedSpells && item.attachedSpells.length > 0) {
      for (const sp of item.attachedSpells) {
        itemSpellGrants.push({
          spellName: sp.spellName,
          unlockLevel: 1,
          usage: sp.usage,
          sourceLabel: item.name,
        });
      }
    }

    if (item.acBonus && item.acBonus !== 0) {
      const isBracersOfDefense = item.name.toLowerCase().includes('bracers of defense');
      if (!isBracersOfDefense || (effectiveArmorCategory === 'none' && !effectiveHasShield)) {
        customAcBonuses.push({ bonus: item.acBonus, label: item.name });
        customMechanicNotes.push({
          featureId: `item-ac-${item.id}`,
          label: item.name,
          effect: `${formatSigned(item.acBonus)} AC while equipped`,
        });
      }
    }
    if (item.savingThrowBonus && item.savingThrowBonus !== 0) {
      customSaveBonuses.push({ bonus: item.savingThrowBonus, label: item.name });
      customMechanicNotes.push({
        featureId: `item-save-${item.id}`,
        label: item.name,
        effect: `${formatSigned(item.savingThrowBonus)} to all saving throws while equipped`,
      });
    }
    if (item.spellAttackBonus && item.spellAttackBonus !== 0) {
      itemSpellAttackBonuses.push({ bonus: item.spellAttackBonus, label: item.name });
      customMechanicNotes.push({
        featureId: `item-spatk-${item.id}`,
        label: item.name,
        effect: `${formatSigned(item.spellAttackBonus)} to spell attack rolls`,
      });
    }
    if (item.spellSaveDcBonus && item.spellSaveDcBonus !== 0) {
      itemSpellSaveDcBonuses.push({ bonus: item.spellSaveDcBonus, label: item.name });
      customMechanicNotes.push({
        featureId: `item-spdc-${item.id}`,
        label: item.name,
        effect: `${formatSigned(item.spellSaveDcBonus)} to spell save DC`,
      });
    }
  }

  const totalItemSpellAttackBonus = itemSpellAttackBonuses.reduce((s, b) => s + b.bonus, 0);
  const totalItemSpellSaveDcBonus = itemSpellSaveDcBonuses.reduce((s, b) => s + b.bonus, 0);

  if (clericDivineOrder === 'protector') {
    customMechanicNotes.push({
      featureId: 'divine-order-protector',
      label: 'Divine Order (Protector)',
      effect: 'Proficiency with Heavy Armor and Martial Weapons',
    });
  } else if (clericDivineOrder === 'thaumaturge') {
    const thaumBonus = Math.max(1, abilities.wis.modifier);
    customMechanicNotes.push({
      featureId: 'divine-order-thaumaturge',
      label: 'Divine Order (Thaumaturge)',
      effect: `+${thaumBonus} (WIS mod, min +1) to Arcana & Religion; +1 Cleric cantrip`,
    });
  }

  if (druidPrimalOrder === 'warden') {
    customMechanicNotes.push({
      featureId: 'primal-order-warden',
      label: 'Primal Order (Warden)',
      effect: 'Proficiency with Medium Armor and Martial Weapons',
    });
  } else if (druidPrimalOrder === 'magician') {
    const magBonus = Math.max(1, abilities.wis.modifier);
    customMechanicNotes.push({
      featureId: 'primal-order-magician',
      label: 'Primal Order (Magician)',
      effect: `+${magBonus} (WIS mod, min +1) to Arcana & Nature; +1 Druid cantrip`,
    });
  }

  // 5b. Active Combat Buffs (Class-unlocked + Subclass + Party buffs)
  const rawBuffSet = new Set(state.activeBuffs ?? []);
  const trackers = state.subclassTrackers ?? {};
  const barbLevel = classLevels['barbarian'] ?? 0;
  const rogueLevel = classLevels['rogue'] ?? 0;
  const rangerLevel = classLevels['ranger'] ?? 0;
  const monkLevel = classLevels['monk'] ?? 0;

  const hasBladesinger = Boolean(findUnlockedSubclass('wizard', /bladesing/));
  // 0. Artificer subclasses
  const alchemistEntry = findUnlockedSubclass('artificer', /alchemist/);
  const armorerEntry = findUnlockedSubclass('artificer', /armorer/);
  const artilleristEntry = findUnlockedSubclass('artificer', /artillerist/);
  const battleSmithEntry = findUnlockedSubclass('artificer', /battle[\s-]?smith/);
  const cartographerEntry = findUnlockedSubclass('artificer', /cartographer/);
  // 1. Barbarian subclasses
  const wildHeartEntry = findUnlockedSubclass('barbarian', /totem[\s-]?warrior|wild[\s-]?heart/);
  const zealotEntry = findUnlockedSubclass('barbarian', /zealot/);
  const giantEntry = findUnlockedSubclass('barbarian', /giant/);
  const barbWildMagicEntry = findUnlockedSubclass('barbarian', /wild[\s-]?magic/);
  const berserkerEntry = findUnlockedSubclass('barbarian', /berserker/);
  const worldTreeEntry = findUnlockedSubclass('barbarian', /world[\s-]?tree/);
  const ancestralGuardianEntry = findUnlockedSubclass('barbarian', /ancestral[\s-]?guardian/);
  const beastBarbEntry = findUnlockedSubclass('barbarian', /\bbeast\b/);
  const stormHeraldEntry = findUnlockedSubclass('barbarian', /storm[\s-]?herald/);
  const battleragerEntry = findUnlockedSubclass('barbarian', /battlerager/);
  // 1b. Bard subclasses
  const danceBardEntry = findUnlockedSubclass('bard', /\bdance\b/);
  const eloquenceBardEntry = findUnlockedSubclass('bard', /eloquence/);
  const glamourBardEntry = findUnlockedSubclass('bard', /glamour/);
  const valorBardEntry = findUnlockedSubclass('bard', /\bvalor\b/);
  const swordsBardEntry = findUnlockedSubclass('bard', /\bswords\b/);
  const creationBardEntry = findUnlockedSubclass('bard', /creation/);
  const spiritsBardEntry = findUnlockedSubclass('bard', /spirits/);
  const whispersBardEntry = findUnlockedSubclass('bard', /whispers/);
  const moonBardEntry = findUnlockedSubclass('bard', /\bmoon\b/);
  // 2. Cleric subclasses
  const lifeClericEntry = findUnlockedSubclass('cleric', /\blife\b/);
  const twilightClericEntry = findUnlockedSubclass('cleric', /twilight/);
  const peaceClericEntry = findUnlockedSubclass('cleric', /\bpeace\b/);
  const lightClericEntry = resolvedClasses.find(
    (e) =>
      e.level >= getEffectiveSubclassUnlockLevel(e.cls, state.ruleset) &&
      e.cls.name.toLowerCase() === 'cleric' &&
      e.subclass &&
      /\blight\b/.test(`${e.subclass.id} ${e.subclass.name}`.toLowerCase()) &&
      !/twilight/i.test(`${e.subclass.id} ${e.subclass.name}`)
  ) ?? null;
  const forgeClericEntry = findUnlockedSubclass('cleric', /\bforge\b/);
  const graveClericEntry = findUnlockedSubclass('cleric', /\bgrave\b/);
  const tempestClericEntry = findUnlockedSubclass('cleric', /\btempest\b/);
  const warClericEntry = findUnlockedSubclass('cleric', /\bwar\b/);
  const trickeryClericEntry = findUnlockedSubclass('cleric', /trickery/);
  const knowledgeClericEntry = findUnlockedSubclass('cleric', /knowledge/);
  const natureClericEntry = findUnlockedSubclass('cleric', /\bnature\b/);
  const orderClericEntry = findUnlockedSubclass('cleric', /\border\b/);
  const arcanaClericEntry = findUnlockedSubclass('cleric', /\barcana\b/);
  const deathClericEntry = findUnlockedSubclass('cleric', /\bdeath\b/);
  // 3. Druid subclasses
  const moonDruidEntry = findUnlockedSubclass('druid', /\bmoon\b/);
  const starsDruidEntry = findUnlockedSubclass('druid', /\bstars\b/);
  const wildfireDruidEntry = findUnlockedSubclass('druid', /wildfire/);
  const landDruidEntry = findUnlockedSubclass('druid', /\bland\b/);
  const sporesDruidEntry = findUnlockedSubclass('druid', /\bspores\b/);
  const seaDruidEntry = findUnlockedSubclass('druid', /\bsea\b/);
  const dreamsDruidEntry = findUnlockedSubclass('druid', /\bdreams\b/);
  const shepherdDruidEntry = findUnlockedSubclass('druid', /shepherd/);
  // 3b. Fighter subclasses
  const banneretEntry = findUnlockedSubclass('fighter', /banneret|purple[\s-]?dragon/);
  // 4. Monk subclasses
  const mercyMonkEntry = findUnlockedSubclass('monk', /mercy/);
  const shadowMonkEntry = findUnlockedSubclass('monk', /shadow/);
  const openHandMonkEntry = findUnlockedSubclass('monk', /open[\s-]?hand/);
  const elementsMonk2024Entry =
    resolvedClasses.find(
      (e) =>
        e.level >= getEffectiveSubclassUnlockLevel(e.cls, state.ruleset) &&
        e.cls.name.toLowerCase() === 'monk' &&
        e.subclass &&
        /elements/i.test(`${e.subclass.id} ${e.subclass.name}`) &&
        !/four[\s-]?elements/i.test(`${e.subclass.id} ${e.subclass.name}`)
    ) ?? null;
  const astralSelfEntry = findUnlockedSubclass('monk', /astral[\s-]?self/);
  const ascendantDragonEntry = findUnlockedSubclass('monk', /ascendant[\s-]?dragon/);
  const kenseiEntry = findUnlockedSubclass('monk', /kensei/);
  const drunkenMasterEntry = findUnlockedSubclass('monk', /drunken[\s-]?master/);
  const longDeathEntry = findUnlockedSubclass('monk', /long[\s-]?death/);
  const sunSoulEntry = findUnlockedSubclass('monk', /sun[\s-]?soul/);
  // 5. Paladin subclasses
  const paladinSubclassEntry =
    resolvedClasses.find(
      (e) =>
        e.cls.name.toLowerCase() === 'paladin' &&
        e.subclass &&
        e.level >= getEffectiveSubclassUnlockLevel(e.cls, state.ruleset)
    ) ?? null;
  const devotionPaladinEntry = findUnlockedSubclass('paladin', /devotion/);
  const ancientsPaladinEntry = findUnlockedSubclass('paladin', /ancients/);
  const vengeancePaladinEntry = findUnlockedSubclass('paladin', /vengeance/);
  const watchersPaladinEntry = findUnlockedSubclass('paladin', /watchers/);
  const gloryPaladinEntry = findUnlockedSubclass('paladin', /glory/);
  const conquestPaladinEntry = findUnlockedSubclass('paladin', /conquest/);
  const redemptionPaladinEntry = findUnlockedSubclass('paladin', /redemption/);
  const oathbreakerPaladinEntry = findUnlockedSubclass('paladin', /oathbreaker/);
  const nobleGeniesEntry = findUnlockedSubclass('paladin', /noble[\s-]?genies/);
  // 6. Ranger subclasses
  const gloomStalkerEntry = findUnlockedSubclass('ranger', /gloom[\s-]?stalker/);
  const hunterRangerEntry = findUnlockedSubclass('ranger', /hunter/);
  const beastMasterEntry = findUnlockedSubclass('ranger', /beast[\s-]?master/);
  const drakewardenEntry = findUnlockedSubclass('ranger', /drakewarden/);
  const feyWandererEntry = findUnlockedSubclass('ranger', /fey[\s-]?wanderer/);
  const swarmkeeperEntry = findUnlockedSubclass('ranger', /swarmkeeper/);
  const horizonWalkerEntry = findUnlockedSubclass('ranger', /horizon[\s-]?walker/);
  const monsterSlayerEntry = findUnlockedSubclass('ranger', /monster[\s-]?slayer/);
  const winterWalkerEntry = findUnlockedSubclass('ranger', /winter[\s-]?walker/);
  const hollowWardenEntry = findUnlockedSubclass('ranger', /hollow[\s-]?warden/);
  // 7. Rogue subclasses
  const swashbucklerEntry = findUnlockedSubclass('rogue', /swashbuckler/);
  const soulknifeEntry = findUnlockedSubclass('rogue', /soulknife/);
  const assassinEntry = findUnlockedSubclass('rogue', /assassin/);
  const thiefEntry = findUnlockedSubclass('rogue', /\bthief\b/);
  const scoutEntry = findUnlockedSubclass('rogue', /\bscout\b/);
  const phantomEntry = findUnlockedSubclass('rogue', /phantom/);
  const inquisitiveEntry = findUnlockedSubclass('rogue', /inquisitive/);
  const mastermindEntry = findUnlockedSubclass('rogue', /mastermind/);
  const scionEntry = findUnlockedSubclass('rogue', /scion[\s-]?of[\s-]?the[\s-]?three/);
  // 8. Sorcerer subclasses
  const sorcWildMagicEntry = findUnlockedSubclass('sorcerer', /\bwild\b/);
  const divineSoulEntry = findUnlockedSubclass('sorcerer', /divine[\s-]?soul/);
  const shadowSorcEntry = findUnlockedSubclass('sorcerer', /\bshadow\b/);
  const lunarSorcEntry = findUnlockedSubclass('sorcerer', /\blunar\b/);
  const stormSorcEntry = findUnlockedSubclass('sorcerer', /\bstorm\b/);
  const spellfireSorcEntry = findUnlockedSubclass('sorcerer', /spellfire/);
  const pyromancerSorcEntry = findUnlockedSubclass('sorcerer', /pyromancer/);
  // 8b. Warlock subclasses
  const hexbladeEntry = findUnlockedSubclass('warlock', /hexblade/);
  const fiendWarlockEntry = findUnlockedSubclass('warlock', /\bfiend\b/);
  const celestialWarlockEntry = findUnlockedSubclass('warlock', /celestial/);
  const genieWarlockEntry = findUnlockedSubclass('warlock', /\bgenie\b/);
  const fathomlessWarlockEntry = findUnlockedSubclass('warlock', /fathomless/);
  const archfeyWarlockEntry = findUnlockedSubclass('warlock', /archfey/);
  const gooWarlockEntry = findUnlockedSubclass('warlock', /great[\s-]?old[\s-]?one/);
  const undeadWarlockEntry = findUnlockedSubclass('warlock', /\bundead\b/);
  const undyingWarlockEntry = findUnlockedSubclass('warlock', /\bundying\b/);
  const vestigeWarlockEntry = findUnlockedSubclass('warlock', /\bvestige\b/);
  // 9. Wizard subclasses
  const abjurationEntry = findUnlockedSubclass('wizard', /abjur/);
  const divinationEntry = findUnlockedSubclass('wizard', /divin/);
  const chronurgyEntry = findUnlockedSubclass('wizard', /chronurgy/);
  const warMagicEntry = findUnlockedSubclass('wizard', /\bwar\b/);
  const evocationEntry = findUnlockedSubclass('wizard', /evok|evocat/);
  const scribesEntry = findUnlockedSubclass('wizard', /scribes/);
  const necromancyEntry = findUnlockedSubclass('wizard', /necroman/);
  const illusionEntry = findUnlockedSubclass('wizard', /illus/);
  const conjurationEntry = findUnlockedSubclass('wizard', /conjur/);
  const enchantmentEntry = findUnlockedSubclass('wizard', /enchant/);
  const transmutationEntry = findUnlockedSubclass('wizard', /transmut/);
  const graviturgyEntry = findUnlockedSubclass('wizard', /graviturgy/);

  // Per-subclass edition flags (respects legacy 2014 subclasses picked on a 2024 class)
  const artilleristIs2024 = isSubclass2024(artilleristEntry?.subclass, state.ruleset);
  const wildHeartIs2024 = isSubclass2024(wildHeartEntry?.subclass, state.ruleset);
  const berserkerIs2024 = isSubclass2024(berserkerEntry?.subclass, state.ruleset);
  const glamourIs2024 = isSubclass2024(glamourBardEntry?.subclass, state.ruleset);
  const warClericIs2024 = isSubclass2024(warClericEntry?.subclass, state.ruleset);
  const moonDruidIs2024 = isSubclass2024(moonDruidEntry?.subclass, state.ruleset);
  const landDruidIs2024 = isSubclass2024(landDruidEntry?.subclass, state.ruleset);
  const openHandIs2024 = isSubclass2024(openHandMonkEntry?.subclass, state.ruleset);
  const shadowMonkIs2024 = isSubclass2024(shadowMonkEntry?.subclass, state.ruleset);
  const ancientsIs2024 = isSubclass2024(ancientsPaladinEntry?.subclass, state.ruleset);
  const gloomStalkerIs2024 = isSubclass2024(gloomStalkerEntry?.subclass, state.ruleset);
  const beastMasterIs2024 = isSubclass2024(beastMasterEntry?.subclass, state.ruleset);
  const assassinIs2024 = isSubclass2024(assassinEntry?.subclass, state.ruleset);
  const archfeyIs2024 = isSubclass2024(archfeyWarlockEntry?.subclass, state.ruleset);
  const gooIs2024 = isSubclass2024(gooWarlockEntry?.subclass, state.ruleset);
  const evocationIs2024 = isSubclass2024(evocationEntry?.subclass, state.ruleset);
  const illusionIs2024 = isSubclass2024(illusionEntry?.subclass, state.ruleset);
  const conjurationIs2024 = isSubclass2024(conjurationEntry?.subclass, state.ruleset);
  const enchantmentIs2024 = isSubclass2024(enchantmentEntry?.subclass, state.ruleset);
  const transmutationIs2024 = isSubclass2024(transmutationEntry?.subclass, state.ruleset);
  const transmutationHasStone = Boolean(
    transmutationEntry && transmutationEntry.level >= (transmutationIs2024 ? 3 : 6)
  );

  const rangerClassEntry = resolvedClasses.find((e) => e.cls.name.toLowerCase() === 'ranger') ?? null;
  const rangerIs2024 = rangerClassEntry
    ? rangerClassEntry.cls.edition
      ? rangerClassEntry.cls.edition === '2024'
      : state.ruleset === '2024'
    : state.ruleset === '2024';
  const rogueClassEntry = resolvedClasses.find((e) => e.cls.name.toLowerCase() === 'rogue') ?? null;
  const rogueIs2024 = rogueClassEntry
    ? rogueClassEntry.cls.edition
      ? rogueClassEntry.cls.edition === '2024'
      : state.ruleset === '2024'
    : state.ruleset === '2024';
  const hasDiamondSoul = (classLevels['monk'] ?? 0) >= 14;
  const hasSlipperyMind = (classLevels['rogue'] ?? 0) >= 15;
  const huntersMarkDie = rangerIs2024 && rangerLevel >= 20 ? '1d10' : '1d6';
  const swarmkeeperDice = swarmkeeperEntry && swarmkeeperEntry.level >= 11 ? '1d8' : '1d6';

  const hasInnateSorcery = Boolean(sorcererClassEntry && sorcererIs2024 && sorcererClassEntry.level >= 1);
  const innateSorceryActive = hasInnateSorcery && rawBuffSet.has('innate-sorcery');

  const rageDamageBonus = barbLevel >= 16 ? 4 : barbLevel >= 9 ? 3 : 2;
  const sneakAttackDice = rogueLevel > 0 ? Math.ceil(rogueLevel / 2) : 0;
  const bladesongBonus = Math.max(1, abilities.int.modifier);

  const barbIs2024 = barbClassEntry
    ? barbClassEntry.cls.edition
      ? barbClassEntry.cls.edition === '2024'
      : state.ruleset === '2024'
    : state.ruleset === '2024';
  const clericClassEntry = resolvedClasses.find((e) => e.cls.name.toLowerCase() === 'cleric') ?? null;
  const clericIs2024 = clericClassEntry
    ? clericClassEntry.cls.edition
      ? clericClassEntry.cls.edition === '2024'
      : state.ruleset === '2024'
    : state.ruleset === '2024';
  const druidClassEntry = resolvedClasses.find((e) => e.cls.name.toLowerCase() === 'druid') ?? null;
  const druidIs2024 = druidClassEntry
    ? druidClassEntry.cls.edition
      ? druidClassEntry.cls.edition === '2024'
      : state.ruleset === '2024'
    : state.ruleset === '2024';
  const paladinClassEntry = resolvedClasses.find((e) => e.cls.name.toLowerCase() === 'paladin') ?? null;
  const paladinIs2024 = paladinClassEntry
    ? paladinClassEntry.cls.edition
      ? paladinClassEntry.cls.edition === '2024'
      : state.ruleset === '2024'
    : state.ruleset === '2024';
  const bardClassEntry = resolvedClasses.find((e) => e.cls.name.toLowerCase() === 'bard') ?? null;
  const bardIs2024 = bardClassEntry
    ? bardClassEntry.cls.edition
      ? bardClassEntry.cls.edition === '2024'
      : state.ruleset === '2024'
    : state.ruleset === '2024';

  const rageToggled = barbLevel >= 1 && rawBuffSet.has('rage');
  // R5: Per 2014 & 2024 PHB RAW, Barbarian Rage provides no benefits while wearing Heavy Armor
  const rageBlockedByHeavyArmor = rageToggled && effectiveArmorCategory === 'heavy';
  const rageActive = rageToggled && !rageBlockedByHeavyArmor;
  const brutalStrikeUnlocked = Boolean(barbClassEntry && barbIs2024 && barbLevel >= 9);
  const brutalStrikeActive = brutalStrikeUnlocked && rawBuffSet.has('brutal-strike');
  const brutalStrikeDie: '1d10' | '2d10' = barbLevel >= 17 ? '2d10' : '1d10';
  const brutalStrikeMaxRiders: 1 | 2 = barbLevel >= 17 ? 2 : 1;
  const brutalStrikeAllowedRiderIds: BrutalStrikeRiderId[] =
    barbLevel >= 13
      ? ['forceful', 'hamstring', 'staggering', 'sundering']
      : ['forceful', 'hamstring'];
  const selectedBrutalStrikeRiders: BrutalStrikeRiderId[] = (trackers.brutalStrikeRiders ?? [])
    .filter((r): r is BrutalStrikeRiderId => brutalStrikeAllowedRiderIds.includes(r))
    .slice(0, brutalStrikeMaxRiders);
  const recklessActive =
    barbLevel >= 2 && (rawBuffSet.has('reckless-attack') || brutalStrikeActive);

  // #8, #21, #25: Shared On-Hit & Cantrip Bonus Damage Hooks
  const hasPaladinRadiantStrikes = Boolean(
    paladinClassEntry && paladinIs2024 && paladinClassEntry.level >= 11
  );
  const clericBlessedStrikesChoice =
    clericClassEntry && clericIs2024 && clericClassEntry.level >= 7
      ? readSelection(state.choices.selections, 'cleric-blessed-strikes')[0] ?? null
      : null;
  const druidElementalFuryChoice =
    druidClassEntry && druidIs2024 && druidClassEntry.level >= 7
      ? readSelection(state.choices.selections, 'druid-elemental-fury')[0] ?? null
      : null;

  const onHitBonuses: ComputedOnHitBonus[] = [];
  const cantripBonuses: ComputedCantripBonus[] = [];
  if (clericBlessedStrikesChoice === 'divine-strike' && clericClassEntry) {
    const die = clericClassEntry.level >= 14 ? '+2d8' : '+1d8';
    onHitBonuses.push({
      id: 'cleric-divine-strike',
      label: clericClassEntry.level >= 14 ? 'Improved Divine Strike' : 'Divine Strike',
      damage: die,
      damageTypes: 'Necrotic or Radiant',
      frequency: '1/turn',
      appliesTo: 'Weapon hit',
    });
  } else if (clericBlessedStrikesChoice === 'potent-spellcasting' && clericClassEntry) {
    const wisBonus = Math.max(0, abilities.wis.modifier);
    const tempHpGrant =
      clericClassEntry.level >= 14 ? Math.max(0, 2 * abilities.wis.modifier) : undefined;
    cantripBonuses.push({
      id: 'cleric-potent-spellcasting',
      className: 'Cleric',
      label: clericClassEntry.level >= 14 ? 'Improved Potent Spellcasting' : 'Potent Spellcasting',
      damageBonus: wisBonus,
      ...(tempHpGrant !== undefined
        ? {
            tempHpGrant,
            extraNote: `+${tempHpGrant} Temp HP within 60 ft`,
          }
        : {}),
    });
  }

  if (druidElementalFuryChoice === 'primal-strike' && druidClassEntry) {
    const die = druidClassEntry.level >= 15 ? '+2d8' : '+1d8';
    onHitBonuses.push({
      id: 'druid-primal-strike',
      label: druidClassEntry.level >= 15 ? 'Improved Primal Strike' : 'Primal Strike',
      damage: die,
      damageTypes: 'Cold, Fire, Lightning, or Thunder',
      frequency: '1/turn',
      appliesTo: 'Weapon or Wild Shape hit',
    });
  } else if (druidElementalFuryChoice === 'potent-spellcasting' && druidClassEntry) {
    const wisBonus = Math.max(0, abilities.wis.modifier);
    const rangeBoostFt = druidClassEntry.level >= 15 ? 300 : undefined;
    cantripBonuses.push({
      id: 'druid-potent-spellcasting',
      className: 'Druid',
      label: druidClassEntry.level >= 15 ? 'Improved Potent Spellcasting' : 'Potent Spellcasting',
      damageBonus: wisBonus,
      ...(rangeBoostFt !== undefined
        ? {
            rangeBoostFt,
            extraNote: '+300 ft range (10+ ft cantrips)',
          }
        : {}),
    });
  }
  const sneakAttackActive = rogueLevel >= 1 && rawBuffSet.has('sneak-attack');
  const bladesongActive = hasBladesinger && rawBuffSet.has('bladesong');
  const mageArmorActive = rawBuffSet.has('mage-armor');
  const blessActive = rawBuffSet.has('bless');
  const shieldOfFaithActive = rawBuffSet.has('shield-of-faith');

  // Subclass-specific buff states
  const bearAspectActive = Boolean(wildHeartEntry) && trackers.barbarianBearAspect !== false;
  const zealotDamageType: 'Radiant' | 'Necrotic' =
    trackers.zealotDamageType === 'Necrotic' ? 'Necrotic' : 'Radiant';
  const zealotFlatBonus = zealotEntry ? Math.floor(zealotEntry.level / 2) : 0;
  const divineFuryActive = Boolean(zealotEntry) && rawBuffSet.has('zealot-divine-fury');

  const giantElementType: 'Acid' | 'Cold' | 'Fire' | 'Lightning' | 'Thunder' =
    trackers.giantElementType ?? 'Fire';
  const giantReachBonus = giantEntry ? (giantEntry.level >= 14 ? 10 : 5) : 0;
  const giantSize: 'Large' | 'Huge' = giantEntry && giantEntry.level >= 14 ? 'Huge' : 'Large';
  const giantHasCleaver = Boolean(giantEntry && giantEntry.level >= 6);
  const giantCleaverDice = giantEntry && giantEntry.level >= 14 ? '2d6' : '1d6';
  const elementalCleaverActive = giantHasCleaver && rawBuffSet.has('giant-elemental-cleaver');

  const activeWildMagicRoll =
    barbWildMagicEntry && rageActive && trackers.wildMagicSurgeRoll
      ? trackers.wildMagicSurgeRoll
      : null;

  const twilightSanctuaryActive =
    Boolean(twilightClericEntry && twilightClericEntry.level >= 2) &&
    rawBuffSet.has('twilight-sanctuary');
  const emboldeningBondActive = Boolean(peaceClericEntry) && rawBuffSet.has('emboldening-bond');
  const moonWildShapeActive =
    Boolean(moonDruidEntry && moonDruidIs2024) && rawBuffSet.has('moon-wild-shape');
  const activeStarryForm = starsDruidEntry ? trackers.starryForm ?? null : null;
  const starsDieLabel = starsDruidEntry && starsDruidEntry.level >= 10 ? '2d8' : '1d8';

  const sacredWeaponActive = Boolean(devotionPaladinEntry) && rawBuffSet.has('sacred-weapon');
  const vowOfEnmityActive = Boolean(vengeancePaladinEntry) && rawBuffSet.has('vow-of-enmity');
  const huntersMarkActive = rangerLevel >= 1 && rawBuffSet.has('hunters-mark');
  const colossusSlayerActive = Boolean(hunterRangerEntry) && rawBuffSet.has('colossus-slayer');

  // Artificer, Barbarian, and Bard subclass tracker states & buffs
  const armorerModel: 'guardian' | 'infiltrator' =
    trackers.armorerModel === 'infiltrator' ? 'infiltrator' : 'guardian';
  const artilleristCannonMode: 'flamethrower' | 'force-ballista' | 'protector' =
    trackers.artilleristCannonMode ?? 'force-ballista';
  const hasArcaneFirearm = Boolean(artilleristEntry && artilleristEntry.level >= 5);
  const arcaneFirearmActive = hasArcaneFirearm && rawBuffSet.has('arcane-firearm');

  const frenzyActive = Boolean(berserkerEntry) && rawBuffSet.has('berserker-frenzy');
  const beastFormWeapon: 'bite' | 'claws' | 'tail' = trackers.beastFormWeapon ?? 'claws';
  const stormHeraldAura: 'desert' | 'sea' | 'tundra' = trackers.stormHeraldAura ?? 'desert';

  const bardLevel = classLevels['bard'] ?? 0;
  const bardBiDie = getBardicInspirationDie(bardLevel || 1);
  const psychicBladesDice = whispersBardEntry
    ? whispersBardEntry.level >= 15
      ? '8d6'
      : whispersBardEntry.level >= 10
        ? '5d6'
        : whispersBardEntry.level >= 5
          ? '3d6'
          : '2d6'
    : '2d6';
  const psychicBladesActive = Boolean(whispersBardEntry) && rawBuffSet.has('whispers-psychic-blades');

  // Cleric, Druid, Fighter, Paladin new subclass tracker states & buffs
  const forgeBlessingMode: 'none' | 'armor' | 'weapon' =
    trackers.forgeBlessingMode ?? 'none';
  const invokeDuplicityActive =
    Boolean(trickeryClericEntry && trickeryClericEntry.level >= 2) &&
    rawBuffSet.has('trickery-invoke-duplicity');
  const blessingTricksterActive =
    Boolean(trickeryClericEntry) && rawBuffSet.has('trickery-blessing');

  const resolvedLandTerrain: string = (() => {
    const raw = (trackers.landDruidTerrain ?? '').toLowerCase();
    if (landDruidIs2024) {
      return (LAND_TERRAINS_2024 as readonly string[]).includes(raw) ? raw : 'temperate';
    }
    return (LAND_TERRAINS_2014 as readonly string[]).includes(raw) ? raw : 'forest';
  })();
  const symbioticEntityActive =
    Boolean(sporesDruidEntry) && rawBuffSet.has('spores-symbiotic-entity');
  const wrathOfTheSeaActive =
    Boolean(seaDruidEntry) && rawBuffSet.has('sea-wrath-of-the-sea');
  const shepherdTotem: 'bear' | 'hawk' | 'unicorn' = trackers.shepherdTotem ?? 'bear';
  const nobleGeniesAuraElement: 'Acid' | 'Cold' | 'Fire' | 'Lightning' | 'Thunder' =
    trackers.nobleGeniesAuraElement ?? 'Fire';

  // Monk, Ranger, Rogue new subclass tracker states & buffs
  const monkElementType: 'Acid' | 'Cold' | 'Fire' | 'Lightning' | 'Thunder' =
    trackers.monkElementType ?? 'Fire';
  const elementalAttunementActive =
    Boolean(elementsMonk2024Entry) && rawBuffSet.has('monk-elemental-attunement');
  const astralArmsActive = Boolean(astralSelfEntry) && rawBuffSet.has('monk-astral-arms');
  const ascendantDragonElement:
    | 'Bludgeoning'
    | 'Acid'
    | 'Cold'
    | 'Fire'
    | 'Lightning'
    | 'Poison' = trackers.ascendantDragonElement ?? 'Bludgeoning';
  const agileParryActive = Boolean(kenseiEntry) && rawBuffSet.has('monk-agile-parry');

  const kenseiWeaponNames = new Set<string>();
  if (kenseiEntry) {
    const kIds = [
      ...readSelection(state.choices.selections, `kensei-melee-${kenseiEntry.cls.id}`).slice(0, 1),
      ...readSelection(state.choices.selections, `kensei-ranged-${kenseiEntry.cls.id}`).slice(0, 1),
      ...readSelection(state.choices.selections, `kensei-extra-${kenseiEntry.cls.id}`),
    ];
    for (const w of kIds) kenseiWeaponNames.add(w.toLowerCase());
  }

  const dreadfulStrikesDice = feyWandererEntry && feyWandererEntry.level >= 11 ? '1d6' : '1d4';
  const dreadfulStrikesActive =
    Boolean(feyWandererEntry) && rawBuffSet.has('ranger-dreadful-strikes');
  const swarmkeeperMode: 'damage' | 'push' | 'move' = trackers.swarmkeeperMode ?? 'damage';
  const gatheredSwarmActive =
    Boolean(swarmkeeperEntry) && rawBuffSet.has('ranger-gathered-swarm');
  const planarWarriorDice = horizonWalkerEntry && horizonWalkerEntry.level >= 11 ? '2d8' : '1d8';
  const planarWarriorActive =
    Boolean(horizonWalkerEntry) && rawBuffSet.has('ranger-planar-warrior');
  const slayersPreyActive = Boolean(monsterSlayerEntry) && rawBuffSet.has('ranger-slayers-prey');
  const wrathOfTheWildActive =
    Boolean(hollowWardenEntry) && rawBuffSet.has('ranger-wrath-of-the-wild');
  const hollowWardenAcBonus = hollowWardenEntry
    ? hollowWardenEntry.level >= 11
      ? 2
      : 1
    : 0;
  const winterWalkerPolarDice = winterWalkerEntry && winterWalkerEntry.level >= 11 ? '1d6' : '1d4';

  const insightfulFightingActive =
    Boolean(inquisitiveEntry) && rawBuffSet.has('rogue-insightful-fighting');
  const phantomWhisperProficiency = trackers.phantomWhisperProficiency ?? 'history';
  const scionAllegiance: ScionAllegianceKey = trackers.scionAllegiance ?? 'bane';
  const scionSpec = SCION_DREAD_ALLEGIANCES[scionAllegiance] ?? SCION_DREAD_ALLEGIANCES.bane;

  // Sorcerer, Warlock, Wizard new subclass tracker states & buffs
  const divineSoulAffinity: DivineSoulAffinityKey = trackers.divineSoulAffinity ?? 'good';
  const divineSoulSpec =
    DIVINE_SOUL_AFFINITIES[divineSoulAffinity] ?? DIVINE_SOUL_AFFINITIES.good;
  const lunarPhase: LunarPhaseKey = trackers.lunarPhase ?? 'full';
  const lunarPhaseSpec = LUNAR_PHASES[lunarPhase] ?? LUNAR_PHASES.full;
  const genieKind: GenieKindKey = trackers.genieKind ?? 'efreeti';
  const genieSpec = GENIE_KINDS[genieKind] ?? GENIE_KINDS.efreeti;
  const transmutersStone: TransmutersStoneMode = trackers.transmutersStone ?? 'con-save';
  const adjustDensityMode: 'halve' | 'double' = trackers.adjustDensityMode ?? 'halve';
  const vestigeDomain: VestigeDomainKey = trackers.vestigeDomain ?? 'war';
  const vestigeDomainSpec = VESTIGE_DOMAINS[vestigeDomain] ?? VESTIGE_DOMAINS.war;
  const vestigeType: VestigeCompanionType = trackers.vestigeType ?? 'celestial';
  const vestigeTypeSpec = VESTIGE_COMPANION_TYPES[vestigeType] ?? VESTIGE_COMPANION_TYPES.celestial;

  const hexbladeCurseActive = Boolean(hexbladeEntry) && rawBuffSet.has('hexblades-curse');
  const geniesWrathActive = Boolean(genieWarlockEntry) && rawBuffSet.has('genies-wrath');
  const undeadFormActive = Boolean(undeadWarlockEntry) && rawBuffSet.has('undead-form-of-dread');
  const adjustDensityActive =
    Boolean(graviturgyEntry) && rawBuffSet.has('graviturgy-adjust-density');

  const availableBuffs: AvailableCombatBuff[] = [];
  const hasPersistentRage2024 = Boolean(barbClassEntry && barbIs2024 && barbLevel >= 15);
  const relentlessRageUnlocked = Boolean(barbClassEntry && barbIs2024 && barbLevel >= 11);
  const relentlessRageDc =
    typeof state.relentlessRageDc === 'number' && Number.isFinite(state.relentlessRageDc)
      ? Math.max(10, Math.min(50, Math.floor(state.relentlessRageDc)))
      : 10;
  if (barbLevel >= 1) {
    availableBuffs.push({
      id: 'rage',
      label: 'Rage',
      category: 'class',
      summary:
        effectiveArmorCategory === 'heavy'
          ? 'Suppressed while wearing Heavy Armor (unequip Heavy Armor to gain Rage bonuses)'
          : hasPersistentRage2024
            ? `+${rageDamageBonus} STR melee dmg · B/P/S resist · Adv. STR checks/saves · Persistent (10 min, no upkeep)`
            : `+${rageDamageBonus} STR melee dmg · B/P/S resist · Adv. STR checks/saves`,
      active: rageToggled,
    });
  }
  if (zealotEntry) {
    availableBuffs.push({
      id: 'zealot-divine-fury',
      label: `Divine Fury (+1d6+${zealotFlatBonus})`,
      category: 'class',
      summary: `While Raging: +1d6 + ${zealotFlatBonus} ${zealotDamageType} damage on 1st hit each turn`,
      active: divineFuryActive,
    });
  }
  if (giantHasCleaver) {
    availableBuffs.push({
      id: 'giant-elemental-cleaver',
      label: `Elemental Cleaver (+${giantCleaverDice})`,
      category: 'class',
      summary: `While Raging: +${giantCleaverDice} ${giantElementType} damage & Thrown (20/60) on weapon`,
      active: elementalCleaverActive,
    });
  }
  if (berserkerEntry) {
    availableBuffs.push({
      id: 'berserker-frenzy',
      label: berserkerIs2024 ? `Frenzy (+${rageDamageBonus}d6)` : 'Frenzy',
      category: 'class',
      summary: berserkerIs2024
        ? `While Raging & using Reckless Attack: +${rageDamageBonus}d6 extra damage on 1st hit each turn`
        : 'While Raging: Bonus Action melee weapon attack (+1 Exhaustion when Rage ends)',
      active: frenzyActive,
    });
  }
  if (hasArcaneFirearm) {
    availableBuffs.push({
      id: 'arcane-firearm',
      label: 'Arcane Firearm (+1d8)',
      category: 'class',
      summary: '+1d8 bonus damage to one damage roll of any Artificer spell cast through your Arcane Firearm',
      active: arcaneFirearmActive,
    });
  }
  if (whispersBardEntry) {
    availableBuffs.push({
      id: 'whispers-psychic-blades',
      label: `Psychic Blades (+${psychicBladesDice})`,
      category: 'class',
      summary: `Expend 1 Bardic Inspiration on weapon hit for +${psychicBladesDice} Psychic damage (1/turn)`,
      active: psychicBladesActive,
    });
  }
  if (barbLevel >= 2) {
    availableBuffs.push({
      id: 'reckless-attack',
      label: 'Reckless Attack',
      category: 'class',
      summary: 'Adv. on STR melee attacks; enemies have Adv. against you',
      active: recklessActive,
    });
  }
  if (twilightClericEntry && twilightClericEntry.level >= 2) {
    availableBuffs.push({
      id: 'twilight-sanctuary',
      label: 'Twilight Sanctuary',
      category: 'class',
      summary: `End of turn: 1d6 + ${twilightClericEntry.level} Temp HP (30 ft sphere) or end Charmed/Frightened`,
      active: twilightSanctuaryActive,
    });
  }
  if (peaceClericEntry) {
    availableBuffs.push({
      id: 'emboldening-bond',
      label: 'Emboldening Bond (+1d4)',
      category: 'class',
      summary: '+1d4 once per turn on an attack roll, ability check, or saving throw (within 30 ft of bonded ally)',
      active: emboldeningBondActive,
    });
  }
  if (trickeryClericEntry) {
    if (trickeryClericEntry.level >= 2) {
      availableBuffs.push({
        id: 'trickery-invoke-duplicity',
        label: 'Invoke Duplicity',
        category: 'class',
        summary: 'Adv. on attacks when both you & illusion are within 5 ft of target; cast spells from illusion',
        active: invokeDuplicityActive,
      });
    }
    availableBuffs.push({
      id: 'trickery-blessing',
      label: 'Blessing of the Trickster',
      category: 'class',
      summary: 'Advantage on Dexterity (Stealth) checks',
      active: blessingTricksterActive,
    });
  }
  if (sporesDruidEntry) {
    availableBuffs.push({
      id: 'spores-symbiotic-entity',
      label: 'Symbiotic Entity (+1d6)',
      category: 'class',
      summary: `${sporesDruidEntry.level * 4} Temp HP · +1d6 Necrotic on melee weapon hits · doubled Halo of Spores`,
      active: symbioticEntityActive,
    });
  }
  if (seaDruidEntry) {
    const seaDice = `${Math.max(1, abilities.wis.modifier)}d6`;
    availableBuffs.push({
      id: 'sea-wrath-of-the-sea',
      label: `Wrath of the Sea (${seaDice})`,
      category: 'class',
      summary: `Bonus Action aura: ${seaDice} Cold damage + 15 ft push (CON save)`,
      active: wrathOfTheSeaActive,
    });
  }
  if (moonDruidEntry && moonDruidIs2024) {
    availableBuffs.push({
      id: 'moon-wild-shape',
      label: `Moon Form (AC ${13 + abilities.wis.modifier})`,
      category: 'class',
      summary: `Circle of the Moon Wild Shape: AC 13 + WIS (${13 + abilities.wis.modifier}) & ${moonDruidEntry.level * 3} Temp HP`,
      active: moonWildShapeActive,
    });
  }
  if (devotionPaladinEntry) {
    const swBonus = Math.max(1, abilities.cha.modifier);
    availableBuffs.push({
      id: 'sacred-weapon',
      label: `Sacred Weapon (+${swBonus})`,
      category: 'class',
      summary: `+${swBonus} (CHA mod) to weapon attack rolls & bright light`,
      active: sacredWeaponActive,
    });
  }
  if (vengeancePaladinEntry) {
    availableBuffs.push({
      id: 'vow-of-enmity',
      label: 'Vow of Enmity',
      category: 'class',
      summary: 'Advantage on attack rolls against your vowed target for 1 minute',
      active: vowOfEnmityActive,
    });
  }
  if (rangerLevel >= 1) {
    availableBuffs.push({
      id: 'hunters-mark',
      label: `Hunter's Mark (+${huntersMarkDie})`,
      category: 'class',
      summary: `+${huntersMarkDie} extra damage on weapon hits against your marked quarry${
        huntersMarkDie === '1d10' ? ' (Foe Slayer)' : ''
      }`,
      active: huntersMarkActive,
    });
  }
  if (hunterRangerEntry) {
    availableBuffs.push({
      id: 'colossus-slayer',
      label: 'Colossus Slayer (+1d8)',
      category: 'class',
      summary: '+1d8 extra weapon damage once per turn against a target below HP max',
      active: colossusSlayerActive,
    });
  }
  if (elementsMonk2024Entry) {
    availableBuffs.push({
      id: 'monk-elemental-attunement',
      label: `Elemental Attunement (${monkElementType})`,
      category: 'class',
      summary: `+10 ft Reach on Unarmed Strikes · ${monkElementType} damage · Push/Pull 10 ft (STR save)`,
      active: elementalAttunementActive,
    });
  }
  if (astralSelfEntry) {
    availableBuffs.push({
      id: 'monk-astral-arms',
      label: 'Arms of the Astral Self',
      category: 'class',
      summary: 'Use WIS for Unarmed Strikes (+5 ft Reach, Force dmg) & STR checks/saves',
      active: astralArmsActive,
    });
  }
  if (kenseiEntry) {
    availableBuffs.push({
      id: 'monk-agile-parry',
      label: 'Agile Parry (+2 AC)',
      category: 'class',
      summary: '+2 AC until start of next turn when making an Unarmed Strike while holding a melee Kensei weapon',
      active: agileParryActive,
    });
  }
  if (feyWandererEntry) {
    availableBuffs.push({
      id: 'ranger-dreadful-strikes',
      label: `Dreadful Strikes (+${dreadfulStrikesDice})`,
      category: 'class',
      summary: `+${dreadfulStrikesDice} Psychic damage on weapon hit (once per creature per turn)`,
      active: dreadfulStrikesActive,
    });
  }
  if (swarmkeeperEntry) {
    availableBuffs.push({
      id: 'ranger-gathered-swarm',
      label: 'Gathered Swarm',
      category: 'class',
      summary: `Once/turn on hit: +${swarmkeeperDice} Piercing, Push 15 ft (STR save), or Move yourself 5 ft`,
      active: gatheredSwarmActive,
    });
  }
  if (horizonWalkerEntry) {
    availableBuffs.push({
      id: 'ranger-planar-warrior',
      label: `Planar Warrior (+${planarWarriorDice})`,
      category: 'class',
      summary: `BA: next weapon hit deals all Force damage + ${planarWarriorDice} Force`,
      active: planarWarriorActive,
    });
  }
  if (monsterSlayerEntry) {
    availableBuffs.push({
      id: 'ranger-slayers-prey',
      label: "Slayer's Prey (+1d6)",
      category: 'class',
      summary: '+1d6 extra weapon damage once/turn against your designated prey',
      active: slayersPreyActive,
    });
  }
  if (hollowWardenEntry) {
    availableBuffs.push({
      id: 'ranger-wrath-of-the-wild',
      label: `Wrath of the Wild (+${hollowWardenAcBonus} AC)`,
      category: 'class',
      summary: `+${hollowWardenAcBonus} AC (Ancient Armor) · 10 ft Unnerving Aura (Frightened) · Prowling Retribution OA`,
      active: wrathOfTheWildActive,
    });
  }
  if (inquisitiveEntry) {
    availableBuffs.push({
      id: 'rogue-insightful-fighting',
      label: 'Insightful Fighting',
      category: 'class',
      summary: 'Sneak Attack eligible against analyzed target without Advantage for 1 min',
      active: insightfulFightingActive,
    });
  }
  if (hexbladeEntry) {
    const hexKillHeal = Math.max(1, hexbladeEntry.level + abilities.cha.modifier);
    availableBuffs.push({
      id: 'hexblades-curse',
      label: `Hexblade's Curse (+${proficiencyBonus} dmg)`,
      category: 'class',
      summary: `Crit on 19–20 · +${proficiencyBonus} (PB) damage vs cursed target · heal ${hexKillHeal} HP on kill`,
      active: hexbladeCurseActive,
    });
  }
  if (genieWarlockEntry) {
    availableBuffs.push({
      id: 'genies-wrath',
      label: `Genie's Wrath (+${proficiencyBonus} ${genieSpec.damageType})`,
      category: 'class',
      summary: `Once/turn on attack hit: +${proficiencyBonus} (PB) ${genieSpec.damageType} damage (${genieSpec.label})`,
      active: geniesWrathActive,
    });
  }
  if (undeadWarlockEntry) {
    availableBuffs.push({
      id: 'undead-form-of-dread',
      label: 'Form of Dread',
      category: 'class',
      summary: `1d10 + ${undeadWarlockEntry.level} Temp HP · 1/turn Frighten on hit (WIS save) · Immune to Frightened`,
      active: undeadFormActive,
    });
  }
  if (graviturgyEntry) {
    availableBuffs.push({
      id: 'graviturgy-adjust-density',
      label: `Adjust Density (${adjustDensityMode === 'halve' ? 'Halve' : 'Double'})`,
      category: 'class',
      summary:
        adjustDensityMode === 'halve'
          ? '+10 ft Speed · Disadvantage on STR checks & saving throws'
          : '−10 ft Speed · Advantage on STR checks & saving throws',
      active: adjustDensityActive,
    });
  }
  if (rogueLevel >= 1) {
    availableBuffs.push({
      id: 'sneak-attack',
      label: `Sneak Attack (+${sneakAttackDice}d6)`,
      category: 'class',
      summary: swashbucklerEntry
        ? `Appends +${sneakAttackDice}d6 to Finesse & Ranged weapon damage (Rakish Audacity: solo melee eligible)`
        : `Appends +${sneakAttackDice}d6 to Finesse & Ranged weapon damage`,
      active: sneakAttackActive,
    });
  }
  if (hasInnateSorcery) {
    availableBuffs.push({
      id: 'innate-sorcery',
      label: 'Innate Sorcery (+1 DC)',
      category: 'class',
      summary: '+1 to Sorcerer spell save DC & Advantage on Sorcerer spell attack rolls (1 min)',
      active: innateSorceryActive,
    });
  }
  if (hasBladesinger) {
    availableBuffs.push({
      id: 'bladesong',
      label: 'Bladesong',
      category: 'class',
      summary: `+${bladesongBonus} AC & Conc. saves · +10 ft Speed · Adv. Acrobatics`,
      active: bladesongActive,
    });
  }
  availableBuffs.push(
    {
      id: 'bless',
      label: 'Bless',
      category: 'party',
      summary: '+1d4 to Attack Rolls & Saving Throws',
      active: blessActive,
    },
    {
      id: 'shield-of-faith',
      label: 'Shield of Faith',
      category: 'party',
      summary: '+2 AC',
      active: shieldOfFaithActive,
    },
    {
      id: 'mage-armor',
      label: 'Mage Armor',
      category: 'party',
      summary: 'Base AC 13 + DEX while unarmored',
      active: mageArmorActive,
    }
  );

  if (innateSorceryActive) {
    customMechanicNotes.push({
      featureId: 'buff-innate-sorcery',
      label: 'Innate Sorcery (Active)',
      effect: '+1 to Sorcerer spell save DC & Advantage on Sorcerer spell attack rolls',
    });
  }
  if (rageBlockedByHeavyArmor) {
    customMechanicNotes.push({
      featureId: 'buff-rage-blocked',
      label: 'Rage (Suppressed)',
      effect: 'Rage provides no bonuses while wearing Heavy Armor',
    });
  } else if (rageActive) {
    customMechanicNotes.push({
      featureId: 'buff-rage',
      label: hasPersistentRage2024 ? 'Rage (Active · Persistent)' : 'Rage (Active)',
      effect: hasPersistentRage2024
        ? `+${rageDamageBonus} STR melee damage, B/P/S resistance, Advantage on STR checks & saves · Persistent Rage: lasts 10 minutes without upkeep (ends early only if Unconscious or wearing Heavy armor)`
        : `+${rageDamageBonus} STR melee damage, B/P/S resistance, Advantage on STR checks & saves`,
    });
  }
  if (wildHeartEntry && bearAspectActive && rageActive) {
    customMechanicNotes.push({
      featureId: 'sub-wild-heart-bear',
      label: wildHeartIs2024 ? 'Wild Heart — Bear (Active)' : 'Totem Spirit — Bear (Active)',
      effect: wildHeartIs2024
        ? 'Resistance to all damage except Force, Necrotic, Psychic, & Radiant while Raging'
        : 'Resistance to all damage except Psychic while Raging',
    });
  }
  if (zealotEntry && rageActive) {
    customMechanicNotes.push({
      featureId: 'sub-zealot-divine-fury',
      label: 'Divine Fury (Path of the Zealot)',
      effect: `+1d6 + ${zealotFlatBonus} ${zealotDamageType} damage on the first creature hit each turn while Raging`,
    });
  }
  if (giantEntry && rageActive) {
    customMechanicNotes.push({
      featureId: 'sub-giant-havoc',
      label: "Giant's Havoc (Active)",
      effect: `Size ${giantSize} · +${giantReachBonus} ft Reach${
        giantHasCleaver
          ? ` · Elemental Cleaver (+${giantCleaverDice} ${giantElementType} & Thrown 20/60)`
          : ''
      }`,
    });
  }
  if (activeWildMagicRoll) {
    const surge = BARBARIAN_WILD_MAGIC_TABLE.find((e) => e.roll === activeWildMagicRoll);
    if (surge) {
      customMechanicNotes.push({
        featureId: 'sub-barb-wild-magic',
        label: `Wild Magic Surge #${surge.roll}: ${surge.title}`,
        effect: surge.summary,
      });
      if (surge.roll === 6) {
        customAcBonuses.push({ bonus: 1, label: 'Wild Magic (Protective Lights)' });
      }
    }
  }
  if (lifeClericEntry) {
    customMechanicNotes.push({
      featureId: 'sub-life-disciple',
      label: 'Disciple of Life',
      effect: 'Healing spells restore an extra +2 + spell level Hit Points',
    });
  }
  if (twilightClericEntry) {
    customMechanicNotes.push({
      featureId: 'sub-twilight-vigilant',
      label: 'Vigilant Blessing & Eyes of Night',
      effect: 'Darkvision 300 ft; grant Advantage on next Initiative roll',
    });
  }
  if (twilightSanctuaryActive && twilightClericEntry) {
    customMechanicNotes.push({
      featureId: 'sub-twilight-sanctuary',
      label: 'Twilight Sanctuary (Active)',
      effect: `End of turn: grant 1d6 + ${twilightClericEntry.level} Temp HP or end Charmed/Frightened (30 ft sphere)`,
    });
  }
  if (emboldeningBondActive) {
    customMechanicNotes.push({
      featureId: 'sub-peace-bond',
      label: 'Emboldening Bond (Active)',
      effect: '+1d4 once per turn to an attack roll, ability check, or saving throw while within 30 ft of a bonded ally',
    });
  }
  if (lightClericEntry) {
    customMechanicNotes.push({
      featureId: 'sub-light-warding-flare',
      label: 'Warding Flare',
      effect: 'Reaction (30 ft): impose Disadvantage on an attack roll against you (or an ally at Lv 6+)',
    });
  }
  if (forgeClericEntry) {
    if (forgeBlessingMode === 'armor' && effectiveArmorCategory !== 'none') {
      customAcBonuses.push({ bonus: 1, label: 'Blessing of the Forge' });
    }
    if (forgeClericEntry.level >= 6 && effectiveArmorCategory === 'heavy') {
      customAcBonuses.push({ bonus: 1, label: 'Soul of the Forge' });
    }
    customMechanicNotes.push({
      featureId: 'sub-forge-domain',
      label: 'Blessing of the Forge' + (forgeClericEntry.level >= 6 ? ' & Soul of the Forge' : ''),
      effect: `Grant +1 AC or +1 Weapon to a nonmagical item${
        forgeClericEntry.level >= 6 ? ' · Soul of the Forge: +1 AC in Heavy Armor & Fire Resistance' : ''
      }`,
    });
  }
  if (graveClericEntry) {
    customMechanicNotes.push({
      featureId: 'sub-grave-domain',
      label: 'Circle of Mortality (Grave Domain)',
      effect: 'Healing spells restore maximum possible HP to creatures at 0 HP; Spare the Dying as BA (30 ft)',
    });
  }
  if (tempestClericEntry) {
    customMechanicNotes.push({
      featureId: 'sub-tempest-domain',
      label: 'Destructive Wrath & Wrath of the Storm',
      effect: 'Channel Divinity: maximize Thunder/Lightning damage · Reaction: 2d8 Lightning/Thunder (DEX save)',
    });
  }
  if (warClericEntry) {
    customMechanicNotes.push({
      featureId: 'sub-war-domain',
      label: 'War Priest & Guided Strike',
      effect: `BA weapon/unarmed attack (${Math.max(1, abilities.wis.modifier)}/${warClericIs2024 ? 'SR' : 'LR'}) · Channel Divinity: +10 to hit`,
    });
  }
  if (invokeDuplicityActive) {
    customMechanicNotes.push({
      featureId: 'sub-trickery-duplicity',
      label: 'Invoke Duplicity (Active)',
      effect: 'Advantage on attack rolls when both you and your illusory duplicate are within 5 ft of the target',
    });
  }
  if (blessingTricksterActive) {
    customMechanicNotes.push({
      featureId: 'sub-trickery-blessing',
      label: 'Blessing of the Trickster (Active)',
      effect: 'Advantage on Dexterity (Stealth) checks',
    });
  }
  if (knowledgeClericEntry) {
    customMechanicNotes.push({
      featureId: 'sub-knowledge-domain',
      label: 'Blessings of Knowledge' + (knowledgeClericEntry.level >= 17 ? ' & Visions of the Past' : ''),
      effect: `Double proficiency (Expertise) on 2 Knowledge skills + 2 extra languages${
        knowledgeClericEntry.level >= 17 ? ' · Visions of the Past: object/area reading (1/SR)' : ''
      }`,
    });
  }
  if (natureClericEntry && natureClericEntry.level >= 6) {
    customMechanicNotes.push({
      featureId: 'sub-nature-dampen',
      label: 'Dampen Elements (Nature Domain)',
      effect: 'Reaction (30 ft): grant Resistance to Acid, Cold, Fire, Lightning, or Thunder damage to you or an ally',
    });
  }
  if (orderClericEntry) {
    customMechanicNotes.push({
      featureId: 'sub-order-voice',
      label: 'Voice of Authority (Order Domain)',
      effect: 'When you cast a leveled spell targeting an ally, 1 ally may use their Reaction to make 1 weapon attack',
    });
  }
  if (deathClericEntry) {
    customMechanicNotes.push({
      featureId: 'sub-death-reaper',
      label: 'Reaper & Touch of Death',
      effect: `Necromancy cantrips can target 2 creatures within 5 ft of each other · Touch of Death: +${5 + 2 * deathClericEntry.level} Necrotic`,
    });
  }
  if (sporesDruidEntry && symbioticEntityActive) {
    const haloBase =
      sporesDruidEntry.level >= 14
        ? '2d10'
        : sporesDruidEntry.level >= 10
          ? '2d8'
          : sporesDruidEntry.level >= 6
            ? '2d6'
            : '2d4';
    customMechanicNotes.push({
      featureId: 'sub-spores-symbiotic',
      label: 'Symbiotic Entity (Active)',
      effect: `+1d6 Necrotic on melee weapon hits · Halo of Spores doubled to ${haloBase} Necrotic · ${sporesDruidEntry.level * 4} Temp HP`,
    });
  }
  if (seaDruidEntry && wrathOfTheSeaActive) {
    const seaDice = `${Math.max(1, abilities.wis.modifier)}d6`;
    customMechanicNotes.push({
      featureId: 'sub-sea-wrath',
      label: 'Wrath of the Sea (Active)',
      effect: `${seaDruidEntry.level >= 6 ? '10 ft' : '5 ft'} Emanation: BA ${seaDice} Cold damage & push 15 ft (CON save)${
        seaDruidEntry.level >= 10
          ? ' · Stormborn: Fly speed & Cold/Lightning/Thunder Resistance'
          : ''
      }`,
    });
  }
  if (dreamsDruidEntry) {
    customMechanicNotes.push({
      featureId: 'sub-dreams-balm',
      label: 'Balm of the Summer Court (Circle of Dreams)',
      effect: `${dreamsDruidEntry.level}d6 healing pool (Long Rest): Bonus Action (120 ft) spend up to ${Math.max(1, Math.floor(dreamsDruidEntry.level / 2))} dice + 1 Temp HP per die`,
    });
  }
  if (banneretEntry) {
    customMechanicNotes.push({
      featureId: 'sub-fighter-banneret',
      label: 'Rallying Cry' + (banneretEntry.level >= 10 ? ' & Inspiring Surge' : ''),
      effect: `Second Wind heals up to 3 allies (60 ft) for ${banneretEntry.level} HP${
        banneretEntry.level >= 10
          ? ` · Action Surge grants ${banneretEntry.level >= 18 ? '2 allies' : '1 ally'} a Reaction weapon attack`
          : ''
      }`,
    });
  }
  if (nobleGeniesEntry) {
    customMechanicNotes.push({
      featureId: 'sub-pal-noble-genies',
      label: "Genie's Splendor" + (nobleGeniesEntry.level >= 7 ? ' & Aura of Elemental Shielding' : ''),
      effect: `Unarmored AC 10 + DEX + CHA (Shield allowed)${
        nobleGeniesEntry.level >= 7
          ? ` · Aura Resistance: ${nobleGeniesAuraElement} (switchable start of turn)`
          : ''
      }${
        nobleGeniesEntry.level >= 15
          ? ` · Elemental Rebuke (Reaction): halve dmg & deal 2d10 + ${abilities.cha.modifier}`
          : ''
      }`,
    });
  }
  if (activeStarryForm === 'archer') {
    customMechanicNotes.push({
      featureId: 'sub-stars-archer',
      label: 'Starry Form: Archer (Active)',
      effect: `Bonus Action ranged spell attack (60 ft) for ${starsDieLabel} + ${abilities.wis.modifier} Radiant damage`,
    });
  } else if (activeStarryForm === 'chalice') {
    customMechanicNotes.push({
      featureId: 'sub-stars-chalice',
      label: 'Starry Form: Chalice (Active)',
      effect: `When casting a healing spell with a slot, restore an extra ${starsDieLabel} + ${abilities.wis.modifier} HP (30 ft)`,
    });
  } else if (activeStarryForm === 'dragon') {
    customMechanicNotes.push({
      featureId: 'sub-stars-dragon',
      label: 'Starry Form: Dragon (Active)',
      effect: 'Treat any d20 roll of 9 or lower as a 10 on Concentration saves, INT checks, and WIS checks',
    });
  }
  if (openHandMonkEntry) {
    customMechanicNotes.push({
      featureId: 'sub-open-hand-tech',
      label: 'Open Hand Technique',
      effect: openHandIs2024
        ? 'Flurry of Blows hits can Addle (no OAs), Push 15 ft (STR save), or Topple Prone (DEX save)'
        : 'Flurry of Blows hits can knock Prone (DEX save), Push 15 ft (STR save), or block Reactions',
    });
  }
  if (ancientsPaladinEntry && ancientsPaladinEntry.level >= 7) {
    customMechanicNotes.push({
      featureId: 'sub-pal-aura-warding',
      label: 'Aura of Warding (Lv 7)',
      effect: ancientsIs2024
        ? 'You and allies in your Aura have Resistance to Necrotic, Psychic, and Radiant damage'
        : 'You and allies in your Aura have Resistance to damage from spells',
    });
  }
  if (watchersPaladinEntry && watchersPaladinEntry.level >= 7) {
    customMechanicNotes.push({
      featureId: 'sub-pal-aura-sentinel',
      label: 'Aura of the Sentinel (Lv 7)',
      effect: `+${proficiencyBonus} (PB) bonus to Initiative for you and allies within your Aura`,
    });
  }
  if (devotionPaladinEntry && devotionPaladinEntry.level >= 7) {
    customMechanicNotes.push({
      featureId: 'sub-pal-aura-devotion',
      label: 'Aura of Devotion (Lv 7)',
      effect: 'You and allies within your Aura are Immune to the Charmed condition',
    });
  }
  if (gloryPaladinEntry && gloryPaladinEntry.level >= 7) {
    customMechanicNotes.push({
      featureId: 'sub-pal-aura-alacrity',
      label: 'Aura of Alacrity (Lv 7)',
      effect: '+10 ft walking speed for you and allies starting their turn in your Aura',
    });
  }
  if (conquestPaladinEntry && conquestPaladinEntry.level >= 7) {
    customMechanicNotes.push({
      featureId: 'sub-pal-aura-conquest',
      label: 'Aura of Conquest (Lv 7)',
      effect: `Frightened enemies in your Aura have Speed 0 and take ${Math.floor(conquestPaladinEntry.level / 2)} Psychic damage at start of turn`,
    });
  }
  if (redemptionPaladinEntry && redemptionPaladinEntry.level >= 7) {
    customMechanicNotes.push({
      featureId: 'sub-pal-aura-guardian',
      label: 'Aura of the Guardian (Lv 7)',
      effect: 'Reaction: take the damage dealt to an ally within your Aura instead',
    });
  }
  if (oathbreakerPaladinEntry && oathbreakerPaladinEntry.level >= 7) {
    customMechanicNotes.push({
      featureId: 'sub-pal-aura-hate',
      label: 'Aura of Hate (Lv 7)',
      effect: `+${Math.max(1, abilities.cha.modifier)} (CHA mod) bonus to melee weapon damage rolls`,
    });
  }
  if (gloomStalkerEntry) {
    const gsDice = gloomStalkerEntry.level >= 11 ? '2d8' : '2d6';
    customMechanicNotes.push({
      featureId: 'sub-gloom-stalker',
      label: 'Dread Ambusher (Gloom Stalker)',
      effect: gloomStalkerIs2024
        ? `+${abilities.wis.modifier} WIS to Initiative · Umbral Sight Darkvision · Dreadful Strike (+${gsDice} Psychic)`
        : `+${abilities.wis.modifier} WIS to Initiative · Turn 1: +10 ft Speed & extra weapon attack (+1d8 dmg)`,
    });
  }
  if (swashbucklerEntry) {
    customMechanicNotes.push({
      featureId: 'sub-swashbuckler-rakish',
      label: 'Rakish Audacity (Swashbuckler)',
      effect: `+${abilities.cha.modifier} CHA to Initiative; Sneak Attack eligible in 1v1 melee without an ally`,
    });
  }
  if (assassinEntry) {
    customMechanicNotes.push({
      featureId: 'sub-rogue-assassinate',
      label: 'Assassinate (Assassin)',
      effect: assassinIs2024
        ? `Advantage on Initiative · Advantage vs creatures that haven't acted · +${assassinEntry.level} damage on 1st hit in Round 1`
        : "Advantage on attacks vs creatures that haven't acted; hits against Surprised creatures are automatic Critical Hits",
    });
  }
  if (chronurgyEntry) {
    customMechanicNotes.push({
      featureId: 'sub-wizard-temporal-awareness',
      label: 'Temporal Awareness (Chronurgy)',
      effect: `+${abilities.int.modifier} INT mod to Initiative; Chronal Shift (2/LR Reaction reroll)`,
    });
  }
  if (warMagicEntry) {
    customMechanicNotes.push({
      featureId: 'sub-wizard-war-magic',
      label: 'Tactical Wit & Arcane Deflection (War Magic)',
      effect: `+${abilities.int.modifier} INT mod to Initiative · Reaction: +2 AC against one attack or +4 to a failed saving throw`,
    });
  }
  if (huntersMarkActive) {
    customMechanicNotes.push({
      featureId: 'buff-hunters-mark',
      label: "Hunter's Mark (Active)",
      effect: `+${huntersMarkDie} extra damage on weapon attacks against your marked target${
        huntersMarkDie === '1d10' ? ' (Foe Slayer)' : ''
      }`,
    });
  }
  if (hasDiamondSoul) {
    customMechanicNotes.push({
      featureId: 'class-monk-diamond-soul',
      label: monkIs2024 ? 'Disciplined Survivor (Lv 14)' : 'Diamond Soul (Lv 14)',
      effect: `Proficient in all saving throws (including Death Saves); spend 1 ${monkIs2024 ? 'Focus' : 'Ki'} Point to reroll a failed save`,
    });
  }
  if (hasSlipperyMind) {
    customMechanicNotes.push({
      featureId: 'class-rogue-slippery-mind',
      label: 'Slippery Mind (Lv 15)',
      effect: rogueIs2024
        ? 'Proficiency in Wisdom and Charisma saving throws'
        : 'Proficiency in Wisdom saving throws',
    });
  }
  if (colossusSlayerActive) {
    customMechanicNotes.push({
      featureId: 'buff-colossus-slayer',
      label: 'Colossus Slayer (Active)',
      effect: '+1d8 extra weapon damage once per turn against a creature below its HP maximum',
    });
  }
  if (alchemistEntry && alchemistEntry.level >= 5) {
    customMechanicNotes.push({
      featureId: 'sub-alchemist-savant',
      label: 'Alchemical Savant',
      effect: `+${Math.max(1, abilities.int.modifier)} (INT mod) to Acid, Fire, Necrotic, Poison spell damage & healing spells`,
    });
  }
  if (armorerEntry) {
    customMechanicNotes.push({
      featureId: 'sub-armorer-model',
      label: `Arcane Armor (${armorerModel === 'guardian' ? 'Guardian' : 'Infiltrator'})`,
      effect:
        armorerModel === 'guardian'
          ? `Thunder Gauntlets (1d8 Thunder, Disadv. vs others) · Defensive Field (BA: ${armorerEntry.level} Temp HP)`
          : 'Lightning Launcher (1d6+1d6 Lightning, 90/300 ft) · +5 ft Speed · Dampening Field (Adv. Stealth / cancels Heavy Armor Stealth Disadv.)',
    });
  }
  if (arcaneFirearmActive) {
    customMechanicNotes.push({
      featureId: 'sub-artillerist-firearm',
      label: 'Arcane Firearm (Active)',
      effect: '+1d8 bonus damage on one damage roll of Artificer spells cast through your Arcane Firearm',
    });
  }
  if (battleSmithEntry) {
    customMechanicNotes.push({
      featureId: 'sub-battle-smith-ready',
      label: 'Battle Ready (Battle Smith)',
      effect: 'Proficient with Martial weapons; use INT for attack & damage rolls with magic weapons',
    });
  }
  if (cartographerEntry) {
    customMechanicNotes.push({
      featureId: 'sub-cartographer-atlas',
      label: "Adventurer's Atlas & Mapping Magic (Cartographer)",
      effect: `Magical maps for up to ${1 + Math.max(0, abilities.int.modifier)} creatures; free Faerie Fire (${Math.max(1, abilities.int.modifier)}/LR)${
        cartographerEntry.level >= 5
          ? ` · Guided Precision (+${Math.max(1, abilities.int.modifier)} INT dmg on Cartographer spells / Faerie Fire targets; unbreakable Faerie Fire conc.)`
          : ''
      }`,
    });
  }
  if (berserkerEntry && frenzyActive) {
    customMechanicNotes.push({
      featureId: 'sub-berserker-frenzy',
      label: 'Frenzy (Active)',
      effect: berserkerIs2024
        ? `While Raging & Reckless: +${rageDamageBonus}d6 extra damage on the first hit each turn`
        : 'Bonus Action melee weapon attack while Raging (gain 1 level of Exhaustion when Rage ends)',
    });
  }
  if (worldTreeEntry && rageActive) {
    customMechanicNotes.push({
      featureId: 'sub-world-tree-vitality',
      label: 'Vitality of the Tree (Active)',
      effect: `Gain ${worldTreeEntry.level} Temp HP on Rage; at start of turn grant an ally within 10 ft ${rageDamageBonus}d6 Temp HP`,
    });
  }
  if (ancestralGuardianEntry) {
    const shieldDice =
      ancestralGuardianEntry.level >= 14
        ? '4d6'
        : ancestralGuardianEntry.level >= 10
          ? '3d6'
          : ancestralGuardianEntry.level >= 6
            ? '2d6'
            : null;
    customMechanicNotes.push({
      featureId: 'sub-ancestral-guardian',
      label: 'Ancestral Protectors' + (shieldDice ? ' & Spirit Shield' : ''),
      effect: `While Raging, 1st target hit has Disadv. vs others & allies resist its damage${
        shieldDice ? ` · Spirit Shield (Reaction, 30 ft): reduce damage by ${shieldDice}` : ''
      }`,
    });
  }
  if (stormHeraldEntry && rageActive) {
    const stormLv = stormHeraldEntry.level;
    const desertDmg = stormLv >= 20 ? 6 : stormLv >= 15 ? 5 : stormLv >= 10 ? 4 : stormLv >= 5 ? 3 : 2;
    const seaDice = stormLv >= 20 ? '4d6' : stormLv >= 15 ? '3d6' : stormLv >= 10 ? '2d6' : '1d6';
    const tundraTemp = stormLv >= 20 ? 6 : stormLv >= 15 ? 5 : stormLv >= 10 ? 4 : stormLv >= 5 ? 3 : 2;
    customMechanicNotes.push({
      featureId: 'sub-storm-herald',
      label: `Storm Aura: ${stormHeraldAura.charAt(0).toUpperCase() + stormHeraldAura.slice(1)} (Active)`,
      effect:
        stormHeraldAura === 'desert'
          ? `10 ft aura: creatures take ${desertDmg} Fire damage (Bonus Action)`
          : stormHeraldAura === 'sea'
            ? `10 ft aura: 1 target takes ${seaDice} Lightning (DEX save DC ${8 + proficiencyBonus + abilities.con.modifier})`
            : `10 ft aura: chosen allies gain ${tundraTemp} Temp HP (Bonus Action)`,
    });
  }
  if (battleragerEntry) {
    customMechanicNotes.push({
      featureId: 'sub-battlerager',
      label: 'Battlerager Armor',
      effect: `Bonus Action Spiked Armor attack (1d4 + STR) while Raging${
        battleragerEntry.level >= 6
          ? ` · Reckless Abandon: gain ${Math.max(1, abilities.con.modifier)} Temp HP when using Reckless Attack`
          : ''
      }`,
    });
  }
  if (danceBardEntry) {
    customMechanicNotes.push({
      featureId: 'sub-dance-bard',
      label: 'Dazzling Footwork (College of Dance)',
      effect: `Unarmored AC 10 + DEX + CHA (${10 + abilities.dex.modifier + abilities.cha.modifier}); Unarmed Strikes use BI die (${bardBiDie.label}) + DEX`,
    });
  }
  if (eloquenceBardEntry) {
    customMechanicNotes.push({
      featureId: 'sub-eloquence-bard',
      label: 'Silver Tongue & Unsettling Words',
      effect: `Min 10 on Persuasion & Deception d20 rolls · BA (1 BI): subtract ${bardBiDie.label} from a creature's next saving throw`,
    });
  }
  if (valorBardEntry) {
    customMechanicNotes.push({
      featureId: 'sub-valor-bard',
      label: 'Combat Inspiration (College of Valor)',
      effect: `Allies can add BI die (${bardBiDie.label}) to weapon damage or Reaction AC vs an attack`,
    });
  }
  if (swordsBardEntry) {
    customMechanicNotes.push({
      featureId: 'sub-swords-bard',
      label: 'Blade Flourish (College of Swords)',
      effect: `+10 ft speed on Attack action; spend 1 BI (${bardBiDie.label}${swordsBardEntry.level >= 14 ? ' or free d6' : ''}) for Defensive (+AC), Slashing (cleave), or Mobile (push)`,
    });
  }
  if (creationBardEntry) {
    customMechanicNotes.push({
      featureId: 'sub-creation-bard',
      label: 'Mote of Potential (College of Creation)',
      effect: `BI (${bardBiDie.label}): Check = roll twice take higher · Attack = 5 ft Thunder burst · Save = BI + ${Math.max(1, abilities.cha.modifier)} Temp HP`,
    });
  }
  if (whispersBardEntry && psychicBladesActive) {
    customMechanicNotes.push({
      featureId: 'sub-whispers-blades',
      label: 'Psychic Blades (Active)',
      effect: `+${psychicBladesDice} Psychic damage on weapon hit (1 Bardic Inspiration, 1/turn)`,
    });
  }
  if (moonBardEntry) {
    customMechanicNotes.push({
      featureId: 'sub-moon-bard',
      label: "Moon's Inspiration (College of the Moon)",
      effect: `Inspired Eclipse (BA give BI: Invisible + 30 ft teleport) · Lunar Vitality (heal with ${bardBiDie.label})${
        moonBardEntry.level >= 6 ? ' · Blessing of Moonlight (Moonbeam always prepared)' : ''
      }`,
    });
  }
  if (agileParryActive) {
    customAcBonuses.push({ bonus: 2, label: 'Agile Parry' });
    customMechanicNotes.push({
      featureId: 'sub-kensei-agile-parry',
      label: 'Agile Parry (Active)',
      effect: '+2 AC while holding a melee Kensei weapon after making an Unarmed Strike',
    });
  }
  if (wrathOfTheWildActive) {
    customAcBonuses.push({ bonus: hollowWardenAcBonus, label: 'Ancient Armor (Wrath of the Wild)' });
    customMechanicNotes.push({
      featureId: 'sub-hollow-warden-wrath',
      label: 'Wrath of the Wild (Active)',
      effect: `+${hollowWardenAcBonus} AC · 10 ft Unnerving Aura (WIS save or Frightened) · Prowling Retribution OA`,
    });
  }
  if (hollowWardenEntry && hollowWardenEntry.level >= 7) {
    customMechanicNotes.push({
      featureId: 'sub-hollow-warden-might',
      label: 'Hungering Might (Hollow Warden)',
      effect: `+${Math.max(1, abilities.wis.modifier)} (WIS mod) to Constitution saving throws; while Bloodied & in Wrath of the Wild, heal 1d10 + WIS on hit (1/turn)`,
    });
  }
  if (elementalAttunementActive) {
    customMechanicNotes.push({
      featureId: 'sub-monk-elements-2024',
      label: `Elemental Attunement — ${monkElementType} (Active)`,
      effect: `+10 ft Reach on Unarmed Strikes · ${monkElementType} damage · 10 ft Push/Pull (STR save)`,
    });
  }
  if (astralArmsActive) {
    customMechanicNotes.push({
      featureId: 'sub-monk-astral-arms',
      label: 'Arms of the Astral Self (Active)',
      effect: 'Use WIS for Unarmed Strike attack/damage (+5 ft Reach, Force damage) and STR checks & saves',
    });
  }
  if (drunkenMasterEntry) {
    customMechanicNotes.push({
      featureId: 'sub-monk-drunken-technique',
      label: 'Drunken Technique (Drunken Master)',
      effect: 'Flurry of Blows grants the benefits of Disengage and +10 ft walking speed until end of turn',
    });
  }
  if (feyWandererEntry) {
    customMechanicNotes.push({
      featureId: 'sub-fey-wanderer-glamour',
      label: 'Otherworldly Glamour (Fey Wanderer)',
      effect: `+${Math.max(1, abilities.wis.modifier)} (WIS mod, min +1) to all Charisma checks`,
    });
  }
  if (winterWalkerEntry) {
    customMechanicNotes.push({
      featureId: 'sub-winter-walker',
      label: "Frigid Explorer & Hunter's Rime (Winter Walker)",
      effect: `Cold Resistance · Polar Strikes (+${winterWalkerPolarDice} Cold, ignores Cold Resistance) · Hunter's Mark grants 1d10 + ${winterWalkerEntry.level} Temp HP & blocks Disengage`,
    });
  }
  if (thiefEntry) {
    customMechanicNotes.push({
      featureId: 'sub-rogue-thief',
      label: 'Fast Hands & Second-Story Work (Thief)',
      effect: `Cunning Action: Sleight of Hand / Use an Object · Climb Speed = Walk Speed · +${Math.max(0, abilities.dex.modifier)} ft running jump`,
    });
  }
  if (scoutEntry) {
    customMechanicNotes.push({
      featureId: 'sub-rogue-scout',
      label: 'Skirmisher & Survivalist (Scout)',
      effect: 'Reaction: move up to half speed (no OAs) when an enemy ends its turn within 5 ft · Expertise in Nature & Survival',
    });
  }
  if (inquisitiveEntry) {
    customMechanicNotes.push({
      featureId: 'sub-rogue-inquisitive',
      label: 'Ear for Deceit & Insightful Fighting',
      effect: 'Min 8 on Insight checks to detect lies · Bonus Action Insight vs Deception to enable Sneak Attack without Advantage',
    });
  }
  if (mastermindEntry) {
    customMechanicNotes.push({
      featureId: 'sub-rogue-mastermind',
      label: 'Master of Tactics (Mastermind)',
      effect: 'Use the Help action as a Bonus Action at 30 ft range for ally attacks',
    });
  }
  if (scionEntry) {
    customMechanicNotes.push({
      featureId: 'sub-rogue-scion',
      label: `Dread Allegiance: ${scionSpec.label} (Scion of the Three)`,
      effect: `${scionSpec.resistance} Resistance & ${scionSpec.cantrip} cantrip · Bloodthirst Reaction teleport + melee atk${
        scionEntry.level >= 9 ? ' · Strike Fear (1d6 Cunning Strike: Frighten)' : ''
      }${scionEntry.level >= 17 ? ' · Murderous Intent (treat 1s & 2s on Sneak Attack as 3)' : ''}`,
    });
  }
  if (divineSoulEntry) {
    customMechanicNotes.push({
      featureId: 'sub-sorc-divine-soul',
      label: `Divine Magic (${divineSoulSpec.label})`,
      effect: `Cleric spell list unlocked · Bonus spell: ${divineSoulSpec.spellName} · Favored by the Gods (+2d4, 1/SR)`,
    });
  }
  if (shadowSorcEntry) {
    customMechanicNotes.push({
      featureId: 'sub-sorc-shadow',
      label: 'Eyes of the Dark & Strength of the Grave',
      effect: `120 ft Darkvision · 1/LR CHA save (DC 5 + dmg) to drop to 1 HP${
        shadowSorcEntry.level >= 6 ? ' · Hound of Ill Omen (3 SP: target has Disadv. on saves vs your spells)' : ''
      }`,
    });
  }
  if (lunarSorcEntry) {
    customMechanicNotes.push({
      featureId: 'sub-sorc-lunar',
      label: `Lunar Embodiment — ${lunarPhaseSpec.label}`,
      effect: `Active schools: ${lunarPhaseSpec.schools} · Moon Fire (Sacred Flame can target 2 creatures within 5 ft)`,
    });
  }
  if (stormSorcEntry) {
    customMechanicNotes.push({
      featureId: 'sub-sorc-storm',
      label: 'Tempestuous Magic' + (stormSorcEntry.level >= 6 ? ' & Heart of the Storm' : ''),
      effect: `BA before/after leveled spell: fly 10 ft without OAs${
        stormSorcEntry.level >= 6
          ? ` · Lightning & Thunder Resistance · +${Math.floor(stormSorcEntry.level / 2)} AoE dmg (10 ft) on Lightning/Thunder cast`
          : ''
      }`,
    });
  }
  if (spellfireSorcEntry) {
    const honed = spellfireSorcEntry.level >= 14;
    const bolsteringFlat = Math.max(1, abilities.cha.modifier) + (honed ? spellfireSorcEntry.level : 0);
    customMechanicNotes.push({
      featureId: 'sub-sorc-spellfire',
      label: 'Spellfire Burst (Spellfire Sorcery)',
      effect: `Spend SP: Bolstering Flames (1d4 + ${bolsteringFlat} Temp HP) or Radiant Fire (${honed ? '1d8' : '1d4'} Fire/Radiant)${
        spellfireSorcEntry.level >= 6 ? ' · Absorb Spells (Counterspell prepared; regain 1d4 SP on failed save)' : ''
      }`,
    });
  }
  if (hexbladeEntry) {
    customMechanicNotes.push({
      featureId: 'sub-warlock-hexblade',
      label: "Hex Warrior & Hexblade's Curse",
      effect: `Medium Armor, Shields, Martial Weapons · Use CHA for non-two-handed weapons${
        hexbladeCurseActive
          ? ` · Curse Active: Crit 19–20, +${proficiencyBonus} dmg, heal ${Math.max(1, hexbladeEntry.level + abilities.cha.modifier)} on kill`
          : ''
      }`,
    });
  }
  if (fiendWarlockEntry) {
    customMechanicNotes.push({
      featureId: 'sub-warlock-fiend',
      label: "Dark One's Blessing (The Fiend)",
      effect: `Gain ${Math.max(1, abilities.cha.modifier + fiendWarlockEntry.level)} Temp HP when a hostile creature drops to 0 HP${
        fiendWarlockEntry.level >= 6 ? " · Dark One's Own Luck (+1d10 to check or save)" : ''
      }`,
    });
  }
  if (celestialWarlockEntry) {
    customMechanicNotes.push({
      featureId: 'sub-warlock-celestial',
      label: 'Healing Light' + (celestialWarlockEntry.level >= 6 ? ' & Radiant Soul' : ''),
      effect: `${1 + celestialWarlockEntry.level}d6 BA healing pool (60 ft)${
        celestialWarlockEntry.level >= 6
          ? ` · Radiant Resistance & +${Math.max(1, abilities.cha.modifier)} (CHA) to Radiant/Fire spell damage`
          : ''
      }`,
    });
  }
  if (genieWarlockEntry) {
    customMechanicNotes.push({
      featureId: 'sub-warlock-genie',
      label: `Genie Patron (${genieSpec.label})`,
      effect: `Genie's Wrath: +${proficiencyBonus} ${genieSpec.damageType} damage once/turn${
        genieWarlockEntry.level >= 6
          ? ` · ${genieSpec.damageType} Resistance & PB/LR 30 ft Fly (Hover)`
          : ''
      }`,
    });
  }
  if (fathomlessWarlockEntry) {
    customMechanicNotes.push({
      featureId: 'sub-warlock-fathomless',
      label: 'Gift of the Sea & Tentacle of the Deeps',
      effect: `40 ft Swim Speed & breathe underwater · BA Tentacle (${fathomlessWarlockEntry.level >= 10 ? '2d8' : '1d8'} Cold & −10 ft speed)${
        fathomlessWarlockEntry.level >= 6 ? ' · Cold Resistance & Guardian Coil (Reaction −1d8/2d8 dmg)' : ''
      }`,
    });
  }
  if (pyromancerSorcEntry) {
    const heartDmg = Math.max(1, Math.floor(pyromancerSorcEntry.level / 2));
    customMechanicNotes.push({
      featureId: 'sub-sorc-pyromancer',
      label: 'Heart of Fire (Pyromancer)',
      effect: `Leveled Fire spell erupts (10 ft): ${heartDmg} Fire dmg${
        pyromancerSorcEntry.level >= 6 ? ' · Fire in the Veins (Fire Res. & spells ignore Fire Res.)' : ''
      }${
        pyromancerSorcEntry.level >= 14
          ? ` · Pyromancer's Fury (Reaction: ${pyromancerSorcEntry.level} Fire dmg on melee hit)`
          : ''
      }${
        pyromancerSorcEntry.level >= 18
          ? ' · Fiery Soul (Fire Immunity & treat enemy Fire Immunity as Resistance)'
          : ''
      }`,
    });
  }
  if (archfeyWarlockEntry) {
    customMechanicNotes.push({
      featureId: 'sub-warlock-archfey',
      label: archfeyIs2024 ? 'Steps of the Fey (Archfey)' : 'Fey Presence (Archfey)',
      effect: archfeyIs2024
        ? `${Math.max(1, abilities.cha.modifier)}/LR free Misty Step with Refreshing (1d10 Temp HP) or Taunting Step`
        : 'Action (1/SR): 10 ft cube WIS save or Charmed/Frightened until end of next turn',
    });
  }
  if (gooWarlockEntry) {
    customMechanicNotes.push({
      featureId: 'sub-warlock-goo',
      label: 'Awakened Mind (Great Old One)',
      effect: gooIs2024
        ? 'Telepathy 30 ft · Psychic Spells: deal Psychic damage & cast Enchantment/Illusion without V/S components'
        : `Telepathy 30 ft${gooWarlockEntry.level >= 6 ? ' · Entropic Ward (1/SR Reaction: impose Disadv., gain Adv. on miss)' : ''}`,
    });
  }
  if (undeadWarlockEntry) {
    customMechanicNotes.push({
      featureId: 'sub-warlock-undead',
      label: `Form of Dread${undeadFormActive ? ' (Active)' : ''}`,
      effect: `BA (PB/LR): 1d10 + ${undeadWarlockEntry.level} Temp HP · 1/turn Frighten on hit (WIS save) · Immune to Frightened`,
    });
  }
  if (undyingWarlockEntry) {
    customMechanicNotes.push({
      featureId: 'sub-warlock-undying',
      label: 'Among the Dead (The Undying)',
      effect: `Spare the Dying cantrip · Adv. on saves vs Disease · Undead must make WIS save to target you${
        undyingWarlockEntry.level >= 6 ? ' · Defy Death (1/LR heal on Death Save / Spare the Dying)' : ''
      }`,
    });
  }
  if (vestigeWarlockEntry) {
    const domLabel = vestigeDomainSpec.label;
    customMechanicNotes.push({
      featureId: 'sub-warlock-vestige',
      label: `Vestige Patron (${vestigeTypeSpec.label} · ${domLabel} Domain)`,
      effect: `Vestige Companion (${vestigeTypeSpec.damageType}) · ${domLabel} Domain spells always prepared${
        vestigeWarlockEntry.level >= 6
          ? ` · Vestige Power (${vestigeTypeSpec.damageType} Resistance within 30 ft & SR Divine Power)`
          : ''
      }`,
    });
  }
  if (evocationEntry) {
    const hasSculpt = evocationIs2024 ? evocationEntry.level >= 6 : true;
    const hasPotent = evocationIs2024 ? true : evocationEntry.level >= 6;
    const parts: string[] = [];
    if (hasSculpt) parts.push('Sculpt Spells (protect 1 + spell lv allies)');
    if (hasPotent) parts.push('Potent Cantrip (half dmg on successful save)');
    if (evocationEntry.level >= 10) {
      parts.push(`Empowered Evocation (+${Math.max(1, abilities.int.modifier)} INT to 1 Evocation dmg roll)`);
    }
    customMechanicNotes.push({
      featureId: 'sub-wiz-evocation',
      label: evocationIs2024 ? 'Evoker' : 'School of Evocation',
      effect: parts.join(' · '),
    });
  }
  if (scribesEntry) {
    customMechanicNotes.push({
      featureId: 'sub-wiz-scribes',
      label: 'Awakened Spellbook (Order of Scribes)',
      effect: `Swap leveled Wizard spell damage type to any damage type in another spellbook spell of the same level${
        scribesEntry.level >= 6 ? ' · Manifest Mind (cast spells from spectral mind space, PB/LR)' : ''
      }`,
    });
  }
  if (necromancyEntry) {
    customMechanicNotes.push({
      featureId: 'sub-wiz-necromancy',
      label: 'Grim Harvest' + (necromancyEntry.level >= 6 ? ' & Undead Thralls' : ''),
      effect: `Kill with leveled spell: heal 2× spell lv (3× for Necromancy)${
        necromancyEntry.level >= 6
          ? ` · Undead Thralls: +${necromancyEntry.level} HP & +${proficiencyBonus} weapon damage`
          : ''
      }`,
    });
  }
  if (illusionEntry) {
    customMechanicNotes.push({
      featureId: 'sub-wiz-illusion',
      label: illusionIs2024 ? 'Improved Illusions (Illusionist)' : 'Improved Minor Illusion (Illusion)',
      effect: illusionIs2024
        ? `Cast Illusion spells without Verbal components & +60 ft range · BA Minor Illusion${
            illusionEntry.level >= 6 ? ' · Phantasmal Creatures (free Summon Beast / Fey)' : ''
          }${illusionEntry.level >= 10 ? ' · Illusory Self (1/SR Reaction: negate hit)' : ''}`
        : `Minor Illusion creates both sound and image${
            illusionEntry.level >= 6 ? ' · Malleable Illusions (Action: reshape ongoing illusion)' : ''
          }${illusionEntry.level >= 10 ? ' · Illusory Self (1/SR Reaction: negate hit)' : ''}`,
    });
  }
  if (conjurationEntry) {
    const hasBenign = conjurationEntry.level >= (conjurationIs2024 ? 3 : 6);
    customMechanicNotes.push({
      featureId: 'sub-wiz-conjuration',
      label: conjurationIs2024 ? 'Conjurer' : 'School of Conjuration',
      effect: `${conjurationIs2024 ? 'Conjuration Savant' : 'Minor Conjuration'}${
        hasBenign ? ' · Benign Transposition (1/LR 30 ft teleport/swap)' : ''
      }${conjurationEntry.level >= 10 ? ' · Focused Conjuration (damage cannot break Conjuration Concentration)' : ''}`,
    });
  }
  if (enchantmentEntry) {
    const hasSplit = enchantmentEntry.level >= (enchantmentIs2024 ? 6 : 10);
    const hasInstinctive = enchantmentEntry.level >= (enchantmentIs2024 ? 10 : 6);
    customMechanicNotes.push({
      featureId: 'sub-wiz-enchantment',
      label: enchantmentIs2024 ? 'Enchanter' : 'School of Enchantment',
      effect: `${
        enchantmentIs2024
          ? 'Hypnotic Presence (Action, 10 ft: WIS save or Charmed & Incapacitated)'
          : 'Hypnotic Gaze (Action, 5 ft: WIS save or Charmed & Incapacitated)'
      }${hasSplit ? ' · Split Enchantment (target 2nd creature with single-target Enchantment)' : ''}${
        hasInstinctive ? ' · Instinctive Charm (Reaction, 30 ft: WIS save or redirect attack)' : ''
      }`,
    });
  }
  if (transmutationHasStone) {
    const stoneLabels: Record<TransmutersStoneMode, string> = {
      darkvision: 'Darkvision 60 ft',
      speed: '+10 ft Walking Speed',
      'con-save': 'CON Save Proficiency',
      acid: 'Acid Resistance',
      cold: 'Cold Resistance',
      fire: 'Fire Resistance',
      lightning: 'Lightning Resistance',
      thunder: 'Thunder Resistance',
    };
    customMechanicNotes.push({
      featureId: 'sub-wiz-transmutation',
      label: `Transmuter's Stone (${stoneLabels[transmutersStone]})`,
      effect: `Active stone effect: ${stoneLabels[transmutersStone]} (changeable on Transmutation spell cast)`,
    });
  }
  if (graviturgyEntry) {
    customMechanicNotes.push({
      featureId: 'sub-wiz-graviturgy',
      label: `Adjust Density${adjustDensityActive ? ` (${adjustDensityMode === 'halve' ? 'Halve' : 'Double'})` : ''}`,
      effect: `Halve (+10 ft Speed, Disadv. STR) or Double (−10 ft Speed, Adv. STR)${
        graviturgyEntry.level >= 6 ? ' · Gravity Well (move target 5 ft when spell hits or fails save)' : ''
      }`,
    });
  }
  if (recklessActive) {
    customMechanicNotes.push({
      featureId: 'buff-reckless',
      label: 'Reckless Attack (Active)',
      effect: 'Advantage on STR melee attacks; attack rolls against you have Advantage',
    });
  }
  if (sneakAttackActive) {
    customMechanicNotes.push({
      featureId: 'buff-sneak-attack',
      label: 'Sneak Attack (Active)',
      effect: `+${sneakAttackDice}d6 damage on eligible Finesse and Ranged weapon attacks (1/turn)`,
    });
  }
  const bladesongBlockedByGear =
    effectiveArmorCategory === 'medium' ||
    effectiveArmorCategory === 'heavy' ||
    effectiveHasShield;
  const bladesongEffective = bladesongActive && !bladesongBlockedByGear;

  if (bladesongActive) {
    if (bladesongBlockedByGear) {
      customMechanicNotes.push({
        featureId: 'buff-bladesong-blocked',
        label: 'Bladesong (Suppressed)',
        effect:
          'Bladesong ends and provides no bonuses while wearing Medium/Heavy armor or wielding a Shield',
      });
    } else {
      customAcBonuses.push({ bonus: bladesongBonus, label: 'Bladesong' });
      customMechanicNotes.push({
        featureId: 'buff-bladesong',
        label: 'Bladesong (Active)',
        effect: `+${bladesongBonus} AC, +10 ft Speed, +${bladesongBonus} to Concentration saves, Advantage on Acrobatics`,
      });
    }
  }
  if (shieldOfFaithActive) {
    customAcBonuses.push({ bonus: 2, label: 'Shield of Faith' });
    customMechanicNotes.push({
      featureId: 'buff-shield-of-faith',
      label: 'Shield of Faith (Active)',
      effect: '+2 bonus to AC',
    });
  }
  if (blessActive) {
    customMechanicNotes.push({
      featureId: 'buff-bless',
      label: 'Bless (Active)',
      effect: '+1d4 to all Attack Rolls and Saving Throws',
    });
  }
  if (mageArmorActive && effectiveArmorCategory === 'none') {
    customMechanicNotes.push({
      featureId: 'buff-mage-armor',
      label: 'Mage Armor (Active)',
      effect: `Base AC 13 + DEX (${13 + abilities.dex.modifier}) while unarmored`,
    });
  }

  // R12: Multiclass Extra Attack non-stacking notice (PHB Multiclassing)
  const extraAttackSources: string[] = [];
  if (barbLevel >= 5) extraAttackSources.push('Barbarian Lv 5');
  if ((classLevels['fighter'] ?? 0) >= 5) extraAttackSources.push('Fighter Lv 5');
  if (monkLevel >= 5) extraAttackSources.push('Monk Lv 5');
  if ((classLevels['paladin'] ?? 0) >= 5) extraAttackSources.push('Paladin Lv 5');
  if (rangerLevel >= 5) extraAttackSources.push('Ranger Lv 5');
  if (valorBardEntry && valorBardEntry.level >= 6) extraAttackSources.push('College of Valor Lv 6');
  if (swordsBardEntry && swordsBardEntry.level >= 6) extraAttackSources.push('College of Swords Lv 6');
  if (hasBladesinger && (classLevels['wizard'] ?? 0) >= 6) extraAttackSources.push('Bladesinging Lv 6');
  if (armorerEntry && armorerEntry.level >= 5) extraAttackSources.push('Armorer Lv 5');
  if (battleSmithEntry && battleSmithEntry.level >= 5) extraAttackSources.push('Battle Smith Lv 5');
  if (normalizedOptIds.has('thirsting-blade')) extraAttackSources.push('Thirsting Blade');
  if (extraAttackSources.length >= 2) {
    customMechanicNotes.push({
      featureId: 'multiclass-extra-attack',
      label: 'Extra Attack (Non-Stacking)',
      effect: `Multiple Extra Attack features (${extraAttackSources.join(', ')}) do not stack — only the highest number of attacks applies (PHB Multiclassing).`,
    });
  }

  // 6. Proficiencies & Armor Proficiency Enforcement
  const isLegacySub = (entry: ResolvedClassEntry | null) =>
    Boolean(entry && !isSubclass2024(entry.subclass, state.ruleset));
  const rawArmorProfs: string[] = [
    ...startingClass.cls.armorProficiencies,
    ...(species?.armorProficiencies ?? []),
    ...(subOption?.armorProficiencies ?? []),
    ...(clericDivineOrder === 'protector' ? ['heavy'] : []),
    ...(druidPrimalOrder === 'warden' ? ['medium'] : []),
    ...(armorerEntry ? ['heavy'] : []),
    ...(isLegacySub(twilightClericEntry) ||
    isLegacySub(forgeClericEntry) ||
    isLegacySub(tempestClericEntry) ||
    isLegacySub(warClericEntry) ||
    isLegacySub(natureClericEntry) ||
    isLegacySub(orderClericEntry)
      ? ['heavy']
      : []),
    ...(valorBardEntry ? ['medium', 'shields'] : []),
    ...(swordsBardEntry ? ['medium'] : []),
    ...(hexbladeEntry ? ['medium', 'shields'] : []),
  ];
  const rawWeaponProfs: string[] = [
    ...startingClass.cls.weaponProficiencies,
    ...(species?.weaponProficiencies ?? []),
    ...(subOption?.weaponProficiencies ?? []),
    ...(clericDivineOrder === 'protector' || druidPrimalOrder === 'warden' ? ['martial'] : []),
    ...(battleSmithEntry || valorBardEntry || hexbladeEntry ? ['martial'] : []),
    ...(isLegacySub(twilightClericEntry) ||
    isLegacySub(tempestClericEntry) ||
    isLegacySub(warClericEntry) ||
    isLegacySub(deathClericEntry)
      ? ['martial']
      : []),
    ...(swordsBardEntry ? ['scimitar'] : []),
    ...kenseiWeaponNames,
  ];
  // Selected tool/instrument/gaming set proficiencies from Background, Class & Feat choice slots
  const bgToolChoiceSpecs = getBackgroundToolChoiceSpecs(background);
  const classToolChoiceSpecs = getClassToolChoiceSpecs(resolvedClasses);
  const featToolChoiceSpecs = getFeatToolChoiceSpecs(
    activeFeats,
    state.ruleset,
    normalizeOverlayFeatureId
  );
  const replacedGenericToolPlaceholders = new Set<string>();
  const allGenericToolPlaceholders = new Set<string>();
  const chosenToolProfs: string[] = [];

  for (const spec of [...bgToolChoiceSpecs, ...classToolChoiceSpecs]) {
    if (spec.replacesGenericPlaceholders) {
      for (const placeholder of spec.replacesGenericPlaceholders) {
        allGenericToolPlaceholders.add(placeholder.toLowerCase());
      }
    }
    const picked = readSelection(state.choices.selections, spec.slotId).slice(0, spec.count);
    if (picked.length > 0 && spec.replacesGenericPlaceholders) {
      for (const placeholder of spec.replacesGenericPlaceholders) {
        replacedGenericToolPlaceholders.add(placeholder.toLowerCase());
      }
    }
    for (const toolId of picked) {
      chosenToolProfs.push(toolId);
    }
  }

  for (const spec of featToolChoiceSpecs) {
    const picked = readSelection(state.choices.selections, spec.slotId).slice(0, spec.count);
    for (const toolId of picked) {
      chosenToolProfs.push(toolId);
    }
  }

  // Skilled feat: non-skill entries in `feat-skilled-proficiencies` are Tool proficiencies
  const skilledFeatCount = activeFeats.filter(
    (f) => normalizeOverlayFeatureId(f.id || f.name) === 'skilled'
  ).length;
  const skilledPickedRaw =
    skilledFeatCount > 0
      ? readSelection(state.choices.selections, 'feat-skilled-proficiencies').slice(
          0,
          skilledFeatCount * 3
        )
      : [];
  for (const entryId of skilledPickedRaw) {
    if (!entryId.startsWith('skill:')) {
      chosenToolProfs.push(entryId);
    }
  }

  // Fixed tool proficiencies granted by Chef & Poisoner feats
  const activeFeatNormSet = new Set(
    activeFeats.map((f) => normalizeOverlayFeatureId(f.id || f.name))
  );
  const fixedFeatToolProfs: string[] = [
    ...(activeFeatNormSet.has('chef') ? ["Cook's Utensils"] : []),
    ...(activeFeatNormSet.has('poisoner') ? ["Poisoner's Kit"] : []),
  ];

  const multiclassToolProfs: string[] = [];
  for (const entry of resolvedClasses) {
    if (entry.isStarting) continue;
    rawArmorProfs.push(...entry.cls.multiclassProficiencies.armor);
    rawWeaponProfs.push(...entry.cls.multiclassProficiencies.weapons);
    multiclassToolProfs.push(...entry.cls.multiclassProficiencies.tools);
  }

  const startingClassFixedToolProfs = getStartingClassFixedToolProfs(
    startingClass?.cls,
    state.ruleset
  );

  const fixedToolProfList: string[] = [
    ...(background?.toolProficiencies ?? []).filter(
      (t) => !allGenericToolPlaceholders.has(t.trim().toLowerCase())
    ),
    ...startingClassFixedToolProfs,
    ...multiclassToolProfs.filter(
      (t) => !allGenericToolPlaceholders.has(t.trim().toLowerCase())
    ),
    ...fixedFeatToolProfs,
    ...(cartographerEntry ? ["Calligrapher's Supplies", "Cartographer's Tools"] : []),
    ...(forgeClericEntry ? ["Smith's Tools"] : []),
    ...(drunkenMasterEntry ? ["Brewer's Supplies"] : []),
    ...(mastermindEntry ? ['Disguise Kit', 'Forgery Kit'] : []),
    ...(phantomEntry && !SKILLS.some((s) => s.key === phantomWhisperProficiency)
      ? [phantomWhisperProficiency]
      : []),
  ];
  const fixedToolProficiencies = new Set<string>(
    fixedToolProfList.map((t) => formatToolProficiencyLabel(t).toLowerCase()).filter(Boolean)
  );

  const rawToolProfs: string[] = [
    ...(background?.toolProficiencies ?? []).filter(
      (t) => !replacedGenericToolPlaceholders.has(t.trim().toLowerCase())
    ),
    ...startingClassFixedToolProfs,
    ...multiclassToolProfs.filter(
      (t) => !replacedGenericToolPlaceholders.has(t.trim().toLowerCase())
    ),
    ...chosenToolProfs,
    ...fixedFeatToolProfs,
    ...(cartographerEntry ? ["Calligrapher's Supplies", "Cartographer's Tools"] : []),
    ...(forgeClericEntry ? ["Smith's Tools"] : []),
    ...(drunkenMasterEntry ? ["Brewer's Supplies"] : []),
    ...(mastermindEntry ? ['Disguise Kit', 'Forgery Kit', 'Gaming Set'] : []),
    ...(phantomEntry && !SKILLS.some((s) => s.key === phantomWhisperProficiency)
      ? [phantomWhisperProficiency]
      : []),
  ];

  const armorProficiencies = computeArmorProficiencies(
    rawArmorProfs,
    activeFeatures,
    overlays.armorProficiencyGrants
  );

  const nonProficientEquippedNames: string[] = [];
  const spellcastingBlockedReasons: string[] = [];

  const ARMOR_CATEGORY_LABELS: Record<'light' | 'medium' | 'heavy', string> = {
    light: 'Light Armor',
    medium: 'Medium Armor',
    heavy: 'Heavy Armor',
  };

  if (equippedArmorItem && equippedArmorItem.armorCategory) {
    if (!armorProficiencies[equippedArmorItem.armorCategory]) {
      nonProficientEquippedNames.push(equippedArmorItem.name);
      if (equippedArmorItem.armorCategory !== 'shield') {
        spellcastingBlockedReasons.push(
          `Wearing ${ARMOR_CATEGORY_LABELS[equippedArmorItem.armorCategory]} without proficiency`
        );
      }
    }
  } else if (useLegacyArmor && legacyPreset.category !== 'none') {
    if (!armorProficiencies[legacyPreset.category]) {
      nonProficientEquippedNames.push(legacyPreset.name.split(' (')[0]);
      spellcastingBlockedReasons.push(
        `Wearing ${ARMOR_CATEGORY_LABELS[legacyPreset.category]} without proficiency`
      );
    }
  }
  if (effectiveHasShield && !armorProficiencies.shield) {
    nonProficientEquippedNames.push(equippedShieldItem?.name ?? 'Shield');
    spellcastingBlockedReasons.push('Using a Shield without proficiency');
  }

  if (rageActive) {
    spellcastingBlockedReasons.push('Cannot cast spells while Raging');
  }

  const INCAPACITATING_SPELL_CONDITIONS = [
    'Incapacitated',
    'Paralyzed',
    'Petrified',
    'Stunned',
    'Unconscious',
  ] as const;
  const activeConditionSet = new Set(state.conditions.map((c) => c.trim().toLowerCase()));
  for (const cond of INCAPACITATING_SPELL_CONDITIONS) {
    if (activeConditionSet.has(cond.toLowerCase())) {
      spellcastingBlockedReasons.push(`Cannot cast spells while ${cond}`);
    }
  }

  // Condition & Non-Proficient Armor mechanical flags (5e 2014 / 5.5e 2024 RAW)
  const hasNonProficientArmor = nonProficientEquippedNames.length > 0;
  const nonProfArmorLabel = hasNonProficientArmor
    ? `Non-proficient ${nonProficientEquippedNames.join(' & ')}`
    : '';
  const condPoisoned = activeConditionSet.has('poisoned');
  const condFrightened = activeConditionSet.has('frightened');
  const condProne = activeConditionSet.has('prone');
  const condRestrained = activeConditionSet.has('restrained');
  const condBlinded = activeConditionSet.has('blinded');
  const condInvisible = activeConditionSet.has('invisible');
  const condGrappled = activeConditionSet.has('grappled');
  const condIncapacitated = activeConditionSet.has('incapacitated');
  const condParalyzed = activeConditionSet.has('paralyzed');
  const condPetrified = activeConditionSet.has('petrified');
  const condStunned = activeConditionSet.has('stunned');
  const condUnconscious = activeConditionSet.has('unconscious');
  const condDeafened = activeConditionSet.has('deafened');

  const condAutoFailReasons = [
    condParalyzed ? 'Paralyzed' : null,
    condStunned ? 'Stunned' : null,
    condPetrified ? 'Petrified' : null,
    condUnconscious ? 'Unconscious' : null,
  ].filter((x): x is string => Boolean(x));

  const condZeroSpeedReasons = [
    condGrappled ? 'Grappled' : null,
    condRestrained ? 'Restrained' : null,
    condParalyzed ? 'Paralyzed' : null,
    condPetrified ? 'Petrified' : null,
    condUnconscious ? 'Unconscious' : null,
    state.ruleset === '2014' && condStunned ? 'Stunned' : null,
  ].filter((x): x is string => Boolean(x));

  const condAttackDisadvReasons = [
    condPoisoned ? 'Poisoned' : null,
    condProne ? 'Prone' : null,
    condRestrained ? 'Restrained' : null,
    condBlinded ? 'Blinded' : null,
    condFrightened ? 'Frightened (source in sight)' : null,
  ].filter((x): x is string => Boolean(x));

  const condCheckDisadvReasons = [
    condPoisoned ? 'Poisoned' : null,
    condFrightened ? 'Frightened (source in sight)' : null,
  ].filter((x): x is string => Boolean(x));

  const armorProficiencyWarning =
    nonProficientEquippedNames.length > 0
      ? `Not proficient with ${nonProficientEquippedNames.join(' & ')}: Disadvantage on STR and DEX ability checks, saving throws, and attack rolls, and you cannot cast spells.`
      : null;

  // 7. Max HP, Current HP, Temp HP
  const conMod = abilities.con.modifier;
  const levelHitDice: CharacterSheet['levelHitDice'] = [];
  for (const entry of resolvedClasses) {
    const hd = entry.cls.hitDie;
    for (let lv = 1; lv <= entry.level; lv++) {
      const isCharLv1 = levelHitDice.length === 0;
      levelHitDice.push({
        level: levelHitDice.length + 1,
        className: entry.cls.name,
        hitDie: hd,
        defaultRoll: isCharLv1 ? hd : Math.floor(hd / 2) + 1,
      });
    }
  }

  const hpBreakdown: string[] = [];
  let baseHitDiceHp = 0;

  if (state.hpMethod === 'custom') {
    const defaultAvgBase = levelHitDice.reduce((s, d) => s + d.defaultRoll, 0);
    baseHitDiceHp =
      typeof state.customBaseHp === 'number' && Number.isFinite(state.customBaseHp)
        ? Math.max(1, Math.floor(state.customBaseHp))
        : defaultAvgBase;
    const conTotal = conMod * totalLevel;
    hpBreakdown.push(`Custom Base HP: ${baseHitDiceHp}`);
    hpBreakdown.push(`CON (${formatSigned(conMod)} × Lv ${totalLevel}): ${formatSigned(conTotal)}`);
    baseHitDiceHp = Math.max(totalLevel, baseHitDiceHp + conTotal);
  } else if (state.hpMethod === 'rolled') {
    let rawRollsSum = 0;
    for (let i = 0; i < levelHitDice.length; i++) {
      const slot = levelHitDice[i];
      const rawVal = state.hpRolls?.[i];
      const roll =
        typeof rawVal === 'number' && Number.isFinite(rawVal)
          ? Math.max(1, Math.min(slot.hitDie, Math.floor(rawVal)))
          : slot.defaultRoll;
      rawRollsSum += roll;
      baseHitDiceHp += Math.max(1, roll + conMod);
    }
    hpBreakdown.push(`Rolled Hit Dice (${totalLevel} levels): ${rawRollsSum}`);
    hpBreakdown.push(
      `CON (${formatSigned(conMod)} × Lv ${totalLevel}): ${formatSigned(conMod * totalLevel)}`
    );
  } else {
    for (const entry of resolvedClasses) {
      const hd = entry.cls.hitDie;
      const avg = Math.floor(hd / 2) + 1;
      if (entry.isStarting) {
        const lv1 = Math.max(1, hd + conMod);
        baseHitDiceHp += lv1;
        hpBreakdown.push(`${entry.cls.name} Lv 1: ${hd} (d${hd}) ${formatSigned(conMod)} CON = ${lv1}`);
        if (entry.level > 1) {
          const later = (entry.level - 1) * Math.max(1, avg + conMod);
          baseHitDiceHp += later;
          hpBreakdown.push(
            `${entry.cls.name} Lv 2–${entry.level}: ${entry.level - 1} × (${avg} ${formatSigned(conMod)} CON) = ${later}`
          );
        }
      } else {
        const sec = entry.level * Math.max(1, avg + conMod);
        baseHitDiceHp += sec;
        hpBreakdown.push(
          `${entry.cls.name} (${entry.level}d${hd}): ${entry.level} × (${avg} ${formatSigned(conMod)} CON) = ${sec}`
        );
      }
    }
  }

  const exhaustionLevel = Math.max(
    0,
    Math.min(
      6,
      Math.floor(typeof state.exhaustion === 'number' && Number.isFinite(state.exhaustion) ? state.exhaustion : 0)
    )
  );
  const exhaustionD20Penalty2024 = state.ruleset === '2024' ? exhaustionLevel * 2 : 0;
  const exhaustion2014CheckDisadv = state.ruleset === '2014' && exhaustionLevel >= 1;
  const exhaustion2014AttackSaveDisadv = state.ruleset === '2014' && exhaustionLevel >= 3;

  const overlayHpTotal = overlays.hpBonuses.reduce((sum, b) => sum + b.bonus, 0);
  let maxHp = Math.max(1, baseHitDiceHp + overlayHpTotal);
  for (const b of overlays.hpBonuses) {
    hpBreakdown.push(`${b.label}: ${formatSigned(b.bonus)}`);
  }
  if (state.ruleset === '2014' && exhaustionLevel >= 4) {
    maxHp = Math.max(1, Math.floor(maxHp / 2));
    hpBreakdown.push(`Exhaustion Lv ${exhaustionLevel} (2014): Max HP halved → ${maxHp}`);
  }

  const currentHp =
    typeof state.currentHp !== 'number' || !Number.isFinite(state.currentHp)
      ? maxHp
      : Math.max(0, Math.min(maxHp, Math.floor(state.currentHp)));
  const tempHp = Math.max(
    0,
    Math.floor(typeof state.tempHp === 'number' && Number.isFinite(state.tempHp) ? state.tempHp : 0)
  );

  // 8. Armor Class
  const dexMod = abilities.dex.modifier;
  let equippedBaseAc = 10 + dexMod;
  let equippedLabel = `Unarmored (10 + DEX ${formatSigned(dexMod)})`;

  if (equippedArmorEntry && equippedArmorItem) {
    const armorMagicBonus = isItemEffectivelyAttuned(equippedArmorEntry.entry, equippedArmorItem)
      ? equippedArmorItem.magicBonus ?? 0
      : 0;
    const base = (equippedArmorItem.ac ?? 10) + armorMagicBonus;
    let cap = equippedArmorItem.maxDexBonus;
    if (
      equippedArmorItem.armorCategory === 'medium' &&
      overlays.mediumArmorMaster &&
      typeof cap === 'number' &&
      cap < 3
    ) {
      cap = 3;
    }
    const appliedDex = cap === null || cap === undefined ? dexMod : Math.min(dexMod, cap);
    equippedBaseAc = base + appliedDex;
    const magicTag = armorMagicBonus ? ` +${armorMagicBonus}` : '';
    equippedLabel =
      cap === 0
        ? `${equippedArmorItem.name} (${equippedArmorItem.ac ?? 10}${magicTag})`
        : `${equippedArmorItem.name} (${equippedArmorItem.ac ?? 10}${magicTag} + DEX ${formatSigned(appliedDex)})`;
  } else if (useLegacyArmor && legacyPreset.category !== 'none') {
    let cap = legacyPreset.maxDexBonus;
    if (
      legacyPreset.category === 'medium' &&
      overlays.mediumArmorMaster &&
      typeof cap === 'number' &&
      cap < 3
    ) {
      cap = 3;
    }
    const appliedDex = cap === null ? dexMod : Math.min(dexMod, cap);
    equippedBaseAc = legacyPreset.baseAc + appliedDex;
    equippedLabel =
      cap === 0
        ? `${legacyPreset.name.split(' (')[0]} (${legacyPreset.baseAc})`
        : `${legacyPreset.name.split(' (')[0]} (${legacyPreset.baseAc} + DEX ${formatSigned(appliedDex)})`;
  }

  let bestAc = equippedBaseAc + (effectiveHasShield ? shieldBonus : 0);
  let bestFormula = `${equippedLabel}${effectiveHasShield ? ` + Shield (+${shieldBonus})` : ''}`;

  const allAcFormulas = [
    ...overlays.acFormulas,
    ...(mageArmorActive && effectiveArmorCategory === 'none'
      ? [
          {
            ac: 13 + dexMod,
            label: `Mage Armor (13 + DEX ${formatSigned(dexMod)})`,
            allowShield: true,
          },
        ]
      : []),
    ...(danceBardEntry && effectiveArmorCategory === 'none' && !effectiveHasShield
      ? [
          {
            ac: 10 + dexMod + abilities.cha.modifier,
            label: `Dazzling Footwork (10 + DEX ${formatSigned(dexMod)} + CHA ${formatSigned(abilities.cha.modifier)})`,
            allowShield: false,
          },
        ]
      : []),
    ...(nobleGeniesEntry && effectiveArmorCategory === 'none'
      ? [
          {
            ac: 10 + dexMod + abilities.cha.modifier,
            label: `Genie's Splendor (10 + DEX ${formatSigned(dexMod)} + CHA ${formatSigned(abilities.cha.modifier)})`,
            allowShield: true,
          },
        ]
      : []),
  ];

  if (moonWildShapeActive) {
    // 2024 Circle of the Moon Wild Shape replaces worn human armor/shield with 13 + WIS
    bestAc = 13 + abilities.wis.modifier;
    bestFormula = `Moon Wild Shape (13 + WIS ${formatSigned(abilities.wis.modifier)})`;
  } else {
    for (const formula of allAcFormulas) {
      const sAdd = effectiveHasShield && formula.allowShield ? shieldBonus : 0;
      const candidate = formula.ac + sAdd;
      if (candidate > bestAc) {
        bestAc = candidate;
        bestFormula = `${formula.label}${sAdd ? ` + Shield (+${shieldBonus})` : ''}`;
      }
    }
  }

  const ARMOR_ONLY_AC_LABELS = new Set([
    'Defense Fighting Style',
    'Blessing of the Forge',
    'Soul of the Forge',
  ]);
  const allFlatAcBonuses = [...overlays.acBonuses, ...customAcBonuses].filter(
    (b) => !(moonWildShapeActive && ARMOR_ONLY_AC_LABELS.has(b.label))
  );
  const acFlatBonus = allFlatAcBonuses.reduce((sum, b) => sum + b.bonus, 0);
  const armorClass = bestAc + acFlatBonus;
  const acFormula =
    allFlatAcBonuses.length > 0
      ? `${bestFormula} + ${allFlatAcBonuses.map((b) => `${b.label} (${formatSigned(b.bonus)})`).join(' + ')}`
      : bestFormula;

  // 9. Attacks / Actions (including custom weapon magic bonuses)
  const equippedWeapons = resolvedInventoryEntries.filter(
    (x) => x.entry.equipped && x.item.category === 'weapon'
  );
  const isMonkUnarmored =
    Boolean(classLevels['monk']) && effectiveArmorCategory === 'none' && !effectiveHasShield;
  const duelingApplies =
    overlays.duelingDamageBonus > 0 &&
    equippedWeapons.filter((w) => w.item.weaponRangeType === 'melee').length === 1;

  const masterySpec = getWeaponMasteryCount(resolvedClasses, activeFeats, state.ruleset);
  const selectedWeaponMasteries = new Set(
    (readSelection(state.choices.selections, 'weapon-masteries') ?? [])
      .slice(0, masterySpec.count)
      .map((s) => s.toLowerCase())
  );

  const attacks: ComputedAttack[] = equippedWeapons.map(({ entry, item }) => {
    const props = item.properties ?? [];
    const lowerProps = props.map((p) => p.toLowerCase());
    const isFinesse = lowerProps.includes('finesse');
    const isRanged = item.weaponRangeType === 'ranged';
    const isTwoHanded = lowerProps.includes('two-handed');
    const isThrown = lowerProps.includes('thrown');
    const isLight = lowerProps.includes('light');
    const isPactWeapon = hasPactOfTheBlade && !isRanged && Boolean(entry.isPactWeapon);
    const isKenseiWeapon = kenseiWeaponNames.has(item.name.toLowerCase());
    const isMonkWeapon =
      isKenseiWeapon ||
      (isMonkUnarmored &&
        !isRanged &&
        (monkIs2024
          ? item.weaponCategory === 'simple' || (item.weaponCategory === 'martial' && isLight)
          : (item.weaponCategory === 'simple' &&
              !isTwoHanded &&
              !lowerProps.includes('heavy')) ||
            item.name.toLowerCase() === 'shortsword'));

    let abilityUsed: AbilityKey = 'str';
    if (isRanged) {
      abilityUsed = 'dex';
    } else if (isFinesse || isMonkWeapon) {
      abilityUsed = abilities.dex.modifier >= abilities.str.modifier ? 'dex' : 'str';
    }

    const notes: string[] = [];
    if (isPactWeapon) {
      if (
        (warlockIs2024 || Boolean(hexbladeEntry)) &&
        abilities.cha.modifier > abilities[abilityUsed].modifier
      ) {
        abilityUsed = 'cha';
        notes.push(warlockIs2024 ? 'Pact Weapon (CHA)' : 'Pact Weapon · Hex Warrior (CHA)');
      } else {
        notes.push('Pact Weapon');
      }
    } else if (
      hexbladeEntry &&
      !isTwoHanded &&
      abilities.cha.modifier > abilities[abilityUsed].modifier
    ) {
      abilityUsed = 'cha';
      notes.push('Hex Warrior (CHA)');
    }

    const abModPre = abilities[abilityUsed].modifier;
    const magicApplies = !item.requiresAttunement || isItemEffectivelyAttuned(entry, item);
    const magicBonus = magicApplies ? item.magicBonus ?? 0 : 0;

    // Artificer Battle Smith: Battle Ready allows INT for magic weapons
    const isMagicWeaponForBattleReady = Boolean(item.isMagic || magicBonus > 0);
    if (
      battleSmithEntry &&
      isMagicWeaponForBattleReady &&
      abilities.int.modifier > abModPre
    ) {
      abilityUsed = 'int';
      notes.push('Battle Ready (INT)');
    }

    const abMod = abilities[abilityUsed].modifier;
    const proficient = isPactWeapon || isWeaponProficient(item, rawWeaponProfs);

    const isBondedWeapon = hasWeaponBond && Boolean(entry.isBondedWeapon);
    if (isBondedWeapon) notes.push('Weapon Bond');

    const archeryBonus = isRanged ? overlays.rangedAttackBonus : 0;
    if (archeryBonus > 0) notes.push(`Archery ${formatSigned(archeryBonus)}`);

    const duelingBonus =
      duelingApplies && !isRanged && !isTwoHanded ? overlays.duelingDamageBonus : 0;
    if (duelingBonus > 0) notes.push(`Dueling ${formatSigned(duelingBonus)} dmg`);

    const thrownBonus = isThrown ? overlays.thrownDamageBonus : 0;
    if (thrownBonus > 0) notes.push(`Thrown ${formatSigned(thrownBonus)} dmg`);

    const isStrMelee = !isRanged && abilityUsed === 'str';
    const rageBonus = rageActive && isStrMelee ? rageDamageBonus : 0;
    if (rageBonus > 0) notes.push(`Rage +${rageBonus} dmg`);

    if (zealotEntry && rageActive && divineFuryActive) {
      notes.push(`Divine Fury +1d6+${zealotFlatBonus} ${zealotDamageType} (1st hit/turn)`);
    }
    if (giantEntry && rageActive && !isRanged) {
      notes.push(`+${giantReachBonus} ft Reach (${giantSize})`);
    }
    if (giantEntry && rageActive && elementalCleaverActive && !isRanged) {
      notes.push(`Elemental Cleaver +${giantCleaverDice} ${giantElementType} · Thrown (20/60)`);
    }
    if (berserkerEntry && frenzyActive) {
      if (berserkerIs2024 && rageActive && recklessActive && isStrMelee) {
        notes.push(`Frenzy +${rageDamageBonus}d6 (1st hit/turn)`);
      } else if (!berserkerIs2024 && rageActive && !isRanged) {
        notes.push('Frenzy (BA melee atk · +1 Exhaustion)');
      }
    }
    if (ancestralGuardianEntry && rageActive) {
      notes.push('Ancestral Protectors (1st target Disadv. vs others)');
    }
    if (whispersBardEntry && psychicBladesActive) {
      notes.push(`Psychic Blades +${psychicBladesDice} Psychic (1 BI)`);
    }

    const sacredWeaponBonus = sacredWeaponActive ? Math.max(1, abilities.cha.modifier) : 0;
    if (sacredWeaponBonus > 0) notes.push(`Sacred Weapon +${sacredWeaponBonus}`);

    const forgeWeaponBonus =
      forgeClericEntry && forgeBlessingMode === 'weapon' && !item.isMagic && magicBonus === 0
        ? 1
        : 0;
    if (forgeWeaponBonus > 0) notes.push('Blessing of the Forge (+1)');

    if (invokeDuplicityActive) {
      notes.push('Invoke Duplicity (Adv. when illusion within 5 ft)');
    }
    if (symbioticEntityActive && !isRanged) {
      notes.push('Symbiotic Entity +1d6 Necrotic');
    }

    const auraOfHateBonus =
      !isRanged && oathbreakerPaladinEntry && oathbreakerPaladinEntry.level >= 7
        ? Math.max(1, abilities.cha.modifier)
        : 0;
    if (auraOfHateBonus > 0) notes.push(`Aura of Hate +${auraOfHateBonus} dmg`);

    const brutalStrikeAppliesHere = brutalStrikeActive && abilityUsed === 'str';
    const attackHasAdv = brutalStrikeAppliesHere
      ? false
      : (recklessActive && isStrMelee) || vowOfEnmityActive;
    const attackForgoAdvNote = brutalStrikeAppliesHere ? 'Forgo Adv (1/turn)' : undefined;
    if (brutalStrikeAppliesHere) {
      notes.push(`Brutal Strike (+${brutalStrikeDie}, forgo Adv 1/turn)`);
      if (selectedBrutalStrikeRiders.includes('forceful')) notes.push('Forceful Blow (Push 15 ft)');
      if (selectedBrutalStrikeRiders.includes('hamstring')) notes.push('Hamstring Blow (−15 ft Speed)');
      if (selectedBrutalStrikeRiders.includes('staggering')) {
        notes.push('Staggering Blow (Disadv. next save · no OAs)');
      }
      if (selectedBrutalStrikeRiders.includes('sundering')) {
        notes.push('Sundering Blow (+5 next ally atk)');
      }
    } else if (recklessActive && isStrMelee) {
      notes.push('Reckless (Adv. · enemies have Adv.)');
    }
    if (vowOfEnmityActive) notes.push('Vow of Enmity (Adv. vs target)');
    if (hasPaladinRadiantStrikes && !isRanged) {
      notes.push('Radiant Strikes (+1d8 Radiant)');
    }
    for (const ohb of onHitBonuses) {
      notes.push(`${ohb.label} (${ohb.damage} ${ohb.damageTypes}, ${ohb.frequency})`);
    }

    if (emboldeningBondActive) notes.push('Emboldening Bond (+1d4 1/turn)');
    if (huntersMarkActive) notes.push(`Hunter's Mark +${huntersMarkDie}`);
    if (colossusSlayerActive) notes.push('Colossus Slayer +1d8 (1/turn)');
    if (gloomStalkerEntry) {
      const gsDice = gloomStalkerEntry.level >= 11 ? '2d8' : '2d6';
      notes.push(
        gloomStalkerIs2024
          ? `Dreadful Strike (+${gsDice} Psychic 1/turn)`
          : 'Dread Ambusher (Turn 1: +10 ft · Extra atk +1d8)'
      );
    }
    if (dreadfulStrikesActive) {
      notes.push(`Dreadful Strikes +${dreadfulStrikesDice} Psychic (1/target/turn)`);
    }
    if (gatheredSwarmActive) {
      notes.push(
        swarmkeeperMode === 'damage'
          ? `Gathered Swarm +${swarmkeeperDice} Piercing (1/turn)`
          : swarmkeeperMode === 'push'
            ? 'Gathered Swarm: Push 15 ft (STR save)'
            : 'Gathered Swarm: Move yourself 5 ft'
      );
    }
    if (planarWarriorActive) {
      notes.push(`Planar Warrior +${planarWarriorDice} Force (all Force dmg)`);
    }
    if (slayersPreyActive) {
      notes.push("Slayer's Prey +1d6 (1/turn)");
    }
    if (winterWalkerEntry) {
      notes.push(`Polar Strikes +${winterWalkerPolarDice} Cold (ignores Cold Res.)`);
    }
    if (insightfulFightingActive && (isFinesse || isRanged)) {
      notes.push('Insightful Fighting (Solo Sneak Attack)');
    }
    if (isKenseiWeapon) {
      notes.push('Kensei Weapon');
    }

    const sneakApplies = sneakAttackActive && (isFinesse || isRanged) && sneakAttackDice > 0;
    if (sneakApplies) notes.push(`Sneak Attack +${sneakAttackDice}d6`);
    if (swashbucklerEntry && isFinesse && !isRanged) {
      notes.push('Rakish Audacity (Solo Sneak Attack)');
    }
    if (assassinEntry) {
      notes.push(
        assassinIs2024
          ? `Assassinate (Adv. vs unacted · +${assassinEntry.level} dmg R1)`
          : 'Assassinate (Adv. vs unacted · Auto-Crit Surprised)'
      );
    }

    if (overlays.twoWeaponFighting && isLight && !isRanged) {
      notes.push('Two-Weapon (+mod off-hand)');
    }

    const hexCurseDmgBonus = hexbladeCurseActive ? proficiencyBonus : 0;
    if (hexbladeCurseActive) {
      notes.push(`Hexblade's Curse (+${proficiencyBonus} dmg · Crit 19–20)`);
    }
    if (geniesWrathActive) {
      notes.push(`Genie's Wrath (+${proficiencyBonus} ${genieSpec.damageType} 1/turn)`);
    }
    if (undeadFormActive) {
      notes.push('Form of Dread (1/turn: WIS save or Frightened)');
    }

    const effectiveCritRange = Math.min(overlays.critRange, hexbladeCurseActive ? 19 : 20);
    if (effectiveCritRange < 20) {
      notes.push(`Crit ${effectiveCritRange}–20`);
    }

    if (exhaustionD20Penalty2024 > 0) {
      notes.push(`Exhaustion −${exhaustionD20Penalty2024}`);
    }

    const attackBonus =
      abMod +
      (proficient ? proficiencyBonus : 0) +
      magicBonus +
      forgeWeaponBonus +
      archeryBonus +
      sacredWeaponBonus -
      exhaustionD20Penalty2024;
    const dmgBonus =
      abMod +
      magicBonus +
      forgeWeaponBonus +
      duelingBonus +
      thrownBonus +
      rageBonus +
      auraOfHateBonus +
      hexCurseDmgBonus;
    let baseDmg = item.damage ?? '1';
    if (isMonkWeapon && classLevels['monk']) {
      const maDie = getMonkMartialArtsDie(classLevels['monk'], monkIs2024 ? '2024' : '2014');
      const maFaces = Number(maDie.split('d')[1] ?? 4);
      const weaponDieMatch = baseDmg.match(/^1d(\d+)$/i);
      if (weaponDieMatch && maFaces > Number(weaponDieMatch[1])) {
        baseDmg = maDie;
        notes.push(`Martial Arts (${maDie})`);
      }
    }
    const dmgSuffix =
      dmgBonus === 0 ? '' : dmgBonus > 0 ? ` + ${dmgBonus}` : ` - ${Math.abs(dmgBonus)}`;
    const extraDiceParts: string[] = [];
    if (sneakApplies) extraDiceParts.push(`${sneakAttackDice}d6`);
    if (huntersMarkActive) extraDiceParts.push(huntersMarkDie);
    if (giantEntry && rageActive && elementalCleaverActive && !isRanged) {
      extraDiceParts.push(giantCleaverDice);
    }
    if (
      berserkerEntry &&
      berserkerIs2024 &&
      frenzyActive &&
      rageActive &&
      recklessActive &&
      isStrMelee
    ) {
      extraDiceParts.push(`${rageDamageBonus}d6`);
    }
    if (whispersBardEntry && psychicBladesActive) {
      extraDiceParts.push(psychicBladesDice);
    }
    if (symbioticEntityActive && !isRanged) {
      extraDiceParts.push('1d6');
    }
    if (dreadfulStrikesActive) {
      extraDiceParts.push(dreadfulStrikesDice);
    }
    if (gatheredSwarmActive && swarmkeeperMode === 'damage') {
      extraDiceParts.push(swarmkeeperDice);
    }
    if (planarWarriorActive) {
      extraDiceParts.push(planarWarriorDice);
    }
    if (slayersPreyActive) {
      extraDiceParts.push('1d6');
    }
    if (hasPaladinRadiantStrikes && !isRanged) {
      extraDiceParts.push('1d8 Radiant');
    }
    if (brutalStrikeAppliesHere) {
      extraDiceParts.push(brutalStrikeDie);
    }
    const extraDiceSuffix = extraDiceParts.length > 0 ? ` + ${extraDiceParts.join(' + ')}` : '';

    // Check if character has Weapon Mastery with this weapon in 2024 rules (requires proficiency, Barbarian melee-only, exact base weapon match)
    const itemNameLower = item.name.toLowerCase();
    const normalizedWeaponBase = itemNameLower
      .replace(/^\+\d+\s+/, '')
      .replace(/^(adamantine|silvered|mithral|moon-touched|vicious|warning)\s+/i, '')
      .replace(/,?\s*\+\d+$/, '')
      .trim();
    const masteryEligibleByClass = !masterySpec.barbarianOnly || !isRanged;
    const isMastered =
      state.ruleset === '2024' &&
      masterySpec.count > 0 &&
      proficient &&
      masteryEligibleByClass &&
      (selectedWeaponMasteries.has(itemNameLower) ||
        selectedWeaponMasteries.has(normalizedWeaponBase));

    const masteryName = isMastered && item.mastery ? item.mastery : undefined;
    const masteryDescription = masteryName
      ? item.masteryDescription ?? WEAPON_MASTERY_DESCRIPTIONS[masteryName]
      : undefined;

    return {
      instanceId: entry.instanceId,
      itemId: item.id,
      name: item.name,
      attackBonus,
      damage: `${baseDmg}${dmgSuffix}${extraDiceSuffix}`,
      versatileDamage: item.versatileDamage
        ? `${item.versatileDamage}${dmgSuffix}${extraDiceSuffix}`
        : undefined,
      damageType: item.damageType ?? 'Bludgeoning',
      abilityUsed,
      proficient,
      properties: props,
      range: item.range,
      masteryName,
      masteryDescription,
      isPactWeapon,
      isBondedWeapon: isBondedWeapon || undefined,
      critRange: effectiveCritRange < 20 ? effectiveCritRange : undefined,
      advantage: attackHasAdv || undefined,
      forgoAdvantageNote: attackForgoAdvNote,
      disadvantage: exhaustion2014AttackSaveDisadv || undefined,
      bonusDieNote: blessActive ? '+1d4' : undefined,
      notes: notes.length > 0 ? notes : undefined,
    };
  });

  // Always include Unarmed Strike (scales with Monk Martial Arts, Astral Self, Elements, Ascendant Dragon, College of Dance, Unarmed Fighting Style, or Tavern Brawler)
  {
    const monkLevel = classLevels['monk'] ?? 0;
    const canUseDexUnarmed =
      (isMonkUnarmored || Boolean(danceBardEntry)) &&
      abilities.dex.modifier > abilities.str.modifier;
    let unarmedAbility: AbilityKey = canUseDexUnarmed ? 'dex' : 'str';
    if (astralArmsActive && abilities.wis.modifier >= abilities[unarmedAbility].modifier) {
      unarmedAbility = 'wis';
    }
    const unarmedMod = abilities[unarmedAbility].modifier;
    const unarmedNotes: string[] = [];
    let unarmedDamageType = 'Bludgeoning';
    const unarmedProps: string[] = ['Melee'];

    let bestDie = '1';
    let bestMax = 1;

    if (isMonkUnarmored && monkLevel > 0) {
      const maDie = getMonkMartialArtsDie(monkLevel, monkIs2024 ? '2024' : '2014');
      const maMax = Number(maDie.split('d')[1] ?? 4);
      if (maMax > bestMax) {
        bestDie = maDie;
        bestMax = maMax;
      }
      unarmedNotes.push(`Martial Arts (${maDie})`);
    }
    if (elementalAttunementActive) {
      unarmedDamageType = monkElementType;
      unarmedProps.push('Reach (+10 ft)');
      unarmedNotes.push(`Elemental Attunement (${monkElementType} · Push/Pull 10 ft)`);
    }
    if (astralArmsActive) {
      unarmedDamageType = 'Force';
      unarmedProps.push('Reach (+5 ft)');
      unarmedNotes.push('Arms of the Astral Self (WIS · Force · +5 ft Reach)');
    }
    if (ascendantDragonEntry && ascendantDragonElement !== 'Bludgeoning') {
      unarmedDamageType = ascendantDragonElement;
      unarmedNotes.push(`Draconic Strike (${ascendantDragonElement})`);
    }
    if (drunkenMasterEntry) {
      unarmedNotes.push('Drunken Technique: Flurry grants Disengage & +10 ft Speed');
    }
    if (danceBardEntry) {
      if (bardBiDie.faces > bestMax) {
        bestDie = bardBiDie.label;
        bestMax = bardBiDie.faces;
      }
      unarmedNotes.push(`Dazzling Footwork (${bardBiDie.label} + DEX)`);
    }
    if (overlays.unarmedFighting) {
      const handsFree = equippedWeapons.length === 0 && !effectiveHasShield;
      const ufDie = handsFree ? '1d8' : '1d6';
      const ufMax = handsFree ? 8 : 6;
      if (ufMax > bestMax) {
        bestDie = ufDie;
        bestMax = ufMax;
      }
      unarmedNotes.push(handsFree ? 'Unarmed Fighting (1d8)' : 'Unarmed Fighting (1d6)');
    }
    if (overlays.tavernBrawler) {
      if (4 > bestMax) {
        bestDie = '1d4';
        bestMax = 4;
      }
      unarmedNotes.push(state.ruleset === '2024' ? 'Tavern Brawler (reroll 1s, push 5 ft)' : 'Tavern Brawler');
    }
    const unarmedStr = unarmedAbility === 'str';
    const unarmedRageBonus = rageActive && unarmedStr ? rageDamageBonus : 0;
    if (unarmedRageBonus > 0) unarmedNotes.push(`Rage +${unarmedRageBonus} dmg`);
    if (zealotEntry && rageActive && divineFuryActive) {
      unarmedNotes.push(`Divine Fury +1d6+${zealotFlatBonus} ${zealotDamageType} (1st hit/turn)`);
    }
    if (giantEntry && rageActive) {
      unarmedNotes.push(`+${giantReachBonus} ft Reach (${giantSize})`);
    }
    if (openHandMonkEntry) {
      unarmedNotes.push(
        openHandIs2024
          ? 'Open Hand Technique: Flurry (Addle / Push 15 ft / Topple Prone)'
          : 'Open Hand Technique: Flurry (Prone / Push 15 ft / No Reactions)'
      );
    }
    const unarmedBrutalApplies = brutalStrikeActive && unarmedStr;
    const unarmedAdv = unarmedBrutalApplies
      ? false
      : (recklessActive && unarmedStr) || vowOfEnmityActive;
    const unarmedForgoAdvNote = unarmedBrutalApplies ? 'Forgo Adv (1/turn)' : undefined;
    if (unarmedBrutalApplies) {
      unarmedNotes.push(`Brutal Strike (+${brutalStrikeDie}, forgo Adv 1/turn)`);
      if (selectedBrutalStrikeRiders.includes('forceful')) unarmedNotes.push('Forceful Blow (Push 15 ft)');
      if (selectedBrutalStrikeRiders.includes('hamstring')) unarmedNotes.push('Hamstring Blow (−15 ft Speed)');
      if (selectedBrutalStrikeRiders.includes('staggering')) {
        unarmedNotes.push('Staggering Blow (Disadv. next save · no OAs)');
      }
      if (selectedBrutalStrikeRiders.includes('sundering')) {
        unarmedNotes.push('Sundering Blow (+5 next ally atk)');
      }
    } else if (recklessActive && unarmedStr) {
      unarmedNotes.push('Reckless (Adv. · enemies have Adv.)');
    }
    if (vowOfEnmityActive) unarmedNotes.push('Vow of Enmity (Adv. vs target)');
    if (hasPaladinRadiantStrikes) {
      unarmedNotes.push('Radiant Strikes (+1d8 Radiant)');
    }
    if (emboldeningBondActive) unarmedNotes.push('Emboldening Bond (+1d4 1/turn)');
    if (hexbladeCurseActive) {
      unarmedNotes.push(`Hexblade's Curse (+${proficiencyBonus} dmg · Crit 19–20)`);
    }
    if (geniesWrathActive) {
      unarmedNotes.push(`Genie's Wrath (+${proficiencyBonus} ${genieSpec.damageType} 1/turn)`);
    }
    if (undeadFormActive) {
      unarmedNotes.push('Form of Dread (1/turn: WIS save or Frightened)');
    }

    const unarmedCritRange = Math.min(overlays.critRange, hexbladeCurseActive ? 19 : 20);
    if (unarmedCritRange < 20) {
      unarmedNotes.push(`Crit ${unarmedCritRange}–20`);
    }
    if (exhaustionD20Penalty2024 > 0) {
      unarmedNotes.push(`Exhaustion −${exhaustionD20Penalty2024}`);
    }

    const totalUnarmedMod = unarmedMod + unarmedRageBonus + (hexbladeCurseActive ? proficiencyBonus : 0);
    const unarmedExtraParts: string[] = [];
    if (hasPaladinRadiantStrikes) unarmedExtraParts.push('1d8 Radiant');
    if (unarmedBrutalApplies) unarmedExtraParts.push(brutalStrikeDie);
    const unarmedExtraSuffix =
      unarmedExtraParts.length > 0 ? ` + ${unarmedExtraParts.join(' + ')}` : '';
    const unarmedDamage =
      (bestDie === '1'
        ? String(Math.max(1, 1 + totalUnarmedMod))
        : `${bestDie}${totalUnarmedMod === 0 ? '' : totalUnarmedMod > 0 ? ` + ${totalUnarmedMod}` : ` - ${Math.abs(totalUnarmedMod)}`}`) +
      unarmedExtraSuffix;

    attacks.push({
      instanceId: 'builtin-unarmed-strike',
      itemId: 'unarmed-strike',
      name: 'Unarmed Strike',
      attackBonus: unarmedMod + proficiencyBonus - exhaustionD20Penalty2024,
      damage: unarmedDamage,
      damageType: unarmedDamageType,
      abilityUsed: unarmedAbility,
      proficient: true,
      properties: unarmedProps,
      isUnarmedStrike: true,
      critRange: unarmedCritRange < 20 ? unarmedCritRange : undefined,
      advantage: unarmedAdv || undefined,
      forgoAdvantageNote: unarmedForgoAdvNote,
      disadvantage: exhaustion2014AttackSaveDisadv || undefined,
      bonusDieNote: blessActive ? '+1d4' : undefined,
      notes: unarmedNotes.length > 0 ? unarmedNotes : undefined,
    });
  }

  // Monk Way of the Sun Soul: Radiant Sun Bolt
  if (sunSoulEntry) {
    const maDie = getMonkMartialArtsDie(
      monkLevel || sunSoulEntry.level,
      monkIs2024 ? '2024' : '2014'
    );
    const dexSuffix = dexMod === 0 ? '' : dexMod > 0 ? ` + ${dexMod}` : ` - ${Math.abs(dexMod)}`;
    attacks.push({
      instanceId: 'subclass-sun-soul-bolt',
      itemId: 'sun-soul-radiant-bolt',
      name: 'Radiant Sun Bolt',
      attackBonus: dexMod + proficiencyBonus - exhaustionD20Penalty2024,
      damage: `${maDie}${dexSuffix}`,
      damageType: 'Radiant',
      abilityUsed: 'dex',
      proficient: true,
      properties: ['Ranged Spell/Monk Attack'],
      range: '30 ft',
      isSpellAttack: true,
      bonusDieNote: blessActive ? '+1d4' : undefined,
      notes: ['Way of the Sun Soul: spend 1 Ki/Focus to fire 2 bolts as a Bonus Action'],
    });
  }

  // Subclass Synthetic Attacks & Actions (Armorer, Beast Barbarian, Battlerager, Stars Archer, Mercy Monk, Soulknife, Paladin Channel Divinity)
  if (armorerEntry) {
    if (armorerModel === 'guardian') {
      const ab: AbilityKey =
        abilities.int.modifier >= abilities.str.modifier ? 'int' : 'str';
      const mod = abilities[ab].modifier;
      const suffix = mod === 0 ? '' : mod > 0 ? ` + ${mod}` : ` - ${Math.abs(mod)}`;
      attacks.push({
        instanceId: 'subclass-armorer-gauntlets',
        itemId: 'armorer-thunder-gauntlets',
        name: 'Thunder Gauntlets',
        attackBonus: mod + proficiencyBonus - exhaustionD20Penalty2024,
        damage: `1d8${suffix}`,
        damageType: 'Thunder',
        abilityUsed: ab,
        proficient: true,
        properties: ['Guardian Armor', 'Melee'],
        bonusDieNote: blessActive ? '+1d4' : undefined,
        notes: ['Target has Disadvantage on attack rolls against targets other than you'],
      });
    } else {
      const ab: AbilityKey =
        abilities.int.modifier >= abilities.dex.modifier ? 'int' : 'dex';
      const mod = abilities[ab].modifier;
      const suffix = mod === 0 ? '' : mod > 0 ? ` + ${mod}` : ` - ${Math.abs(mod)}`;
      attacks.push({
        instanceId: 'subclass-armorer-launcher',
        itemId: 'armorer-lightning-launcher',
        name: 'Lightning Launcher',
        attackBonus: mod + proficiencyBonus - exhaustionD20Penalty2024,
        damage: `1d6${suffix}`,
        damageType: 'Lightning',
        abilityUsed: ab,
        proficient: true,
        properties: ['Infiltrator Armor', 'Ranged'],
        range: '90/300 ft',
        bonusDieNote: blessActive ? '+1d4' : undefined,
        notes: ['+1d6 extra Lightning damage once on each of your turns on a hit'],
      });
    }
  }

  if (beastBarbEntry && rageActive) {
    const strMod = abilities.str.modifier;
    const totalMod = strMod + rageDamageBonus;
    const suffix = totalMod === 0 ? '' : totalMod > 0 ? ` + ${totalMod}` : ` - ${Math.abs(totalMod)}`;
    if (beastFormWeapon === 'bite') {
      attacks.push({
        instanceId: 'subclass-beast-bite',
        itemId: 'beast-bite',
        name: 'Form of the Beast: Bite',
        attackBonus: strMod + proficiencyBonus - exhaustionD20Penalty2024,
        damage: `1d8${suffix}`,
        damageType: 'Piercing',
        abilityUsed: 'str',
        proficient: true,
        properties: ['Natural Weapon', 'Melee'],
        advantage: recklessActive || undefined,
        notes: [`Once/turn if <= half HP, regain +${proficiencyBonus} HP (PB)`],
      });
    } else if (beastFormWeapon === 'claws') {
      attacks.push({
        instanceId: 'subclass-beast-claws',
        itemId: 'beast-claws',
        name: 'Form of the Beast: Claws',
        attackBonus: strMod + proficiencyBonus - exhaustionD20Penalty2024,
        damage: `1d6${suffix}`,
        damageType: 'Slashing',
        abilityUsed: 'str',
        proficient: true,
        properties: ['Natural Weapon', 'Melee'],
        advantage: recklessActive || undefined,
        notes: ['Once on each of your turns when you attack with Claws, make 1 additional Claw attack'],
      });
    } else {
      attacks.push({
        instanceId: 'subclass-beast-tail',
        itemId: 'beast-tail',
        name: 'Form of the Beast: Tail',
        attackBonus: strMod + proficiencyBonus - exhaustionD20Penalty2024,
        damage: `1d8${suffix}`,
        damageType: 'Piercing',
        abilityUsed: 'str',
        proficient: true,
        properties: ['Natural Weapon', 'Reach (10 ft)'],
        advantage: recklessActive || undefined,
        notes: ['Reaction (10 ft): add +1d8 to AC against an attack that hits you'],
      });
    }
  }

  if (battleragerEntry) {
    const strMod = abilities.str.modifier;
    const totalMod = strMod + (rageActive ? rageDamageBonus : 0);
    const suffix = totalMod === 0 ? '' : totalMod > 0 ? ` + ${totalMod}` : ` - ${Math.abs(totalMod)}`;
    attacks.push({
      instanceId: 'subclass-battlerager-spikes',
      itemId: 'battlerager-spiked-armor',
      name: 'Spiked Armor',
      attackBonus: strMod + proficiencyBonus - exhaustionD20Penalty2024,
      damage: `1d4${suffix}`,
      damageType: 'Piercing',
      abilityUsed: 'str',
      proficient: true,
      properties: ['Bonus Action', 'Melee'],
      advantage: recklessActive || undefined,
      notes: ['Bonus Action attack while Raging · +3 Piercing when you Grapple a creature'],
    });
  }

  if (starsDruidEntry && activeStarryForm === 'archer') {
    const wisMod = abilities.wis.modifier;
    const wisSuffix = wisMod === 0 ? '' : wisMod > 0 ? ` + ${wisMod}` : ` - ${Math.abs(wisMod)}`;
    attacks.push({
      instanceId: 'subclass-stars-archer',
      itemId: 'stars-archer',
      name: 'Starry Form: Luminous Arrow',
      attackBonus: wisMod + proficiencyBonus + totalItemSpellAttackBonus - exhaustionD20Penalty2024,
      damage: `${starsDieLabel}${wisSuffix}`,
      damageType: 'Radiant',
      abilityUsed: 'wis',
      proficient: true,
      properties: ['Bonus Action', 'Ranged Spell Attack'],
      range: '60 ft',
      isSpellAttack: true,
      bonusDieNote: blessActive ? '+1d4' : undefined,
      notes: ['Circle of Stars (Archer Form)'],
    });
  }

  if (mercyMonkEntry) {
    const maDie = getMonkMartialArtsDie(
      monkLevel || mercyMonkEntry.level,
      monkIs2024 ? '2024' : '2014'
    );
    const wisMod = abilities.wis.modifier;
    const wisSuffix = wisMod === 0 ? '' : wisMod > 0 ? ` + ${wisMod}` : ` - ${Math.abs(wisMod)}`;
    const costLabel = state.ruleset === '2024' ? '1 Focus' : '1 Ki';
    attacks.push(
      {
        instanceId: 'subclass-mercy-healing',
        itemId: 'mercy-hands-of-healing',
        name: 'Hands of Healing',
        attackBonus: wisMod + proficiencyBonus,
        damage: `${maDie}${wisSuffix}`,
        damageType: 'Healing',
        abilityUsed: 'wis',
        proficient: true,
        properties: [costLabel, 'Touch'],
        notes: [
          'Way of Mercy: Replace 1 Flurry of Blows strike or Action to restore HP',
          ...(mercyMonkEntry.level >= 6 ? ["Physician's Touch: also end disease or condition"] : []),
        ],
      },
      {
        instanceId: 'subclass-mercy-harm',
        itemId: 'mercy-hands-of-harm',
        name: 'Hands of Harm',
        attackBonus:
          Math.max(abilities.dex.modifier, abilities.str.modifier) +
          proficiencyBonus -
          exhaustionD20Penalty2024,
        damage: `+${maDie}${wisSuffix}`,
        damageType: 'Necrotic',
        abilityUsed: abilities.dex.modifier >= abilities.str.modifier ? 'dex' : 'str',
        proficient: true,
        properties: [costLabel, '1/Turn on Unarmed Hit'],
        notes: [
          'Way of Mercy: Add extra Necrotic damage on an Unarmed Strike hit',
          ...(mercyMonkEntry.level >= 6 ? ["Physician's Touch: target is Poisoned until end of next turn"] : []),
        ],
      }
    );
  }

  if (soulknifeEntry) {
    const psiAbility: AbilityKey =
      abilities.dex.modifier >= abilities.str.modifier ? 'dex' : 'str';
    const psiMod = abilities[psiAbility].modifier;
    const psiSuffix = psiMod === 0 ? '' : psiMod > 0 ? ` + ${psiMod}` : ` - ${Math.abs(psiMod)}`;
    const sneakPart = sneakAttackActive && sneakAttackDice > 0 ? ` + ${sneakAttackDice}d6` : '';
    const bladeNotes = [
      'Soulknife: Leaves no mark; vanishes after hit or miss',
      ...(sneakAttackActive && sneakAttackDice > 0 ? [`Sneak Attack +${sneakAttackDice}d6`] : []),
    ];
    attacks.push(
      {
        instanceId: 'subclass-soulknife-main',
        itemId: 'soulknife-psychic-blade',
        name: 'Psychic Blades',
        attackBonus: psiMod + proficiencyBonus - exhaustionD20Penalty2024,
        damage: `1d6${psiSuffix}${sneakPart}`,
        damageType: 'Psychic',
        abilityUsed: psiAbility,
        proficient: true,
        properties: ['Finesse', 'Thrown'],
        range: '60 ft',
        bonusDieNote: blessActive ? '+1d4' : undefined,
        notes: bladeNotes,
      },
      {
        instanceId: 'subclass-soulknife-ba',
        itemId: 'soulknife-psychic-blade-ba',
        name: 'Psychic Blades (Bonus Action)',
        attackBonus: psiMod + proficiencyBonus - exhaustionD20Penalty2024,
        damage: `1d4${psiSuffix}`,
        damageType: 'Psychic',
        abilityUsed: psiAbility,
        proficient: true,
        properties: ['Bonus Action', 'Finesse', 'Thrown'],
        range: '60 ft',
        bonusDieNote: blessActive ? '+1d4' : undefined,
        notes: ['Bonus Action attack when you attack with Psychic Blades (other hand free)'],
      }
    );
  }

  if (paladinSubclassEntry && paladinSubclassEntry.subclass) {
    const palSpellDc = 8 + proficiencyBonus + abilities.cha.modifier + totalItemSpellSaveDcBonus;
    const cdActions = getPaladinChannelDivinityActions(
      paladinSubclassEntry.subclass,
      abilities.cha.modifier,
      palSpellDc,
      paladinSubclassEntry.level,
      isSubclass2024(paladinSubclassEntry.subclass, state.ruleset) ? '2024' : '2014'
    );
    cdActions.forEach((act, idx) => {
      attacks.push({
        instanceId: `subclass-paladin-cd-${idx}`,
        itemId: `paladin-cd-${idx}`,
        name: act.name,
        attackBonus: proficiencyBonus + abilities.cha.modifier,
        damage: 'Channel Divinity',
        damageType: paladinSubclassEntry.subclass?.shortName ?? paladinSubclassEntry.subclass?.name ?? 'Oath',
        abilityUsed: 'cha',
        proficient: true,
        properties: [act.actionType],
        notes: [act.summary],
      });
    });
  }

  // Cleric Subclass Channel Divinity Actions (Grave, Tempest, War, Death)
  if (graveClericEntry && graveClericEntry.level >= 2) {
    attacks.push({
      instanceId: 'subclass-cleric-path-grave',
      itemId: 'cleric-path-grave',
      name: 'Channel Divinity: Path to the Grave',
      attackBonus: proficiencyBonus + abilities.wis.modifier,
      damage: 'Vulnerability',
      damageType: 'Next Attack',
      abilityUsed: 'wis',
      proficient: true,
      properties: ['Action', '30 ft'],
      notes: ['Curse 1 creature until end of your next turn: Vulnerability to all damage of the next attack that hits it'],
    });
  }
  if (tempestClericEntry && tempestClericEntry.level >= 2) {
    attacks.push({
      instanceId: 'subclass-cleric-destructive-wrath',
      itemId: 'cleric-destructive-wrath',
      name: 'Channel Divinity: Destructive Wrath',
      attackBonus: proficiencyBonus + abilities.wis.modifier,
      damage: 'Max Dice',
      damageType: 'Lightning / Thunder',
      abilityUsed: 'wis',
      proficient: true,
      properties: ['No Action'],
      notes: ['Deal maximum damage instead of rolling when dealing Lightning or Thunder damage'],
    });
  }
  if (warClericEntry && warClericEntry.level >= 2) {
    attacks.push({
      instanceId: 'subclass-cleric-guided-strike',
      itemId: 'cleric-guided-strike',
      name: 'Channel Divinity: Guided Strike',
      attackBonus: 10,
      damage: '+10 to Hit',
      damageType: 'Attack Bonus',
      abilityUsed: 'wis',
      proficient: true,
      properties: ['No Action (or Reaction for Ally at Lv 6)'],
      notes: ['Add +10 bonus to an attack roll after seeing the d20 roll'],
    });
  }
  if (deathClericEntry && deathClericEntry.level >= 2) {
    const todBonus = 5 + 2 * deathClericEntry.level;
    attacks.push({
      instanceId: 'subclass-cleric-touch-of-death',
      itemId: 'cleric-touch-of-death',
      name: 'Channel Divinity: Touch of Death',
      attackBonus: proficiencyBonus + abilities.wis.modifier,
      damage: `+${todBonus}`,
      damageType: 'Necrotic',
      abilityUsed: 'wis',
      proficient: true,
      properties: ['On Melee Hit'],
      notes: [`Add 5 + 2 × Cleric Lv (+${todBonus}) extra Necrotic damage on a melee attack hit`],
    });
  }

  // Warlock Fathomless: Tentacle of the Deeps Bonus Action Attack
  if (fathomlessWarlockEntry) {
    const warlockSpellAtk = proficiencyBonus + abilities.cha.modifier + totalItemSpellAttackBonus;
    const tentacleDice = fathomlessWarlockEntry.level >= 10 ? '2d8' : '1d8';
    attacks.push({
      instanceId: 'subclass-fathomless-tentacle',
      itemId: 'fathomless-tentacle-of-the-deeps',
      name: 'Tentacle of the Deeps',
      attackBonus: warlockSpellAtk - exhaustionD20Penalty2024,
      damage: tentacleDice,
      damageType: 'Cold',
      abilityUsed: 'cha',
      proficient: true,
      properties: ['Bonus Action', 'Melee Spell Attack'],
      range: '60 ft',
      isSpellAttack: true,
      bonusDieNote: blessActive ? '+1d4' : undefined,
      notes: [
        'Reduces target speed by 10 ft until start of your next turn',
        ...(fathomlessWarlockEntry.level >= 6
          ? [
              `Guardian Coil (Reaction, 10 ft): reduce damage by ${fathomlessWarlockEntry.level >= 10 ? '2d8' : '1d8'}`,
            ]
          : []),
      ],
    });
  }

  // Agonizing Blast / Repelling Blast Spell Attack entry
  const hasAgonizingBlast = normalizedOptIds.has('agonizing-blast');
  const hasRepellingBlast = normalizedOptIds.has('repelling-blast');
  if (hasAgonizingBlast || hasRepellingBlast) {
    const cantripTier = totalLevel >= 17 ? 4 : totalLevel >= 11 ? 3 : totalLevel >= 5 ? 2 : 1;
    const chaMod = abilities.cha.modifier;
    const warlockSpellAttack = proficiencyBonus + chaMod + totalItemSpellAttackBonus;

    const findSpellByIdOrName = (idOrName: string | undefined, fallbackName: string) => {
      if (idOrName) {
        const byId = lookupSpellById(idOrName);
        if (byId) return byId;
      }
      return lookupSpellByName(fallbackName);
    };

    const agonizingSpell = hasAgonizingBlast
      ? findSpellByIdOrName(
          state.ruleset === '2024'
            ? readSelection(state.choices.selections, 'agonizing-blast-cantrip')[0]
            : undefined,
          'Eldritch Blast'
        )
      : null;

    const repellingSpell = hasRepellingBlast
      ? findSpellByIdOrName(
          state.ruleset === '2024'
            ? readSelection(state.choices.selections, 'repelling-blast-cantrip')[0]
            : undefined,
          'Eldritch Blast'
        )
      : null;

    const emitInvocationCantripAttack = (
      targetSpell: NonNullable<typeof agonizingSpell>,
      applyAgonizing: boolean,
      applyRepelling: boolean,
      suffixKey: string
    ) => {
      const isEb = targetSpell.name.toLowerCase() === 'eldritch blast';
      let baseDamageExpr = '1d10';
      let damageType = 'Force';
      if (!isEb) {
        const dieMatch = targetSpell.description.match(/(\d+)d(\d+)/);
        if (dieMatch) {
          const diceCount = Number(dieMatch[1]) * cantripTier;
          baseDamageExpr = `${diceCount}d${dieMatch[2]}`;
        } else {
          baseDamageExpr = 'Cantrip';
        }
        const dmgTypeMatch = targetSpell.description.match(
          /\b(acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder)\s+damage/i
        );
        damageType = dmgTypeMatch
          ? dmgTypeMatch[1].charAt(0).toUpperCase() + dmgTypeMatch[1].slice(1).toLowerCase()
          : 'Spell';
      }

      const bonusAdd =
        (applyAgonizing ? chaMod : 0) + (hexbladeCurseActive ? proficiencyBonus : 0);
      const dmgSuffix =
        bonusAdd === 0
          ? ''
          : bonusAdd > 0
            ? ` + ${bonusAdd}`
            : ` - ${Math.abs(bonusAdd)}`;

      const spellNotes: string[] = [];
      if (isEb && cantripTier > 1) spellNotes.push(`${cantripTier} beams`);
      if (applyAgonizing) {
        spellNotes.push(`Agonizing Blast (${formatSigned(chaMod)} CHA)`);
      }
      if (applyRepelling) {
        spellNotes.push('Repelling Blast (Push 10 ft)');
      }
      if (hexbladeCurseActive) {
        spellNotes.push(`Hexblade's Curse (+${proficiencyBonus} dmg · Crit 19–20)`);
      }
      if (geniesWrathActive) {
        spellNotes.push(`Genie's Wrath (+${proficiencyBonus} ${genieSpec.damageType} 1/turn)`);
      }
      if (undeadFormActive) {
        spellNotes.push('Form of Dread (1/turn: WIS save or Frightened)');
      }
      if (exhaustionD20Penalty2024 > 0) {
        spellNotes.push(`Exhaustion −${exhaustionD20Penalty2024}`);
      }

      const spellCritRange = Math.min(overlays.critRange, hexbladeCurseActive ? 19 : 20);

      attacks.push({
        instanceId: `invocation-spell-${targetSpell.id}${suffixKey}`,
        itemId: targetSpell.id,
        name: targetSpell.name,
        attackBonus: warlockSpellAttack - exhaustionD20Penalty2024,
        damage: `${baseDamageExpr}${dmgSuffix}`,
        damageType,
        abilityUsed: 'cha',
        proficient: true,
        properties: ['Spell Attack', targetSpell.castingTime],
        range: targetSpell.range,
        isSpellAttack: true,
        critRange: spellCritRange < 20 ? spellCritRange : undefined,
        disadvantage: exhaustion2014AttackSaveDisadv || undefined,
        bonusDieNote: blessActive ? '+1d4' : undefined,
        notes: spellNotes,
      });
    };

    // R13: Emit one combined attack when both invocations target the same cantrip,
    // or two separate attacks when a 2024 Warlock assigns Agonizing Blast & Repelling Blast to different cantrips.
    if (
      agonizingSpell &&
      repellingSpell &&
      agonizingSpell.name.toLowerCase() !== repellingSpell.name.toLowerCase()
    ) {
      emitInvocationCantripAttack(agonizingSpell, true, false, '-agonizing');
      emitInvocationCantripAttack(repellingSpell, false, true, '-repelling');
    } else if (agonizingSpell) {
      emitInvocationCantripAttack(agonizingSpell, true, Boolean(repellingSpell), '');
    } else if (repellingSpell) {
      emitInvocationCantripAttack(repellingSpell, false, true, '');
    }
  }

  // Unified Condition, Exhaustion & Non-Proficient Armor modifiers on ALL attack rolls
  for (const atk of attacks) {
    // Skip non-attack-roll utility actions (Channel Divinity save/utility entries & Hands of Healing)
    const isNonRollUtility =
      atk.itemId.startsWith('paladin-cd-') ||
      atk.itemId.startsWith('cleric-') ||
      atk.itemId === 'mercy-hands-of-healing';
    if (isNonRollUtility) continue;

    const advList: string[] = [];
    if (atk.advantage) {
      if (recklessActive && atk.abilityUsed === 'str' && !atk.isSpellAttack) {
        advList.push('Reckless Attack');
      }
      if (vowOfEnmityActive) {
        advList.push('Vow of Enmity');
      }
      if (advList.length === 0) advList.push('Class Feature');
    }
    if (condInvisible) {
      advList.push('Invisible');
    }

    const disadvList: string[] = [];
    if (exhaustion2014AttackSaveDisadv) {
      disadvList.push(`Exhaustion Lv ${exhaustionLevel}`);
    }
    if (
      hasNonProficientArmor &&
      !atk.isSpellAttack &&
      (atk.abilityUsed === 'str' || atk.abilityUsed === 'dex')
    ) {
      disadvList.push(nonProfArmorLabel);
    }
    for (const r of condAttackDisadvReasons) {
      disadvList.push(r);
    }

    if (advList.length > 0) {
      atk.advantage = true;
      atk.advantageReason = advList.join(' · ');
    }
    if (disadvList.length > 0) {
      atk.disadvantage = true;
      atk.disadvantageReason = disadvList.join(' · ');
    }
  }

  // 10. Computed Inventory List
  let totalWeight = 0;
  const inventory: ComputedInventoryItem[] = resolvedInventoryEntries.map(({ entry, item }) => {
    const safeQuantity =
      typeof entry.quantity === 'number' && Number.isFinite(entry.quantity)
        ? Math.max(0, Math.floor(entry.quantity))
        : 1;
    const weight = (item.weight ?? 0) * safeQuantity;
    totalWeight += weight;

    const itemIsPact =
      hasPactOfTheBlade &&
      item.category === 'weapon' &&
      item.weaponRangeType !== 'ranged' &&
      Boolean(entry.isPactWeapon);

    let proficient: boolean | null = null;
    if (item.category === 'armor' && item.armorCategory) {
      proficient = armorProficiencies[item.armorCategory];
    } else if (item.category === 'shield') {
      proficient = armorProficiencies.shield;
    } else if (item.category === 'weapon') {
      proficient = itemIsPact || isWeaponProficient(item, rawWeaponProfs);
    }

    const itemIsBonded =
      hasWeaponBond && item.category === 'weapon' && Boolean(entry.isBondedWeapon);

    return {
      instanceId: entry.instanceId,
      itemId: item.id,
      name: item.name,
      category: item.category,
      armorCategory: item.armorCategory,
      quantity: safeQuantity,
      equipped: entry.equipped,
      attuned: entry.attuned,
      isPactWeapon: itemIsPact || undefined,
      isBondedWeapon: itemIsBonded || undefined,
      isQuestItem: Boolean(entry.isQuestItem) || undefined,
      isMagic: item.isMagic || undefined,
      rarity: item.rarity,
      requiresAttunement: item.requiresAttunement,
      attunementRequirement: item.attunementRequirement,
      attunementWarning: item.requiresAttunement
        ? getAttunementWarning(item.attunementRequirement)
        : undefined,
      isCustom: item.isCustom,
      proficient,
      weight,
      summary: summarizeItem(item),
      description: item.description,
    };
  });

  // 11. Saving Throws (including custom item save bonuses like Ring/Cloak of Protection)
  const allSaveBonusesList = [...overlays.allSavesBonuses, ...customSaveBonuses];
  const allSaveBonus = allSaveBonusesList.reduce((sum, b) => sum + b.bonus, 0);
  const savingThrows = {} as Record<AbilityKey, ComputedSavingThrow>;

  const transmutationConSaveProf = Boolean(
    transmutationHasStone && transmutersStone === 'con-save'
  );

  for (const key of ABILITY_ORDER) {
    const slipMindSave =
      hasSlipperyMind && (key === 'wis' || (rogueIs2024 && key === 'cha'));
    const proficient =
      startingClass.cls.savingThrows.includes(key) ||
      resilientSaves.has(key) ||
      hasDiamondSoul ||
      slipMindSave ||
      (key === 'con' && transmutationConSaveProf);
    const useAstralWisSave =
      astralArmsActive && key === 'str' && abilities.wis.modifier > abilities.str.modifier;
    const mod = useAstralWisSave ? abilities.wis.modifier : abilities[key].modifier;
    const pbAdd = proficient ? proficiencyBonus : 0;
    const hungeringMightConBonus =
      key === 'con' && hollowWardenEntry && hollowWardenEntry.level >= 7
        ? Math.max(1, abilities.wis.modifier)
        : 0;
    const bonus = mod + pbAdd + allSaveBonus + hungeringMightConBonus - exhaustionD20Penalty2024;
    const parts = [
      useAstralWisSave
        ? `WIS (Astral Self) ${formatSigned(mod)}`
        : `${key.toUpperCase()} ${formatSigned(mod)}`,
    ];
    if (proficient) {
      parts.push(
        key === 'con' &&
          transmutationConSaveProf &&
          !startingClass.cls.savingThrows.includes('con') &&
          !resilientSaves.has('con')
          ? `PB (Transmuter's Stone) ${formatSigned(pbAdd)}`
          : `PB ${formatSigned(pbAdd)}`
      );
    }
    if (hungeringMightConBonus > 0) {
      parts.push(`Hungering Might ${formatSigned(hungeringMightConBonus)}`);
    }
    for (const s of allSaveBonusesList) {
      parts.push(`${s.label} ${formatSigned(s.bonus)}`);
    }
    if (exhaustionD20Penalty2024 > 0) {
      parts.push(`Exhaustion −${exhaustionD20Penalty2024}`);
    }
    const saveAdvReasons: string[] = [];
    if (rageActive && key === 'str') saveAdvReasons.push('Rage');
    if (adjustDensityActive && adjustDensityMode === 'double' && key === 'str') {
      saveAdvReasons.push('Adjust Density (Double)');
    }
    // #11: 2024 Barbarian Lv 2 Danger Sense — Advantage on DEX saving throws unless Incapacitated
    const hasBarbDangerSense2024 = resolvedClasses.some(
      (e) =>
        e.cls.name.toLowerCase() === 'barbarian' &&
        (state.ruleset === '2024' || e.cls.edition === '2024') &&
        e.level >= 2
    );
    if (hasBarbDangerSense2024 && key === 'dex' && !condIncapacitated) {
      saveAdvReasons.push('Danger Sense — unless Incapacitated');
    }
    // #10: 2024 Gnome Gnomish Cunning — Advantage on all INT, WIS, and CHA saving throws
    const is2024Gnome = Boolean(
      species &&
        species.name.trim().toLowerCase() === 'gnome' &&
        (species.edition === '2024' || species.source.toUpperCase() === 'XPHB')
    );
    if (is2024Gnome && (key === 'int' || key === 'wis' || key === 'cha')) {
      saveAdvReasons.push('Gnomish Cunning');
    }
    const saveDisadvReasons: string[] = [];
    if (exhaustion2014AttackSaveDisadv) {
      saveDisadvReasons.push(`Exhaustion Lv ${exhaustionLevel}`);
    }
    if (adjustDensityActive && adjustDensityMode === 'halve' && key === 'str') {
      saveDisadvReasons.push('Adjust Density (Halve)');
    }
    if (condRestrained && key === 'dex') {
      saveDisadvReasons.push('Restrained');
    }
    if (hasNonProficientArmor && (key === 'str' || key === 'dex')) {
      saveDisadvReasons.push(nonProfArmorLabel);
    }
    const saveAutoFail = condAutoFailReasons.length > 0 && (key === 'str' || key === 'dex');
    savingThrows[key] = {
      ability: key,
      label: ABILITY_LABELS[key],
      proficient,
      bonus,
      breakdown: parts.join(' '),
      advantage: saveAdvReasons.length > 0 || undefined,
      advantageReason: saveAdvReasons.length > 0 ? saveAdvReasons.join(' · ') : undefined,
      disadvantage: saveDisadvReasons.length > 0 || undefined,
      disadvantageReason:
        saveDisadvReasons.length > 0 ? saveDisadvReasons.join(' · ') : undefined,
      autoFail: saveAutoFail || undefined,
      autoFailReason: saveAutoFail ? condAutoFailReasons.join(' · ') : undefined,
      bonusDieNote: blessActive ? '+1d4' : undefined,
    };
  }

  // Concentration Save Metadata (CON save + Bladesong + War Caster / Eldritch Mind + Bless / Aura)
  const concAdvantageSources: string[] = [];
  if (activeFeats.some((f) => normalizeOverlayFeatureId(f.id || f.name) === 'war-caster')) {
    concAdvantageSources.push('War Caster');
  }
  if (normalizedOptIds.has('eldritch-mind')) {
    concAdvantageSources.push('Eldritch Mind');
  }
  const concBonusNotes: string[] = [];
  if (bladesongEffective) {
    concBonusNotes.push(`Bladesong (+${bladesongBonus})`);
  }
  if (blessActive) {
    concBonusNotes.push('Bless (+1d4)');
  }
  if (emboldeningBondActive) {
    concBonusNotes.push('Emboldening Bond (+1d4 1/turn)');
  }
  if (activeStarryForm === 'dragon') {
    concBonusNotes.push('Starry Form (Dragon): Min 10 on roll');
  }
  if (conjurationEntry && conjurationEntry.level >= 10) {
    concBonusNotes.push('Focused Conjuration: Damage cannot break Concentration on Conjuration spells');
  }
  for (const s of allSaveBonusesList) {
    concBonusNotes.push(`${s.label} (${formatSigned(s.bonus)})`);
  }
  const concRawAdv = concAdvantageSources.length > 0;
  // R11: Propagate CON save disadvantage (e.g., 2014 Exhaustion Lv 3+) onto Concentration saves
  // and cancel Advantage when both apply (RAW straight roll).
  const concRawDisadv = Boolean(savingThrows.con.disadvantage);
  const concDisadvReason = savingThrows.con.disadvantageReason;
  if (concRawAdv && concRawDisadv) {
    concBonusNotes.push(
      `Adv. (${concAdvantageSources.join(', ')}) & Disadv. (${concDisadvReason ?? 'CON Save'}) cancel out`
    );
  } else if (concRawDisadv && concDisadvReason) {
    concBonusNotes.push(`Disadvantage (${concDisadvReason})`);
  }
  const concentrationMeta: ConcentrationMeta = {
    conSaveBonus: savingThrows.con.bonus + (bladesongEffective ? bladesongBonus : 0),
    hasAdvantage: concRawAdv && !concRawDisadv,
    advantageSources: concAdvantageSources,
    hasDisadvantage: (concRawDisadv && !concRawAdv) || undefined,
    disadvantageReason: concDisadvReason,
    bonusNotes: concBonusNotes,
  };

  // 12. Skills & Expertise
  const backgroundFixedSkills = new Set<SkillKey>(background?.skillProficiencies ?? []);
  const backgroundChosenSkills = new Set<SkillKey>(
    background?.skillChoices && background.skillChoices.choose > 0
      ? (readSelection(state.choices.selections, 'background-skills') as SkillKey[])
          .filter((s) => background.skillChoices!.from.includes(s) && !backgroundFixedSkills.has(s))
          .slice(0, background.skillChoices.choose)
      : []
  );
  const backgroundSkills = new Set<SkillKey>([...backgroundFixedSkills, ...backgroundChosenSkills]);
  const speciesFixedSkills = new Set<SkillKey>(
    subOption?.replacesSkills
      ? subOption.skillProficiencies ?? []
      : [...(species?.skillProficiencies ?? []), ...(subOption?.skillProficiencies ?? [])]
  );
  const fixedSkills = new Set<SkillKey>([...backgroundSkills, ...speciesFixedSkills]);

  const activeSpeciesSkillChoice = subOption?.replacesSkills
    ? subOption.skillChoices
    : subOption?.skillChoices ?? species?.skillChoices;
  const speciesChosenSkills = new Set<SkillKey>(
    activeSpeciesSkillChoice
      ? (readSelection(state.choices.selections, 'species-skills') as SkillKey[])
          .filter((s) => activeSpeciesSkillChoice.from.includes(s) && !fixedSkills.has(s))
          .slice(0, activeSpeciesSkillChoice.choose)
      : []
  );

  const startingClassSkills = new Set<SkillKey>(
    (readSelection(state.choices.selections, 'class-skills') as SkillKey[])
      .filter((s) => startingClass.cls.skillChoices.from.includes(s) && !fixedSkills.has(s))
      .slice(0, startingClass.cls.skillChoices.choose)
  );

  const multiclassChosenSkills = new Map<SkillKey, string>();
  for (const entry of resolvedClasses) {
    if (entry.isStarting || !entry.cls.multiclassProficiencies.skills) continue;
    const mcSpec = entry.cls.multiclassProficiencies.skills;
    const chosen = (readSelection(state.choices.selections, `mc-skills-${entry.cls.id}`) as SkillKey[])
      .filter((s) => mcSpec.from.includes(s) && !fixedSkills.has(s))
      .slice(0, mcSpec.choose);
    for (const sk of chosen) multiclassChosenSkills.set(sk, entry.cls.name);
  }

  const subclassBonusSkills = new Set<SkillKey>();
  const subclassExpertiseSkills = new Set<SkillKey>();
  if (moonBardEntry) {
    const chosenMoonSkills = readSelection(
      state.choices.selections,
      `skill-moon-bard-${moonBardEntry.cls.id}`
    ) as SkillKey[];
    for (const sk of chosenMoonSkills.slice(0, 1)) subclassBonusSkills.add(sk);
  }
  if (knowledgeClericEntry) {
    const chosenKnow = readSelection(
      state.choices.selections,
      `expertise-knowledge-cleric-${knowledgeClericEntry.cls.id}`
    ) as SkillKey[];
    for (const sk of chosenKnow.slice(0, 2)) {
      subclassBonusSkills.add(sk);
      subclassExpertiseSkills.add(sk);
    }
  }
  if (natureClericEntry) {
    const chosenNat = readSelection(
      state.choices.selections,
      `skill-nature-cleric-${natureClericEntry.cls.id}`
    ) as SkillKey[];
    for (const sk of chosenNat.slice(0, 1)) subclassBonusSkills.add(sk);
  }
  if (arcanaClericEntry) {
    subclassBonusSkills.add('arcana');
  }
  if (nobleGeniesEntry) {
    const chosenGenie = readSelection(
      state.choices.selections,
      `skill-noble-genies-${nobleGeniesEntry.cls.id}`
    ) as SkillKey[];
    for (const sk of chosenGenie.slice(0, 1)) subclassBonusSkills.add(sk);
  }
  if (drunkenMasterEntry) {
    subclassBonusSkills.add('performance');
  }
  if (scoutEntry) {
    subclassBonusSkills.add('nature');
    subclassBonusSkills.add('survival');
    subclassExpertiseSkills.add('nature');
    subclassExpertiseSkills.add('survival');
  }
  if (phantomEntry && SKILLS.some((s) => s.key === phantomWhisperProficiency)) {
    subclassBonusSkills.add(phantomWhisperProficiency as SkillKey);
  }

  // Feat bonus skill proficiencies (Skilled, Skill Expert, Prodigy)
  const validSkillKeySet = new Set<string>(SKILLS.map((s) => s.key));
  const featSkillSources = new Map<SkillKey, string[]>();
  const registerFeatSkill = (sk: SkillKey, label: string) => {
    const list = featSkillSources.get(sk) ?? [];
    if (!list.includes(label)) list.push(label);
    featSkillSources.set(sk, list);
  };
  for (const entryId of skilledPickedRaw) {
    if (entryId.startsWith('skill:')) {
      const sk = entryId.slice('skill:'.length);
      if (validSkillKeySet.has(sk)) registerFeatSkill(sk as SkillKey, 'Skilled');
    }
  }
  if (activeFeatNormSet.has('skill-expert')) {
    const picked = readSelection(state.choices.selections, 'feat-skill-expert-skill').slice(0, 1);
    for (const sk of picked) {
      if (validSkillKeySet.has(sk)) registerFeatSkill(sk as SkillKey, 'Skill Expert');
    }
  }
  if (activeFeatNormSet.has('prodigy')) {
    const picked = readSelection(state.choices.selections, 'feat-prodigy-skill').slice(0, 1);
    for (const sk of picked) {
      if (validSkillKeySet.has(sk)) registerFeatSkill(sk as SkillKey, 'Prodigy');
    }
  }

  const primalKnowledgeSkills = new Set<SkillKey>();
  const primalKnowledgeAllowed = new Set<SkillKey>(BARBARIAN_PRIMAL_KNOWLEDGE_SKILLS);
  for (const entry of resolvedClasses) {
    if (
      (state.ruleset === '2024' || entry.cls.edition === '2024') &&
      entry.cls.name.toLowerCase() === 'barbarian' &&
      entry.level >= 3
    ) {
      const chosenPk = readSelection(
        state.choices.selections,
        `skill-primal-knowledge-${entry.cls.id}`
      ) as SkillKey[];
      for (const sk of chosenPk.slice(0, 1)) {
        if (primalKnowledgeAllowed.has(sk)) primalKnowledgeSkills.add(sk);
      }
    }
  }

  const allProficientSkills = new Set<SkillKey>([
    ...backgroundSkills,
    ...speciesFixedSkills,
    ...speciesChosenSkills,
    ...startingClassSkills,
    ...multiclassChosenSkills.keys(),
    ...subclassBonusSkills,
    ...primalKnowledgeSkills,
    ...featSkillSources.keys(),
  ]);

  const nonScholarExpertiseSkills = new Set<SkillKey>(subclassExpertiseSkills);
  if (activeFeatNormSet.has('skill-expert')) {
    const picked = readSelection(state.choices.selections, 'feat-skill-expert-expertise').slice(0, 1);
    for (const sk of picked) {
      if (validSkillKeySet.has(sk) && allProficientSkills.has(sk as SkillKey)) {
        nonScholarExpertiseSkills.add(sk as SkillKey);
      }
    }
  }
  if (activeFeatNormSet.has('prodigy')) {
    const picked = readSelection(state.choices.selections, 'feat-prodigy-expertise').slice(0, 1);
    for (const sk of picked) {
      if (validSkillKeySet.has(sk) && allProficientSkills.has(sk as SkillKey)) {
        nonScholarExpertiseSkills.add(sk as SkillKey);
      }
    }
  }
  for (const entry of resolvedClasses) {
    for (const exp of getEffectiveExpertiseLevels(entry.cls, state.ruleset)) {
      if (entry.level < exp.level) continue;
      const chosen = readSelection(
        state.choices.selections,
        `expertise-${entry.cls.id}-lv-${exp.level}`,
        entry.isStarting ? `expertise-lv-${exp.level}` : undefined
      ) as SkillKey[];
      for (const sk of chosen.slice(0, exp.count)) {
        if (allProficientSkills.has(sk)) nonScholarExpertiseSkills.add(sk);
      }
    }
  }

  const expertiseSkills = new Set<SkillKey>(nonScholarExpertiseSkills);
  const wizardScholarSkillSet = new Set<SkillKey>(WIZARD_SCHOLAR_SKILLS);
  const scholarExpertiseSkills = new Set<SkillKey>();
  for (const entry of resolvedClasses) {
    if (
      (state.ruleset === '2024' || entry.cls.edition === '2024') &&
      entry.cls.name.toLowerCase() === 'wizard' &&
      entry.level >= 2
    ) {
      const chosen = readSelection(
        state.choices.selections,
        `expertise-wizard-scholar-${entry.cls.id}`
      ) as SkillKey[];
      for (const sk of chosen.slice(0, 1)) {
        if (
          wizardScholarSkillSet.has(sk) &&
          allProficientSkills.has(sk) &&
          !nonScholarExpertiseSkills.has(sk)
        ) {
          expertiseSkills.add(sk);
          scholarExpertiseSkills.add(sk);
        }
      }
    }
  }

  const skills: ComputedSkill[] = SKILLS.map((def) => {
    const mod = abilities[def.ability].modifier;
    const sources: string[] = [];
    let proficiency: ComputedSkill['proficiency'] = 'none';
    let bonus = mod;

    if (expertiseSkills.has(def.key)) {
      proficiency = 'expertise';
      bonus += proficiencyBonus * 2;
      sources.push(scholarExpertiseSkills.has(def.key) ? 'Scholar (Expertise)' : 'Expertise');
    } else if (allProficientSkills.has(def.key)) {
      proficiency = 'proficient';
      bonus += proficiencyBonus;
      if (backgroundSkills.has(def.key)) sources.push(background?.name ?? 'Background');
      if (speciesFixedSkills.has(def.key) || speciesChosenSkills.has(def.key)) {
        sources.push(species?.name ?? 'Species');
      }
      if (startingClassSkills.has(def.key)) sources.push(startingClass.cls.name);
      const mcSource = multiclassChosenSkills.get(def.key);
      if (mcSource) sources.push(`${mcSource} (Multiclass)`);
      if (primalKnowledgeSkills.has(def.key)) sources.push('Primal Knowledge');
      const fSources = featSkillSources.get(def.key);
      if (fSources) sources.push(...fSources);
    } else {
      const applicable = overlays.nonProficientSkillBonuses.filter(
        (b) => !b.abilities || b.abilities.includes(def.ability)
      );
      if (applicable.length > 0) {
        const best = applicable.reduce((a, b) => (b.bonus > a.bonus ? b : a));
        proficiency = 'half';
        bonus += best.bonus;
        sources.push(best.label);
      }
    }

    if (
      clericDivineOrder === 'thaumaturge' &&
      (def.key === 'arcana' || def.key === 'religion')
    ) {
      const thaumBonus = Math.max(1, abilities.wis.modifier);
      bonus += thaumBonus;
      sources.push(`Divine Order (Thaumaturge +${thaumBonus})`);
    }

    if (
      druidPrimalOrder === 'magician' &&
      (def.key === 'arcana' || def.key === 'nature')
    ) {
      const magBonus = Math.max(1, abilities.wis.modifier);
      bonus += magBonus;
      sources.push(`Primal Order (Magician +${magBonus})`);
    }

    if (feyWandererEntry && def.ability === 'cha') {
      const glamourBonus = Math.max(1, abilities.wis.modifier);
      bonus += glamourBonus;
      sources.push(`Otherworldly Glamour (+${glamourBonus} WIS)`);
    }

    if (astralArmsActive && def.ability === 'str' && abilities.wis.modifier > abilities.str.modifier) {
      const diff = abilities.wis.modifier - abilities.str.modifier;
      bonus += diff;
      sources.push(`Astral Self (+${diff} WIS)`);
    }

    if (exhaustionD20Penalty2024 > 0) {
      bonus -= exhaustionD20Penalty2024;
      sources.push(`Exhaustion −${exhaustionD20Penalty2024}`);
    }

    const advReasons: string[] = [];
    if (rageActive && def.ability === 'str') {
      advReasons.push('Rage');
    }
    if (adjustDensityActive && adjustDensityMode === 'double' && def.ability === 'str') {
      advReasons.push('Adjust Density (Double)');
    }
    if (bladesongEffective && def.key === 'acrobatics') {
      advReasons.push('Bladesong');
    }
    if (championEntry && championIs2024 && def.key === 'athletics') {
      advReasons.push('Remarkable Athlete');
    }

    const infiltratorArmorActive = Boolean(armorerEntry && armorerModel === 'infiltrator');
    const rawArmorStealthDisadv = equippedArmorItem
      ? Boolean(equippedArmorItem.stealthDisadvantage)
      : useLegacyArmor
        ? Boolean(legacyPreset.stealthDisadvantage)
        : false;
    const stealthDisadvFromArmor =
      rawArmorStealthDisadv &&
      !(state.ruleset === '2014' && overlays.mediumArmorMaster && effectiveArmorCategory === 'medium');
    const stealthDisadvArmorLabel =
      equippedArmorItem?.name ?? (useLegacyArmor ? legacyPreset.name.split(' (')[0] : 'Armor');

    const disadvReasons: string[] = [];
    if (adjustDensityActive && adjustDensityMode === 'halve' && def.ability === 'str') {
      disadvReasons.push('Adjust Density (Halve)');
    }
    if (def.key === 'stealth') {
      if (blessingTricksterActive) {
        advReasons.push('Blessing of the Trickster');
      }
      if (infiltratorArmorActive) {
        if (!stealthDisadvFromArmor) {
          advReasons.push('Infiltrator Armor');
        }
        // If wearing Heavy Armor with Stealth Disadvantage, Infiltrator's Dampening Field cancels it
      } else if (stealthDisadvFromArmor) {
        disadvReasons.push(stealthDisadvArmorLabel);
      }
    }
    if (exhaustion2014CheckDisadv) {
      disadvReasons.push(`Exhaustion Lv ${exhaustionLevel}`);
    }
    if (hasNonProficientArmor && (def.ability === 'str' || def.ability === 'dex')) {
      disadvReasons.push(nonProfArmorLabel);
    }
    for (const r of condCheckDisadvReasons) {
      disadvReasons.push(r);
    }
    if (condBlinded && def.key === 'perception') {
      sources.push('Blinded (auto-fail sight checks)');
    }
    if (condDeafened && def.key === 'perception') {
      sources.push('Deafened (auto-fail hearing checks)');
    }

    const isSilverTongue =
      Boolean(eloquenceBardEntry) && (def.key === 'persuasion' || def.key === 'deception');
    const isEarForDeceit = Boolean(inquisitiveEntry) && def.key === 'insight';

    return {
      key: def.key,
      label: def.label,
      ability: def.ability,
      proficiency,
      bonus,
      sources,
      advantage: advReasons.length > 0 || undefined,
      advantageReason: advReasons.length > 0 ? advReasons.join(' · ') : undefined,
      disadvantage: disadvReasons.length > 0 || undefined,
      disadvantageReason: disadvReasons.length > 0 ? disadvReasons.join(' · ') : undefined,
      minRoll: isSilverTongue ? 10 : isEarForDeceit ? 8 : undefined,
      minRollReason: isSilverTongue
        ? 'Silver Tongue'
        : isEarForDeceit
          ? 'Ear for Deceit'
          : undefined,
    };
  });

  // 13. Initiative, Speed (Heavy Armor STR penalty + Exhaustion), Passive Perception
  const subclassInitiativeBonuses: Array<{ bonus: number; label: string }> = [];
  if (watchersPaladinEntry && watchersPaladinEntry.level >= 7) {
    subclassInitiativeBonuses.push({ bonus: proficiencyBonus, label: 'Aura of the Sentinel' });
  }
  if (gloomStalkerEntry) {
    subclassInitiativeBonuses.push({ bonus: abilities.wis.modifier, label: 'Dread Ambusher' });
  }
  if (swashbucklerEntry) {
    subclassInitiativeBonuses.push({ bonus: abilities.cha.modifier, label: 'Rakish Audacity' });
  }
  if (chronurgyEntry) {
    subclassInitiativeBonuses.push({ bonus: abilities.int.modifier, label: 'Temporal Awareness' });
  }
  if (warMagicEntry) {
    subclassInitiativeBonuses.push({ bonus: abilities.int.modifier, label: 'Tactical Wit' });
  }

  const hasBarbFeralInstinct2024 = resolvedClasses.some(
    (e) =>
      e.cls.name.toLowerCase() === 'barbarian' &&
      (state.ruleset === '2024' || e.cls.edition === '2024') &&
      e.level >= 7
  );
  const initiativeAdvantageSources: string[] = [];
  if (hasBarbFeralInstinct2024) initiativeAdvantageSources.push('Feral Instinct');
  if (twilightClericEntry) initiativeAdvantageSources.push('Vigilant Blessing');
  if (championEntry && championIs2024) initiativeAdvantageSources.push('Remarkable Athlete');
  if (assassinEntry && assassinIs2024) initiativeAdvantageSources.push('Assassinate');
  if (state.ruleset === '2024' && condInvisible) initiativeAdvantageSources.push('Invisible');

  const initiativeDisadvantageSources: string[] = [];
  if (hasNonProficientArmor) initiativeDisadvantageSources.push(nonProfArmorLabel);
  if (exhaustion2014CheckDisadv) {
    initiativeDisadvantageSources.push(`Exhaustion Lv ${exhaustionLevel}`);
  }
  if (state.ruleset === '2024') {
    const incapInit = [
      condIncapacitated ? 'Incapacitated' : null,
      condParalyzed ? 'Paralyzed' : null,
      condPetrified ? 'Petrified' : null,
      condStunned ? 'Stunned' : null,
      condUnconscious ? 'Unconscious' : null,
    ].filter((x): x is string => Boolean(x));
    for (const c of incapInit) initiativeDisadvantageSources.push(c);
  }

  // Half-PB initiative bonuses (Jack of All Trades, Remarkable Athlete) do not stack: highest applies
  const bestNonProfInitBonus =
    overlays.nonProficientInitiativeBonuses.length > 0
      ? overlays.nonProficientInitiativeBonuses.reduce((a, b) => (b.bonus > a.bonus ? b : a))
      : null;

  const initOverlayTotal =
    overlays.initiativeBonuses.reduce((sum, b) => sum + b.bonus, 0) +
    (bestNonProfInitBonus?.bonus ?? 0) +
    subclassInitiativeBonuses.reduce((sum, b) => sum + b.bonus, 0);
  const initiative = dexMod + initOverlayTotal - exhaustionD20Penalty2024;
  const initiativeBreakdown = [
    `DEX ${formatSigned(dexMod)}`,
    ...overlays.initiativeBonuses.map((b) => `${b.label} ${formatSigned(b.bonus)}`),
    ...(bestNonProfInitBonus
      ? [`${bestNonProfInitBonus.label} ${formatSigned(bestNonProfInitBonus.bonus)}`]
      : []),
    ...subclassInitiativeBonuses.map((b) => `${b.label} ${formatSigned(b.bonus)}`),
    ...(exhaustionD20Penalty2024 > 0 ? [`Exhaustion −${exhaustionD20Penalty2024}`] : []),
  ];

  // #30: 2024 Ranger Lv 6 Roving (+10 ft Speed + Climb & Swim Speed equal to Speed when not wearing Heavy Armor)
  const isWearingHeavyArmorNow =
    equippedArmorItem?.armorCategory === 'heavy' ||
    (!equippedArmorItem && useLegacyArmor && legacyPreset.category === 'heavy');
  const hasRangerRoving2024 =
    !isWearingHeavyArmorNow &&
    resolvedClasses.some(
      (e) =>
        e.cls.name.toLowerCase() === 'ranger' &&
        (state.ruleset === '2024' || e.cls.edition === '2024') &&
        e.level >= 6
    );
  const rovingSpeedBonus = hasRangerRoving2024 ? 10 : 0;

  const speedOverlayTotal = overlays.speedBonuses.reduce((sum, b) => sum + b.bonus, 0);
  const auraAlacrityBonus = gloryPaladinEntry && gloryPaladinEntry.level >= 7 ? 10 : 0;
  const infiltratorSpeedBonus = armorerEntry && armorerModel === 'infiltrator' ? 5 : 0;
  const transmutationSpeedBonus =
    transmutationHasStone && transmutersStone === 'speed' ? 10 : 0;
  const adjustDensitySpeedDelta = adjustDensityActive
    ? adjustDensityMode === 'halve'
      ? 10
      : -10
    : 0;
  let walkSpeed = Math.max(
    0,
    mergedSpeciesSpeed.walk +
      speedOverlayTotal +
      rovingSpeedBonus +
      (bladesongEffective ? 10 : 0) +
      auraAlacrityBonus +
      infiltratorSpeedBonus +
      transmutationSpeedBonus +
      adjustDensitySpeedDelta
  );
  const speedBreakdown = [
    `${species ? species.name : 'Base'} ${mergedSpeciesSpeed.walk} ft`,
    ...overlays.speedBonuses.map((b) => `${b.label} +${b.bonus} ft`),
    ...(rovingSpeedBonus > 0 ? ['Roving +10 ft'] : []),
    ...(bladesongEffective ? ['Bladesong +10 ft'] : []),
    ...(auraAlacrityBonus > 0 ? ['Aura of Alacrity +10 ft'] : []),
    ...(infiltratorSpeedBonus > 0 ? ['Infiltrator Armor +5 ft'] : []),
    ...(transmutationSpeedBonus > 0 ? ["Transmuter's Stone +10 ft"] : []),
    ...(adjustDensitySpeedDelta > 0
      ? ['Adjust Density (Halve) +10 ft']
      : adjustDensitySpeedDelta < 0
        ? ['Adjust Density (Double) −10 ft']
        : []),
  ];
  const speedPenaltyNotes: string[] = [];

  // Collect raw alternate speeds before applying global movement penalties (Heavy Armor STR, Exhaustion, Zero-Speed conditions)
  let flySpeed =
    seaDruidEntry && seaDruidEntry.level >= 10 && wrathOfTheSeaActive
      ? Math.max(mergedSpeciesSpeed.fly ?? 0, walkSpeed)
      : mergedSpeciesSpeed.fly;
  const maxSwimCandidate = Math.max(
    mergedSpeciesSpeed.swim ?? 0,
    hasRangerRoving2024 ? walkSpeed : 0,
    seaDruidEntry && seaDruidEntry.level >= 6 ? walkSpeed : 0,
    fathomlessWarlockEntry ? 40 : 0
  );
  let swimSpeed = maxSwimCandidate > 0 ? maxSwimCandidate : undefined;
  const maxClimbCandidate = Math.max(
    mergedSpeciesSpeed.climb ?? 0,
    hasRangerRoving2024 ? walkSpeed : 0,
    thiefEntry ? walkSpeed : 0
  );
  let climbSpeed = maxClimbCandidate > 0 ? maxClimbCandidate : undefined;

  const applyFlatSpeedReduction = (loss: number) => {
    walkSpeed = Math.max(0, walkSpeed - loss);
    if (flySpeed !== undefined) flySpeed = Math.max(0, flySpeed - loss);
    if (swimSpeed !== undefined) swimSpeed = Math.max(0, swimSpeed - loss);
    if (climbSpeed !== undefined) climbSpeed = Math.max(0, climbSpeed - loss);
  };
  const applyHalfSpeed = () => {
    walkSpeed = Math.floor(walkSpeed / 2);
    if (flySpeed !== undefined) flySpeed = Math.floor(flySpeed / 2);
    if (swimSpeed !== undefined) swimSpeed = Math.floor(swimSpeed / 2);
    if (climbSpeed !== undefined) climbSpeed = Math.floor(climbSpeed / 2);
  };
  const applyZeroSpeed = () => {
    walkSpeed = 0;
    if (flySpeed !== undefined) flySpeed = 0;
    if (swimSpeed !== undefined) swimSpeed = 0;
    if (climbSpeed !== undefined) climbSpeed = 0;
  };

  // Heavy Armor STR requirement check (-10 ft speed unless 2014 Dwarf or Armorer Arcane Armor)
  const dwarfIgnoresHeavyArmorPenalty =
    state.ruleset === '2014' && species?.baseRaceName.toLowerCase() === 'dwarf';
  const armorerIgnoresStrReq = Boolean(armorerEntry);
  const activeArmorStrReq =
    equippedArmorItem?.strengthReq ?? (useLegacyArmor ? legacyPreset.strengthReq : undefined);
  const activeArmorLabel =
    equippedArmorItem?.name ?? (useLegacyArmor ? legacyPreset.name.split(' (')[0] : 'Heavy Armor');
  if (
    activeArmorStrReq &&
    abilities.str.total < activeArmorStrReq &&
    !dwarfIgnoresHeavyArmorPenalty &&
    !armorerIgnoresStrReq
  ) {
    applyFlatSpeedReduction(10);
    const note = `${activeArmorLabel} requires STR ${activeArmorStrReq} (−10 ft)`;
    speedBreakdown.push(note);
    speedPenaltyNotes.push(note);
  }

  // Exhaustion Speed Penalty (applies to all speeds)
  if (state.ruleset === '2024' && exhaustionLevel > 0) {
    const exhSpeedLoss = exhaustionLevel * 5;
    applyFlatSpeedReduction(exhSpeedLoss);
    const note = `Exhaustion Lv ${exhaustionLevel} (−${exhSpeedLoss} ft)`;
    speedBreakdown.push(note);
    speedPenaltyNotes.push(note);
  } else if (state.ruleset === '2014' && exhaustionLevel >= 5) {
    applyZeroSpeed();
    const note = `Exhaustion Lv ${exhaustionLevel} (Speed 0 ft)`;
    speedBreakdown.push(note);
    speedPenaltyNotes.push(note);
  } else if (state.ruleset === '2014' && exhaustionLevel >= 2) {
    applyHalfSpeed();
    const note = `Exhaustion Lv ${exhaustionLevel} (Speed halved)`;
    speedBreakdown.push(note);
    speedPenaltyNotes.push(note);
  }

  // Zero-Speed Conditions (Grappled, Restrained, Paralyzed, Petrified, Unconscious, 2014 Stunned)
  if (condZeroSpeedReasons.length > 0) {
    applyZeroSpeed();
    const note = `Speed 0 ft (${condZeroSpeedReasons.join(', ')})`;
    speedBreakdown.push(note);
    speedPenaltyNotes.push(note);
  }

  const speed: SpeciesSpeed = {
    walk: walkSpeed,
    ...(flySpeed !== undefined ? { fly: flySpeed } : {}),
    ...(swimSpeed !== undefined ? { swim: swimSpeed } : {}),
    ...(climbSpeed !== undefined ? { climb: climbSpeed } : {}),
  };
  if (thiefEntry) {
    speedBreakdown.push(
      `Second-Story Work: Climb ${speed.climb} ft · Jump +${Math.max(0, dexMod)} ft`
    );
  }
  const speedPenaltyNote = speedPenaltyNotes.length > 0 ? speedPenaltyNotes.join(' · ') : null;

  const perceptionSkill = skills.find((s) => s.key === 'perception')!;
  const insightSkill = skills.find((s) => s.key === 'insight')!;
  const investigationSkill = skills.find((s) => s.key === 'investigation')!;
  const passiveAdvDelta = (sk: ComputedSkill) =>
    sk.advantage && !sk.disadvantage ? 5 : sk.disadvantage && !sk.advantage ? -5 : 0;
  const passivePercBonus = overlays.passivePerceptionBonuses.reduce((s, b) => s + b.bonus, 0);
  const passiveInvBonus = overlays.passiveInvestigationBonuses.reduce((s, b) => s + b.bonus, 0);
  const passivePerception =
    10 + perceptionSkill.bonus + passivePercBonus + passiveAdvDelta(perceptionSkill);
  const passiveInsight = 10 + insightSkill.bonus + passiveAdvDelta(insightSkill);
  const passiveInvestigation =
    10 + investigationSkill.bonus + passiveInvBonus + passiveAdvDelta(investigationSkill);

  // 14. Spellcasting + Subclass Spells (2024 Always Prepared & 2014 Warlock Expanded) + Innate Spells
  const casterEntriesForSlots: Array<{ progression: CasterProgression; level: number }> = [];
  const casters: ComputedClassSpellcasting[] = [];
  const resolvedClassSlotMeta: ResolvedClassSlotMeta[] = [];

  const subclassSpells: ComputedSpellcasting['subclassSpells'] = [];
  const expandedPatronSpells: ComputedSpellcasting['expandedPatronSpells'] = [];
  const mysticArcanum: ComputedSpellcasting['mysticArcanum'] = [];
  const wizardSpellbook: ComputedSpellcasting['wizardSpellbook'] = [];
  let wizardClassId: string | null = null;
  let wizardLevel: number | undefined;
  let wizardMaxSpellLevel: number | undefined;
  let wizardSpellbookExpectedCount: number | undefined;
  let wizardLevelUpCap: number | undefined;
  let wizardLevelUpCount: number | undefined;
  let wizardSubclassSpellCount: number | undefined;
  let wizardCopiedSpellCount: number | undefined;
  let wizardSavantSchool: string | null | undefined;
  let wizardSavantIs2024: boolean | undefined;
  let wizardPreparedLimit: number | undefined;
  const wizardSpellMasterySpells: CompendiumSpell[] = [];
  const wizardSignatureSpells: CompendiumSpell[] = [];
  const rawInnateGrants: Array<InnateSpellGrant & { sourceLabel: string }> = [];

  const toSpellEntry = (sp: CompendiumSpell): ComputedSpellEntry => ({
    id: sp.id,
    name: sp.name,
    level: sp.level,
    school: sp.school,
    castingTime: sp.castingTime,
    range: sp.range,
    components: sp.components,
    duration: sp.duration,
    concentration: sp.concentration,
    ritual: sp.ritual,
    description: sp.description,
    atHigherLevels: sp.atHigherLevels,
    scalingLevelDice: sp.scalingLevelDice,
  });

  for (const entry of resolvedClasses) {
    const effectiveProgression: CasterProgression =
      entry.cls.casterProgression !== 'none'
        ? entry.cls.casterProgression
        : entry.subclass?.casterProgression ?? 'none';

    const effectiveSpellAbility: AbilityKey | null =
      entry.cls.spellcastingAbility ?? entry.subclass?.spellcastingAbility ?? null;

    const singleProg = computeSpellSlotProgression(
      effectiveProgression,
      entry.level,
      state.ruleset
    );
    const cantripsLimit = effectiveSpellAbility
      ? computeCantripsLimit(entry.cls, entry.subclass, entry.level)
      : 0;

    const classCastingActive =
      effectiveSpellAbility !== null && (singleProg.maxSpellLevel > 0 || cantripsLimit > 0);

    if (
      effectiveProgression !== 'none' &&
      (effectiveProgression === 'pact' || singleProg.maxSpellLevel > 0)
    ) {
      casterEntriesForSlots.push({ progression: effectiveProgression, level: entry.level });
    }

    const spellMod = effectiveSpellAbility ? abilities[effectiveSpellAbility].modifier : 0;
    const spellsLimit = classCastingActive
      ? computeSpellsLimit(
          entry.cls,
          entry.subclass,
          entry.level,
          spellMod,
          singleProg.maxSpellLevel,
          state.ruleset
        )
      : 0;

    const spellListClass = classCastingActive
      ? entry.cls.casterProgression === 'none' && entry.subclass?.casterProgression === 'third'
        ? /mystic[\s-]?arts/i.test(`${entry.subclass.id} ${entry.subclass.name}`)
          ? 'sorcerer'
          : 'wizard'
        : entry.cls.name.toLowerCase()
      : null;

    resolvedClassSlotMeta.push({
      cls: entry.cls,
      subclass: entry.subclass,
      level: entry.level,
      isStarting: entry.isStarting,
      cantripsLimit: classCastingActive ? cantripsLimit : 0,
      spellsLimit: classCastingActive ? spellsLimit : 0,
      maxClassSpellLevel: classCastingActive ? singleProg.maxSpellLevel : 0,
      spellListClass,
    });

    // Extract unlocked Subclass Spells (Cleric, Paladin, Sorcerer with Clockwork/Aberrant Swap, Land Druid Terrain, Vestige Domain, 2024 Warlock, 2014 Warlock Expanded)
    const entrySubclassUnlocked = Boolean(
      entry.subclass && entry.level >= getEffectiveSubclassUnlockLevel(entry.cls, state.ruleset)
    );
    const isLandDruid =
      entry.cls.name.toLowerCase() === 'druid' &&
      entrySubclassUnlocked &&
      entry.subclass &&
      /\bland\b/i.test(`${entry.subclass.id} ${entry.subclass.name}`);

    const isLunarSorcerer =
      entry.cls.name.toLowerCase() === 'sorcerer' &&
      entrySubclassUnlocked &&
      entry.subclass &&
      /\blunar\b/i.test(`${entry.subclass.id} ${entry.subclass.name}`);

    const isVestigeWarlock =
      entry.cls.name.toLowerCase() === 'warlock' &&
      entrySubclassUnlocked &&
      entry.subclass &&
      /\bvestige\b/i.test(`${entry.subclass.id} ${entry.subclass.name}`);

    if (isLandDruid && entry.subclass) {
      const terrainGrants = landDruidIs2024
        ? LAND_DRUID_SPELLS_2024[resolvedLandTerrain as LandTerrain2024] ??
          LAND_DRUID_SPELLS_2024.temperate
        : LAND_DRUID_SPELLS_2014[resolvedLandTerrain as LandTerrain2014] ??
          LAND_DRUID_SPELLS_2014.forest;
      const terrainTitle =
        resolvedLandTerrain.charAt(0).toUpperCase() + resolvedLandTerrain.slice(1);
      for (const grant of terrainGrants) {
        if (entry.level >= grant.level) {
          const matched = lookupSpellByName(grant.spellName);
          subclassSpells.push({
            ...(matched
              ? toSpellEntry(matched)
              : { id: `land-${slugifyId(grant.spellName)}`, name: grant.spellName, level: 1 }),
            subclassName: `Circle of the Land (${terrainTitle})`,
            className: entry.cls.name,
          });
        }
      }
    } else if (isVestigeWarlock && entry.subclass) {
      const domainDef = vestigeDomainSpec;
      for (const grant of domainDef.spells) {
        if (entry.level >= grant.level) {
          const matched = lookupSpellByName(grant.spellName);
          subclassSpells.push({
            ...(matched
              ? toSpellEntry(matched)
              : { id: `vestige-${slugifyId(grant.spellName)}`, name: grant.spellName, level: 1 }),
            subclassName: `Vestige (${domainDef.label} Domain)`,
            className: entry.cls.name,
          });
        }
      }
    } else if (isLunarSorcerer && entry.subclass) {
      // Lunar Embodiment: learn all 3 phases' spells; highlight the active Lunar Phase
      for (const phaseKey of ['full', 'new', 'crescent'] as const) {
        const pDef = LUNAR_PHASES[phaseKey];
        const isActivePhase = phaseKey === lunarPhase;
        for (const grant of pDef.spells) {
          if (entry.level >= grant.level) {
            const matched = lookupSpellByName(grant.spellName);
            subclassSpells.push({
              ...(matched
                ? toSpellEntry(matched)
                : { id: `lunar-${slugifyId(grant.spellName)}`, name: grant.spellName, level: 1 }),
              subclassName: isActivePhase
                ? `Lunar Sorcery (★ ${pDef.label})`
                : `Lunar Sorcery (${pDef.label})`,
              className: entry.cls.name,
            });
          }
        }
      }
    } else if (entrySubclassUnlocked && entry.subclass?.additionalSpells) {
      const swapRules =
        entry.cls.name.toLowerCase() === 'sorcerer'
          ? getSorcererBonusSwapRules(entry.subclass)
          : null;
      const bonusSwaps = swapRules ? trackers.sorcererBonusSpellSwaps ?? {} : {};
      const isDivineSoulSub =
        entry.cls.name.toLowerCase() === 'sorcerer' &&
        /divine[\s-]?soul/i.test(`${entry.subclass.id} ${entry.subclass.name}`);
      const isGenieWarlockSub =
        entry.cls.name.toLowerCase() === 'warlock' &&
        /\bgenie\b/i.test(`${entry.subclass.id} ${entry.subclass.name}`);

      for (const grant of entry.subclass.additionalSpells) {
        if (grant.variant) {
          const variantLower = grant.variant.trim().toLowerCase();
          if (isDivineSoulSub && variantLower !== divineSoulAffinity.toLowerCase()) continue;
          if (isGenieWarlockSub && variantLower !== genieKind.toLowerCase()) continue;
        }
        if (grant.mode === 'prepared' || grant.mode === 'known') {
          if (entry.level >= grant.unlockLevel) {
            const swappedId = swapRules ? bonusSwaps[grant.spellName.toLowerCase()] : undefined;
            const swappedSpell = swappedId ? lookupSpellById(swappedId) : undefined;
            const matched = swappedSpell ?? lookupSpellByName(grant.spellName);
            subclassSpells.push({
              ...(matched
                ? toSpellEntry(matched)
                : { id: `sub-${slugifyId(grant.spellName)}`, name: grant.spellName, level: 1 }),
              subclassName: swappedSpell ? `${entry.subclass.name} · Swapped` : entry.subclass.name,
              className: entry.cls.name,
            });
          }
        } else if (grant.mode === 'expanded') {
          if (grant.unlockLevel <= singleProg.maxSpellLevel) {
            const matched = lookupSpellByName(grant.spellName);
            expandedPatronSpells.push({
              ...(matched
                ? toSpellEntry(matched)
                : {
                    id: `exp-${slugifyId(grant.spellName)}`,
                    name: grant.spellName,
                    level: grant.unlockLevel,
                  }),
              subclassName: entry.subclass.name,
              className: entry.cls.name,
            });
          }
        } else if (grant.mode === 'innate') {
          if (entry.level >= grant.unlockLevel) {
            rawInnateGrants.push({
              spellName: grant.spellName,
              unlockLevel: grant.unlockLevel,
              usage: grant.usage ?? 'At-will',
              sourceLabel: entry.subclass.name,
            });
          }
        }
      }
    }

    if (classCastingActive && effectiveSpellAbility) {
      const selectedCantripIds = readSelection(
        state.choices.selections,
        `cantrips-${entry.cls.id}`,
        entry.isStarting ? 'cantrips' : undefined
      ).slice(0, cantripsLimit);

      const selectedCantrips = selectedCantripIds
        .map((id) => lookupSpellById(id))
        .filter((sp): sp is NonNullable<typeof sp> => Boolean(sp && sp.level === 0))
        .map(toSpellEntry);

      const selectedSpellIds = readSelection(
        state.choices.selections,
        `spells-${entry.cls.id}`,
        entry.isStarting ? 'spells' : undefined
      ).slice(0, spellsLimit);

      let filteredSelectedSpellIds = selectedSpellIds;

      // Unified Wizard Spellbook (Level-Up + Subclass Savant + Copied) + 2024 Lv 18 Spell Mastery & Lv 20 Signature Spells
      if (entry.cls.name.toLowerCase() === 'wizard') {
        wizardClassId = entry.cls.id;
        wizardLevel = entry.level;
        wizardMaxSpellLevel = Math.min(9, Math.ceil(entry.level / 2));
        wizardLevelUpCap = getWizardLevelUpSpellbookCap(entry.level);
        wizardSpellbookExpectedCount = wizardLevelUpCap;
        wizardPreparedLimit = spellsLimit;

        const subclassUnlockedForWiz = Boolean(
          entry.subclass && entry.level >= getEffectiveSubclassUnlockLevel(entry.cls, state.ruleset)
        );
        const savantSchool = subclassUnlockedForWiz ? getWizardSavantSchool(entry.subclass) : null;
        const savantIs2024 = Boolean(savantSchool && isSubclass2024(entry.subclass, state.ruleset));
        wizardSavantSchool = savantSchool;
        wizardSavantIs2024 = savantIs2024;
        const savantLimit =
          savantIs2024 && entry.level >= 3
            ? getWizardSavant2024FreeSpellCount(entry.level, wizardMaxSpellLevel)
            : 0;

        // 1. Level-Up bucket (kept intact during live editing so over-cap spells can be highlighted rather than silently dropped)
        const levelUpIds = [...new Set(state.wizardSpellbook ?? [])];
        const levelUpIdSet = new Set(levelUpIds);

        // 2. Subclass Savant bucket (free school spells, does not consume level-up cap)
        const subclassIdSet = new Set<string>();
        const savantMatchedSpells: Array<{ id: string; level: number }> = [];
        if (savantLimit > 0 && savantSchool) {
          const rawSavantIds = state.choices.selections['wizard-savant-spells'] ?? [];
          for (const sid of rawSavantIds) {
            if (levelUpIdSet.has(sid) || subclassIdSet.has(sid)) continue;
            const sp = lookupSpellById(sid);
            if (
              sp &&
              sp.level >= 1 &&
              sp.school.toLowerCase() === savantSchool.toLowerCase()
            ) {
              subclassIdSet.add(sid);
              savantMatchedSpells.push({ id: sid, level: sp.level });
            }
          }
        }

        // 3. Copied Spells bucket (uncapped, deduplicated against Level-Up & Subclass)
        const copiedIdSet = new Set<string>();
        for (const cid of state.copiedSpells ?? []) {
          if (levelUpIdSet.has(cid) || subclassIdSet.has(cid) || copiedIdSet.has(cid)) continue;
          copiedIdSet.add(cid);
        }

        // Legacy fallback: include any selected prepared spells not yet listed in any bucket
        for (const pid of selectedSpellIds) {
          if (!levelUpIdSet.has(pid) && !subclassIdSet.has(pid) && !copiedIdSet.has(pid)) {
            levelUpIdSet.add(pid);
          }
        }

        // Identify any over-cap Level-Up or Savant spells (e.g., after lowering Wizard level)
        const levelUpSpellMeta = [...levelUpIdSet]
          .map((id) => lookupSpellById(id))
          .filter((sp): sp is CompendiumSpell => Boolean(sp && sp.level >= 1))
          .map((sp) => ({ id: sp.id, level: sp.level }));
        const overCapLevelUpIds = findOverCapWizardSpellIds(entry.level, levelUpSpellMeta, 'level-up');
        const overCapSavantIds = findOverCapWizardSpellIds(entry.level, savantMatchedSpells, 'savant');

        // Unified Effective Spellbook IDs (deduplicated, preserving origin)
        const effectiveBookIds = [
          ...levelUpIdSet,
          ...subclassIdSet,
          ...copiedIdSet,
        ];
        const bookIdSet = new Set(effectiveBookIds);
        const bookEntries = effectiveBookIds
          .map((id) => lookupSpellById(id))
          .filter((sp): sp is CompendiumSpell => Boolean(sp && sp.level >= 1))
          .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));

        const wizIs2024 = state.ruleset === '2024' || entry.cls.edition === '2024';
        const isOneAction = (sp: CompendiumSpell) => /^1\s+action\b/i.test((sp.castingTime ?? '').trim());
        const masteryIdSet = new Set<string>();
        const signatureIdSet = new Set<string>();

        if (wizIs2024 && entry.level >= 18) {
          const m1Id = (state.choices.selections['wizard-spell-mastery-1'] ?? [])[0];
          const m1Spell = m1Id && bookIdSet.has(m1Id) ? lookupSpellById(m1Id) : undefined;
          if (m1Spell && m1Spell.level === 1 && isOneAction(m1Spell)) {
            masteryIdSet.add(m1Spell.id);
            wizardSpellMasterySpells.push(m1Spell);
          }
          const m2Id = (state.choices.selections['wizard-spell-mastery-2'] ?? [])[0];
          const m2Spell = m2Id && bookIdSet.has(m2Id) ? lookupSpellById(m2Id) : undefined;
          if (m2Spell && m2Spell.level === 2 && isOneAction(m2Spell)) {
            masteryIdSet.add(m2Spell.id);
            wizardSpellMasterySpells.push(m2Spell);
          }
        }

        if (wizIs2024 && entry.level >= 20) {
          const rawSigIds = (state.choices.selections['wizard-signature-spells'] ?? []).slice(0, 2);
          for (const sigId of rawSigIds) {
            if (signatureIdSet.has(sigId) || !bookIdSet.has(sigId)) continue;
            const sigSpell = lookupSpellById(sigId);
            if (sigSpell && sigSpell.level === 3) {
              signatureIdSet.add(sigSpell.id);
              wizardSignatureSpells.push(sigSpell);
            }
          }
        }

        // Spell Mastery & Signature Spells are Always Prepared (free) and do not count against prepared limit
        filteredSelectedSpellIds = selectedSpellIds.filter(
          (id) => !masteryIdSet.has(id) && !signatureIdSet.has(id)
        );
        const preparedIdSet = new Set(filteredSelectedSpellIds);

        let lvUpCnt = 0;
        let subCnt = 0;
        let copCnt = 0;
        for (const sp of bookEntries) {
          const origin = levelUpIdSet.has(sp.id)
            ? 'level-up'
            : subclassIdSet.has(sp.id)
              ? 'subclass'
              : 'copied';
          if (origin === 'level-up') lvUpCnt += 1;
          else if (origin === 'subclass') subCnt += 1;
          else copCnt += 1;

          const isMastery = masteryIdSet.has(sp.id);
          const isSignature = signatureIdSet.has(sp.id);
          const isOverBudget =
            (origin === 'level-up' && overCapLevelUpIds.has(sp.id)) ||
            (origin === 'subclass' && overCapSavantIds.has(sp.id));
          wizardSpellbook.push({
            ...toSpellEntry(sp),
            prepared: isMastery || isSignature || preparedIdSet.has(sp.id),
            classId: entry.cls.id,
            origin,
            ...(isOverBudget ? { overBudget: true } : {}),
            ...(isMastery
              ? {
                  alwaysPreparedReason: 'Spell Mastery',
                  freeCastBadge: 'Spell Mastery • At-Will',
                  freeCastTooltip: `Always prepared (free). Cast at Lv ${sp.level} without expending a spell slot; upcasting uses a spell slot as normal.`,
                  spellMasteryAtWill: true,
                }
              : isSignature
                ? {
                    alwaysPreparedReason: 'Signature Spell',
                    freeCastBadge: 'Signature • 1/SR',
                    freeCastTooltip:
                      'Always prepared (free). Cast once at 3rd level without expending a spell slot per Short or Long Rest.',
                    signatureResourceId: `wizard-signature-${sp.id}`,
                  }
                : {}),
          });
        }
        wizardLevelUpCount = lvUpCnt;
        wizardSubclassSpellCount = subCnt;
        wizardCopiedSpellCount = copCnt;
      }

      const selectedSpells = filteredSelectedSpellIds
        .map((id) => lookupSpellById(id))
        .filter(
          (sp): sp is NonNullable<typeof sp> =>
            Boolean(sp && sp.level >= 1 && sp.level <= singleProg.maxSpellLevel)
        )
        .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
        .map(toSpellEntry);

      // Warlock Mystic Arcanum (Lv 11/13/15/17 -> 6th/7th/8th/9th level spells)
      if (entry.cls.name.toLowerCase() === 'warlock') {
        const arcanumTiers: Array<{ classLv: number; spellLv: number }> = [
          { classLv: 11, spellLv: 6 },
          { classLv: 13, spellLv: 7 },
          { classLv: 15, spellLv: 8 },
          { classLv: 17, spellLv: 9 },
        ];
        for (const tier of arcanumTiers) {
          if (entry.level < tier.classLv) continue;
          const chosenId = readSelection(
            state.choices.selections,
            `mystic-arcanum-${entry.cls.id}-lv-${tier.spellLv}`
          )[0];
          if (chosenId) {
            const matched = lookupSpellById(chosenId);
            if (matched) {
              mysticArcanum.push({
                ...toSpellEntry(matched),
                arcanumLevel: tier.spellLv,
                expended: Boolean(state.expendedMysticArcanum?.[tier.spellLv]),
              });
            }
          }
        }
      }

      const entryIs2024 = entry.cls.edition
        ? entry.cls.edition === '2024'
        : state.ruleset === '2024';
      const clsLowerName = entry.cls.name.toLowerCase();
      const hasRitualCasterFeat = activeFeats.some(
        (f) => normalizeOverlayFeatureId(f.id || f.name) === 'ritual-caster'
      );
      const hasBookOfAncientSecrets = normalizedOptIds.has('book-of-ancient-secrets');
      const canRitualCast = entryIs2024
        ? true
        : ['bard', 'cleric', 'druid', 'wizard', 'artificer'].includes(clsLowerName) ||
          (clsLowerName === 'warlock' && hasBookOfAncientSecrets) ||
          hasRitualCasterFeat;
      const isSorcererInnateActive = innateSorceryActive && clsLowerName === 'sorcerer';

      casters.push({
        classId: entry.cls.id,
        className: entry.cls.name,
        ability: effectiveSpellAbility,
        abilityLabel: ABILITY_LABELS[effectiveSpellAbility],
        spellSaveDC:
          8 +
          proficiencyBonus +
          spellMod +
          totalItemSpellSaveDcBonus +
          (isSorcererInnateActive ? 1 : 0),
        spellAttackBonus:
          proficiencyBonus + spellMod + totalItemSpellAttackBonus - exhaustionD20Penalty2024,
        spellAttackAdvantage: isSorcererInnateActive ? 'Innate Sorcery' : undefined,
        canRitualCast,
        maxSpellLevel: singleProg.maxSpellLevel,
        cantripsLimit,
        spellsLimit,
        isPactMagic: effectiveProgression === 'pact',
        selectedCantrips,
        selectedSpells,
      });
    }
  }

  // Dedupe & sort subclass spells
  const uniqueSubclassSpells = subclassSpells
    .filter(
      (sp, idx, arr) =>
        arr.findIndex(
          (x) => x.name.toLowerCase() === sp.name.toLowerCase() && x.subclassName === sp.subclassName
        ) === idx
    )
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));

  const uniqueExpandedSpells = expandedPatronSpells
    .filter(
      (sp, idx, arr) =>
        arr.findIndex(
          (x) => x.name.toLowerCase() === sp.name.toLowerCase() && x.subclassName === sp.subclassName
        ) === idx
    )
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));

  // Species & Invocation Innate Spells
  if (species?.innateSpells) {
    for (const g of species.innateSpells) {
      if (g.unlockLevel <= totalLevel) {
        rawInnateGrants.push({ ...g, sourceLabel: `Species (${species.name})` });
      }
    }
  }
  if (subOption?.innateSpells) {
    for (const g of subOption.innateSpells) {
      if (g.unlockLevel <= totalLevel) {
        rawInnateGrants.push({
          ...g,
          sourceLabel: `Species (${species?.name ?? ''} — ${subOption.name})`,
        });
      }
    }
  }
  for (const opt of activeOptionalFeatures) {
    const normId = normalizeOverlayFeatureId(opt.id);
    const grants =
      opt.innateSpells && opt.innateSpells.length > 0
        ? opt.innateSpells
        : INVOCATION_SPELL_FALLBACKS[normId] ?? [];
    for (const g of grants) {
      if (g.unlockLevel <= totalLevel) {
        rawInnateGrants.push({ ...g, sourceLabel: `Invocation (${opt.name})` });
      }
    }
  }

  // Subclass Innate & Feature Spells: Circle of Stars Star Map, Way of Shadow Shadow Arts, Cartographer, College of the Moon
  if (cartographerEntry) {
    rawInnateGrants.push({
      spellName: 'Faerie Fire',
      unlockLevel: 3,
      usage: `${Math.max(1, abilities.int.modifier)}/Long Rest Free`,
      sourceLabel: 'Illuminated Cartography',
    });
  }
  if (moonBardEntry) {
    const moonCantripId = readSelection(
      state.choices.selections,
      `cantrip-moon-bard-${moonBardEntry.cls.id}`
    )[0];
    if (moonCantripId) {
      const moonCantrip = lookupSpellById(moonCantripId);
      if (moonCantrip) {
        rawInnateGrants.push({
          spellName: moonCantrip.name,
          unlockLevel: 3,
          usage: 'Cantrip',
          sourceLabel: 'Primal Lore (Moon)',
        });
      }
    }
    if (moonBardEntry.level >= 6) {
      const moonbeam = lookupSpellByName('Moonbeam');
      if (
        moonbeam &&
        !uniqueSubclassSpells.some((s) => s.name.toLowerCase() === 'moonbeam')
      ) {
        uniqueSubclassSpells.push({
          ...toSpellEntry(moonbeam),
          subclassName: 'College of the Moon',
          className: 'Bard',
        });
      }
    }
  }
  // Cleric Nature / Arcana / Death Bonus Cantrips & Lv 17 Arcane Mastery Spells
  if (natureClericEntry) {
    const natCantripId = readSelection(
      state.choices.selections,
      `cantrip-nature-cleric-${natureClericEntry.cls.id}`
    )[0];
    if (natCantripId) {
      const sp = lookupSpellById(natCantripId);
      if (sp) {
        rawInnateGrants.push({
          spellName: sp.name,
          unlockLevel: 1,
          usage: 'Cantrip',
          sourceLabel: 'Acolyte of Nature',
        });
      }
    }
  }
  if (arcanaClericEntry) {
    const arcCantripIds = readSelection(
      state.choices.selections,
      `cantrip-arcana-cleric-${arcanaClericEntry.cls.id}`
    ).slice(0, 2);
    for (const id of arcCantripIds) {
      const sp = lookupSpellById(id);
      if (sp) {
        rawInnateGrants.push({
          spellName: sp.name,
          unlockLevel: 1,
          usage: 'Cantrip',
          sourceLabel: 'Arcane Initiate',
        });
      }
    }
    if (arcanaClericEntry.level >= 17) {
      for (const spLv of [6, 7, 8, 9] as const) {
        const chosenId = readSelection(
          state.choices.selections,
          `arcane-mastery-${arcanaClericEntry.cls.id}-lv-${spLv}`
        )[0];
        if (chosenId) {
          const sp = lookupSpellById(chosenId);
          if (sp && !uniqueSubclassSpells.some((s) => s.id === sp.id)) {
            uniqueSubclassSpells.push({
              ...toSpellEntry(sp),
              subclassName: 'Arcane Mastery',
              className: 'Cleric',
            });
          }
        }
      }
    }
  }
  if (deathClericEntry) {
    const deathCantripId = readSelection(
      state.choices.selections,
      `cantrip-death-cleric-${deathClericEntry.cls.id}`
    )[0];
    if (deathCantripId) {
      const sp = lookupSpellById(deathCantripId);
      if (sp) {
        rawInnateGrants.push({
          spellName: sp.name,
          unlockLevel: 1,
          usage: 'Cantrip · Twin 5 ft',
          sourceLabel: 'Reaper (Death)',
        });
      }
    }
  }
  if (scionEntry) {
    rawInnateGrants.push({
      spellName: scionSpec.cantrip,
      unlockLevel: 3,
      usage: 'Cantrip (INT)',
      sourceLabel: `Dread Allegiance (${scionSpec.label})`,
    });
  }
  // #28, #3, #4: 2024 Always-Prepared Class Spells (Ranger Favored Enemy Hunter's Mark, Paladin's Smite Divine Smite, Paladin Faithful Steed Find Steed)
  for (const entry of resolvedClasses) {
    const clsLower = entry.cls.name.toLowerCase();
    const clsIs2024 = state.ruleset === '2024' || entry.cls.edition === '2024';

    if (clsLower === 'ranger' && clsIs2024 && entry.level >= 1) {
      const hmUses =
        entry.level >= 17 ? 6 : entry.level >= 13 ? 5 : entry.level >= 9 ? 4 : entry.level >= 5 ? 3 : 2;
      const hmSpell =
        compendium.spells.find((s) => s.id === 'hunters-mark-xphb') ??
        lookupSpellByName("Hunter's Mark");
      if (!uniqueSubclassSpells.some((s) => s.name.toLowerCase() === "hunter's mark")) {
        uniqueSubclassSpells.push({
          ...(hmSpell
            ? toSpellEntry(hmSpell)
            : { id: 'hunters-mark-xphb', name: "Hunter's Mark", level: 1 }),
          subclassName: 'Favored Enemy',
          className: entry.cls.name,
          freeCastBadge: `${hmUses} Free/LR`,
        });
      }
    }

    if (clsLower === 'paladin' && clsIs2024 && entry.level >= 2) {
      const smiteSpell =
        compendium.spells.find((s) => s.id === 'divine-smite-xphb') ??
        lookupSpellByName('Divine Smite');
      if (!uniqueSubclassSpells.some((s) => s.name.toLowerCase() === 'divine smite')) {
        uniqueSubclassSpells.push({
          ...(smiteSpell
            ? toSpellEntry(smiteSpell)
            : { id: 'divine-smite-xphb', name: 'Divine Smite', level: 1 }),
          subclassName: "Paladin's Smite",
          className: entry.cls.name,
          freeCastBadge: '1 Free/LR',
        });
      }
    }

    if (clsLower === 'paladin' && clsIs2024 && entry.level >= 5) {
      const steedSpell =
        compendium.spells.find((s) => s.id === 'find-steed-xphb') ??
        lookupSpellByName('Find Steed');
      if (!uniqueSubclassSpells.some((s) => s.name.toLowerCase() === 'find steed')) {
        uniqueSubclassSpells.push({
          ...(steedSpell
            ? toSpellEntry(steedSpell)
            : { id: 'find-steed-xphb', name: 'Find Steed', level: 2 }),
          subclassName: 'Faithful Steed',
          className: entry.cls.name,
          freeCastBadge: '1 Free/LR',
        });
      }
    }
  }

  // #36 & #37: 2024 Wizard Lv 18 Spell Mastery & Lv 20 Signature Spells (Always Prepared, free)
  for (const sp of wizardSpellMasterySpells) {
    if (!uniqueSubclassSpells.some((s) => s.id === sp.id)) {
      uniqueSubclassSpells.push({
        ...toSpellEntry(sp),
        subclassName: 'Spell Mastery',
        className: 'Wizard',
        freeCastBadge: 'Spell Mastery • At-Will',
        freeCastTooltip: `Always prepared (free). Cast at Lv ${sp.level} without expending a spell slot; upcasting uses a spell slot as normal.`,
        spellMasteryAtWill: true,
      });
    }
  }
  for (const sp of wizardSignatureSpells) {
    if (!uniqueSubclassSpells.some((s) => s.id === sp.id)) {
      uniqueSubclassSpells.push({
        ...toSpellEntry(sp),
        subclassName: 'Signature Spell',
        className: 'Wizard',
        freeCastBadge: 'Signature • 1/SR',
        freeCastTooltip:
          'Always prepared (free). Cast once at 3rd level without expending a spell slot per Short or Long Rest.',
        signatureResourceId: `wizard-signature-${sp.id}`,
      });
    }
  }

  if (divineSoulEntry) {
    const affSpell = lookupSpellByName(divineSoulSpec.spellName);
    if (!uniqueSubclassSpells.some((s) => s.name.toLowerCase() === divineSoulSpec.spellName.toLowerCase())) {
      uniqueSubclassSpells.push({
        ...(affSpell
          ? toSpellEntry(affSpell)
          : { id: `divine-${slugifyId(divineSoulSpec.spellName)}`, name: divineSoulSpec.spellName, level: 1 }),
        subclassName: `Divine Soul (${divineSoulSpec.label})`,
        className: 'Sorcerer',
      });
    }
  }
  if (lunarSorcEntry) {
    rawInnateGrants.push({
      spellName: 'Sacred Flame',
      unlockLevel: 1,
      usage: 'Cantrip · Twin 5 ft',
      sourceLabel: 'Moon Fire (Lunar)',
    });
  }
  if (archfeyWarlockEntry && archfeyIs2024) {
    rawInnateGrants.push({
      spellName: 'Misty Step',
      unlockLevel: 3,
      usage: `${Math.max(1, abilities.cha.modifier)}/Long Rest Free`,
      sourceLabel: 'Steps of the Fey',
    });
  }
  if (undyingWarlockEntry) {
    rawInnateGrants.push({
      spellName: 'Spare the Dying',
      unlockLevel: 1,
      usage: 'Cantrip',
      sourceLabel: 'Among the Dead',
    });
  }
  if (illusionEntry) {
    rawInnateGrants.push({
      spellName: 'Minor Illusion',
      unlockLevel: illusionIs2024 ? 3 : 2,
      usage: illusionIs2024 ? 'Cantrip · Bonus Action' : 'Cantrip · Sound + Image',
      sourceLabel: illusionIs2024 ? 'Improved Illusions' : 'Improved Minor Illusion',
    });
  }
  if (starsDruidEntry) {
    rawInnateGrants.push(
      {
        spellName: 'Guidance',
        unlockLevel: starsDruidEntry.cls.subclassLevel,
        usage: 'Cantrip',
        sourceLabel: 'Star Map',
      },
      {
        spellName: 'Guiding Bolt',
        unlockLevel: starsDruidEntry.cls.subclassLevel,
        usage: `${proficiencyBonus}/Long Rest Free`,
        sourceLabel: 'Star Map',
      }
    );
  }
  if (shadowMonkEntry) {
    if (shadowMonkIs2024) {
      rawInnateGrants.push(
        {
          spellName: 'Darkness',
          unlockLevel: 3,
          usage: '1 Focus',
          sourceLabel: 'Shadow Arts',
        },
        {
          spellName: 'Minor Illusion',
          unlockLevel: 3,
          usage: 'Cantrip',
          sourceLabel: 'Shadow Arts',
        }
      );
    } else {
      rawInnateGrants.push(
        {
          spellName: 'Darkness',
          unlockLevel: 3,
          usage: '2 Ki',
          sourceLabel: 'Shadow Arts',
        },
        {
          spellName: 'Darkvision',
          unlockLevel: 3,
          usage: '2 Ki',
          sourceLabel: 'Shadow Arts',
        },
        {
          spellName: 'Pass without Trace',
          unlockLevel: 3,
          usage: '2 Ki',
          sourceLabel: 'Shadow Arts',
        },
        {
          spellName: 'Silence',
          unlockLevel: 3,
          usage: '2 Ki',
          sourceLabel: 'Shadow Arts',
        },
        {
          spellName: 'Minor Illusion',
          unlockLevel: 3,
          usage: 'Cantrip',
          sourceLabel: 'Shadow Arts',
        }
      );
    }
  }

  // Cross-list spells from Fighting Styles (Blessed/Druidic Warrior), Pact of the Tome, and Magic Initiate
  const activeFightingStyleIds = [
    ...activeFightingStyles.map((f) => f.id),
    ...activeFeats
      .filter((f) => f.category === 'FS' || f.category?.startsWith('FS:'))
      .map((f) => f.id),
  ];
  const normalizedFsIds = new Set(activeFightingStyleIds.map(normalizeOverlayFeatureId));
  const normalizedFeatIds = new Set(
    activeFeats.map((f) => normalizeOverlayFeatureId(f.id || f.name))
  );

  const pushCrossListSpells = (slotId: string, limit: number, sourceLabel: string, usage: string) => {
    const chosenIds = readSelection(state.choices.selections, slotId).slice(0, limit);
    for (const id of chosenIds) {
      const sp = lookupSpellById(id);
      if (sp) {
        rawInnateGrants.push({
          spellName: sp.name,
          unlockLevel: 1,
          usage,
          sourceLabel,
        });
      }
    }
  };

  if (normalizedFsIds.has('blessed-warrior')) {
    pushCrossListSpells('blessed-warrior-cantrips', 2, 'Blessed Warrior (CHA)', 'Cantrip');
  }
  if (normalizedFsIds.has('druidic-warrior')) {
    pushCrossListSpells('druidic-warrior-cantrips', 2, 'Druidic Warrior (WIS)', 'Cantrip');
  }
  if (normalizedOptIds.has('pact-of-the-tome')) {
    pushCrossListSpells('pact-of-tome-cantrips', 3, 'Pact of the Tome', 'Cantrip');
    if (state.ruleset === '2024') {
      pushCrossListSpells('pact-of-tome-rituals', 2, 'Pact of the Tome', 'Ritual');
    }
  }
  if (normalizedFeatIds.has('magic-initiate')) {
    pushCrossListSpells('magic-initiate-cantrips', 2, 'Magic Initiate', 'Cantrip');
    pushCrossListSpells('magic-initiate-spell', 1, 'Magic Initiate', '1/Long Rest');
  }
  if (clericDivineOrder === 'thaumaturge') {
    pushCrossListSpells(
      'cleric-thaumaturge-cantrip',
      1,
      'Divine Order (Thaumaturge)',
      'Cantrip'
    );
  }
  if (druidPrimalOrder === 'magician') {
    pushCrossListSpells(
      'druid-magician-cantrip',
      1,
      'Primal Order (Magician)',
      'Cantrip'
    );
  }

  // Fey Touched & Shadow Touched (Misty Step / Invisibility + Lv 1 chosen spell)
  if (normalizedFeatIds.has('fey-touched')) {
    const feyAb = readSelection(state.choices.selections, 'fey-touched-ability')[0];
    const feyTag = feyAb ? `Fey Touched (${feyAb.toUpperCase()})` : 'Fey Touched';
    rawInnateGrants.push({
      spellName: 'Misty Step',
      unlockLevel: 1,
      usage: '1/Long Rest',
      sourceLabel: feyTag,
    });
    pushCrossListSpells('fey-touched-spell', 1, feyTag, '1/Long Rest');
  }
  if (normalizedFeatIds.has('shadow-touched')) {
    const shAb = readSelection(state.choices.selections, 'shadow-touched-ability')[0];
    const shTag = shAb ? `Shadow Touched (${shAb.toUpperCase()})` : 'Shadow Touched';
    rawInnateGrants.push({
      spellName: 'Invisibility',
      unlockLevel: 1,
      usage: '1/Long Rest',
      sourceLabel: shTag,
    });
    pushCrossListSpells('shadow-touched-spell', 1, shTag, '1/Long Rest');
  }

  // 2024 Warlock Pact of the Chain -> Find Familiar
  if (normalizedOptIds.has('pact-of-the-chain')) {
    rawInnateGrants.push({
      spellName: 'Find Familiar',
      unlockLevel: 1,
      usage: 'Action / Ritual',
      sourceLabel: 'Pact of the Chain',
    });
  }

  // Bard Magical Secrets (Lore Lv 6, and 2014 Lv 10/14/18)
  for (const entry of resolvedClasses) {
    if (entry.cls.name.toLowerCase() !== 'bard') continue;
    const isLore = (entry.subclass?.shortName ?? entry.subclass?.name ?? '')
      .toLowerCase()
      .includes('lore');
    if (isLore && entry.level >= 6) {
      pushCrossListSpells(
        `magical-secrets-${entry.cls.id}-lore-6`,
        2,
        'Magical Secrets (Lore)',
        'Spell Slot'
      );
    }
    if (state.ruleset === '2014') {
      for (const msLv of [10, 14, 18]) {
        if (entry.level >= msLv) {
          pushCrossListSpells(
            `magical-secrets-${entry.cls.id}-lv-${msLv}`,
            2,
            `Magical Secrets (Lv ${msLv})`,
            'Spell Slot'
          );
        }
      }
    }
  }

  // Magic Item Attached Spells (e.g., Staff of Power, Wand of Fireballs)
  for (const grant of itemSpellGrants) {
    rawInnateGrants.push(grant);
  }

  const seenInnate = new Set<string>();
  const innateSpells: ComputedInnateSpell[] = [];
  for (const grant of rawInnateGrants) {
    const key = `${grant.spellName.toLowerCase()}|${grant.sourceLabel}`;
    if (seenInnate.has(key)) continue;
    seenInnate.add(key);

    const matchedSpell = lookupSpellByName(grant.spellName);
    innateSpells.push({
      ...(matchedSpell
        ? toSpellEntry(matchedSpell)
        : {
            id: `innate-${slugifyId(grant.spellName)}`,
            name: grant.spellName,
            level: grant.usage === 'Cantrip' ? 0 : 1,
          }),
      usage: grant.usage,
      sourceLabel: grant.sourceLabel,
    });
  }
  innateSpells.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));

  const mcSlots = computeMulticlassSpellSlots(casterEntriesForSlots, state.ruleset);
  const primaryCaster = casters[0] ?? null;
  const globalCanRitualCast =
    casters.some((c) => c.canRitualCast) ||
    normalizedFeatIds.has('ritual-caster') ||
    (state.ruleset === '2024' && normalizedOptIds.has('pact-of-the-tome'));

  const druidCantripRangeBoostFt =
    cantripBonuses.find((b) => b.className === 'Druid')?.rangeBoostFt ?? 0;
  const boostDruidCantripRange = (range?: string): string | undefined => {
    if (!range || druidCantripRangeBoostFt <= 0) return range;
    const m = range.match(/^(\d+)\s*(feet|ft\.?)$/i);
    if (!m) return range;
    const baseFt = Number(m[1]);
    if (!Number.isFinite(baseFt) || baseFt < 10) return range;
    return `${baseFt + druidCantripRangeBoostFt} feet (+${druidCantripRangeBoostFt} ft)`;
  };

  const spellcasting: ComputedSpellcasting = {
    enabled:
      casters.length > 0 ||
      innateSpells.length > 0 ||
      uniqueSubclassSpells.length > 0 ||
      uniqueExpandedSpells.length > 0 ||
      mysticArcanum.length > 0 ||
      wizardSpellbook.length > 0,
    isMulticlassCaster: mcSlots.isMulticlassCaster,
    effectiveCasterLevel: mcSlots.effectiveCasterLevel,
    ability: primaryCaster?.ability ?? null,
    abilityLabel: primaryCaster?.abilityLabel ?? null,
    spellSaveDC: primaryCaster?.spellSaveDC ?? null,
    spellAttackBonus: primaryCaster?.spellAttackBonus ?? null,
    canRitualCast: globalCanRitualCast,
    casters,
    spellSlots: mcSlots.spellSlots,
    pactSlots: mcSlots.pactSlots,
    maxSpellLevel: mcSlots.maxSlotLevel,
    cantripsLimit: casters.reduce((s, c) => s + c.cantripsLimit, 0),
    spellsLimit: casters.reduce((s, c) => s + c.spellsLimit, 0),
    selectedCantrips: casters.flatMap((c) =>
      c.selectedCantrips.map((sp) => ({
        ...sp,
        ...(c.className.toLowerCase() === 'druid' && druidCantripRangeBoostFt > 0
          ? { range: boostDruidCantripRange(sp.range) }
          : {}),
        className: c.className,
      }))
    ),
    selectedSpells: casters.flatMap((c) =>
      c.selectedSpells.map((sp) => ({ ...sp, className: c.className }))
    ),
    innateSpells,
    subclassSpells: uniqueSubclassSpells,
    expandedPatronSpells: uniqueExpandedSpells,
    mysticArcanum,
    wizardSpellbook,
    wizardClassId,
    wizardLevel,
    wizardMaxSpellLevel,
    wizardSpellbookExpectedCount,
    wizardLevelUpCap,
    wizardLevelUpCount,
    wizardSubclassSpellCount,
    wizardCopiedSpellCount,
    wizardSavantSchool,
    wizardSavantIs2024,
    wizardPreparedLimit,
  };

  // 14b. Edition-Aware Language Grants (2024 vs 2014) + Custom Languages
  const languageGrantSummary = collectLanguageGrants({
    ruleset: state.ruleset,
    species,
    subOption,
    background,
    resolvedClasses: resolvedClasses.map((e) => ({
      cls: e.cls,
      subclass: e.subclass,
      level: e.level,
      subclassUnlocked: Boolean(
        e.subclass && e.level >= getEffectiveSubclassUnlockLevel(e.cls, state.ruleset)
      ),
    })),
    activeFeats,
  });

  const chosenLanguages: string[] = [];
  for (const spec of languageGrantSummary.choiceSpecs) {
    const picked = readSelection(state.choices.selections, spec.id)
      .map(normalizeLanguageName)
      .filter((l) => l && !isPlaceholderLanguageString(l))
      .slice(0, spec.maxSelections);
    chosenLanguages.push(...picked);
  }
  const customLanguages = (state.customLanguages ?? [])
    .map((l) => l.trim())
    .filter(Boolean);
  const finalLanguages = sortAndDedupeLanguages([
    ...languageGrantSummary.fixedLanguages,
    ...chosenLanguages,
    ...customLanguages,
  ]);

  const languageSlots = buildLanguageChoiceSlots(
    languageGrantSummary.choiceSpecs,
    state.ruleset,
    languageGrantSummary.fixedLanguages,
    customLanguages,
    state.choices.selections
  );

  // Collect all known/prepared spell names & cantrips for Eldritch Invocation prerequisite checks
  const knownSpellNames = new Set<string>();
  const knownCantripIds = new Set<string>();
  for (const sp of [
    ...spellcasting.selectedCantrips,
    ...spellcasting.selectedSpells,
    ...spellcasting.subclassSpells,
    ...spellcasting.innateSpells,
    ...spellcasting.mysticArcanum,
    ...spellcasting.wizardSpellbook,
  ]) {
    knownSpellNames.add(sp.name.trim().toLowerCase());
    if (sp.level === 0) knownCantripIds.add(sp.id);
  }
  const knownCantrips = compendium.spells.filter(
    (sp) => sp.level === 0 && (knownCantripIds.has(sp.id) || knownSpellNames.has(sp.name.trim().toLowerCase()))
  );

  // 15. Choice Slots
  const choiceSlots = buildChoiceSlots({
    state,
    compendium,
    species,
    speciesSubOption: subOption,
    background,
    resolvedClasses: resolvedClassSlotMeta,
    totalLevel,
    activeFeats,
    activeFightingStyleIds,
    activeOptionalFeatureIds: activeOptionalFeatures.map((o) => o.id),
    fixedSkills,
    allProficientSkills,
    nonScholarExpertiseSkills,
    fixedToolProficiencies,
    weaponProficiencies: rawWeaponProfs,
    languageSlots,
    knownSpellNames,
    knownCantrips,
  });

  // 16. Class, Feat, Species & Magic Item Charge Resource Pools & Mixed Hit Dice Pools
  const baseResources = computeClassResources(
    resolvedClasses,
    abilities,
    state.ruleset,
    state.expendedResources ?? {},
    activeFeats,
    proficiencyBonus,
    magicChargeResources,
    wizardSignatureSpells.map((s) => ({ id: s.id, name: s.name }))
  );
  const monkLevelForSpecies = classLevels.monk ?? 0;
  const { speciesActions, speciesResources } = computeSpeciesActionsAndResources({
    species,
    subOption,
    mergedTraits: mergedSpeciesTraits,
    ruleset: state.ruleset,
    totalLevel,
    proficiencyBonus,
    abilities,
    expendedResources: state.expendedResources ?? {},
    isMonk: monkLevelForSpecies > 0,
    monkDie: monkLevelForSpecies > 0 ? getMonkMartialArtsDie(monkLevelForSpecies, state.ruleset) : null,
  });
  const existingResourceIds = new Set(baseResources.map((r) => r.id));
  const resources = [
    ...baseResources,
    ...speciesResources.filter((r) => !existingResourceIds.has(r.id)),
  ];

  // 16b. Defenses & Senses aggregation
  const mergeUnique = (...lists: Array<string[] | undefined>): string[] => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const list of lists) {
      if (!list) continue;
      for (const item of list) {
        const key = item.trim().toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push(item.trim());
      }
    }
    return out;
  };

  const bearRageResistances: string[] =
    wildHeartEntry && bearAspectActive && rageActive
      ? wildHeartIs2024
        ? ['All Damage except Force, Necrotic, Psychic, & Radiant']
        : ['All Damage except Psychic']
      : [];

  const auraOfWardingResistances: string[] =
    ancientsPaladinEntry && ancientsPaladinEntry.level >= 7
      ? ancientsIs2024
        ? ['Necrotic', 'Psychic', 'Radiant']
        : ['Damage from Spells']
      : [];

  const auraOfDevotionCondImm: string[] =
    devotionPaladinEntry && devotionPaladinEntry.level >= 7 ? ['Charmed'] : [];

  const forgeFireRes: string[] =
    forgeClericEntry && forgeClericEntry.level >= 6 ? ['Fire'] : [];
  const seaResistances: string[] =
    seaDruidEntry && seaDruidEntry.level >= 10 && wrathOfTheSeaActive
      ? ['Cold', 'Lightning', 'Thunder']
      : [];
  const nobleGeniesAuraRes: string[] =
    nobleGeniesEntry && nobleGeniesEntry.level >= 7 ? [nobleGeniesAuraElement] : [];
  const winterWalkerRes: string[] = winterWalkerEntry ? ['Cold'] : [];
  const scionRes: string[] = scionEntry ? [scionSpec.resistance] : [];
  const stormSorcRes: string[] =
    stormSorcEntry && stormSorcEntry.level >= 6 ? ['Lightning', 'Thunder'] : [];
  const pyromancerRes: string[] =
    pyromancerSorcEntry && pyromancerSorcEntry.level >= 6 && pyromancerSorcEntry.level < 18
      ? ['Fire']
      : [];
  const pyromancerImm: string[] =
    pyromancerSorcEntry && pyromancerSorcEntry.level >= 18 ? ['Fire'] : [];
  const celestialRes: string[] =
    celestialWarlockEntry && celestialWarlockEntry.level >= 6 ? ['Radiant'] : [];
  const genieRes: string[] =
    genieWarlockEntry && genieWarlockEntry.level >= 6 ? [genieSpec.damageType] : [];
  const fathomlessRes: string[] =
    fathomlessWarlockEntry && fathomlessWarlockEntry.level >= 6 ? ['Cold'] : [];
  const vestigeRes: string[] =
    vestigeWarlockEntry && vestigeWarlockEntry.level >= 6 ? [vestigeTypeSpec.damageType] : [];
  const transmutationStoneRes: string[] = (() => {
    if (!transmutationHasStone) return [];
    const resMap: Partial<Record<TransmutersStoneMode, string>> = {
      acid: 'Acid',
      cold: 'Cold',
      fire: 'Fire',
      lightning: 'Lightning',
      thunder: 'Thunder',
    };
    const r = resMap[transmutersStone];
    return r ? [r] : [];
  })();
  const undeadCondImm: string[] = undeadFormActive ? ['Frightened'] : [];

  const mergedImmunities = mergeUnique(
    species?.defenses?.immunities,
    subOption?.defenses?.immunities,
    overlays.defenses.immunities,
    pyromancerImm,
    condPetrified ? ['Poison (Petrified)'] : []
  );
  const immunityLowerSet = new Set(mergedImmunities.map((im) => im.toLowerCase()));
  const rawResistances = mergeUnique(
    species?.defenses?.resistances,
    subOption?.defenses?.resistances,
    overlays.defenses.resistances,
    rageActive && bearRageResistances.length === 0
      ? ['Bludgeoning', 'Piercing', 'Slashing']
      : [],
    bearRageResistances,
    auraOfWardingResistances,
    forgeFireRes,
    seaResistances,
    nobleGeniesAuraRes,
    winterWalkerRes,
    scionRes,
    stormSorcRes,
    pyromancerRes,
    celestialRes,
    genieRes,
    fathomlessRes,
    vestigeRes,
    transmutationStoneRes,
    condPetrified ? ['All Damage (Petrified)'] : []
  );
  // Immunity supersedes Resistance for the same exact damage type (e.g., Fire / Poison)
  const cleanedResistances = rawResistances.filter((r) => !immunityLowerSet.has(r.toLowerCase()));

  const defenses: DefenseProfile = {
    resistances: cleanedResistances,
    immunities: mergedImmunities,
    vulnerabilities: mergeUnique(
      species?.defenses?.vulnerabilities,
      subOption?.defenses?.vulnerabilities,
      overlays.defenses.vulnerabilities
    ),
    conditionImmunities: mergeUnique(
      species?.defenses?.conditionImmunities,
      subOption?.defenses?.conditionImmunities,
      overlays.defenses.conditionImmunities,
      auraOfDevotionCondImm,
      undeadCondImm,
      condPetrified ? ['Poisoned (Petrified)'] : []
    ),
  };

  let effectiveDarkvisionFt = mergedSpeciesDarkvision ?? 0;
  if (gloomStalkerEntry) {
    effectiveDarkvisionFt =
      effectiveDarkvisionFt > 0
        ? effectiveDarkvisionFt + (gloomStalkerIs2024 ? 60 : 30)
        : 60;
  }
  if (shadowMonkEntry && shadowMonkIs2024) {
    effectiveDarkvisionFt = effectiveDarkvisionFt > 0 ? effectiveDarkvisionFt + 60 : 60;
  }
  if (shadowSorcEntry) {
    effectiveDarkvisionFt = Math.max(effectiveDarkvisionFt, 120);
  }
  if (transmutationHasStone && transmutersStone === 'darkvision') {
    effectiveDarkvisionFt = Math.max(effectiveDarkvisionFt, 60);
  }
  if (twilightClericEntry) {
    effectiveDarkvisionFt = Math.max(effectiveDarkvisionFt, 300);
  }

  const hasRangerFeralSense2024 = resolvedClasses.some(
    (e) =>
      e.cls.name.toLowerCase() === 'ranger' &&
      (state.ruleset === '2024' || e.cls.edition === '2024') &&
      e.level >= 18
  );
  if (hasRangerFeralSense2024) {
    customMechanicNotes.push({
      featureId: 'class-ranger-feral-sense-2024',
      label: 'Feral Sense (Ranger Lv 18)',
      effect: 'Blindsight 30 ft',
    });
  }
  if (hasRangerRoving2024) {
    customMechanicNotes.push({
      featureId: 'class-ranger-roving-2024',
      label: 'Roving (Ranger Lv 6)',
      effect: `+10 ft Speed · Climb Speed ${climbSpeed ?? walkSpeed} ft & Swim Speed ${swimSpeed ?? walkSpeed} ft (no Heavy armor)`,
    });
  }
  if (hasBarbFeralInstinct2024) {
    customMechanicNotes.push({
      featureId: 'class-barb-feral-instinct-2024',
      label: 'Feral Instinct (Barbarian Lv 7)',
      effect: 'Advantage on Initiative rolls',
    });
  }

  const senses = mergeUnique(
    effectiveDarkvisionFt > 0 ? [`Darkvision ${effectiveDarkvisionFt} ft`] : [],
    hasRangerFeralSense2024 ? ['Blindsight 30 ft'] : [],
    gooWarlockEntry ? ['Telepathy 30 ft (Awakened Mind)'] : [],
    overlays.senses
  );

  // 16c. Computed Subclass Metadata & Companions for Play Mode Trackers
  const companions: ComputedCompanionStatblock[] = [];
  const resolveCompanionHp = (compId: string, maxHp: number): number => {
    const byId = trackers.companionHpById?.[compId];
    if (typeof byId === 'number') return Math.max(0, Math.min(maxHp, byId));
    if (byId === null) return maxHp;
    // Backward compatibility with legacy single `companionHp` field on the first companion
    if (companions.length === 0 && typeof trackers.companionHp === 'number') {
      return Math.max(0, Math.min(maxHp, trackers.companionHp));
    }
    return maxHp;
  };

  if (artilleristEntry) {
    const alv = artilleristEntry.level;
    const maxHp = 5 * alv;
    const artCaster = casters.find((c) => c.className.toLowerCase() === 'artificer');
    const atkBonus = artCaster?.spellAttackBonus ?? abilities.int.modifier + proficiencyBonus;
    const saveDc = artCaster?.spellSaveDC ?? 8 + proficiencyBonus + abilities.int.modifier;
    const cannonDice = alv >= 9 ? '3d8' : '2d8';
    const protectorDiceCount = artilleristIs2024 && alv >= 9 ? 2 : 1;
    const protectorIntBonus = Math.max(1, abilities.int.modifier);
    const modeSpec =
      artilleristCannonMode === 'flamethrower'
        ? {
            name: 'Eldritch Cannon (Flamethrower)',
            attackName: 'Flamethrower (15 ft Cone)',
            damage: `${cannonDice} Fire (DEX DC ${saveDc})`,
            specialTitle: 'Explosive Cone',
            specialSummary: 'Ignites flammable objects; half damage on successful DEX save',
            tempHpAction: undefined,
          }
        : artilleristCannonMode === 'protector'
          ? {
              name: 'Eldritch Cannon (Protector)',
              attackName: 'Protective Pulse (10 ft Aura)',
              damage: `${protectorDiceCount}d8 + ${protectorIntBonus} Temp HP`,
              specialTitle: 'Bonus Action Shield',
              specialSummary: `Grants ${protectorDiceCount}d8 + ${protectorIntBonus} (INT) Temp HP to you and allies within 10 ft`,
              tempHpAction: {
                dieCount: protectorDiceCount,
                dieFaces: 8,
                flatBonus: protectorIntBonus,
                label: `${protectorDiceCount}d8 + ${protectorIntBonus} Temp HP`,
              },
            }
          : {
              name: 'Eldritch Cannon (Force Ballista)',
              attackName: 'Force Ballista (Ranged 120 ft)',
              damage: `${cannonDice} Force`,
              specialTitle: 'Knockback',
              specialSummary: 'Ranged spell attack; pushes target 5 ft away on hit',
              tempHpAction: undefined,
            };
    const compId = `eldritch-cannon-${artilleristCannonMode}`;
    companions.push({
      id: compId,
      kind: 'eldritch-cannon',
      name: modeSpec.name,
      subtitle: 'Small or Tiny Object · Artillerist',
      maxHp,
      currentHp: resolveCompanionHp(compId, maxHp),
      ac: 18,
      speed: '15 ft (walk / climb)',
      attackName: modeSpec.attackName,
      attackBonus: atkBonus,
      attackDamage: modeSpec.damage,
      specialTitle: modeSpec.specialTitle,
      specialSummary: modeSpec.specialSummary,
      variantKind: 'artillerist-cannon',
      activeVariant: artilleristCannonMode,
      tempHpAction: modeSpec.tempHpAction,
    });
  }
  if (battleSmithEntry) {
    const alv = battleSmithEntry.level;
    const maxHp = 2 + abilities.int.modifier + 5 * alv;
    const artCaster = casters.find((c) => c.className.toLowerCase() === 'artificer');
    const atkBonus = artCaster?.spellAttackBonus ?? abilities.int.modifier + proficiencyBonus;
    const compId = 'steel-defender';
    companions.push({
      id: compId,
      kind: 'steel-defender',
      name: 'Steel Defender',
      subtitle: 'Medium Construct · Battle Smith',
      maxHp,
      currentHp: resolveCompanionHp(compId, maxHp),
      ac: 15,
      speed: '40 ft',
      attackName: 'Force-Empowered Rend',
      attackBonus: atkBonus,
      attackDamage: `1d8 + ${proficiencyBonus} Force`,
      specialTitle: 'Deflect Attack & Repair (3/Day)',
      specialSummary: 'Reaction (5 ft): impose Disadvantage on an attack against another creature · Repair restores 2d8 + PB HP',
    });
  }
  if (creationBardEntry && creationBardEntry.level >= 6) {
    const blv = creationBardEntry.level;
    const maxHp = 10 + 5 * blv;
    const bardCaster = casters.find((c) => c.className.toLowerCase() === 'bard');
    const atkBonus = bardCaster?.spellAttackBonus ?? abilities.cha.modifier + proficiencyBonus;
    const compId = 'dancing-item';
    companions.push({
      id: compId,
      kind: 'dancing-item',
      name: 'Dancing Item',
      subtitle: 'Large or Smaller Construct · College of Creation',
      maxHp,
      currentHp: resolveCompanionHp(compId, maxHp),
      ac: 16,
      speed: '30 ft · Fly 30 ft (hover)',
      attackName: 'Force-Empowered Slam',
      attackBonus: atkBonus,
      attackDamage: `1d10 + ${proficiencyBonus} Force`,
      specialTitle: 'Irrepressible Dance (10 ft Aura)',
      specialSummary: 'Allies starting turn within 10 ft gain +10 ft speed; enemies suffer −10 ft speed',
    });
  }
  if (wildfireDruidEntry) {
    const dlv = wildfireDruidEntry.level;
    const maxHp = 5 + 5 * dlv;
    const druidCaster = casters.find((c) => c.className.toLowerCase() === 'druid');
    const atkBonus = druidCaster?.spellAttackBonus ?? abilities.wis.modifier + proficiencyBonus;
    const saveDc = druidCaster?.spellSaveDC ?? 8 + proficiencyBonus + abilities.wis.modifier;
    const compId = 'wildfire-spirit';
    companions.push({
      id: compId,
      kind: 'wildfire-spirit',
      name: 'Wildfire Spirit',
      subtitle: 'Small Elemental · Circle of Wildfire',
      maxHp,
      currentHp: resolveCompanionHp(compId, maxHp),
      ac: 13,
      speed: '30 ft · Fly 30 ft (hover)',
      attackName: 'Flame Seed (Ranged 60 ft)',
      attackBonus: atkBonus,
      attackDamage: `1d6 + ${proficiencyBonus} Fire`,
      specialTitle: 'Fiery Teleportation',
      specialSummary: `Teleport spirit & willing allies within 5 ft up to 15 ft; 5 ft burst deals 1d6 + ${proficiencyBonus} Fire (DEX save DC ${saveDc})`,
    });
  }
  if (beastMasterEntry) {
    const rlv = beastMasterEntry.level;
    const form = trackers.beastMasterForm ?? 'land';
    const maxHp = form === 'sky' ? 4 + 4 * rlv : 5 + 5 * rlv;
    const rangerCaster = casters.find((c) => c.className.toLowerCase() === 'ranger');
    const atkBonus = rangerCaster?.spellAttackBonus ?? abilities.wis.modifier + proficiencyBonus;
    // 2024 PHB Primal Companion scales AC & damage off WIS modifier; 2014 TCoE scales off PB
    const bmBonus = beastMasterIs2024 ? abilities.wis.modifier : proficiencyBonus;
    const bmDmg = (die: string, flat: number) =>
      bmBonus >= 0
        ? `${die} + ${flat} + ${bmBonus}`
        : `${die}${flat + bmBonus >= 0 ? ` + ${flat + bmBonus}` : ` - ${Math.abs(flat + bmBonus)}`}`;
    const formSpec =
      form === 'sky'
        ? {
            name: 'Beast of the Sky',
            speed: '10 ft · Fly 60 ft',
            attackName: 'Shred',
            damage: `${bmDmg('1d4', 3)} Slashing`,
            specialTitle: 'Flyby',
            specialSummary: "Doesn't provoke Opportunity Attacks when flying out of enemy reach",
          }
        : form === 'sea'
          ? {
              name: 'Beast of the Sea',
              speed: '5 ft · Swim 60 ft',
              attackName: 'Binding Strike',
              damage: `${bmDmg('1d6', 2)} Piercing/Bludgeoning`,
              specialTitle: 'Amphibious & Grapple',
              specialSummary: 'Breathes air & water; target is Grappled on hit',
            }
          : {
              name: 'Beast of the Land',
              speed: '40 ft · Climb 40 ft',
              attackName: 'Maul',
              damage: `${bmDmg('1d8', 2)} Slashing`,
              specialTitle: 'Charge',
              specialSummary: 'Move 20 ft straight before hit: +1d6 damage & Prone (STR save)',
            };
    const compId = `primal-companion-${form}`;
    companions.push({
      id: compId,
      kind: 'primal-companion',
      name: formSpec.name,
      subtitle: 'Primal Companion · Beast Master',
      maxHp,
      currentHp: resolveCompanionHp(compId, maxHp),
      ac: 13 + bmBonus,
      speed: formSpec.speed,
      attackName: formSpec.attackName,
      attackBonus: atkBonus,
      attackDamage: formSpec.damage,
      specialTitle: formSpec.specialTitle,
      specialSummary: formSpec.specialSummary,
      variantKind: 'beast-master',
      activeVariant: form,
    });
  }
  if (drakewardenEntry) {
    const rlv = drakewardenEntry.level;
    const essence = trackers.drakeEssence ?? 'Fire';
    const maxHp = 5 + 5 * rlv;
    const extraEssenceDice =
      rlv >= 15 ? ` + 2d6 ${essence}` : rlv >= 7 ? ` + 1d6 ${essence}` : '';
    const compId = 'drake-companion';
    companions.push({
      id: compId,
      kind: 'drake-companion',
      name: `Drake Companion (${essence})`,
      subtitle: `${rlv >= 15 ? 'Large' : rlv >= 7 ? 'Medium' : 'Small'} Dragon · Drakewarden`,
      maxHp,
      currentHp: resolveCompanionHp(compId, maxHp),
      ac: 14 + proficiencyBonus,
      speed: rlv >= 7 ? '40 ft · Fly 40 ft' : '40 ft',
      attackName: 'Bite',
      attackBonus: 3 + proficiencyBonus,
      attackDamage: `1d6 + ${proficiencyBonus} Piercing${extraEssenceDice}`,
      specialTitle: 'Infused Strikes (Reaction)',
      specialSummary: `Add +1d6 ${essence} damage to a weapon hit within 30 ft; Drake is immune to ${essence}`,
      variantKind: 'drakewarden',
      activeVariant: essence,
    });
  }
  if (shadowSorcEntry && shadowSorcEntry.level >= 6) {
    const slv = shadowSorcEntry.level;
    const houndTemp = Math.floor(slv / 2);
    const maxHp = 37;
    const compId = 'hound-of-ill-omen';
    companions.push({
      id: compId,
      kind: 'hound-of-ill-omen',
      name: 'Hound of Ill Omen',
      subtitle: 'Medium Monstrosity (Dire Wolf) · Shadow Magic',
      maxHp,
      currentHp: resolveCompanionHp(compId, maxHp),
      ac: 14,
      speed: '50 ft (moves through creatures/objects)',
      attackName: 'Bite (Prone DC 13 STR)',
      attackBonus: 5,
      attackDamage: '2d6 + 3 Piercing',
      specialTitle: `Shadow Hound (3 Sorcery Points · +${houndTemp} Temp HP)`,
      specialSummary:
        'While the Hound is within 5 ft of its target, the target has Disadvantage on saving throws against any spell you cast.',
    });
  }
  if (scribesEntry && scribesEntry.level >= 6) {
    const wizCaster = casters.find((c) => c.className.toLowerCase() === 'wizard');
    const atkBonus = wizCaster?.spellAttackBonus ?? abilities.int.modifier + proficiencyBonus;
    companions.push({
      id: 'manifest-mind',
      kind: 'manifest-mind',
      name: 'Manifest Mind',
      subtitle: 'Tiny Spectral Object · Order of Scribes',
      maxHp: 1,
      currentHp: 1,
      ac: 10,
      speed: '30 ft Fly (Hover · up to 300 ft away)',
      attackName: 'Cast Wizard Spell from Mind',
      attackBonus: atkBonus,
      attackDamage: `${proficiencyBonus}/Long Rest`,
      specialTitle: 'Spectral Senses & Spell Projection',
      specialSummary:
        'Intangible, Darkvision 60 ft, sheds 10 ft dim light. Telepathically share its senses and cast Wizard spells as if in its space (PB/LR).',
    });
  }
  if (vestigeWarlockEntry) {
    const wlv = vestigeWarlockEntry.level;
    const maxHp = 5 + 5 * wlv;
    const warlockCaster = casters.find((c) => c.className.toLowerCase() === 'warlock');
    const atkBonus = warlockCaster?.spellAttackBonus ?? abilities.cha.modifier + proficiencyBonus;
    const compId = `vestige-companion-${vestigeType}`;
    companions.push({
      id: compId,
      kind: 'vestige-companion',
      name: `Vestige Companion (${vestigeTypeSpec.label})`,
      subtitle: `Small ${vestigeTypeSpec.label} · Vestige Patron`,
      maxHp,
      currentHp: resolveCompanionHp(compId, maxHp),
      ac: 13 + proficiencyBonus,
      speed: '5 ft · Fly 30 ft (hover)',
      attackName: "Vestige's Strike",
      attackBonus: atkBonus,
      attackDamage: `1d8 + ${proficiencyBonus} ${vestigeTypeSpec.damageType}`,
      specialTitle: 'Divine Power & Vestige Bond',
      specialSummary: `Command with Bonus Action or replace 1 Attack · Resistant to ${vestigeTypeSpec.damageType}${
        wlv >= 6 ? ' (shared within 30 ft)' : ''
      } · Divine Power recharges on ${wlv >= 6 ? 'SR/LR or Magical Cunning' : 'Long Rest'}.`,
      variantKind: 'vestige-type',
      activeVariant: vestigeType,
    });
  }
  const companion: ComputedCompanionStatblock | null = companions[0] ?? null;

  const arcaneWardMax = abjurationEntry
    ? Math.max(1, abjurationEntry.level * 2 + abilities.int.modifier)
    : 0;
  const portentSlotCount = divinationEntry ? (divinationEntry.level >= 14 ? 3 : 2) : 0;
  const portentDice: PortentDieEntry[] = Array.from({ length: portentSlotCount }, (_, idx) => {
    const existing = trackers.portentDice?.[idx];
    return existing ? { roll: existing.roll, used: existing.used } : { roll: null, used: false };
  });

  const tidesRes = resources.find((r) => r.id === 'sorcerer-tides-of-chaos');

  const alchemistFreeCount = alchemistEntry
    ? alchemistEntry.level >= 15
      ? 3
      : alchemistEntry.level >= 6
        ? 2
        : 1
    : 0;
  const stormLv = stormHeraldEntry?.level ?? 0;
  const stormDesertDmg =
    stormLv >= 20 ? 6 : stormLv >= 15 ? 5 : stormLv >= 10 ? 4 : stormLv >= 5 ? 3 : 2;
  const stormSeaDice =
    stormLv >= 20 ? '4d6' : stormLv >= 15 ? '3d6' : stormLv >= 10 ? '2d6' : '1d6';
  const stormTundraTemp =
    stormLv >= 20 ? 6 : stormLv >= 15 ? 5 : stormLv >= 10 ? 4 : stormLv >= 5 ? 3 : 2;

  const glamourFlatTempHp = glamourBardEntry
    ? glamourBardEntry.level >= 15
      ? 14
      : glamourBardEntry.level >= 10
        ? 11
        : glamourBardEntry.level >= 5
          ? 8
          : 5
    : 5;

  const subclassMeta: ComputedSubclassMeta = {
    alchemist: alchemistEntry
      ? {
          freeElixirCount: alchemistFreeCount,
          elixirs: trackers.alchemistElixirs ?? [],
          alchemicalSavantBonus:
            alchemistEntry.level >= 5 ? Math.max(1, abilities.int.modifier) : null,
        }
      : undefined,
    armorer: armorerEntry
      ? {
          model: armorerModel,
          defensiveFieldTempHp: armorerEntry.level,
        }
      : undefined,
    artillerist: artilleristEntry
      ? {
          cannonMode: artilleristCannonMode,
          hasArcaneFirearm,
          arcaneFirearmActive,
        }
      : undefined,
    cartographer: cartographerEntry
      ? {
          atlasHolders: 1 + Math.max(0, abilities.int.modifier),
          guidedPrecisionBonus:
            cartographerEntry.level >= 5 ? Math.max(1, abilities.int.modifier) : null,
        }
      : undefined,
    hasWildHeartBear: Boolean(wildHeartEntry) || undefined,
    wildHeartIs2024: wildHeartEntry ? wildHeartIs2024 : undefined,
    bearAspectActive: wildHeartEntry ? bearAspectActive : undefined,
    zealot: zealotEntry
      ? {
          level: zealotEntry.level,
          bonusDice: '1d6',
          flatBonus: zealotFlatBonus,
          damageType: zealotDamageType,
        }
      : undefined,
    giant: giantEntry
      ? {
          level: giantEntry.level,
          rageReachBonus: giantReachBonus,
          rageSize: giantSize,
          hasElementalCleaver: giantHasCleaver,
          cleaverDice: giantCleaverDice,
          elementType: giantElementType,
        }
      : undefined,
    barbarianWildMagic: barbWildMagicEntry
      ? {
          activeRoll: trackers.wildMagicSurgeRoll ?? null,
        }
      : undefined,
    worldTree: worldTreeEntry
      ? {
          selfTempHp: worldTreeEntry.level,
          allyTempHpDice: `${rageDamageBonus}d6`,
        }
      : undefined,
    ancestralGuardian: ancestralGuardianEntry
      ? {
          spiritShieldDice:
            ancestralGuardianEntry.level >= 14
              ? '4d6'
              : ancestralGuardianEntry.level >= 10
                ? '3d6'
                : ancestralGuardianEntry.level >= 6
                  ? '2d6'
                  : null,
        }
      : undefined,
    beastBarbarian: beastBarbEntry
      ? {
          weapon: beastFormWeapon,
          pb: proficiencyBonus,
        }
      : undefined,
    stormHerald: stormHeraldEntry
      ? {
          aura: stormHeraldAura,
          desertDamage: stormDesertDmg,
          seaDice: stormSeaDice,
          tundraTempHp: stormTundraTemp,
          saveDc: 8 + proficiencyBonus + abilities.con.modifier,
        }
      : undefined,
    battlerager: battleragerEntry
      ? {
          recklessAbandonTempHp:
            battleragerEntry.level >= 6 ? Math.max(1, abilities.con.modifier) : null,
        }
      : undefined,
    eloquenceBard: eloquenceBardEntry
      ? {
          biDieLabel: bardBiDie.label,
        }
      : undefined,
    glamourBard: glamourBardEntry
      ? {
          is2024: glamourIs2024,
          flatTempHp: glamourFlatTempHp,
          biDieFaces: bardBiDie.faces,
          label: glamourIs2024 ? `2 × BI (2d${bardBiDie.faces})` : `${glamourFlatTempHp} Temp HP`,
        }
      : undefined,
    valorBard: valorBardEntry
      ? {
          biDieLabel: bardBiDie.label,
        }
      : undefined,
    swordsBard: swordsBardEntry
      ? {
          biDieLabel: bardBiDie.label,
          hasMastersFlourish: swordsBardEntry.level >= 14,
        }
      : undefined,
    creationBard: creationBardEntry
      ? {
          biDieLabel: bardBiDie.label,
        }
      : undefined,
    spiritsBard: spiritsBardEntry
      ? {
          biDieFaces: bardBiDie.faces,
          biDieLabel: bardBiDie.label,
          activeTaleRoll: trackers.spiritsActiveTaleRoll ?? null,
        }
      : undefined,
    moonBard: moonBardEntry
      ? {
          biDieLabel: bardBiDie.label,
          hasBlessingOfMoonlight: moonBardEntry.level >= 6,
        }
      : undefined,
    lifeDomainDisciple: Boolean(lifeClericEntry) || undefined,
    forgeDomain: forgeClericEntry
      ? {
          blessingMode: forgeBlessingMode,
          hasSoulOfTheForge: forgeClericEntry.level >= 6,
        }
      : undefined,
    graveDomain: Boolean(graveClericEntry) || undefined,
    tempestDomain: Boolean(tempestClericEntry) || undefined,
    warDomain: Boolean(warClericEntry) || undefined,
    knowledgeDomain: knowledgeClericEntry
      ? {
          hasVisionsOfThePast: knowledgeClericEntry.level >= 17,
        }
      : undefined,
    natureDomain: natureClericEntry
      ? {
          hasDampenElements: natureClericEntry.level >= 6,
        }
      : undefined,
    orderDomain: Boolean(orderClericEntry) || undefined,
    deathDomain: deathClericEntry
      ? {
          touchOfDeathBonus: 5 + 2 * deathClericEntry.level,
        }
      : undefined,
    twilightSanctuary:
      twilightClericEntry && twilightClericEntry.level >= 2
        ? {
            clericLevel: twilightClericEntry.level,
            formula: `1d6 + ${twilightClericEntry.level}`,
            active: twilightSanctuaryActive,
          }
        : undefined,
    landDruid: landDruidEntry
      ? {
          ruleset: landDruidIs2024 ? '2024' : '2014',
          terrain: resolvedLandTerrain,
          naturalRecoveryMaxLevels:
            !landDruidIs2024 || landDruidEntry.level >= 6
              ? Math.ceil(landDruidEntry.level / 2)
              : 0,
        }
      : undefined,
    sporesDruid: sporesDruidEntry
      ? {
          symbioticActive: symbioticEntityActive,
          symbioticTempHp: sporesDruidEntry.level * 4,
          haloDice: (() => {
            const base =
              sporesDruidEntry.level >= 14
                ? 10
                : sporesDruidEntry.level >= 10
                  ? 8
                  : sporesDruidEntry.level >= 6
                    ? 6
                    : 4;
            return symbioticEntityActive ? `2d${base}` : `1d${base}`;
          })(),
        }
      : undefined,
    seaDruid: seaDruidEntry
      ? {
          wrathActive: wrathOfTheSeaActive,
          wrathDice: `${Math.max(1, abilities.wis.modifier)}d6`,
          saveDc: 8 + proficiencyBonus + abilities.wis.modifier + totalItemSpellSaveDcBonus,
          emanationFeet: seaDruidEntry.level >= 6 ? 10 : 5,
          hasStormborn: seaDruidEntry.level >= 10,
        }
      : undefined,
    shepherdDruid: shepherdDruidEntry
      ? {
          totem: shepherdTotem,
          bearTempHp: 5 + shepherdDruidEntry.level,
          unicornHeal: shepherdDruidEntry.level,
        }
      : undefined,
    banneret: banneretEntry
      ? {
          rallyingCryHeal: banneretEntry.level,
          inspiringSurgeAllies:
            banneretEntry.level >= 18 ? 2 : banneretEntry.level >= 10 ? 1 : 0,
        }
      : undefined,
    nobleGenies: nobleGeniesEntry
      ? {
          hasAura: nobleGeniesEntry.level >= 7,
          auraElement: nobleGeniesAuraElement,
          hasElementalRebuke: nobleGeniesEntry.level >= 15,
          rebukeChaMod: abilities.cha.modifier,
        }
      : undefined,
    elementsMonk2024: elementsMonk2024Entry
      ? {
          attuned: elementalAttunementActive,
          element: monkElementType,
        }
      : undefined,
    ascendantDragonMonk: ascendantDragonEntry
      ? {
          element: ascendantDragonElement,
          breathDice: `${ascendantDragonEntry.level >= 11 ? 3 : 2}${getMonkMartialArtsDie(ascendantDragonEntry.level, monkIs2024 ? '2024' : '2014').replace(/^1/, '')}`,
          saveDc: 8 + proficiencyBonus + abilities.wis.modifier,
        }
      : undefined,
    drunkenMaster: Boolean(drunkenMasterEntry) || undefined,
    longDeathMonk: longDeathEntry
      ? {
          touchOfDeathTempHp: Math.max(1, abilities.wis.modifier + longDeathEntry.level),
        }
      : undefined,
    swarmkeeper: swarmkeeperEntry
      ? {
          active: gatheredSwarmActive,
          mode: swarmkeeperMode,
          saveDc: 8 + proficiencyBonus + abilities.wis.modifier + totalItemSpellSaveDcBonus,
          damageDice: swarmkeeperDice,
        }
      : undefined,
    winterWalker: winterWalkerEntry
      ? {
          rangerLevel: winterWalkerEntry.level,
          polarDice: winterWalkerPolarDice,
          huntersRimeFormula: `1d10 + ${winterWalkerEntry.level}`,
        }
      : undefined,
    hollowWarden: hollowWardenEntry
      ? {
          wrathActive: wrathOfTheWildActive,
          acBonus: hollowWardenAcBonus,
          hasHungeringMight: hollowWardenEntry.level >= 7,
          wisMod: Math.max(1, abilities.wis.modifier),
        }
      : undefined,
    thiefRogue: thiefEntry
      ? {
          jumpBonusFt: Math.max(0, dexMod),
        }
      : undefined,
    scoutRogue: Boolean(scoutEntry) || undefined,
    phantomRogue: phantomEntry
      ? {
          floatingProficiency: phantomWhisperProficiency,
          wailsDice: `${Math.max(1, Math.ceil(sneakAttackDice / 2))}d6`,
        }
      : undefined,
    mastermindRogue: Boolean(mastermindEntry) || undefined,
    scionRogue: scionEntry
      ? {
          allegiance: scionAllegiance,
          resistance: scionSpec.resistance,
          cantrip: scionSpec.cantrip,
          hasStrikeFear: scionEntry.level >= 9,
          hasMurderousIntent: scionEntry.level >= 17,
        }
      : undefined,
    divineSoul: divineSoulEntry
      ? {
          affinity: divineSoulAffinity,
          bonusSpellName: divineSoulSpec.spellName,
        }
      : undefined,
    lunarSorcery: lunarSorcEntry
      ? {
          phase: lunarPhase,
          phaseLabel: lunarPhaseSpec.label,
          schools: lunarPhaseSpec.schools,
        }
      : undefined,
    stormSorcery: stormSorcEntry
      ? {
          hasHeartOfTheStorm: stormSorcEntry.level >= 6,
          heartDamage: Math.floor(stormSorcEntry.level / 2),
        }
      : undefined,
    spellfireSorcery: spellfireSorcEntry
      ? {
          bolsteringFormula: `1d4 + ${Math.max(1, abilities.cha.modifier) + (spellfireSorcEntry.level >= 14 ? spellfireSorcEntry.level : 0)}`,
          bolsteringFlatBonus:
            Math.max(1, abilities.cha.modifier) +
            (spellfireSorcEntry.level >= 14 ? spellfireSorcEntry.level : 0),
          radiantFireDice: spellfireSorcEntry.level >= 14 ? '1d8' : '1d4',
          hasAbsorbSpells: spellfireSorcEntry.level >= 6,
        }
      : undefined,
    hexblade: hexbladeEntry
      ? {
          curseActive: hexbladeCurseActive,
          curseHealOnKill: Math.max(1, hexbladeEntry.level + abilities.cha.modifier),
        }
      : undefined,
    fiendWarlock: fiendWarlockEntry
      ? {
          darkOnesBlessingTempHp: Math.max(1, abilities.cha.modifier + fiendWarlockEntry.level),
        }
      : undefined,
    celestialWarlock: celestialWarlockEntry
      ? {
          radiantSoulBonus:
            celestialWarlockEntry.level >= 6 ? Math.max(1, abilities.cha.modifier) : null,
        }
      : undefined,
    genieWarlock: genieWarlockEntry
      ? {
          kind: genieKind,
          damageType: genieSpec.damageType,
          wrathBonus: proficiencyBonus,
        }
      : undefined,
    gooWarlock: gooWarlockEntry
      ? {
          is2024: gooIs2024,
        }
      : undefined,
    undeadWarlock: undeadWarlockEntry
      ? {
          formActive: undeadFormActive,
          tempHpFormula: `1d10 + ${undeadWarlockEntry.level}`,
          warlockLevel: undeadWarlockEntry.level,
        }
      : undefined,
    undyingWarlock: Boolean(undyingWarlockEntry) || undefined,
    pyromancerSorcery: pyromancerSorcEntry
      ? {
          heartOfFireDamage: Math.max(1, Math.floor(pyromancerSorcEntry.level / 2)),
          hasFireInTheVeins: pyromancerSorcEntry.level >= 6,
          pyromancersFuryDamage:
            pyromancerSorcEntry.level >= 14 ? pyromancerSorcEntry.level : null,
          hasFierySoul: pyromancerSorcEntry.level >= 18,
        }
      : undefined,
    vestigeWarlock: vestigeWarlockEntry
      ? {
          domain: vestigeDomain,
          type: vestigeType,
          damageType: vestigeTypeSpec.damageType,
          hasVestigePower: vestigeWarlockEntry.level >= 6,
        }
      : undefined,
    evocationWizard: evocationEntry
      ? {
          hasSculptSpells: evocationIs2024 ? evocationEntry.level >= 6 : true,
          hasPotentCantrip: evocationIs2024 ? true : evocationEntry.level >= 6,
          empoweredIntBonus:
            evocationEntry.level >= 10 ? Math.max(1, abilities.int.modifier) : null,
        }
      : undefined,
    scribesWizard: Boolean(scribesEntry) || undefined,
    necromancyWizard: necromancyEntry
      ? {
          wizardLevel: necromancyEntry.level,
          pb: proficiencyBonus,
          hasUndeadThralls: necromancyEntry.level >= 6,
        }
      : undefined,
    illusionWizard: illusionEntry
      ? {
          is2024: illusionIs2024,
          hasMalleable: !illusionIs2024 && illusionEntry.level >= 6,
          hasPhantasmalCreatures: illusionIs2024 && illusionEntry.level >= 6,
        }
      : undefined,
    enchantmentWizard: enchantmentEntry
      ? {
          is2024: enchantmentIs2024,
          hasSplitEnchantment: enchantmentEntry.level >= (enchantmentIs2024 ? 6 : 10),
          hasInstinctiveCharm: enchantmentEntry.level >= (enchantmentIs2024 ? 10 : 6),
        }
      : undefined,
    transmutationWizard: transmutationEntry
      ? {
          hasStone: transmutationHasStone,
          stoneMode: transmutersStone,
        }
      : undefined,
    graviturgyWizard: graviturgyEntry
      ? {
          adjustActive: adjustDensityActive,
          mode: adjustDensityMode,
          hasGravityWell: graviturgyEntry.level >= 6,
        }
      : undefined,
    moonDruid: moonDruidEntry
      ? (() => {
          const safeBeastMax =
            typeof trackers.moonBeastHpMax === 'number' && Number.isFinite(trackers.moonBeastHpMax)
              ? Math.max(1, Math.floor(trackers.moonBeastHpMax))
              : 34;
          const rawBeastCur = trackers.moonBeastHpCurrent;
          const safeBeastCur =
            typeof rawBeastCur === 'number' && Number.isFinite(rawBeastCur)
              ? Math.max(0, Math.min(safeBeastMax, Math.floor(rawBeastCur)))
              : safeBeastMax;
          return {
            is2024: moonDruidIs2024,
            druidLevel: moonDruidEntry.level,
            maxCr: Math.max(1, Math.floor(moonDruidEntry.level / 3)),
            moonlightTempHp: moonDruidEntry.level * 3,
            circleFormsAc: 13 + abilities.wis.modifier,
            beastHpMax: safeBeastMax,
            beastHpCurrent: safeBeastCur,
            beastFormName: trackers.moonBeastFormName ?? 'Brown Bear',
          };
        })()
      : undefined,
    starsDruid: starsDruidEntry
      ? {
          druidLevel: starsDruidEntry.level,
          activeForm: activeStarryForm,
          dieLabel: starsDieLabel,
          wisMod: abilities.wis.modifier,
        }
      : undefined,
    companion,
    companions: companions.length > 0 ? companions : undefined,
    sorcererWildMagic: sorcWildMagicEntry
      ? {
          tidesOfChaosExpended: Boolean(tidesRes && tidesRes.remaining <= 0),
        }
      : undefined,
    arcaneWard: abjurationEntry
      ? {
          maxHp: arcaneWardMax,
          currentHp:
            typeof trackers.arcaneWardHp === 'number'
              ? Math.max(0, Math.min(arcaneWardMax, trackers.arcaneWardHp))
              : arcaneWardMax,
          wizardLevel: abjurationEntry.level,
        }
      : undefined,
    portent: divinationEntry
      ? {
          slotCount: portentSlotCount,
          dice: portentDice,
        }
      : undefined,
    arcaneDeflection: Boolean(warMagicEntry) || undefined,
    initiativeAdvantageSources:
      initiativeAdvantageSources.length > 0 ? initiativeAdvantageSources : undefined,
    initiativeDisadvantageSources:
      initiativeDisadvantageSources.length > 0 ? initiativeDisadvantageSources : undefined,
  };

  // 17. Summaries & Multiclass Prerequisite Validation
  const isMulticlassed = resolvedClasses.length > 1;
  const multiclassWarnings: string[] = [];
  const classSummaries: ComputedClassSummary[] = resolvedClasses.map((e) => {
    const prereqWarn = isMulticlassed
      ? checkMulticlassPrerequisite(e.cls.name, naturalAbilities)
      : null;
    if (prereqWarn) {
      multiclassWarnings.push(`${e.cls.name}: ${prereqWarn}`);
    }
    return {
      classId: e.cls.id,
      className: e.cls.name,
      subclassId: e.subclass?.id ?? null,
      subclassName: e.subclass?.name ?? null,
      level: e.level,
      hitDie: e.cls.hitDie,
      isStarting: e.isStarting,
      prerequisiteWarning: prereqWarn,
    };
  });

  const classSummaryLabel = classSummaries
    .map((c) => `${c.className} ${c.level}${c.subclassName ? ` (${c.subclassName})` : ''}`)
    .join(' / ');

  const hitDiceCounts = new Map<number, number>();
  for (const c of classSummaries) {
    hitDiceCounts.set(c.hitDie, (hitDiceCounts.get(c.hitDie) ?? 0) + c.level);
  }
  const hitDicePools: ComputedHitDiePool[] = [...hitDiceCounts.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([faces, total]) => {
      const die = `d${faces}`;
      const expended = Math.max(0, Math.min(total, Math.floor(state.expendedHitDice?.[die] ?? 0)));
      return {
        die,
        faces,
        total,
        expended,
        remaining: Math.max(0, total - expended),
      };
    });
  const hitDiceLabel = hitDicePools.map((p) => `${p.total}${p.die}`).join(' + ');

  const speciesInfo: ComputedSpeciesInfo | null = species
    ? {
        id: species.id,
        name: species.name,
        subOptionId: subOption?.id ?? null,
        subOptionName: subOption?.name ?? null,
        source: species.source,
        size: species.size,
        speed: mergedSpeciesSpeed,
        darkvision: mergedSpeciesDarkvision,
        languages: finalLanguages,
        traits: mergedSpeciesTraits,
      }
    : null;

  const formattedArmorProfLabels: string[] = [];
  if (armorProficiencies.light) formattedArmorProfLabels.push('light');
  if (armorProficiencies.medium) formattedArmorProfLabels.push('medium');
  if (armorProficiencies.heavy) formattedArmorProfLabels.push('heavy');
  if (armorProficiencies.shield) formattedArmorProfLabels.push('shields');

  // #9: Ability Check Advantage per Ability (Rage, Adjust Density Double, etc.)
  const abilityCheckAdvMap: Record<AbilityKey, string[]> = {
    str: [],
    dex: [],
    con: [],
    int: [],
    wis: [],
    cha: [],
  };
  if (rageActive) abilityCheckAdvMap.str.push('Rage');
  if (adjustDensityActive && adjustDensityMode === 'double') {
    abilityCheckAdvMap.str.push('Adjust Density (Double)');
  }
  for (const ab of ABILITY_ORDER) {
    if (abilityCheckAdvMap[ab].length > 0) {
      abilities[ab].checkAdvantage = true;
      abilities[ab].checkAdvantageSources = abilityCheckAdvMap[ab];
    }
  }

  // #19 & #22: Active Class Combat Actions (Bard Countercharm, Cleric Divine Intervention)
  const classActions: ComputedClassAction[] = [];
  if (bardClassEntry && bardIs2024 && bardClassEntry.level >= 7) {
    classActions.push({
      id: 'class-action-bard-countercharm',
      name: 'Countercharm',
      sourceLabel: 'Bard Lv 7 (2024)',
      actionType: 'Reaction',
      rangeOrArea: '30 ft.',
      summary:
        'When you or a creature within 30 ft fails a saving throw against an effect that applies the Charmed or Frightened condition, the creature rerolls the save with Advantage.',
    });
  }
  if (clericClassEntry && clericIs2024 && clericClassEntry.level >= 10) {
    const isGreater = clericClassEntry.level >= 20;
    classActions.push({
      id: 'class-action-cleric-divine-intervention',
      name: isGreater ? 'Greater Divine Intervention' : 'Divine Intervention',
      sourceLabel: isGreater ? 'Cleric Lv 20 (2024)' : 'Cleric Lv 10 (2024)',
      actionType: 'Action',
      resourceId: 'cleric-divine-intervention',
      usesLabel: '1/LR',
      summary: isGreater
        ? 'Cast any Cleric spell of level 5 or lower (no Reaction spells) without a spell slot or Material components—or choose Wish (cannot use this feature again for 2d4 Long Rests if used for Wish).'
        : 'Cast any Cleric spell of level 5 or lower (no Reaction spells) without a spell slot or Material components.',
    });
  }
  for (const sp of wizardSpellMasterySpells) {
    classActions.push({
      id: `class-action-spell-mastery-${sp.id}`,
      name: sp.name,
      sourceLabel: 'Spell Mastery • At-Will',
      actionType: 'Action',
      rangeOrArea: sp.range,
      usesLabel: `Lv ${sp.level} At-Will`,
      summary: `Cast ${sp.name} at Lv ${sp.level} without expending a spell slot (upcasting uses a spell slot as normal).`,
    });
  }

  // #16: 2024 Barbarian Lv 11 Relentless Rage Metadata (CON Save DC 10 + 5/trigger, recover 2 × Barbarian level HP)
  const relentlessRageMeta: ComputedRelentlessRageMeta | undefined = relentlessRageUnlocked
    ? {
        unlocked: true,
        rageActive,
        dc: relentlessRageDc,
        conSaveBonus: savingThrows.con.bonus,
        recoveryHp: barbLevel * 2,
        barbarianLevel: barbLevel,
        hasPersistentRage: hasPersistentRage2024,
      }
    : undefined;

  if (relentlessRageMeta?.rageActive) {
    customMechanicNotes.push({
      featureId: 'barbarian-relentless-rage',
      label: `Relentless Rage (DC ${relentlessRageMeta.dc})`,
      effect: `If you drop to 0 HP while Raging, make a DC ${relentlessRageMeta.dc} CON Save (${formatSigned(relentlessRageMeta.conSaveBonus)}) to drop to ${relentlessRageMeta.recoveryHp} HP instead (+5 DC per use; resets to DC 10 on Short/Long Rest)`,
    });
  }

  // #15: 2024 Barbarian Brutal Strike Metadata (uses live walkSpeed for Forceful Blow half-Speed)
  const liveHalfSpeed = Math.floor(speed.walk / 2);
  const brutalStrikeMeta: ComputedBrutalStrikeMeta | undefined = brutalStrikeUnlocked
    ? {
        unlocked: true,
        active: brutalStrikeActive,
        bonusDie: brutalStrikeDie,
        maxRiders: brutalStrikeMaxRiders,
        availableRiders: [
          {
            id: 'forceful',
            label: 'Forceful Blow',
            unlockLevel: 9,
            summary: `Push target 15 ft straight away; you can move up to ${liveHalfSpeed} ft (half Speed) toward it without provoking Opportunity Attacks.`,
          },
          {
            id: 'hamstring',
            label: 'Hamstring Blow',
            unlockLevel: 9,
            summary: "Target's Speed is reduced by 15 ft until the start of your next turn.",
          },
          ...(barbLevel >= 13
            ? [
                {
                  id: 'staggering' as const,
                  label: 'Staggering Blow',
                  unlockLevel: 13,
                  summary:
                    'Target has Disadvantage on its next saving throw and cannot make Opportunity Attacks until the start of your next turn.',
                },
                {
                  id: 'sundering' as const,
                  label: 'Sundering Blow',
                  unlockLevel: 13,
                  summary:
                    "Next attack roll made by another creature against the target before the start of your next turn gains a +5 bonus.",
                },
              ]
            : []),
        ],
        selectedRiders: selectedBrutalStrikeRiders,
      }
    : undefined;

  // #6: Consolidate Paladin Aura Modifiers into one Aura of Protection card in Active Mechanics
  const rawActiveMechanics: ActiveMechanicNote[] = [...overlays.activeNotes, ...customMechanicNotes];
  const consolidatedActiveMechanics: ActiveMechanicNote[] = (() => {
    if (!paladinClassEntry || paladinClassEntry.level < 6) return rawActiveMechanics;
    const auraRadius = paladinClassEntry.level >= 18 ? 30 : 10;
    const auraBonus = Math.max(1, abilities.cha.modifier);
    const subItems: Array<{ label: string; effect: string }> = [
      {
        label: 'Aura of Protection',
        effect: `+${auraBonus} to saving throws (CHA mod, min +1) while you are not Incapacitated`,
      },
    ];
    if (paladinClassEntry.level >= 10) {
      subItems.push({
        label: 'Aura of Courage',
        effect: `You and allies within ${auraRadius} ft have Immunity to the Frightened condition while you are conscious`,
      });
    }
    const subclassUnlockedPal = Boolean(
      paladinClassEntry.subclass &&
        paladinClassEntry.level >= getEffectiveSubclassUnlockLevel(paladinClassEntry.cls, state.ruleset)
    );
    if (subclassUnlockedPal && paladinClassEntry.subclass) {
      const seenAuraNames = new Set(['aura of protection', 'aura of courage']);
      for (const sf of paladinClassEntry.subclass.features) {
        if (sf.level > paladinClassEntry.level) continue;
        if (!/\baura\b/i.test(sf.name)) continue;
        const nameLower = sf.name.trim().toLowerCase();
        if (seenAuraNames.has(nameLower)) continue;
        seenAuraNames.add(nameLower);
        const firstSentence =
          sf.description?.trim().split(/(?<=[.!?])\s+/)[0] ?? 'Active Paladin subclass aura.';
        const concise =
          firstSentence.length > 160 ? `${firstSentence.slice(0, 157)}…` : firstSentence;
        subItems.push({ label: sf.name, effect: concise });
      }
    }

    const consolidatedAuraCard: ActiveMechanicNote = {
      featureId: 'aura-of-protection',
      label: `Aura of Protection (${auraRadius} ft)`,
      effect:
        paladinClassEntry.level >= 18
          ? `Aura Expansion active (${auraRadius} ft radius) · +${auraBonus} to saving throws`
          : `${auraRadius} ft radius · +${auraBonus} to saving throws`,
      subItems,
    };

    const filtered = rawActiveMechanics.filter((n) => n.featureId !== 'aura-of-protection');
    return [consolidatedAuraCard, ...filtered];
  })();

  return {
    state: {
      ...state,
      speciesId: species?.id ?? null,
      speciesSubOptionId: subOption?.id ?? null,
      backgroundId: background?.id ?? null,
      classes: resolvedClasses.map((e) => ({
        classId: e.cls.id,
        subclassId: e.subclass?.id ?? null,
        level: e.level,
      })),
    },
    totalLevel,
    classes: classSummaries,
    classSummaryLabel,
    hitDiceLabel,
    hitDicePools,
    levelHitDice,
    resources,
    species: speciesInfo,
    backgroundName: background?.name ?? null,
    proficiencyBonus,
    abilities,
    savingThrows,
    skills,
    maxHp,
    currentHp,
    tempHp,
    hpBreakdown,
    armorClass,
    acFormula,
    armorProficiencies,
    armorProficiencyWarning,
    spellcastingBlockedReasons,
    initiative,
    initiativeBreakdown,
    speed,
    speedBreakdown,
    speedPenaltyNote,
    passivePerception,
    passiveInsight,
    passiveInvestigation,
    senses,
    defenses,
    hasPactOfTheBlade,
    hasWeaponBond,
    attunement: {
      count: attunedCount,
      limit: attunementLimit,
      exceeded: attunedCount > attunementLimit,
    },
    multiclassWarnings,
    availableBuffs,
    concentrationMeta,
    attacks,
    speciesActions,
    classActions,
    onHitBonuses,
    cantripBonuses,
    ...(brutalStrikeMeta ? { brutalStrikeMeta } : {}),
    ...(relentlessRageMeta ? { relentlessRageMeta } : {}),
    inventory,
    totalWeight: Math.round(totalWeight * 100) / 100,
    spellcasting,
    choiceSlots,
    activeFeatures,
    activeFeats: activeFeats.map((f) => ({ id: f.id, name: f.name, description: f.description })),
    activeFightingStyles,
    activeOptionalFeatures: activeOptionalFeatures.map((o) => ({
      id: o.id,
      name: o.name,
      source: o.source,
      description: o.description,
      costLabel: o.costLabel,
      categoryLabel: o.categoryLabel,
    })),
    activeMechanics: consolidatedActiveMechanics,
    subclassMeta,
    proficiencies: {
      armor: formattedArmorProfLabels,
      weapons: [...new Set(rawWeaponProfs)],
      tools: mergeUnique(rawToolProfs.map(formatToolProficiencyLabel)),
      languages: finalLanguages,
    },
  };
}
