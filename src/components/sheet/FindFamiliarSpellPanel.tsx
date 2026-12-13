import { Suspense, lazy, memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Pencil,
  RefreshCw,
  RotateCcw,
  Shield,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CharacterCompanion,
  CharacterSheet,
  CompanionCreatureType,
} from '../../types/character';
import type { MonsterIndexEntry } from '../../types/monster';
import {
  FAMILIAR_CREATURE_TYPES,
  applyFamiliarToCompanions,
  computeCompanionStats,
  dedupeFamiliarMonstersByEdition,
  familiarStateFromCompanion,
  isMonsterEligibleForFindFamiliar,
  isPactOfTheChainFamiliarName,
} from '../../rules/companions';
import { applyHpDelta } from '../../engine/vitals';
import { useMonsterIndex } from '../../hooks/useMonsterIndex';
import { useLazyMonsterStatBlock } from '../../hooks/useLazyMonsterStatBlock';
import { MonsterSearchPicker } from '../shared/MonsterSearchPicker';

const MonsterStatBlockPanel = lazy(() =>
  import('../MonsterStatBlockPanel').then((m) => ({ default: m.MonsterStatBlockPanel }))
);

export interface FindFamiliarSpellPanelProps {
  sheet: CharacterSheet;
  familiarCompanion: CharacterCompanion | null;
  hasPactOfTheChain: boolean;
  readOnly: boolean;
  campaignAllowedSources?: string[] | null;
  onUpdateCompanions?: (
    updater: (prev: CharacterCompanion[]) => CharacterCompanion[]
  ) => void;
  initialMode?: 'summary' | 'picker' | 'statblock';
  onClose?: () => void;
}

