import type {
  CompendiumClass,
  CompendiumData,
  CompendiumFeature,
  Ruleset,
} from '../types/compendium';
import type {
  CharacterSheet,
  CharacterState,
  ChoiceSlot,
} from '../types/character';

type ClassEntry = CharacterState['classes'][number];

export type LevelUpUnlockedFeature = CompendiumFeature & { className: string };
import { isSourceAllowed } from '../data/sources';
import { computeCharacterSheet, computeCharacterSheetCore } from './calculator';
import { computeWizardSavantBudget } from './spellCasting';
import { getEffectiveSubclassUnlockLevel, isClass2024 } from './subclassMechanics';

export type LevelUpTarget =
  | { kind: 'existing'; classIndex: number }
  | { kind: 'multiclass'; classId: string; source?: string };

export type LevelUpHpChoice =
  | { mode: 'average' }
  | { mode: 'manual'; roll: number };

export interface LevelUpDraftOptions {
  /** Whether to add the net Max HP increase to `currentHp` (default `true`). */
  addGainToCurrentHp?: boolean;
}

export interface LevelUpSubclassPrompt {
  classIndex: number;
  classId: string;
  className: string;
  unlockLevel: number;
  selectedSubclassId: string | null;
  options: Array<{
    id: string;
    name: string;
    source: string;
    edition: Ruleset;
  }>;
}

export interface LevelUpSpellSlotDelta {
  level: number;
  before: number;
  after: number;
}

export interface LevelUpSpellcastingChanges {
  slotDeltas: LevelUpSpellSlotDelta[];
  pactSlotsBefore: { count: number; slotLevel: number } | null;
  pactSlotsAfter: { count: number; slotLevel: number } | null;
  pactSlotsChanged: boolean;
  cantripsBefore: number;
  cantripsAfter: number;
  spellsLimitBefore: number;
  spellsLimitAfter: number;
  wizardPreparedBefore: number;
  wizardPreparedAfter: number;
  wizardLevelUpCapBefore: number;
  wizardLevelUpCapAfter: number;
  wizardLevelUpDelta: number;
  wizardSavantCapBefore: number;
  wizardSavantCapAfter: number;
  wizardSavantDelta: number;
  wizardMaxSpellLevel: number;
  hasWizardSpellbookStep: boolean;
  spellChoiceSlots: ChoiceSlot[];
}

export interface LevelUpDiff {
  previousTotalLevel: number;
  nextTotalLevel: number;
  previousClassLevel: number;
  nextClassLevel: number;
  targetClassName: string;
  targetClassIndex: number;
  targetClassHitDie: number;
  previousMaxHp: number;
  nextMaxHp: number;
  hpGain: number;
  previousProficiencyBonus: number;
  nextProficiencyBonus: number;
  multiclassWarnings: string[];
  newFeatures: LevelUpUnlockedFeature[];
  subclassPrompt: LevelUpSubclassPrompt | null;
  /** Non-spell newly unlocked or expanded choice slots (ASI/Feat, Fighting Style, Invocations, Expertise, etc.) */
  newOrExpandedChoiceSlots: ChoiceSlot[];
  /** All newly unlocked or expanded choice slots (including spell choice slots) */
  allNewOrExpandedChoiceSlots: ChoiceSlot[];
  spellcastingChanges: LevelUpSpellcastingChanges;
  hasFeaturesOrChoicesStep: boolean;
  hasSpellStep: boolean;
  beforeSheet: CharacterSheet;
  afterSheet: CharacterSheet;
}

function getTotalLevel(classes: ClassEntry[]): number {
  return classes.reduce((sum, c) => sum + Math.max(0, Math.floor(c.level || 0)), 0);
}

function findCompendiumClass(
  classId: string,
  ruleset: Ruleset,
  compendium: CompendiumData
): CompendiumClass | undefined {
  return (
    compendium.classes.find((c) => c.id === classId) ??
    compendium.classes.find((c) => c.edition === ruleset && c.id === classId) ??
    compendium.classes.find((c) => c.edition === ruleset)
  );
}

