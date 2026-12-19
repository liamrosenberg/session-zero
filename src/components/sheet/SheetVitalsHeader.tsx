import { Suspense, lazy, memo, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  BookOpen,
  Check,
  Download,
  Eye,
  Link2,
  Moon,
  Printer,
  RotateCcw,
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
import {
  FolioAbilityFrame,
  FolioDieIcon,
  FolioPencilSlot,
  FolioProficiencyPip,
  FolioShieldFrame,
  type FolioDieKind,
} from '../ui/FolioPrimitives';

const ArcaneWardHudStrip = lazy(() =>
  import('../SubclassTrackers').then((m) => ({ default: m.ArcaneWardHudStrip }))
);
const MonsterStatBlockPanel = lazy(() =>
  import('../MonsterStatBlockPanel').then((m) => ({ default: m.MonsterStatBlockPanel }))
);

const UTILITY_BTN =
  'inline-flex h-8 items-center justify-center gap-1 rounded-[2px] border border-transparent px-2 text-xs font-medium leading-none whitespace-nowrap text-[var(--folio-ink-muted)] transition-colors hover:border-[var(--folio-rule)] hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]';
const ACTION_ICON = 'h-3.5 w-3.5 shrink-0';

function toFolioDieKind(die: string): FolioDieKind {
  const lower = die.trim().toLowerCase();
  if (lower === 'd4' || lower === 'd6' || lower === 'd8' || lower === 'd10' || lower === 'd12' || lower === 'd20') {
    return lower;
  }
  return 'd8';
}

interface SheetVitalsHeaderProps {
  sheet: CharacterSheet;
  isPlayMode: boolean;
  readOnly: boolean;
  /** 'header-only' renders masthead + Wild Shape banner; 'vitals-only' renders combat vitals & HP pencil-box; 'full' renders both + ability grid (Edit Mode). */
  section?: 'full' | 'header-only' | 'vitals-only';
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
  section = 'full',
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
  const [linkCopied, setLinkCopied] = useState(false);
  const linkCopyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (linkCopyTimerRef.current !== null) {
        window.clearTimeout(linkCopyTimerRef.current);
        linkCopyTimerRef.current = null;
      }
    };
  }, []);

  const handleCopySheetLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setLinkCopied(true);
      if (linkCopyTimerRef.current !== null) {
        window.clearTimeout(linkCopyTimerRef.current);
      }
      linkCopyTimerRef.current = window.setTimeout(() => {
        linkCopyTimerRef.current = null;
        setLinkCopied(false);
      }, 2000);
    } catch {
      // Clipboard unavailable; ignore gracefully
    }
  };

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

  const handleTempHpChange = (raw: string) => {
    const cleaned = raw.replace(/[^0-9]/g, '');
    setTempHpDraft(cleaned);
    if (cleaned === '') {
      // Allow empty draft while focused without fighting backspacing; blur/Enter resolves to 0.
      return;
    }
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.max(0, Math.floor(parsed));
    if (clamped !== sheet.tempHp) {
      onSetTempHp(clamped);
    }
  };

  const commitTempHpDraft = (rawOverride?: string) => {
    const trimmed = (rawOverride ?? tempHpDraft).trim();
    if (trimmed === '') {
      setTempHpDraft('0');
      if (sheet.tempHp !== 0) {
        onSetTempHp(0);
      }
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
  const hpPercent =
    sheet.maxHp > 0 ? Math.max(0, Math.min(100, Math.round((sheet.currentHp / sheet.maxHp) * 100))) : 0;
  const totalHpBarCapacity = Math.max(1, sheet.maxHp + Math.max(0, sheet.tempHp));
  const hpBarWithTempPercent =
    sheet.maxHp > 0
      ? Math.max(0, Math.min(100, Math.round((sheet.currentHp / totalHpBarCapacity) * 100)))
      : 0;
  const tempHpBarPercent =
    sheet.tempHp > 0
      ? Math.max(
          2,
          Math.min(
            100 - hpBarWithTempPercent,
            Math.round((sheet.tempHp / totalHpBarCapacity) * 100)
          )
        )
      : 0;
  const isBloodied = sheet.maxHp > 0 && sheet.currentHp > 0 && sheet.currentHp <= sheet.maxHp / 2;
  const hasDeathSaveMarks =
    sheet.state.deathSaves.successes > 0 || sheet.state.deathSaves.failures > 0;
  const activePool =
    sheet.hitDicePools.find((p) => p.die === selectedHitDie) ?? sheet.hitDicePools[0] ?? null;
  const totalRemainingHitDice = sheet.hitDicePools.reduce((sum, p) => sum + p.remaining, 0);
  const availableConditions = STANDARD_CONDITIONS.filter(
    (c) => !sheet.state.conditions.includes(c.name)
  );

  const showHeader = section === 'full' || section === 'header-only';
  const showVitals = section === 'full' || section === 'vitals-only';
  const showInlineAbilities = section === 'full';

  const subtitleParts = [
    speciesDisplay,
    sheet.classSummaryLabel,
    sheet.backgroundName,
    `${sheet.state.ruleset} Rules`,
  ].filter(Boolean);

  return (
    <>
      {/* 2024 Druid Active Wild Shape Banner */}
      {showHeader && isPlayMode && activeWildShapeForm && activeWildShapeAc && (
        <div className="mb-4 rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] p-3.5 text-[var(--folio-ink)]">
          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="font-folio-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-accent)]">
                  Active Wild Shape
                </span>
                <span className="font-folio-display text-base font-semibold text-[var(--folio-ink)]">
                  {activeWildShapeBlock?.name ?? activeWildShapeForm.name}
                </span>
                <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                  CR {activeWildShapeBlock?.cr ?? activeWildShapeForm.cr}
                  {activeWildShapeBlock?.size
                    ? ` · ${activeWildShapeBlock.size}`
                    : activeWildShapeForm.size
                      ? ` · ${activeWildShapeForm.size}`
                      : ''}
                  {` · Up to ${wildShapeLimits.durationHours} hr`}
                  {wildShapeLimits.isCircleOfTheMoon ? ' · Circle of the Moon' : ''}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--folio-ink)]">
                <span className="font-folio-mono text-[11px]">
                  AC <strong>{activeWildShapeAc.ac}</strong>
                  {activeWildShapeAc.raisedByMoon && (
                    <span className="ml-1 text-[10px] text-[var(--folio-ink-muted)]">
                      (13 + WIS floor)
                    </span>
                  )}
                </span>
                <span className="text-[11px] text-[var(--folio-ink-muted)]">
                  · Speed{' '}
                  <strong className="font-medium text-[var(--folio-ink)]">
                    {activeWildShapeBlock?.speed ?? activeWildShapeForm.speed ?? '—'}
                  </strong>
                </span>
                {activeWildShapeBlock?.senses && (
                  <span className="text-[11px] text-[var(--folio-ink-muted)]">
                    · Senses{' '}
                    <strong className="font-medium text-[var(--folio-ink)]">
                      {activeWildShapeBlock.senses}
                    </strong>
                  </span>
                )}
              </div>

              <p className="text-[11px] italic text-[var(--folio-ink-muted)]">
                You retain your INT / WIS / CHA scores, your own Hit Points, and your skill &amp;
                saving throw proficiencies.
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-1.5 print:hidden">
              <button
                type="button"
                onClick={() => setWildShapeBannerStatOpen((v) => !v)}
                className="inline-flex h-8 items-center gap-1 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] px-2.5 text-[11px] font-medium text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-paper)]"
              >
                <BookOpen className="h-3 w-3" />
                {wildShapeBannerStatOpen ? 'Hide Stat Block' : 'Stat Block'}
              </button>
              {!readOnly && onRevertWildShape && (
                <button
                  type="button"
                  onClick={onRevertWildShape}
                  className="inline-flex h-8 items-center gap-1 rounded-[2px] bg-[var(--folio-accent)] px-2.5 text-[11px] font-medium text-[var(--folio-paper)] transition-colors hover:bg-[var(--folio-ink)]"
                >
                  <RotateCcw className="h-3 w-3" />
                  Revert
                </button>
              )}
            </div>
          </div>

          {wildShapeBannerStatOpen && (
            <div className="mt-3 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] p-3">
              <Suspense
                fallback={
                  <div className="py-4 text-center text-xs italic text-[var(--folio-ink-muted)]">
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

      {/* Decluttered Editorial Sheet Header (Identity + 3 Action Tiers + Level/Prof) */}
      {showHeader && (
        <div className="print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            {/* Identity Block */}
            <div className="flex min-w-0 flex-col">
              <div className="flex flex-wrap items-baseline gap-2">
                <h2 className="font-folio-display min-w-0 break-words text-2xl font-semibold leading-tight tracking-[-0.02em] text-[var(--folio-ink)] sm:text-[28px]">
                  {sheet.state.name.trim() || 'Unnamed Adventurer'}
                </h2>
                {readOnly && (
                  <span
                    title="Viewing another player's character sheet — controls are read-only"
                    className="font-folio-mono inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]"
                  >
                    <Eye className="h-3 w-3" />
                    View Only
                  </span>
                )}
                {isSharedEditor && (
                  <span
                    title="Shared with you — you have edit access to this character sheet"
                    className="font-folio-mono text-[10px] font-medium uppercase tracking-[0.1em] text-[var(--folio-brass)]"
                  >
                    · Shared
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs italic text-[var(--folio-ink-muted)]">
                {subtitleParts.join(' · ')}
              </p>
            </div>

            {/* Action Tiers + Level / Prof Readouts */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              {/* Tier 1: Quiet Utility Controls */}
              {(isPlayMode ||
                (canManageEditors && onUpdateCharacterEditors) ||
                onExportCharacter ||
                onPrintSheet) && (
                <div className="flex flex-wrap items-center gap-0.5">
                  {isPlayMode && (
                    <button
                      type="button"
                      onClick={() => void handleCopySheetLink()}
                      title="Copy direct link to this character sheet"
                      className={`${UTILITY_BTN} print:hidden`}
                    >
                      {linkCopied ? (
                        <>
                          <Check className={`${ACTION_ICON} text-[var(--folio-accent)]`} />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Link2 className={ACTION_ICON} />
                          <span>Copy Link</span>
                        </>
                      )}
                    </button>
                  )}
                  {canManageEditors && onUpdateCharacterEditors && (
                    <CharacterEditorsPopover
                      characterName={sheet.state.name.trim() || 'Character'}
                      ownerUsername={sheet.state.ownerUsername ?? null}
                      editors={sheet.state.editorUsernames ?? []}
                      suggestedPlayers={suggestedEditorPlayers}
                      isBusy={isShareBusy}
                      align="left"
                      triggerClassName={UTILITY_BTN}
                      iconClassName={ACTION_ICON}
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
                      className={UTILITY_BTN}
                    >
                      <Download className={ACTION_ICON} />
                      <span>Export</span>
                    </button>
                  )}
                  {onPrintSheet && (
                    <button
                      type="button"
                      onClick={onPrintSheet}
                      title="Print or save character sheet as PDF"
                      className={`${UTILITY_BTN} print:hidden`}
                    >
                      <Printer className={ACTION_ICON} />
                      <span>Print / PDF</span>
                    </button>
                  )}
                </div>
              )}

              {/* Tier 2: Connected Rest Segmented Control */}
              <div className="inline-flex h-8 shrink-0 items-stretch divide-x divide-[var(--folio-rule)] overflow-hidden rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] print:hidden">
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={onOpenShortRest}
                  title={
                    readOnly
                      ? 'View only'
                      : 'Spend Hit Dice to heal and restore Pact Magic & short-rest resources'
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 text-xs font-medium leading-none whitespace-nowrap transition-colors ${
                    readOnly
                      ? 'cursor-not-allowed text-[var(--folio-ink-faint)] opacity-50'
                      : 'text-[var(--folio-ink)] hover:bg-[var(--folio-paper-inset)]'
                  }`}
                >
                  <Sun className={ACTION_ICON} />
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
                  className={`inline-flex items-center gap-1.5 px-2.5 text-xs font-medium leading-none whitespace-nowrap transition-colors ${
                    readOnly
                      ? 'cursor-not-allowed text-[var(--folio-ink-faint)] opacity-50'
                      : 'text-[var(--folio-ink)] hover:bg-[var(--folio-paper-inset)]'
                  }`}
                >
                  <Moon className={ACTION_ICON} />
                  <span>Long Rest</span>
                </button>
              </div>

              {/* Tier 3: High-Signal Live Controls */}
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
                  className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-[2px] border px-2.5 text-xs font-medium leading-none whitespace-nowrap transition-colors ${
                    sheet.state.heroicInspiration
                      ? 'border-[var(--folio-accent)] bg-[var(--folio-accent)] text-[var(--folio-paper)]'
                      : readOnly
                        ? 'cursor-default border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-faint)] opacity-60'
                        : 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] text-[var(--folio-ink)] hover:border-[var(--folio-accent)] hover:text-[var(--folio-accent)]'
                  }`}
                >
                  <Sparkles className={ACTION_ICON} />
                  <span>Heroic Inspiration</span>
                </button>
                {!readOnly && onOpenLevelUp && sheet.totalLevel < 20 && (
                  <button
                    type="button"
                    onClick={onOpenLevelUp}
                    title="Guided Level-Up Wizard"
                    className="inline-flex h-8 items-center justify-center gap-1.5 rounded-[2px] border border-[var(--folio-ink)] bg-[var(--folio-ink)] px-2.5 text-xs font-medium leading-none whitespace-nowrap text-[var(--folio-paper)] transition-colors hover:border-[var(--folio-accent)] hover:bg-[var(--folio-accent)] print:hidden"
                  >
                    <ArrowUpCircle className={ACTION_ICON} />
                    <span>Level Up</span>
                  </button>
                )}
              </div>

              {/* Hairline-Anchored LEVEL / PROF */}
              <div className="flex items-center gap-3 border-l border-[var(--folio-rule)] pl-3">
                <div className="text-right leading-none">
                  <div className="font-folio-mono text-[9px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink-faint)]">
                    Level
                  </div>
                  <div className="font-folio-mono mt-0.5 text-lg font-semibold text-[var(--folio-ink)]">
                    {sheet.totalLevel}
                  </div>
                </div>
                <div className="h-6 w-px bg-[var(--folio-rule)]" />
                <div className="text-right leading-none">
                  <div className="font-folio-mono text-[9px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink-faint)]">
                    Prof
                  </div>
                  <div className="font-folio-mono mt-0.5 text-lg font-semibold text-[var(--folio-ink)]">
                    {formatSigned(sheet.proficiencyBonus)}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="folio-rule-double mt-3.5" />
        </div>
      )}

      {/* Combat Vitals Strip + HP Pencil-Box + Death Saves / Hit Dice / Conditions */}
      {showVitals && (
        <div className="space-y-3">
          {/* Primary Vitals Row: AC Shield | HP Pencil-Box | Initiative & Speed Open Cells */}
          <div className="print-avoid-break grid grid-cols-1 items-stretch gap-3 sm:grid-cols-12">
            {/* Armor Class Shield */}
            <div className="flex items-center justify-center rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3 py-2.5 sm:col-span-3">
              <FolioShieldFrame
                label="Armor Class"
                ariaLabel="Armor Class"
                value={sheet.armorClass}
                sublabel={sheet.acFormula}
                title={sheet.acFormula}
                badge={
                  sheet.armorProficiencyWarning ? (
                    <span
                      title={sheet.armorProficiencyWarning}
                      className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[var(--folio-accent)] text-[var(--folio-paper)]"
                    >
                      <AlertTriangle className="h-2.5 w-2.5" />
                    </span>
                  ) : undefined
                }
              />
            </div>

            {/* Hit Points Recessed Pencil-Box */}
            <div
              title={sheet.hpBreakdown.join('\n')}
              className={`folio-pencil-box flex flex-col justify-between gap-2 px-3.5 py-2.5 sm:col-span-5 ${
                isBloodied || isDying ? 'border-[var(--folio-accent)]' : ''
              }`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-2">
                  <span className="font-folio-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink-muted)]">
                    Hit Points
                  </span>
                  {isDying ? (
                    <span className="font-folio-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-accent)]">
                      · Unconscious
                    </span>
                  ) : isBloodied ? (
                    <span className="font-folio-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-accent)]">
                      · Bloodied
                    </span>
                  ) : null}
                </div>
                <div className="font-folio-mono flex items-baseline gap-1">
                  <span
                    className={`text-2xl font-semibold leading-none ${
                      isDying || isBloodied ? 'text-[var(--folio-accent)]' : 'text-[var(--folio-ink)]'
                    }`}
                  >
                    {sheet.currentHp}
                  </span>
                  <span className="text-xs text-[var(--folio-ink-muted)]">/ {sheet.maxHp}</span>
                  {sheet.tempHp > 0 && (
                    <span className="ml-1 text-xs font-semibold text-[var(--folio-brass)]">
                      +{sheet.tempHp} THP
                    </span>
                  )}
                </div>
              </div>

              {/* Subtle Animated HP + Temp HP Bar */}
              <div className="flex h-1.5 w-full overflow-hidden rounded-[1px] bg-[var(--folio-rule)]/70 print:hidden">
                <div
                  className={`h-full transition-all duration-200 ${
                    isDying || isBloodied ? 'bg-[var(--folio-accent)]' : 'bg-[var(--folio-ink)]'
                  }`}
                  style={{ width: `${sheet.tempHp > 0 ? hpBarWithTempPercent : hpPercent}%` }}
                />
                {sheet.tempHp > 0 && (
                  <div
                    title={`+${sheet.tempHp} Temporary HP`}
                    className="h-full bg-[var(--folio-brass)] transition-all duration-200"
                    style={{ width: `${tempHpBarPercent}%` }}
                  />
                )}
              </div>

              {/* Interactive Current / Temp / Damage / Heal Row */}
              {readOnly ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--folio-ink-muted)]">
                  <span className="font-folio-mono">
                    HD {sheet.hitDicePools.map((p) => `${p.remaining}/${p.total}${p.die}`).join(' · ')}
                  </span>
                  <span className="font-folio-mono text-[10px] uppercase tracking-[0.1em]">
                    View Only
                  </span>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 print:hidden">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1 text-[11px] text-[var(--folio-ink-muted)]">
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
                        className="font-folio-mono w-12 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] px-1 py-0.5 text-center text-xs text-[var(--folio-ink)] outline-none focus:border-[var(--folio-rule-strong)]"
                      />
                    </label>
                    <div className="flex items-center gap-1 text-[11px] text-[var(--folio-ink-muted)]">
                      <label htmlFor="play-temp-hp-input" className="cursor-pointer select-none">
                        Temp
                      </label>
                      <div
                        className={`inline-flex items-center rounded-[2px] border bg-[var(--folio-paper-elevated)] transition-colors focus-within:border-[var(--folio-rule-strong)] ${
                          sheet.tempHp > 0
                            ? 'border-[var(--folio-brass)]'
                            : 'border-[var(--folio-rule)]'
                        }`}
                      >
                        <input
                          id="play-temp-hp-input"
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          aria-label="Temporary HP"
                          placeholder="0"
                          value={tempHpFocused ? tempHpDraft : String(sheet.tempHp)}
                          onFocus={(e) => {
                            setTempHpDraft(sheet.tempHp === 0 ? '' : String(sheet.tempHp));
                            setTempHpFocused(true);
                            e.currentTarget.select();
                          }}
                          onChange={(e) => handleTempHpChange(e.target.value)}
                          onBlur={(e) => {
                            setTempHpFocused(false);
                            commitTempHpDraft(e.currentTarget.value);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              commitTempHpDraft(e.currentTarget.value);
                              e.currentTarget.blur();
                            } else if (e.key === 'Escape') {
                              setTempHpDraft(String(sheet.tempHp));
                              setTempHpFocused(false);
                              e.currentTarget.blur();
                            }
                          }}
                          className={`font-folio-mono w-11 bg-transparent px-1 py-0.5 text-center text-xs outline-none placeholder:text-[var(--folio-ink-faint)] ${
                            sheet.tempHp > 0
                              ? 'font-semibold text-[var(--folio-brass)]'
                              : 'text-[var(--folio-ink)]'
                          }`}
                        />
                        {sheet.tempHp > 0 && (
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              setTempHpDraft('0');
                              setTempHpFocused(false);
                              onSetTempHp(0);
                            }}
                            title="Clear Temp HP"
                            aria-label="Clear Temp HP"
                            className="pr-1 text-[var(--folio-ink-faint)] transition-colors hover:text-[var(--folio-accent)] print:hidden"
                          >
                            <X className="h-2.5 w-2.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={1}
                      value={hpDeltaInput}
                      onChange={(e) => setHpDeltaInput(e.target.value)}
                      aria-label="Damage or Heal amount"
                      className="font-folio-mono h-7 w-12 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] px-1 text-center text-xs text-[var(--folio-ink)] outline-none focus:border-[var(--folio-rule-strong)]"
                    />
                    <button
                      type="button"
                      disabled={parsedDelta <= 0}
                      onClick={() => parsedDelta > 0 && onApplyDamage(parsedDelta)}
                      className="inline-flex h-7 items-center rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-paper-elevated)] px-2 text-[11px] font-medium text-[var(--folio-accent)] transition-colors hover:bg-[var(--folio-accent)] hover:text-[var(--folio-paper)] disabled:opacity-40"
                    >
                      Damage
                    </button>
                    <button
                      type="button"
                      disabled={parsedDelta <= 0}
                      onClick={() => parsedDelta > 0 && onApplyHeal(parsedDelta)}
                      className="inline-flex h-7 items-center rounded-[2px] bg-[var(--folio-ink)] px-2 text-[11px] font-medium text-[var(--folio-paper)] transition-colors hover:bg-[var(--folio-accent)] disabled:opacity-40"
                    >
                      Heal
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Initiative & Speed Hairline-Divided Cells */}
            <div className="grid grid-cols-2 divide-x divide-[var(--folio-rule)] rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] sm:col-span-4">
              <div
                title={sheet.initiativeBreakdown.join(' + ')}
                className="flex flex-col justify-center px-3 py-2.5"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-folio-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                    Initiative
                  </span>
                  {sheet.subclassMeta.initiativeAdvantageSources &&
                    sheet.subclassMeta.initiativeAdvantageSources.length > 0 && (
                      <span
                        title={`Advantage (${sheet.subclassMeta.initiativeAdvantageSources.join(', ')})`}
                        className="font-folio-mono text-[9px] font-semibold uppercase text-[var(--folio-accent)]"
                      >
                        Adv
                      </span>
                    )}
                  {sheet.subclassMeta.initiativeDisadvantageSources &&
                    sheet.subclassMeta.initiativeDisadvantageSources.length > 0 && (
                      <span
                        title={`Disadvantage (${sheet.subclassMeta.initiativeDisadvantageSources.join(', ')})`}
                        className="font-folio-mono text-[9px] font-semibold uppercase text-[var(--folio-ink-muted)]"
                      >
                        Disadv
                      </span>
                    )}
                </div>
                <div className="font-folio-mono mt-1 text-2xl font-semibold leading-none text-[var(--folio-ink)]">
                  {formatSigned(sheet.initiative)}
                </div>
                <div className="mt-1 truncate text-[10px] text-[var(--folio-ink-muted)]">
                  {sheet.initiativeBreakdown.join(' ')}
                </div>
              </div>

              <div
                title={sheet.speedBreakdown.join(' · ')}
                className="flex flex-col justify-center px-3 py-2.5"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-folio-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                    Speed
                  </span>
                  {sheet.speedPenaltyNote && (
                    <AlertTriangle className="h-3 w-3 text-[var(--folio-accent)]" />
                  )}
                </div>
                <div className="font-folio-mono mt-1 text-2xl font-semibold leading-none text-[var(--folio-ink)]">
                  {sheet.speed.walk}
                  <span className="ml-0.5 text-xs font-normal text-[var(--folio-ink-muted)]">
                    ft
                  </span>
                </div>
                <div className="mt-1 truncate text-[10px] text-[var(--folio-ink-muted)]">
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
            </div>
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
            <div className="space-y-2 rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-3 py-2 text-xs text-[var(--folio-ink)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="font-folio-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-accent)]">
                    Concentrating
                  </span>
                  <span className="font-folio-display text-sm font-semibold text-[var(--folio-ink)]">
                    {sheet.state.concentratingSpell}
                  </span>
                  <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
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
                    className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-paper-elevated)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-accent)] transition-colors hover:bg-[var(--folio-accent)] hover:text-[var(--folio-paper)] print:hidden"
                  >
                    <X className="h-3 w-3" />
                    Drop
                  </button>
                )}
              </div>

              {!readOnly && concentrationPrompt && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] px-3 py-2">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[var(--folio-ink)]">
                      <span>Concentration Check — DC {concentrationPrompt.dc}</span>
                      <span className="font-folio-mono text-[10px] font-normal text-[var(--folio-ink-muted)]">
                        ({concentrationPrompt.damage} dmg taken)
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--folio-ink-muted)]">
                      Roll CON Save{' '}
                      <span className="font-folio-mono font-semibold text-[var(--folio-ink)]">
                        {formatSigned(sheet.concentrationMeta.conSaveBonus)}
                      </span>
                      {sheet.concentrationMeta.hasAdvantage && (
                        <span className="ml-1.5 font-medium text-[var(--folio-accent)]">
                          · Advantage ({sheet.concentrationMeta.advantageSources.join(', ')})
                        </span>
                      )}
                      {sheet.concentrationMeta.hasDisadvantage && (
                        <span className="ml-1.5 font-medium text-[var(--folio-ink)]">
                          · Disadvantage ({sheet.concentrationMeta.disadvantageReason ?? 'CON Save'})
                        </span>
                      )}
                      {sheet.concentrationMeta.bonusNotes.length > 0 && (
                        <span className="font-folio-mono ml-1.5 text-[10px]">
                          · {sheet.concentrationMeta.bonusNotes.join(' · ')}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={onDismissConcentrationPrompt}
                      className="rounded-[2px] bg-[var(--folio-ink)] px-2.5 py-1 text-[11px] font-medium text-[var(--folio-paper)] transition-colors hover:bg-[var(--folio-accent)]"
                    >
                      Passed
                    </button>
                    <button
                      type="button"
                      onClick={onDropConcentration}
                      className="rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-paper)] px-2.5 py-1 text-[11px] font-medium text-[var(--folio-accent)] transition-colors hover:bg-[var(--folio-accent)] hover:text-[var(--folio-paper)]"
                    >
                      Failed — Drop Spell
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Secondary Open Hairline Row: Death Saves & Hit Dice */}
          <div className="grid grid-cols-1 divide-y divide-[var(--folio-rule)] border-y border-[var(--folio-rule)] text-[11px] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
            {/* Death Saves (always visible in print; contextual in Play Mode) */}
            <div
              className={`${
                !isPlayMode || isDying || hasDeathSaveMarks ? 'flex' : 'hidden print:flex'
              } flex-wrap items-center justify-between gap-2 px-1 py-2 sm:pr-3 ${
                isDying ? 'bg-[var(--folio-accent-soft)] px-2' : ''
              }`}
            >
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="font-folio-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                    Death Saves
                  </span>
                  {sheet.deathSaveMeta.badges.map((badge) => (
                    <span
                      key={badge.label}
                      title={badge.title}
                      className={`font-folio-mono text-[9px] font-semibold ${
                        badge.emphasis
                          ? 'text-[var(--folio-accent)]'
                          : 'text-[var(--folio-ink-muted)]'
                      }`}
                    >
                      · {badge.label}
                    </span>
                  ))}
                </div>

                <div className="flex items-center gap-1.5" title="Successes">
                  <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                    S
                  </span>
                  {[0, 1, 2].map((i) => {
                    const filled = i < sheet.state.deathSaves.successes;
                    return (
                      <FolioPencilSlot
                        key={`s-${i}`}
                        checked={filled}
                        disabled={readOnly}
                        onToggle={() => !readOnly && onToggleDeathSave('successes', i)}
                        ariaLabel={`Death save success ${i + 1}`}
                        variant="fill"
                        shape="circle"
                        size="sm"
                      />
                    );
                  })}
                </div>

                <div className="flex items-center gap-1.5" title="Failures">
                  <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                    F
                  </span>
                  {[0, 1, 2].map((i) => {
                    const filled = i < sheet.state.deathSaves.failures;
                    return (
                      <FolioPencilSlot
                        key={`f-${i}`}
                        checked={filled}
                        disabled={readOnly}
                        onToggle={() => !readOnly && onToggleDeathSave('failures', i)}
                        ariaLabel={`Death save failure ${i + 1}`}
                        variant="slash"
                        shape="square"
                        size="sm"
                        accent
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
                  className="inline-flex items-center gap-1 text-[10px] text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)] print:hidden"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  Reset
                </button>
              )}
            </div>

            {/* Hit Dice Spending */}
            <div
              className={`px-1 py-2 ${
                !isPlayMode || isDying || hasDeathSaveMarks ? 'sm:pl-3' : 'sm:col-span-2'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-folio-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                    Hit Dice
                  </span>
                  {sheet.hitDicePools.map((pool) => (
                    <span
                      key={pool.die}
                      className="font-folio-mono inline-flex items-center gap-1 text-[11px] text-[var(--folio-ink)]"
                    >
                      <FolioDieIcon
                        die={toFolioDieKind(pool.die)}
                        className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]"
                      />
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
                        className="inline-flex h-4 w-4 items-center justify-center rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] text-[11px] leading-none text-[var(--folio-ink)] transition-colors hover:border-[var(--folio-rule-strong)] disabled:cursor-not-allowed disabled:opacity-30 print:hidden"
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
                        className="inline-flex h-4 w-4 items-center justify-center rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] text-[11px] leading-none text-[var(--folio-ink)] transition-colors hover:border-[var(--folio-rule-strong)] disabled:cursor-not-allowed disabled:opacity-30 print:hidden"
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
                    className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink)] transition-colors hover:border-[var(--folio-rule-strong)] disabled:opacity-40 print:hidden"
                  >
                    <FolioDieIcon
                      die={toFolioDieKind(activePool?.die ?? 'd8')}
                      className="h-3 w-3"
                    />
                    Spend
                  </button>
                )}
              </div>

              {!readOnly && showSpendHitDie && activePool && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-[var(--folio-rule)] pt-2 print:hidden">
                  {sheet.hitDicePools.length > 1 && (
                    <select
                      value={activePool.die}
                      onChange={(e) => setSelectedHitDie(e.target.value)}
                      className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] px-1.5 py-0.5 text-[11px] text-[var(--folio-ink)]"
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
                    className="rounded-[2px] bg-[var(--folio-ink)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-paper)] hover:bg-[var(--folio-accent)] disabled:opacity-40"
                  >
                    Roll {activePool.die} {formatSigned(sheet.abilities.con.modifier)}
                  </button>

                  <span className="text-[10px] italic text-[var(--folio-ink-faint)]">or</span>

                  <input
                    type="number"
                    min={1}
                    max={activePool.faces}
                    value={manualHitDieRoll}
                    onChange={(e) => setManualHitDieRoll(e.target.value)}
                    placeholder={`1–${activePool.faces}`}
                    className="font-folio-mono w-12 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] px-1.5 py-0.5 text-center text-[11px] text-[var(--folio-ink)] outline-none focus:border-[var(--folio-rule-strong)]"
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
                    className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink)] hover:bg-[var(--folio-ink)] hover:text-[var(--folio-paper)] disabled:opacity-40"
                  >
                    Apply
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Conditions & Exhaustion Open Hairline Strip */}
          <div
            className={`border-b border-[var(--folio-rule)] pb-2 text-xs ${
              sheet.state.conditions.length === 0 && sheet.state.exhaustion === 0
                ? 'print:hidden'
                : ''
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-folio-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                  Status
                </span>

                {!readOnly && availableConditions.length > 0 && (
                  <select
                    aria-label="Add condition"
                    value=""
                    onChange={(e) => {
                      if (e.target.value) onAddCondition(e.target.value);
                    }}
                    className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] px-2 py-0.5 text-[11px] text-[var(--folio-ink-muted)] outline-none hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)] print:hidden"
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
                  <span className="text-[11px] italic text-[var(--folio-ink-faint)]">None</span>
                )}

                {sheet.state.conditions.map((condName) => {
                  const condSummary = getConditionSummary(condName, sheet.state.ruleset);
                  const isSelected = selectedConditionInfo === condName;
                  return (
                    <span
                      key={condName}
                      title={condSummary || undefined}
                      className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                        isSelected
                          ? 'border-[var(--folio-accent)] bg-[var(--folio-accent)] text-[var(--folio-paper)]'
                          : 'border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] text-[var(--folio-accent)]'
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
                          className="opacity-75 hover:opacity-100 print:hidden"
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
                <span className="font-folio-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                  Exhaustion
                </span>
                {readOnly ? (
                  <span
                    className={`font-folio-mono text-[11px] ${
                      sheet.state.exhaustion > 0
                        ? 'font-semibold text-[var(--folio-accent)]'
                        : 'text-[var(--folio-ink-muted)]'
                    }`}
                  >
                    {sheet.state.exhaustion}/6
                  </span>
                ) : (
                  <div className="inline-flex items-center rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] text-[11px]">
                    <button
                      type="button"
                      disabled={sheet.state.exhaustion <= 0}
                      onClick={() => onSetExhaustion(sheet.state.exhaustion - 1)}
                      className="px-1.5 py-0.5 text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)] disabled:opacity-30 print:hidden"
                    >
                      −
                    </button>
                    <span
                      className={`font-folio-mono min-w-[26px] text-center ${
                        sheet.state.exhaustion > 0
                          ? 'font-semibold text-[var(--folio-accent)]'
                          : 'text-[var(--folio-ink-muted)]'
                      }`}
                    >
                      {sheet.state.exhaustion}/6
                    </span>
                    <button
                      type="button"
                      disabled={sheet.state.exhaustion >= 6}
                      onClick={() => onSetExhaustion(sheet.state.exhaustion + 1)}
                      className="px-1.5 py-0.5 text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)] disabled:opacity-30 print:hidden"
                    >
                      +
                    </button>
                  </div>
                )}
              </div>
            </div>

            {selectedConditionInfo && CONDITION_MAP[selectedConditionInfo] && (
              <p className="mt-2 border-t border-[var(--folio-rule)] pt-1.5 text-[11px] leading-relaxed text-[var(--folio-ink-muted)]">
                <strong className="font-semibold text-[var(--folio-ink)]">
                  {selectedConditionInfo}:
                </strong>{' '}
                {getConditionSummary(selectedConditionInfo, sheet.state.ruleset)}
              </p>
            )}

            {sheet.state.exhaustion > 0 && (
              <p className="mt-1.5 border-t border-[var(--folio-rule)] pt-1.5 text-[11px] italic text-[var(--folio-accent)]">
                {getExhaustionSummary(sheet.state.exhaustion, sheet.state.ruleset)}
              </p>
            )}
          </div>

          {/* Defenses & Senses Strip */}
          <DefensesStrip
            defenses={sheet.defenses}
            senses={isPlayMode ? undefined : sheet.senses}
            variant="inline"
          />

          {sheet.armorProficiencyWarning && (
            <div className="flex items-start gap-2 rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-3 py-2 text-[11px] leading-relaxed text-[var(--folio-ink)]">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--folio-accent)]" />
              <span>{sheet.armorProficiencyWarning}</span>
            </div>
          )}

          {/* Edit Mode Inline 6 Ability Scores */}
          {showInlineAbilities && (
            <div className="grid grid-cols-3 gap-2 pt-1 sm:grid-cols-6">
              {ABILITY_ORDER.map((ab) => {
                const score = sheet.abilities[ab];
                const save = sheet.savingThrows[ab];
                const tooltip = [
                  score.sources.length > 0
                    ? `Score: ${score.sources.join(', ')}`
                    : `Base ${score.total}`,
                  score.checkAdvantage && score.checkAdvantageSources?.length
                    ? `Advantage on ${ABILITY_SHORT[ab]} checks — ${score.checkAdvantageSources.join(', ')}`
                    : null,
                  `Save: ${save.breakdown}`,
                ]
                  .filter(Boolean)
                  .join(' | ');
                return (
                  <FolioAbilityFrame
                    key={ab}
                    label={ABILITY_SHORT[ab]}
                    modifier={formatSigned(score.modifier)}
                    score={score.total}
                    title={tooltip}
                    badge={
                      score.checkAdvantage ? (
                        <span
                          title={`Advantage on ${ABILITY_SHORT[ab]} checks — ${score.checkAdvantageSources?.join(', ') ?? 'Active feature'}`}
                          className="font-folio-mono text-[8px] font-semibold uppercase text-[var(--folio-accent)]"
                        >
                          Adv
                        </span>
                      ) : undefined
                    }
                    footer={
                      isPlayMode ? (
                        <div className="flex flex-wrap items-center justify-center gap-1 text-[10px]">
                          <FolioProficiencyPip
                            level={save.proficient ? 'proficient' : 'none'}
                            size={10}
                          />
                          <span className="text-[var(--folio-ink-muted)]">Save</span>
                          <span
                            className={`font-folio-mono ${
                              save.proficient
                                ? 'font-semibold text-[var(--folio-ink)]'
                                : 'text-[var(--folio-ink-muted)]'
                            }`}
                          >
                            {formatSigned(save.bonus)}
                          </span>
                        </div>
                      ) : undefined
                    }
                  />
                );
              })}
            </div>
          )}
        </div>
      )}
    </>
  );
});
