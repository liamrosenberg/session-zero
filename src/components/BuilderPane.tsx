import { Shield, Sliders, Sparkles, Swords } from 'lucide-react';
import type { AbilityKey, CompendiumData, Ruleset } from '../types/compendium';
import type {
  ArmorPresetId,
  AsiChoiceValue,
  BackgroundAbilityBonusChoice,
  CharacterSheet,
  CharacterState,
} from '../types/character';
import {
  ABILITY_ORDER,
  ABILITY_SHORT,
  ARMOR_PRESETS,
  formatSigned,
} from '../engine/constants';
import { ChoiceSlotCard } from './ChoiceSlotCard';

interface BuilderPaneProps {
  state: CharacterState;
  sheet: CharacterSheet;
  compendium: CompendiumData;
  onChangeRuleset: (ruleset: Ruleset) => void;
  onPatchState: (patch: Partial<CharacterState>) => void;
  onChangeClass: (classId: string) => void;
  onChangeBackground: (backgroundId: string | null) => void;
  onChangeAbility: (ability: AbilityKey, value: number) => void;
  onApplyStandardArray: () => void;
  onToggleSelection: (slotId: string, optionId: string, maxSelections: number) => void;
  onUpdateAsi: (slotId: string, value: AsiChoiceValue) => void;
  onUpdateBackgroundAbility: (value: BackgroundAbilityBonusChoice) => void;
}