/** Compute the flat per-level hit die default array matching `calculatorCore.ts` order. */
function buildExistingLevelDefaultRolls(
  classes: ClassEntry[],
  ruleset: Ruleset,
  compendium: CompendiumData
): number[] {
  const defaults: number[] = [];
  for (const entry of classes) {
    const cls = findCompendiumClass(entry.classId, ruleset, compendium);
    const hd = cls?.hitDie ?? 8;
    const avg = Math.floor(hd / 2) + 1;
    const lvCount = Math.max(1, Math.floor(entry.level || 1));
    for (let lv = 1; lv <= lvCount; lv++) {
      defaults.push(defaults.length === 0 ? hd : avg);
    }
  }
  return defaults;
}

function cloneCharacterStateForDraft(base: CharacterState): CharacterState {
  const selections: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(base.choices?.selections ?? {})) {
    selections[k] = [...v];
  }
  const asiChoices: CharacterState['choices']['asiChoices'] = {};
  for (const [k, v] of Object.entries(base.choices?.asiChoices ?? {})) {
    asiChoices[k] = {
      ...v,
      ...(v.asiIncreases ? { asiIncreases: { ...v.asiIncreases } } : {}),
    };
  }
  return {
    ...base,
    classes: base.classes.map((c) => ({ ...c })),
    hpRolls: [...(base.hpRolls ?? [])],
    wizardSpellbook: [...(base.wizardSpellbook ?? [])],
    copiedSpells: [...(base.copiedSpells ?? [])],
    choices: {
      ...base.choices,
      selections,
      asiChoices,
      ...(base.choices?.backgroundAbilityBonus
        ? {
            backgroundAbilityBonus: {
              ...base.choices.backgroundAbilityBonus,
              ...(base.choices.backgroundAbilityBonus.threeOnes
                ? { threeOnes: [...base.choices.backgroundAbilityBonus.threeOnes] }
                : {}),
            },
          }
        : {}),
    },
  };
}

/**
 * Pure factory that returns a new draft `CharacterState` leveled up by +1 in an existing class
 * or a new Level 1 multiclass, applying the user's HP choice (`average` or manual physical roll
 * clamped to `1..hitDie`) using the exact existing `hpMethod` / `hpRolls` / `customBaseHp` fields.
 * Never mutates `baseCharacter`. Returns an unchanged clone if already at Level 20.
 */
export function createLevelUpDraft(
  baseCharacter: CharacterState,
  target: LevelUpTarget,
  hpChoice: LevelUpHpChoice,
  compendium: CompendiumData,
  options?: LevelUpDraftOptions
): CharacterState {
  const draft = cloneCharacterStateForDraft(baseCharacter);
  const currentTotal = getTotalLevel(draft.classes);

  // Enforce Level 20 total character cap
  if (currentTotal >= 20) {
    return draft;
  }

  let targetClassId: string;
  let hpInsertIndex: number;

  if (target.kind === 'existing') {
    const idx = target.classIndex;
    if (idx < 0 || idx >= draft.classes.length) {
      return draft;
    }
    targetClassId = draft.classes[idx].classId;
    hpInsertIndex = 0;
    for (let i = 0; i <= idx; i++) {
      hpInsertIndex += Math.max(1, Math.floor(draft.classes[i].level || 1));
    }
    draft.classes[idx] = {
      ...draft.classes[idx],
      level: draft.classes[idx].level + 1,
    };
  } else {
    const cleanId = target.classId.trim();
    if (!cleanId) return draft;
    // If the character already has this class, advance it instead of duplicating class entries
    const existingIdx = draft.classes.findIndex((c) => c.classId === cleanId);
    if (existingIdx >= 0) {
      targetClassId = draft.classes[existingIdx].classId;
      hpInsertIndex = 0;
      for (let i = 0; i <= existingIdx; i++) {
        hpInsertIndex += Math.max(1, Math.floor(draft.classes[i].level || 1));
      }
      draft.classes[existingIdx] = {
        ...draft.classes[existingIdx],
        level: draft.classes[existingIdx].level + 1,
      };
    } else {
      targetClassId = cleanId;
      hpInsertIndex = currentTotal;
      draft.classes.push({
        classId: cleanId,
        subclassId: null,
        level: 1,
      });
    }
  }

  const targetCls = findCompendiumClass(targetClassId, draft.ruleset, compendium);
  const hitDie = targetCls?.hitDie ?? 8;
  const fixedAvg = Math.floor(hitDie / 2) + 1;

  const newLevelRoll =
    hpChoice.mode === 'manual'
      ? Math.max(
          1,
          Math.min(
            hitDie,
            Math.floor(Number.isFinite(hpChoice.roll) ? hpChoice.roll : fixedAvg)
          )
        )
      : fixedAvg;

  if (baseCharacter.hpMethod === 'custom') {
    const defaults = buildExistingLevelDefaultRolls(
      baseCharacter.classes,
      baseCharacter.ruleset,
      compendium
    );
    const defaultAvgBase = defaults.reduce((sum, v) => sum + v, 0);
    const prevCustomBase =
      typeof baseCharacter.customBaseHp === 'number' &&
      Number.isFinite(baseCharacter.customBaseHp)
        ? Math.max(1, Math.floor(baseCharacter.customBaseHp))
        : defaultAvgBase;
    draft.hpMethod = 'custom';
    draft.customBaseHp = prevCustomBase + newLevelRoll;
  } else if (hpChoice.mode === 'manual' || baseCharacter.hpMethod === 'rolled') {
    // Materialize existing per-level rolls matching `calculatorCore.ts` order, then insert the new level's roll
    const defaults = buildExistingLevelDefaultRolls(
      baseCharacter.classes,
      baseCharacter.ruleset,
      compendium
    );
    const nextRolls: number[] = defaults.map((defVal, i) => {
      const existing = baseCharacter.hpRolls?.[i];
      return typeof existing === 'number' && Number.isFinite(existing)
        ? Math.max(1, Math.floor(existing))
        : defVal;
    });
    nextRolls.splice(hpInsertIndex, 0, newLevelRoll);
    draft.hpMethod = 'rolled';
    draft.hpRolls = nextRolls;
  } else {
    // baseCharacter.hpMethod === 'average' && hpChoice.mode === 'average'
    draft.hpMethod = 'average';
  }

  // Optionally increase currentHp by net Max HP gain
  const addGain = options?.addGainToCurrentHp !== false;
  if (addGain && baseCharacter.currentHp !== null) {
    const beforeCore = computeCharacterSheetCore(baseCharacter, compendium);
    const afterCore = computeCharacterSheetCore(draft, compendium);
    const gain = Math.max(0, afterCore.maxHp - beforeCore.maxHp);
    draft.currentHp = Math.min(afterCore.maxHp, baseCharacter.currentHp + gain);
  }

  return draft;
}

