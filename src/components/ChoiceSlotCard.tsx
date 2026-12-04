import { useState } from 'react';
import { Check, Search } from 'lucide-react';
import type { AbilityKey, CompendiumFeat } from '../types/compendium';
import type {
  AsiChoiceValue,
  BackgroundAbilityBonusChoice,
  CharacterState,
  ChoiceSlot,
} from '../types/character';
import { ABILITY_LABELS, ABILITY_ORDER, ABILITY_SHORT } from '../engine/constants';

interface ChoiceSlotCardProps {
  slot: ChoiceSlot;
  state: CharacterState;
  feats: CompendiumFeat[];
  onToggleSelection: (slotId: string, optionId: string, maxSelections: number) => void;
  onUpdateAsi: (slotId: string, value: AsiChoiceValue) => void;
  onUpdateBackgroundAbility: (value: BackgroundAbilityBonusChoice) => void;
}

export function ChoiceSlotCard({
  slot,
  state,
  feats,
  onToggleSelection,
  onUpdateAsi,
  onUpdateBackgroundAbility,
}: ChoiceSlotCardProps) {
  const [search, setSearch] = useState('');

  // 1. Specialized Renderer: 2024 Background Ability Score Bonuses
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
      <div className="rounded-xl border border-stone-800 bg-stone-900/70 p-3.5">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-stone-100">{slot.title}</h4>
            <p className="text-xs text-stone-400">{slot.sourceLabel}</p>
          </div>
          <div className="flex rounded-lg border border-stone-700 bg-stone-950 p-0.5 text-xs">
            <button
              type="button"
              onClick={() =>
                onUpdateBackgroundAbility({
                  mode: '+2/+1',
                  plusTwo: current.plusTwo ?? allowed[0],
                  plusOne: current.plusOne ?? allowed[1],
                })
              }
              className={`rounded-md px-2 py-1 font-medium transition ${
                current.mode === '+2/+1'
                  ? 'bg-amber-500 text-stone-950'
                  : 'text-stone-400 hover:text-stone-200'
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
              className={`rounded-md px-2 py-1 font-medium transition ${
                current.mode === '+1/+1/+1'
                  ? 'bg-amber-500 text-stone-950'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              +1 / +1 / +1
            </button>
          </div>
        </div>

        {current.mode === '+2/+1' ? (
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-stone-400">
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
                className="w-full rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-sm text-stone-100 outline-none focus:border-amber-500"
              >
                {allowed.map((ab) => (
                  <option key={ab} value={ab}>
                    {ABILITY_LABELS[ab]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-stone-400">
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
                className="w-full rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-sm text-stone-100 outline-none focus:border-amber-500"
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
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    active
                      ? 'border-amber-500/70 bg-amber-500/20 text-amber-300'
                      : 'border-stone-700 bg-stone-950 text-stone-300 hover:border-stone-500'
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

  // 2. Specialized Renderer: ASI / Feat Choice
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
      const next = Math.max(0, Math.min(2, prev + delta));
      const nextTotal = spentPoints - prev + next;
      if (nextTotal > 2) return;
      onUpdateAsi(slot.id, {
        mode: 'asi',
        asiIncreases: { ...(asiVal.asiIncreases ?? {}), [ab]: next },
      });
    };

    const filteredFeats = search.trim()
      ? slot.options.filter((o) =>
          o.label.toLowerCase().includes(search.trim().toLowerCase())
        )
      : slot.options;

    return (
      <div className="rounded-xl border border-stone-800 bg-stone-900/70 p-3.5">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-stone-100">{slot.title}</h4>
            <p className="text-xs text-stone-400">{slot.sourceLabel}</p>
          </div>
          <div className="flex rounded-lg border border-stone-700 bg-stone-950 p-0.5 text-xs">
            <button
              type="button"
              onClick={() =>
                onUpdateAsi(slot.id, {
                  mode: 'asi',
                  asiIncreases: asiVal.asiIncreases ?? {},
                })
              }
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                asiVal.mode === 'asi'
                  ? 'bg-amber-500 text-stone-950'
                  : 'text-stone-400 hover:text-stone-200'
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
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                asiVal.mode === 'feat'
                  ? 'bg-amber-500 text-stone-950'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              Feat
            </button>
          </div>
        </div>

        {asiVal.mode === 'asi' ? (
          <div>
            <div className="mb-2 flex items-center justify-between text-xs text-stone-400">
              <span>Distribute +2 points (one +2 or two +1s)</span>
              <span
                className={`font-mono font-semibold ${
                  spentPoints === 2 ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {spentPoints} / 2
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {ABILITY_ORDER.map((ab) => {
                const val = asiVal.asiIncreases?.[ab] ?? 0;
                return (
                  <div
                    key={ab}
                    className={`flex items-center justify-between rounded-lg border px-2 py-1.5 text-xs ${
                      val > 0
                        ? 'border-amber-500/60 bg-amber-500/10 text-amber-200'
                        : 'border-stone-800 bg-stone-950 text-stone-300'
                    }`}
                  >
                    <span className="font-semibold">{ABILITY_SHORT[ab]}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={val <= 0}
                        onClick={() => adjustAsi(ab, -1)}
                        className="h-5 w-5 rounded bg-stone-800 text-stone-200 hover:bg-stone-700 disabled:opacity-30"
                      >
                        -
                      </button>
                      <span className="w-4 text-center font-mono">+{val}</span>
                      <button
                        type="button"
                        disabled={val >= 2 || spentPoints >= 2}
                        onClick={() => adjustAsi(ab, 1)}
                        className="h-5 w-5 rounded bg-stone-800 text-stone-200 hover:bg-stone-700 disabled:opacity-30"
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
          <div className="space-y-2.5">
            {slot.options.length > 10 && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-stone-500" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter feats..."
                  className="w-full rounded-lg border border-stone-700 bg-stone-950 py-1.5 pl-8 pr-3 text-xs text-stone-100 outline-none focus:border-amber-500"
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
              className="w-full rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-2 text-sm text-stone-100 outline-none focus:border-amber-500"
            >
              <option value="">-- Choose a Feat --</option>
              {filteredFeats.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label} {opt.subtitle ? `(${opt.subtitle})` : ''}
                </option>
              ))}
            </select>

            {chooseBonusSpec && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-stone-800 bg-stone-950/70 px-3 py-2">
                <span className="text-xs text-stone-300">
                  Feat +{chooseBonusSpec.amount} Ability Bonus:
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
                  className="rounded border border-stone-700 bg-stone-900 px-2 py-1 text-xs text-stone-100"
                >
                  {chooseBonusSpec.from.map((ab) => (
                    <option key={ab} value={ab}>
                      {ABILITY_LABELS[ab]}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {selectedFeat && (
              <p className="rounded-lg border border-stone-800 bg-stone-950/60 p-2.5 text-xs leading-relaxed text-stone-300">
                {selectedFeat.description}
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  // 3. Generic Multi-Select / Single-Select Slot (Skills, Expertise, Fighting Styles, Spells, Optional Features)
  const selectedIds = state.choices.selections[slot.id] ?? [];
  const validSelectedCount = selectedIds.filter((id) =>
    slot.options.some((o) => o.id === id && !o.disabled)
  ).length;
  const isComplete = validSelectedCount >= slot.maxSelections;
  const showSearch = slot.options.length > 12;

  const visibleOptions = search.trim()
    ? slot.options.filter(
        (o) =>
          o.label.toLowerCase().includes(search.trim().toLowerCase()) ||
          (o.subtitle && o.subtitle.toLowerCase().includes(search.trim().toLowerCase()))
      )
    : slot.options;

  return (
    <div className="rounded-xl border border-stone-800 bg-stone-900/70 p-3.5">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-stone-100">{slot.title}</h4>
          <p className="text-xs text-stone-400">{slot.sourceLabel}</p>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 font-mono text-xs font-semibold ${
            isComplete
              ? 'bg-emerald-950/80 text-emerald-300'
              : 'bg-amber-950/80 text-amber-300'
          }`}
        >
          {validSelectedCount} / {slot.maxSelections}
        </span>
      </div>

      {showSearch && (
        <div className="relative mb-2.5">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-stone-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Filter ${slot.kind}...`}
            className="w-full rounded-lg border border-stone-700 bg-stone-950 py-1.5 pl-8 pr-3 text-xs text-stone-100 outline-none focus:border-amber-500"
          />
        </div>
      )}

      {slot.options.length === 0 ? (
        <p className="text-xs italic text-stone-500">
          {slot.kind === 'expertise'
            ? 'Select skill proficiencies first to unlock Expertise options.'
            : 'No matching options found in compendium for this ruleset.'}
        </p>
      ) : slot.kind === 'skill' || slot.kind === 'expertise' ? (
        <div className="flex flex-wrap gap-1.5">
          {visibleOptions.map((opt) => {
            const selected = selectedIds.includes(opt.id);
            const maxedOut = !selected && validSelectedCount >= slot.maxSelections;
            const disabled = Boolean(opt.disabled || maxedOut);

            return (
              <button
                key={opt.id}
                type="button"
                disabled={disabled}
                title={opt.disabledReason}
                onClick={() => onToggleSelection(slot.id, opt.id, slot.maxSelections)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  selected
                    ? 'border-amber-500/80 bg-amber-500/20 text-amber-200'
                    : opt.disabled
                      ? 'cursor-not-allowed border-stone-800 bg-stone-950/40 text-stone-500 line-through'
                      : maxedOut
                        ? 'cursor-not-allowed border-stone-800 bg-stone-950/60 text-stone-500'
                        : 'border-stone-700 bg-stone-950 text-stone-200 hover:border-stone-500'
                }`}
              >
                {selected && <Check className="h-3 w-3 text-amber-400" />}
                <span>{opt.label}</span>
                {opt.subtitle && (
                  <span className="text-[10px] text-stone-400">{opt.subtitle}</span>
                )}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
          {visibleOptions.map((opt) => {
            const selected = selectedIds.includes(opt.id);
            const maxedOut =
              slot.maxSelections > 1 && !selected && validSelectedCount >= slot.maxSelections;

            return (
              <button
                key={opt.id}
                type="button"
                disabled={maxedOut}
                onClick={() => onToggleSelection(slot.id, opt.id, slot.maxSelections)}
                className={`w-full rounded-lg border p-2.5 text-left transition ${
                  selected
                    ? 'border-amber-500/80 bg-amber-500/15'
                    : maxedOut
                      ? 'cursor-not-allowed border-stone-800/80 bg-stone-950/40 opacity-50'
                      : 'border-stone-800 bg-stone-950/80 hover:border-stone-600'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-stone-100">{opt.label}</span>
                  <div className="flex items-center gap-1.5">
                    {opt.subtitle && (
                      <span className="text-[11px] text-stone-400">{opt.subtitle}</span>
                    )}
                    {selected && <Check className="h-3.5 w-3.5 text-amber-400" />}
                  </div>
                </div>
                {opt.description && (
                  <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-stone-400">
                    {opt.description}
                  </p>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
