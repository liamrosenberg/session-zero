import { memo, useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronRight, ChevronUp, Search, X } from 'lucide-react';
import type { AbilityKey, CompendiumFeat } from '../types/compendium';
import type {
  AsiChoiceValue,
  BackgroundAbilityBonusChoice,
  CharacterState,
  ChoiceSlot,
  ComputedAbility,
} from '../types/character';
import { ABILITY_LABELS, ABILITY_ORDER, ABILITY_SHORT } from '../engine/constants';
import { isSourceAllowed } from '../data/sources';
import { filterAndRankBySearch } from '../utils/search';

interface ChoiceSlotCardProps {
  slot: ChoiceSlot;
  state: CharacterState;
  abilities?: Record<AbilityKey, ComputedAbility>;
  feats: CompendiumFeat[];
  effectiveSources?: Set<string>;
  optionSourceMap?: Map<string, string>;
  onToggleSelection: (slotId: string, optionId: string, maxSelections: number) => void;
  onUpdateAsi: (slotId: string, value: AsiChoiceValue) => void;
  onUpdateBackgroundAbility: (value: BackgroundAbilityBonusChoice) => void;
  onUpdateBonusFeatAbility: (ability: AbilityKey) => void;
}

export const ChoiceSlotCard = memo(function ChoiceSlotCard({
  slot,
  state,
  abilities,
  feats,
  effectiveSources,
  optionSourceMap,
  onToggleSelection,
  onUpdateAsi,
  onUpdateBackgroundAbility,
  onUpdateBonusFeatAbility,
}: ChoiceSlotCardProps) {
  const [search, setSearch] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [showSecondaryLanguages, setShowSecondaryLanguages] = useState(false);
  const [expandedOptions, setExpandedOptions] = useState<Record<string, boolean>>({});

  const toggleOptionExpanded = (optId: string) => {
    setExpandedOptions((prev) => ({ ...prev, [optId]: !prev[optId] }));
  };

  const getAbilityNaturalAndCap = (ab: AbilityKey): { natural: number; cap: number } => {
    const comp = abilities?.[ab];
    const natural = comp?.naturalTotal ?? comp?.total ?? state.baseAbilities[ab] ?? 10;
    const cap = comp?.cap ?? 20;
    return { natural, cap };
  };

  const getOptionSource = (optId: string, explicitSource?: string): string | undefined =>
    explicitSource ?? optionSourceMap?.get(optId);

  const isOptionInFilter = (optId: string, explicitSource?: string): boolean => {
    if (!effectiveSources) return true;
    const src = getOptionSource(optId, explicitSource);
    return isSourceAllowed(src, effectiveSources);
  };

  const isCollapsiblePickerKind =
    slot.kind === 'optional-feature' ||
    slot.kind === 'fighting-style' ||
    slot.kind === 'origin-feat' ||
    slot.kind === 'cantrips' ||
    slot.kind === 'spells' ||
    slot.kind === 'weapon-mastery' ||
    slot.kind === 'tool-proficiency';
  const pickerSelectedIds = state.choices.selections[slot.id] ?? [];

  const pickerSelectedOptions = useMemo(() => {
    if (!isCollapsiblePickerKind) return [];
    const selSet = new Set(pickerSelectedIds);
    return slot.options.filter((o) => selSet.has(o.id));
  }, [isCollapsiblePickerKind, slot.options, pickerSelectedIds]);

  const pickerSourceFilteredOptions = useMemo(() => {
    if (!isCollapsiblePickerKind || !pickerOpen) return [];
    const selSet = new Set(pickerSelectedIds);
    return slot.options.filter((o) => {
      if (selSet.has(o.id)) return true;
      if (!effectiveSources) return true;
      const src = o.source ?? optionSourceMap?.get(o.id);
      return isSourceAllowed(src, effectiveSources);
    });
  }, [isCollapsiblePickerKind, pickerOpen, slot.options, pickerSelectedIds, effectiveSources, optionSourceMap]);

  const pickerVisibleOptions = useMemo(() => {
    if (!isCollapsiblePickerKind || !pickerOpen) return [];
    return search.trim()
      ? filterAndRankBySearch(pickerSourceFilteredOptions, search, (o) => o.label, {
          getSecondary: (o) => o.subtitle,
        })
      : pickerSourceFilteredOptions;
  }, [isCollapsiblePickerKind, pickerOpen, pickerSourceFilteredOptions, search]);

  // 1. 2024 Background Ability Score Distribution
  if (slot.kind === 'background-ability') {
    const allowed = slot.meta?.allowedAbilities ?? [...ABILITY_ORDER];
    const current: BackgroundAbilityBonusChoice = state.choices.backgroundAbilityBonus ?? {
      mode: '+2/+1',
      plusTwo: allowed[0],
      plusOne: allowed[1],
    };

    const toggleThreeOne = (ab: AbilityKey) => {
      const existing = current.threeOnes ?? [];
      const next = existing.includes(ab)
        ? existing.filter((x) => x !== ab)
        : existing.length < 3
          ? [...existing, ab]
          : existing;
      onUpdateBackgroundAbility({ ...current, mode: '+1/+1/+1', threeOnes: next });
    };

    return (
      <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-3.5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-semibold text-[var(--folio-ink)]">{slot.title}</h4>
            <p className="text-[11px] italic text-[var(--folio-ink-muted)]">{slot.sourceLabel}</p>
          </div>
          <div className="inline-flex overflow-hidden rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] text-[11px]">
            <button
              type="button"
              onClick={() =>
                onUpdateBackgroundAbility({
                  mode: '+2/+1',
                  plusTwo: current.plusTwo ?? allowed[0],
                  plusOne: current.plusOne ?? allowed[1],
                })
              }
              className={`px-2 py-0.5 font-medium transition-colors ${
                current.mode === '+2/+1'
                  ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                  : 'text-[var(--folio-ink-muted)] hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]'
              }`}
            >
              +2 / +1
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateBackgroundAbility({
                  mode: '+1/+1/+1',
                  threeOnes:
                    current.threeOnes && current.threeOnes.length > 0
                      ? current.threeOnes
                      : allowed.slice(0, 3),
                })
              }
              className={`border-l border-[var(--folio-rule)] px-2 py-0.5 font-medium transition-colors ${
                current.mode === '+1/+1/+1'
                  ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                  : 'text-[var(--folio-ink-muted)] hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]'
              }`}
            >
              +1 × 3
            </button>
          </div>
        </div>

        {current.mode === '+2/+1' ? (
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="font-folio-mono mb-1 block text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                +2 Bonus
              </label>
              <select
                value={current.plusTwo ?? ''}
                onChange={(e) => {
                  const nextTwo = e.target.value as AbilityKey;
                  const nextOne =
                    current.plusOne === nextTwo
                      ? allowed.find((a) => a !== nextTwo)
                      : current.plusOne;
                  onUpdateBackgroundAbility({
                    mode: '+2/+1',
                    plusTwo: nextTwo,
                    plusOne: nextOne,
                  });
                }}
                className="folio-pencil-box w-full bg-[var(--folio-paper)] px-2.5 py-1.5 text-xs text-[var(--folio-ink)] outline-none focus:border-[var(--folio-ink)]"
              >
                {allowed.map((ab) => (
                  <option key={ab} value={ab}>
                    {ABILITY_LABELS[ab]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-folio-mono mb-1 block text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                +1 Bonus
              </label>
              <select
                value={current.plusOne ?? ''}
                onChange={(e) =>
                  onUpdateBackgroundAbility({
                    mode: '+2/+1',
                    plusTwo: current.plusTwo,
                    plusOne: e.target.value as AbilityKey,
                  })
                }
                className="folio-pencil-box w-full bg-[var(--folio-paper)] px-2.5 py-1.5 text-xs text-[var(--folio-ink)] outline-none focus:border-[var(--folio-ink)]"
              >
                {allowed
                  .filter((ab) => ab !== current.plusTwo)
                  .map((ab) => (
                    <option key={ab} value={ab}>
                      {ABILITY_LABELS[ab]}
                    </option>
                  ))}
              </select>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {allowed.map((ab) => {
              const active = (current.threeOnes ?? []).includes(ab);
              return (
                <button
                  key={ab}
                  type="button"
                  onClick={() => toggleThreeOne(ab)}
                  className={`rounded-[2px] border px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                      : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                  }`}
                >
                  {ABILITY_SHORT[ab]} +1
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // 2. ASI / Feat Choice
  if (slot.kind === 'asi') {
    const asiVal: AsiChoiceValue = state.choices.asiChoices[slot.id] ?? {
      mode: 'asi',
      asiIncreases: {},
    };
    const spentPoints = Object.values(asiVal.asiIncreases ?? {}).reduce(
      (sum, v) => sum + (v ?? 0),
      0
    );

    const selectedFeat = asiVal.featId
      ? feats.find((f) => f.id === asiVal.featId) ?? null
      : null;
    const chooseBonusSpec = selectedFeat?.abilityBonuses?.find((b) => b.choose)?.choose;

    const adjustAsi = (ab: AbilityKey, delta: number) => {
      const prev = asiVal.asiIncreases?.[ab] ?? 0;
      if (delta > 0) {
        const { natural, cap } = getAbilityNaturalAndCap(ab);
        if (natural >= cap) return;
      }
      const next = Math.max(0, Math.min(2, prev + delta));
      const nextTotal = spentPoints - prev + next;
      if (nextTotal > 2) return;
      onUpdateAsi(slot.id, {
        mode: 'asi',
        asiIncreases: { ...(asiVal.asiIncreases ?? {}), [ab]: next },
      });
    };

    const sourceFilteredFeats = slot.options.filter(
      (o) => o.id === asiVal.featId || isOptionInFilter(o.id, o.source)
    );
    const filteredFeats = search.trim()
      ? (() => {
          const ranked = filterAndRankBySearch(
            sourceFilteredFeats,
            search,
            (o) => o.label,
            { getSecondary: (o) => o.subtitle }
          );
          if (
            asiVal.featId &&
            !ranked.some((o) => o.id === asiVal.featId)
          ) {
            const pinned = sourceFilteredFeats.find((o) => o.id === asiVal.featId);
            if (pinned) return [pinned, ...ranked];
          }
          return ranked;
        })()
      : sourceFilteredFeats;
    const selectedFeatOutsideFilter = Boolean(
      selectedFeat && effectiveSources && !isSourceAllowed(selectedFeat.source, effectiveSources)
    );

    return (
      <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-3.5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-semibold text-[var(--folio-ink)]">{slot.title}</h4>
            <p className="text-[11px] italic text-[var(--folio-ink-muted)]">{slot.sourceLabel}</p>
          </div>
          <div className="inline-flex overflow-hidden rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] text-[11px]">
            <button
              type="button"
              onClick={() =>
                onUpdateAsi(slot.id, {
                  mode: 'asi',
                  asiIncreases: asiVal.asiIncreases ?? {},
                })
              }
              className={`px-2 py-0.5 font-medium transition-colors ${
                asiVal.mode === 'asi'
                  ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                  : 'text-[var(--folio-ink-muted)] hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]'
              }`}
            >
              +2 Ability
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateAsi(slot.id, {
                  mode: 'feat',
                  featId: asiVal.featId,
                  featAbilityBonus: asiVal.featAbilityBonus,
                })
              }
              className={`border-l border-[var(--folio-rule)] px-2 py-0.5 font-medium transition-colors ${
                asiVal.mode === 'feat'
                  ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                  : 'text-[var(--folio-ink-muted)] hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]'
              }`}
            >
              Feat
            </button>
          </div>
        </div>

        {asiVal.mode === 'asi' ? (
          <div>
            <div className="mb-2 flex items-center justify-between text-[11px] text-[var(--folio-ink-muted)]">
              <span>Distribute 2 points</span>
              <span className="font-folio-mono font-semibold text-[var(--folio-ink)]">
                {spentPoints} / 2
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {ABILITY_ORDER.map((ab) => {
                const val = asiVal.asiIncreases?.[ab] ?? 0;
                const { natural, cap } = getAbilityNaturalAndCap(ab);
                const headroom = Math.max(0, cap - natural);
                const atCap = headroom <= 0;
                const cappedWithNoAlloc = atCap && val === 0;
                const plusDisabled = val >= 2 || spentPoints >= 2 || atCap;
                const plusTitle = atCap
                  ? `${ABILITY_LABELS[ab]} is at its cap (${cap})`
                  : headroom === 1 && val === 0
                    ? `${ABILITY_LABELS[ab]} is 1 point below cap (${cap}) — max +1 here`
                    : `Increase ${ABILITY_LABELS[ab]} by +1`;

                return (
                  <div
                    key={ab}
                    title={
                      atCap
                        ? `${ABILITY_LABELS[ab]} is maxed at ${natural} (cap ${cap})`
                        : `${ABILITY_LABELS[ab]}: ${natural} / ${cap}`
                    }
                    className={`flex items-center justify-between rounded-[2px] border px-2 py-1 text-xs ${
                      val > 0
                        ? 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] text-[var(--folio-ink)]'
                        : cappedWithNoAlloc
                          ? 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-faint)] opacity-60'
                          : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)]'
                    }`}
                  >
                    <div className="flex items-center gap-1">
                      <span className="font-medium text-[var(--folio-ink)]">
                        {ABILITY_SHORT[ab]}
                      </span>
                      <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                        {natural}
                      </span>
                      {atCap && (
                        <span className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] px-1 text-[8px] uppercase text-[var(--folio-ink-faint)]">
                          Max
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={val <= 0}
                        aria-label={`Decrease ${ABILITY_LABELS[ab]}`}
                        onClick={() => adjustAsi(ab, -1)}
                        className="h-4 w-4 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[11px] leading-none text-[var(--folio-ink)] hover:border-[var(--folio-rule-strong)] disabled:opacity-30"
                      >
                        −
                      </button>
                      <span className="font-folio-mono w-4 text-center text-[11px] font-semibold text-[var(--folio-ink)]">
                        +{val}
                      </span>
                      <button
                        type="button"
                        disabled={plusDisabled}
                        title={plusTitle}
                        aria-label={`Increase ${ABILITY_LABELS[ab]}`}
                        onClick={() => adjustAsi(ab, 1)}
                        className="h-4 w-4 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[11px] leading-none text-[var(--folio-ink)] hover:border-[var(--folio-rule-strong)] disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {slot.options.length > 10 && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--folio-ink-faint)]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter feats..."
                  className="folio-pencil-box w-full bg-[var(--folio-paper)] py-1.5 pl-8 pr-2.5 text-xs text-[var(--folio-ink)] placeholder:text-[var(--folio-ink-faint)] outline-none focus:border-[var(--folio-ink)]"
                />
              </div>
            )}

            <select
              value={asiVal.featId ?? ''}
              onChange={(e) => {
                const nextFeat = feats.find((f) => f.id === e.target.value);
                const firstChoose = nextFeat?.abilityBonuses?.find((b) => b.choose)?.choose?.from[0];
                onUpdateAsi(slot.id, {
                  mode: 'feat',
                  featId: e.target.value || undefined,
                  featAbilityBonus: firstChoose,
                });
              }}
              className="folio-pencil-box w-full bg-[var(--folio-paper)] px-2.5 py-1.5 text-xs text-[var(--folio-ink)] outline-none focus:border-[var(--folio-ink)]"
            >
              <option value="">Select a feat...</option>
              {filteredFeats.map((opt) => {
                const offFilter = !isOptionInFilter(opt.id, opt.source);
                return (
                  <option key={opt.id} value={opt.id}>
                    {opt.label} {opt.subtitle ? `(${opt.subtitle})` : ''}
                    {offFilter ? ' [Outside Filter]' : ''}
                  </option>
                );
              })}
            </select>

            {selectedFeatOutsideFilter && selectedFeat && (
              <div className="flex items-center gap-1.5 text-[10px] text-[var(--folio-ink-muted)]">
                <span className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1.5 text-[9px] uppercase text-[var(--folio-ink)]">
                  Outside Filter
                </span>
                <span>
                  {selectedFeat.name} ({selectedFeat.source}) is outside the active source filter.
                </span>
              </div>
            )}

            {chooseBonusSpec && (
              <div className="flex items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2.5 py-1.5">
                <span className="text-[11px] text-[var(--folio-ink-muted)]">
                  +{chooseBonusSpec.amount} Ability Bonus
                </span>
                <select
                  value={asiVal.featAbilityBonus ?? chooseBonusSpec.from[0]}
                  onChange={(e) =>
                    onUpdateAsi(slot.id, {
                      ...asiVal,
                      mode: 'feat',
                      featAbilityBonus: e.target.value as AbilityKey,
                    })
                  }
                  className="folio-pencil-box px-2 py-0.5 text-xs text-[var(--folio-ink)] outline-none"
                >
                  {chooseBonusSpec.from.map((ab) => {
                    const isSelected = (asiVal.featAbilityBonus ?? chooseBonusSpec.from[0]) === ab;
                    const { natural, cap } = getAbilityNaturalAndCap(ab);
                    const effectiveCap = selectedFeat?.category === 'EB' ? Math.max(cap, 30) : cap;
                    const capped = !isSelected && natural >= effectiveCap;
                    return (
                      <option key={ab} value={ab} disabled={capped}>
                        {ABILITY_LABELS[ab]}
                        {capped ? ` (Max ${effectiveCap})` : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            {selectedFeat && (
              <p className="border-l-2 border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2.5 py-2 text-[11px] leading-relaxed text-[var(--folio-ink-muted)]">
                {selectedFeat.description}
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  const selectedIds = state.choices.selections[slot.id] ?? [];
  const validSelectedCount = selectedIds.filter((id) =>
    slot.kind === 'optional-feature'
      ? slot.options.some((o) => o.id === id)
      : slot.options.some((o) => o.id === id && !o.disabled)
  ).length;
  const isComplete = validSelectedCount >= slot.maxSelections;

  // 3. Compact Collapsible / Searchable Dropdown Picker for Invocations, Fighting Styles, Origin Feats, Weapon Masteries, Tools & Spells
  if (isCollapsiblePickerKind) {
    const selectedOptions = pickerSelectedOptions;
    const visibleOptions = pickerVisibleOptions;

    return (
      <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-3">
        <button
          type="button"
          onClick={() => setPickerOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 text-left"
        >
          <div className="flex items-center gap-1.5">
            {pickerOpen ? (
              <ChevronDown className="h-3.5 w-3.5 text-[var(--folio-ink-faint)]" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-[var(--folio-ink-faint)]" />
            )}
            <div>
              <h4 className="text-xs font-semibold text-[var(--folio-ink)]">{slot.title}</h4>
              <p className="text-[11px] italic text-[var(--folio-ink-muted)]">{slot.sourceLabel}</p>
            </div>
          </div>
          <span
            className={`font-folio-mono rounded-[2px] border px-1.5 py-0.5 text-[11px] ${
              isComplete
                ? 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)]'
                : 'border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] font-semibold text-[var(--folio-accent)]'
            }`}
          >
            {validSelectedCount}/{slot.maxSelections}
          </span>
        </button>

        {/* Optional reminder note (e.g. Arcane Trickster schools, 2024 Magical Secrets) */}
        {slot.meta?.reminderNote && (
          <p className="mt-2 border-l-2 border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2.5 py-1.5 text-[11px] italic leading-relaxed text-[var(--folio-ink-muted)]">
            {slot.meta.reminderNote}
          </p>
        )}

        {/* Compact removable tags for selected items */}
        {selectedOptions.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {selectedOptions.map((opt) => {
              const offFilter = !isOptionInFilter(opt.id, opt.source);
              const unmetPrereq = Boolean(opt.disabled && opt.disabledReason);
              return (
                <span
                  key={opt.id}
                  title={unmetPrereq ? `Prerequisite not met: ${opt.disabledReason}` : opt.description}
                  className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[11px] ${
                    unmetPrereq
                      ? 'border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] text-[var(--folio-accent)]'
                      : 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] font-medium text-[var(--folio-ink)]'
                  }`}
                >
                  <span>{opt.label}</span>
                  {unmetPrereq && (
                    <span className="font-folio-mono rounded-[2px] border border-[var(--folio-accent)] px-1 text-[8px]">
                      Unmet: {opt.disabledReason}
                    </span>
                  )}
                  {offFilter && (
                    <span
                      title="Outside active sourcebook filter"
                      className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] px-1 text-[8px] uppercase text-[var(--folio-ink-muted)]"
                    >
                      Off-Filter
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onToggleSelection(slot.id, opt.id, slot.maxSelections)}
                    className="text-[var(--folio-ink-faint)] hover:text-[var(--folio-accent)]"
                    aria-label={`Remove ${opt.label}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              );
            })}
          </div>
        )}

        {/* Half-Feat +1 Ability Bonus sub-selector for Species Bonus Feat (e.g., 2014 Variant Human) */}
        {slot.id === 'species-bonus-feat' &&
          selectedIds[0] &&
          (() => {
            const selectedBonusFeat = feats.find((f) => f.id === selectedIds[0]);
            const chooseSpec = selectedBonusFeat?.abilityBonuses?.find((b) => b.choose)?.choose;
            if (!chooseSpec) return null;
            const currentAb =
              state.choices.bonusFeatAbility &&
              chooseSpec.from.includes(state.choices.bonusFeatAbility)
                ? state.choices.bonusFeatAbility
                : chooseSpec.from[0];
            return (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2.5 py-1.5">
                <span className="text-[11px] text-[var(--folio-ink-muted)]">
                  +{chooseSpec.amount} Ability Bonus ({selectedBonusFeat?.name})
                </span>
                <select
                  aria-label="Bonus feat ability increase"
                  value={currentAb}
                  onChange={(e) => onUpdateBonusFeatAbility(e.target.value as AbilityKey)}
                  className="folio-pencil-box px-2 py-0.5 text-xs text-[var(--folio-ink)] outline-none"
                >
                  {chooseSpec.from.map((ab) => (
                    <option key={ab} value={ab}>
                      {ABILITY_LABELS[ab]}
                    </option>
                  ))}
                </select>
              </div>
            );
          })()}

        {/* Collapsible searchable picker */}
        {pickerOpen && (
          <div className="mt-2.5 space-y-2 border-t border-[var(--folio-rule)] pt-2.5">
            {slot.options.length > 8 && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--folio-ink-faint)]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={`Search ${slot.title.toLowerCase()}...`}
                  className="folio-pencil-box w-full bg-[var(--folio-paper)] py-1.5 pl-8 pr-2.5 text-xs text-[var(--folio-ink)] placeholder:text-[var(--folio-ink-faint)] outline-none focus:border-[var(--folio-ink)]"
                />
              </div>
            )}

            <div className="max-h-60 divide-y divide-[var(--folio-rule)] overflow-y-auto pr-1">
              {visibleOptions.map((opt) => {
                const selected = selectedIds.includes(opt.id);
                const offFilter = !isOptionInFilter(opt.id, opt.source);
                const maxedOut =
                  slot.maxSelections > 1 && !selected && validSelectedCount >= slot.maxSelections;
                const isOptionDisabled = !selected && Boolean(opt.disabled || maxedOut);
                const hasLongDescription = Boolean(
                  opt.description &&
                    (opt.description.length > 72 || opt.description.includes('\n'))
                );
                const isExpanded = Boolean(expandedOptions[opt.id]);

                return (
                  <div
                    key={opt.id}
                    className={`py-2 transition-colors ${
                      isOptionDisabled ? '' : 'hover:bg-[var(--folio-paper)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        disabled={isOptionDisabled}
                        title={opt.disabledReason}
                        onClick={() => onToggleSelection(slot.id, opt.id, slot.maxSelections)}
                        className={`min-w-0 flex-1 text-left ${
                          isOptionDisabled ? 'cursor-not-allowed opacity-45' : ''
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`text-xs ${
                              selected
                                ? 'font-semibold text-[var(--folio-ink)]'
                                : opt.disabled
                                  ? 'text-[var(--folio-ink-faint)] line-through'
                                  : 'text-[var(--folio-ink)]'
                            }`}
                          >
                            {opt.label}
                          </span>
                          {opt.subtitle && (
                            <span className="truncate text-[10px] italic text-[var(--folio-ink-muted)]">
                              {opt.subtitle}
                            </span>
                          )}
                          {opt.disabled && opt.disabledReason && (
                            <span
                              className={`font-folio-mono rounded-[2px] border px-1 text-[8px] ${
                                selected
                                  ? 'border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] text-[var(--folio-accent)]'
                                  : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-faint)]'
                              }`}
                            >
                              {selected ? `Unmet: ${opt.disabledReason}` : opt.disabledReason}
                            </span>
                          )}
                          {offFilter && (
                            <span className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] px-1 text-[8px] uppercase text-[var(--folio-ink-muted)]">
                              Off-Filter
                            </span>
                          )}
                        </div>
                      </button>

                      <div className="mt-0.5 flex shrink-0 items-center gap-1.5">
                        {hasLongDescription && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleOptionExpanded(opt.id);
                            }}
                            aria-expanded={isExpanded}
                            aria-label={
                              isExpanded
                                ? `Collapse description for ${opt.label}`
                                : `Expand description for ${opt.label}`
                            }
                            className="inline-flex items-center gap-0.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--folio-ink-muted)] transition-colors hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
                          >
                            <span>{isExpanded ? 'Less' : 'More'}</span>
                            {isExpanded ? (
                              <ChevronUp className="h-2.5 w-2.5" />
                            ) : (
                              <ChevronDown className="h-2.5 w-2.5" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isOptionDisabled}
                          title={opt.disabledReason}
                          aria-label={`${selected ? 'Deselect' : 'Select'} ${opt.label}`}
                          onClick={() => onToggleSelection(slot.id, opt.id, slot.maxSelections)}
                          className={`flex h-4 w-4 items-center justify-center rounded-[2px] border transition-colors ${
                            selected
                              ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                              : 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] hover:bg-[var(--folio-paper-inset)]'
                          } ${isOptionDisabled ? 'cursor-not-allowed opacity-40' : ''}`}
                        >
                          {selected && <Check className="h-3 w-3" />}
                        </button>
                      </div>
                    </div>

                    {opt.description && (
                      <p
                        onClick={() => {
                          if (!isOptionDisabled && !isExpanded) {
                            onToggleSelection(slot.id, opt.id, slot.maxSelections);
                          }
                        }}
                        className={`mt-1 text-[11px] ${
                          isExpanded
                            ? 'whitespace-pre-line border-l-2 border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] p-2 leading-relaxed text-[var(--folio-ink)]'
                            : `line-clamp-1 text-[var(--folio-ink-muted)] ${isOptionDisabled ? 'opacity-40' : 'cursor-pointer'}`
                        }`}
                      >
                        {opt.description}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  // 3b. Grouped Language Picker (Standard vs Rare / Exotic with optional collapsible Rare group)
  if (slot.kind === 'language') {
    const standardOptions = slot.options.filter((o) => o.group === 'Standard');
    const secondaryOptions = slot.options.filter((o) => o.group !== 'Standard');
    const secondaryLabel =
      slot.meta?.secondaryGroupLabel ??
      secondaryOptions[0]?.group ??
      (state.ruleset === '2024' ? 'Rare' : 'Exotic');
    const hasSelectedSecondary = secondaryOptions.some((o) => selectedIds.includes(o.id));
    const secondaryVisible =
      !slot.meta?.secondaryGroupCollapsible || showSecondaryLanguages || hasSelectedSecondary;

    const renderChip = (opt: (typeof slot.options)[number]) => {
      const selected = selectedIds.includes(opt.id);
      const maxedOut = !selected && validSelectedCount >= slot.maxSelections;
      const disabled = !selected && Boolean(opt.disabled || maxedOut);

      return (
        <button
          key={opt.id}
          type="button"
          disabled={disabled}
          title={opt.disabledReason}
          onClick={() => onToggleSelection(slot.id, opt.id, slot.maxSelections)}
          className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2 py-1 text-xs font-medium transition-colors ${
            selected
              ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
              : opt.disabled
                ? 'cursor-not-allowed border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-faint)] line-through opacity-50'
                : maxedOut
                  ? 'cursor-not-allowed border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-faint)] opacity-55'
                  : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink)] hover:border-[var(--folio-rule-strong)]'
          }`}
        >
          {selected && <Check className="h-3 w-3" />}
          <span>{opt.label}</span>
        </button>
      );
    };

    return (
      <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-3.5">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-semibold text-[var(--folio-ink)]">{slot.title}</h4>
            <p className="text-[11px] italic text-[var(--folio-ink-muted)]">{slot.sourceLabel}</p>
          </div>
          <span
            className={`font-folio-mono rounded-[2px] border px-1.5 py-0.5 text-[11px] ${
              isComplete
                ? 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)]'
                : 'border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] font-semibold text-[var(--folio-accent)]'
            }`}
          >
            {validSelectedCount}/{slot.maxSelections}
          </span>
        </div>

        {slot.meta?.reminderNote && (
          <p className="mb-2.5 border-l-2 border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2.5 py-1.5 text-[11px] italic leading-relaxed text-[var(--folio-ink-muted)]">
            {slot.meta.reminderNote}
          </p>
        )}

        <div className="space-y-2.5">
          {standardOptions.length > 0 && (
            <div>
              <div className="font-folio-mono mb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Standard
              </div>
              <div className="flex flex-wrap gap-1.5">{standardOptions.map(renderChip)}</div>
            </div>
          )}

          {secondaryOptions.length > 0 && (
            <div className={standardOptions.length > 0 ? 'border-t border-[var(--folio-rule)] pt-2' : ''}>
              {slot.meta?.secondaryGroupCollapsible && !hasSelectedSecondary ? (
                <button
                  type="button"
                  onClick={() => setShowSecondaryLanguages((v) => !v)}
                  className="font-folio-mono inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)] transition-colors hover:text-[var(--folio-ink)]"
                >
                  {secondaryVisible ? (
                    <ChevronDown className="h-3 w-3" />
                  ) : (
                    <ChevronRight className="h-3 w-3" />
                  )}
                  <span>
                    {secondaryLabel} Languages (DM Permission)
                  </span>
                </button>
              ) : (
                <div className="font-folio-mono mb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                  {secondaryLabel}
                </div>
              )}

              {secondaryVisible && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {secondaryOptions.map(renderChip)}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // 4. Compact Chip Picker for Skills, Expertise, Species Ability Bonuses
  return (
    <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-3.5">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold text-[var(--folio-ink)]">{slot.title}</h4>
          <p className="text-[11px] italic text-[var(--folio-ink-muted)]">{slot.sourceLabel}</p>
        </div>
        <span
          className={`font-folio-mono rounded-[2px] border px-1.5 py-0.5 text-[11px] ${
            isComplete
              ? 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)]'
              : 'border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] font-semibold text-[var(--folio-accent)]'
          }`}
        >
          {validSelectedCount}/{slot.maxSelections}
        </span>
      </div>

      {slot.options.length === 0 ? (
        <p className="text-[11px] italic text-[var(--folio-ink-muted)]">
          {slot.meta?.reminderNote ??
            (slot.kind === 'expertise'
              ? 'Select skill proficiencies first to unlock Expertise.'
              : 'No options available for this ruleset.')}
        </p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {slot.options.map((opt) => {
            const selected = selectedIds.includes(opt.id);
            const maxedOut = !selected && validSelectedCount >= slot.maxSelections;
            const disabled = !selected && Boolean(opt.disabled || maxedOut);

            return (
              <button
                key={opt.id}
                type="button"
                disabled={disabled}
                title={opt.disabledReason}
                onClick={() => onToggleSelection(slot.id, opt.id, slot.maxSelections)}
                className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2 py-1 text-xs font-medium transition-colors ${
                  selected
                    ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                    : opt.disabled
                      ? 'cursor-not-allowed border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-faint)] line-through opacity-50'
                      : maxedOut
                        ? 'cursor-not-allowed border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-faint)] opacity-55'
                        : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink)] hover:border-[var(--folio-rule-strong)]'
                }`}
              >
                {selected && <Check className="h-3 w-3" />}
                <span>{opt.label}</span>
                {opt.subtitle && (
                  <span
                    className={`font-folio-mono text-[10px] ${
                      selected ? 'opacity-75' : 'text-[var(--folio-ink-muted)]'
                    }`}
                  >
                    {opt.subtitle}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
});
