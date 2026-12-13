import { Suspense, lazy, memo, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  BookOpen,
  Dices,
  Download,
  Eye,
  Moon,
  Printer,
  RotateCcw,
  Shield,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import type {
  CharacterSheet,
  SubclassTrackerState,
  WildShapeKnownForm,
  WildShapeLimits2024,
} from '../../types/character';
import type { MonsterStatBlock } from '../../types/monster';
import {
  ABILITY_ORDER,
  ABILITY_SHORT,
  CONDITION_MAP,
  STANDARD_CONDITIONS,
  formatSigned,
  getConditionSummary,
  getExhaustionSummary,
} from '../../engine/constants';
import type { ConcentrationPromptState } from '../../App';
import { CharacterEditorsPopover } from '../CharacterEditorsPopover';
import { DefensesStrip } from './DefensesStrip';

const ArcaneWardHudStrip = lazy(() =>
  import('../SubclassTrackers').then((m) => ({ default: m.ArcaneWardHudStrip }))
);
const MonsterStatBlockPanel = lazy(() =>
  import('../MonsterStatBlockPanel').then((m) => ({ default: m.MonsterStatBlockPanel }))
);

const HEADER_ACTION_BTN_BASE =
  'inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium leading-none whitespace-nowrap transition';
const HEADER_ACTION_ICON = 'h-3.5 w-3.5 shrink-0';

interface SheetVitalsHeaderProps {
  sheet: CharacterSheet;
  isPlayMode: boolean;
  readOnly: boolean;
  speciesDisplay: string | null;
  concentrationPrompt: ConcentrationPromptState | null;
  canManageEditors: boolean;
  isOwner: boolean;
  isSharedEditor: boolean;
  suggestedEditorPlayers: string[];
  isShareBusy: boolean;
  activeWildShapeForm: WildShapeKnownForm | null;
  activeWildShapeAc: { ac: number; raisedByMoon: boolean } | null;
  activeWildShapeBlock: MonsterStatBlock | null;
  activeWildShapeLoading: boolean;
  activeWildShapeError: string | null;
  wildShapeLimits: WildShapeLimits2024;
  onRevertWildShape?: () => void;
  onUpdateCharacterEditors?: (editors: string[]) => Promise<boolean>;
  onRequestCharacterTransfer?: (toUsername: string) => Promise<boolean>;
  onCancelCharacterTransfer?: () => Promise<boolean>;
  onExportCharacter?: () => void;
  onPrintSheet?: () => void;
  onOpenLevelUp?: () => void;
  onToggleHeroicInspiration: () => void;
  onOpenShortRest: () => void;
  onLongRest: () => void;
  onSetCurrentHp: (hp: number) => void;
  onSetTempHp: (tempHp: number) => void;
  onApplyDamage: (amount: number) => void;
  onApplyHeal: (amount: number) => void;
  onDropConcentration: () => void;
  onDismissConcentrationPrompt: () => void;
  onToggleDeathSave: (kind: 'successes' | 'failures', index: number) => void;
  onResetDeathSaves: () => void;
  onSpendHitDie: (die: string, rolled: number) => void;
  onAdjustHitDie?: (die: string, delta: number) => void;
  onAddCondition: (condition: string) => void;
  onRemoveCondition: (condition: string) => void;
  onSetExhaustion: (level: number) => void;
  onPatchSubclassTrackers?: (patch: Partial<SubclassTrackerState>) => void;
}

export const SheetVitalsHeader = memo(function SheetVitalsHeader({
  sheet,
  isPlayMode,
  readOnly,
  speciesDisplay,
  concentrationPrompt,
  canManageEditors,
  isOwner,
  isSharedEditor,
  suggestedEditorPlayers,
  isShareBusy,
  activeWildShapeForm,
  activeWildShapeAc,
  activeWildShapeBlock,
  activeWildShapeLoading,
  activeWildShapeError,
  wildShapeLimits,
  onRevertWildShape,
  onUpdateCharacterEditors,
  onRequestCharacterTransfer,
  onCancelCharacterTransfer,
  onExportCharacter,
  onPrintSheet,
  onOpenLevelUp,
  onToggleHeroicInspiration,
  onOpenShortRest,
  onLongRest,
  onSetCurrentHp,
  onSetTempHp,
  onApplyDamage,
  onApplyHeal,
  onDropConcentration,
  onDismissConcentrationPrompt,
  onToggleDeathSave,
  onResetDeathSaves,
  onSpendHitDie,
  onAdjustHitDie,
  onAddCondition,
  onRemoveCondition,
  onSetExhaustion,
  onPatchSubclassTrackers,
}: SheetVitalsHeaderProps) {
  // Colocated ephemeral vitals inputs so typing never re-renders Combat/Spells/Features
  const [hpDeltaInput, setHpDeltaInput] = useState('5');
  const [currentHpDraft, setCurrentHpDraft] = useState(() => String(sheet.currentHp));
  const [currentHpFocused, setCurrentHpFocused] = useState(false);
  const [tempHpDraft, setTempHpDraft] = useState(() => String(sheet.tempHp));
  const [tempHpFocused, setTempHpFocused] = useState(false);
  const [selectedConditionInfo, setSelectedConditionInfo] = useState<string | null>(null);
  const [showSpendHitDie, setShowSpendHitDie] = useState(false);
  const [selectedHitDie, setSelectedHitDie] = useState<string>(
    sheet.hitDicePools[0]?.die ?? 'd8'
  );
  const [manualHitDieRoll, setManualHitDieRoll] = useState('');
  const [wildShapeBannerStatOpen, setWildShapeBannerStatOpen] = useState(false);

  useEffect(() => {
    if (!currentHpFocused) {
      setCurrentHpDraft(String(sheet.currentHp));
    }
  }, [sheet.currentHp, sheet.state.id, currentHpFocused]);

  useEffect(() => {
    if (!tempHpFocused) {
      setTempHpDraft(String(sheet.tempHp));
    }
  }, [sheet.tempHp, sheet.state.id, tempHpFocused]);

  useEffect(() => {
    if (!activeWildShapeForm) {
      setWildShapeBannerStatOpen(false);
    }
  }, [activeWildShapeForm]);

  const commitCurrentHpDraft = () => {
    const trimmed = currentHpDraft.trim();
    if (trimmed === '') {
      setCurrentHpDraft(String(sheet.currentHp));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setCurrentHpDraft(String(sheet.currentHp));
      return;
    }
    const clamped = Math.max(0, Math.min(sheet.maxHp, Math.floor(parsed)));
    setCurrentHpDraft(String(clamped));
    if (clamped !== sheet.currentHp) {
      onSetCurrentHp(clamped);
    }
  };

  const commitTempHpDraft = () => {
    const trimmed = tempHpDraft.trim();
    if (trimmed === '') {
      setTempHpDraft(String(sheet.tempHp));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setTempHpDraft(String(sheet.tempHp));
      return;
    }
    const clamped = Math.max(0, Math.floor(parsed));
    setTempHpDraft(String(clamped));
    if (clamped !== sheet.tempHp) {
      onSetTempHp(clamped);
    }
  };

  const extraSpeeds: string[] = [];
  if (sheet.speed.fly) extraSpeeds.push(`Fly ${sheet.speed.fly} ft`);
  if (sheet.speed.swim) extraSpeeds.push(`Swim ${sheet.speed.swim} ft`);
  if (sheet.speed.climb) extraSpeeds.push(`Climb ${sheet.speed.climb} ft`);

  const parsedDelta = Math.max(0, Math.floor(Number(hpDeltaInput) || 0));
  const isDying = sheet.currentHp === 0;
  const hasDeathSaveMarks =
    sheet.state.deathSaves.successes > 0 || sheet.state.deathSaves.failures > 0;
  const activePool =
    sheet.hitDicePools.find((p) => p.die === selectedHitDie) ?? sheet.hitDicePools[0] ?? null;
  const totalRemainingHitDice = sheet.hitDicePools.reduce((sum, p) => sum + p.remaining, 0);
  const availableConditions = STANDARD_CONDITIONS.filter(
    (c) => !sheet.state.conditions.includes(c.name)
  );

  return (
    <>
      {/* 2024 Druid Active Wild Shape Banner (Top of Play Mode) */}
      {isPlayMode && activeWildShapeForm && activeWildShapeAc && (
        <div className="rounded-xl border border-zinc-400/90 bg-zinc-900/80 p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-950">
                  Active Wild Shape
                </span>
                <span className="text-sm font-semibold text-zinc-50">
                  {activeWildShapeBlock?.name ?? activeWildShapeForm.name}
                </span>
                <span className="font-mono text-[10px] text-zinc-400">
                  CR {activeWildShapeBlock?.cr ?? activeWildShapeForm.cr}
                  {activeWildShapeBlock?.size
                    ? ` · ${activeWildShapeBlock.size}`
                    : activeWildShapeForm.size
                      ? ` · ${activeWildShapeForm.size}`
                      : ''}
                  {` · Up to ${wildShapeLimits.durationHours} hr`}
                </span>
                {wildShapeLimits.isCircleOfTheMoon && (
                  <span className="rounded border border-zinc-600 bg-zinc-950 px-1.5 py-0.2 font-mono text-[9px] text-zinc-200">
                    Circle of the Moon
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-300">
                <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                  <Shield className="h-3 w-3 text-zinc-400" />
                  AC <strong className="text-zinc-50">{activeWildShapeAc.ac}</strong>
                  {activeWildShapeAc.raisedByMoon && (
                    <span className="text-[10px] text-zinc-400">(13 + WIS floor)</span>
                  )}
                </span>
                <span className="text-[11px] text-zinc-400">
                  Speed{' '}
                  <strong className="font-medium text-zinc-200">
                    {activeWildShapeBlock?.speed ?? activeWildShapeForm.speed ?? '—'}
                  </strong>
                </span>
                {activeWildShapeBlock?.senses && (
                  <span className="text-[11px] text-zinc-400">
                    Senses{' '}
                    <strong className="font-medium text-zinc-200">
                      {activeWildShapeBlock.senses}
                    </strong>
                  </span>
                )}
              </div>

              <p className="text-[11px] text-zinc-400">
                You retain your{' '}
                <strong className="font-medium text-zinc-200">INT / WIS / CHA</strong> scores, your
                own <strong className="font-medium text-zinc-200">Hit Points</strong>, and your
                skill &amp; saving throw proficiencies.
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-1.5 print:hidden">
              <button
                type="button"
                onClick={() => setWildShapeBannerStatOpen((v) => !v)}
                className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white"
              >
                <BookOpen className="h-3 w-3" />
                {wildShapeBannerStatOpen ? 'Hide Stat Block' : 'Stat Block'}
              </button>
              {!readOnly && onRevertWildShape && (
                <button
                  type="button"
                  onClick={onRevertWildShape}
                  className="inline-flex items-center gap-1 rounded bg-zinc-100 px-2.5 py-1 text-[11px] font-medium text-zinc-950 transition hover:bg-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  Revert
                </button>
              )}
            </div>
          </div>

          {wildShapeBannerStatOpen && (
            <div className="mt-3 rounded-lg border border-zinc-800 bg-zinc-950 p-3">
              <Suspense
                fallback={
                  <div className="py-4 text-center text-xs text-zinc-500">
                    Loading stat block...
                  </div>
                }
              >
                <MonsterStatBlockPanel
                  embedded
                  showDmBadge={false}
                  combatantName={activeWildShapeBlock?.name ?? activeWildShapeForm.name}
                  monsterId={activeWildShapeForm.monsterId}
                  statBlock={activeWildShapeBlock}
                  isLoading={activeWildShapeLoading}
                  error={activeWildShapeError}
                />
              </Suspense>
            </div>
          )}
        </div>
      )}

      {/* Editorial Header + Rest Controls + Vitals + HP/Death Saves/Hit Dice/Conditions + Abilities */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-3.5 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 border-b border-zinc-800/80 pb-4 print:hidden">
          <div className="flex min-w-0 flex-col">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="min-w-0 break-words text-xl font-semibold tracking-tight text-zinc-50 sm:text-2xl">
                {sheet.state.name.trim() || 'Unnamed Adventurer'}
              </h2>
              <span className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-400">
                {sheet.state.ruleset}
              </span>
              {readOnly && (
                <span
                  title="Viewing another player's character sheet — controls are read-only"
                  className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-zinc-300"
                >
                  <Eye className="h-2.5 w-2.5 text-zinc-400" />
                  View Only
                </span>
              )}
              {isSharedEditor && (
                <span
                  title="Shared with you — you have edit access to this character sheet"
                  className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase text-zinc-300"
                >
                  Shared
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-zinc-400">
              {speciesDisplay ? `${speciesDisplay} · ` : ''}
              <span className="text-zinc-200">{sheet.classSummaryLabel}</span>
              {sheet.backgroundName ? ` · ${sheet.backgroundName}` : ''}
            </p>
          </div>

          {((canManageEditors && onUpdateCharacterEditors) ||
            onExportCharacter ||
            onPrintSheet ||
            (!readOnly && onOpenLevelUp && sheet.totalLevel < 20)) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {canManageEditors && onUpdateCharacterEditors && (
                <CharacterEditorsPopover
                  characterName={sheet.state.name.trim() || 'Character'}
                  ownerUsername={sheet.state.ownerUsername ?? null}
                  editors={sheet.state.editorUsernames ?? []}
                  suggestedPlayers={suggestedEditorPlayers}
                  isBusy={isShareBusy}
                  align="left"
                  triggerClassName={HEADER_ACTION_BTN_BASE}
                  iconClassName={HEADER_ACTION_ICON}
                  isOwner={isOwner}
                  pendingTransfer={sheet.state.pendingTransfer ?? null}
                  onUpdateEditors={onUpdateCharacterEditors}
                  onRequestTransfer={onRequestCharacterTransfer}
                  onCancelTransfer={onCancelCharacterTransfer}
                />
              )}
              {onExportCharacter && (
                <button
                  type="button"
                  onClick={onExportCharacter}
                  title="Export character as JSON"
                  className={`${HEADER_ACTION_BTN_BASE} border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600 hover:text-zinc-100`}
                >
                  <Download className={HEADER_ACTION_ICON} />
                  <span>Export</span>
                </button>
              )}
              {onPrintSheet && (
                <button
                  type="button"
                  onClick={onPrintSheet}
                  title="Print or save character sheet as PDF"
                  className={`${HEADER_ACTION_BTN_BASE} border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600 hover:text-zinc-100 print:hidden`}
                >
                  <Printer className={HEADER_ACTION_ICON} />
                  <span>Print / PDF</span>
                </button>
              )}
              {!readOnly && onOpenLevelUp && sheet.totalLevel < 20 && (
                <button
                  type="button"
                  onClick={onOpenLevelUp}
                  title="Guided Level-Up Wizard"
                  className={`${HEADER_ACTION_BTN_BASE} border-zinc-600 bg-zinc-900 text-zinc-100 hover:border-zinc-400 hover:bg-zinc-800 print:hidden`}
                >
                  <ArrowUpCircle className={HEADER_ACTION_ICON} />
                  <span>Level Up</span>
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={readOnly}
                onClick={() => !readOnly && onToggleHeroicInspiration()}
                title={
                  readOnly
                    ? sheet.state.heroicInspiration
                      ? 'Heroic Inspiration active (View only)'
                      : 'Heroic Inspiration inactive (View only)'
                    : 'Toggle Heroic Inspiration (reroll any die / gain Advantage)'
                }
                className={`${HEADER_ACTION_BTN_BASE} ${
                  sheet.state.heroicInspiration
                    ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                    : readOnly
                      ? 'border-zinc-800 bg-zinc-950 text-zinc-500 opacity-60'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                } ${readOnly ? 'cursor-default' : ''}`}
              >
                <Sparkles className={HEADER_ACTION_ICON} />
                <span>Heroic Inspiration</span>
              </button>
              <button
                type="button"
                disabled={readOnly}
                onClick={onOpenShortRest}
                title={
                  readOnly
                    ? 'View only'
                    : 'Spend Hit Dice to heal and restore Pact Magic & short-rest resources'
                }
                className={`${HEADER_ACTION_BTN_BASE} border-zinc-800 bg-zinc-950 ${
                  readOnly
                    ? 'cursor-not-allowed text-zinc-500 opacity-40'
                    : 'text-zinc-300 hover:border-zinc-600 hover:text-zinc-100'
                }`}
              >
                <Sun className={HEADER_ACTION_ICON} />
                <span>Short Rest</span>
              </button>
              <button
                type="button"
                disabled={readOnly}
                onClick={() => !readOnly && onLongRest()}
                title={
                  readOnly
                    ? 'View only'
                    : 'Restore HP, spell slots, Mystic Arcanum, class/custom resources, Death Saves, and Hit Dice'
                }
                className={`${HEADER_ACTION_BTN_BASE} border-zinc-800 bg-zinc-950 ${
                  readOnly
                    ? 'cursor-not-allowed text-zinc-500 opacity-40'
                    : 'text-zinc-300 hover:border-zinc-600 hover:text-zinc-100'
                }`}
              >
                <Moon className={HEADER_ACTION_ICON} />
                <span>Long Rest</span>
              </button>
            </div>

            <div className="hidden h-7 w-px bg-zinc-800 sm:block" />

            <div className="flex items-center gap-4">
              <div className="text-right">
                <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
                  Level
                </div>
                <div className="font-mono text-lg font-semibold text-zinc-100 tabular-nums">
                  {sheet.totalLevel}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
                  Prof
                </div>
                <div className="font-mono text-lg font-semibold text-zinc-100 tabular-nums">
                  {formatSigned(sheet.proficiencyBonus)}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Combat Vitals Strip */}
        <div className="print-avoid-break print-grid-frame mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-zinc-800/90 bg-zinc-800/80 sm:grid-cols-5 print:mt-0 print:grid-cols-5">
          <div title={sheet.acFormula} className="bg-zinc-950 p-3">
            <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
              <span>Armor Class</span>
              {sheet.armorProficiencyWarning && (
                <AlertTriangle className="h-3 w-3 text-zinc-200" />
              )}
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold text-zinc-50 tabular-nums">
              {sheet.armorClass}
            </div>
            <div className="mt-0.5 truncate text-[10px] text-zinc-500">{sheet.acFormula}</div>
          </div>

          <div title={sheet.hpBreakdown.join('\n')} className="bg-zinc-950 p-3">
            <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
              Hit Points
            </div>
            <div className="mt-1 flex items-baseline gap-1 font-mono tabular-nums">
              <span className="text-2xl font-semibold text-zinc-50">{sheet.currentHp}</span>
              <span className="text-xs text-zinc-500">/ {sheet.maxHp}</span>
              {sheet.tempHp > 0 && (
                <span className="ml-1 text-xs font-medium text-zinc-300">+{sheet.tempHp}</span>
              )}
            </div>
            <div className="mt-0.5 truncate font-mono text-[10px] text-zinc-500">
              HD {sheet.hitDicePools.map((p) => `${p.remaining}/${p.total}${p.die}`).join(' · ')}
            </div>
          </div>

          <div title={sheet.initiativeBreakdown.join(' + ')} className="bg-zinc-950 p-3">
            <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
              <span>Initiative</span>
              <div className="flex items-center gap-1">
                {sheet.subclassMeta.initiativeAdvantageSources &&
                  sheet.subclassMeta.initiativeAdvantageSources.length > 0 && (
                    <span
                      title={`Advantage (${sheet.subclassMeta.initiativeAdvantageSources.join(', ')})`}
                      className="rounded border border-zinc-400 bg-zinc-800 px-1 font-mono text-[8px] text-zinc-100"
                    >
                      Adv
                    </span>
                  )}
                {sheet.subclassMeta.initiativeDisadvantageSources &&
                  sheet.subclassMeta.initiativeDisadvantageSources.length > 0 && (
                    <span
                      title={`Disadvantage (${sheet.subclassMeta.initiativeDisadvantageSources.join(', ')})`}
                      className="rounded border border-zinc-600 bg-zinc-900 px-1 font-mono text-[8px] text-zinc-200"
                    >
                      Disadv
                    </span>
                  )}
              </div>
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold text-zinc-50 tabular-nums">
              {formatSigned(sheet.initiative)}
            </div>
            <div className="mt-0.5 truncate text-[10px] text-zinc-500">
              {sheet.initiativeBreakdown.join(' ')}
            </div>
          </div>

          <div title={sheet.speedBreakdown.join(' · ')} className="bg-zinc-950 p-3">
            <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
              <span>Speed</span>
              {sheet.speedPenaltyNote && <AlertTriangle className="h-3 w-3 text-zinc-300" />}
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold text-zinc-50 tabular-nums">
              {sheet.speed.walk}
              <span className="ml-0.5 text-xs font-normal text-zinc-500">ft</span>
            </div>
            <div className="mt-0.5 truncate text-[10px] text-zinc-500">
              {sheet.speedPenaltyNote ??
                (sheet.subclassMeta.giant &&
                sheet.availableBuffs.some((b) => b.id === 'rage' && b.active)
                  ? `${sheet.subclassMeta.giant.rageSize} (Giant's Havoc)${
                      extraSpeeds.length > 0 ? ` · ${extraSpeeds.join(' · ')}` : ''
                    }`
                  : extraSpeeds.length > 0
                    ? extraSpeeds.join(' · ')
                    : sheet.species?.size ?? 'Medium')}
            </div>
          </div>

          <div
            title={sheet.senses.length > 0 ? sheet.senses.join(' · ') : 'Normal vision'}
            className="col-span-2 bg-zinc-950 p-3 sm:col-span-1 print:col-span-1"
          >
            <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
              Passive Perc.
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold text-zinc-50 tabular-nums">
              {sheet.passivePerception}
            </div>
            <div className="mt-0.5 truncate text-[10px] text-zinc-500">
              {sheet.senses.length > 0 ? sheet.senses.join(' · ') : 'No darkvision'}
            </div>
          </div>
        </div>

        {/* Live HP, Temp HP, Damage & Heal Control Bar */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-3 py-2 text-xs print:hidden">
          {readOnly ? (
            <>
              <div className="flex flex-wrap items-center gap-4 text-[11px] text-zinc-400">
                <span className="flex items-center gap-1.5">
                  <span>Current HP</span>
                  <span className="rounded border border-zinc-800 bg-zinc-900/70 px-2 py-0.5 font-mono text-xs font-medium text-zinc-100 tabular-nums">
                    {sheet.currentHp} / {sheet.maxHp}
                  </span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span>Temp HP</span>
                  <span className="rounded border border-zinc-800 bg-zinc-900/70 px-2 py-0.5 font-mono text-xs font-medium text-zinc-200 tabular-nums">
                    {sheet.tempHp}
                  </span>
                </span>
              </div>
              <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                View Only
              </span>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                  <span>Current</span>
                  <input
                    type="number"
                    min={0}
                    max={sheet.maxHp}
                    value={currentHpFocused ? currentHpDraft : String(sheet.currentHp)}
                    onFocus={() => {
                      setCurrentHpDraft(String(sheet.currentHp));
                      setCurrentHpFocused(true);
                    }}
                    onChange={(e) => setCurrentHpDraft(e.target.value)}
                    onBlur={() => {
                      setCurrentHpFocused(false);
                      commitCurrentHpDraft();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        commitCurrentHpDraft();
                        e.currentTarget.blur();
                      } else if (e.key === 'Escape') {
                        setCurrentHpDraft(String(sheet.currentHp));
                        e.currentTarget.blur();
                      }
                    }}
                    className="w-14 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-center font-mono text-xs text-zinc-100 outline-none focus:border-zinc-500"
                  />
                </label>

                <label className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                  <span>Temp</span>
                  <input
                    type="number"
                    min={0}
                    value={tempHpFocused ? tempHpDraft : String(sheet.tempHp)}
                    onFocus={() => {
                      setTempHpDraft(String(sheet.tempHp));
                      setTempHpFocused(true);
                    }}
                    onChange={(e) => setTempHpDraft(e.target.value)}
                    onBlur={() => {
                      setTempHpFocused(false);
                      commitTempHpDraft();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        commitTempHpDraft();
                        e.currentTarget.blur();
                      } else if (e.key === 'Escape') {
                        setTempHpDraft(String(sheet.tempHp));
                        e.currentTarget.blur();
                      }
                    }}
                    className="w-14 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-center font-mono text-xs text-zinc-100 outline-none focus:border-zinc-500"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  value={hpDeltaInput}
                  onChange={(e) => setHpDeltaInput(e.target.value)}
                  aria-label="Damage or Heal amount"
                  className="h-8 w-14 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-center font-mono text-xs text-zinc-100 outline-none focus:border-zinc-500 md:h-auto"
                />
                <button
                  type="button"
                  disabled={parsedDelta <= 0}
                  onClick={() => parsedDelta > 0 && onApplyDamage(parsedDelta)}
                  className="inline-flex h-8 items-center rounded border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 text-[11px] font-medium text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-800 disabled:opacity-40 md:h-auto md:px-2"
                >
                  Damage
                </button>
                <button
                  type="button"
                  disabled={parsedDelta <= 0}
                  onClick={() => parsedDelta > 0 && onApplyHeal(parsedDelta)}
                  className="inline-flex h-8 items-center rounded bg-zinc-100 px-2.5 py-0.5 text-[11px] font-medium text-zinc-950 transition hover:bg-white disabled:opacity-40 md:h-auto md:px-2"
                >
                  Heal
                </button>
              </div>
            </>
          )}
        </div>

        {/* Wizard School of Abjuration Arcane Ward HP Bar */}
        {sheet.subclassMeta.arcaneWard && (
          <Suspense fallback={null}>
            <ArcaneWardHudStrip
              sheet={sheet}
              readOnly={readOnly}
              onPatchSubclassTrackers={onPatchSubclassTrackers}
            />
          </Suspense>
        )}

        {/* Active Concentration Banner & Automatic Concentration Check Prompt */}
        {sheet.state.concentratingSpell && (
          <div className="mt-2 space-y-2 rounded-lg border border-zinc-600 bg-zinc-900/70 px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded border border-zinc-500 bg-zinc-950 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-zinc-200">
                  Concentrating
                </span>
                <span className="font-medium text-zinc-100">
                  {sheet.state.concentratingSpell}
                </span>
                <span className="font-mono text-[10px] text-zinc-400">
                  CON Save {formatSigned(sheet.concentrationMeta.conSaveBonus)}
                  {sheet.concentrationMeta.hasAdvantage
                    ? ` · Adv (${sheet.concentrationMeta.advantageSources.join(', ')})`
                    : sheet.concentrationMeta.hasDisadvantage
                      ? ` · Disadv (${sheet.concentrationMeta.disadvantageReason ?? 'CON Save'})`
                      : ''}
                  {sheet.concentrationMeta.bonusNotes.length > 0
                    ? ` · ${sheet.concentrationMeta.bonusNotes.join(' · ')}`
                    : ''}
                </span>
              </div>
              {!readOnly && (
                <button
                  type="button"
                  onClick={onDropConcentration}
                  className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-[10px] font-medium text-zinc-300 transition hover:border-zinc-500 hover:text-zinc-100"
                >
                  <X className="h-3 w-3" />
                  Drop
                </button>
              )}
            </div>

            {!readOnly && concentrationPrompt && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-400 bg-zinc-950 px-3 py-2">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-zinc-50">
                    <span>Concentration Check — DC {concentrationPrompt.dc}</span>
                    <span className="font-mono text-[10px] font-normal text-zinc-400">
                      ({concentrationPrompt.damage} dmg taken)
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-300">
                    Roll CON Save{' '}
                    <span className="font-mono font-semibold text-zinc-100">
                      {formatSigned(sheet.concentrationMeta.conSaveBonus)}
                    </span>
                    {sheet.concentrationMeta.hasAdvantage && (
                      <span className="ml-1.5 rounded border border-zinc-600 bg-zinc-900 px-1 py-0.2 font-mono text-[10px] text-zinc-100">
                        Advantage ({sheet.concentrationMeta.advantageSources.join(', ')})
                      </span>
                    )}
                    {sheet.concentrationMeta.hasDisadvantage && (
                      <span className="ml-1.5 rounded border border-zinc-600 bg-zinc-900 px-1 py-0.2 font-mono text-[10px] text-zinc-200">
                        Disadvantage ({sheet.concentrationMeta.disadvantageReason ?? 'CON Save'})
                      </span>
                    )}
                    {sheet.concentrationMeta.bonusNotes.length > 0 && (
                      <span className="ml-1.5 font-mono text-[10px] text-zinc-400">
                        · {sheet.concentrationMeta.bonusNotes.join(' · ')}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onDismissConcentrationPrompt}
                    className="rounded bg-zinc-100 px-2.5 py-1 text-[11px] font-medium text-zinc-950 transition hover:bg-white"
                  >
                    Passed
                  </button>
                  <button
                    type="button"
                    onClick={onDropConcentration}
                    className="rounded border border-zinc-600 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-zinc-400 hover:bg-zinc-800"
                  >
                    Failed — Drop Spell
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Death Saves + Hit Dice Row */}
        <div
          className={`mt-2 grid grid-cols-1 gap-2 print:grid-cols-2 ${
            !isPlayMode || isDying || hasDeathSaveMarks ? 'sm:grid-cols-2' : ''
          }`}
        >
          <div
            className={`${
              !isPlayMode || isDying || hasDeathSaveMarks ? 'flex' : 'hidden print:flex'
            } flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-[11px] transition ${
              isDying
                ? 'border-zinc-400 bg-zinc-900 text-zinc-100'
                : 'border-zinc-800/80 bg-zinc-950/60 text-zinc-400'
            }`}
          >
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="font-medium uppercase tracking-wider text-[10px] text-zinc-500">
                  Death Saves
                </span>
                {sheet.deathSaveMeta.badges.map((badge) => (
                  <span
                    key={badge.label}
                    title={badge.title}
                    className={`rounded border bg-zinc-900 px-1 font-mono text-[9px] ${
                      badge.emphasis
                        ? 'border-zinc-500 text-zinc-100'
                        : 'border-zinc-600 text-zinc-200'
                    }`}
                  >
                    {badge.label}
                  </span>
                ))}
              </div>

              <div className="flex items-center gap-1" title="Successes">
                <span className="text-[10px] text-zinc-500">S</span>
                {[0, 1, 2].map((i) => {
                  const filled = i < sheet.state.deathSaves.successes;
                  return (
                    <button
                      key={`s-${i}`}
                      type="button"
                      disabled={readOnly}
                      onClick={() => !readOnly && onToggleDeathSave('successes', i)}
                      aria-label={`Death save success ${i + 1}`}
                      className={`h-3 w-3 rounded-full border transition ${
                        readOnly ? 'cursor-default' : ''
                      } ${
                        filled
                          ? 'print-pip-filled border-zinc-100 bg-zinc-100'
                          : readOnly
                            ? 'print-pip-empty border-zinc-600 bg-transparent'
                            : 'print-pip-empty border-zinc-600 bg-transparent hover:border-zinc-400'
                      }`}
                    />
                  );
                })}
              </div>

              <div className="flex items-center gap-1" title="Failures">
                <span className="text-[10px] text-zinc-500">F</span>
                {[0, 1, 2].map((i) => {
                  const filled = i < sheet.state.deathSaves.failures;
                  return (
                    <button
                      key={`f-${i}`}
                      type="button"
                      disabled={readOnly}
                      onClick={() => !readOnly && onToggleDeathSave('failures', i)}
                      aria-label={`Death save failure ${i + 1}`}
                      className={`h-3 w-3 rounded-[2px] border transition ${
                        readOnly ? 'cursor-default' : ''
                      } ${
                        filled
                          ? 'print-pip-filled border-zinc-300 bg-zinc-500'
                          : readOnly
                            ? 'print-pip-empty border-zinc-700 bg-transparent'
                            : 'print-pip-empty border-zinc-700 bg-transparent hover:border-zinc-500'
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            {!readOnly && hasDeathSaveMarks && (
              <button
                type="button"
                onClick={onResetDeathSaves}
                title="Reset death saves"
                className="inline-flex items-center gap-1 text-[10px] text-zinc-500 hover:text-zinc-200 print:hidden"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                Reset
              </button>
            )}
          </div>

          {/* Hit Dice Spending */}
          <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-3 py-2 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                  Hit Dice
                </span>
                {sheet.hitDicePools.map((pool) => (
                  <span
                    key={pool.die}
                    className="inline-flex items-center gap-1 rounded border border-zinc-800/90 bg-zinc-900/50 px-1.5 py-0.5 font-mono text-zinc-300 tabular-nums"
                  >
                    <button
                      type="button"
                      disabled={readOnly || !onAdjustHitDie || pool.remaining <= 0}
                      onClick={() => !readOnly && onAdjustHitDie?.(pool.die, -1)}
                      aria-label={`Decrease remaining ${pool.die} Hit Dice`}
                      title={
                        readOnly
                          ? 'View only'
                          : `Spend 1 ${pool.die} Hit Die manually (no healing)`
                      }
                      className="inline-flex h-4 w-4 items-center justify-center rounded border border-zinc-800 bg-zinc-950 text-[11px] leading-none text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-30 print:hidden"
                    >
                      −
                    </button>
                    <span className="px-0.5">
                      {pool.remaining}/{pool.total}
                      {pool.die}
                    </span>
                    <button
                      type="button"
                      disabled={readOnly || !onAdjustHitDie || pool.remaining >= pool.total}
                      onClick={() => !readOnly && onAdjustHitDie?.(pool.die, 1)}
                      aria-label={`Increase remaining ${pool.die} Hit Dice`}
                      title={
                        readOnly
                          ? 'View only'
                          : `Restore 1 ${pool.die} Hit Die manually (no healing)`
                      }
                      className="inline-flex h-4 w-4 items-center justify-center rounded border border-zinc-800 bg-zinc-950 text-[11px] leading-none text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-30 print:hidden"
                    >
                      +
                    </button>
                  </span>
                ))}
              </div>
              {!readOnly && (
                <button
                  type="button"
                  disabled={totalRemainingHitDice <= 0}
                  onClick={() => setShowSpendHitDie((v) => !v)}
                  className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-200 hover:border-zinc-600 disabled:opacity-40 print:hidden"
                >
                  <Dices className="h-3 w-3" />
                  Spend
                </button>
              )}
            </div>

            {!readOnly && showSpendHitDie && activePool && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-zinc-800/70 pt-2 print:hidden">
                {sheet.hitDicePools.length > 1 && (
                  <select
                    value={activePool.die}
                    onChange={(e) => setSelectedHitDie(e.target.value)}
                    className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[11px] text-zinc-100"
                  >
                    {sheet.hitDicePools.map((p) => (
                      <option key={p.die} value={p.die} disabled={p.remaining <= 0}>
                        {p.die} ({p.remaining} left)
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  disabled={activePool.remaining <= 0}
                  onClick={() => {
                    const rolled = Math.floor(Math.random() * activePool.faces) + 1;
                    onSpendHitDie(activePool.die, rolled);
                  }}
                  className="rounded bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-950 hover:bg-white disabled:opacity-40"
                >
                  Roll {activePool.die} {formatSigned(sheet.abilities.con.modifier)}
                </button>

                <span className="text-[10px] text-zinc-600">or</span>

                <input
                  type="number"
                  min={1}
                  max={activePool.faces}
                  value={manualHitDieRoll}
                  onChange={(e) => setManualHitDieRoll(e.target.value)}
                  placeholder={`1–${activePool.faces}`}
                  className="w-12 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-center font-mono text-[11px] text-zinc-100 outline-none"
                />
                <button
                  type="button"
                  disabled={activePool.remaining <= 0 || !manualHitDieRoll}
                  onClick={() => {
                    const val = Math.max(
                      1,
                      Math.min(activePool.faces, Math.floor(Number(manualHitDieRoll) || 1))
                    );
                    onSpendHitDie(activePool.die, val);
                    setManualHitDieRoll('');
                  }}
                  className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-200 hover:border-zinc-500 disabled:opacity-40"
                >
                  Apply
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Conditions & Exhaustion Strip */}
        <div
          className={`mt-2 rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-3 py-2 text-xs ${
            sheet.state.conditions.length === 0 && sheet.state.exhaustion === 0
              ? 'print:hidden'
              : ''
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                Status
              </span>

              {!readOnly && availableConditions.length > 0 && (
                <select
                  aria-label="Add condition"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) onAddCondition(e.target.value);
                  }}
                  className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-300 outline-none hover:border-zinc-700 print:hidden"
                >
                  <option value="">+ Condition</option>
                  {availableConditions.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}

              {readOnly && sheet.state.conditions.length === 0 && (
                <span className="text-[11px] text-zinc-500">None</span>
              )}

              {sheet.state.conditions.map((condName) => {
                const condSummary = getConditionSummary(condName, sheet.state.ruleset);
                const isSelected = selectedConditionInfo === condName;
                return (
                  <span
                    key={condName}
                    title={condSummary || undefined}
                    className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium transition ${
                      isSelected
                        ? 'border-zinc-300 bg-zinc-800 text-zinc-50'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-200'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedConditionInfo(isSelected ? null : condName)}
                      className="cursor-pointer"
                    >
                      {condName}
                    </button>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => {
                          onRemoveCondition(condName);
                          if (isSelected) setSelectedConditionInfo(null);
                        }}
                        aria-label={`Remove ${condName}`}
                        className="text-zinc-500 hover:text-zinc-100 print:hidden"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </span>
                );
              })}
            </div>

            {/* Exhaustion 0–6 Stepper */}
            <div
              title={getExhaustionSummary(sheet.state.exhaustion, sheet.state.ruleset)}
              className="flex items-center gap-1.5"
            >
              <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                Exhaustion
              </span>
              {readOnly ? (
                <span
                  className={`rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-[11px] tabular-nums ${
                    sheet.state.exhaustion > 0 ? 'font-semibold text-zinc-100' : 'text-zinc-500'
                  }`}
                >
                  {sheet.state.exhaustion}/6
                </span>
              ) : (
                <div className="flex items-center rounded border border-zinc-800 bg-zinc-900 text-[11px]">
                  <button
                    type="button"
                    disabled={sheet.state.exhaustion <= 0}
                    onClick={() => onSetExhaustion(sheet.state.exhaustion - 1)}
                    className="px-1.5 py-0.5 text-zinc-400 hover:text-zinc-100 disabled:opacity-30 print:hidden"
                  >
                    −
                  </button>
                  <span
                    className={`min-w-[26px] text-center font-mono tabular-nums ${
                      sheet.state.exhaustion > 0 ? 'font-semibold text-zinc-100' : 'text-zinc-500'
                    }`}
                  >
                    {sheet.state.exhaustion}/6
                  </span>
                  <button
                    type="button"
                    disabled={sheet.state.exhaustion >= 6}
                    onClick={() => onSetExhaustion(sheet.state.exhaustion + 1)}
                    className="px-1.5 py-0.5 text-zinc-400 hover:text-zinc-100 disabled:opacity-30 print:hidden"
                  >
                    +
                  </button>
                </div>
              )}
            </div>
          </div>

          {selectedConditionInfo && CONDITION_MAP[selectedConditionInfo] && (
            <p className="mt-2 border-t border-zinc-800/70 pt-1.5 text-[11px] leading-relaxed text-zinc-400">
              <strong className="font-medium text-zinc-200">{selectedConditionInfo}:</strong>{' '}
              {getConditionSummary(selectedConditionInfo, sheet.state.ruleset)}
            </p>
          )}

          {sheet.state.exhaustion > 0 && (
            <p className="mt-1.5 border-t border-zinc-800/70 pt-1.5 text-[11px] text-zinc-400">
              {getExhaustionSummary(sheet.state.exhaustion, sheet.state.ruleset)}
            </p>
          )}
        </div>

        {/* Defenses Inline Strip (Edit Mode & Play Mode — Senses also inline in Edit Mode) */}
        <DefensesStrip
          defenses={sheet.defenses}
          senses={!isPlayMode ? sheet.senses : undefined}
          variant="inline"
        />

        {sheet.armorProficiencyWarning && (
          <div className="mt-3 flex items-start gap-2 rounded-md border border-zinc-600 bg-zinc-950 px-3 py-2 text-[11px] leading-relaxed text-zinc-200">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-300" />
            <span>{sheet.armorProficiencyWarning}</span>
          </div>
        )}

        {/* 6 Ability Scores (& Saving Throws inline in Play Mode) */}
        <div
          className={`mt-3 grid gap-2 ${
            isPlayMode ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6' : 'grid-cols-3 sm:grid-cols-6'
          }`}
        >
          {ABILITY_ORDER.map((ab) => {
            const score = sheet.abilities[ab];
            const save = sheet.savingThrows[ab];
            const tooltip = [
              score.sources.length > 0 ? `Score: ${score.sources.join(', ')}` : `Base ${score.total}`,
              score.checkAdvantage && score.checkAdvantageSources?.length
                ? `Advantage on ${ABILITY_SHORT[ab]} checks — ${score.checkAdvantageSources.join(', ')}`
                : null,
              `Save: ${save.breakdown}`,
            ]
              .filter(Boolean)
              .join(' | ');
            return (
              <div
                key={ab}
                title={tooltip}
                className="print-avoid-break flex flex-col items-center rounded-lg border border-zinc-800/80 bg-zinc-950/80 px-2 py-2.5"
              >
                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-zinc-500">
                    {ABILITY_SHORT[ab]}
                  </span>
                  {score.checkAdvantage && (
                    <span
                      title={`Advantage on ${ABILITY_SHORT[ab]} checks — ${score.checkAdvantageSources?.join(', ') ?? 'Active feature'}`}
                      className="rounded border border-zinc-400 bg-zinc-800 px-1 font-mono text-[8px] text-zinc-100"
                    >
                      Adv
                    </span>
                  )}
                </div>
                <span className="mt-0.5 font-mono text-xl font-semibold text-zinc-50 tabular-nums">
                  {formatSigned(score.modifier)}
                </span>
                <span className="mt-0.5 font-mono text-[11px] text-zinc-500 tabular-nums">
                  {score.total}
                </span>

                {isPlayMode && (
                  <div className="mt-2 flex w-full flex-wrap items-center justify-center gap-1 border-t border-zinc-800/80 pt-1.5 text-[10px]">
                    <span
                      className={`h-1.5 w-1.5 rounded-full border ${
                        save.proficient
                          ? 'print-pip-filled border-zinc-100 bg-zinc-100'
                          : 'print-pip-empty border-zinc-700 bg-transparent'
                      }`}
                    />
                    <span className="text-zinc-500">Save</span>
                    <span
                      className={`font-mono tabular-nums ${
                        save.proficient ? 'font-semibold text-zinc-100' : 'text-zinc-300'
                      }`}
                    >
                      {formatSigned(save.bonus)}
                    </span>
                    {save.bonusDieNote && (
                      <span
                        title="Bless"
                        className="rounded border border-zinc-700 bg-zinc-900 px-1 font-mono text-[9px] text-zinc-200"
                      >
                        {save.bonusDieNote}
                      </span>
                    )}
                    {save.autoFail && (
                      <span
                        title={
                          save.autoFailReason
                            ? `Automatically fails (${save.autoFailReason})`
                            : 'Automatically fails'
                        }
                        className="rounded border border-zinc-200 bg-zinc-100 px-1 font-mono text-[8px] font-semibold text-zinc-950"
                      >
                        Fail
                      </span>
                    )}
                    {!save.autoFail && save.advantage && (
                      <span
                        title={
                          save.advantageReason ? `Advantage (${save.advantageReason})` : 'Advantage'
                        }
                        className="rounded border border-zinc-400 bg-zinc-800 px-1 font-mono text-[8px] text-zinc-100"
                      >
                        Adv
                      </span>
                    )}
                    {!save.autoFail && save.disadvantage && (
                      <span
                        title={
                          save.disadvantageReason
                            ? `Disadvantage (${save.disadvantageReason})`
                            : 'Disadvantage'
                        }
                        className="rounded border border-zinc-600 bg-zinc-900 px-1 font-mono text-[8px] text-zinc-200"
                      >
                        Disadv
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
});
