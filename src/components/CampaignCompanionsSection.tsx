import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Shield,
  Swords,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  CampaignCompanion,
  CampaignRecord,
  CampaignSharedData,
  InitiativeCombatant,
  InitiativeState,
} from '../types/campaign';
import type { MonsterIndexEntry, MonsterStatBlock } from '../types/monster';
import { generateCharacterId } from '../data/defaultCharacter';
import { loadMonsterIndex, loadMonsterStatBlock } from '../data/monsters';
import { buildBestiarySourceSet, isSourceAllowed } from '../data/sources';
import { sortCombatants } from '../persistence/campaigns';
import { applyHpDelta } from '../engine/vitals';
import { filterAndRankBySearch } from '../utils/search';

const MonsterStatBlockPanel = lazy(() =>
  import('./MonsterStatBlockPanel').then((m) => ({ default: m.MonsterStatBlockPanel }))
);

interface CampaignCompanionsSectionProps {
  campaign: CampaignRecord;
  canManage: boolean;
  isBusy: boolean;
  onSaveSharedData: (
    next: CampaignSharedData,
    changedKeys?: Array<keyof CampaignSharedData>
  ) => Promise<boolean>;
  onUpdateInitiative: (next: InitiativeState) => void;
}

export function CampaignCompanionsSection({
  campaign,
  canManage,
  isBusy,
  onSaveSharedData,
  onUpdateInitiative,
}: CampaignCompanionsSectionProps) {
  const allCompanions = campaign.shared_data.companions ?? [];
  const visibleCompanions = canManage
    ? allCompanions
    : allCompanions.filter((c) => c.visibleToPlayers);

  // Add Companion modal/drawer state (DM/Co-DM only)
  const [addOpen, setAddOpen] = useState(false);
  const [addTab, setAddTab] = useState<'bestiary' | 'custom'>('bestiary');
  const [monsterIndex, setMonsterIndex] = useState<MonsterIndexEntry[] | null>(null);
  const [monsterLoading, setMonsterLoading] = useState(false);
  const [monsterError, setMonsterError] = useState<string | null>(null);
  const [monsterQuery, setMonsterQuery] = useState('');
  const [showAllSources, setShowAllSources] = useState(false);

  // Custom / Selected companion form fields
  const [draftName, setDraftName] = useState('');
  const [draftAc, setDraftAc] = useState('12');
  const [draftMaxHp, setDraftMaxHp] = useState('15');
  const [draftNotes, setDraftNotes] = useState('');
  const [draftMonsterId, setDraftMonsterId] = useState<string | undefined>(undefined);
  const [draftVisible, setDraftVisible] = useState(true);
  const [saving, setSaving] = useState(false);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  // Inline rename state (DM/Co-DM only)
  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [editingNameDraft, setEditingNameDraft] = useState('');

  // Inline HP & Temp HP controls
  const [hpDeltas, setHpDeltas] = useState<Record<string, string>>({});
  const [tempDrafts, setTempDrafts] = useState<Record<string, string>>({});
  const [sentNoticeId, setSentNoticeId] = useState<string | null>(null);

  // Lazy Stat Block drawer state
  const [statTarget, setStatTarget] = useState<{
    id: string;
    name: string;
    monsterId: string;
  } | null>(null);
  const [statBlock, setStatBlock] = useState<MonsterStatBlock | null>(null);
  const [statLoading, setStatLoading] = useState(false);
  const [statError, setStatError] = useState<string | null>(null);
  const statSeqRef = useRef(0);

  const allowedSourceSet = useMemo(
    () => buildBestiarySourceSet(campaign.allowed_sources),
    [campaign.allowed_sources]
  );

  const ensureMonsterIndex = () => {
    if (!canManage || monsterIndex !== null || monsterLoading) return;
    setMonsterLoading(true);
    setMonsterError(null);
    void loadMonsterIndex()
      .then((list) => setMonsterIndex(list))
      .catch((err) =>
        setMonsterError(err instanceof Error ? err.message : 'Failed to load monster index.')
      )
      .finally(() => setMonsterLoading(false));
  };

  const filteredMonsters = useMemo(() => {
    if (!monsterIndex) return [];
    const enforceSources = Boolean(allowedSourceSet && !showAllSources);
    const sourcePool = enforceSources && allowedSourceSet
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
      limit: 30,
    });
  }, [monsterIndex, monsterQuery, allowedSourceSet, showAllSources]);

  const persistCompanions = async (nextCompanions: CampaignCompanion[]) => {
    if (!canManage) return false;
    setSaving(true);
    try {
      return await onSaveSharedData(
        {
          ...campaign.shared_data,
          companions: nextCompanions,
        },
        ['companions']
      );
    } finally {
      setSaving(false);
    }
  };

  const resetAddForm = () => {
    setDraftName('');
    setDraftAc('12');
    setDraftMaxHp('15');
    setDraftNotes('');
    setDraftMonsterId(undefined);
    setDraftVisible(true);
  };

  const handleSelectBestiaryMonster = (m: MonsterIndexEntry) => {
    setDraftName(m.name);
    setDraftAc(String(m.ac));
    setDraftMaxHp(String(m.hp));
    setDraftMonsterId(m.id);
    window.requestAnimationFrame(() => {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    });
  };

  const handleStartRename = (comp: CampaignCompanion) => {
    if (!canManage) return;
    setEditingNameId(comp.id);
    setEditingNameDraft(comp.name);
  };

  const handleCancelRename = () => {
    setEditingNameId(null);
    setEditingNameDraft('');
  };

  const handleCommitRename = async (comp: CampaignCompanion) => {
    if (!canManage) return;
    const trimmed = editingNameDraft.trim();
    setEditingNameId(null);
    setEditingNameDraft('');
    if (!trimmed || trimmed === comp.name) return;
    if (statTarget?.id === comp.id) {
      setStatTarget((prev) => (prev ? { ...prev, name: trimmed } : prev));
    }
    await persistCompanions(
      allCompanions.map((c) => (c.id === comp.id ? { ...c, name: trimmed } : c))
    );
  };

  const handleAddCompanion = async () => {
    if (!canManage) return;
    const cleanName = draftName.trim();
    if (!cleanName) return;
    const maxHp = Math.max(1, Math.floor(Number(draftMaxHp) || 1));
    const ac = Math.max(0, Math.floor(Number(draftAc) || 10));
    const created: CampaignCompanion = {
      id: generateCharacterId(),
      name: cleanName,
      ...(draftMonsterId ? { monsterId: draftMonsterId } : {}),
      ...(draftNotes.trim() ? { customNotes: draftNotes.trim() } : {}),
      currentHp: maxHp,
      maxHp,
      tempHp: 0,
      ac,
      visibleToPlayers: draftVisible,
    };
    const ok = await persistCompanions([...allCompanions, created]);
    if (ok) {
      resetAddForm();
      setAddOpen(false);
    }
  };

  const handleAdjustHp = (comp: CampaignCompanion, sign: -1 | 1) => {
    if (!canManage) return;
    const raw = hpDeltas[comp.id] ?? '5';
    const amt = Math.max(0, Math.floor(Number(raw) || 0));
    if (amt <= 0) return;

    const { currentHp: nextHp, tempHp: nextTemp } = applyHpDelta(
      { currentHp: comp.currentHp, maxHp: comp.maxHp, tempHp: comp.tempHp },
      sign < 0 ? 'damage' : 'heal',
      amt
    );
    void persistCompanions(
      allCompanions.map((c) =>
        c.id === comp.id ? { ...c, currentHp: nextHp, tempHp: nextTemp } : c
      )
    );
  };

  const handleCommitTempHp = (comp: CampaignCompanion) => {
    const raw = tempDrafts[comp.id];
    setTempDrafts((prev) => {
      if (!(comp.id in prev)) return prev;
      const copy = { ...prev };
      delete copy[comp.id];
      return copy;
    });
    if (!canManage || raw === undefined) return;
    const parsed = raw.trim() === '' ? 0 : Math.max(0, Math.floor(Number(raw) || 0));
    if (parsed !== comp.tempHp) {
      void persistCompanions(
        allCompanions.map((c) => (c.id === comp.id ? { ...c, tempHp: parsed } : c))
      );
    }
  };

  const handleResetHp = (comp: CampaignCompanion) => {
    if (!canManage) return;
    void persistCompanions(
      allCompanions.map((c) =>
        c.id === comp.id ? { ...c, currentHp: c.maxHp, tempHp: 0 } : c
      )
    );
  };

  // Close open stat block drawer if permissions or sharing status are revoked
  useEffect(() => {
    if (!statTarget) return;
    const matched = allCompanions.find((c) => c.id === statTarget.id);
    const stillAllowed = Boolean(
      matched &&
        matched.monsterId &&
        (canManage || (matched.visibleToPlayers && matched.statBlockVisibleToPlayers))
    );
    if (!stillAllowed) {
      setStatTarget(null);
      setStatBlock(null);
      setStatError(null);
    }
  }, [allCompanions, canManage, statTarget]);

  const handleToggleVisible = (comp: CampaignCompanion) => {
    if (!canManage) return;
    void persistCompanions(
      allCompanions.map((c) =>
        c.id === comp.id ? { ...c, visibleToPlayers: !c.visibleToPlayers } : c
      )
    );
  };

  const handleToggleShareStatBlock = (comp: CampaignCompanion) => {
    if (!canManage || !comp.monsterId || !comp.visibleToPlayers) return;
    void persistCompanions(
      allCompanions.map((c) =>
        c.id === comp.id
          ? { ...c, statBlockVisibleToPlayers: !c.statBlockVisibleToPlayers }
          : c
      )
    );
  };

  const handleDeleteCompanion = (comp: CampaignCompanion) => {
    if (!canManage) return;
    if (!window.confirm(`Remove companion "${comp.name}" from the party roster?`)) return;
    if (statTarget?.id === comp.id) {
      setStatTarget(null);
      setStatBlock(null);
    }
    void persistCompanions(allCompanions.filter((c) => c.id !== comp.id));
  };

  const handleViewStatBlock = (comp: CampaignCompanion) => {
    const allowed = Boolean(
      comp.monsterId &&
        (canManage || (comp.visibleToPlayers && comp.statBlockVisibleToPlayers))
    );
    if (!allowed || !comp.monsterId) return;
    if (statTarget?.id === comp.id) {
      setStatTarget(null);
      return;
    }
    const targetMonsterId = comp.monsterId;
    setStatTarget({ id: comp.id, name: comp.name, monsterId: targetMonsterId });
    setStatLoading(true);
    setStatError(null);
    const seq = statSeqRef.current + 1;
    statSeqRef.current = seq;
    void loadMonsterStatBlock(targetMonsterId)
      .then((block) => {
        if (statSeqRef.current !== seq) return;
        setStatBlock(block);
      })
      .catch((err) => {
        if (statSeqRef.current !== seq) return;
        setStatBlock(null);
        setStatError(err instanceof Error ? err.message : 'Failed to load stat block.');
      })
      .finally(() => {
        if (statSeqRef.current === seq) setStatLoading(false);
      });
  };

  const handleSendToInitiative = (comp: CampaignCompanion) => {
    if (!canManage) return;
    const initState = campaign.initiative_state;
    const cachedDexMod =
      monsterIndex && comp.monsterId
        ? monsterIndex.find((m) => m.id === comp.monsterId)?.dexMod ?? 0
        : 0;
    const roll = Math.floor(Math.random() * 20) + 1 + cachedDexMod;
    const activeId = initState.combatants[initState.activeIndex]?.id ?? null;

    const newCombatant: InitiativeCombatant = {
      id: generateCharacterId(),
      name: comp.name,
      initiative: roll,
      initModifier: cachedDexMod,
      // Explicitly tag as allied companion (never PC) so badge never flickers and "Clear Monsters" preserves it
      type: 'companion',
      isPc: false,
      companionId: comp.id,
      ...(comp.monsterId ? { monsterId: comp.monsterId } : {}),
      maxHp: comp.maxHp,
      currentHp: comp.currentHp,
      ...(comp.tempHp > 0 ? { tempHp: comp.tempHp } : {}),
      ac: comp.ac,
      conditions: [],
      ...(comp.customNotes ? { notes: comp.customNotes } : {}),
    };

    const sorted = sortCombatants([...initState.combatants, newCombatant]);
    const nextActiveIndex = activeId
      ? Math.max(0, sorted.findIndex((c) => c.id === activeId))
      : 0;
    onUpdateInitiative({
      ...initState,
      activeIndex: nextActiveIndex,
      combatants: sorted,
    });
    setSentNoticeId(comp.id);
    window.setTimeout(() => {
      setSentNoticeId((prev) => (prev === comp.id ? null : prev));
    }, 2200);
  };

  // Hide completely for non-DM players when there are no visible companions
  if (!canManage && visibleCompanions.length === 0) {
    return null;
  }

  return (
    <div className="space-y-3 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800/90 bg-zinc-900/35 px-4 py-3">
        <div className="flex items-center gap-2">
          <Shield className="h-3.5 w-3.5 text-zinc-400" />
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-300">
            Companions &amp; Allied NPCs
          </h3>
          <span className="font-mono text-[10px] text-zinc-500">
            ({visibleCompanions.length})
          </span>
        </div>

        {canManage && (
          <button
            type="button"
            disabled={isBusy || saving}
            onClick={() => {
              const nextOpen = !addOpen;
              setAddOpen(nextOpen);
              if (nextOpen && addTab === 'bestiary') {
                ensureMonsterIndex();
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-zinc-100 transition hover:border-zinc-500 hover:bg-zinc-800 disabled:opacity-40"
          >
            <UserPlus className="h-3.5 w-3.5" />
            {addOpen ? 'Close' : '+ Add Companion'}
          </button>
        )}
      </div>

      {/* DM-Only Add Companion Drawer */}
      {canManage && addOpen && (
        <div className="space-y-3 rounded-xl border border-zinc-700/90 bg-zinc-900/45 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-2.5">
            <div className="inline-flex rounded-md border border-zinc-800 bg-zinc-950 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setAddTab('bestiary');
                  ensureMonsterIndex();
                }}
                className={`rounded px-2.5 py-1 font-medium transition ${
                  addTab === 'bestiary'
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                5etools Monster
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddTab('custom');
                  setDraftMonsterId(undefined);
                }}
                className={`rounded px-2.5 py-1 font-medium transition ${
                  addTab === 'custom'
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                Custom NPC
              </button>
            </div>
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              aria-label="Close add companion form"
              className="rounded p-1 text-zinc-500 hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {addTab === 'bestiary' && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[200px] flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="text"
                    value={monsterQuery}
                    onFocus={ensureMonsterIndex}
                    onChange={(e) => {
                      setMonsterQuery(e.target.value);
                      ensureMonsterIndex();
                    }}
                    placeholder="Search 5etools monster (e.g. Guard, Wolf, Veteran, Mastiff)..."
                    className="w-full rounded-md border border-zinc-800 bg-zinc-950 py-1.5 pl-8 pr-3 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                  />
                </div>
                {allowedSourceSet && (
                  <button
                    type="button"
                    onClick={() => setShowAllSources((v) => !v)}
                    className={`rounded-md border px-2 py-1.5 font-mono text-[10px] font-medium transition ${
                      showAllSources
                        ? 'border-zinc-500 bg-zinc-800 text-zinc-100'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-600'
                    }`}
                  >
                    {showAllSources ? 'All Sources' : 'Campaign Sources'}
                  </button>
                )}
              </div>

              <div className="max-h-44 overflow-y-auto rounded-lg border border-zinc-800/80 bg-zinc-950/75">
                {monsterLoading ? (
                  <div className="py-5 text-center text-xs text-zinc-500">
                    Loading 5etools bestiary...
                  </div>
                ) : monsterError ? (
                  <div className="py-4 text-center text-xs text-zinc-400">{monsterError}</div>
                ) : filteredMonsters.length === 0 ? (
                  <div className="py-4 text-center text-xs text-zinc-500">
                    No matching monsters.
                  </div>
                ) : (
                  <div className="divide-y divide-zinc-800/50">
                    {filteredMonsters.map((m) => {
                      const picked = draftMonsterId === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleSelectBestiaryMonster(m)}
                          className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs transition ${
                            picked ? 'bg-zinc-800 text-zinc-50' : 'text-zinc-300 hover:bg-zinc-900'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate font-medium">{m.name}</span>
                            <span className="rounded border border-zinc-800 bg-zinc-950 px-1 font-mono text-[9px] text-zinc-400">
                              {m.source}
                            </span>
                            <span className="font-mono text-[10px] text-zinc-500">CR {m.cr}</span>
                          </div>
                          <span className="shrink-0 font-mono text-[10px] text-zinc-400">
                            AC {m.ac} · HP {m.hp}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Companion Details & Submit */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-12">
            <div className="col-span-2 sm:col-span-4">
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="block text-[10px] text-zinc-500">Companion Name</label>
                {draftMonsterId && (
                  <span className="truncate font-mono text-[9px] text-zinc-500">
                    Stat block: {draftMonsterId.split('|')[0]}
                    {draftMonsterId.split('|')[1] ? ` · ${draftMonsterId.split('|')[1]}` : ''}
                  </span>
                )}
              </div>
              <input
                ref={nameInputRef}
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && draftName.trim() && !saving && !isBusy) {
                    e.preventDefault();
                    void handleAddCompanion();
                  }
                }}
                placeholder="e.g. Sildar Hallwinter, Droop..."
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-zinc-500"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[10px] text-zinc-500">AC</label>
              <input
                type="number"
                min={0}
                value={draftAc}
                onChange={(e) => setDraftAc(e.target.value)}
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-center font-mono text-xs text-zinc-100 outline-none focus:border-zinc-500"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[10px] text-zinc-500">Max HP</label>
              <input
                type="number"
                min={1}
                value={draftMaxHp}
                onChange={(e) => setDraftMaxHp(e.target.value)}
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-center font-mono text-xs text-zinc-100 outline-none focus:border-zinc-500"
              />
            </div>
            <div className="col-span-2 sm:col-span-4">
              <label className="mb-1 block text-[10px] text-zinc-500">Notes (optional)</label>
              <input
                type="text"
                value={draftNotes}
                onChange={(e) => setDraftNotes(e.target.value)}
                placeholder="Role, loyalty, equipment..."
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-zinc-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={draftVisible}
                onChange={(e) => setDraftVisible(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-zinc-700 bg-zinc-950 accent-zinc-100"
              />
              <span>Visible to Players</span>
            </label>
            <button
              type="button"
              disabled={!draftName.trim() || saving || isBusy}
              onClick={() => void handleAddCompanion()}
              className="inline-flex items-center gap-1.5 rounded-md bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-950 transition hover:bg-white disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              Add to Roster
            </button>
          </div>
        </div>
      )}

      {/* Companion Cards Grid */}
      {visibleCompanions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/20 px-6 py-7 text-center text-xs text-zinc-500">
          No allied NPCs or party companions yet. Click <strong className="text-zinc-300">+ Add Companion</strong> above to add a sidekick, mount, or hireling.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {visibleCompanions.map((comp) => {
            const deltaVal = hpDeltas[comp.id] ?? '5';
            const isEditingTemp = comp.id in tempDrafts;
            const isEditingName = canManage && editingNameId === comp.id;
            const [baseMonsterName = '', monsterSource = ''] = comp.monsterId
              ? comp.monsterId.split('|')
              : [];
            const cleanBaseName = baseMonsterName.trim();
            const hasCustomMonsterName = Boolean(
              cleanBaseName && cleanBaseName.toLowerCase() !== comp.name.trim().toLowerCase()
            );
            return (
              <div
                key={comp.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4 transition hover:border-zinc-700"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      {isEditingName ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            autoFocus
                            value={editingNameDraft}
                            onChange={(e) => setEditingNameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleCommitRename(comp);
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                handleCancelRename();
                              }
                            }}
                            aria-label={`Edit name for ${comp.name}`}
                            className="min-w-0 flex-1 rounded border border-zinc-600 bg-zinc-950 px-2 py-0.5 text-xs font-semibold text-zinc-50 outline-none focus:border-zinc-400"
                          />
                          <button
                            type="button"
                            disabled={!editingNameDraft.trim() || saving || isBusy}
                            onClick={() => void handleCommitRename(comp)}
                            title="Save name"
                            aria-label="Save companion name"
                            className="rounded border border-zinc-700 bg-zinc-100 p-1 text-zinc-950 transition hover:bg-white disabled:opacity-40"
                          >
                            <Check className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={handleCancelRename}
                            title="Cancel rename"
                            aria-label="Cancel rename"
                            className="rounded border border-zinc-800 bg-zinc-950 p-1 text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-100"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h4 className="truncate text-sm font-semibold text-zinc-50">
                            {comp.name}
                          </h4>
                          {canManage && (
                            <button
                              type="button"
                              disabled={saving || isBusy}
                              onClick={() => handleStartRename(comp)}
                              title={`Rename ${comp.name}`}
                              aria-label={`Rename ${comp.name}`}
                              className="rounded p-0.5 text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-200 disabled:opacity-40"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          )}
                          <span className="rounded border border-zinc-800 bg-zinc-950 px-1 font-mono text-[9px] uppercase text-zinc-400">
                            NPC
                          </span>
                          {canManage && hasCustomMonsterName && (
                            <span
                              title={`Stat block: ${cleanBaseName}${monsterSource ? ` (${monsterSource})` : ''}`}
                              className="rounded border border-zinc-800/90 bg-zinc-950/80 px-1.5 font-mono text-[9px] text-zinc-500"
                            >
                              {cleanBaseName}
                            </span>
                          )}
                          {canManage && !hasCustomMonsterName && monsterSource && (
                            <span className="rounded border border-zinc-800 bg-zinc-950 px-1 font-mono text-[9px] text-zinc-500">
                              {monsterSource}
                            </span>
                          )}
                        </div>
                      )}
                      {comp.customNotes && (
                        <p className="mt-0.5 text-[11px] text-zinc-400">{comp.customNotes}</p>
                      )}
                    </div>

                    {canManage && (
                      <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                        <button
                          type="button"
                          disabled={saving || isBusy}
                          onClick={() => handleToggleVisible(comp)}
                          title={
                            comp.visibleToPlayers
                              ? 'Visible to players — click to hide'
                              : 'Hidden from players — click to share'
                          }
                          className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[9px] transition ${
                            comp.visibleToPlayers
                              ? 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-500'
                              : 'border-zinc-800 bg-zinc-950 text-zinc-500 hover:border-zinc-600'
                          }`}
                        >
                          {comp.visibleToPlayers ? (
                            <>
                              <Eye className="h-2.5 w-2.5" />
                              Visible
                            </>
                          ) : (
                            <>
                              <EyeOff className="h-2.5 w-2.5" />
                              Hidden
                            </>
                          )}
                        </button>
                        {comp.monsterId && (
                          <button
                            type="button"
                            disabled={!comp.visibleToPlayers || saving || isBusy}
                            onClick={() => handleToggleShareStatBlock(comp)}
                            title={
                              !comp.visibleToPlayers
                                ? 'Make companion visible to players first to share its stat block'
                                : comp.statBlockVisibleToPlayers
                                  ? 'Stat block shared with players — click to restrict to DM only'
                                  : 'Stat block DM only — click to share with players'
                            }
                            className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[9px] transition disabled:cursor-not-allowed disabled:opacity-35 ${
                              comp.visibleToPlayers && comp.statBlockVisibleToPlayers
                                ? 'border-zinc-300 bg-zinc-100 text-zinc-950 hover:bg-white'
                                : 'border-zinc-800 bg-zinc-950 text-zinc-500 hover:border-zinc-600 hover:text-zinc-300'
                            }`}
                          >
                            <BookOpen className="h-2.5 w-2.5" />
                            {comp.visibleToPlayers && comp.statBlockVisibleToPlayers
                              ? 'Stat Block Shared'
                              : 'Share Stat Block'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* HP, Temp HP & AC Strip */}
                  <div className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-zinc-800/90 bg-zinc-800/80 text-center">
                    <div className="bg-zinc-950 px-2 py-1.5">
                      <div className="text-[9px] uppercase text-zinc-500">HP</div>
                      <div className="font-mono text-xs font-semibold text-zinc-100 tabular-nums">
                        {comp.currentHp}/{comp.maxHp}
                      </div>
                    </div>
                    <div className="bg-zinc-950 px-2 py-1.5">
                      <div className="text-[9px] uppercase text-zinc-500">Temp HP</div>
                      {canManage ? (
                        isEditingTemp ? (
                          <input
                            type="number"
                            min={0}
                            autoFocus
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
                            className="w-12 rounded border border-zinc-600 bg-zinc-900 px-1 py-0 text-center font-mono text-xs text-zinc-100 outline-none"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setTempDrafts((prev) => ({ ...prev, [comp.id]: String(comp.tempHp) }))
                            }
                            title="Click to edit Temp HP"
                            className="font-mono text-xs font-semibold text-zinc-200 underline decoration-zinc-700 decoration-dotted underline-offset-2 hover:text-white"
                          >
                            {comp.tempHp > 0 ? `+${comp.tempHp}` : '0'}
                          </button>
                        )
                      ) : (
                        <div className="font-mono text-xs font-semibold text-zinc-200 tabular-nums">
                          {comp.tempHp > 0 ? `+${comp.tempHp}` : '—'}
                        </div>
                      )}
                    </div>
                    <div className="bg-zinc-950 px-2 py-1.5">
                      <div className="text-[9px] uppercase text-zinc-500">AC</div>
                      <div className="font-mono text-xs font-semibold text-zinc-100 tabular-nums">
                        {comp.ac}
                      </div>
                    </div>
                  </div>

                  {/* DM Inline Damage / Heal Bar */}
                  {canManage && (
                    <div className="mt-2.5 flex items-center gap-1.5">
                      <input
                        type="number"
                        min={1}
                        value={deltaVal}
                        onChange={(e) =>
                          setHpDeltas((prev) => ({ ...prev, [comp.id]: e.target.value }))
                        }
                        aria-label={`HP delta for ${comp.name}`}
                        className="w-12 rounded border border-zinc-800 bg-zinc-950 px-1.5 py-1 text-center font-mono text-[11px] text-zinc-100 outline-none focus:border-zinc-500"
                      />
                      <button
                        type="button"
                        disabled={saving || isBusy}
                        onClick={() => handleAdjustHp(comp, -1)}
                        className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10px] font-medium text-zinc-200 transition hover:border-zinc-500 disabled:opacity-40"
                      >
                        Dmg
                      </button>
                      <button
                        type="button"
                        disabled={saving || isBusy}
                        onClick={() => handleAdjustHp(comp, 1)}
                        className="flex-1 rounded bg-zinc-100 px-2 py-1 text-[10px] font-medium text-zinc-950 transition hover:bg-white disabled:opacity-40"
                      >
                        Heal
                      </button>
                      {(comp.currentHp < comp.maxHp || comp.tempHp > 0) && (
                        <button
                          type="button"
                          disabled={saving || isBusy}
                          onClick={() => handleResetHp(comp)}
                          title="Restore to full HP"
                          className="rounded border border-zinc-800 bg-zinc-950 p-1 text-zinc-500 transition hover:border-zinc-600 hover:text-zinc-200"
                        >
                          <RotateCcw className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Footer Actions */}
                {canManage ? (
                  <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-zinc-800/70 pt-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSendToInitiative(comp)}
                        className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10px] font-medium text-zinc-100 transition hover:border-zinc-500 hover:bg-zinc-800"
                      >
                        <Swords className="h-3 w-3" />
                        {sentNoticeId === comp.id ? 'Added!' : 'Send to Initiative'}
                      </button>
                      {comp.monsterId && (
                        <button
                          type="button"
                          onClick={() => handleViewStatBlock(comp)}
                          className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[10px] font-medium transition ${
                            statTarget?.id === comp.id
                              ? 'border-zinc-300 bg-zinc-100 text-zinc-950'
                              : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600 hover:text-zinc-100'
                          }`}
                        >
                          <BookOpen className="h-3 w-3" />
                          Stat Block
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={saving || isBusy}
                      onClick={() => handleDeleteCompanion(comp)}
                      title={`Remove ${comp.name}`}
                      className="rounded p-1 text-zinc-600 transition hover:bg-zinc-800 hover:text-zinc-200 disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : comp.visibleToPlayers && comp.statBlockVisibleToPlayers && comp.monsterId ? (
                  <div className="flex items-center justify-start border-t border-zinc-800/70 pt-2.5">
                    <button
                      type="button"
                      onClick={() => handleViewStatBlock(comp)}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[10px] font-medium transition ${
                        statTarget?.id === comp.id
                          ? 'border-zinc-300 bg-zinc-100 text-zinc-950'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600 hover:text-zinc-100'
                      }`}
                    >
                      <BookOpen className="h-3 w-3" />
                      View Stat Block
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {/* Lazy-Loaded Stat Block Drawer (DM/Co-DM or player-shared companion) */}
      {statTarget && (
        <Suspense
          fallback={
            <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-6 text-center text-xs text-zinc-500">
              Loading stat block...
            </div>
          }
        >
          <MonsterStatBlockPanel
            combatantName={statTarget.name}
            monsterId={statTarget.monsterId}
            statBlock={statBlock}
            isLoading={statLoading}
            error={statError}
            onClose={() => setStatTarget(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
