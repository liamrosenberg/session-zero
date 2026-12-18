import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import type { AbilityKey, CompendiumData } from '../types/compendium';
import type {
  AsiChoiceValue,
  BackgroundAbilityBonusChoice,
  CharacterState,
  ChoiceSlot,
} from '../types/character';
import {
  collectAvailableSources,
  isSourceAllowed,
  resolveEffectiveSourceSet,
  selectEntriesForRuleset,
} from '../data/sources';
import { formatSigned } from '../engine/constants';
import {
  computeLevelUpDiff,
  createLevelUpDraft,
  type LevelUpHpChoice,
  type LevelUpTarget,
} from '../engine/levelUp';
import {
  computeWizardSpellbookBudget,
  getWizardSpellBudgetBlockReason,
} from '../engine/spellCasting';
import { ChoiceSlotCard } from './ChoiceSlotCard';
import { WizardSpellPicker } from './shared/WizardSpellPicker';

export interface LevelUpModalProps {
  character: CharacterState;
  compendium: CompendiumData;
  campaignAllowedSources?: string[] | null;
  onClose: () => void;
  onApplyLevelUp: (nextCharacter: CharacterState) => void;
}

type StepId = 'class-hp' | 'features' | 'spells' | 'review';

interface StepEdits {
  subclassId?: string | null;
  selections: Record<string, string[]>;
  asiChoices: Record<string, AsiChoiceValue>;
  backgroundAbilityBonus?: BackgroundAbilityBonusChoice;
  bonusFeatAbility?: AbilityKey;
  addedWizardSpellIds: string[];
}

function createEmptyStepEdits(): StepEdits {
  return {
    selections: {},
    asiChoices: {},
    addedWizardSpellIds: [],
  };
}

function countRemainingSelections(slot: ChoiceSlot, state: CharacterState): number {
  if (slot.kind === 'asi') {
    const asi = state.choices.asiChoices[slot.id];
    if (!asi) return 1;
    if (asi.mode === 'feat') return asi.featId ? 0 : 1;
    const totalPts = Object.values(asi.asiIncreases ?? {}).reduce((s, n) => s + (n ?? 0), 0);
    return totalPts >= 2 ? 0 : 1;
  }
  if (slot.kind === 'background-ability') {
    return state.choices.backgroundAbilityBonus ? 0 : 1;
  }
  const picked = (state.choices.selections[slot.id] ?? []).length;
  return Math.max(0, slot.maxSelections - picked);
}

