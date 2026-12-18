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
    <div className="mt-2 space-y-2.5 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] p-3 text-xs">
      {/* Header strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--folio-rule)] pb-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--folio-ink-muted)]" />
          <span className="font-folio-display font-semibold text-[var(--folio-ink)]">
            Find Familiar
          </span>
          <span className="text-[10px] italic text-[var(--folio-ink-muted)]">· {rulesHint}</span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close familiar panel"
            className="rounded-[2px] p-0.5 text-[var(--folio-ink-faint)] transition-colors hover:text-[var(--folio-ink)] print:hidden"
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
                    className="folio-pencil-box px-1.5 py-0.5 text-xs font-semibold text-[var(--folio-ink)] outline-none"
                  />
                ) : (
                  <span className="inline-flex items-center gap-1 font-semibold text-[var(--folio-ink)]">
                    {familiarCompanion.name}
                    {!readOnly && onUpdateCompanions && (
                      <button
                        type="button"
                        onClick={() => {
                          setNameDraft(familiarCompanion.name);
                          setEditingName(true);
                        }}
                        title={`Rename ${familiarCompanion.name}`}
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

                {!familiarCompanion.active && (
                  <span className="font-folio-mono rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-1.5 text-[9px] uppercase text-[var(--folio-accent)]">
                    In Pocket Dimension
                  </span>
                )}
              </div>

              {/* Creature Type segmented toggle */}
              {!readOnly && onUpdateCompanions && (
                <div className="flex flex-wrap items-center gap-1.5 print:hidden">
                  <span className="font-folio-mono text-[10px] uppercase tracking-[0.06em] text-[var(--folio-ink-faint)]">
                    Spirit
                  </span>
                  <div
                    role="group"
                    aria-label="Familiar creature type"
                    className="inline-flex items-center overflow-hidden rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)]"
                  >
                    {FAMILIAR_CREATURE_TYPES.map((ct, idx) => {
                      const active = (familiarCompanion.creatureType ?? 'Fey') === ct;
                      return (
                        <button
                          key={ct}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            updateCurrentFamiliar((c) => ({
                              ...c,
                              creatureType: ct,
                            }))
                          }
                          className={`px-2 py-0.5 text-[10px] font-medium transition-colors ${
                            idx > 0 ? 'border-l border-[var(--folio-rule)]' : ''
                          } ${
                            active
                              ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                              : 'text-[var(--folio-ink-muted)] hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]'
                          }`}
                        >
                          {ct}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {!readOnly && onUpdateCompanions && (
              <div className="flex flex-wrap items-center gap-1 print:hidden">
                <button
                  type="button"
                  onClick={() => setPickerOpen((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-paper-inset)]"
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
                  className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-0.5 text-[10px] text-[var(--folio-ink-muted)] transition-colors hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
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
                  className="rounded-[2px] p-1 text-[var(--folio-ink-faint)] transition-colors hover:bg-[var(--folio-accent-soft)] hover:text-[var(--folio-accent)]"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>

          {/* Vitals Bar: AC, Speed, HP, Temp HP */}
          <div className="folio-pencil-box flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5">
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
                    className="font-folio-mono w-11 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-1 py-0 text-center text-[11px] text-[var(--folio-ink)] outline-none"
                  />
                ) : familiarCompanion.tempHp > 0 ? (
                  <button
                    type="button"
                    onClick={() => setTempDraft(String(familiarCompanion.tempHp))}
                    title="Click to edit familiar Temp HP"
                    className="font-folio-mono rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-1.5 text-[10px] text-[var(--folio-ink)] hover:bg-[var(--folio-paper-elevated)]"
                  >
                    +{familiarCompanion.tempHp} THP
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setTempDraft('0')}
                    title="Set familiar Temp HP"
                    className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1 text-[9px] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)] print:hidden"
                  >
                    +THP
                  </button>
                )
              ) : familiarCompanion.tempHp > 0 ? (
                <span className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1.5 text-[10px] text-[var(--folio-ink)]">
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
                    className="font-folio-mono w-10 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1 py-0.5 text-center text-[11px] text-[var(--folio-ink)] outline-none focus:border-[var(--folio-rule-strong)]"
                  />
                  <button
                    type="button"
                    onClick={() => handleAdjustHp(-1)}
                    className="rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--folio-accent)] transition-opacity hover:opacity-85"
                  >
                    Dmg
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAdjustHp(1)}
                    className="rounded-[2px] border border-[var(--folio-ink)] bg-[var(--folio-ink)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--folio-paper)] transition-opacity hover:opacity-90"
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
                      className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-1 text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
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
            <div className="border-t border-[var(--folio-rule)] pt-2">
              <button
                type="button"
                onClick={() =>
                  statLoader.openStatBlock(
                    { key: familiarCompanion.id, monsterId: statMonsterId },
                    { toggle: true }
                  )
                }
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--folio-ink)] transition-colors hover:text-[var(--folio-accent)] print:hidden"
              >
                <BookOpen className="h-3 w-3 text-[var(--folio-ink-muted)]" />
                <span>{isStatOpen ? 'Hide Full Stat Block' : 'View Full Stat Block'}</span>
                {isStatOpen ? (
                  <ChevronUp className="h-3 w-3 text-[var(--folio-ink-faint)]" />
                ) : (
                  <ChevronDown className="h-3 w-3 text-[var(--folio-ink-faint)]" />
                )}
              </button>

              {isStatOpen && (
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
        <div className="space-y-2 border-t border-[var(--folio-rule)] pt-2 print:hidden">
          {!familiarCompanion && (
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <span className="font-folio-mono mb-1 block text-[10px] uppercase tracking-[0.06em] text-[var(--folio-ink-faint)]">
                  Spirit Type
                </span>
                <div
                  role="group"
                  aria-label="New familiar creature type"
                  className="inline-flex items-center overflow-hidden rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)]"
                >
                  {FAMILIAR_CREATURE_TYPES.map((ct, idx) => {
                    const active = draftType === ct;
                    return (
                      <button
                        key={ct}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setDraftType(ct)}
                        className={`px-2 py-1 text-[11px] font-medium transition-colors ${
                          idx > 0 ? 'border-l border-[var(--folio-rule)]' : ''
                        } ${
                          active
                            ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                            : 'text-[var(--folio-ink-muted)] hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]'
                        }`}
                      >
                        {ct}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="min-w-[150px] flex-1">
                <label className="font-folio-mono mb-1 block text-[10px] uppercase tracking-[0.06em] text-[var(--folio-ink-faint)]">
                  Custom Name (optional)
                </label>
                <input
                  type="text"
                  value={draftCustomName}
                  onChange={(e) => setDraftCustomName(e.target.value)}
                  placeholder="e.g. Hoot"
                  className="folio-pencil-box w-full px-2 py-1 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)]"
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
                  <strong className="truncate font-medium text-[var(--folio-ink)]">{m.name}</strong>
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
    </div>
  );
});