export function BuilderPane({
  state,
  sheet,
  compendium,
  onChangeRuleset,
  onPatchState,
  onChangeClass,
  onChangeBackground,
  onChangeAbility,
  onApplyStandardArray,
  onToggleSelection,
  onUpdateAsi,
  onUpdateBackgroundAbility,
}: BuilderPaneProps) {
  const editionClasses = compendium.classes.filter((c) => c.edition === state.ruleset);
  const editionBackgrounds = compendium.backgrounds.filter((b) => b.edition === state.ruleset);
  const editionFeats = compendium.feats.filter((f) => f.edition === state.ruleset);

  const activeClass =
    editionClasses.find((c) => c.id === sheet.state.classId) ?? editionClasses[0];
  const activeBackground = editionBackgrounds.find((b) => b.id === sheet.state.backgroundId);
  const subclassUnlocked = activeClass ? sheet.state.level >= activeClass.subclassLevel : false;

  return (
    <section className="space-y-4">
      {/* Core Identity & Ruleset Card */}
      <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
        <div className="mb-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-amber-400" />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-stone-200">
              Core Character Inputs
            </h2>
          </div>

          {/* 2014 vs 2024 Ruleset Toggle */}
          <div className="inline-flex rounded-lg border border-stone-700 bg-stone-950 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => onChangeRuleset('2014')}
              className={`rounded-md px-2.5 py-1 font-semibold transition ${
                state.ruleset === '2014'
                  ? 'bg-amber-500 text-stone-950'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              2014 (PHB)
            </button>
            <button
              type="button"
              onClick={() => onChangeRuleset('2024')}
              className={`rounded-md px-2.5 py-1 font-semibold transition ${
                state.ruleset === '2024'
                  ? 'bg-amber-500 text-stone-950'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              2024 (XPHB)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {/* Character Name */}
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-stone-400">
              Character Name
            </label>
            <input
              type="text"
              value={state.name}
              onChange={(e) => onPatchState({ name: e.target.value })}
              placeholder="Enter character name..."
              className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2 text-sm text-stone-100 outline-none focus:border-amber-500"
            />
          </div>

          {/* Class */}
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-400">Class</label>
            <select
              value={sheet.state.classId}
              onChange={(e) => onChangeClass(e.target.value)}
              className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2 text-sm text-stone-100 outline-none focus:border-amber-500"
            >
              {editionClasses.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name} (d{cls.hitDie} · {cls.source})
                </option>
              ))}
            </select>
          </div>

          {/* Level */}
          <div>
            <div className="mb-1 flex items-center justify-between text-xs font-medium text-stone-400">
              <label htmlFor="level-range">Level</label>
              <span className="font-mono font-bold text-amber-400">Lv {state.level}</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                id="level-range"
                type="range"
                min={1}
                max={20}
                value={state.level}
                onChange={(e) => onPatchState({ level: Number(e.target.value) })}
                className="h-2 flex-1 cursor-pointer accent-amber-500"
              />
              <input
                type="number"
                min={1}
                max={20}
                value={state.level}
                onChange={(e) =>
                  onPatchState({
                    level: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                  })
                }
                className="w-14 rounded-lg border border-stone-700 bg-stone-950 px-2 py-1.5 text-center font-mono text-sm text-stone-100 outline-none focus:border-amber-500"
              />
            </div>
          </div>

          {/* Subclass */}
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-400">
              {activeClass?.subclassTitle ?? 'Subclass'}
            </label>
            <select
              disabled={!subclassUnlocked}
              value={sheet.state.subclassId ?? ''}
              onChange={(e) => onPatchState({ subclassId: e.target.value || null })}
              className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2 text-sm text-stone-100 outline-none focus:border-amber-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <option value="">
                {subclassUnlocked
                  ? '-- Select Subclass --'
                  : `Unlocks at Level ${activeClass?.subclassLevel ?? 3}`}
              </option>
              {(activeClass?.subclasses ?? []).map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.name} ({sc.source})
                </option>
              ))}
            </select>
          </div>

          {/* Background */}
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-400">Background</label>
            <select
              value={sheet.state.backgroundId ?? ''}
              onChange={(e) => onChangeBackground(e.target.value || null)}
              className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2 text-sm text-stone-100 outline-none focus:border-amber-500"
            >
              <option value="">-- No Background --</option>
              {editionBackgrounds.map((bg) => (
                <option key={bg.id} value={bg.id}>
                  {bg.name} ({bg.source})
                </option>
              ))}
            </select>
          </div>
        </div>

        {activeBackground && (
          <div className="mt-3 rounded-lg border border-stone-800 bg-stone-950/70 px-3 py-2 text-xs text-stone-300">
            <span className="font-semibold text-stone-100">{activeBackground.name}:</span>{' '}
            Grants{' '}
            <span className="text-amber-300">
              {activeBackground.skillProficiencies
                .map((s) => s.replace(/_/g, ' '))
                .join(', ') || 'no fixed skills'}
            </span>
            {activeBackground.originFeat && state.ruleset === '2024' && (
              <>
                {' '}
                + Origin Feat{' '}
                <span className="font-semibold text-emerald-300">
                  {activeBackground.originFeat}
                </span>
              </>
            )}
            .
          </div>
        )}
      </div>

      {/* Base Ability Scores */}
      <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Swords className="h-4 w-4 text-amber-400" />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-stone-200">
              Base Ability Scores
            </h2>
          </div>
          <button
            type="button"
            onClick={onApplyStandardArray}
            className="rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1 text-xs font-medium text-stone-300 transition hover:border-amber-500/60 hover:text-amber-300"
          >
            Standard Array
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
          {ABILITY_ORDER.map((ab) => {
            const computed = sheet.abilities[ab];
            return (
              <div
                key={ab}
                className="flex flex-col items-center rounded-xl border border-stone-800 bg-stone-950/90 p-2"
              >
                <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  {ABILITY_SHORT[ab]}
                </span>
                <input
                  type="number"
                  min={3}
                  max={20}
                  value={state.baseAbilities[ab]}
                  onChange={(e) =>
                    onChangeAbility(
                      ab,
                      Math.max(1, Math.min(20, Number(e.target.value) || 10))
                    )
                  }
                  className="mt-1 w-14 rounded-md border border-stone-700 bg-stone-900 py-1 text-center font-mono text-base font-bold text-stone-100 outline-none focus:border-amber-500"
                />
                <div className="mt-1 text-center font-mono text-[11px]">
                  {computed.bonus > 0 ? (
                    <span className="text-emerald-400">
                      +{computed.bonus} → {computed.total}
                    </span>
                  ) : (
                    <span className="text-stone-500">Total {computed.total}</span>
                  )}
                </div>
                <span className="font-mono text-xs font-semibold text-amber-400">
                  {formatSigned(computed.modifier)}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Equipment & HP Rules */}
      <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
        <div className="mb-3 flex items-center gap-2">
          <Shield className="h-4 w-4 text-amber-400" />
          <h2 className="text-sm font-semibold uppercase tracking-wider text-stone-200">
            Armor &amp; Hit Points
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-400">Equipped Armor</label>
            <select
              value={state.armorId}
              onChange={(e) => onPatchState({ armorId: e.target.value as ArmorPresetId })}
              className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2 text-sm text-stone-100 outline-none focus:border-amber-500"
            >
              {ARMOR_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => onPatchState({ hasShield: !state.hasShield })}
              className={`flex h-[38px] flex-1 items-center justify-center gap-2 rounded-lg border text-xs font-semibold transition ${
                state.hasShield
                  ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                  : 'border-stone-700 bg-stone-950 text-stone-400 hover:border-stone-500'
              }`}
            >
              <Shield className="h-3.5 w-3.5" />
              Shield (+2 AC)
            </button>

            <div className="flex h-[38px] rounded-lg border border-stone-700 bg-stone-950 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => onPatchState({ hpMethod: 'average' })}
                className={`rounded-md px-2.5 font-medium transition ${
                  state.hpMethod === 'average'
                    ? 'bg-stone-700 text-stone-100'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                Avg HP
              </button>
              <button
                type="button"
                onClick={() => onPatchState({ hpMethod: 'max' })}
                className={`rounded-md px-2.5 font-medium transition ${
                  state.hpMethod === 'max'
                    ? 'bg-stone-700 text-stone-100'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                Max HP
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Dynamically Unlocked Choice Slots */}
      <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-400" />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-stone-200">
              Unlocked Choice Slots
            </h2>
          </div>
          <span className="rounded-full bg-stone-800 px-2 py-0.5 font-mono text-xs text-stone-300">
            {sheet.choiceSlots.length} active
          </span>
        </div>

        <div className="space-y-3">
          {sheet.choiceSlots.map((slot) => (
            <ChoiceSlotCard
              key={slot.id}
              slot={slot}
              state={state}
              feats={editionFeats}
              onToggleSelection={onToggleSelection}
              onUpdateAsi={onUpdateAsi}
              onUpdateBackgroundAbility={onUpdateBackgroundAbility}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
