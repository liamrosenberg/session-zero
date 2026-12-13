import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  Backpack,
  Compass,
  Layers,
  LayoutGrid,
  ScrollText,
  Sparkles,
  Swords,
} from 'lucide-react';
import type { CompendiumSpell } from '../types/compendium';
import type {
  CharacterCompanion,
  CharacterRpNotes,
  CharacterSheet,
  CurrencyPouch,
  CustomResourceEntry,
  SubclassTrackerState,
  WildShapeKnownForm,
} from '../types/character';
import { computeWildShapeEffectiveAc } from '../rules/companions';
import { useLazyMonsterStatBlock } from '../hooks/useLazyMonsterStatBlock';
import type { CastSpellRequest, ConcentrationPromptState, ShortRestRequest } from '../App';
import { PlayModeInventoryTab } from './PlayModeInventoryTab';
import { PlayModeNotesTab } from './PlayModeNotesTab';
import type { AccordionEntry } from './sheet/AccordionList';
import { SheetCombatSection } from './sheet/SheetCombatSection';
import { SheetFeaturesSection } from './sheet/SheetFeaturesSection';
import { SheetSkillsSection } from './sheet/SheetSkillsSection';
import { SheetSpellcastingSection } from './sheet/SheetSpellcastingSection';
import { SheetVitalsHeader } from './sheet/SheetVitalsHeader';
import { ShortRestModal } from './sheet/ShortRestModal';

export type PlayModeTab =
  | 'all'
  | 'combat'
  | 'skills'
  | 'spellcasting'
  | 'inventory'
  | 'notes'
  | 'features';

interface SheetPaneProps {
  sheet: CharacterSheet;
  concentrationPrompt: ConcentrationPromptState | null;
  layoutMode?: 'play' | 'edit';
  readOnly?: boolean;
  canManageEditors?: boolean;
  isOwner?: boolean;
  isSharedEditor?: boolean;
  suggestedEditorPlayers?: string[];
  isShareBusy?: boolean;
  campaignAllowedSources?: string[] | null;
  campaignName?: string | null;
  playerUsername?: string | null;
  notesAutoSaveStatus?: 'idle' | 'saving' | 'saved';
  onUpdateCharacterEditors?: (editorUsernames: string[]) => Promise<boolean>;
  onRequestCharacterTransfer?: (toUsername: string) => Promise<boolean>;
  onCancelCharacterTransfer?: () => Promise<boolean>;
  onExportCharacter?: () => void;
  onOpenLevelUp?: () => void;
  onUpdateRpNotes?: (patch: Partial<CharacterRpNotes>) => void;
  onUpdateCurrency?: (key: keyof CurrencyPouch, value: number) => void;
  onToggleEquip?: (instanceId: string) => void;
  onToggleAttune?: (instanceId: string) => void;
  onToggleQuestItem?: (instanceId: string) => void;
  onUpdateItemQuantity?: (instanceId: string, delta: number) => void;
  onQuickAddQuestItem?: (name: string, note: string) => void;
  onToggleHeroicInspiration: () => void;
  onToggleBuff: (buffId: string) => void;
  onToggleConcentration: (spellName: string) => void;
  onDropConcentration: () => void;
  onDismissConcentrationPrompt: () => void;
  onSetCurrentHp: (hp: number) => void;
  onSetTempHp: (tempHp: number) => void;
  onApplyDamage: (amount: number) => void;
  onApplyHeal: (amount: number) => void;
  onToggleDeathSave: (kind: 'successes' | 'failures', index: number) => void;
  onResetDeathSaves: () => void;
  onAddCondition: (condition: string) => void;
  onRemoveCondition: (condition: string) => void;
  onSetExhaustion: (level: number) => void;
  onSetResourceExpended: (resourceId: string, expended: number) => void;
  onAddCustomResource: (res: Omit<CustomResourceEntry, 'id'>) => void;
  onUpdateCustomResource: (
    id: string,
    patch: Partial<Omit<CustomResourceEntry, 'id'>>
  ) => void;
  onDeleteCustomResource: (id: string) => void;
  onSpendHitDie: (die: string, rolledValue: number) => void;
  onAdjustHitDie?: (die: string, deltaRemaining: number) => void;
  onToggleSpellSlot: (spellLevel: number, slotIndex: number) => void;
  onTogglePactSlot: (slotIndex: number) => void;
  onToggleMysticArcanum: (spellLevel: number) => void;
  onToggleWizardPrepared: (spellId: string) => void;
  wizardCopyableSpells?: CompendiumSpell[];
  onAddCopiedSpell?: (spellId: string) => void;
  onRemoveCopiedSpell?: (spellId: string) => void;
  onCastSpell?: (req: CastSpellRequest) => void;
  onPatchSubclassTrackers?: (patch: Partial<SubclassTrackerState>) => void;
  onUpdateCompanions?: (
    updater: (prev: CharacterCompanion[]) => CharacterCompanion[]
  ) => void;
  onUpdateWildShapeForms?: (nextForms: WildShapeKnownForm[]) => void;
  onTransformWildShape?: (
    form: WildShapeKnownForm,
    options: { expendUse: boolean; applyTempHp: boolean }
  ) => void;
  onRevertWildShape?: () => void;
  onExpendWildShape?: () => void;
  onSendCompanionToInitiative?: (
    comp: CharacterCompanion,
    computed: { ac: number; maxHp: number; monsterId?: string }
  ) => void;
  onIncrementRelentlessRageDc?: () => void;
  onResetRelentlessRageDc?: () => void;
  onUsePersistentRage?: () => void;
  onApplyTempHpWithNotice?: (tempHp: number, notice?: string) => void;
  onResetResourceWithNotice?: (resourceId: string, notice?: string) => void;
  onShortRest: (req?: ShortRestRequest) => void;
  onLongRest: () => void;
}

