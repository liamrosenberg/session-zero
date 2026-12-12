import { Suspense, lazy, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  RotateCcw,
  Search,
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
import type { MonsterIndexEntry, MonsterStatBlock } from '../types/monster';
import { generateCharacterId } from '../data/defaultCharacter';
import { loadMonsterIndex, loadMonsterStatBlock } from '../data/monsters';
import {
  ALL_FAMILIAR_FORMS,
  DRAKE_ESSENCES,
  FAMILIAR_CREATURE_TYPES,
  WILD_COMPANION_NOTE,
  computeCompanionStats,
  createCompanionFromTemplate,
  detectSuggestedCompanions,
  detectWildCompanionAccess,
  getFamiliarMonsterId,
  isMonsterEligibleForWildCompanion,
  type SubclassPetTemplateId,
} from '../rules/companions';
import { WildShapeKnownFormsSection } from './WildShapeKnownFormsSection';
import { buildBestiarySourceSet, isSourceAllowed } from '../data/sources';
import { applyHpDelta } from '../engine/vitals';
import { filterAndRankBySearch } from '../utils/search';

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
  const [monsterIndex, setMonsterIndex] = useState<MonsterIndexEntry[] | null>(null);
  const [monsterLoading, setMonsterLoading] = useState(false);
  const [monsterError, setMonsterError] = useState<string | null>(null);
  const [monsterQuery, setMonsterQuery] = useState('');
  const [showAllSources, setShowAllSources] = useState(false);

  // Draft fields for manual add
  const [draftName, setDraftName] = useState('');
  const [draftAc, setDraftAc] = useState('12');
  const [draftMaxHp, setDraftMaxHp] = useState('10');
  const [draftNotes, setDraftNotes] = useState('');
  const [draftMonsterId, setDraftMonsterId] = useState<string | undefined>(undefined);
  const [draftFamiliarForm, setDraftFamiliarForm] = useState('owl');
  const [draftFamiliarType, setDraftFamiliarType] = useState<CompanionCreatureType>('Fey');

  // Inline HP & Temp HP controls
  const [hpDeltas, setHpDeltas] = useState<Record<string, string>>({});
  const [tempDrafts, setTempDrafts] = useState<Record<string, string>>({});
  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [editingNameDraft, setEditingNameDraft] = useState('');
  const [sentInitId, setSentInitId] = useState<string | null>(null);

  // Expandable full stat blocks for monsterId-backed companions
  const [expandedStatId, setExpandedStatId] = useState<string | null>(null);
  const [loadedBlocks, setLoadedBlocks] = useState<Record<string, MonsterStatBlock | null>>({});
  const [loadingStatId, setLoadingStatId] = useState<string | null>(null);
  const [statError, setStatError] = useState<string | null>(null);
  const statSeqRef = useRef(0);

  const ensureMonsterIndex = () => {
    if (monsterIndex !== null || monsterLoading) return;
    setMonsterLoading(true);
    setMonsterError(null);
    void loadMonsterIndex()
      .then((list) => setMonsterIndex(list))
      .catch((err) =>
        setMonsterError(err instanceof Error ? err.message : 'Failed to load monster index.')
      )
      .finally(() => setMonsterLoading(false));
  };

  const allowedSourceSet = useMemo(
    () => buildBestiarySourceSet(campaignAllowedSources),
    [campaignAllowedSources]
  );

  const filteredMonsters = useMemo(() => {
    if (!monsterIndex) return [];
    const enforceSources = Boolean(allowedSourceSet && !showAllSources);
    const sourcePool =
      enforceSources && allowedSourceSet
        ? monsterIndex.filter((m) => isSourceAllowed(m.source, allowedSourceSet))
        : monsterIndex;

    return filterAndRankBySearch(sourcePool, monsterQuery, (m) => m.name, {
      getSecondary: (m) => `${m.type} ${m.size} ${m.source}`,
      getDomainScore: (m, rawLower) => {
        const crQuery = rawLower.startsWith('cr ') ? rawLower.slice(3).trim() : rawLower;
        if (m.cr.toLowerCase() === crQuery || `cr ${m.cr.toLowerCase()}` === rawLower) return 480;
        if (m.source.toLowerCase() === rawLower) return 380;
        return -1;
      },
      limit: 25,
    });
  }, [monsterIndex, monsterQuery, allowedSourceSet, showAllSources]);

  const filteredWildCompBeasts = useMemo(() => {
    if (!monsterIndex) return [];
    const enforceSources = Boolean(allowedSourceSet && !showAllSources);
    const pool = monsterIndex.filter((m) => {
      if (!isMonsterEligibleForWildCompanion(m)) return false;
      if (enforceSources && allowedSourceSet && !isSourceAllowed(m.source, allowedSourceSet)) {
        return false;
      }
      return true;
    });
    return filterAndRankBySearch(pool, wildCompQuery, (m) => m.name, {
      getSecondary: (m) => `${m.size} ${m.source} ${m.speed ?? ''}`,
      limit: 30,
    });
  }, [monsterIndex, wildCompQuery, allowedSourceSet, showAllSources]);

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
      ensureMonsterIndex();
      return;
    }
    const created = createCompanionFromTemplate(templateId, sheet);
    onUpdateCompanions((prev) => [...prev, created]);
  };

  const handleAddManualCompanion = () => {
    if (readOnly || !onUpdateCompanions) return;

    if (addMode === 'familiar') {
      const formObj =
        ALL_FAMILIAR_FORMS.find((f) => f.id === draftFamiliarForm) ?? ALL_FAMILIAR_FORMS[0];
      const created: CharacterCompanion = {
        id: generateCharacterId(),
        kind: 'familiar',
        templateId: 'find-familiar',
        name: draftName.trim() || formObj.label,
        form: formObj.id,
        creatureType: draftFamiliarType,
        monsterId: getFamiliarMonsterId(formObj, sheet.state.ruleset),
        currentHp: formObj.hp,
        maxHp: formObj.hp,
        tempHp: 0,
        ac: formObj.ac,
        ...(draftNotes.trim() ? { notes: draftNotes.trim() } : {}),
        active: true,
      };
      onUpdateCompanions((prev) => [...prev, created]);
      setDraftName('');
      setDraftNotes('');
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
    if (expandedStatId === comp.id) setExpandedStatId(null);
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
    if (expandedStatId === compId) {
      setExpandedStatId(null);
      return;
    }
    setExpandedStatId(compId);
    if (monsterId in loadedBlocks) {
      setLoadingStatId(null);
      setStatError(null);
      return;
    }
    setLoadingStatId(compId);
    setStatError(null);
    const seq = statSeqRef.current + 1;
    statSeqRef.current = seq;
    void loadMonsterStatBlock(monsterId)
      .then((block) => {
        if (statSeqRef.current !== seq) return;
        setLoadedBlocks((prev) => ({ ...prev, [monsterId]: block }));
      })
      .catch((err) => {
        if (statSeqRef.current !== seq) return;
        setStatError(err instanceof Error ? err.message : 'Failed to load stat block.');
      })
      .finally(() => {
        if (statSeqRef.current === seq) setLoadingStatId(null);
      });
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
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
            Companions &amp; Familiars
          </h3>
          {companions.length > 0 && (
            <span className="font-mono text-[10px] text-zinc-500">({companions.length})</span>
          )}
        </div>

        {!readOnly && onUpdateCompanions && (
          <div className="flex flex-wrap items-center gap-1.5">
            {suggestedTemplates.map((tpl) => (
              <button
                key={tpl.templateId}
                type="button"
                onClick={() => handleSummonTemplate(tpl.templateId)}
                title={tpl.subtitle}
                className="inline-flex items-center gap-1 rounded border border-zinc-600 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-100 transition hover:border-zinc-400 hover:bg-zinc-800"
              >
                <Sparkles className="h-3 w-3 text-zinc-300" />
                + {tpl.buttonLabel}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                const next = !addOpen;
                setAddOpen(next);
                if (next && addMode === 'monster') {
                  ensureMonsterIndex();
                }
              }}
              className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[10px] font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100"
            >
              <Plus className="h-3 w-3" />
              {addOpen ? 'Close' : 'Add Companion'}
            </button>
          </div>
        )}
      </div>

      {/* Manual Add Companion Drawer */}
      {!readOnly && addOpen && (
        <div className="mt-3 space-y-3 rounded-lg border border-zinc-700/80 bg-zinc-950/90 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-2">
            <div className="inline-flex rounded-md border border-zinc-800 bg-zinc-900 p-0.5 text-[10px]">
              <button
                type="button"
                onClick={() => {
                  setAddMode('monster');
                  ensureMonsterIndex();
                }}
                className={`rounded px-2 py-0.5 font-medium transition ${
                  addMode === 'monster'
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                5etools Monster / Mount
              </button>
              {hasWildCompanion && (
                <button
                  type="button"
                  onClick={() => {
                    setAddMode('wild-companion');
                    ensureMonsterIndex();
                  }}
                  className={`rounded px-2 py-0.5 font-medium transition ${
                    addMode === 'wild-companion'
                      ? 'bg-zinc-100 text-zinc-950'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  Wild Companion (Fey)
                </button>
              )}
              <button
                type="button"
                onClick={() => setAddMode('familiar')}
                className={`rounded px-2 py-0.5 font-medium transition ${
                  addMode === 'familiar'
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100'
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
                className={`rounded px-2 py-0.5 font-medium transition ${
                  addMode === 'custom'
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                Custom Pet
              </button>
            </div>
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              aria-label="Close add companion panel"
              className="rounded p-0.5 text-zinc-500 hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {addMode === 'wild-companion' ? (
            <div className="space-y-2.5">
              <p className="text-[11px] text-zinc-400">
                {WILD_COMPANION_NOTE}. Choose any <strong className="text-zinc-200">CR 0 Beast</strong>{' '}
                (summoned with the <strong className="text-zinc-200">Fey</strong> creature type).
              </p>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="text"
                    value={wildCompQuery}
                    onFocus={ensureMonsterIndex}
                    onChange={(e) => {
                      setWildCompQuery(e.target.value);
                      ensureMonsterIndex();
                    }}
                    placeholder="Search CR 0 Beast (e.g. Owl, Cat, Raven, Hawk, Spider, Weasel)..."
                    className="w-full rounded border border-zinc-800 bg-zinc-900 py-1.5 pl-8 pr-3 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                  />
                </div>
                {allowedSourceSet && (
                  <button
                    type="button"
                    onClick={() => setShowAllSources((v) => !v)}
                    className={`shrink-0 rounded border px-2 py-1.5 text-[10px] font-medium transition ${
                      showAllSources
                        ? 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                        : 'border-zinc-600 bg-zinc-800 text-zinc-100 hover:bg-zinc-700'
                    }`}
                  >
                    {showAllSources ? 'All Sources' : 'Campaign Sources'}
                  </button>
                )}
              </div>
              <div className="max-h-36 overflow-y-auto rounded border border-zinc-800/80 bg-zinc-900/50">
                {monsterLoading ? (
                  <div className="py-4 text-center text-xs text-zinc-500">Loading CR 0 Beasts...</div>
                ) : filteredWildCompBeasts.length === 0 ? (
                  <div className="py-4 text-center text-xs text-zinc-500">
                    No matching CR 0 Beasts.
                  </div>
                ) : (
                  <div className="divide-y divide-zinc-800/60">
                    {filteredWildCompBeasts.map((m) => (
                      <button
                        key={`wc-${m.id}`}
                        type="button"
                        onClick={() => {
                          setSelectedWildCompBeast(m);
                          if (!draftName.trim()) setDraftName(m.name);
                        }}
                        className={`flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs transition ${
                          selectedWildCompBeast?.id === m.id
                            ? 'bg-zinc-800 text-zinc-50'
                            : 'text-zinc-300 hover:bg-zinc-900'
                        }`}
                      >
                        <span className="truncate">
                          <strong className="font-medium">{m.name}</strong>{' '}
                          <span className="font-mono text-[10px] text-zinc-500">
                            ({m.source} · CR 0 · Fey)
                          </span>
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-zinc-400">
                          AC {m.ac} · HP {m.hp}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-[160px] flex-1">
                  <label className="mb-1 block text-[10px] text-zinc-500">
                    Custom Name (optional)
                  </label>
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder={selectedWildCompBeast?.name ?? 'e.g. Pip (Owl)'}
                    className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                  />
                </div>
                <button
                  type="button"
                  disabled={Boolean(wildShapeRes && wildShapeRes.remaining <= 0)}
                  onClick={() => handleSummonWildCompanion(true)}
                  className="rounded bg-zinc-100 px-2.5 py-1.5 text-xs font-medium text-zinc-950 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Summon (Expend 1 Wild Shape
                  {wildShapeRes ? ` · ${wildShapeRes.remaining} left` : ''})
                </button>
                <button
                  type="button"
                  onClick={() => handleSummonWildCompanion(false)}
                  className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white"
                >
                  Summon (Spell Slot)
                </button>
              </div>
            </div>
          ) : addMode === 'familiar' ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <div className="sm:col-span-4">
                <label className="mb-1 block text-[10px] text-zinc-500">Familiar Form</label>
                <select
                  value={draftFamiliarForm}
                  onChange={(e) => setDraftFamiliarForm(e.target.value)}
                  className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                >
                  {ALL_FAMILIAR_FORMS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.pactOfTheChain ? `${f.label} (Pact of the Chain)` : f.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="mb-1 block text-[10px] text-zinc-500">Creature Type</label>
                <select
                  value={draftFamiliarType}
                  onChange={(e) => setDraftFamiliarType(e.target.value as CompanionCreatureType)}
                  className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                >
                  {FAMILIAR_CREATURE_TYPES.map((ct) => (
                    <option key={ct} value={ct}>
                      {ct}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="mb-1 block text-[10px] text-zinc-500">Name (optional)</label>
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder="e.g. Hoot"
                  className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                />
              </div>
              <div className="flex items-end sm:col-span-2">
                <button
                  type="button"
                  onClick={handleAddManualCompanion}
                  className="w-full rounded bg-zinc-100 px-2.5 py-1.5 text-xs font-medium text-zinc-950 transition hover:bg-white"
                >
                  Summon
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {addMode === 'monster' && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                      <input
                        type="text"
                        value={monsterQuery}
                        onFocus={ensureMonsterIndex}
                        onChange={(e) => {
                          setMonsterQuery(e.target.value);
                          ensureMonsterIndex();
                        }}
                        placeholder="Search mount, summon, or creature (e.g. Warhorse, Wolf, Mastiff)..."
                        className="w-full rounded border border-zinc-800 bg-zinc-900 py-1.5 pl-8 pr-3 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                      />
                    </div>
                    {allowedSourceSet && (
                      <button
                        type="button"
                        onClick={() => setShowAllSources((v) => !v)}
                        title={
                          showAllSources
                            ? 'Showing all bestiary sources. Click to filter to Campaign Sources.'
                            : 'Filtered to Campaign Sources. Click to show all sources.'
                        }
                        className={`shrink-0 rounded border px-2 py-1.5 text-[10px] font-medium transition ${
                          showAllSources
                            ? 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:border-zinc-500 hover:text-zinc-200'
                            : 'border-zinc-600 bg-zinc-800 text-zinc-100 hover:bg-zinc-700'
                        }`}
                      >
                        {showAllSources ? 'All Sources' : 'Campaign Sources'}
                      </button>
                    )}
                  </div>
                  <div className="max-h-36 overflow-y-auto rounded border border-zinc-800/80 bg-zinc-900/50">
                    {monsterLoading ? (
                      <div className="py-4 text-center text-xs text-zinc-500">
                        Loading bestiary index...
                      </div>
                    ) : monsterError ? (
                      <div className="py-4 text-center text-xs text-zinc-400">{monsterError}</div>
                    ) : filteredMonsters.length === 0 ? (
                      <div className="py-4 text-center text-xs text-zinc-500">
                        No matching creatures.
                      </div>
                    ) : (
                      <div className="divide-y divide-zinc-800/60">
                        {filteredMonsters.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setDraftName(m.name);
                              setDraftAc(String(m.ac));
                              setDraftMaxHp(String(m.hp));
                              setDraftMonsterId(m.id);
                            }}
                            className={`flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs transition ${
                              draftMonsterId === m.id
                                ? 'bg-zinc-800 text-zinc-50'
                                : 'text-zinc-300 hover:bg-zinc-900'
                            }`}
                          >
                            <span className="truncate">
                              <strong className="font-medium">{m.name}</strong>{' '}
                              <span className="font-mono text-[10px] text-zinc-500">
                                ({m.source} · CR {m.cr})
                              </span>
                            </span>
                            <span className="shrink-0 font-mono text-[10px] text-zinc-400">
                              AC {m.ac} · HP {m.hp}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-12">
                <div className="col-span-2 sm:col-span-4">
                  <label className="mb-1 block text-[10px] text-zinc-500">Name</label>
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder="Companion name..."
                    className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[10px] text-zinc-500">AC</label>
                  <input
                    type="number"
                    min={0}
                    value={draftAc}
                    onChange={(e) => setDraftAc(e.target.value)}
                    className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-center font-mono text-xs text-zinc-100 outline-none focus:border-zinc-500"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[10px] text-zinc-500">Max HP</label>
                  <input
                    type="number"
                    min={1}
                    value={draftMaxHp}
                    onChange={(e) => setDraftMaxHp(e.target.value)}
                    className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-center font-mono text-xs text-zinc-100 outline-none focus:border-zinc-500"
                  />
                </div>
                <div className="col-span-2 sm:col-span-2">
                  <label className="mb-1 block text-[10px] text-zinc-500">Notes</label>
                  <input
                    type="text"
                    value={draftNotes}
                    onChange={(e) => setDraftNotes(e.target.value)}
                    placeholder="Optional..."
                    className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                  />
                </div>
                <div className="col-span-2 flex items-end sm:col-span-2">
                  <button
                    type="button"
                    disabled={!draftName.trim()}
                    onClick={handleAddManualCompanion}
                    className="w-full rounded bg-zinc-100 px-2.5 py-1.5 text-xs font-medium text-zinc-950 transition hover:bg-white disabled:opacity-40"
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
        <div className="mt-3 space-y-3">
          {companions.map((comp) => {
            const computed = computeCompanionStats(comp, sheet);
            const effectiveMaxHp = computed.maxHp;
            const displayHp = Math.min(effectiveMaxHp, comp.currentHp);
            const deltaVal = hpDeltas[comp.id] ?? '5';
            const isEditingTemp = comp.id in tempDrafts;
            const isStatExpanded = Boolean(computed.monsterId && expandedStatId === comp.id);

            return (
              <div
                key={comp.id}
                className={`rounded-lg border p-3 transition ${
                  comp.active
                    ? 'border-zinc-800 bg-zinc-950/80'
                    : 'border-zinc-800/60 bg-zinc-950/40 opacity-65'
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
                          className="rounded border border-zinc-600 bg-zinc-900 px-1.5 py-0.5 text-sm font-semibold text-zinc-100 outline-none"
                        />
                      ) : (
                        <span className="inline-flex items-center gap-1 text-sm font-semibold text-zinc-100">
                          {comp.name}
                          {!readOnly && onUpdateCompanions && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingNameId(comp.id);
                                setEditingNameDraft(comp.name);
                              }}
                              title={`Rename ${comp.name}`}
                              className="rounded p-0.5 text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-200"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          )}
                        </span>
                      )}
                      <span className="rounded border border-zinc-700/90 bg-zinc-900 px-1.5 py-0.2 font-mono text-[9px] text-zinc-300">
                        {computed.typeBadge}
                      </span>
                      {(comp.summonSource === 'wild-companion' ||
                        comp.templateId === 'wild-companion') && (
                        <span
                          title="2024 Wild Companion overrides the Beast's creature type to Fey"
                          className="rounded border border-zinc-400 bg-zinc-800 px-1.5 py-0.2 font-mono text-[9px] font-semibold text-zinc-100"
                        >
                          Fey
                        </span>
                      )}
                      {!comp.active && (
                        <span className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.2 font-mono text-[9px] uppercase text-zinc-500">
                          Dismissed
                        </span>
                      )}
                    </div>
                    {(comp.summonSource === 'wild-companion' ||
                      comp.templateId === 'wild-companion') && (
                      <p className="text-[10px] text-zinc-400">{WILD_COMPANION_NOTE}</p>
                    )}

                    {/* Dynamic Form / Creature Type / Essence Selectors */}
                    {!readOnly &&
                      (computed.formOptions ||
                        computed.supportsFamiliarCreatureType ||
                        computed.supportsEssence) && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {computed.formOptions && (
                            <select
                              aria-label={`${comp.name} form`}
                              value={comp.form ?? computed.formOptions[0].value}
                              onChange={(e) => handleChangeForm(comp, e.target.value)}
                              className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-[11px] text-zinc-200 outline-none focus:border-zinc-500"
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
                              className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-[11px] text-zinc-200 outline-none focus:border-zinc-500"
                            >
                              {FAMILIAR_CREATURE_TYPES.map((ct) => (
                                <option key={ct} value={ct}>
                                  {ct}
                                </option>
                              ))}
                            </select>
                          )}
                          {computed.supportsEssence && (
                            <select
                              aria-label={`${comp.name} draconic essence`}
                              value={comp.essence ?? 'Fire'}
                              onChange={(e) =>
                                handleChangeEssence(comp, e.target.value as CompanionEssence)
                              }
                              className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-[11px] text-zinc-200 outline-none focus:border-zinc-500"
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
                    <div className="flex shrink-0 flex-wrap items-center gap-1">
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
                          className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-800"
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
                            className="inline-flex items-center gap-1 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-950 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Sparkles className="h-2.5 w-2.5" />
                            Summon (1 WS)
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() => handleToggleActive(comp)}
                        title={
                          comp.active
                            ? 'Dismiss companion (e.g. pocket dimension)'
                            : 'Summon / activate companion'
                        }
                        className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-[10px] text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-100"
                      >
                        {comp.active ? (
                          <>
                            <EyeOff className="h-2.5 w-2.5" />
                            Dismiss
                          </>
                        ) : (
                          <>
                            <Eye className="h-2.5 w-2.5" />
                            Summon
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCompanion(comp)}
                        title={`Remove ${comp.name}`}
                        className="rounded p-1 text-zinc-600 transition hover:bg-zinc-800 hover:text-zinc-200"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Vitals Row: AC, Speed, Interactive HP / Temp HP */}
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-800/80 bg-zinc-900/45 px-2.5 py-2 text-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-300">
                      <Shield className="h-3 w-3 text-zinc-500" />
                      AC <strong className="text-zinc-100">{computed.ac}</strong>
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      Speed <span className="text-zinc-200">{computed.speed}</span>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-xs text-zinc-200 tabular-nums">
                      HP <strong className="text-zinc-50">{displayHp}</strong>
                      <span className="text-zinc-500">/{effectiveMaxHp}</span>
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
                          className="w-11 rounded border border-zinc-600 bg-zinc-900 px-1 py-0 text-center font-mono text-[11px] text-zinc-100 outline-none"
                        />
                      ) : comp.tempHp > 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setTempDrafts((prev) => ({ ...prev, [comp.id]: String(comp.tempHp) }))
                          }
                          title="Click to edit Temp HP"
                          className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.2 font-mono text-[10px] text-zinc-200 hover:border-zinc-500"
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
                          className="rounded border border-zinc-800 bg-zinc-950 px-1 py-0.2 font-mono text-[9px] text-zinc-500 hover:border-zinc-600 hover:text-zinc-300"
                        >
                          +THP
                        </button>
                      )
                    ) : comp.tempHp > 0 ? (
                      <span className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.2 font-mono text-[10px] text-zinc-300">
                        +{comp.tempHp} THP
                      </span>
                    ) : null}

                    {!readOnly && (
                      <>
                        <input
                          type="number"
                          min={1}
                          value={deltaVal}
                          onChange={(e) =>
                            setHpDeltas((prev) => ({ ...prev, [comp.id]: e.target.value }))
                          }
                          aria-label={`HP delta for ${comp.name}`}
                          className="w-10 rounded border border-zinc-800 bg-zinc-950 px-1 py-0.5 text-center font-mono text-[11px] text-zinc-100 outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleAdjustHp(comp, effectiveMaxHp, -1)}
                          className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-zinc-200 hover:border-zinc-500"
                        >
                          Dmg
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAdjustHp(comp, effectiveMaxHp, 1)}
                          className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-950 hover:bg-white"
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
                            className="rounded border border-zinc-800 bg-zinc-950 p-1 text-zinc-500 hover:border-zinc-600 hover:text-zinc-200"
                          >
                            <RotateCcw className="h-3 w-3" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Immunities */}
                {computed.immunities && computed.immunities.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-1 text-[10px]">
                    <span className="uppercase tracking-wider text-zinc-500">Immune</span>
                    {computed.immunities.map((imm) => (
                      <span
                        key={`${comp.id}-imm-${imm}`}
                        className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.2 text-zinc-300"
                      >
                        {imm}
                      </span>
                    ))}
                  </div>
                )}

                {/* Attacks */}
                {computed.attacks.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {computed.attacks.map((atk) => (
                      <div
                        key={`${comp.id}-atk-${atk.name}`}
                        className="rounded border border-zinc-800/70 bg-zinc-900/35 px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-100">
                            <Swords className="h-3 w-3 text-zinc-500" />
                            {atk.name}
                          </span>
                          <span className="font-mono text-[11px] text-zinc-200">
                            {atk.toHit ? `${atk.toHit} to hit · ` : ''}
                            {atk.damage}
                          </span>
                        </div>
                        {atk.notes && (
                          <p className="mt-0.5 text-[11px] text-zinc-400">{atk.notes}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Traits / Actions / Reactions */}
                {computed.traits.length > 0 && (
                  <div className="mt-2 space-y-1 text-[11px] leading-relaxed text-zinc-400">
                    {computed.traits.map((tr) => (
                      <div key={`${comp.id}-tr-${tr.name}`}>
                        <span className="font-semibold text-zinc-200">{tr.name}</span>
                        {tr.kind === 'reaction' && (
                          <span className="ml-1 rounded border border-zinc-800 bg-zinc-900 px-1 font-mono text-[9px] uppercase text-zinc-400">
                            Reaction
                          </span>
                        )}
                        {tr.kind === 'action' && (
                          <span className="ml-1 rounded border border-zinc-800 bg-zinc-900 px-1 font-mono text-[9px] uppercase text-zinc-400">
                            Action
                          </span>
                        )}
                        <span className="text-zinc-500">. </span>
                        <span>{tr.text}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Expandable Full 5etools Stat Block (Lazy-loaded for monsterId-backed companions) */}
                {computed.monsterId && (
                  <div className="mt-2.5 border-t border-zinc-800/70 pt-2">
                    <button
                      type="button"
                      onClick={() => handleToggleStatBlock(comp.id, computed.monsterId!)}
                      className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-300 transition hover:text-zinc-100"
                    >
                      <BookOpen className="h-3 w-3 text-zinc-400" />
                      <span>{isStatExpanded ? 'Hide Full Stat Block' : 'View Full Stat Block'}</span>
                      {isStatExpanded ? (
                        <ChevronUp className="h-3 w-3 text-zinc-500" />
                      ) : (
                        <ChevronDown className="h-3 w-3 text-zinc-500" />
                      )}
                    </button>

                    {isStatExpanded && (
                      <div className="mt-2 rounded-lg border border-zinc-800 bg-zinc-950 p-3">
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
                            combatantName={comp.name}
                            monsterId={computed.monsterId}
                            statBlock={loadedBlocks[computed.monsterId] ?? null}
                            isLoading={loadingStatId === comp.id}
                            error={statError}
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
      </div>
      )}
    </div>
  );
}
