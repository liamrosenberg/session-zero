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
  SkillKey,
  SpeciesSpeed,
  SpeciesSubOption,
} from '../types/compendium';
import type {
  ActiveMechanicNote,
  ArmorProficiencyFlags,
  AsiChoiceValue,
  AvailableCombatBuff,
  CharacterClassEntry,
  CharacterSheet,
  CharacterState,
  ComputedAbility,
  ComputedAttack,
  ComputedClassSpellcasting,
  ComputedClassSummary,
  ComputedHitDiePool,
  ComputedInnateSpell,
  ComputedInventoryItem,
  ComputedSavingThrow,
  ComputedSkill,
  ComputedSpeciesInfo,
  ComputedSpellEntry,
  ComputedSpellcasting,
  ConcentrationMeta,
  CustomItemDefinition,
} from '../types/character';
import {
  ABILITY_LABELS,
  ABILITY_ORDER,
  ARMOR_PRESET_MAP,
  SKILLS,
  WEAPON_MASTERY_DESCRIPTIONS,
  checkMulticlassPrerequisite,
  computeMulticlassSpellSlots,
  computeSpellSlotProgression,
  formatSigned,
  getAbilityModifier,
  getMonkMartialArtsDie,
  getProficiencyBonus,
} from './constants';
import { computeClassResources, type MagicItemChargeResource } from './resources';
import { buildChoiceSlots, type ResolvedClassSlotMeta } from './choiceSlots';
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
  cls: CompendiumClass
): CompendiumSubclass | null {
  if (level < cls.subclassLevel || !subclassId) return null;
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

  const editionRaces = compendium.races.filter((r) => r.edition === state.ruleset);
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
  const editionBgs = compendium.backgrounds.filter((b) => b.edition === state.ruleset);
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
  let runningLevel = 0;

  for (let i = 0; i < rawEntries.length; i++) {
    const raw = rawEntries[i];
    const remainingBudget = 20 - runningLevel;
    if (remainingBudget <= 0) break;

    const level = Math.max(1, Math.min(remainingBudget, Math.floor(raw.level || 1)));
    const cls = resolveSingleClass(raw.classId, state.ruleset, compendium);
    const subclass = resolveSubclass(raw.subclassId, level, cls);

    resolved.push({ cls, subclass, level, isStarting: i === 0 });
    runningLevel += level;
  }

  return resolved;
}