export function SheetPane({
  sheet,
  concentrationPrompt,
  layoutMode = 'edit',
  readOnly = false,
  canManageEditors = false,
  isOwner = false,
  isSharedEditor = false,
  suggestedEditorPlayers = [],
  isShareBusy = false,
  campaignAllowedSources = null,
  campaignName = null,
  playerUsername = null,
  notesAutoSaveStatus = 'idle',
  onUpdateCharacterEditors,
  onRequestCharacterTransfer,
  onCancelCharacterTransfer,
  onExportCharacter,
  onOpenLevelUp,
  onUpdateRpNotes,
  onUpdateCurrency,
  onToggleEquip,
  onToggleAttune,
  onToggleQuestItem,
  onUpdateItemQuantity,
  onQuickAddQuestItem,
  onToggleHeroicInspiration,
  onToggleBuff,
  onToggleConcentration,
  onDropConcentration,
  onDismissConcentrationPrompt,
  onSetCurrentHp,
  onSetTempHp,
  onApplyDamage,
  onApplyHeal,
  onToggleDeathSave,
  onResetDeathSaves,
  onAddCondition,
  onRemoveCondition,
  onSetExhaustion,
  onSetResourceExpended,
  onAddCustomResource,
  onUpdateCustomResource,
  onDeleteCustomResource,
  onSpendHitDie,
  onAdjustHitDie,
  onToggleSpellSlot,
  onTogglePactSlot,
  onToggleMysticArcanum,
  onToggleWizardPrepared,
  wizardCopyableSpells,
  onAddCopiedSpell,
  onRemoveCopiedSpell,
  onCastSpell,
  onPatchSubclassTrackers,
  onUpdateCompanions,
  onUpdateWildShapeForms,
  onTransformWildShape,
  onRevertWildShape,
  onExpendWildShape,
  onSendCompanionToInitiative,
  onIncrementRelentlessRageDc,
  onResetRelentlessRageDc,
  onUsePersistentRage,
  onApplyTempHpWithNotice,
  onResetResourceWithNotice,
  onShortRest,
  onLongRest,
}: SheetPaneProps) {
  const [playTab, setPlayTab] = useState<PlayModeTab>('all');
  const [shortRestOpen, setShortRestOpen] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const isPrintingRef = useRef(false);

  const enterPrintMode = useCallback(() => {
    if (isPrintingRef.current) return;
    isPrintingRef.current = true;
    flushSync(() => {
      setIsPrinting(true);
    });
  }, []);

  const exitPrintMode = useCallback(() => {
    if (!isPrintingRef.current) return;
    isPrintingRef.current = false;
    setIsPrinting(false);
  }, []);

  // Mount every populated sheet section synchronously ONCE before the browser snapshots the print layout
  useEffect(() => {
    const handleBeforePrint = () => {
      enterPrintMode();
    };
    const handleAfterPrint = () => {
      exitPrintMode();
    };
    const printMediaQuery =
      typeof window.matchMedia === 'function' ? window.matchMedia('print') : null;
    const handlePrintMediaChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        enterPrintMode();
      } else {
        exitPrintMode();
      }
    };
    if (printMediaQuery?.matches && !isPrintingRef.current) {
      isPrintingRef.current = true;
      setIsPrinting(true);
    }
    window.addEventListener('beforeprint', handleBeforePrint);
    window.addEventListener('afterprint', handleAfterPrint);
    printMediaQuery?.addEventListener?.('change', handlePrintMediaChange);
    return () => {
      window.removeEventListener('beforeprint', handleBeforePrint);
      window.removeEventListener('afterprint', handleAfterPrint);
      printMediaQuery?.removeEventListener?.('change', handlePrintMediaChange);
    };
  }, [enterPrintMode, exitPrintMode]);

  const handlePrintSheet = useCallback(() => {
    enterPrintMode();
    window.print();
  }, [enterPrintMode]);

  const openShortRestModal = useCallback(() => {
    if (readOnly) return;
    setShortRestOpen(true);
  }, [readOnly]);

  const closeShortRestModal = useCallback(() => {
    setShortRestOpen(false);
  }, []);

  const handleCompleteShortRest = useCallback(
    (req: ShortRestRequest) => {
      if (readOnly) return;
      onShortRest(req);
      setShortRestOpen(false);
    },
    [readOnly, onShortRest]
  );

  // 2024 Druid Active Wild Shape state & lazy-loaded Beast stat block (shared between header & combat)
  const wildShapeLimits = sheet.wildShapeLimits2024;
  const activeWildShapeFormId = wildShapeLimits.unlocked
    ? sheet.state.activeWildShapeFormId ?? null
    : null;
  const activeWildShapeForm = useMemo(
    () =>
      activeWildShapeFormId
        ? (sheet.state.wildShapeKnownForms ?? []).find(
            (f) => f.monsterId === activeWildShapeFormId
          ) ?? {
            monsterId: activeWildShapeFormId,
            name: activeWildShapeFormId.split('|')[0] || 'Beast Form',
            source: activeWildShapeFormId.split('|')[1] || 'XMM',
            cr: '0',
          }
        : null,
    [activeWildShapeFormId, sheet.state.wildShapeKnownForms]
  );
  const {
    statBlock: activeWildShapeBlock,
    loading: activeWildShapeLoading,
    error: activeWildShapeError,
    openStatBlock: openWildShapeStatBlock,
    closeStatBlock: closeWildShapeStatBlock,
  } = useLazyMonsterStatBlock();

  useEffect(() => {
    if (!activeWildShapeFormId) {
      closeWildShapeStatBlock();
      return;
    }
    openWildShapeStatBlock({ key: activeWildShapeFormId, monsterId: activeWildShapeFormId });
  }, [activeWildShapeFormId, openWildShapeStatBlock, closeWildShapeStatBlock]);

  const activeWildShapeAc = useMemo(() => {
    if (!activeWildShapeForm) return null;
    const rawBeastAc = activeWildShapeBlock?.ac ?? activeWildShapeForm.ac ?? 10;
    const ac = computeWildShapeEffectiveAc(rawBeastAc, wildShapeLimits);
    return {
      ac,
      raisedByMoon:
        wildShapeLimits.moonAcFloor !== null && wildShapeLimits.moonAcFloor > rawBeastAc,
    };
  }, [activeWildShapeForm, activeWildShapeBlock, wildShapeLimits]);

  const isPlayMode = layoutMode === 'play';
  const isAllPlayView = isPlayMode && playTab === 'all';
  const showSectionHeaders = isAllPlayView || isPrinting;
  const showCombatSection = !isPlayMode || playTab === 'combat' || showSectionHeaders;
  const showSkillsSection = (isPlayMode && (playTab === 'skills' || showSectionHeaders)) || isPrinting;
  const showSpellcastingSection =
    (!isPlayMode || playTab === 'spellcasting' || showSectionHeaders) &&
    (sheet.spellcasting.enabled || (!isPrinting && isPlayMode && playTab === 'spellcasting'));
  const showInventorySection = isPlayMode
    ? playTab === 'inventory' || showSectionHeaders
    : isPrinting;
  const showNotesSection = isPlayMode ? playTab === 'notes' || showSectionHeaders : isPrinting;
  const showFeaturesSection = !isPlayMode || playTab === 'features' || showSectionHeaders;

  const speciesDisplay = useMemo(
    () =>
      sheet.species
        ? sheet.species.subOptionName
          ? `${sheet.species.name} (${sheet.species.subOptionName})`
          : sheet.species.name
        : null,
    [sheet.species]
  );

  const featureAccordionEntries = useMemo<AccordionEntry[]>(
    () => [
      ...sheet.customFeatures.map((feat) => {
        const actionLabel =
          feat.actionType === 'action'
            ? 'Action'
            : feat.actionType === 'bonus'
              ? 'Bonus Action'
              : feat.actionType === 'reaction'
                ? 'Reaction'
                : undefined;
        const usesLabel =
          feat.maxUses && feat.maxUses > 0
            ? `${feat.maxUses}/${feat.recharge === 'short' ? 'SR' : 'LR'}`
            : undefined;
        return {
          key: `hb-${feat.id}`,
          title: feat.name,
          meta: [feat.sourceLabel?.trim() || 'Custom', actionLabel, usesLabel]
            .filter(Boolean)
            .join(' · '),
          description: feat.description || 'Custom feature.',
        };
      }),
      ...sheet.activeFightingStyles.map((fs) => ({
        key: `fs-${fs.id}`,
        title: fs.name,
        meta: 'Fighting Style',
        description: fs.description,
      })),
      ...sheet.activeOptionalFeatures.map((opt) => ({
        key: `opt-${opt.id}`,
        title: opt.name,
        meta: [opt.categoryLabel ?? 'Feature', opt.costLabel, opt.source]
          .filter(Boolean)
          .join(' · '),
        description: opt.description,
      })),
      ...sheet.activeFeats.map((feat) => ({
        key: `feat-${feat.id}`,
        title: feat.name,
        meta: 'Feat',
        description: feat.description,
      })),
      ...sheet.activeFeatures.map((feat, idx) => ({
        key: `cls-${feat.className}-${feat.id}-${feat.level}-${idx}`,
        title: feat.name,
        meta: `${feat.className} Lv ${feat.level}`,
        description: feat.description,
      })),
    ],
    [
      sheet.customFeatures,
      sheet.activeFightingStyles,
      sheet.activeOptionalFeatures,
      sheet.activeFeats,
      sheet.activeFeatures,
    ]
  );

  const speciesAccordionEntries = useMemo<AccordionEntry[]>(
    () =>
      (sheet.species?.traits ?? []).map((trait, idx) => ({
        key: `sp-${trait.name}-${idx}`,
        title: trait.name,
        meta: sheet.species?.name ?? 'Species',
        description: trait.description,
      })),
    [sheet.species]
  );

  const totalRemainingHitDice = useMemo(
    () => sheet.hitDicePools.reduce((sum, p) => sum + p.remaining, 0),
    [sheet.hitDicePools]
  );

  const resolvedRpNotes = useMemo<CharacterRpNotes>(
    () => ({
      sessionScratchpad: sheet.state.rpNotes?.sessionScratchpad ?? sheet.state.notes ?? '',
      npcsAndFactions: sheet.state.rpNotes?.npcsAndFactions ?? '',
      activeQuests: sheet.state.rpNotes?.activeQuests ?? '',
      personalityTraits: sheet.state.rpNotes?.personalityTraits ?? '',
      ideals: sheet.state.rpNotes?.ideals ?? '',
      bonds: sheet.state.rpNotes?.bonds ?? '',
      flaws: sheet.state.rpNotes?.flaws ?? '',
      appearance: sheet.state.rpNotes?.appearance ?? '',
    }),
    [sheet.state.rpNotes, sheet.state.notes]
  );

  const hasSubclassCombatMeta = useMemo(
    () =>
      Object.entries(sheet.subclassMeta).some(
        ([k, v]) => k !== 'arcaneWard' && (Array.isArray(v) ? v.length > 0 : Boolean(v))
      ),
    [sheet.subclassMeta]
  );

  const playTabs = useMemo(
    () =>
      [
        {
          id: 'all' as const,
          label: 'All',
          icon: LayoutGrid,
        },
        {
          id: 'combat' as const,
          label: 'Combat',
          icon: Swords,
          count:
            sheet.attacks.length +
            sheet.speciesActions.length +
            sheet.classActions.length +
            sheet.customActions.length,
        },
        {
          id: 'skills' as const,
          label: 'Skills & Proficiencies',
          icon: Compass,
        },
        {
          id: 'spellcasting' as const,
          label: 'Spellcasting',
          icon: Sparkles,
          count: sheet.spellcasting.enabled
            ? sheet.spellcasting.selectedSpells.length +
              sheet.spellcasting.selectedCantrips.length +
              sheet.spellcasting.subclassSpells.length +
              sheet.spellcasting.innateSpells.length +
              sheet.spellcasting.customSpells.length
            : undefined,
        },
        {
          id: 'inventory' as const,
          label: 'Inventory',
          icon: Backpack,
          count: sheet.inventory.length,
        },
        {
          id: 'notes' as const,
          label: 'Notes & RP',
          icon: ScrollText,
        },
        {
          id: 'features' as const,
          label: 'Features',
          icon: Layers,
          count: featureAccordionEntries.length + speciesAccordionEntries.length,
        },
      ] satisfies Array<{
        id: PlayModeTab;
        label: string;
        icon: typeof Swords;
        count?: number;
      }>,
    [
      sheet.attacks.length,
      sheet.speciesActions.length,
      sheet.classActions.length,
      sheet.customActions.length,
      sheet.spellcasting.enabled,
      sheet.spellcasting.selectedSpells.length,
      sheet.spellcasting.selectedCantrips.length,
      sheet.spellcasting.subclassSpells.length,
      sheet.spellcasting.innateSpells.length,
      sheet.spellcasting.customSpells.length,
      sheet.inventory.length,
      featureAccordionEntries.length,
      speciesAccordionEntries.length,
    ]
  );

  const classSummaryLine = useMemo(
    () =>
      sheet.classes
        .map((c) => `${c.className}${c.subclassName ? ` (${c.subclassName})` : ''} ${c.level}`)
        .join(' / '),
    [sheet.classes]
  );

  return (
    <section className="sheet-print-root space-y-4">
      {/* Print-Only Character Sheet Banner (replaces hidden top navbar on paper) */}
      {isPrinting && (
        <header
          role="region"
          aria-label="Printable character header"
          className="print-banner hidden items-end justify-between gap-4 border-b-2 border-zinc-400 px-3 py-2 print:flex"
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-2">
              <h1 className="text-xl font-bold tracking-tight text-zinc-100">
                {sheet.state.name.trim() || 'Unnamed Adventurer'}
              </h1>
              <span className="rounded border border-zinc-500 px-1.5 py-0.2 font-mono text-[10px] font-semibold">
                {sheet.state.ruleset} Rules
              </span>
            </div>
            <p className="mt-0.5 text-xs text-zinc-300">
              {[
                classSummaryLine
                  ? `Lv ${sheet.totalLevel} · ${classSummaryLine}`
                  : `Lv ${sheet.totalLevel}`,
                speciesDisplay,
                sheet.backgroundName,
                `PB +${sheet.proficiencyBonus}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <div className="shrink-0 text-right font-mono text-[10px] text-zinc-400">
            {playerUsername && <div>Player: @{playerUsername}</div>}
            {campaignName && <div>Campaign: {campaignName}</div>}
          </div>
        </header>
      )}

      {/* Vitals Header, Wild Shape Banner, Combat Strip, Conditions & Ability Scores */}
      <SheetVitalsHeader
        sheet={sheet}
        isPlayMode={isPlayMode}
        readOnly={readOnly}
        speciesDisplay={speciesDisplay}
        concentrationPrompt={concentrationPrompt}
        canManageEditors={canManageEditors}
        isOwner={isOwner}
        isSharedEditor={isSharedEditor}
        suggestedEditorPlayers={suggestedEditorPlayers}
        isShareBusy={isShareBusy}
        activeWildShapeForm={activeWildShapeForm}
        activeWildShapeAc={activeWildShapeAc}
        activeWildShapeBlock={activeWildShapeBlock}
        activeWildShapeLoading={activeWildShapeLoading}
        activeWildShapeError={activeWildShapeError}
        wildShapeLimits={wildShapeLimits}
        onRevertWildShape={onRevertWildShape}
        onUpdateCharacterEditors={onUpdateCharacterEditors}
        onRequestCharacterTransfer={onRequestCharacterTransfer}
        onCancelCharacterTransfer={onCancelCharacterTransfer}
        onExportCharacter={onExportCharacter}
        onPrintSheet={handlePrintSheet}
        onOpenLevelUp={onOpenLevelUp}
        onToggleHeroicInspiration={onToggleHeroicInspiration}
        onOpenShortRest={openShortRestModal}
        onLongRest={onLongRest}
        onSetCurrentHp={onSetCurrentHp}
        onSetTempHp={onSetTempHp}
        onApplyDamage={onApplyDamage}
        onApplyHeal={onApplyHeal}
        onDropConcentration={onDropConcentration}
        onDismissConcentrationPrompt={onDismissConcentrationPrompt}
        onToggleDeathSave={onToggleDeathSave}
        onResetDeathSaves={onResetDeathSaves}
        onSpendHitDie={onSpendHitDie}
        onAdjustHitDie={onAdjustHitDie}
        onAddCondition={onAddCondition}
        onRemoveCondition={onRemoveCondition}
        onSetExhaustion={onSetExhaustion}
        onPatchSubclassTrackers={onPatchSubclassTrackers}
      />

      {/* Play Mode Tab Navigation Bar */}
      {isPlayMode && (
        <nav
          aria-label="Character sheet tabs"
          className="no-scrollbar flex items-center gap-1.5 overflow-x-auto rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-1.5 sm:flex-wrap sm:overflow-visible print:hidden"
        >
          {playTabs.map((tab) => {
            const Icon = tab.icon;
            const active = playTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPlayTab(tab.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`font-mono text-[10px] tabular-nums ${
                      active ? 'text-zinc-600' : 'text-zinc-500'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      )}

      {/* Play Mode "All" / Print Section Heading: Combat */}
      {showSectionHeaders && (
        <div className="print-section-heading flex items-center gap-2 pt-1">
          <Swords className="h-3.5 w-3.5 text-zinc-500" />
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
            Combat
          </h2>
          <div className="print-section-rule h-px flex-1 bg-zinc-800/90" />
        </div>
      )}

      {/* Combat Section: Subclass Trackers, Resources, Attacks & Actions, Active Mechanics & Companions */}
      {showCombatSection && (
        <SheetCombatSection
          sheet={sheet}
          isPlayMode={isPlayMode}
          readOnly={readOnly}
          hasSubclassCombatMeta={hasSubclassCombatMeta}
          campaignAllowedSources={campaignAllowedSources}
          activeWildShapeForm={activeWildShapeForm}
          activeWildShapeAc={activeWildShapeAc}
          activeWildShapeBlock={activeWildShapeBlock}
          activeWildShapeLoading={activeWildShapeLoading}
          activeWildShapeError={activeWildShapeError}
          onToggleBuff={onToggleBuff}
          onSetResourceExpended={onSetResourceExpended}
          onAddCustomResource={onAddCustomResource}
          onUpdateCustomResource={onUpdateCustomResource}
          onDeleteCustomResource={onDeleteCustomResource}
          onPatchSubclassTrackers={onPatchSubclassTrackers}
          onApplyTempHpWithNotice={onApplyTempHpWithNotice}
          onResetResourceWithNotice={onResetResourceWithNotice}
          onUsePersistentRage={onUsePersistentRage}
          onIncrementRelentlessRageDc={onIncrementRelentlessRageDc}
          onResetRelentlessRageDc={onResetRelentlessRageDc}
          onRevertWildShape={onRevertWildShape}
          onUpdateCompanions={onUpdateCompanions}
          onExpendWildShape={onExpendWildShape}
          onUpdateWildShapeForms={onUpdateWildShapeForms}
          onTransformWildShape={onTransformWildShape}
          onSendCompanionToInitiative={onSendCompanionToInitiative}
        />
      )}

      {/* Play Mode "All" / Print Section Heading: Skills & Proficiencies */}
      {showSectionHeaders && (
        <div className="print-section-heading flex items-center gap-2 pt-2">
          <Compass className="h-3.5 w-3.5 text-zinc-500" />
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
            Skills &amp; Proficiencies
          </h2>
          <div className="print-section-rule h-px flex-1 bg-zinc-800/90" />
        </div>
      )}

      {/* Play Mode Skills & Proficiencies OR Edit Mode Core Grid (Saves + Skills) */}
      {(showSkillsSection || !isPlayMode) && (
        <SheetSkillsSection
          mode={isPlayMode ? 'play' : 'edit'}
          skills={sheet.skills}
          passivePerception={sheet.passivePerception}
          passiveInsight={sheet.passiveInsight}
          passiveInvestigation={sheet.passiveInvestigation}
          senses={sheet.senses}
          proficiencies={sheet.proficiencies}
          savingThrows={!isPlayMode ? sheet.savingThrows : undefined}
          activeMechanics={!isPlayMode ? sheet.activeMechanics : undefined}
        />
      )}

      {/* Play Mode "All" / Print Section Heading: Spellcasting */}
      {showSectionHeaders && sheet.spellcasting.enabled && (
        <div className="print-section-heading flex items-center gap-2 pt-2">
          <Sparkles className="h-3.5 w-3.5 text-zinc-500" />
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
            Spellcasting
          </h2>
          <div className="print-section-rule h-px flex-1 bg-zinc-800/90" />
        </div>
      )}

      {/* Spellcasting Section */}
      {showSpellcastingSection && (
        <SheetSpellcastingSection
          sheet={sheet}
          isPlayMode={isPlayMode}
          readOnly={readOnly}
          campaignAllowedSources={campaignAllowedSources}
          showEmptyStateWhenDisabled={isPlayMode && playTab === 'spellcasting'}
          wizardCopyableSpells={wizardCopyableSpells}
          onUpdateCompanions={onUpdateCompanions}
          onToggleConcentration={onToggleConcentration}
          onToggleSpellSlot={onToggleSpellSlot}
          onTogglePactSlot={onTogglePactSlot}
          onToggleMysticArcanum={onToggleMysticArcanum}
          onToggleWizardPrepared={onToggleWizardPrepared}
          onAddCopiedSpell={onAddCopiedSpell}
          onRemoveCopiedSpell={onRemoveCopiedSpell}
          onCastSpell={onCastSpell}
          onSetResourceExpended={onSetResourceExpended}
          onPatchSubclassTrackers={onPatchSubclassTrackers}
        />
      )}

      {/* Play Mode "All" / Print Section Heading: Inventory */}
      {showSectionHeaders && (
        <div className="print-section-heading flex items-center gap-2 pt-2">
          <Backpack className="h-3.5 w-3.5 text-zinc-500" />
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
            Inventory
          </h2>
          <div className="print-section-rule h-px flex-1 bg-zinc-800/90" />
        </div>
      )}

      {/* Play Mode Tab 4: Inventory */}
      {showInventorySection && (
        <PlayModeInventoryTab
          sheet={sheet}
          readOnly={readOnly}
          onUpdateCurrency={onUpdateCurrency}
          onToggleEquip={onToggleEquip}
          onToggleAttune={onToggleAttune}
          onToggleQuestItem={onToggleQuestItem}
          onUpdateItemQuantity={onUpdateItemQuantity}
          onQuickAddQuestItem={onQuickAddQuestItem}
        />
      )}

      {/* Play Mode "All" / Print Section Heading: Notes & RP */}
      {showSectionHeaders &&
        (!isPrinting || Object.values(resolvedRpNotes).some((v) => v.trim().length > 0)) && (
          <div className="print-section-heading flex items-center gap-2 pt-2">
            <ScrollText className="h-3.5 w-3.5 text-zinc-500" />
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
              Notes &amp; RP
            </h2>
            <div className="print-section-rule h-px flex-1 bg-zinc-800/90" />
          </div>
        )}

      {/* Play Mode Tab 5: Notes & RP */}
      {showNotesSection && (
        <PlayModeNotesTab
          characterId={sheet.state.id}
          rpNotes={resolvedRpNotes}
          readOnly={readOnly}
          autoSaveStatus={notesAutoSaveStatus}
          onUpdateRpNotes={onUpdateRpNotes}
        />
      )}

      {/* Play Mode "All" / Print Section Heading: Features */}
      {showSectionHeaders && (
        <div className="print-section-heading flex items-center gap-2 pt-2">
          <Layers className="h-3.5 w-3.5 text-zinc-500" />
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
            Features
          </h2>
          <div className="print-section-rule h-px flex-1 bg-zinc-800/90" />
        </div>
      )}

      {/* Features, Species Traits & Defenses Card */}
      {showFeaturesSection && (
        <SheetFeaturesSection
          showDefensesCard={isPlayMode && playTab === 'features'}
          defenses={sheet.defenses}
          species={sheet.species}
          speciesDisplay={speciesDisplay}
          speciesAccordionEntries={speciesAccordionEntries}
          featureAccordionEntries={featureAccordionEntries}
        />
      )}

      {/* Short Rest Hit Dice Selector Modal */}
      {shortRestOpen && !readOnly && (
        <ShortRestModal
          currentHp={sheet.currentHp}
          maxHp={sheet.maxHp}
          conModifier={sheet.abilities.con.modifier}
          ruleset={sheet.state.ruleset}
          hitDicePools={sheet.hitDicePools}
          totalRemainingHitDice={totalRemainingHitDice}
          onClose={closeShortRestModal}
          onCompleteShortRest={handleCompleteShortRest}
        />
      )}
    </section>
  );
}