export function LevelUpModal({
  character,
  compendium,
  campaignAllowedSources,
  onClose,
  onApplyLevelUp,
}: LevelUpModalProps) {
  const [target, setTarget] = useState<LevelUpTarget>({ kind: 'existing', classIndex: 0 });
  const [multiclassExpanded, setMulticlassExpanded] = useState(false);
  const [hpMode, setHpMode] = useState<'average' | 'manual'>('average');
  const [manualRollInput, setManualRollInput] = useState<string>('');
  const [addGainToCurrentHp, setAddGainToCurrentHp] = useState<boolean>(true);
  const [stepEdits, setStepEdits] = useState<StepEdits>(() => createEmptyStepEdits());
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [expandedFeatures, setExpandedFeatures] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const effectiveSourceSet = useMemo(() => {
    const all = collectAvailableSources(compendium);
    return resolveEffectiveSourceSet(all, campaignAllowedSources ?? null, null).effectiveSet;
  }, [compendium, campaignAllowedSources]);

  const editionClasses = useMemo(
    () =>
      compendium.classes
        .filter(
          (c) =>
            c.edition === character.ruleset &&
            isSourceAllowed(c.source, effectiveSourceSet)
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    [compendium.classes, character.ruleset, effectiveSourceSet]
  );

  const multiclassCandidates = useMemo(() => {
    const existingIds = new Set(character.classes.map((c) => c.classId));
    return editionClasses.filter((c) => !existingIds.has(c.id));
  }, [editionClasses, character.classes]);

  const selectedTargetClass = useMemo(() => {
    const id =
      target.kind === 'existing'
        ? character.classes[target.classIndex]?.classId
        : target.classId;
    return compendium.classes.find((c) => c.id === id) ?? null;
  }, [target, character.classes, compendium.classes]);

  const targetHitDie = selectedTargetClass?.hitDie ?? 8;
  const targetFixedAvg = Math.floor(targetHitDie / 2) + 1;

  // Keep manual roll input initialized cleanly when switching target class / hit die
  const parsedManualRoll = useMemo(() => {
    const raw = Number(manualRollInput);
    if (!manualRollInput.trim() || !Number.isFinite(raw)) return targetFixedAvg;
    return Math.max(1, Math.min(targetHitDie, Math.floor(raw)));
  }, [manualRollInput, targetFixedAvg, targetHitDie]);

  const hpChoice: LevelUpHpChoice = useMemo(
    () =>
      hpMode === 'manual'
        ? { mode: 'manual', roll: parsedManualRoll }
        : { mode: 'average' },
    [hpMode, parsedManualRoll]
  );

  // Build isolated local draft (base level-up + user's Step 2 & Step 3 choices)
  const draftCharacter = useMemo(() => {
    const baseDraft = createLevelUpDraft(character, target, hpChoice, compendium, {
      addGainToCurrentHp,
    });

    const targetIdx =
      target.kind === 'existing'
        ? target.classIndex
        : Math.max(0, baseDraft.classes.length - 1);

    const nextClasses = baseDraft.classes.map((entry, idx) =>
      idx === targetIdx && stepEdits.subclassId !== undefined
        ? { ...entry, subclassId: stepEdits.subclassId }
        : entry
    );

    const mergedSelections: Record<string, string[]> = {
      ...baseDraft.choices.selections,
      ...stepEdits.selections,
    };
    const mergedAsiChoices: Record<string, AsiChoiceValue> = {
      ...baseDraft.choices.asiChoices,
      ...stepEdits.asiChoices,
    };

    const existingBook = baseDraft.wizardSpellbook ?? [];
    const existingSet = new Set(existingBook);
    const mergedBook = [
      ...existingBook,
      ...stepEdits.addedWizardSpellIds.filter((id) => !existingSet.has(id)),
    ];

    return {
      ...baseDraft,
      classes: nextClasses,
      wizardSpellbook: mergedBook,
      choices: {
        ...baseDraft.choices,
        selections: mergedSelections,
        asiChoices: mergedAsiChoices,
        ...(stepEdits.backgroundAbilityBonus !== undefined
          ? { backgroundAbilityBonus: stepEdits.backgroundAbilityBonus }
          : {}),
        ...(stepEdits.bonusFeatAbility !== undefined
          ? { bonusFeatAbility: stepEdits.bonusFeatAbility }
          : {}),
      },
    };
  }, [character, target, hpChoice, compendium, addGainToCurrentHp, stepEdits]);

  const diff = useMemo(
    () =>
      computeLevelUpDiff(character, draftCharacter, compendium, {
        allowedSources: effectiveSourceSet,
      }),
    [character, draftCharacter, compendium, effectiveSourceSet]
  );

  // Dynamic step list: only include Features/Choices and Spells when actually relevant
  const steps = useMemo<Array<{ id: StepId; label: string }>>(() => {
    const list: Array<{ id: StepId; label: string }> = [
      { id: 'class-hp', label: 'Class & HP' },
    ];
    if (diff.hasFeaturesOrChoicesStep) {
      list.push({ id: 'features', label: 'Features & Choices' });
    }
    if (diff.hasSpellStep) {
      list.push({ id: 'spells', label: 'Spells' });
    }
    list.push({ id: 'review', label: 'Review' });
    return list;
  }, [diff.hasFeaturesOrChoicesStep, diff.hasSpellStep]);

  const safeStepIndex = Math.min(stepIndex, Math.max(0, steps.length - 1));
  const currentStep = steps[safeStepIndex]?.id ?? 'class-hp';

  const editionFeats = useMemo(
    () =>
      selectEntriesForRuleset(
        compendium.feats,
        character.ruleset,
        effectiveSourceSet
      ),
    [compendium.feats, character.ruleset, effectiveSourceSet]
  );

  const optionSourceMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const sp of compendium.spells) map.set(sp.id, sp.source);
    for (const f of compendium.feats) map.set(f.id, f.source);
    for (const ofeat of compendium.optionalFeatures) map.set(ofeat.id, ofeat.source);
    return map;
  }, [compendium.spells, compendium.feats, compendium.optionalFeatures]);

  // Wizard spellbook pool & cumulative level-up budget (only computed when Wizard step applies)
  const spellById = useMemo(
    () => new Map(compendium.spells.map((sp) => [sp.id, sp])),
    [compendium.spells]
  );

  const wizardPoolSpells = useMemo(() => {
    if (!diff.spellcastingChanges.hasWizardSpellbookStep) return [];
    const maxLv = diff.spellcastingChanges.wizardMaxSpellLevel;
    return selectEntriesForRuleset(
      compendium.spells,
      character.ruleset,
      effectiveSourceSet
    ).filter(
      (sp) =>
        sp.level >= 1 &&
        sp.level <= maxLv &&
        (sp.classes.length === 0 || sp.classes.includes('wizard'))
    );
  }, [
    diff.spellcastingChanges.hasWizardSpellbookStep,
    diff.spellcastingChanges.wizardMaxSpellLevel,
    compendium.spells,
    character.ruleset,
    effectiveSourceSet,
  ]);

  const wizardLevelUpBudget = useMemo(() => {
    if (!diff.spellcastingChanges.hasWizardSpellbookStep) return null;
    const wizClass = diff.afterSheet.classes.find(
      (c) => c.className.toLowerCase() === 'wizard'
    );
    const wizLv = wizClass?.level ?? 0;
    const selectedLevels = (draftCharacter.wizardSpellbook ?? [])
      .map((id) => spellById.get(id)?.level ?? 1)
      .filter((lv) => lv >= 1);
    return computeWizardSpellbookBudget(wizLv, selectedLevels);
  }, [
    diff.spellcastingChanges.hasWizardSpellbookStep,
    diff.afterSheet.classes,
    draftCharacter.wizardSpellbook,
    spellById,
  ]);

  const wizardExcludedIds = useMemo(() => {
    const ids = new Set<string>(draftCharacter.wizardSpellbook ?? []);
    for (const id of draftCharacter.copiedSpells ?? []) ids.add(id);
    return ids;
  }, [draftCharacter.wizardSpellbook, draftCharacter.copiedSpells]);

  const handleSelectTarget = (nextTarget: LevelUpTarget) => {
    setTarget(nextTarget);
    setStepEdits(createEmptyStepEdits());
    setManualRollInput('');
  };

  const handleToggleDraftSelection = (
    slotId: string,
    optionId: string,
    maxSelections: number
  ) => {
    setStepEdits((prev) => {
      const current = prev.selections[slotId] ?? draftCharacter.choices.selections[slotId] ?? [];
      let next: string[];
      if (current.includes(optionId)) {
        next = current.filter((x) => x !== optionId);
      } else if (maxSelections === 1) {
        next = [optionId];
      } else if (current.length < maxSelections) {
        next = [...current, optionId];
      } else {
        return prev;
      }
      return {
        ...prev,
        selections: {
          ...prev.selections,
          [slotId]: next,
        },
      };
    });
  };

  const handleUpdateDraftAsi = (slotId: string, value: AsiChoiceValue) => {
    setStepEdits((prev) => ({
      ...prev,
      asiChoices: {
        ...prev.asiChoices,
        [slotId]: value,
      },
    }));
  };

  const handleUpdateDraftBackgroundAbility = (value: BackgroundAbilityBonusChoice) => {
    setStepEdits((prev) => ({
      ...prev,
      backgroundAbilityBonus: value,
    }));
  };

  const handleUpdateDraftBonusFeatAbility = (ability: AbilityKey) => {
    setStepEdits((prev) => ({
      ...prev,
      bonusFeatAbility: ability,
    }));
  };

  // Remaining choices count (non-blocking info indicator)
  const remainingFeatureChoicesCount = useMemo(() => {
    let total = 0;
    if (diff.subclassPrompt && !diff.subclassPrompt.selectedSubclassId) {
      total += 1;
    }
    for (const slot of diff.newOrExpandedChoiceSlots) {
      total += countRemainingSelections(slot, draftCharacter);
    }
    return total;
  }, [diff.subclassPrompt, diff.newOrExpandedChoiceSlots, draftCharacter]);

  const remainingSpellChoicesCount = useMemo(() => {
    let total = 0;
    for (const slot of diff.spellcastingChanges.spellChoiceSlots) {
      total += countRemainingSelections(slot, draftCharacter);
    }
    if (diff.spellcastingChanges.wizardLevelUpDelta > 0) {
      total += Math.max(
        0,
        diff.spellcastingChanges.wizardLevelUpDelta - stepEdits.addedWizardSpellIds.length
      );
    }
    return total;
  }, [
    diff.spellcastingChanges.spellChoiceSlots,
    diff.spellcastingChanges.wizardLevelUpDelta,
    draftCharacter,
    stepEdits.addedWizardSpellIds.length,
  ]);

  const totalDeferredChoices = remainingFeatureChoicesCount + remainingSpellChoicesCount;

  const handleConfirmApply = () => {
    // Re-sync currentHp gain one final time in case Step 2 ASI/Feat (e.g., +2 CON or Tough) increased Max HP further
    let finalState = draftCharacter;
    if (addGainToCurrentHp && character.currentHp !== null) {
      const finalGain = Math.max(0, diff.nextMaxHp - diff.previousMaxHp);
      finalState = {
        ...draftCharacter,
        currentHp: Math.min(diff.nextMaxHp, character.currentHp + finalGain),
      };
    }
    onApplyLevelUp(finalState);
    onClose();
  };

  const conMod = diff.afterSheet.abilities.con.modifier;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--folio-backdrop)] p-2 backdrop-blur-[2px] sm:p-4 print:hidden"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="level-up-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] text-[var(--folio-ink)] shadow-2xl sm:max-w-2xl"
      >
        {/* Sticky Header */}
        <div className="shrink-0 px-4 py-3 sm:px-5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <ArrowUpCircle className="h-4 w-4 shrink-0 text-[var(--folio-ink)]" />
                <h2
                  id="level-up-modal-title"
                  className="font-folio-display truncate text-base font-semibold tracking-tight text-[var(--folio-ink)]"
                >
                  Level Up — {character.name.trim() || 'Character'}
                </h2>
                <span className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-folio-mono text-[10px] font-semibold text-[var(--folio-ink)] tabular-nums">
                  Lv {diff.previousTotalLevel} → {diff.nextTotalLevel}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-[var(--folio-ink-muted)]">
                {diff.targetClassName} Lv {diff.previousClassLevel} → {diff.nextClassLevel} ·{' '}
                {character.ruleset} Rules
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close level up modal"
              className="rounded-[2px] p-1 text-[var(--folio-ink-muted)] transition hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Step Progress Pills */}
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {steps.map((s, idx) => {
              const isCurrent = idx === safeStepIndex;
              const isCompleted = idx < safeStepIndex;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStepIndex(idx)}
                  className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[11px] font-medium transition ${
                    isCurrent
                      ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                      : isCompleted
                        ? 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)] hover:border-[var(--folio-ink)]'
                        : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                  }`}
                >
                  <span className="font-folio-mono text-[10px] opacity-80">{idx + 1}.</span>
                  <span>{s.label}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="folio-rule-double shrink-0" aria-hidden="true" />

        {/* Scrollable Step Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          {/* STEP 1: CLASS & HIT POINTS */}
          {currentStep === 'class-hp' && (
            <div className="space-y-4">
              {/* Class Selector */}
              <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3.5">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink-muted)]">
                    Choose Class to Advance
                  </h3>
                  {multiclassCandidates.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setMulticlassExpanded((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-rule-strong)]"
                    >
                      <Plus className="h-3 w-3" />
                      {multiclassExpanded ? 'Hide Multiclass' : 'Add Multiclass'}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {character.classes.map((entry, idx) => {
                    const cls = compendium.classes.find((c) => c.id === entry.classId);
                    const isSelected =
                      target.kind === 'existing' && target.classIndex === idx;
                    return (
                      <button
                        key={`${entry.classId}-${idx}`}
                        type="button"
                        onClick={() => handleSelectTarget({ kind: 'existing', classIndex: idx })}
                        className={`flex items-center justify-between gap-2 rounded-[2px] border px-3 py-2.5 text-left text-xs transition ${
                          isSelected
                            ? 'border-[var(--folio-ink)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)]'
                            : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-[var(--folio-ink)]">
                            {cls?.name ?? entry.classId}
                          </div>
                          <div className="mt-0.5 font-folio-mono text-[10px] text-[var(--folio-ink-muted)] tabular-nums">
                            Lv {entry.level} → {entry.level + 1} · d{cls?.hitDie ?? 8}
                          </div>
                        </div>
                        {isSelected && (
                          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--folio-ink)] text-[var(--folio-paper)]">
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {multiclassExpanded && multiclassCandidates.length > 0 && (
                  <div className="mt-3 border-t border-[var(--folio-rule)] pt-3">
                    <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                      Multiclass into Level 1
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                      {multiclassCandidates.map((cls) => {
                        const isSelected =
                          target.kind === 'multiclass' && target.classId === cls.id;
                        return (
                          <button
                            key={cls.id}
                            type="button"
                            onClick={() =>
                              handleSelectTarget({
                                kind: 'multiclass',
                                classId: cls.id,
                                source: cls.source,
                              })
                            }
                            className={`flex items-center justify-between gap-1 rounded-[2px] border px-2.5 py-1.5 text-left text-[11px] transition ${
                              isSelected
                                ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] font-medium text-[var(--folio-paper)]'
                                : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink)] hover:border-[var(--folio-rule-strong)]'
                            }`}
                          >
                            <span className="truncate">{cls.name}</span>
                            <span className="shrink-0 font-folio-mono text-[9px] opacity-70">
                              d{cls.hitDie}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {diff.multiclassWarnings.length > 0 && (
                  <div
                    role="status"
                    className="mt-3 rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-3 py-2 text-[11px] text-[var(--folio-ink)]"
                  >
                    <div className="flex items-center gap-1.5 font-medium text-[var(--folio-accent)]">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>Multiclass Prerequisite Notice (Non-Blocking)</span>
                    </div>
                    <ul className="mt-1 space-y-0.5 text-[var(--folio-ink)]">
                      {diff.multiclassWarnings.map((w) => (
                        <li key={w}>• {w}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Hit Points Card (Take Average or Enter Physical Roll — No RNG button) */}
              <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3.5">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink-muted)]">
                    Hit Points (d{targetHitDie})
                  </h3>
                  <div className="inline-flex items-center gap-1.5 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2.5 py-0.5 font-folio-mono text-xs tabular-nums">
                    <span className="text-[var(--folio-ink-muted)]">Max HP</span>
                    <span className="text-[var(--folio-ink-muted)]">{diff.previousMaxHp}</span>
                    <span className="text-[var(--folio-ink-faint)]">→</span>
                    <strong className="text-[var(--folio-ink)]">{diff.nextMaxHp}</strong>
                    <span className="text-[10px] text-[var(--folio-ink-muted)]">
                      (+{diff.hpGain})
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setHpMode('average')}
                    aria-pressed={hpMode === 'average'}
                    className={`rounded-[2px] border px-3 py-2.5 text-left text-xs transition ${
                      hpMode === 'average'
                        ? 'border-[var(--folio-ink)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)]'
                        : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                    }`}
                  >
                    <div className="font-semibold text-[var(--folio-ink)]">Take Average</div>
                    <div className="mt-0.5 font-folio-mono text-[11px] text-[var(--folio-ink-muted)] tabular-nums">
                      +{targetFixedAvg} base {formatSigned(conMod)} CON
                    </div>
                  </button>

                  <div
                    onClick={() => setHpMode('manual')}
                    className={`cursor-pointer rounded-[2px] border px-3 py-2.5 text-left text-xs transition ${
                      hpMode === 'manual'
                        ? 'border-[var(--folio-ink)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)]'
                        : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-[var(--folio-ink)]">
                          Enter Physical Roll
                        </div>
                        <div className="mt-0.5 font-folio-mono text-[11px] text-[var(--folio-ink-muted)] tabular-nums">
                          1–{targetHitDie} {formatSigned(conMod)} CON
                        </div>
                      </div>
                      <input
                        type="number"
                        min={1}
                        max={targetHitDie}
                        aria-label="Physical HP roll"
                        value={
                          manualRollInput !== '' ? manualRollInput : String(targetFixedAvg)
                        }
                        onFocus={() => setHpMode('manual')}
                        onChange={(e) => {
                          setHpMode('manual');
                          setManualRollInput(e.target.value);
                        }}
                        className="folio-pencil-box h-8 w-16 rounded-[2px] px-2 text-center font-folio-mono text-xs text-[var(--folio-ink)] outline-none tabular-nums"
                      />
                    </div>
                  </div>
                </div>

                <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-[var(--folio-ink)]">
                  <input
                    type="checkbox"
                    checked={addGainToCurrentHp}
                    onChange={(e) => setAddGainToCurrentHp(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[var(--folio-ink)]"
                  />
                  <span>
                    Also increase Current HP by{' '}
                    <strong className="font-folio-mono text-[var(--folio-ink)] tabular-nums">
                      +{diff.hpGain}
                    </strong>
                  </span>
                </label>
              </div>
            </div>
          )}

          {/* STEP 2: FEATURES & CHOICES */}
          {currentStep === 'features' && (
            <div className="space-y-4">
              {/* Subclass Unlock Selector (when newly unlocked or unchosen) */}
              {diff.subclassPrompt && (
                <div className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] p-3.5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink)]" />
                      <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink)]">
                        Choose {diff.subclassPrompt.className} Subclass (Lv{' '}
                        {diff.subclassPrompt.unlockLevel})
                      </h3>
                    </div>
                    {!diff.subclassPrompt.selectedSubclassId && (
                      <span className="rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-1.5 py-0.5 font-folio-mono text-[9px] text-[var(--folio-accent)]">
                        1 remaining
                      </span>
                    )}
                  </div>
                  <select
                    aria-label="Choose Subclass"
                    value={diff.subclassPrompt.selectedSubclassId ?? ''}
                    onChange={(e) =>
                      setStepEdits((prev) => ({
                        ...prev,
                        subclassId: e.target.value || null,
                      }))
                    }
                    className="folio-pencil-box w-full rounded-[2px] px-3 py-2 text-xs text-[var(--folio-ink)] outline-none"
                  >
                    <option value="">Select subclass…</option>
                    {diff.subclassPrompt.options.map((sc) => (
                      <option key={sc.id} value={sc.id}>
                        {sc.name} ({sc.source})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Newly Unlocked Features */}
              {diff.newFeatures.length > 0 && (
                <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3.5">
                  <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink-muted)]">
                    New Features Unlocked ({diff.newFeatures.length})
                  </h3>
                  <div className="divide-y divide-[var(--folio-rule)]">
                    {diff.newFeatures.map((feat) => {
                      const key = `${feat.name}|${feat.source}`;
                      const isOpen = Boolean(expandedFeatures[key]);
                      return (
                        <div key={key} className="py-2 first:pt-0 last:pb-0">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedFeatures((prev) => ({ ...prev, [key]: !prev[key] }))
                            }
                            className="flex w-full items-center justify-between gap-2 text-left text-xs"
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              {isOpen ? (
                                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--folio-ink-muted)]" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--folio-ink-muted)]" />
                              )}
                              <span className="truncate font-medium text-[var(--folio-ink)]">
                                {feat.name}
                              </span>
                            </div>
                            <span className="shrink-0 font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                              {feat.source}
                            </span>
                          </button>
                          {isOpen && feat.description && (
                            <p className="mt-1.5 whitespace-pre-line pl-5 text-[11px] leading-relaxed text-[var(--folio-ink-muted)]">
                              {feat.description}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Newly Unlocked or Expanded Choice Slots */}
              {diff.newOrExpandedChoiceSlots.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink-muted)]">
                    New Choices ({diff.newOrExpandedChoiceSlots.length})
                  </h3>
                  {diff.newOrExpandedChoiceSlots.map((slot) => (
                    <ChoiceSlotCard
                      key={slot.id}
                      slot={slot}
                      state={draftCharacter}
                      abilities={diff.afterSheet.abilities}
                      feats={editionFeats}
                      effectiveSources={effectiveSourceSet}
                      optionSourceMap={optionSourceMap}
                      onToggleSelection={handleToggleDraftSelection}
                      onUpdateAsi={handleUpdateDraftAsi}
                      onUpdateBackgroundAbility={handleUpdateDraftBackgroundAbility}
                      onUpdateBonusFeatAbility={handleUpdateDraftBonusFeatAbility}
                    />
                  ))}
                </div>
              )}

              {remainingFeatureChoicesCount > 0 && (
                <p className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-3 py-2 text-[11px] text-[var(--folio-ink-muted)]">
                  {remainingFeatureChoicesCount} choice
                  {remainingFeatureChoicesCount === 1 ? '' : 's'} remaining — you can finish them
                  anytime in Edit Mode.
                </p>
              )}
            </div>
          )}

          {/* STEP 3: SPELLS & SPELLBOOK */}
          {currentStep === 'spells' && (
            <div className="space-y-4">
              {/* Before -> After Spellcasting Summary */}
              <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3.5">
                <div className="mb-2.5 flex items-center gap-1.5">
                  <BookOpen className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
                  <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink-muted)]">
                    Spellcasting Progression
                  </h3>
                </div>

                <div className="flex flex-wrap gap-2 text-xs">
                  {diff.spellcastingChanges.slotDeltas.map((d) => (
                    <div
                      key={`slot-lv-${d.level}`}
                      className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-2.5 py-1.5 font-folio-mono text-[11px] tabular-nums"
                    >
                      <span className="text-[var(--folio-ink-muted)]">Lv {d.level} Slots: </span>
                      <span className="text-[var(--folio-ink-muted)]">{d.before}</span>
                      <span className="mx-1 text-[var(--folio-ink-faint)]">→</span>
                      <strong className="text-[var(--folio-ink)]">{d.after}</strong>
                    </div>
                  ))}

                  {diff.spellcastingChanges.pactSlotsChanged &&
                    diff.spellcastingChanges.pactSlotsAfter && (
                      <div className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2.5 py-1.5 font-folio-mono text-[11px] tabular-nums">
                        <span className="text-[var(--folio-ink-muted)]">Pact Magic: </span>
                        <strong className="text-[var(--folio-ink)]">
                          {diff.spellcastingChanges.pactSlotsAfter.count} × Lv{' '}
                          {diff.spellcastingChanges.pactSlotsAfter.slotLevel}
                        </strong>
                      </div>
                    )}

                  {diff.spellcastingChanges.cantripsAfter >
                    diff.spellcastingChanges.cantripsBefore && (
                    <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-2.5 py-1.5 font-folio-mono text-[11px] tabular-nums">
                      <span className="text-[var(--folio-ink-muted)]">Cantrips: </span>
                      <span className="text-[var(--folio-ink-muted)]">
                        {diff.spellcastingChanges.cantripsBefore}
                      </span>
                      <span className="mx-1 text-[var(--folio-ink-faint)]">→</span>
                      <strong className="text-[var(--folio-ink)]">
                        {diff.spellcastingChanges.cantripsAfter}
                      </strong>
                    </div>
                  )}

                  {diff.spellcastingChanges.spellsLimitAfter >
                    diff.spellcastingChanges.spellsLimitBefore && (
                    <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-2.5 py-1.5 font-folio-mono text-[11px] tabular-nums">
                      <span className="text-[var(--folio-ink-muted)]">Prepared / Known: </span>
                      <span className="text-[var(--folio-ink-muted)]">
                        {diff.spellcastingChanges.spellsLimitBefore}
                      </span>
                      <span className="mx-1 text-[var(--folio-ink-faint)]">→</span>
                      <strong className="text-[var(--folio-ink)]">
                        {diff.spellcastingChanges.spellsLimitAfter}
                      </strong>
                    </div>
                  )}

                  {diff.spellcastingChanges.wizardPreparedAfter >
                    diff.spellcastingChanges.wizardPreparedBefore && (
                    <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-2.5 py-1.5 font-folio-mono text-[11px] tabular-nums">
                      <span className="text-[var(--folio-ink-muted)]">Wizard Prepared: </span>
                      <span className="text-[var(--folio-ink-muted)]">
                        {diff.spellcastingChanges.wizardPreparedBefore}
                      </span>
                      <span className="mx-1 text-[var(--folio-ink-faint)]">→</span>
                      <strong className="text-[var(--folio-ink)]">
                        {diff.spellcastingChanges.wizardPreparedAfter}
                      </strong>
                    </div>
                  )}

                  {diff.spellcastingChanges.wizardLevelUpDelta > 0 && (
                    <div className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2.5 py-1.5 font-folio-mono text-[11px] tabular-nums">
                      <span className="text-[var(--folio-ink-muted)]">Spellbook Cap: </span>
                      <span className="text-[var(--folio-ink-muted)]">
                        {diff.spellcastingChanges.wizardLevelUpCapBefore}
                      </span>
                      <span className="mx-1 text-[var(--folio-ink-faint)]">→</span>
                      <strong className="text-[var(--folio-ink)]">
                        {diff.spellcastingChanges.wizardLevelUpCapAfter}
                      </strong>
                    </div>
                  )}
                </div>
              </div>

              {/* Wizard Level-Up Spellbook Picker (reuses shared WizardSpellPicker) */}
              {diff.spellcastingChanges.hasWizardSpellbookStep && wizardLevelUpBudget && (
                <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink)]">
                      Add New Wizard Level-Up Spells
                    </h3>
                    <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)] tabular-nums">
                      Added {stepEdits.addedWizardSpellIds.length} /{' '}
                      {diff.spellcastingChanges.wizardLevelUpDelta} new (
                      {wizardLevelUpBudget.totalUsed}/{wizardLevelUpBudget.totalCap} total)
                    </span>
                  </div>

                  {stepEdits.addedWizardSpellIds.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {stepEdits.addedWizardSpellIds.map((spId) => {
                        const sp = spellById.get(spId);
                        return (
                          <span
                            key={spId}
                            className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2 py-0.5 text-[11px] text-[var(--folio-ink)]"
                          >
                            <span>{sp?.name ?? spId}</span>
                            {sp && (
                              <span className="font-folio-mono text-[9px] text-[var(--folio-ink-muted)]">
                                L{sp.level}
                              </span>
                            )}
                            <button
                              type="button"
                              aria-label={`Remove ${sp?.name ?? spId}`}
                              onClick={() =>
                                setStepEdits((prev) => ({
                                  ...prev,
                                  addedWizardSpellIds: prev.addedWizardSpellIds.filter(
                                    (id) => id !== spId
                                  ),
                                }))
                              }
                              className="text-[var(--folio-ink-muted)] hover:text-[var(--folio-accent)]"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  )}

                  <WizardSpellPicker
                    isOpen
                    spells={wizardPoolSpells}
                    maxSpellLevel={diff.spellcastingChanges.wizardMaxSpellLevel}
                    ruleset={character.ruleset}
                    excludedIds={wizardExcludedIds}
                    allowedSourceSet={effectiveSourceSet}
                    placeholder={`Search Wizard spells (Lv 1–${diff.spellcastingChanges.wizardMaxSpellLevel})...`}
                    actionLabel="Add"
                    maxVisible={40}
                    getBlockReason={(sp) =>
                      getWizardSpellBudgetBlockReason(wizardLevelUpBudget, sp.level, 'level-up')
                    }
                    renderHeaderLeft={(count) => (
                      <span>
                        {count} eligible Wizard spell{count === 1 ? '' : 's'}
                      </span>
                    )}
                    headerRight={
                      <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)] tabular-nums">
                        {Math.max(
                          0,
                          wizardLevelUpBudget.totalCap - wizardLevelUpBudget.totalUsed
                        )}{' '}
                        slot
                        {wizardLevelUpBudget.totalCap - wizardLevelUpBudget.totalUsed === 1
                          ? ''
                          : 's'}{' '}
                        remaining
                      </span>
                    }
                    onSelectSpell={(sp) => {
                      const block = getWizardSpellBudgetBlockReason(
                        wizardLevelUpBudget,
                        sp.level,
                        'level-up'
                      );
                      if (block) return;
                      setStepEdits((prev) =>
                        prev.addedWizardSpellIds.includes(sp.id)
                          ? prev
                          : {
                              ...prev,
                              addedWizardSpellIds: [...prev.addedWizardSpellIds, sp.id],
                            }
                      );
                    }}
                  />
                </div>
              )}

              {/* Spell Choice Slots (Cantrips, Known/Prepared Spells, 2024 Savant Free Spells) */}
              {diff.spellcastingChanges.spellChoiceSlots.length > 0 && (
                <div className="space-y-2.5">
                  {diff.spellcastingChanges.spellChoiceSlots.map((slot) => (
                    <ChoiceSlotCard
                      key={slot.id}
                      slot={slot}
                      state={draftCharacter}
                      abilities={diff.afterSheet.abilities}
                      feats={editionFeats}
                      effectiveSources={effectiveSourceSet}
                      optionSourceMap={optionSourceMap}
                      onToggleSelection={handleToggleDraftSelection}
                      onUpdateAsi={handleUpdateDraftAsi}
                      onUpdateBackgroundAbility={handleUpdateDraftBackgroundAbility}
                      onUpdateBonusFeatAbility={handleUpdateDraftBonusFeatAbility}
                    />
                  ))}
                </div>
              )}

              {remainingSpellChoicesCount > 0 && (
                <p className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-3 py-2 text-[11px] text-[var(--folio-ink-muted)]">
                  {remainingSpellChoicesCount} spell pick
                  {remainingSpellChoicesCount === 1 ? '' : 's'} remaining — you can finish them
                  anytime in Edit Mode.
                </p>
              )}
            </div>
          )}

          {/* STEP 4: REVIEW & APPLY */}
          {currentStep === 'review' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                    Total Level
                  </div>
                  <div className="mt-1 font-folio-mono text-base font-semibold text-[var(--folio-ink)] tabular-nums">
                    {diff.previousTotalLevel} → {diff.nextTotalLevel}
                  </div>
                </div>

                <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                    {diff.targetClassName}
                  </div>
                  <div className="mt-1 font-folio-mono text-base font-semibold text-[var(--folio-ink)] tabular-nums">
                    Lv {diff.previousClassLevel} → {diff.nextClassLevel}
                  </div>
                </div>

                <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                    Max HP
                  </div>
                  <div className="mt-1 font-folio-mono text-base font-semibold text-[var(--folio-ink)] tabular-nums">
                    {diff.previousMaxHp} → {diff.nextMaxHp}
                    <span className="ml-1 text-[11px] font-normal text-[var(--folio-ink-muted)]">
                      (+{diff.hpGain})
                    </span>
                  </div>
                </div>

                <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                    Prof. Bonus
                  </div>
                  <div className="mt-1 font-folio-mono text-base font-semibold text-[var(--folio-ink)] tabular-nums">
                    {diff.nextProficiencyBonus !== diff.previousProficiencyBonus
                      ? `+${diff.previousProficiencyBonus} → +${diff.nextProficiencyBonus}`
                      : `+${diff.nextProficiencyBonus}`}
                  </div>
                </div>
              </div>

              {diff.newFeatures.length > 0 && (
                <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3.5">
                  <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                    Unlocked Features ({diff.newFeatures.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {diff.newFeatures.map((f) => (
                      <span
                        key={`${f.name}|${f.source}`}
                        className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2 py-0.5 text-[11px] text-[var(--folio-ink)]"
                      >
                        {f.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {stepEdits.addedWizardSpellIds.length > 0 && (
                <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3.5">
                  <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                    Added to Wizard Spellbook ({stepEdits.addedWizardSpellIds.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {stepEdits.addedWizardSpellIds.map((spId) => (
                      <span
                        key={spId}
                        className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2 py-0.5 text-[11px] text-[var(--folio-ink)]"
                      >
                        {spellById.get(spId)?.name ?? spId}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {totalDeferredChoices > 0 && (
                <p className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-3 py-2 text-[11px] text-[var(--folio-ink)]">
                  {totalDeferredChoices} optional choice
                  {totalDeferredChoices === 1 ? '' : 's'} not yet picked — you can complete them
                  anytime in Edit Mode after applying.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-4 py-3 sm:px-5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3 py-1.5 text-xs font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-rule-strong)]"
          >
            Cancel
          </button>

          <div className="flex items-center gap-2">
            {safeStepIndex > 0 && (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-3 py-1.5 text-xs font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-ink)]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Back
              </button>
            )}

            {safeStepIndex < steps.length - 1 ? (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.min(steps.length - 1, i + 1))}
                className="inline-flex items-center gap-1 rounded-[2px] bg-[var(--folio-ink)] px-3.5 py-1.5 text-xs font-medium text-[var(--folio-paper)] transition hover:opacity-90"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleConfirmApply}
                className="inline-flex items-center gap-1.5 rounded-[2px] bg-[var(--folio-ink)] px-3.5 py-1.5 text-xs font-medium text-[var(--folio-paper)] transition hover:opacity-90"
              >
                <Check className="h-3.5 w-3.5" />
                Apply Level Up
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