function computeSpellsLimit(
  cls: CompendiumClass,
  subclass: CompendiumSubclass | null,
  classLevel: number,
  spellMod: number,
  maxClassSpellLevel: number
): number {
  if (maxClassSpellLevel === 0) return 0;

  if (cls.casterProgression === 'none' && subclass?.casterProgression === 'third') {
    const thirdTable = [0, 0, 3, 4, 4, 4, 5, 6, 6, 7, 8, 8, 9, 10, 10, 11, 11, 11, 12, 13];
    return thirdTable[Math.min(20, classLevel) - 1] ?? 0;
  }

  if (cls.spellsKnownProgression && cls.spellsKnownProgression.length >= classLevel) {
    return cls.spellsKnownProgression[classLevel - 1] ?? 0;
  }

  if (cls.preparesSpells === 'full') return Math.max(1, classLevel + spellMod);
  if (cls.preparesSpells === 'half') return Math.max(1, Math.floor(classLevel / 2) + spellMod);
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
  for (const p of lowerProfs) {
    if (item.weaponCategory === 'simple' && p.includes('simple')) return true;
    if (item.weaponCategory === 'martial' && p.includes('martial')) return true;
    if (p.includes(itemName) || itemName.includes(p.replace(/s$/, ''))) return true;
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

export function computeCharacterSheet(
  state: CharacterState,
  compendium: CompendiumData
): CharacterSheet {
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

  // Merge Species + Sub-Option
  const mergedSpeciesTraits = [...(species?.traits ?? []), ...(subOption?.traits ?? [])];
  const mergedSpeciesLanguages = [
    ...new Set([...(species?.languages ?? []), ...(subOption?.languages ?? [])]),
  ];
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
    const subReplacesBaseAbilities = Boolean(
      subOption &&
        species.baseRaceName.toLowerCase() === 'human' &&
        (subOption.abilityBonuses || subOption.abilityChoice)
    );
    if (species.abilityBonuses && !subReplacesBaseAbilities) {
      for (const ab of ABILITY_ORDER) {
        const inc = species.abilityBonuses[ab];
        if (inc && inc !== 0) {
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
    const activeChoice = subOption?.abilityChoice ?? species.abilityChoice;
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
    const originFeat = compendium.feats.find(
      (f) =>
        f.edition === '2024' &&
        f.name.toLowerCase() === background.originFeat!.toLowerCase()
    );
    if (originFeat) activeFeats.push(originFeat);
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

  for (const entry of resolvedClasses) {
    for (const asiLevel of entry.cls.asiLevels) {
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
          activeFeats.push(feat);
          for (const abSpec of feat.abilityBonuses ?? []) {
            if (abSpec.fixed) {
              for (const [ab, amt] of Object.entries(abSpec.fixed)) {
                const key = ab as AbilityKey;
                if (amt) {
                  abilityBonuses[key].total += amt;
                  abilityBonuses[key].sources.push(`${feat.name} (+${amt})`);
                }
              }
            }
            if (abSpec.choose && choice.featAbilityBonus) {
              if (abSpec.choose.from.includes(choice.featAbilityBonus)) {
                abilityBonuses[choice.featAbilityBonus].total += abSpec.choose.amount;
                abilityBonuses[choice.featAbilityBonus].sources.push(
                  `${feat.name} (+${abSpec.choose.amount})`
                );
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

  // Build Unified Item Lookup early so ability-setting magic items (Belt of Giant Strength, Amulet of Health, etc.) apply before modifiers are computed
  const itemLookup = new Map<string, UnifiedItemRecord>();
  for (const it of compendium.items) {
    itemLookup.set(it.id, it);
  }
  for (const custom of state.customItems ?? []) {
    itemLookup.set(custom.id, customItemToUnified(custom, state.ruleset));
  }

  const resolvedInventoryEntries = (state.inventory ?? [])
    .map((entry) => ({ entry, item: itemLookup.get(entry.itemId) ?? null }))
    .filter((x): x is { entry: typeof x.entry; item: UnifiedItemRecord } => x.item !== null);

  const isItemEffectivelyAttuned = (
    entry: CharacterState['inventory'][number],
    item: UnifiedItemRecord
  ): boolean => {
    if (!item.requiresAttunement) return true;
    if (item.isMagic) return entry.attuned === true;
    return entry.attuned !== false;
  };

  // Barbarian Lv 20 Primal Champion (+4 STR & +4 CON, raises cap to 24)
  const hasPrimalChampion = (classLevels['barbarian'] ?? 0) >= 20;
  if (hasPrimalChampion) {
    abilityBonuses.str.total += 4;
    abilityBonuses.str.sources.push('Primal Champion (+4)');
    abilityBonuses.con.total += 4;
    abilityBonuses.con.sources.push('Primal Champion (+4)');
  }

  const hasEpicBoon =
    state.ruleset === '2024' && activeFeats.some((f) => f.category === 'EB');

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
  for (const key of ABILITY_ORDER) {
    const base = Math.max(1, Math.min(30, Math.floor(state.baseAbilities[key] ?? 10)));
    const bonus = abilityBonuses[key].total;
    let cap = 20;
    if (hasPrimalChampion && (key === 'str' || key === 'con')) cap = Math.max(cap, 24);
    if (hasEpicBoon) cap = 30;

    let total = Math.min(cap, base + bonus);
    const sources = [...abilityBonuses[key].sources];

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
      modifier: getAbilityModifier(total),
      sources,
    };
  }

  // 2. Active Class & Subclass Features
  const activeFeatures: Array<CompendiumFeature & { className: string }> = [];
  for (const entry of resolvedClasses) {
    for (const f of entry.cls.features) {
      if (f.level <= entry.level) {
        activeFeatures.push({ ...f, className: entry.cls.name });
      }
    }
    if (entry.subclass) {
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

  const overlays = evaluateMechanicsOverlays(overlayIds, {
    ruleset: state.ruleset,
    totalLevel,
    classLevels,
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

  for (const { entry, item } of resolvedInventoryEntries) {
    if (item.requiresAttunement) {
      const countedAttuned = item.isMagic
        ? entry.attuned === true
        : entry.attuned === true || (entry.equipped && entry.attuned === undefined);
      if (countedAttuned) attunedCount += 1;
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

  // 5b. Active Combat Buffs (Class-unlocked + Party buffs)
  const rawBuffSet = new Set(state.activeBuffs ?? []);
  const barbLevel = classLevels['barbarian'] ?? 0;
  const rogueLevel = classLevels['rogue'] ?? 0;
  const hasBladesinger = resolvedClasses.some(
    (e) =>
      e.cls.name.toLowerCase() === 'wizard' &&
      e.subclass &&
      (e.subclass.shortName ?? e.subclass.name).toLowerCase().includes('bladesing')
  );

  const rageDamageBonus = barbLevel >= 16 ? 4 : barbLevel >= 9 ? 3 : 2;
  const sneakAttackDice = rogueLevel > 0 ? Math.ceil(rogueLevel / 2) : 0;
  const bladesongBonus = Math.max(1, abilities.int.modifier);

  const rageActive = barbLevel >= 1 && rawBuffSet.has('rage');
  const recklessActive = barbLevel >= 2 && rawBuffSet.has('reckless-attack');
  const sneakAttackActive = rogueLevel >= 1 && rawBuffSet.has('sneak-attack');
  const bladesongActive = hasBladesinger && rawBuffSet.has('bladesong');
  const mageArmorActive = rawBuffSet.has('mage-armor');
  const blessActive = rawBuffSet.has('bless');
  const shieldOfFaithActive = rawBuffSet.has('shield-of-faith');

  const availableBuffs: AvailableCombatBuff[] = [];
  if (barbLevel >= 1) {
    availableBuffs.push({
      id: 'rage',
      label: 'Rage',
      category: 'class',
      summary: `+${rageDamageBonus} STR melee dmg · B/P/S resist · Adv. STR checks/saves`,
      active: rageActive,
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
  if (rogueLevel >= 1) {
    availableBuffs.push({
      id: 'sneak-attack',
      label: `Sneak Attack (+${sneakAttackDice}d6)`,
      category: 'class',
      summary: `Appends +${sneakAttackDice}d6 to Finesse & Ranged weapon damage`,
      active: sneakAttackActive,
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

  if (rageActive) {
    customMechanicNotes.push({
      featureId: 'buff-rage',
      label: 'Rage (Active)',
      effect: `+${rageDamageBonus} STR melee damage, B/P/S resistance, Advantage on STR checks & saves`,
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
  if (bladesongActive) {
    customAcBonuses.push({ bonus: bladesongBonus, label: 'Bladesong' });
    customMechanicNotes.push({
      featureId: 'buff-bladesong',
      label: 'Bladesong (Active)',
      effect: `+${bladesongBonus} AC, +10 ft Speed, +${bladesongBonus} to Concentration saves, Advantage on Acrobatics`,
    });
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

  // 6. Proficiencies & Armor Proficiency Enforcement
  const rawArmorProfs: string[] = [
    ...startingClass.cls.armorProficiencies,
    ...(species?.armorProficiencies ?? []),
    ...(subOption?.armorProficiencies ?? []),
    ...(clericDivineOrder === 'protector' ? ['heavy'] : []),
    ...(druidPrimalOrder === 'warden' ? ['medium'] : []),
  ];
  const rawWeaponProfs: string[] = [
    ...startingClass.cls.weaponProficiencies,
    ...(species?.weaponProficiencies ?? []),
    ...(subOption?.weaponProficiencies ?? []),
    ...(clericDivineOrder === 'protector' || druidPrimalOrder === 'warden' ? ['martial'] : []),
  ];
  const rawToolProfs: string[] = [...(background?.toolProficiencies ?? [])];

  for (const entry of resolvedClasses) {
    if (entry.isStarting) continue;
    rawArmorProfs.push(...entry.cls.multiclassProficiencies.armor);
    rawWeaponProfs.push(...entry.cls.multiclassProficiencies.weapons);
    rawToolProfs.push(...entry.cls.multiclassProficiencies.tools);
  }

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
      typeof state.customBaseHp === 'number' && !Number.isNaN(state.customBaseHp)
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
        typeof rawVal === 'number' && !Number.isNaN(rawVal)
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

  const exhaustionLevel = Math.max(0, Math.min(6, Math.floor(state.exhaustion || 0)));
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
    state.currentHp === null || state.currentHp === undefined
      ? maxHp
      : Math.max(0, Math.min(maxHp, Math.floor(state.currentHp)));
  const tempHp = Math.max(0, Math.floor(state.tempHp || 0));

  // 8. Armor Class
  const dexMod = abilities.dex.modifier;
  let equippedBaseAc = 10 + dexMod;
  let equippedLabel = `Unarmored (10 + DEX ${formatSigned(dexMod)})`;

  if (equippedArmorEntry && equippedArmorItem) {
    const armorMagicBonus = isItemEffectivelyAttuned(equippedArmorEntry.entry, equippedArmorItem)
      ? equippedArmorItem.magicBonus ?? 0
      : 0;
    const base = (equippedArmorItem.ac ?? 10) + armorMagicBonus;
    const cap = equippedArmorItem.maxDexBonus;
    const appliedDex = cap === null || cap === undefined ? dexMod : Math.min(dexMod, cap);
    equippedBaseAc = base + appliedDex;
    const magicTag = armorMagicBonus ? ` +${armorMagicBonus}` : '';
    equippedLabel =
      cap === 0
        ? `${equippedArmorItem.name} (${equippedArmorItem.ac ?? 10}${magicTag})`
        : `${equippedArmorItem.name} (${equippedArmorItem.ac ?? 10}${magicTag} + DEX ${formatSigned(appliedDex)})`;
  } else if (useLegacyArmor && legacyPreset.category !== 'none') {
    const cap = legacyPreset.maxDexBonus;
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
  ];

  for (const formula of allAcFormulas) {
    const sAdd = effectiveHasShield && formula.allowShield ? shieldBonus : 0;
    const candidate = formula.ac + sAdd;
    if (candidate > bestAc) {
      bestAc = candidate;
      bestFormula = `${formula.label}${sAdd ? ` + Shield (+${shieldBonus})` : ''}`;
    }
  }

  const allFlatAcBonuses = [...overlays.acBonuses, ...customAcBonuses];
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

  const selectedWeaponMasteries = new Set(
    (readSelection(state.choices.selections, 'weapon-masteries') ?? []).map((s) =>
      s.toLowerCase()
    )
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
    const isMonkWeapon =
      isMonkUnarmored &&
      !isRanged &&
      (item.weaponCategory === 'simple' || item.name.toLowerCase() === 'shortsword');

    let abilityUsed: AbilityKey = 'str';
    if (isRanged) {
      abilityUsed = 'dex';
    } else if (isFinesse || isMonkWeapon) {
      abilityUsed = abilities.dex.modifier >= abilities.str.modifier ? 'dex' : 'str';
    }

    const notes: string[] = [];
    if (isPactWeapon) {
      if (abilities.cha.modifier > abilities[abilityUsed].modifier) {
        abilityUsed = 'cha';
        notes.push('Pact Weapon (CHA)');
      } else {
        notes.push('Pact Weapon');
      }
    }

    const abMod = abilities[abilityUsed].modifier;
    const proficient = isPactWeapon || isWeaponProficient(item, rawWeaponProfs);
    const magicApplies = !item.requiresAttunement || isItemEffectivelyAttuned(entry, item);
    const magicBonus = magicApplies ? item.magicBonus ?? 0 : 0;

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

    const attackHasAdv = recklessActive && isStrMelee;
    if (attackHasAdv) notes.push('Reckless (Adv. · enemies have Adv.)');

    const sneakApplies = sneakAttackActive && (isFinesse || isRanged) && sneakAttackDice > 0;
    if (sneakApplies) notes.push(`Sneak Attack +${sneakAttackDice}d6`);

    if (overlays.twoWeaponFighting && isLight && !isRanged) {
      notes.push('Two-Weapon (+mod off-hand)');
    }

    if (overlays.critRange < 20) {
      notes.push(`Crit ${overlays.critRange}–20`);
    }

    if (exhaustionD20Penalty2024 > 0) {
      notes.push(`Exhaustion −${exhaustionD20Penalty2024}`);
    }

    const attackBonus =
      abMod +
      (proficient ? proficiencyBonus : 0) +
      magicBonus +
      archeryBonus -
      exhaustionD20Penalty2024;
    const dmgBonus = abMod + magicBonus + duelingBonus + thrownBonus + rageBonus;
    let baseDmg = item.damage ?? '1';
    if (isMonkWeapon && classLevels['monk']) {
      const maDie = getMonkMartialArtsDie(classLevels['monk'], state.ruleset);
      const maFaces = Number(maDie.split('d')[1] ?? 4);
      const weaponDieMatch = baseDmg.match(/^1d(\d+)$/i);
      if (weaponDieMatch && maFaces > Number(weaponDieMatch[1])) {
        baseDmg = maDie;
        notes.push(`Martial Arts (${maDie})`);
      }
    }
    const dmgSuffix =
      dmgBonus === 0 ? '' : dmgBonus > 0 ? ` + ${dmgBonus}` : ` - ${Math.abs(dmgBonus)}`;
    const sneakSuffix = sneakApplies ? ` + ${sneakAttackDice}d6` : '';

    // Check if character has Weapon Mastery with this weapon in 2024 rules
    const itemNameLower = item.name.toLowerCase();
    const isMastered =
      state.ruleset === '2024' &&
      (selectedWeaponMasteries.has(itemNameLower) ||
        [...selectedWeaponMasteries].some((m) => itemNameLower.includes(m)));

    const masteryName = isMastered && item.mastery ? item.mastery : undefined;
    const masteryDescription = masteryName
      ? item.masteryDescription ?? WEAPON_MASTERY_DESCRIPTIONS[masteryName]
      : undefined;

    return {
      instanceId: entry.instanceId,
      itemId: item.id,
      name: item.name,
      attackBonus,
      damage: `${baseDmg}${dmgSuffix}${sneakSuffix}`,
      versatileDamage: item.versatileDamage
        ? `${item.versatileDamage}${dmgSuffix}${sneakSuffix}`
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
      critRange: overlays.critRange < 20 ? overlays.critRange : undefined,
      advantage: attackHasAdv || undefined,
      disadvantage: exhaustion2014AttackSaveDisadv || undefined,
      bonusDieNote: blessActive ? '+1d4' : undefined,
      notes: notes.length > 0 ? notes : undefined,
    };
  });

  // Always include Unarmed Strike (scales with Monk Martial Arts, Unarmed Fighting Style, or Tavern Brawler)
  {
    const monkLevel = classLevels['monk'] ?? 0;
    const unarmedAbility: AbilityKey =
      isMonkUnarmored && abilities.dex.modifier > abilities.str.modifier ? 'dex' : 'str';
    const unarmedMod = abilities[unarmedAbility].modifier;
    const unarmedNotes: string[] = [];

    let bestDie = '1';
    let bestMax = 1;

    if (isMonkUnarmored && monkLevel > 0) {
      const maDie = getMonkMartialArtsDie(monkLevel, state.ruleset);
      const maMax = Number(maDie.split('d')[1] ?? 4);
      if (maMax > bestMax) {
        bestDie = maDie;
        bestMax = maMax;
      }
      unarmedNotes.push(`Martial Arts (${maDie})`);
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
    const unarmedAdv = recklessActive && unarmedStr;
    if (unarmedAdv) unarmedNotes.push('Reckless (Adv. · enemies have Adv.)');

    if (overlays.critRange < 20) {
      unarmedNotes.push(`Crit ${overlays.critRange}–20`);
    }
    if (exhaustionD20Penalty2024 > 0) {
      unarmedNotes.push(`Exhaustion −${exhaustionD20Penalty2024}`);
    }

    const totalUnarmedMod = unarmedMod + unarmedRageBonus;
    const unarmedDamage =
      bestDie === '1'
        ? String(Math.max(1, 1 + totalUnarmedMod))
        : `${bestDie}${totalUnarmedMod === 0 ? '' : totalUnarmedMod > 0 ? ` + ${totalUnarmedMod}` : ` - ${Math.abs(totalUnarmedMod)}`}`;

    attacks.push({
      instanceId: 'builtin-unarmed-strike',
      itemId: 'unarmed-strike',
      name: 'Unarmed Strike',
      attackBonus: unarmedMod + proficiencyBonus - exhaustionD20Penalty2024,
      damage: unarmedDamage,
      damageType: 'Bludgeoning',
      abilityUsed: unarmedAbility,
      proficient: true,
      properties: ['Melee'],
      isUnarmedStrike: true,
      critRange: overlays.critRange < 20 ? overlays.critRange : undefined,
      advantage: unarmedAdv || undefined,
      disadvantage: exhaustion2014AttackSaveDisadv || undefined,
      bonusDieNote: blessActive ? '+1d4' : undefined,
      notes: unarmedNotes.length > 0 ? unarmedNotes : undefined,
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
        const byId = compendium.spells.find((sp) => sp.id === idOrName);
        if (byId) return byId;
      }
      return (
        compendium.spells.find(
          (sp) =>
            sp.edition === state.ruleset && sp.name.toLowerCase() === fallbackName.toLowerCase()
        ) ?? compendium.spells.find((sp) => sp.name.toLowerCase() === fallbackName.toLowerCase())
      );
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

    const primarySpell = agonizingSpell ?? repellingSpell;
    if (primarySpell) {
      const isEb = primarySpell.name.toLowerCase() === 'eldritch blast';
      const sameRepelling =
        hasRepellingBlast &&
        repellingSpell &&
        repellingSpell.name.toLowerCase() === primarySpell.name.toLowerCase();

      let baseDamageExpr = '1d10';
      let damageType = 'Force';
      if (!isEb) {
        const dieMatch = primarySpell.description.match(/(\d+)d(\d+)/);
        if (dieMatch) {
          const diceCount = Number(dieMatch[1]) * cantripTier;
          baseDamageExpr = `${diceCount}d${dieMatch[2]}`;
        } else {
          baseDamageExpr = 'Cantrip';
        }
        const dmgTypeMatch = primarySpell.description.match(
          /\b(acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder)\s+damage/i
        );
        damageType = dmgTypeMatch
          ? dmgTypeMatch[1].charAt(0).toUpperCase() + dmgTypeMatch[1].slice(1).toLowerCase()
          : 'Spell';
      }

      const agonizingAdd = hasAgonizingBlast ? chaMod : 0;
      const dmgSuffix =
        agonizingAdd === 0
          ? ''
          : agonizingAdd > 0
            ? ` + ${agonizingAdd}`
            : ` - ${Math.abs(agonizingAdd)}`;

      const spellNotes: string[] = [];
      if (isEb && cantripTier > 1) spellNotes.push(`${cantripTier} beams`);
      if (hasAgonizingBlast) {
        spellNotes.push(`Agonizing Blast (${formatSigned(chaMod)} CHA)`);
      }
      if (sameRepelling) {
        spellNotes.push('Repelling Blast (Push 10 ft)');
      }
      if (exhaustionD20Penalty2024 > 0) {
        spellNotes.push(`Exhaustion −${exhaustionD20Penalty2024}`);
      }

      attacks.push({
        instanceId: `invocation-spell-${primarySpell.id}`,
        itemId: primarySpell.id,
        name: primarySpell.name,
        attackBonus: warlockSpellAttack - exhaustionD20Penalty2024,
        damage: `${baseDamageExpr}${dmgSuffix}`,
        damageType,
        abilityUsed: 'cha',
        proficient: true,
        properties: ['Spell Attack', primarySpell.castingTime],
        range: primarySpell.range,
        isSpellAttack: true,
        disadvantage: exhaustion2014AttackSaveDisadv || undefined,
        bonusDieNote: blessActive ? '+1d4' : undefined,
        notes: spellNotes,
      });
    }
  }

  // 10. Computed Inventory List
  let totalWeight = 0;
  const inventory: ComputedInventoryItem[] = resolvedInventoryEntries.map(({ entry, item }) => {
    const weight = (item.weight ?? 0) * entry.quantity;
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
      quantity: entry.quantity,
      equipped: entry.equipped,
      attuned: entry.attuned,
      isPactWeapon: itemIsPact || undefined,
      isBondedWeapon: itemIsBonded || undefined,
      isQuestItem: Boolean(entry.isQuestItem) || undefined,
      isMagic: item.isMagic || undefined,
      rarity: item.rarity,
      requiresAttunement: item.requiresAttunement,
      attunementRequirement: item.attunementRequirement,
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

  for (const key of ABILITY_ORDER) {
    const proficient = startingClass.cls.savingThrows.includes(key) || resilientSaves.has(key);
    const mod = abilities[key].modifier;
    const pbAdd = proficient ? proficiencyBonus : 0;
    const bonus = mod + pbAdd + allSaveBonus - exhaustionD20Penalty2024;
    const parts = [`${key.toUpperCase()} ${formatSigned(mod)}`];
    if (proficient) parts.push(`PB ${formatSigned(pbAdd)}`);
    for (const s of allSaveBonusesList) {
      parts.push(`${s.label} ${formatSigned(s.bonus)}`);
    }
    if (exhaustionD20Penalty2024 > 0) {
      parts.push(`Exhaustion −${exhaustionD20Penalty2024}`);
    }
    const saveHasAdv = rageActive && key === 'str';
    savingThrows[key] = {
      ability: key,
      label: ABILITY_LABELS[key],
      proficient,
      bonus,
      breakdown: parts.join(' '),
      advantage: saveHasAdv || undefined,
      advantageReason: saveHasAdv ? 'Rage' : undefined,
      disadvantage: exhaustion2014AttackSaveDisadv || undefined,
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
  if (bladesongActive) {
    concBonusNotes.push(`Bladesong (+${bladesongBonus})`);
  }
  if (blessActive) {
    concBonusNotes.push('Bless (+1d4)');
  }
  for (const s of allSaveBonusesList) {
    concBonusNotes.push(`${s.label} (${formatSigned(s.bonus)})`);
  }
  const concentrationMeta: ConcentrationMeta = {
    conSaveBonus: savingThrows.con.bonus + (bladesongActive ? bladesongBonus : 0),
    hasAdvantage: concAdvantageSources.length > 0,
    advantageSources: concAdvantageSources,
    bonusNotes: concBonusNotes,
  };

  // 12. Skills & Expertise
  const backgroundSkills = new Set<SkillKey>(background?.skillProficiencies ?? []);
  const speciesFixedSkills = new Set<SkillKey>([
    ...(species?.skillProficiencies ?? []),
    ...(subOption?.skillProficiencies ?? []),
  ]);
  const fixedSkills = new Set<SkillKey>([...backgroundSkills, ...speciesFixedSkills]);

  const activeSpeciesSkillChoice = subOption?.skillChoices ?? species?.skillChoices;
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

  const allProficientSkills = new Set<SkillKey>([
    ...backgroundSkills,
    ...speciesFixedSkills,
    ...speciesChosenSkills,
    ...startingClassSkills,
    ...multiclassChosenSkills.keys(),
  ]);

  const expertiseSkills = new Set<SkillKey>();
  for (const entry of resolvedClasses) {
    for (const exp of entry.cls.expertiseLevels) {
      if (entry.level < exp.level) continue;
      const chosen = readSelection(
        state.choices.selections,
        `expertise-${entry.cls.id}-lv-${exp.level}`,
        entry.isStarting ? `expertise-lv-${exp.level}` : undefined
      ) as SkillKey[];
      for (const sk of chosen.slice(0, exp.count)) {
        if (allProficientSkills.has(sk)) expertiseSkills.add(sk);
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
      sources.push('Expertise');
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

    if (exhaustionD20Penalty2024 > 0) {
      bonus -= exhaustionD20Penalty2024;
      sources.push(`Exhaustion −${exhaustionD20Penalty2024}`);
    }

    const advReasons: string[] = [];
    if (rageActive && def.ability === 'str') {
      advReasons.push('Rage');
    }
    if (bladesongActive && def.key === 'acrobatics') {
      advReasons.push('Bladesong');
    }

    const disadvReasons: string[] = [];
    if (def.key === 'stealth' && equippedArmorItem?.stealthDisadvantage) {
      disadvReasons.push(equippedArmorItem.name);
    }
    if (exhaustion2014CheckDisadv) {
      disadvReasons.push(`Exhaustion Lv ${exhaustionLevel}`);
    }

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
    };
  });

  // 13. Initiative, Speed (Heavy Armor STR penalty + Exhaustion), Passive Perception
  const initOverlayTotal = overlays.initiativeBonuses.reduce((sum, b) => sum + b.bonus, 0);
  const initiative = dexMod + initOverlayTotal - exhaustionD20Penalty2024;
  const initiativeBreakdown = [
    `DEX ${formatSigned(dexMod)}`,
    ...overlays.initiativeBonuses.map((b) => `${b.label} ${formatSigned(b.bonus)}`),
    ...(exhaustionD20Penalty2024 > 0 ? [`Exhaustion −${exhaustionD20Penalty2024}`] : []),
  ];

  const speedOverlayTotal = overlays.speedBonuses.reduce((sum, b) => sum + b.bonus, 0);
  let walkSpeed = mergedSpeciesSpeed.walk + speedOverlayTotal + (bladesongActive ? 10 : 0);
  const speedBreakdown = [
    `${species ? species.name : 'Base'} ${mergedSpeciesSpeed.walk} ft`,
    ...overlays.speedBonuses.map((b) => `${b.label} +${b.bonus} ft`),
    ...(bladesongActive ? ['Bladesong +10 ft'] : []),
  ];
  const speedPenaltyNotes: string[] = [];

  // Heavy Armor STR requirement check (-10 ft speed unless 2014 Dwarf)
  const dwarfIgnoresHeavyArmorPenalty =
    state.ruleset === '2014' && species?.baseRaceName.toLowerCase() === 'dwarf';
  if (
    equippedArmorItem?.strengthReq &&
    abilities.str.total < equippedArmorItem.strengthReq &&
    !dwarfIgnoresHeavyArmorPenalty
  ) {
    walkSpeed = Math.max(0, walkSpeed - 10);
    const note = `${equippedArmorItem.name} requires STR ${equippedArmorItem.strengthReq} (−10 ft)`;
    speedBreakdown.push(note);
    speedPenaltyNotes.push(note);
  }

  // Exhaustion Speed Penalty
  if (state.ruleset === '2024' && exhaustionLevel > 0) {
    const exhSpeedLoss = exhaustionLevel * 5;
    walkSpeed = Math.max(0, walkSpeed - exhSpeedLoss);
    const note = `Exhaustion Lv ${exhaustionLevel} (−${exhSpeedLoss} ft)`;
    speedBreakdown.push(note);
    speedPenaltyNotes.push(note);
  } else if (state.ruleset === '2014' && exhaustionLevel >= 5) {
    walkSpeed = 0;
    const note = `Exhaustion Lv ${exhaustionLevel} (Speed 0 ft)`;
    speedBreakdown.push(note);
    speedPenaltyNotes.push(note);
  } else if (state.ruleset === '2014' && exhaustionLevel >= 2) {
    walkSpeed = Math.floor(walkSpeed / 2);
    const note = `Exhaustion Lv ${exhaustionLevel} (Speed halved)`;
    speedBreakdown.push(note);
    speedPenaltyNotes.push(note);
  }

  const speed: SpeciesSpeed = {
    ...mergedSpeciesSpeed,
    walk: walkSpeed,
  };
  const speedPenaltyNote = speedPenaltyNotes.length > 0 ? speedPenaltyNotes.join(' · ') : null;

  const perceptionSkill = skills.find((s) => s.key === 'perception')!;
  const insightSkill = skills.find((s) => s.key === 'insight')!;
  const investigationSkill = skills.find((s) => s.key === 'investigation')!;
  const passivePercBonus = overlays.passivePerceptionBonuses.reduce((s, b) => s + b.bonus, 0);
  const passivePerception = 10 + perceptionSkill.bonus + passivePercBonus;
  const passiveInsight = 10 + insightSkill.bonus;
  const passiveInvestigation = 10 + investigationSkill.bonus;

  // 14. Spellcasting + Subclass Spells (2024 Always Prepared & 2014 Warlock Expanded) + Innate Spells
  const casterEntriesForSlots: Array<{ progression: CasterProgression; level: number }> = [];
  const casters: ComputedClassSpellcasting[] = [];
  const resolvedClassSlotMeta: ResolvedClassSlotMeta[] = [];

  const subclassSpells: ComputedSpellcasting['subclassSpells'] = [];
  const expandedPatronSpells: ComputedSpellcasting['expandedPatronSpells'] = [];
  const mysticArcanum: ComputedSpellcasting['mysticArcanum'] = [];
  const wizardSpellbook: ComputedSpellcasting['wizardSpellbook'] = [];
  let wizardClassId: string | null = null;
  let wizardMaxSpellLevel: number | undefined;
  let wizardSpellbookExpectedCount: number | undefined;
  let wizardPreparedLimit: number | undefined;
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

  const lookupSpellByName = (name: string) =>
    compendium.spells.find(
      (sp) => sp.edition === state.ruleset && sp.name.toLowerCase() === name.toLowerCase()
    ) ?? compendium.spells.find((sp) => sp.name.toLowerCase() === name.toLowerCase());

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

    if (effectiveProgression !== 'none') {
      casterEntriesForSlots.push({ progression: effectiveProgression, level: entry.level });
    }

    const spellMod = effectiveSpellAbility ? abilities[effectiveSpellAbility].modifier : 0;
    const spellsLimit = classCastingActive
      ? computeSpellsLimit(
          entry.cls,
          entry.subclass,
          entry.level,
          spellMod,
          singleProg.maxSpellLevel
        )
      : 0;

    const spellListClass = classCastingActive
      ? entry.cls.casterProgression === 'none' && entry.subclass?.casterProgression === 'third'
        ? 'wizard'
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

    // Extract unlocked Subclass Spells (Cleric, Paladin, Sorcerer, 2024 Warlock Always-Prepared, 2014 Warlock Expanded)
    if (entry.subclass?.additionalSpells) {
      for (const grant of entry.subclass.additionalSpells) {
        if (grant.mode === 'prepared' || grant.mode === 'known') {
          if (entry.level >= grant.unlockLevel) {
            const matched = lookupSpellByName(grant.spellName);
            subclassSpells.push({
              ...(matched
                ? toSpellEntry(matched)
                : { id: `sub-${slugifyId(grant.spellName)}`, name: grant.spellName, level: 1 }),
              subclassName: entry.subclass.name,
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
        .map((id) => compendium.spells.find((sp) => sp.id === id))
        .filter((sp): sp is NonNullable<typeof sp> => Boolean(sp && sp.level === 0))
        .map(toSpellEntry);

      const selectedSpellIds = readSelection(
        state.choices.selections,
        `spells-${entry.cls.id}`,
        entry.isStarting ? 'spells' : undefined
      ).slice(0, spellsLimit);

      const selectedSpells = selectedSpellIds
        .map((id) => compendium.spells.find((sp) => sp.id === id))
        .filter(
          (sp): sp is NonNullable<typeof sp> =>
            Boolean(sp && sp.level >= 1 && sp.level <= singleProg.maxSpellLevel)
        )
        .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
        .map(toSpellEntry);

      // Wizard Spellbook vs Prepared Spells tracking
      if (entry.cls.name.toLowerCase() === 'wizard') {
        wizardClassId = entry.cls.id;
        wizardMaxSpellLevel = Math.min(9, Math.ceil(entry.level / 2));
        wizardSpellbookExpectedCount = 6 + Math.max(0, entry.level - 1) * 2;
        wizardPreparedLimit = spellsLimit;
        const preparedIdSet = new Set(selectedSpellIds);
        const effectiveBookIds = [
          ...new Set([...(state.wizardSpellbook ?? []), ...selectedSpellIds]),
        ];
        const bookEntries = effectiveBookIds
          .map((id) => compendium.spells.find((sp) => sp.id === id))
          .filter((sp): sp is CompendiumSpell => Boolean(sp && sp.level >= 1))
          .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
        for (const sp of bookEntries) {
          wizardSpellbook.push({
            ...toSpellEntry(sp),
            prepared: preparedIdSet.has(sp.id),
            classId: entry.cls.id,
          });
        }
      }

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
            const matched = compendium.spells.find((sp) => sp.id === chosenId);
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

      casters.push({
        classId: entry.cls.id,
        className: entry.cls.name,
        ability: effectiveSpellAbility,
        abilityLabel: ABILITY_LABELS[effectiveSpellAbility],
        spellSaveDC: 8 + proficiencyBonus + spellMod + totalItemSpellSaveDcBonus,
        spellAttackBonus: proficiencyBonus + spellMod + totalItemSpellAttackBonus,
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
      const sp = compendium.spells.find((s) => s.id === id);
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
    casters,
    spellSlots: mcSlots.spellSlots,
    pactSlots: mcSlots.pactSlots,
    maxSpellLevel: mcSlots.maxSlotLevel,
    cantripsLimit: casters.reduce((s, c) => s + c.cantripsLimit, 0),
    spellsLimit: casters.reduce((s, c) => s + c.spellsLimit, 0),
    selectedCantrips: casters.flatMap((c) =>
      c.selectedCantrips.map((sp) => ({ ...sp, className: c.className }))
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
    wizardMaxSpellLevel,
    wizardSpellbookExpectedCount,
    wizardPreparedLimit,
  };

  // 15. Choice Slots
  const choiceSlots = buildChoiceSlots({
    state,
    compendium,
    species,
    speciesSubOption: subOption,
    background,
    resolvedClasses: resolvedClassSlotMeta,
    activeFeats,
    activeFightingStyleIds,
    activeOptionalFeatureIds: activeOptionalFeatures.map((o) => o.id),
    fixedSkills,
    allProficientSkills,
  });

  // 16. Class, Feat & Magic Item Charge Resource Pools & Mixed Hit Dice Pools
  const resources = computeClassResources(
    resolvedClasses,
    abilities,
    state.ruleset,
    state.expendedResources ?? {},
    activeFeats,
    proficiencyBonus,
    magicChargeResources
  );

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

  const defenses: DefenseProfile = {
    resistances: mergeUnique(
      species?.defenses?.resistances,
      subOption?.defenses?.resistances,
      overlays.defenses.resistances,
      rageActive ? ['Bludgeoning', 'Piercing', 'Slashing'] : []
    ),
    immunities: mergeUnique(
      species?.defenses?.immunities,
      subOption?.defenses?.immunities,
      overlays.defenses.immunities
    ),
    vulnerabilities: mergeUnique(
      species?.defenses?.vulnerabilities,
      subOption?.defenses?.vulnerabilities,
      overlays.defenses.vulnerabilities
    ),
    conditionImmunities: mergeUnique(
      species?.defenses?.conditionImmunities,
      subOption?.defenses?.conditionImmunities,
      overlays.defenses.conditionImmunities
    ),
  };

  const senses = mergeUnique(
    mergedSpeciesDarkvision ? [`Darkvision ${mergedSpeciesDarkvision} ft`] : [],
    overlays.senses
  );

  // 17. Summaries & Multiclass Prerequisite Validation
  const isMulticlassed = resolvedClasses.length > 1;
  const multiclassWarnings: string[] = [];
  const classSummaries: ComputedClassSummary[] = resolvedClasses.map((e) => {
    const prereqWarn = isMulticlassed
      ? checkMulticlassPrerequisite(e.cls.name, abilities)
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
        languages: mergedSpeciesLanguages.length > 0 ? mergedSpeciesLanguages : ['Common'],
        traits: mergedSpeciesTraits,
      }
    : null;

  const formattedArmorProfLabels: string[] = [];
  if (armorProficiencies.light) formattedArmorProfLabels.push('light');
  if (armorProficiencies.medium) formattedArmorProfLabels.push('medium');
  if (armorProficiencies.heavy) formattedArmorProfLabels.push('heavy');
  if (armorProficiencies.shield) formattedArmorProfLabels.push('shields');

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
    activeMechanics: [...overlays.activeNotes, ...customMechanicNotes],
    proficiencies: {
      armor: formattedArmorProfLabels,
      weapons: [...new Set(rawWeaponProfs)],
      tools: [...new Set(rawToolProfs)],
      languages: mergedSpeciesLanguages.length > 0 ? mergedSpeciesLanguages : ['Common'],
    },
  };
}
