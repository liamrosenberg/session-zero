import { Suspense, lazy, useCallback, useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CharacterCompanion,
  CharacterSheet,
  CompanionCreatureType,
  CompanionEssence,
  WildShapeKnownForm,
} from '../types/character';
import type { MonsterIndexEntry } from '../types/monster';
import { generateCharacterId } from '../data/defaultCharacter';
import {
  ALL_FAMILIAR_FORMS,
  DRAKE_ESSENCES,
  FAMILIAR_CREATURE_TYPES,
  WILD_COMPANION_NOTE,
  applyFamiliarToCompanions,
  computeCompanionStats,
  createCompanionFromTemplate,
  dedupeFamiliarMonstersByEdition,
  detectFamiliarAccess,
  detectSuggestedCompanions,
  detectWildCompanionAccess,
  getFamiliarMonsterId,
  isFindFamiliarCompanion,
  isMonsterEligibleForFindFamiliar,
  isMonsterEligibleForWildCompanion,
  isPactOfTheChainFamiliarName,
  type SubclassPetTemplateId,
} from '../rules/companions';
import { WildShapeKnownFormsSection } from './WildShapeKnownFormsSection';
import { applyHpDelta } from '../engine/vitals';
import { useMonsterIndex } from '../hooks/useMonsterIndex';
import { useLazyMonsterStatBlock } from '../hooks/useLazyMonsterStatBlock';
import { MonsterSearchPicker } from './shared/MonsterSearchPicker';
import { FolioSectionRule } from './ui/FolioPrimitives';

const MonsterStatBlockPanel = lazy(() =>
  import('./MonsterStatBlockPanel').then((m) => ({ default: m.MonsterStatBlockPanel }))
);

interface CharacterCompanionsPanelProps {
  sheet: CharacterSheet;
  readOnly: boolean;
  campaignAllowedSources?: string[] | null;
  onUpdateCompanions?: (
    updater: (prev: CharacterCompanion[]) => CharacterCompanion[]
  ) => void;
  onExpendWildShape?: () => void;
  onUpdateWildShapeForms?: (nextForms: WildShapeKnownForm[]) => void;
  onTransformWildShape?: (
    form: WildShapeKnownForm,
    options: { expendUse: boolean; applyTempHp: boolean }
  ) => void;
  onRevertWildShape?: () => void;
  onSendCompanionToInitiative?: (
    comp: CharacterCompanion,
    computed: { ac: number; maxHp: number; monsterId?: string }
  ) => void;
}