export const FindFamiliarSpellPanel = memo(function FindFamiliarSpellPanel({
  sheet,
  familiarCompanion,
  hasPactOfTheChain,
  readOnly,
  campaignAllowedSources = null,
  onUpdateCompanions,
  initialMode = 'summary',
  onClose,
}: FindFamiliarSpellPanelProps) {
  const ruleset = sheet.state.ruleset;
  const [pickerOpen, setPickerOpen] = useState(
    !familiarCompanion || initialMode === 'picker'
  );
  const [query, setQuery] = useState('');
  const [showAllSources, setShowAllSources] = useState(false);
  const [draftType, setDraftType] = useState<CompanionCreatureType>(
    familiarCompanion?.creatureType ?? (hasPactOfTheChain ? 'Fiend' : 'Fey')
  );
  const [draftCustomName, setDraftCustomName] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [hpDeltaInput, setHpDeltaInput] = useState('1');
  const [tempDraft, setTempDraft] = useState<string | null>(null);

  const statLoader = useLazyMonsterStatBlock();

  const computed = useMemo(
    () => (familiarCompanion ? computeCompanionStats(familiarCompanion, sheet) : null),
    [familiarCompanion, sheet]
  );

  // If opened directly in statblock mode and a familiar exists, load its stat block immediately
  useEffect(() => {
    if (initialMode === 'statblock' && familiarCompanion && computed?.monsterId) {
      statLoader.openStatBlock({
        key: familiarCompanion.id,
        monsterId: computed.monsterId,
      });
    }
    // Only run when initialMode or familiar id changes on mount/open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMode, familiarCompanion?.id]);

  // Keep picker open if familiar is cleared
  useEffect(() => {
    if (!familiarCompanion && !readOnly) {
      setPickerOpen(true);
    }
  }, [familiarCompanion, readOnly]);

  const customFilter = useCallback(
    (m: MonsterIndexEntry) =>
      isMonsterEligibleForFindFamiliar(m, ruleset, hasPactOfTheChain),
    [ruleset, hasPactOfTheChain]
  );

  const getSecondary = useCallback(
    (m: MonsterIndexEntry) => `${m.size} ${m.source} ${m.speed ?? ''} ${m.type}`,
    []
  );

  const {
    filteredMonsters,
    loading: monstersLoading,
    error: monstersError,
    allowedSourceSet,
  } = useMonsterIndex({
    enabled: !readOnly && pickerOpen,
    allowedSources: campaignAllowedSources,
    ignoreSourceFilter: showAllSources,
    search: query,
    customFilter,
    getSecondary,
    useDomainScore: false,
    limit: 60,
  });

  const eligibleMonsters = useMemo(
    () => dedupeFamiliarMonstersByEdition(filteredMonsters, ruleset).slice(0, 35),
    [filteredMonsters, ruleset]
  );

  const handleSelectMonster = (monster: MonsterIndexEntry) => {
    if (readOnly || !onUpdateCompanions) return;
    const [, sourcePart] = monster.id.split('|');
    const existingFamiliar = familiarCompanion
      ? familiarStateFromCompanion(familiarCompanion)
      : null;
    const chosenCustomName =
      draftCustomName.trim() ||
      (existingFamiliar?.customName ? existingFamiliar.customName : undefined);
    const chosenType = familiarCompanion?.creatureType ?? draftType;
    const nextHp = Math.max(1, monster.hp || 1);

    onUpdateCompanions((prev) =>
      applyFamiliarToCompanions(prev, {
        monsterId: monster.id,
        monsterSource: sourcePart || monster.source,
        monsterName: monster.name,
        ...(chosenCustomName ? { customName: chosenCustomName } : {}),
        creatureType: chosenType,
        currentHp: nextHp,
        maxHp: nextHp,
        tempHp: 0,
        ac: monster.ac,
        ...(monster.speed ? { speed: monster.speed } : {}),
        dismissed: false,
      })
    );
    setDraftCustomName('');
    setQuery('');
    setPickerOpen(false);
    // Refresh stat block if it was already open
    if (statLoader.activeTarget) {
      statLoader.openStatBlock({
        key: familiarCompanion?.id ?? 'familiar',
        monsterId: monster.id,
      });
    }
  };

  const updateCurrentFamiliar = (
    mutator: (c: CharacterCompanion) => CharacterCompanion | null
  ) => {
    if (readOnly || !onUpdateCompanions || !familiarCompanion) return;
    onUpdateCompanions((prev) => {
      const next: CharacterCompanion[] = [];
      for (const c of prev) {
        if (c.id !== familiarCompanion.id) {
          next.push(c);
          continue;
        }
        const updated = mutator(c);
        if (updated) next.push(updated);
      }
      return next;
    });
  };

  const handleAdjustHp = (sign: -1 | 1) => {
    if (!familiarCompanion || !computed) return;
    const amt = Math.max(0, Math.floor(Number(hpDeltaInput) || 0));
    if (amt <= 0) return;
    const maxHp = computed.maxHp;
    updateCurrentFamiliar((c) => {
      const { currentHp: nextHp, tempHp: nextTemp } = applyHpDelta(
        {
          currentHp: Math.min(maxHp, c.currentHp),
          maxHp,
          tempHp: Math.max(0, c.tempHp || 0),
        },
        sign < 0 ? 'damage' : 'heal',
        amt
      );
      return { ...c, currentHp: nextHp, maxHp, tempHp: nextTemp };
    });
  };

  const handleCommitTempHp = () => {
    const raw = tempDraft;
    setTempDraft(null);
    if (raw === null || !familiarCompanion) return;
    const nextTemp = raw.trim() === '' ? 0 : Math.max(0, Math.floor(Number(raw) || 0));
    if (nextTemp !== familiarCompanion.tempHp) {
      updateCurrentFamiliar((c) => ({ ...c, tempHp: nextTemp }));
    }
  };

  const handleCommitRename = () => {
    const cleaned = nameDraft.trim();
    setEditingName(false);
    if (!cleaned || !familiarCompanion || cleaned === familiarCompanion.name) return;
    updateCurrentFamiliar((c) => ({ ...c, name: cleaned }));
  };

  const effectiveMaxHp = computed?.maxHp ?? familiarCompanion?.maxHp ?? 1;
  const displayHp = familiarCompanion
    ? Math.min(effectiveMaxHp, familiarCompanion.currentHp)
    : 0;
  const statMonsterId = computed?.monsterId ?? familiarCompanion?.monsterId ?? null;
  const isStatOpen = Boolean(statMonsterId && statLoader.activeMonsterId === statMonsterId);

  const rulesHint =
    ruleset === '2024'
      ? hasPactOfTheChain
        ? '2024 Rules · Any CR 0 Beast + 8 Pact of the Chain forms'
        : '2024 Rules · Any CR 0 Beast'
      : hasPactOfTheChain
        ? '2014 Rules · 15 PHB forms + Pact of the Chain (Imp, Pseudodragon, Quasit, Sprite)'
        : '2014 Rules · 15 PHB Familiar forms';

  return (
    <div className="mt-2 space-y-2.5 rounded-lg border border-zinc-800 bg-zinc-950/90 p-2.5 text-xs">
      {/* Header strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
          <span className="font-semibold text-zinc-100">Find Familiar</span>
          <span className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.2 font-mono text-[9px] text-zinc-400">
            {rulesHint}
          </span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close familiar panel"
            className="rounded p-0.5 text-zinc-500 transition hover:text-zinc-200 print:hidden"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Active Familiar Summary */}
      {familiarCompanion && computed && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {!readOnly && editingName ? (
                  <input
                    type="text"
                    autoFocus
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onBlur={handleCommitRename}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleCommitRename();
                      else if (e.key === 'Escape') setEditingName(false);
                    }}
                    className="rounded border border-zinc-600 bg-zinc-900 px-1.5 py-0.5 text-xs font-semibold text-zinc-100 outline-none"
                  />
                ) : (
                  <span className="inline-flex items-center gap-1 font-semibold text-zinc-100">
                    {familiarCompanion.name}
                    {!readOnly && onUpdateCompanions && (
                      <button
                        type="button"
                        onClick={() => {
                          setNameDraft(familiarCompanion.name);
                          setEditingName(true);
                        }}
                        title={`Rename ${familiarCompanion.name}`}
                        className="rounded p-0.5 text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-200 print:hidden"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                    )}
                  </span>
                )}

                <span className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.2 font-mono text-[9px] text-zinc-300">
                  {computed.typeBadge}
                </span>

                {!familiarCompanion.active && (
                  <span className="rounded border border-zinc-600 bg-zinc-900 px-1.5 py-0.2 font-mono text-[9px] uppercase text-zinc-300">
                    In Pocket Dimension
                  </span>
                )}
              </div>

              {/* Creature Type selector */}
              {!readOnly && onUpdateCompanions && (
                <div className="flex flex-wrap items-center gap-1.5 print:hidden">
                  <label className="inline-flex items-center gap-1 text-[10px] text-zinc-500">
                    <span>Type</span>
                    <select
                      aria-label="Familiar creature type"
                      value={familiarCompanion.creatureType ?? 'Fey'}
                      onChange={(e) =>
                        updateCurrentFamiliar((c) => ({
                          ...c,
                          creatureType: e.target.value as CompanionCreatureType,
                        }))
                      }
                      className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-[11px] text-zinc-200 outline-none focus:border-zinc-500"
                    >
                      {FAMILIAR_CREATURE_TYPES.map((ct) => (
                        <option key={ct} value={ct}>
                          {ct}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
            </div>

            {!readOnly && onUpdateCompanions && (
              <div className="flex flex-wrap items-center gap-1 print:hidden">
                <button
                  type="button"
                  onClick={() => setPickerOpen((v) => !v)}
                  className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white"
                >
                  <RefreshCw className="h-2.5 w-2.5" />
                  <span>{pickerOpen ? 'Cancel Form' : 'Change Form'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateCurrentFamiliar((c) => ({ ...c, active: !c.active }))
                  }
                  title={
                    familiarCompanion.active
                      ? 'Temporarily dismiss familiar into a pocket dimension'
                      : 'Cause familiar to reappear within 30 ft.'
                  }
                  className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100"
                >
                  {familiarCompanion.active ? (
                    <>
                      <EyeOff className="h-2.5 w-2.5" />
                      <span>Pocket Dim.</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-2.5 w-2.5" />
                      <span>Reappear</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    statLoader.closeStatBlock();
                    updateCurrentFamiliar(() => null);
                  }}
                  title="Dismiss familiar permanently"
                  className="rounded p-1 text-zinc-600 transition hover:bg-zinc-800 hover:text-zinc-200"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>

          {/* Vitals Bar: AC, Speed, HP, Temp HP */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-800/80 bg-zinc-900/45 px-2.5 py-1.5">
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
                tempDraft !== null ? (
                  <input
                    type="number"
                    min={0}
                    autoFocus
                    aria-label="Familiar temp HP"
                    value={tempDraft}
                    onChange={(e) => setTempDraft(e.target.value)}
                    onBlur={handleCommitTempHp}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        handleCommitTempHp();
                        e.currentTarget.blur();
                      } else if (e.key === 'Escape') {
                        setTempDraft(null);
                        e.currentTarget.blur();
                      }
                    }}
                    className="w-11 rounded border border-zinc-600 bg-zinc-900 px-1 py-0 text-center font-mono text-[11px] text-zinc-100 outline-none"
                  />
                ) : familiarCompanion.tempHp > 0 ? (
                  <button
                    type="button"
                    onClick={() => setTempDraft(String(familiarCompanion.tempHp))}
                    title="Click to edit familiar Temp HP"
                    className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.2 font-mono text-[10px] text-zinc-200 hover:border-zinc-500"
                  >
                    +{familiarCompanion.tempHp} THP
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setTempDraft('0')}
                    title="Set familiar Temp HP"
                    className="rounded border border-zinc-800 bg-zinc-950 px-1 py-0.2 font-mono text-[9px] text-zinc-500 hover:border-zinc-600 hover:text-zinc-300 print:hidden"
                  >
                    +THP
                  </button>
                )
              ) : familiarCompanion.tempHp > 0 ? (
                <span className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.2 font-mono text-[10px] text-zinc-300">
                  +{familiarCompanion.tempHp} THP
                </span>
              ) : null}

              {!readOnly && onUpdateCompanions && (
                <div className="flex items-center gap-1 print:hidden">
                  <input
                    type="number"
                    min={1}
                    value={hpDeltaInput}
                    onChange={(e) => setHpDeltaInput(e.target.value)}
                    aria-label="Familiar HP delta"
                    className="w-10 rounded border border-zinc-800 bg-zinc-950 px-1 py-0.5 text-center font-mono text-[11px] text-zinc-100 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleAdjustHp(-1)}
                    className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-zinc-200 hover:border-zinc-500"
                  >
                    Dmg
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAdjustHp(1)}
                    className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-950 hover:bg-white"
                  >
                    Heal
                  </button>
                  {(displayHp < effectiveMaxHp || familiarCompanion.tempHp > 0) && (
                    <button
                      type="button"
                      onClick={() =>
                        updateCurrentFamiliar((c) => ({
                          ...c,
                          currentHp: effectiveMaxHp,
                          maxHp: effectiveMaxHp,
                          tempHp: 0,
                        }))
                      }
                      title="Restore familiar to full HP"
                      className="rounded border border-zinc-800 bg-zinc-950 p-1 text-zinc-500 hover:border-zinc-600 hover:text-zinc-200"
                    >
                      <RotateCcw className="h-3 w-3" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Expandable Full Stat Block */}
          {statMonsterId && (
            <div className="border-t border-zinc-800/70 pt-2">
              <button
                type="button"
                onClick={() =>
                  statLoader.openStatBlock(
                    { key: familiarCompanion.id, monsterId: statMonsterId },
                    { toggle: true }
                  )
                }
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-300 transition hover:text-zinc-100 print:hidden"
              >
                <BookOpen className="h-3 w-3 text-zinc-400" />
                <span>{isStatOpen ? 'Hide Full Stat Block' : 'View Full Stat Block'}</span>
                {isStatOpen ? (
                  <ChevronUp className="h-3 w-3 text-zinc-500" />
                ) : (
                  <ChevronDown className="h-3 w-3 text-zinc-500" />
                )}
              </button>

              {isStatOpen && (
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
                      combatantName={familiarCompanion.name}
                      creatureTypeOverride={familiarCompanion.creatureType ?? 'Fey'}
                      monsterId={statMonsterId}
                      statBlock={statLoader.getCachedStatBlock(statMonsterId) ?? null}
                      isLoading={
                        statLoader.loading && statLoader.activeMonsterId === statMonsterId
                      }
                      error={statLoader.error}
                    />
                  </Suspense>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Familiar Form Picker (shared MonsterSearchPicker) */}
      {!readOnly && pickerOpen && (
        <div className="space-y-2 border-t border-zinc-800/70 pt-2 print:hidden">
          {!familiarCompanion && (
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-[120px]">
                <label className="mb-1 block text-[10px] text-zinc-500">Spirit Type</label>
                <select
                  aria-label="New familiar creature type"
                  value={draftType}
                  onChange={(e) => setDraftType(e.target.value as CompanionCreatureType)}
                  className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                >
                  {FAMILIAR_CREATURE_TYPES.map((ct) => (
                    <option key={ct} value={ct}>
                      {ct}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-[150px] flex-1">
                <label className="mb-1 block text-[10px] text-zinc-500">
                  Custom Name (optional)
                </label>
                <input
                  type="text"
                  value={draftCustomName}
                  onChange={(e) => setDraftCustomName(e.target.value)}
                  placeholder="e.g. Hoot"
                  className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                />
              </div>
            </div>
          )}

          <MonsterSearchPicker
            monsters={eligibleMonsters}
            loading={monstersLoading}
            error={monstersError}
            query={query}
            onQueryChange={setQuery}
            placeholder={
              ruleset === '2024'
                ? hasPactOfTheChain
                  ? 'Search CR 0 Beast or Chain form (Owl, Cat, Imp, Sphinx of Wonder...)'
                  : 'Search any CR 0 Beast (Owl, Cat, Raven, Badger, Spider...)'
                : hasPactOfTheChain
                  ? 'Search familiar form (Owl, Cat, Imp, Pseudodragon, Quasit, Sprite...)'
                  : 'Search PHB familiar form (Owl, Cat, Raven, Bat, Spider...)'
            }
            searchAriaLabel="Search Find Familiar forms"
            showClearButton
            hasSourceFilter={Boolean(allowedSourceSet)}
            showAllSources={showAllSources}
            onToggleShowAllSources={() => setShowAllSources((v) => !v)}
            selectedMonsterId={familiarCompanion?.monsterId ?? null}
            onSelectMonster={handleSelectMonster}
            loadingLabel="Loading eligible familiar forms..."
            emptyLabel="No matching familiar forms."
            listMaxHeightClass="max-h-40"
            renderRowPrimary={(m) => {
              const isChain = isPactOfTheChainFamiliarName(m.name, ruleset);
              return (
                <span className="flex min-w-0 items-center gap-1.5 truncate">
                  <strong className="truncate font-medium">{m.name}</strong>
                  {isChain && (
                    <span className="shrink-0 rounded border border-zinc-600 bg-zinc-800 px-1 font-mono text-[9px] text-zinc-200">
                      Chain
                    </span>
                  )}
                  <span className="shrink-0 font-mono text-[10px] text-zinc-500">
                    ({m.source} · CR {m.cr})
                  </span>
                </span>
              );
            }}
          />
        </div>
      )}
    </div>
  );
});