function isSpellChoiceSlot(slot: ChoiceSlot): boolean {
  return slot.kind === 'cantrips' || slot.kind === 'spells';
}

function resolveTargetClassIndex(base: CharacterState, draft: CharacterState): number {
  if (draft.classes.length > base.classes.length) {
    return draft.classes.length - 1;
  }
  for (let i = 0; i < draft.classes.length; i++) {
    const b = base.classes[i];
    const d = draft.classes[i];
    if (!b || d.level > b.level || d.classId !== b.classId) {
      return i;
    }
  }
  return 0;
}

/**
 * Pure diff helper deriving all newly unlocked features, choice slots, subclass unlocks,
 * spell slots, Wizard spellbook budgets, and Max HP changes directly from `computeCharacterSheet`.
 */
export function computeLevelUpDiff(
  baseCharacter: CharacterState,
  draftCharacter: CharacterState,
  compendium: CompendiumData,
  options?: { allowedSources?: Set<string> | null }
): LevelUpDiff {
  const beforeSheet = computeCharacterSheet(baseCharacter, compendium, {
    includeChoiceSlots: true,
  });
  const afterSheet = computeCharacterSheet(draftCharacter, compendium, {
    includeChoiceSlots: true,
  });

  const targetClassIndex = resolveTargetClassIndex(baseCharacter, draftCharacter);
  const draftEntry = draftCharacter.classes[targetClassIndex] ?? draftCharacter.classes[0];
  const baseEntry =
    draftEntry && baseCharacter.classes[targetClassIndex]?.classId === draftEntry.classId
      ? baseCharacter.classes[targetClassIndex]
      : undefined;

  const targetCls = draftEntry
    ? findCompendiumClass(draftEntry.classId, draftCharacter.ruleset, compendium)
    : undefined;
  const previousClassLevel = baseEntry?.level ?? 0;
  const nextClassLevel = draftEntry?.level ?? previousClassLevel;
  const targetClassName = targetCls?.name ?? draftEntry?.classId ?? 'Class';
  const targetClassHitDie = targetCls?.hitDie ?? 8;

  // Newly unlocked features (present in afterSheet.activeFeatures but not in beforeSheet.activeFeatures)
  const beforeFeatureKeys = new Set(
    beforeSheet.activeFeatures.map(
      (f) => `${f.className.toLowerCase()}|${f.name.toLowerCase()}|${f.level}`
    )
  );
  const newFeatures = afterSheet.activeFeatures.filter(
    (f) =>
      !beforeFeatureKeys.has(
        `${f.className.toLowerCase()}|${f.name.toLowerCase()}|${f.level}`
      )
  );

  // Subclass unlock detection (respects 2014 Lv 1/2/3 vs 2024 Lv 3 via getEffectiveSubclassUnlockLevel)
  let subclassPrompt: LevelUpSubclassPrompt | null = null;
  if (targetCls && draftEntry) {
    const unlockLevel = getEffectiveSubclassUnlockLevel(targetCls, draftCharacter.ruleset);
    const crossedUnlock = previousClassLevel < unlockLevel && nextClassLevel >= unlockLevel;
    const stillUnchosenAtLevel = nextClassLevel >= unlockLevel && !baseEntry?.subclassId;
    if (crossedUnlock || stillUnchosenAtLevel) {
      const allowedSet = options?.allowedSources ?? null;
      const subclassOptions = [...(targetCls.subclasses ?? [])]
        .filter(
          (sc) =>
            sc.id === draftEntry.subclassId ||
            !allowedSet ||
            isSourceAllowed(sc.source, allowedSet)
        )
        .sort((a, b) => {
          const aMatch = a.edition === draftCharacter.ruleset ? 0 : 1;
          const bMatch = b.edition === draftCharacter.ruleset ? 0 : 1;
          return aMatch - bMatch || a.name.localeCompare(b.name);
        })
        .map((sc) => ({
          id: sc.id,
          name: sc.name,
          source: sc.source,
          edition: sc.edition,
        }));

      subclassPrompt = {
        classIndex: targetClassIndex,
        classId: targetCls.id,
        className: targetCls.name,
        unlockLevel,
        selectedSubclassId: draftEntry.subclassId ?? null,
        options: subclassOptions,
      };
    }
  }

  // Choice slots that are newly added OR whose allowed selection count grew
  const beforeSlotById = new Map(beforeSheet.choiceSlots.map((s) => [s.id, s]));
  const allNewOrExpandedChoiceSlots = afterSheet.choiceSlots.filter((slot) => {
    const prev = beforeSlotById.get(slot.id);
    if (!prev) return true;
    return slot.maxSelections > prev.maxSelections;
  });

  const spellChoiceSlots = allNewOrExpandedChoiceSlots.filter(isSpellChoiceSlot);
  const newOrExpandedChoiceSlots = allNewOrExpandedChoiceSlots.filter(
    (s) => !isSpellChoiceSlot(s)
  );

  // Spellcasting & Wizard spellbook diffs (`spellSlots` is a 9-element array for Lv 1..9)
  const beforeSlotsArr = beforeSheet.spellcasting.spellSlots ?? [];
  const afterSlotsArr = afterSheet.spellcasting.spellSlots ?? [];
  const slotDeltas: LevelUpSpellSlotDelta[] = [];
  for (let lv = 1; lv <= 9; lv++) {
    const before = beforeSlotsArr[lv - 1] ?? 0;
    const after = afterSlotsArr[lv - 1] ?? 0;
    if (after !== before) {
      slotDeltas.push({ level: lv, before, after });
    }
  }

  const pactSlotsBefore = beforeSheet.spellcasting.pactSlots
    ? {
        count: beforeSheet.spellcasting.pactSlots.count,
        slotLevel: beforeSheet.spellcasting.pactSlots.slotLevel,
      }
    : null;
  const pactSlotsAfter = afterSheet.spellcasting.pactSlots
    ? {
        count: afterSheet.spellcasting.pactSlots.count,
        slotLevel: afterSheet.spellcasting.pactSlots.slotLevel,
      }
    : null;
  const pactSlotsChanged =
    (pactSlotsBefore?.count ?? 0) !== (pactSlotsAfter?.count ?? 0) ||
    (pactSlotsBefore?.slotLevel ?? 0) !== (pactSlotsAfter?.slotLevel ?? 0);

  const cantripsBefore = beforeSheet.spellcasting.cantripsLimit;
  const cantripsAfter = afterSheet.spellcasting.cantripsLimit;
  const spellsLimitBefore = beforeSheet.spellcasting.spellsLimit;
  const spellsLimitAfter = afterSheet.spellcasting.spellsLimit;
  const wizardPreparedBefore = beforeSheet.spellcasting.wizardPreparedLimit ?? 0;
  const wizardPreparedAfter = afterSheet.spellcasting.wizardPreparedLimit ?? 0;

  const wizardLevelUpCapBefore = beforeSheet.spellcasting.wizardLevelUpCap ?? 0;
  const wizardLevelUpCapAfter = afterSheet.spellcasting.wizardLevelUpCap ?? 0;
  const wizardLevelUpDelta = Math.max(0, wizardLevelUpCapAfter - wizardLevelUpCapBefore);

  // 2024 Wizard Savant free spellbook slot delta
  const computeSavantCap = (char: CharacterState): number => {
    const wizEntry = char.classes.find((c) => {
      const cls = findCompendiumClass(c.classId, char.ruleset, compendium);
      return cls?.name.toLowerCase() === 'wizard';
    });
    if (!wizEntry || !wizEntry.subclassId) return 0;
    const wizCls = findCompendiumClass(wizEntry.classId, char.ruleset, compendium);
    if (!wizCls || !isClass2024(wizCls, char.ruleset)) return 0;
    const sc = wizCls.subclasses.find((s) => s.id === wizEntry.subclassId);
    if (!sc) return 0;
    const hasSavant = sc.features.some(
      (f) => f.level <= wizEntry.level && f.name.toLowerCase().includes('savant')
    );
    if (!hasSavant) return 0;
    return computeWizardSavantBudget(wizEntry.level, [], true).totalCap;
  };
  const wizardSavantCapBefore = computeSavantCap(baseCharacter);
  const wizardSavantCapAfter = computeSavantCap(draftCharacter);
  const wizardSavantDelta = Math.max(0, wizardSavantCapAfter - wizardSavantCapBefore);

  const wizardMaxSpellLevel = afterSheet.spellcasting.wizardMaxSpellLevel ?? 0;
  const hasWizardSpellbookStep = Boolean(
    afterSheet.spellcasting.wizardClassId && (wizardLevelUpDelta > 0 || wizardSavantDelta > 0)
  );

  const hasSpellStep =
    slotDeltas.length > 0 ||
    pactSlotsChanged ||
    cantripsAfter > cantripsBefore ||
    spellsLimitAfter > spellsLimitBefore ||
    wizardPreparedAfter > wizardPreparedBefore ||
    hasWizardSpellbookStep ||
    spellChoiceSlots.length > 0;

  const hasFeaturesOrChoicesStep =
    newFeatures.length > 0 ||
    subclassPrompt !== null ||
    newOrExpandedChoiceSlots.length > 0;

  return {
    previousTotalLevel: beforeSheet.totalLevel,
    nextTotalLevel: afterSheet.totalLevel,
    previousClassLevel,
    nextClassLevel,
    targetClassName,
    targetClassIndex,
    targetClassHitDie,
    previousMaxHp: beforeSheet.maxHp,
    nextMaxHp: afterSheet.maxHp,
    hpGain: Math.max(0, afterSheet.maxHp - beforeSheet.maxHp),
    previousProficiencyBonus: beforeSheet.proficiencyBonus,
    nextProficiencyBonus: afterSheet.proficiencyBonus,
    multiclassWarnings: afterSheet.multiclassWarnings,
    newFeatures,
    subclassPrompt,
    newOrExpandedChoiceSlots,
    allNewOrExpandedChoiceSlots,
    spellcastingChanges: {
      slotDeltas,
      pactSlotsBefore,
      pactSlotsAfter,
      pactSlotsChanged,
      cantripsBefore,
      cantripsAfter,
      spellsLimitBefore,
      spellsLimitAfter,
      wizardPreparedBefore,
      wizardPreparedAfter,
      wizardLevelUpCapBefore,
      wizardLevelUpCapAfter,
      wizardLevelUpDelta,
      wizardSavantCapBefore,
      wizardSavantCapAfter,
      wizardSavantDelta,
      wizardMaxSpellLevel,
      hasWizardSpellbookStep,
      spellChoiceSlots,
    },
    hasFeaturesOrChoicesStep,
    hasSpellStep,
    beforeSheet,
    afterSheet,
  };
}