export function CharacterCompanionsPanel({
  sheet,
  readOnly,
  campaignAllowedSources = null,
  onUpdateCompanions,
  onExpendWildShape,
  onUpdateWildShapeForms,
  onTransformWildShape,
  onRevertWildShape,
  onSendCompanionToInitiative,
}: CharacterCompanionsPanelProps) {
  const companions = sheet.state.companions ?? [];
  const suggestedTemplates = useMemo(() => detectSuggestedCompanions(sheet), [sheet]);
  const { hasPactOfTheChain } = useMemo(() => detectFamiliarAccess(sheet), [sheet]);
  const hasWildCompanion = useMemo(() => detectWildCompanionAccess(sheet), [sheet]);
  const wildShapeLimits = sheet.wildShapeLimits2024;
  const wildShapeRes = sheet.resources.find((r) => r.id === 'druid-wild-shape') ?? null;

  // Add Companion drawer state
  const [addOpen, setAddOpen] = useState(false);
  const [addMode, setAddMode] = useState<'monster' | 'familiar' | 'wild-companion' | 'custom'>(
    'monster'
  );
  const [wildCompQuery, setWildCompQuery] = useState('');
  const [selectedWildCompBeast, setSelectedWildCompBeast] = useState<MonsterIndexEntry | null>(
    null
  );
  const [familiarQuery, setFamiliarQuery] = useState('');
  const [selectedFamiliarMonster, setSelectedFamiliarMonster] =
    useState<MonsterIndexEntry | null>(null);
  const [changingFormCompId, setChangingFormCompId] = useState<string | null>(null);
  const [changeFormQuery, setChangeFormQuery] = useState('');
  const [monsterQuery, setMonsterQuery] = useState('');
  const [showAllSources, setShowAllSources] = useState(false);

  // Draft fields for manual add
  const [draftName, setDraftName] = useState('');
  const [draftAc, setDraftAc] = useState('12');
  const [draftMaxHp, setDraftMaxHp] = useState('10');
  const [draftNotes, setDraftNotes] = useState('');
  const [draftMonsterId, setDraftMonsterId] = useState<string | undefined>(undefined);
  const [draftFamiliarType, setDraftFamiliarType] = useState<CompanionCreatureType>(
    hasPactOfTheChain ? 'Fiend' : 'Fey'
  );

  // Inline HP & Temp HP controls
  const [hpDeltas, setHpDeltas] = useState<Record<string, string>>({});
  const [tempDrafts, setTempDrafts] = useState<Record<string, string>>({});
  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [editingNameDraft, setEditingNameDraft] = useState('');
  const [sentInitId, setSentInitId] = useState<string | null>(null);

  // Expandable full stat blocks for monsterId-backed companions
  const statLoader = useLazyMonsterStatBlock();

  const {
    filteredMonsters,
    loading: monsterLoading,
    error: monsterError,
    allowedSourceSet,
  } = useMonsterIndex({
    enabled: !readOnly && addOpen && addMode === 'monster',
    allowedSources: campaignAllowedSources,
    ignoreSourceFilter: showAllSources,
    search: monsterQuery,
    limit: 25,
  });

  const getWildCompSecondary = useCallback(
    (m: MonsterIndexEntry) => `${m.size} ${m.source} ${m.speed ?? ''}`,
    []
  );

  const {
    filteredMonsters: filteredWildCompBeasts,
    loading: wildCompLoading,
    error: wildCompError,
  } = useMonsterIndex({
    enabled: !readOnly && addOpen && addMode === 'wild-companion',
    allowedSources: campaignAllowedSources,
    ignoreSourceFilter: showAllSources,
    search: wildCompQuery,
    customFilter: isMonsterEligibleForWildCompanion,
    getSecondary: getWildCompSecondary,
    useDomainScore: false,
    limit: 30,
  });

  const getFamiliarSecondary = useCallback(
    (m: MonsterIndexEntry) => `${m.size} ${m.source} ${m.speed ?? ''} ${m.type}`,
    []
  );

  const familiarMonsterFilter = useCallback(
    (m: MonsterIndexEntry) =>
      isMonsterEligibleForFindFamiliar(m, sheet.state.ruleset, hasPactOfTheChain),
    [sheet.state.ruleset, hasPactOfTheChain]
  );

  const {
    filteredMonsters: rawFamiliarMonsters,
    loading: familiarLoading,
    error: familiarError,
  } = useMonsterIndex({
    enabled: !readOnly && ((addOpen && addMode === 'familiar') || Boolean(changingFormCompId)),
    allowedSources: campaignAllowedSources,
    ignoreSourceFilter: showAllSources,
    search: changingFormCompId ? changeFormQuery : familiarQuery,
    customFilter: familiarMonsterFilter,
    getSecondary: getFamiliarSecondary,
    useDomainScore: false,
    limit: 60,
  });

  const eligibleFamiliarMonsters = useMemo(
    () => dedupeFamiliarMonstersByEdition(rawFamiliarMonsters, sheet.state.ruleset).slice(0, 35),
    [rawFamiliarMonsters, sheet.state.ruleset]
  );

  const handleSummonWildCompanion = (expendWildShape: boolean) => {
    if (readOnly || !onUpdateCompanions) return;
    if (expendWildShape) {
      onExpendWildShape?.();
    }
    if (selectedWildCompBeast) {
      const created: CharacterCompanion = {
        id: generateCharacterId(),
        kind: 'familiar',
        templateId: 'wild-companion',
        summonSource: 'wild-companion',
        name: draftName.trim() || selectedWildCompBeast.name,
        form: selectedWildCompBeast.speed || selectedWildCompBeast.name.toLowerCase(),
        creatureType: 'Fey',
        monsterId: selectedWildCompBeast.id,
        currentHp: selectedWildCompBeast.hp,
        maxHp: selectedWildCompBeast.hp,
        tempHp: 0,
        ac: selectedWildCompBeast.ac,
        notes: WILD_COMPANION_NOTE,
        active: true,
      };
      onUpdateCompanions((prev) => [...prev, created]);
    } else {
      const created = createCompanionFromTemplate('wild-companion', sheet);
      if (draftName.trim()) created.name = draftName.trim();
      onUpdateCompanions((prev) => [...prev, created]);
    }
    setDraftName('');
    setSelectedWildCompBeast(null);
    setWildCompQuery('');
    setAddOpen(false);
  };

  const handleSummonTemplate = (templateId: SubclassPetTemplateId) => {
    if (readOnly || !onUpdateCompanions) return;
    if (templateId === 'wild-companion') {
      setAddMode('wild-companion');
      setAddOpen(true);
      return;
    }
    if (templateId === 'find-familiar') {
      setAddMode('familiar');
      setAddOpen(true);
      return;
    }
    const created = createCompanionFromTemplate(templateId, sheet);
    onUpdateCompanions((prev) => [...prev, created]);
  };

  const handleApplyFamiliarMonsterToCard = (
    comp: CharacterCompanion,
    monster: MonsterIndexEntry
  ) => {
    if (readOnly || !onUpdateCompanions) return;
    const oldBaseName = (comp.monsterId?.split('|')[0] || '').toLowerCase();
    const shouldRename = !oldBaseName || comp.name.trim().toLowerCase() === oldBaseName;
    const nextHp = Math.max(1, monster.hp || 1);
    onUpdateCompanions((prev) =>
      prev.map((c) => {
        if (c.id !== comp.id) return c;
        return {
          ...c,
          name: shouldRename ? monster.name : c.name,
          form: monster.speed || monster.name.toLowerCase(),
          monsterId: monster.id,
          ac: monster.ac,
          maxHp: nextHp,
          currentHp: nextHp,
        };
      })
    );
    setChangingFormCompId(null);
    setChangeFormQuery('');
    if (statLoader.activeTarget?.key === comp.id) {
      statLoader.openStatBlock({ key: comp.id, monsterId: monster.id });
    }
  };

  const handleAddManualCompanion = () => {
    if (readOnly || !onUpdateCompanions) return;

    if (addMode === 'familiar') {
      if (selectedFamiliarMonster) {
        const [, sourcePart] = selectedFamiliarMonster.id.split('|');
        const nextHp = Math.max(1, selectedFamiliarMonster.hp || 1);
        onUpdateCompanions((prev) =>
          applyFamiliarToCompanions(prev, {
            monsterId: selectedFamiliarMonster.id,
            monsterSource: sourcePart || selectedFamiliarMonster.source,
            monsterName: selectedFamiliarMonster.name,
            ...(draftName.trim() ? { customName: draftName.trim() } : {}),
            creatureType: draftFamiliarType,
            currentHp: nextHp,
            maxHp: nextHp,
            tempHp: 0,
            ac: selectedFamiliarMonster.ac,
            ...(selectedFamiliarMonster.speed ? { speed: selectedFamiliarMonster.speed } : {}),
            dismissed: false,
          })
        );
      } else {
        const fallback = createCompanionFromTemplate('find-familiar', sheet);
        const [, sourcePart] = (fallback.monsterId || 'Owl|XMM').split('|');
        onUpdateCompanions((prev) =>
          applyFamiliarToCompanions(prev, {
            monsterId: fallback.monsterId || 'Owl|XMM',
            monsterSource: sourcePart || (sheet.state.ruleset === '2024' ? 'XMM' : 'MM'),
            monsterName: fallback.name,
            ...(draftName.trim() ? { customName: draftName.trim() } : {}),
            creatureType: draftFamiliarType,
            currentHp: fallback.maxHp,
            maxHp: fallback.maxHp,
            tempHp: 0,
            ac: fallback.ac,
            dismissed: false,
          })
        );
      }
      setDraftName('');
      setDraftNotes('');
      setFamiliarQuery('');
      setSelectedFamiliarMonster(null);
      setAddOpen(false);
      return;
    }

    const cleanName = draftName.trim();
    if (!cleanName) return;
    const maxHp = Math.max(1, Math.floor(Number(draftMaxHp) || 1));
    const ac = Math.max(0, Math.floor(Number(draftAc) || 10));
    const created: CharacterCompanion = {
      id: generateCharacterId(),
      kind: 'custom',
      name: cleanName,
      ...(draftMonsterId ? { monsterId: draftMonsterId } : {}),
      ...(draftNotes.trim() ? { notes: draftNotes.trim() } : {}),
      currentHp: maxHp,
      maxHp,
      tempHp: 0,
      ac,
      active: true,
    };
    onUpdateCompanions((prev) => [...prev, created]);
    setDraftName('');
    setDraftAc('12');
    setDraftMaxHp('10');
    setDraftNotes('');
    setDraftMonsterId(undefined);
    setAddOpen(false);
  };

  const handleAdjustHp = (comp: CharacterCompanion, effectiveMaxHp: number, sign: -1 | 1) => {
    if (readOnly || !onUpdateCompanions) return;
    const raw = hpDeltas[comp.id] ?? '5';
    const amt = Math.max(0, Math.floor(Number(raw) || 0));
    if (amt <= 0) return;

    onUpdateCompanions((prev) =>
      prev.map((c) => {
        if (c.id !== comp.id) return c;
        const { currentHp: nextHp, tempHp: nextTemp } = applyHpDelta(
          {
            currentHp: Math.min(effectiveMaxHp, c.currentHp),
            maxHp: effectiveMaxHp,
            tempHp: Math.max(0, c.tempHp || 0),
          },
          sign < 0 ? 'damage' : 'heal',
          amt
        );
        return { ...c, currentHp: nextHp, maxHp: effectiveMaxHp, tempHp: nextTemp };
      })
    );
  };

  const handleCommitTempHp = (comp: CharacterCompanion) => {
    const raw = tempDrafts[comp.id];
    setTempDrafts((prev) => {
      if (!(comp.id in prev)) return prev;
      const copy = { ...prev };
      delete copy[comp.id];
      return copy;
    });
    if (readOnly || !onUpdateCompanions || raw === undefined) return;
    const nextTemp = raw.trim() === '' ? 0 : Math.max(0, Math.floor(Number(raw) || 0));
    if (nextTemp !== comp.tempHp) {
      onUpdateCompanions((prev) =>
        prev.map((c) => (c.id === comp.id ? { ...c, tempHp: nextTemp } : c))
      );
    }
  };

  const handleResetHp = (comp: CharacterCompanion, effectiveMaxHp: number, recTemp = 0) => {
    if (readOnly || !onUpdateCompanions) return;
    onUpdateCompanions((prev) =>
      prev.map((c) =>
        c.id === comp.id
          ? { ...c, currentHp: effectiveMaxHp, maxHp: effectiveMaxHp, tempHp: recTemp }
          : c
      )
    );
  };

  const handleChangeForm = (comp: CharacterCompanion, nextForm: string) => {
    if (readOnly || !onUpdateCompanions) return;
    onUpdateCompanions((prev) =>
      prev.map((c) => {
        if (c.id !== comp.id) return c;
        if (c.kind === 'familiar' || c.templateId === 'find-familiar') {
          const formObj = ALL_FAMILIAR_FORMS.find((f) => f.id === nextForm);
          if (!formObj) return { ...c, form: nextForm };
          const oldFormObj = ALL_FAMILIAR_FORMS.find((f) => f.id === c.form);
          const shouldRename = !oldFormObj || c.name.toLowerCase() === oldFormObj.label.toLowerCase();
          return {
            ...c,
            form: formObj.id,
            name: shouldRename ? formObj.label : c.name,
            monsterId: getFamiliarMonsterId(formObj, sheet.state.ruleset),
            ac: formObj.ac,
            maxHp: formObj.hp,
            currentHp: formObj.hp,
          };
        }
        const updated: CharacterCompanion = { ...c, form: nextForm };
        const computed = computeCompanionStats(updated, sheet);
        return {
          ...updated,
          ac: computed.ac,
          maxHp: computed.maxHp,
          currentHp: Math.min(c.currentHp, computed.maxHp),
        };
      })
    );
  };

  const handleChangeCreatureType = (comp: CharacterCompanion, nextType: CompanionCreatureType) => {
    if (readOnly || !onUpdateCompanions) return;
    onUpdateCompanions((prev) =>
      prev.map((c) => (c.id === comp.id ? { ...c, creatureType: nextType } : c))
    );
  };

  const handleChangeEssence = (comp: CharacterCompanion, nextEssence: CompanionEssence) => {
    if (readOnly || !onUpdateCompanions) return;
    onUpdateCompanions((prev) =>
      prev.map((c) => (c.id === comp.id ? { ...c, essence: nextEssence } : c))
    );
  };

  const handleToggleActive = (comp: CharacterCompanion) => {
    if (readOnly || !onUpdateCompanions) return;
    onUpdateCompanions((prev) =>
      prev.map((c) => (c.id === comp.id ? { ...c, active: !c.active } : c))
    );
  };

  const handleDeleteCompanion = (comp: CharacterCompanion) => {
    if (readOnly || !onUpdateCompanions) return;
    if (statLoader.activeTarget?.key === comp.id) statLoader.closeStatBlock();
    if (editingNameId === comp.id) setEditingNameId(null);
    onUpdateCompanions((prev) => prev.filter((c) => c.id !== comp.id));
  };

  const handleCommitRename = (comp: CharacterCompanion) => {
    if (readOnly || !onUpdateCompanions) {
      setEditingNameId(null);
      return;
    }
    const cleaned = editingNameDraft.trim();
    setEditingNameId(null);
    if (!cleaned || cleaned === comp.name) return;
    onUpdateCompanions((prev) =>
      prev.map((c) => (c.id === comp.id ? { ...c, name: cleaned } : c))
    );
  };

  const handleResummonWildCompanion = (comp: CharacterCompanion, maxHp: number) => {
    if (readOnly || !onUpdateCompanions) return;
    onUpdateCompanions((prev) =>
      prev.map((c) =>
        c.id === comp.id ? { ...c, active: true, currentHp: maxHp, maxHp } : c
      )
    );
    onExpendWildShape?.();
  };

  const handleSendToInitiative = (
    comp: CharacterCompanion,
    computed: { ac: number; maxHp: number; monsterId?: string }
  ) => {
    if (!onSendCompanionToInitiative) return;
    onSendCompanionToInitiative(comp, computed);
    setSentInitId(comp.id);
    window.setTimeout(() => {
      setSentInitId((prev) => (prev === comp.id ? null : prev));
    }, 2200);
  };

  const handleToggleStatBlock = (compId: string, monsterId: string) => {
    statLoader.openStatBlock({ key: compId, monsterId }, { toggle: true });
  };

  // Read-only sheet with no companions and no Wild Shape: hide cleanly
  if (readOnly && companions.length === 0 && !wildShapeLimits.unlocked) {
    return null;
  }

  return (
    <div className="space-y-4">
      {wildShapeLimits.unlocked && (
        <WildShapeKnownFormsSection
          sheet={sheet}
          readOnly={readOnly}
          showTransformControls
          campaignAllowedSources={campaignAllowedSources}
          onUpdateWildShapeForms={onUpdateWildShapeForms}
          onTransformWildShape={onTransformWildShape}
          onRevertWildShape={onRevertWildShape}
        />
      )}

      {(!readOnly || companions.length > 0) && (
      <section className={`space-y-3 ${companions.length === 0 ? 'print:hidden' : ''}`}>
      <FolioSectionRule
        as="h3"
        title="Companions & Familiars"
        subtitle={companions.length > 0 ? `(${companions.length})` : undefined}
        rightSlot={
          !readOnly && onUpdateCompanions ? (
            <div className="flex flex-wrap items-center gap-1.5 print:hidden">
              {suggestedTemplates.map((tpl) => (
                <button
                  key={tpl.templateId}
                  type="button"
                  onClick={() => handleSummonTemplate(tpl.templateId)}
                  title={tpl.subtitle}
                  className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-paper-inset)]"
                >
                  <Sparkles className="h-3 w-3 text-[var(--folio-ink-muted)]" />
                  + {tpl.buttonLabel}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setAddOpen((v) => !v)}
                className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink-muted)] transition-colors hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
              >
                <Plus className="h-3 w-3" />
                {addOpen ? 'Close' : 'Add Companion'}
              </button>
            </div>
          ) : undefined
        }
      />

      {/* Manual Add Companion Drawer */}
      {!readOnly && addOpen && (
        <div className="space-y-3 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] p-3 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--folio-rule)] pb-2">
            <div className="inline-flex flex-wrap overflow-hidden rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] text-[10px]">
              <button
                type="button"
                onClick={() => setAddMode('monster')}
                className={`px-2 py-0.5 font-medium transition-colors ${
                  addMode === 'monster'
                    ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                    : 'text-[var(--folio-ink-muted)] hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]'
                }`}
              >
                5etools Monster / Mount
              </button>
              {hasWildCompanion && (
                <button
                  type="button"
                  onClick={() => setAddMode('wild-companion')}
                  className={`border-l border-[var(--folio-rule)] px-2 py-0.5 font-medium transition-colors ${
                    addMode === 'wild-companion'
                      ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                      : 'text-[var(--folio-ink-muted)] hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]'
                  }`}
                >
                  Wild Companion (Fey)
                </button>
              )}
              <button
                type="button"
                onClick={() => setAddMode('familiar')}
                className={`border-l border-[var(--folio-rule)] px-2 py-0.5 font-medium transition-colors ${
                  addMode === 'familiar'
                    ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                    : 'text-[var(--folio-ink-muted)] hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]'
                }`}
              >
                Find Familiar
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddMode('custom');
                  setDraftMonsterId(undefined);
                }}
                className={`border-l border-[var(--folio-rule)] px-2 py-0.5 font-medium transition-colors ${
                  addMode === 'custom'
                    ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                    : 'text-[var(--folio-ink-muted)] hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]'
                }`}
              >
                Custom Pet
              </button>
            </div>
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              aria-label="Close add companion panel"
              className="rounded-[2px] p-0.5 text-[var(--folio-ink-faint)] hover:text-[var(--folio-ink)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {addMode === 'wild-companion' ? (
            <div className="space-y-2.5">
              <p className="text-[11px] italic text-[var(--folio-ink-muted)]">
                {WILD_COMPANION_NOTE}. Choose any{' '}
                <strong className="font-semibold not-italic text-[var(--folio-ink)]">
                  CR 0 Beast
                </strong>{' '}
                (summoned with the{' '}
                <strong className="font-semibold not-italic text-[var(--folio-ink)]">Fey</strong>{' '}
                creature type).
              </p>
              <MonsterSearchPicker
                monsters={filteredWildCompBeasts}
                loading={wildCompLoading}
                error={wildCompError}
                query={wildCompQuery}
                onQueryChange={setWildCompQuery}
                placeholder="Search CR 0 Beast (e.g. Owl, Cat, Raven, Hawk, Spider, Weasel)..."
                hasSourceFilter={Boolean(allowedSourceSet)}
                showAllSources={showAllSources}
                onToggleShowAllSources={() => setShowAllSources((v) => !v)}
                selectedMonsterId={selectedWildCompBeast?.id ?? null}
                onSelectMonster={(m) => {
                  setSelectedWildCompBeast(m);
                  if (!draftName.trim()) setDraftName(m.name);
                }}
                loadingLabel="Loading CR 0 Beasts..."
                emptyLabel="No matching CR 0 Beasts."
                listMaxHeightClass="max-h-36"
                renderRowPrimary={(m) => (
                  <span className="truncate">
                    <strong className="font-medium text-[var(--folio-ink)]">{m.name}</strong>{' '}
                    <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                      ({m.source} · CR 0 · Fey)
                    </span>
                  </span>
                )}
              />
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-[160px] flex-1">
                  <label className="font-folio-mono mb-1 block text-[10px] uppercase tracking-[0.06em] text-[var(--folio-ink-muted)]">
                    Custom Name (optional)
                  </label>
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder={selectedWildCompBeast?.name ?? 'e.g. Pip (Owl)'}
                    className="folio-pencil-box w-full px-2 py-1.5 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)]"
                  />
                </div>
                <button
                  type="button"
                  disabled={Boolean(wildShapeRes && wildShapeRes.remaining <= 0)}
                  onClick={() => handleSummonWildCompanion(true)}
                  className="rounded-[2px] border border-[var(--folio-ink)] bg-[var(--folio-ink)] px-2.5 py-1.5 text-xs font-medium text-[var(--folio-paper)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Summon (Expend 1 Wild Shape
                  {wildShapeRes ? ` · ${wildShapeRes.remaining} left` : ''})
                </button>
                <button
                  type="button"
                  onClick={() => handleSummonWildCompanion(false)}
                  className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2.5 py-1.5 text-xs font-medium text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-paper-inset)]"
                >
                  Summon (Spell Slot)
                </button>
              </div>
            </div>
          ) : addMode === 'familiar' ? (
            <div className="space-y-2.5">
              <p className="text-[11px] italic text-[var(--folio-ink-muted)]">
                {sheet.state.ruleset === '2024' ? (
                  <>
                    <strong className="font-semibold not-italic text-[var(--folio-ink)]">
                      2024 Find Familiar:
                    </strong>{' '}
                    choose any{' '}
                    <strong className="font-semibold not-italic text-[var(--folio-ink)]">
                      CR 0 Beast
                    </strong>
                    {hasPactOfTheChain ? ' or one of the 8 Pact of the Chain forms' : ''} as a{' '}
                    <strong className="font-semibold not-italic text-[var(--folio-ink)]">
                      Celestial, Fey, or Fiend
                    </strong>
                    .
                  </>
                ) : (
                  <>
                    <strong className="font-semibold not-italic text-[var(--folio-ink)]">
                      2014 Find Familiar:
                    </strong>{' '}
                    choose one of the 15 PHB forms
                    {hasPactOfTheChain
                      ? ' or a Pact of the Chain form (Imp, Pseudodragon, Quasit, Sprite)'
                      : ''}{' '}
                    as a{' '}
                    <strong className="font-semibold not-italic text-[var(--folio-ink)]">
                      Celestial, Fey, or Fiend
                    </strong>
                    .
                  </>
                )}
              </p>
              <MonsterSearchPicker
                monsters={eligibleFamiliarMonsters}
                loading={familiarLoading}
                error={familiarError}
                query={familiarQuery}
                onQueryChange={setFamiliarQuery}
                placeholder={
                  sheet.state.ruleset === '2024'
                    ? hasPactOfTheChain
                      ? 'Search CR 0 Beast or Chain form (Owl, Cat, Imp, Sphinx of Wonder...)'
                      : 'Search any CR 0 Beast (Owl, Cat, Raven, Badger, Spider...)'
                    : hasPactOfTheChain
                      ? 'Search PHB or Chain form (Owl, Cat, Imp, Pseudodragon, Quasit, Sprite...)'
                      : 'Search PHB familiar form (Owl, Cat, Raven, Bat, Spider...)'
                }
                searchAriaLabel="Search Find Familiar forms"
                showClearButton
                hasSourceFilter={Boolean(allowedSourceSet)}
                showAllSources={showAllSources}
                onToggleShowAllSources={() => setShowAllSources((v) => !v)}
                selectedMonsterId={selectedFamiliarMonster?.id ?? null}
                onSelectMonster={(m) => {
                  setSelectedFamiliarMonster(m);
                  if (!draftName.trim()) setDraftName(m.name);
                }}
                loadingLabel="Loading eligible familiar forms..."
                emptyLabel="No matching familiar forms."
                listMaxHeightClass="max-h-36"
                renderRowPrimary={(m) => {
                  const isChain = isPactOfTheChainFamiliarName(m.name, sheet.state.ruleset);
                  return (
                    <span className="flex min-w-0 items-center gap-1.5 truncate">
                      <strong className="truncate font-medium text-[var(--folio-ink)]">
                        {m.name}
                      </strong>
                      {isChain && (
                        <span className="font-folio-mono shrink-0 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1 text-[9px] text-[var(--folio-ink)]">
                          Chain
                        </span>
                      )}
                      <span className="font-folio-mono shrink-0 text-[10px] text-[var(--folio-ink-muted)]">
                        ({m.source} · CR {m.cr})
                      </span>
                    </span>
                  );
                }}
              />
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-[120px]">
                  <label className="font-folio-mono mb-1 block text-[10px] uppercase tracking-[0.06em] text-[var(--folio-ink-muted)]">
                    Creature Type
                  </label>
                  <select
                    value={draftFamiliarType}
                    onChange={(e) => setDraftFamiliarType(e.target.value as CompanionCreatureType)}
                    className="folio-pencil-box w-full px-2 py-1.5 text-xs text-[var(--folio-ink)] outline-none"
                  >
                    {FAMILIAR_CREATURE_TYPES.map((ct) => (
                      <option key={ct} value={ct}>
                        {ct}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-w-[150px] flex-1">
                  <label className="font-folio-mono mb-1 block text-[10px] uppercase tracking-[0.06em] text-[var(--folio-ink-muted)]">
                    Custom Name (optional)
                  </label>
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder={selectedFamiliarMonster?.name ?? 'e.g. Hoot'}
                    className="folio-pencil-box w-full px-2 py-1.5 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)]"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddManualCompanion}
                  className="rounded-[2px] border border-[var(--folio-ink)] bg-[var(--folio-ink)] px-3 py-1.5 text-xs font-medium text-[var(--folio-paper)] transition-opacity hover:opacity-90"
                >
                  {selectedFamiliarMonster
                    ? `Summon ${selectedFamiliarMonster.name}`
                    : 'Summon Familiar'}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {addMode === 'monster' && (
                <MonsterSearchPicker
                  monsters={filteredMonsters}
                  loading={monsterLoading}
                  error={monsterError}
                  query={monsterQuery}
                  onQueryChange={setMonsterQuery}
                  placeholder="Search mount, summon, or creature (e.g. Warhorse, Wolf, Mastiff)..."
                  hasSourceFilter={Boolean(allowedSourceSet)}
                  showAllSources={showAllSources}
                  onToggleShowAllSources={() => setShowAllSources((v) => !v)}
                  selectedMonsterId={draftMonsterId ?? null}
                  onSelectMonster={(m) => {
                    setDraftName(m.name);
                    setDraftAc(String(m.ac));
                    setDraftMaxHp(String(m.hp));
                    setDraftMonsterId(m.id);
                  }}
                  emptyLabel="No matching creatures."
                  listMaxHeightClass="max-h-36"
                />
              )}

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-12">
                <div className="col-span-2 sm:col-span-4">
                  <label className="font-folio-mono mb-1 block text-[10px] uppercase tracking-[0.06em] text-[var(--folio-ink-muted)]">
                    Name
                  </label>
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder="Companion name..."
                    className="folio-pencil-box w-full px-2 py-1.5 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="font-folio-mono mb-1 block text-[10px] uppercase tracking-[0.06em] text-[var(--folio-ink-muted)]">
                    AC
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={draftAc}
                    onChange={(e) => setDraftAc(e.target.value)}
                    className="folio-pencil-box font-folio-mono w-full px-2 py-1.5 text-center text-xs text-[var(--folio-ink)] outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="font-folio-mono mb-1 block text-[10px] uppercase tracking-[0.06em] text-[var(--folio-ink-muted)]">
                    Max HP
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={draftMaxHp}
                    onChange={(e) => setDraftMaxHp(e.target.value)}
                    className="folio-pencil-box font-folio-mono w-full px-2 py-1.5 text-center text-xs text-[var(--folio-ink)] outline-none"
                  />
                </div>
                <div className="col-span-2 sm:col-span-2">
                  <label className="font-folio-mono mb-1 block text-[10px] uppercase tracking-[0.06em] text-[var(--folio-ink-muted)]">
                    Notes
                  </label>
                  <input
                    type="text"
                    value={draftNotes}
                    onChange={(e) => setDraftNotes(e.target.value)}
                    placeholder="Optional..."
                    className="folio-pencil-box w-full px-2 py-1.5 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)]"
                  />
                </div>
                <div className="col-span-2 flex items-end sm:col-span-2">
                  <button
                    type="button"
                    disabled={!draftName.trim()}
                    onClick={handleAddManualCompanion}
                    className="w-full rounded-[2px] border border-[var(--folio-ink)] bg-[var(--folio-ink)] px-2.5 py-1.5 text-xs font-medium text-[var(--folio-paper)] transition-opacity hover:opacity-90 disabled:opacity-40"
                  >
                    Add
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Companion Cards */}
      {companions.length > 0 && (
        <div className="divide-y divide-[var(--folio-rule)]">
          {companions.map((comp) => {
            const computed = computeCompanionStats(comp, sheet);
            const effectiveMaxHp = computed.maxHp;
            const displayHp = Math.min(effectiveMaxHp, comp.currentHp);
            const deltaVal = hpDeltas[comp.id] ?? '5';
            const isEditingTemp = comp.id in tempDrafts;
            const isStatExpanded = Boolean(
              computed.monsterId && statLoader.activeTarget?.key === comp.id
            );

            return (
              <div
                key={comp.id}
                className={`py-3 first:pt-0 last:pb-0 transition-opacity ${
                  comp.active ? '' : 'opacity-65'
                }`}
              >
                {/* Top Row: Name, Badges, Selectors, Active/Delete */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!readOnly && editingNameId === comp.id ? (
                        <input
                          type="text"
                          autoFocus
                          value={editingNameDraft}
                          onChange={(e) => setEditingNameDraft(e.target.value)}
                          onBlur={() => handleCommitRename(comp)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              handleCommitRename(comp);
                            } else if (e.key === 'Escape') {
                              setEditingNameId(null);
                            }
                          }}
                          className="folio-pencil-box px-1.5 py-0.5 text-sm font-semibold text-[var(--folio-ink)] outline-none"
                        />
                      ) : (
                        <span className="font-folio-display inline-flex items-center gap-1 text-base font-semibold text-[var(--folio-ink)]">
                          {comp.name}
                          {!readOnly && onUpdateCompanions && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingNameId(comp.id);
                                setEditingNameDraft(comp.name);
                              }}
                              title={`Rename ${comp.name}`}
                              className="rounded-[2px] p-0.5 text-[var(--folio-ink-faint)] transition-colors hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)] print:hidden"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          )}
                        </span>
                      )}
                      <span className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 text-[9px] text-[var(--folio-ink-muted)]">
                        {computed.typeBadge}
                      </span>
                      {(comp.summonSource === 'wild-companion' ||
                        comp.templateId === 'wild-companion') && (
                        <span
                          title="2024 Wild Companion overrides the Beast's creature type to Fey"
                          className="font-folio-mono rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 text-[9px] font-semibold text-[var(--folio-ink)]"
                        >
                          Fey
                        </span>
                      )}
                      {!comp.active && (
                        <span className="font-folio-mono rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-1.5 text-[9px] uppercase text-[var(--folio-accent)]">
                          {isFindFamiliarCompanion(comp) ? 'In Pocket Dimension' : 'Dismissed'}
                        </span>
                      )}
                    </div>
                    {(comp.summonSource === 'wild-companion' ||
                      comp.templateId === 'wild-companion') && (
                      <p className="text-[10px] italic text-[var(--folio-ink-muted)]">
                        {WILD_COMPANION_NOTE}
                      </p>
                    )}

                    {/* Dynamic Form / Creature Type / Essence Selectors */}
                    {!readOnly &&
                      (computed.formOptions ||
                        computed.supportsFamiliarCreatureType ||
                        computed.supportsEssence) && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5 print:hidden">
                          {computed.formOptions && (
                            <select
                              aria-label={`${comp.name} form`}
                              value={comp.form ?? computed.formOptions[0].value}
                              onChange={(e) => handleChangeForm(comp, e.target.value)}
                              className="folio-pencil-box px-1.5 py-0.5 text-[11px] text-[var(--folio-ink)] outline-none"
                            >
                              {computed.formOptions.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          )}
                          {computed.supportsFamiliarCreatureType && (
                            <select
                              aria-label={`${comp.name} creature type`}
                              value={comp.creatureType ?? 'Fey'}
                              onChange={(e) =>
                                handleChangeCreatureType(
                                  comp,
                                  e.target.value as CompanionCreatureType
                                )
                              }
                              className="folio-pencil-box px-1.5 py-0.5 text-[11px] text-[var(--folio-ink)] outline-none"
                            >
                              {FAMILIAR_CREATURE_TYPES.map((ct) => (
                                <option key={ct} value={ct}>
                                  {ct}
                                </option>
                              ))}
                            </select>
                          )}
                          {isFindFamiliarCompanion(comp) && (
                            <button
                              type="button"
                              onClick={() => {
                                setChangeFormQuery('');
                                setChangingFormCompId((prev) => (prev === comp.id ? null : comp.id));
                              }}
                              className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-1.5 py-0.5 text-[10px] text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-paper-inset)]"
                            >
                              <RefreshCw className="h-2.5 w-2.5" />
                              {changingFormCompId === comp.id ? 'Cancel Form' : 'Search Form'}
                            </button>
                          )}
                          {computed.supportsEssence && (
                            <select
                              aria-label={`${comp.name} draconic essence`}
                              value={comp.essence ?? 'Fire'}
                              onChange={(e) =>
                                handleChangeEssence(comp, e.target.value as CompanionEssence)
                              }
                              className="folio-pencil-box px-1.5 py-0.5 text-[11px] text-[var(--folio-ink)] outline-none"
                            >
                              {DRAKE_ESSENCES.map((es) => (
                                <option key={es} value={es}>
                                  Essence: {es}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      )}
                  </div>

                  {/* Right Actions: Send to Initiative, Dismiss/Summon & Delete */}
                  {!readOnly && (
                    <div className="flex shrink-0 flex-wrap items-center gap-1 print:hidden">
                      {onSendCompanionToInitiative && (
                        <button
                          type="button"
                          onClick={() =>
                            handleSendToInitiative(comp, {
                              ac: computed.ac,
                              maxHp: effectiveMaxHp,
                              monsterId: computed.monsterId,
                            })
                          }
                          title={`Add ${comp.name} to Campaign Initiative Tracker`}
                          className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-paper-inset)]"
                        >
                          <Swords className="h-2.5 w-2.5" />
                          {sentInitId === comp.id ? 'Added!' : 'Send to Initiative'}
                        </button>
                      )}
                      {!comp.active &&
                        (comp.summonSource === 'wild-companion' ||
                          comp.templateId === 'wild-companion') &&
                        onExpendWildShape && (
                          <button
                            type="button"
                            disabled={Boolean(wildShapeRes && wildShapeRes.remaining <= 0)}
                            onClick={() => handleResummonWildCompanion(comp, effectiveMaxHp)}
                            title="Re-summon via Wild Companion (expends 1 Wild Shape use)"
                            className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-ink)] bg-[var(--folio-ink)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--folio-paper)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Sparkles className="h-2.5 w-2.5" />
                            Summon (1 WS)
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() => handleToggleActive(comp)}
                        title={
                          isFindFamiliarCompanion(comp)
                            ? comp.active
                              ? 'Temporarily dismiss familiar into a pocket dimension'
                              : 'Cause familiar to reappear within 30 ft.'
                            : comp.active
                              ? 'Dismiss companion (e.g. pocket dimension)'
                              : 'Summon / activate companion'
                        }
                        className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1.5 py-0.5 text-[10px] text-[var(--folio-ink-muted)] transition-colors hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
                      >
                        {comp.active ? (
                          <>
                            <EyeOff className="h-2.5 w-2.5" />
                            {isFindFamiliarCompanion(comp) ? 'Pocket Dim.' : 'Dismiss'}
                          </>
                        ) : (
                          <>
                            <Eye className="h-2.5 w-2.5" />
                            {isFindFamiliarCompanion(comp) ? 'Reappear' : 'Summon'}
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCompanion(comp)}
                        title={`Remove ${comp.name}`}
                        className="rounded-[2px] p-1 text-[var(--folio-ink-faint)] transition-colors hover:bg-[var(--folio-accent-soft)] hover:text-[var(--folio-accent)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Inline Change Familiar Form Picker (shared MonsterSearchPicker) */}
                {!readOnly && changingFormCompId === comp.id && isFindFamiliarCompanion(comp) && (
                  <div className="mt-2.5 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] p-2.5 print:hidden">
                    <MonsterSearchPicker
                      monsters={eligibleFamiliarMonsters}
                      loading={familiarLoading}
                      error={familiarError}
                      query={changeFormQuery}
                      onQueryChange={setChangeFormQuery}
                      placeholder={
                        sheet.state.ruleset === '2024'
                          ? 'Change familiar to any CR 0 Beast...'
                          : 'Change familiar to any PHB form...'
                      }
                      searchAriaLabel={`Search new form for ${comp.name}`}
                      showClearButton
                      hasSourceFilter={Boolean(allowedSourceSet)}
                      showAllSources={showAllSources}
                      onToggleShowAllSources={() => setShowAllSources((v) => !v)}
                      selectedMonsterId={comp.monsterId ?? null}
                      onSelectMonster={(m) => handleApplyFamiliarMonsterToCard(comp, m)}
                      loadingLabel="Loading eligible familiar forms..."
                      emptyLabel="No matching familiar forms."
                      listMaxHeightClass="max-h-36"
                      renderRowPrimary={(m) => {
                        const isChain = isPactOfTheChainFamiliarName(m.name, sheet.state.ruleset);
                        return (
                          <span className="flex min-w-0 items-center gap-1.5 truncate">
                            <strong className="truncate font-medium text-[var(--folio-ink)]">
                              {m.name}
                            </strong>
                            {isChain && (
                              <span className="font-folio-mono shrink-0 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1 text-[9px] text-[var(--folio-ink)]">
                                Chain
                              </span>
                            )}
                            <span className="font-folio-mono shrink-0 text-[10px] text-[var(--folio-ink-muted)]">
                              ({m.source} · CR {m.cr})
                            </span>
                          </span>
                        );
                      }}
                    />
                  </div>
                )}

                {/* Vitals Row: AC, Speed, Interactive HP / Temp HP */}
                <div className="folio-pencil-box mt-2.5 flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 text-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-folio-mono inline-flex items-center gap-1 text-[11px] text-[var(--folio-ink-muted)]">
                      <Shield className="h-3 w-3 text-[var(--folio-ink-faint)]" />
                      AC <strong className="text-[var(--folio-ink)]">{computed.ac}</strong>
                    </span>
                    <span className="text-[11px] text-[var(--folio-ink-muted)]">
                      Speed <span className="text-[var(--folio-ink)]">{computed.speed}</span>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-folio-mono text-xs text-[var(--folio-ink)] tabular-nums">
                      HP <strong>{displayHp}</strong>
                      <span className="text-[var(--folio-ink-muted)]">/{effectiveMaxHp}</span>
                    </span>

                    {!readOnly ? (
                      isEditingTemp ? (
                        <input
                          type="number"
                          min={0}
                          autoFocus
                          aria-label={`${comp.name} temp HP`}
                          value={tempDrafts[comp.id]}
                          onChange={(e) =>
                            setTempDrafts((prev) => ({ ...prev, [comp.id]: e.target.value }))
                          }
                          onBlur={() => handleCommitTempHp(comp)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              handleCommitTempHp(comp);
                              e.currentTarget.blur();
                            } else if (e.key === 'Escape') {
                              setTempDrafts((prev) => {
                                const copy = { ...prev };
                                delete copy[comp.id];
                                return copy;
                              });
                              e.currentTarget.blur();
                            }
                          }}
                          className="font-folio-mono w-11 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-1 py-0 text-center text-[11px] text-[var(--folio-ink)] outline-none"
                        />
                      ) : comp.tempHp > 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setTempDrafts((prev) => ({ ...prev, [comp.id]: String(comp.tempHp) }))
                          }
                          title="Click to edit Temp HP"
                          className="font-folio-mono rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-1.5 text-[10px] text-[var(--folio-ink)] hover:bg-[var(--folio-paper-elevated)]"
                        >
                          +{comp.tempHp} THP
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setTempDrafts((prev) => ({ ...prev, [comp.id]: '0' }))
                          }
                          title="Set Temp HP"
                          className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1 text-[9px] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)] print:hidden"
                        >
                          +THP
                        </button>
                      )
                    ) : comp.tempHp > 0 ? (
                      <span className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1.5 text-[10px] text-[var(--folio-ink)]">
                        +{comp.tempHp} THP
                      </span>
                    ) : null}

                    {!readOnly && (
                      <div className="flex items-center gap-1 print:hidden">
                        <input
                          type="number"
                          min={1}
                          value={deltaVal}
                          onChange={(e) =>
                            setHpDeltas((prev) => ({ ...prev, [comp.id]: e.target.value }))
                          }
                          aria-label={`HP delta for ${comp.name}`}
                          className="font-folio-mono w-10 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1 py-0.5 text-center text-[11px] text-[var(--folio-ink)] outline-none focus:border-[var(--folio-rule-strong)]"
                        />
                        <button
                          type="button"
                          onClick={() => handleAdjustHp(comp, effectiveMaxHp, -1)}
                          className="rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--folio-accent)] transition-opacity hover:opacity-85"
                        >
                          Dmg
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAdjustHp(comp, effectiveMaxHp, 1)}
                          className="rounded-[2px] border border-[var(--folio-ink)] bg-[var(--folio-ink)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--folio-paper)] transition-opacity hover:opacity-90"
                        >
                          Heal
                        </button>
                        {(displayHp < effectiveMaxHp ||
                          comp.tempHp !== (computed.recommendedTempHp ?? 0)) && (
                          <button
                            type="button"
                            onClick={() =>
                              handleResetHp(comp, effectiveMaxHp, computed.recommendedTempHp ?? 0)
                            }
                            title="Restore to full HP"
                            className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-1 text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
                          >
                            <RotateCcw className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Immunities */}
                {computed.immunities && computed.immunities.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-baseline gap-x-1.5 text-[11px]">
                    <span className="font-folio-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--folio-ink-muted)]">
                      Immune:
                    </span>
                    <span className="text-[var(--folio-ink)]">
                      {computed.immunities.join(' · ')}
                    </span>
                  </div>
                )}

                {/* Attacks */}
                {computed.attacks.length > 0 && (
                  <div className="mt-2 divide-y divide-[var(--folio-rule)] border-t border-[var(--folio-rule)]">
                    {computed.attacks.map((atk) => (
                      <div key={`${comp.id}-atk-${atk.name}`} className="py-1.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--folio-ink)]">
                            <Swords className="h-3 w-3 text-[var(--folio-ink-faint)]" />
                            {atk.name}
                          </span>
                          <span className="font-folio-mono text-[11px] text-[var(--folio-ink)]">
                            {atk.toHit ? `${atk.toHit} to hit · ` : ''}
                            {atk.damage}
                          </span>
                        </div>
                        {atk.notes && (
                          <p className="mt-0.5 text-[11px] italic text-[var(--folio-ink-muted)]">
                            {atk.notes}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Traits / Actions / Reactions */}
                {computed.traits.length > 0 && (
                  <div className="mt-2 space-y-1 text-[11px] leading-relaxed text-[var(--folio-ink-muted)]">
                    {computed.traits.map((tr) => (
                      <div key={`${comp.id}-tr-${tr.name}`}>
                        <span className="font-semibold italic text-[var(--folio-ink)]">
                          {tr.name}
                        </span>
                        {tr.kind === 'reaction' && (
                          <span className="font-folio-mono ml-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1 text-[9px] uppercase text-[var(--folio-ink-muted)]">
                            Reaction
                          </span>
                        )}
                        {tr.kind === 'action' && (
                          <span className="font-folio-mono ml-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1 text-[9px] uppercase text-[var(--folio-ink-muted)]">
                            Action
                          </span>
                        )}
                        <span className="text-[var(--folio-ink-faint)]">. </span>
                        <span className="text-[var(--folio-ink)]">{tr.text}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Expandable Full 5etools Stat Block (Lazy-loaded for monsterId-backed companions) */}
                {computed.monsterId && (
                  <div className="mt-2.5 border-t border-[var(--folio-rule)] pt-2">
                    <button
                      type="button"
                      onClick={() => handleToggleStatBlock(comp.id, computed.monsterId!)}
                      className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--folio-ink)] transition-colors hover:text-[var(--folio-accent)] print:hidden"
                    >
                      <BookOpen className="h-3 w-3 text-[var(--folio-ink-muted)]" />
                      <span>{isStatExpanded ? 'Hide Full Stat Block' : 'View Full Stat Block'}</span>
                      {isStatExpanded ? (
                        <ChevronUp className="h-3 w-3 text-[var(--folio-ink-faint)]" />
                      ) : (
                        <ChevronDown className="h-3 w-3 text-[var(--folio-ink-faint)]" />
                      )}
                    </button>

                    {isStatExpanded && (
                      <div className="mt-2">
                        <Suspense
                          fallback={
                            <div className="py-4 text-center text-xs text-[var(--folio-ink-muted)]">
                              Loading stat block...
                            </div>
                          }
                        >
                          <MonsterStatBlockPanel
                            embedded
                            showDmBadge={false}
                            combatantName={comp.name}
                            creatureTypeOverride={
                              comp.kind === 'familiar' ? comp.creatureType ?? 'Fey' : undefined
                            }
                            monsterId={computed.monsterId}
                            statBlock={statLoader.getCachedStatBlock(computed.monsterId) ?? null}
                            isLoading={
                              statLoader.loading && statLoader.activeMonsterId === computed.monsterId
                            }
                            error={statLoader.error}
                          />
                        </Suspense>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      </section>
      )}
    </div>
  );
}
