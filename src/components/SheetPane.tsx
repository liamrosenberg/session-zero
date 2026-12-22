import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ChevronDown, ChevronUp } from 'lucide-react';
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
import { FolioSectionRule } from './ui/FolioPrimitives';
import {
  PLAY_MODE_TABS,
  normalizePlayModeTab,
  type PlayModeTab,
} from '../utils/router';

export { PLAY_MODE_TABS, normalizePlayModeTab, type PlayModeTab };

interface SheetPaneProps {
  sheet: CharacterSheet;
  concentrationPrompt: ConcentrationPromptState | null;
  layoutMode?: 'play' | 'edit';
  playTab?: PlayModeTab;
  onChangePlayTab?: (tab: PlayModeTab) => void;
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
  playTab: controlledPlayTab,
  onChangePlayTab,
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
  const [uncontrolledPlayTab, setUncontrolledPlayTab] = useState<PlayModeTab>('all');
  const playTab = controlledPlayTab ?? uncontrolledPlayTab;
  const setPlayTab = useCallback(
    (next: PlayModeTab) => {
      if (onChangePlayTab) {
        onChangePlayTab(next);
      } else {
        setUncontrolledPlayTab(next);
      }
    },
    [onChangePlayTab]
  );
  const [shortRestOpen, setShortRestOpen] = useState(false);
  const [mobileRailCollapsed, setMobileRailCollapsed] = useState(false);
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
        },
        {
          id: 'combat' as const,
          label: 'Combat',
          count:
            sheet.attacks.length +
            sheet.speciesActions.length +
            sheet.classActions.length +
            sheet.customActions.length,
        },
        {
          id: 'spellcasting' as const,
          label: 'Spellcasting',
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
          count: sheet.inventory.length,
        },
        {
          id: 'notes' as const,
          label: 'Notes & RP',
        },
        {
          id: 'features' as const,
          label: 'Features',
          count: featureAccordionEntries.length + speciesAccordionEntries.length,
        },
      ] satisfies Array<{
        id: PlayModeTab;
        label: string;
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

  const vitalsHeaderProps = {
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
    onPrintSheet: handlePrintSheet,
    onOpenLevelUp,
    onToggleHeroicInspiration,
    onOpenShortRest: openShortRestModal,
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
  };

  const hasPopulatedRpNotes = Object.values(resolvedRpNotes).some((v) => v.trim().length > 0);

  const rightWorkspaceContent = (
    <>
      {/* Play Mode Tab Navigation Bar (Editorial Ledger Strip) */}
      {isPlayMode && (
        <nav
          aria-label="Character sheet tabs"
          className="no-scrollbar flex items-center gap-4 overflow-x-auto border-b border-[var(--folio-rule-strong)] print:hidden"
        >
          {playTabs.map((tab) => {
            const active = playTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPlayTab(tab.id)}
                className={`inline-flex shrink-0 items-baseline gap-1.5 border-b-2 pb-2 pt-1 text-xs font-medium transition-colors ${
                  active
                    ? 'border-[var(--folio-accent)] text-[var(--folio-ink)]'
                    : 'border-transparent text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span className="font-folio-mono text-[10px] text-[var(--folio-ink-faint)]">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      )}

      {/* Play Mode "All" / Print Section Heading: Combat */}
      {showSectionHeaders && <FolioSectionRule as="h2" title="Combat" className="pt-1" />}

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

      {/* Edit Mode Core Grid (Saves + Skills) */}
      {!isPlayMode && (
        <>
          {showSectionHeaders && (
            <FolioSectionRule as="h2" title="Skills & Proficiencies" className="pt-2" />
          )}
          <SheetSkillsSection
            mode="edit"
            skills={sheet.skills}
            passivePerception={sheet.passivePerception}
            passiveInsight={sheet.passiveInsight}
            passiveInvestigation={sheet.passiveInvestigation}
            senses={sheet.senses}
            proficiencies={sheet.proficiencies}
            savingThrows={sheet.savingThrows}
            activeMechanics={sheet.activeMechanics}
          />
        </>
      )}

      {/* Play Mode "All" / Print Section Heading: Spellcasting */}
      {showSectionHeaders && sheet.spellcasting.enabled && (
        <FolioSectionRule as="h2" title="Spellcasting" className="pt-2" />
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
      {showSectionHeaders && <FolioSectionRule as="h2" title="Inventory" className="pt-2" />}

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
      {showSectionHeaders && (!isPrinting || hasPopulatedRpNotes) && (
        <FolioSectionRule as="h2" title="Notes & RP" className="pt-2" />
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
      {showSectionHeaders && <FolioSectionRule as="h2" title="Features" className="pt-2" />}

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
    </>
  );

  return (
    <section className="sheet-print-root folio-page space-y-5 px-3.5 py-4 sm:px-5 lg:px-6 sm:py-5">
      {/* Print-Only Character Sheet Banner (replaces hidden top navbar on paper) */}
      {isPrinting && (
        <header
          role="region"
          aria-label="Printable character header"
          className="print-banner hidden items-end justify-between gap-4 border-b-2 border-[var(--folio-rule-strong)] py-2 print:flex"
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-2">
              <h1 className="font-folio-display text-xl font-bold tracking-tight text-[var(--folio-ink)]">
                {sheet.state.name.trim() || 'Unnamed Adventurer'}
              </h1>
              <span className="font-folio-mono text-[10px] font-semibold text-[var(--folio-ink-muted)]">
                {sheet.state.ruleset} Rules
              </span>
            </div>
            <p className="mt-0.5 text-xs italic text-[var(--folio-ink-muted)]">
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
          <div className="font-folio-mono shrink-0 text-right text-[10px] text-[var(--folio-ink-muted)]">
            {playerUsername && <div>Player: @{playerUsername}</div>}
            {campaignName && <div>Campaign: {campaignName}</div>}
          </div>
        </header>
      )}

      {isPlayMode ? (
        <>
          {/* Full-Width Play Mode Editorial Masthead */}
          <SheetVitalsHeader {...vitalsHeaderProps} section="header-only" />

          {/* Asymmetric 2-Column Folio Sheet (Left Mechanics Rail + Right Play Workspace starting at md: 768px) */}
          <div className="grid grid-cols-1 items-stretch gap-5 md:-mb-5 md:grid-cols-[244px_minmax(0,1fr)] md:gap-5 lg:grid-cols-[276px_minmax(0,1fr)] lg:gap-6 print:mb-0 print:block">
            {/* Left Mechanics Rail: Abilities, Saves, Skills, Passives, Proficiencies (always visible; collapsible on < md) */}
            <aside
              aria-label="Abilities, saves, and skills"
              className="min-w-0 space-y-4 border-b border-[var(--folio-rule)] pb-4 md:border-b-0 md:border-r md:pb-5 md:pr-4 lg:pr-5 print:mb-4 print:block print:w-full print:border-b-0 print:border-r-0 print:pb-0 print:pr-0"
            >
              <FolioSectionRule
                as="h2"
                title="Skills & Proficiencies"
                className={showSectionHeaders ? 'pt-1' : 'pt-1 md:hidden'}
                rightSlot={
                  <button
                    type="button"
                    onClick={() => setMobileRailCollapsed((prev) => !prev)}
                    aria-expanded={!mobileRailCollapsed}
                    aria-controls="play-mechanics-rail-body"
                    className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] px-2 py-0.5 font-folio-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--folio-ink-muted)] transition-colors hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)] md:hidden print:hidden"
                  >
                    {mobileRailCollapsed ? (
                      <>
                        <ChevronDown className="h-3 w-3" />
                        <span>Expand</span>
                      </>
                    ) : (
                      <>
                        <ChevronUp className="h-3 w-3" />
                        <span>Collapse</span>
                      </>
                    )}
                  </button>
                }
              />
              <div
                id="play-mechanics-rail-body"
                className={
                  mobileRailCollapsed && !isPrinting ? 'hidden md:block print:block' : 'block'
                }
              >
                <SheetSkillsSection
                  mode="play"
                  abilities={sheet.abilities}
                  savingThrows={sheet.savingThrows}
                  skills={sheet.skills}
                  passivePerception={sheet.passivePerception}
                  passiveInsight={sheet.passiveInsight}
                  passiveInvestigation={sheet.passiveInvestigation}
                  senses={sheet.senses}
                  proficiencies={sheet.proficiencies}
                />
              </div>
            </aside>

            {/* Right Play Workspace (Combat Vitals + Tabbed Sheet) */}
            <div className="min-w-0 space-y-5 md:pb-5 print:pb-0">
              <SheetVitalsHeader {...vitalsHeaderProps} section="vitals-only" />
              {rightWorkspaceContent}
            </div>
          </div>
        </>
      ) : (
        <>
          <SheetVitalsHeader {...vitalsHeaderProps} section="full" />
          {rightWorkspaceContent}
        </>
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
