import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Dices,
  Eye,
  EyeOff,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Skull,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  CampaignRecord,
  InitiativeCombatant,
  InitiativeState,
} from '../types/campaign';
import type { CharacterSheet } from '../types/character';
import type { StoredCharacterRecord } from '../persistence/storage';
import { generateCharacterId } from '../data/defaultCharacter';
import { sortCombatants } from '../persistence/campaigns';
import { STANDARD_CONDITIONS, formatSigned } from '../engine/constants';

interface InitiativeTrackerProps {
  campaign: CampaignRecord;
  rosterEntries: Array<{ record: StoredCharacterRecord; sheet: CharacterSheet }>;
  canEdit: boolean;
  isSupabaseMode: boolean;
  isSyncing: boolean;
  onUpdateInitiative: (next: InitiativeState) => void;
  onRefresh: () => void;
}

export function InitiativeTracker({
  campaign,
  rosterEntries,
  canEdit,
  isSupabaseMode,
  isSyncing,
  onUpdateInitiative,
  onRefresh,
}: InitiativeTrackerProps) {
  const initState = campaign.initiative_state;
  const { round, activeIndex, combatants } = initState;
  const isVisibleToPlayers = initState.visibleToPlayers !== false;
  const visibilityField: Partial<InitiativeState> = isVisibleToPlayers
    ? {}
    : { visibleToPlayers: false };

  // Add Monster / NPC inline form state
  const [npcName, setNpcName] = useState('');
  const [npcInit, setNpcInit] = useState('10');
  const [npcMod, setNpcMod] = useState('0');
  const [npcHp, setNpcHp] = useState('');
  const [npcAc, setNpcAc] = useState('');
  const [npcQty, setNpcQty] = useState('1');
  const [hpDeltas, setHpDeltas] = useState<Record<string, string>>({});
  // U3: Local draft buffers so typing negative numbers or notes doesn't spam Supabase or re-sort mid-keystroke
  const [initDrafts, setInitDrafts] = useState<Record<string, string>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const noteTimersRef = useRef<Record<string, number>>({});
  const latestInitStateRef = useRef(initState);
  latestInitStateRef.current = initState;
  const onUpdateRef = useRef(onUpdateInitiative);
  onUpdateRef.current = onUpdateInitiative;

  useEffect(() => {
    const timers = noteTimersRef.current;
    return () => {
      for (const id of Object.keys(timers)) {
        window.clearTimeout(timers[id]);
      }
    };
  }, []);

  const commitInitDraft = (c: InitiativeCombatant) => {
    const raw = initDrafts[c.id];
    setInitDrafts((prev) => {
      if (!(c.id in prev)) return prev;
      const copy = { ...prev };
      delete copy[c.id];
      return copy;
    });
    if (raw === undefined) return;
    const trimmed = raw.trim();
    if (trimmed === '' || trimmed === '-') return;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return;
    const nextVal = Math.floor(parsed);
    if (nextVal !== c.initiative) {
      handleUpdateCombatant(c.id, { initiative: nextVal }, true);
    }
  };

  const commitNoteDraft = (id: string, explicitValue?: string) => {
    if (noteTimersRef.current[id] !== undefined) {
      window.clearTimeout(noteTimersRef.current[id]);
      delete noteTimersRef.current[id];
    }
    const val = explicitValue ?? noteDrafts[id];
    if (val === undefined) return;
    setNoteDrafts((prev) => {
      if (!(id in prev)) return prev;
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    const current = latestInitStateRef.current.combatants.find((x) => x.id === id);
    if (!current || (current.notes ?? '') === val) return;
    onUpdateRef.current({
      ...latestInitStateRef.current,
      combatants: latestInitStateRef.current.combatants.map((x) =>
        x.id === id ? { ...x, notes: val } : x
      ),
    });
  };

  const handleChangeNoteDraft = (id: string, val: string) => {
    setNoteDrafts((prev) => ({ ...prev, [id]: val }));
    if (noteTimersRef.current[id] !== undefined) {
      window.clearTimeout(noteTimersRef.current[id]);
    }
    noteTimersRef.current[id] = window.setTimeout(() => {
      delete noteTimersRef.current[id];
      commitNoteDraft(id, val);
    }, 550);
  };

  const commitWithSort = (
    nextCombatants: InitiativeCombatant[],
    preserveActiveId?: string | null,
    nextRound = round,
    explicitActiveIndex?: number
  ) => {
    const sorted = sortCombatants(nextCombatants);
    let nextActiveIndex = explicitActiveIndex ?? 0;
    if (explicitActiveIndex === undefined) {
      if (preserveActiveId) {
        const foundIdx = sorted.findIndex((c) => c.id === preserveActiveId);
        nextActiveIndex = foundIdx >= 0 ? foundIdx : 0;
      } else {
        nextActiveIndex = sorted.length > 0 ? Math.min(activeIndex, sorted.length - 1) : 0;
      }
    }
    onUpdateInitiative({
      round: Math.max(1, nextRound),
      activeIndex: sorted.length > 0 ? Math.max(0, Math.min(sorted.length - 1, nextActiveIndex)) : 0,
      combatants: sorted,
      ...visibilityField,
    });
  };

  const activeCombatantId = combatants[activeIndex]?.id ?? null;

  const handleToggleVisibility = () => {
    if (!canEdit) return;
    onUpdateInitiative({
      ...initState,
      visibleToPlayers: !isVisibleToPlayers,
    });
  };

  const handleNextTurn = () => {
    if (!canEdit || combatants.length === 0) return;
    const nextIdx = activeIndex + 1;
    if (nextIdx >= combatants.length) {
      onUpdateInitiative({ round: round + 1, activeIndex: 0, combatants, ...visibilityField });
    } else {
      onUpdateInitiative({ round, activeIndex: nextIdx, combatants, ...visibilityField });
    }
  };

  const handlePrevTurn = () => {
    if (!canEdit || combatants.length === 0 || (round <= 1 && activeIndex === 0)) return;
    if (activeIndex === 0) {
      onUpdateInitiative({
        round: Math.max(1, round - 1),
        activeIndex: combatants.length - 1,
        combatants,
        ...visibilityField,
      });
    } else {
      onUpdateInitiative({ round, activeIndex: activeIndex - 1, combatants, ...visibilityField });
    }
  };

  const handleAddParty = () => {
    if (!canEdit) return;
    const existingCharIds = new Set(combatants.map((c) => c.characterId).filter(Boolean));
    const additions: InitiativeCombatant[] = [];
    for (const { record, sheet } of rosterEntries) {
      if (existingCharIds.has(record.id)) continue;
      additions.push({
        id: generateCharacterId(),
        name: record.name,
        initiative: sheet.initiative,
        initModifier: sheet.initiative,
        type: 'pc',
        characterId: record.id,
        maxHp: sheet.maxHp,
        currentHp: sheet.currentHp,
        ac: sheet.armorClass,
        conditions: [...sheet.state.conditions],
        notes: sheet.state.concentratingSpell ? `Conc: ${sheet.state.concentratingSpell}` : undefined,
      });
    }
    if (additions.length === 0) return;
    commitWithSort([...combatants, ...additions], activeCombatantId);
  };

  const handleRollAllPcs = () => {
    if (!canEdit) return;
    const updated = combatants.map((c) => {
      if (c.type !== 'pc') return c;
      const roll = Math.floor(Math.random() * 20) + 1;
      return { ...c, initiative: roll + (c.initModifier ?? 0) };
    });
    commitWithSort(updated, null, round, 0);
  };

  const handleAddMonster = (rollEach: boolean) => {
    if (!canEdit) return;
    const trimmed = npcName.trim();
    if (!trimmed) return;
    const qty = Math.max(1, Math.min(20, Math.floor(Number(npcQty) || 1)));
    const mod = Math.floor(Number(npcMod) || 0);
    const manualInit = Math.floor(Number(npcInit) || 0);
    const parsedHp = npcHp.trim() ? Math.max(1, Math.floor(Number(npcHp) || 1)) : undefined;
    const parsedAc = npcAc.trim() ? Math.max(0, Math.floor(Number(npcAc) || 10)) : undefined;

    // U3: Derive next monster suffix from the maximum existing exact base-name number
    const baseLower = trimmed.toLowerCase();
    const escapedBase = baseLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const numberedRegex = new RegExp(`^${escapedBase}\\s+(\\d+)$`);
    let maxExistingNum = 0;
    let hasExactBase = false;
    for (const c of combatants) {
      const lowerName = c.name.trim().toLowerCase();
      if (lowerName === baseLower) {
        hasExactBase = true;
        maxExistingNum = Math.max(maxExistingNum, 1);
      } else {
        const match = lowerName.match(numberedRegex);
        if (match) {
          maxExistingNum = Math.max(maxExistingNum, Number(match[1]) || 0);
        }
      }
    }

    const created: InitiativeCombatant[] = [];
    for (let i = 0; i < qty; i++) {
      const numLabel =
        qty > 1 || hasExactBase || maxExistingNum > 0 ? ` ${maxExistingNum + i + 1}` : '';
      const initVal = rollEach ? Math.floor(Math.random() * 20) + 1 + mod : manualInit;
      created.push({
        id: generateCharacterId(),
        name: `${trimmed}${numLabel}`,
        initiative: initVal,
        initModifier: mod,
        type: 'monster',
        maxHp: parsedHp,
        currentHp: parsedHp,
        ac: parsedAc,
        conditions: [],
      });
    }

    commitWithSort([...combatants, ...created], activeCombatantId);
    setNpcName('');
    setNpcQty('1');
  };

  const handleUpdateCombatant = (
    id: string,
    patch: Partial<InitiativeCombatant>,
    resort = false
  ) => {
    if (!canEdit) return;
    const next = combatants.map((c) => (c.id === id ? { ...c, ...patch } : c));
    if (resort) {
      commitWithSort(next, activeCombatantId);
    } else {
      onUpdateInitiative({ ...initState, combatants: next });
    }
  };

  const handleApplyCombatantHpDelta = (combatant: InitiativeCombatant, sign: -1 | 1) => {
    if (!canEdit) return;
    const raw = hpDeltas[combatant.id] ?? '5';
    const amt = Math.max(0, Math.floor(Number(raw) || 0));
    if (amt <= 0) return;
    const cur = combatant.currentHp ?? combatant.maxHp ?? 0;
    const max = combatant.maxHp ?? Math.max(cur, cur + amt);
    const nextHp =
      sign < 0 ? Math.max(0, cur - amt) : Math.min(max, cur + amt);
    handleUpdateCombatant(combatant.id, { currentHp: nextHp });
  };

  const handleRemoveCombatant = (id: string) => {
    if (!canEdit) return;
    const idx = combatants.findIndex((c) => c.id === id);
    if (idx === -1) return;
    if (noteTimersRef.current[id] !== undefined) {
      window.clearTimeout(noteTimersRef.current[id]);
      delete noteTimersRef.current[id];
    }
    const next = combatants.filter((c) => c.id !== id);
    let nextActive = activeIndex;
    let nextRound = round;
    if (next.length === 0) {
      nextActive = 0;
    } else if (idx < activeIndex) {
      nextActive = Math.max(0, activeIndex - 1);
    } else if (idx === activeIndex && idx === combatants.length - 1) {
      // Removing the final active combatant advances cleanly into the next round
      nextActive = 0;
      nextRound = round + 1;
    } else if (nextActive >= next.length) {
      nextActive = 0;
    }
    onUpdateInitiative({ ...initState, round: nextRound, activeIndex: nextActive, combatants: next });
  };

  const handleClearMonsters = () => {
    if (!canEdit) return;
    const remaining = combatants.filter((c) => c.type === 'pc');
    commitWithSort(remaining, activeCombatantId, round);
  };

  const handleResetCombat = () => {
    if (!canEdit) return;
    if (combatants.length > 0 && !window.confirm('Reset combat and clear all combatants?')) {
      return;
    }
    onUpdateInitiative({ round: 1, activeIndex: 0, combatants: [], ...visibilityField });
  };

  const hasPcsInTracker = combatants.some((c) => c.type === 'pc');
  const hasMonstersInTracker = combatants.some((c) => c.type === 'monster');

  if (!canEdit && !isVisibleToPlayers) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-[11px] text-zinc-400">
              <EyeOff className="h-3.5 w-3.5 text-zinc-500" />
              Hidden by DM
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                title={
                  isSupabaseMode
                    ? 'Subscribed to live Supabase Realtime updates'
                    : 'Local mode (configure Supabase for multi-player live sync)'
                }
                className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[10px] font-medium text-zinc-400"
              >
                <Radio className={`h-3 w-3 ${isSupabaseMode ? 'text-zinc-100' : 'text-zinc-600'}`} />
                {isSupabaseMode ? 'Live' : 'Local'}
              </span>
              <button
                type="button"
                onClick={onRefresh}
                disabled={isSyncing}
                title="Refresh initiative state from server"
                className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100"
              >
                <RefreshCw className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          <div className="mt-4 rounded-lg border border-dashed border-zinc-800 bg-zinc-950/60 px-6 py-12 text-center">
            <EyeOff className="mx-auto h-5 w-5 text-zinc-600" />
            <p className="mt-2.5 text-xs font-medium text-zinc-300">
              Initiative tracker is currently hidden by the DM
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">
              Turn order will appear automatically once the DM makes it visible to players.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Turn Controls & Combat Toolbar */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-center">
              <div className="text-[9px] font-semibold uppercase tracking-widest text-zinc-500">
                Round
              </div>
              <div className="font-mono text-xl font-semibold text-zinc-50 tabular-nums">
                {round}
              </div>
            </div>

            {canEdit && !isVisibleToPlayers && (
              <span className="inline-flex items-center gap-1 rounded-md border border-zinc-600 bg-zinc-900 px-2 py-1 font-mono text-[10px] font-medium uppercase tracking-wider text-zinc-200">
                <EyeOff className="h-3 w-3 text-zinc-300" />
                Hidden from Players
              </span>
            )}

            {canEdit ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={combatants.length === 0 || (round <= 1 && activeIndex === 0)}
                  onClick={handlePrevTurn}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev Turn
                </button>
                <button
                  type="button"
                  disabled={combatants.length === 0}
                  onClick={handleNextTurn}
                  className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-950 transition hover:bg-white disabled:opacity-40"
                >
                  Next Turn
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <span className="rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-[11px] text-zinc-400">
                View only · DM &amp; Editors control combat
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {canEdit && (
              <button
                type="button"
                onClick={handleToggleVisibility}
                title={
                  isVisibleToPlayers
                    ? 'Click to hide initiative tracker from regular players'
                    : 'Click to show initiative tracker to regular players'
                }
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                  isVisibleToPlayers
                    ? 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600 hover:text-zinc-100'
                    : 'border-zinc-500 bg-zinc-800 text-zinc-100 hover:border-zinc-400'
                }`}
              >
                {isVisibleToPlayers ? (
                  <>
                    <Eye className="h-3 w-3 text-zinc-400" />
                    Visible to Players
                  </>
                ) : (
                  <>
                    <EyeOff className="h-3 w-3 text-zinc-200" />
                    Hidden from Players
                  </>
                )}
              </button>
            )}
            <span
              title={
                isSupabaseMode
                  ? 'Subscribed to live Supabase Realtime updates'
                  : 'Local mode (configure Supabase for multi-player live sync)'
              }
              className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[10px] font-medium text-zinc-400"
            >
              <Radio className={`h-3 w-3 ${isSupabaseMode ? 'text-zinc-100' : 'text-zinc-600'}`} />
              {isSupabaseMode ? 'Live' : 'Local'}
            </span>

            <button
              type="button"
              onClick={onRefresh}
              disabled={isSyncing}
              title="Refresh initiative state from server"
              className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100"
            >
              <RefreshCw className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Party & Combat Quick Actions (DM & Editors only) */}
        {canEdit && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/70 pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={rosterEntries.length === 0}
                onClick={handleAddParty}
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-100 transition hover:border-zinc-500 hover:bg-zinc-800 disabled:opacity-40"
              >
                <Users className="h-3 w-3" />
                Add Party ({rosterEntries.length})
              </button>
              {hasPcsInTracker && (
                <button
                  type="button"
                  onClick={handleRollAllPcs}
                  className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100"
                >
                  <Dices className="h-3 w-3" />
                  Roll All PCs
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {hasMonstersInTracker && (
                <button
                  type="button"
                  onClick={handleClearMonsters}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-[11px] font-medium text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-200"
                >
                  <Skull className="h-3 w-3" />
                  Clear Monsters
                </button>
              )}
              {combatants.length > 0 && (
                <button
                  type="button"
                  onClick={handleResetCombat}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-[11px] font-medium text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-200"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset Combat
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Add Monsters / NPCs Inline Form (DM & Editors only) */}
      {canEdit && (
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              Add Monster / NPC
            </h3>
            <span className="font-mono text-[10px] text-zinc-500">
              Qty &gt; 1 auto-numbers (e.g. Goblin 1, 2, 3)
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-12">
            <div className="col-span-2 sm:col-span-4">
              <label className="mb-1 block text-[10px] text-zinc-500">Name</label>
              <input
                type="text"
                value={npcName}
                onChange={(e) => setNpcName(e.target.value)}
                placeholder="e.g. Goblin, Owlbear..."
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-zinc-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-[10px] text-zinc-500">Init / Mod</label>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  value={npcInit}
                  onChange={(e) => setNpcInit(e.target.value)}
                  title="Fixed initiative score"
                  className="w-1/2 rounded-md border border-zinc-800 bg-zinc-950 px-1.5 py-1.5 text-center font-mono text-xs text-zinc-100 outline-none focus:border-zinc-500"
                />
                <input
                  type="number"
                  value={npcMod}
                  onChange={(e) => setNpcMod(e.target.value)}
                  title="Initiative modifier when rolling"
                  placeholder="+0"
                  className="w-1/2 rounded-md border border-zinc-800 bg-zinc-950 px-1.5 py-1.5 text-center font-mono text-xs text-zinc-400 outline-none focus:border-zinc-500"
                />
              </div>
            </div>

            <div className="sm:col-span-1">
              <label className="mb-1 block text-[10px] text-zinc-500">HP</label>
              <input
                type="number"
                min={1}
                value={npcHp}
                onChange={(e) => setNpcHp(e.target.value)}
                placeholder="opt"
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-1.5 py-1.5 text-center font-mono text-xs text-zinc-100 outline-none focus:border-zinc-500"
              />
            </div>

            <div className="sm:col-span-1">
              <label className="mb-1 block text-[10px] text-zinc-500">AC</label>
              <input
                type="number"
                min={0}
                value={npcAc}
                onChange={(e) => setNpcAc(e.target.value)}
                placeholder="opt"
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-1.5 py-1.5 text-center font-mono text-xs text-zinc-100 outline-none focus:border-zinc-500"
              />
            </div>

            <div className="sm:col-span-1">
              <label className="mb-1 block text-[10px] text-zinc-500">Qty</label>
              <input
                type="number"
                min={1}
                max={20}
                value={npcQty}
                onChange={(e) => setNpcQty(e.target.value)}
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-1.5 py-1.5 text-center font-mono text-xs text-zinc-100 outline-none focus:border-zinc-500"
              />
            </div>

            <div className="col-span-2 flex items-end gap-1.5 sm:col-span-3">
              <button
                type="button"
                disabled={!npcName.trim()}
                onClick={() => handleAddMonster(false)}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs font-medium text-zinc-100 transition hover:border-zinc-500 hover:bg-zinc-800 disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
              <button
                type="button"
                disabled={!npcName.trim()}
                onClick={() => handleAddMonster(true)}
                title="Roll 1d20 + Mod for each added NPC/monster"
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-md bg-zinc-100 px-2 py-1.5 text-xs font-medium text-zinc-950 transition hover:bg-white disabled:opacity-40"
              >
                <Dices className="h-3.5 w-3.5" />
                Roll
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Turn Order List */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
            Turn Order
          </h3>
          <span className="font-mono text-[11px] text-zinc-500">
            {combatants.length} combatant{combatants.length === 1 ? '' : 's'}
          </span>
        </div>

        {combatants.length === 0 ? (
          <div className="rounded-lg border border-dashed border-zinc-800 bg-zinc-950/50 p-8 text-center text-xs text-zinc-500">
            {canEdit ? (
              <>
                No combatants yet. Click <strong className="text-zinc-300">Add Party</strong> or add
                monsters above to start tracking initiative.
              </>
            ) : (
              <>No active combat yet. Waiting for the DM or an Editor to start initiative.</>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {combatants.map((c, idx) => {
              const isActive = idx === activeIndex;
              const isDown = c.maxHp !== undefined && (c.currentHp ?? c.maxHp) <= 0;
              const conds = c.conditions ?? [];
              const availableConds = STANDARD_CONDITIONS.filter(
                (sc) => !conds.includes(sc.name)
              );
              const deltaVal = hpDeltas[c.id] ?? '5';

              return (
                <div
                  key={c.id}
                  className={`rounded-lg border p-3 transition ${
                    isActive
                      ? 'border-zinc-300 bg-zinc-900/90'
                      : 'border-zinc-800/90 bg-zinc-950/70'
                  } ${isDown ? 'opacity-65' : ''}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    {/* Left: Initiative score + Name + Type + AC */}
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex flex-col items-center">
                        {canEdit ? (
                          <input
                            type="text"
                            inputMode="numeric"
                            aria-label={`${c.name} initiative`}
                            value={c.id in initDrafts ? initDrafts[c.id] : String(c.initiative)}
                            onFocus={() =>
                              setInitDrafts((prev) => ({ ...prev, [c.id]: String(c.initiative) }))
                            }
                            onChange={(e) =>
                              setInitDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))
                            }
                            onBlur={() => commitInitDraft(c)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                commitInitDraft(c);
                                e.currentTarget.blur();
                              } else if (e.key === 'Escape') {
                                setInitDrafts((prev) => {
                                  const copy = { ...prev };
                                  delete copy[c.id];
                                  return copy;
                                });
                                e.currentTarget.blur();
                              }
                            }}
                            className={`w-12 rounded-md border py-1 text-center font-mono text-sm font-semibold outline-none ${
                              isActive
                                ? 'border-zinc-400 bg-zinc-950 text-zinc-50'
                                : 'border-zinc-800 bg-zinc-900 text-zinc-200 focus:border-zinc-500'
                            }`}
                          />
                        ) : (
                          <div
                            className={`w-12 rounded-md border py-1 text-center font-mono text-sm font-semibold tabular-nums ${
                              isActive
                                ? 'border-zinc-400 bg-zinc-950 text-zinc-50'
                                : 'border-zinc-800 bg-zinc-900 text-zinc-200'
                            }`}
                          >
                            {c.initiative}
                          </div>
                        )}
                        {c.initModifier !== undefined && (
                          <span className="mt-0.5 font-mono text-[9px] text-zinc-500">
                            mod {formatSigned(c.initModifier)}
                          </span>
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isActive && (
                            <span className="rounded bg-zinc-100 px-1.5 py-0.2 font-mono text-[9px] font-semibold uppercase tracking-wider text-zinc-950">
                              Active
                            </span>
                          )}
                          <span
                            className={`truncate text-sm font-semibold ${
                              isDown ? 'text-zinc-500 line-through' : 'text-zinc-100'
                            }`}
                          >
                            {c.name}
                          </span>
                          <span
                            className={`rounded border px-1 font-mono text-[9px] uppercase ${
                              c.type === 'pc'
                                ? 'border-zinc-600 bg-zinc-800 text-zinc-200'
                                : 'border-zinc-800 bg-zinc-950 text-zinc-500'
                            }`}
                          >
                            {c.type === 'pc' ? 'PC' : 'NPC'}
                          </span>
                          {c.ac !== undefined && (
                            <span className="rounded border border-zinc-800 bg-zinc-950 px-1.5 font-mono text-[10px] text-zinc-400">
                              AC {c.ac}
                            </span>
                          )}
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {conds.map((cond) => (
                            <span
                              key={cond}
                              className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.2 text-[10px] text-zinc-200"
                            >
                              {cond}
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateCombatant(c.id, {
                                      conditions: conds.filter((x) => x !== cond),
                                    })
                                  }
                                  className="text-zinc-500 hover:text-zinc-100"
                                >
                                  <X className="h-2.5 w-2.5" />
                                </button>
                              )}
                            </span>
                          ))}

                          {canEdit && availableConds.length > 0 && (
                            <select
                              aria-label={`Add condition to ${c.name}`}
                              value=""
                              onChange={(e) => {
                                if (e.target.value) {
                                  handleUpdateCombatant(c.id, {
                                    conditions: [...conds, e.target.value],
                                  });
                                }
                              }}
                              className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.2 text-[10px] text-zinc-500 outline-none hover:border-zinc-600 hover:text-zinc-300"
                            >
                              <option value="">+ Cond</option>
                              {availableConds.map((sc) => (
                                <option key={sc.name} value={sc.name}>
                                  {sc.name}
                                </option>
                              ))}
                            </select>
                          )}

                          {canEdit ? (
                            <input
                              type="text"
                              value={c.id in noteDrafts ? noteDrafts[c.id] : (c.notes ?? '')}
                              onChange={(e) => handleChangeNoteDraft(c.id, e.target.value)}
                              onBlur={() => commitNoteDraft(c.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  commitNoteDraft(c.id);
                                  e.currentTarget.blur();
                                } else if (e.key === 'Escape') {
                                  if (noteTimersRef.current[c.id] !== undefined) {
                                    window.clearTimeout(noteTimersRef.current[c.id]);
                                    delete noteTimersRef.current[c.id];
                                  }
                                  setNoteDrafts((prev) => {
                                    const copy = { ...prev };
                                    delete copy[c.id];
                                    return copy;
                                  });
                                  e.currentTarget.blur();
                                }
                              }}
                              placeholder="Notes..."
                              className="w-32 rounded border border-transparent bg-transparent px-1 py-0.2 text-[10px] text-zinc-400 outline-none hover:border-zinc-800 focus:border-zinc-700 focus:bg-zinc-950 focus:text-zinc-200"
                            />
                          ) : c.notes ? (
                            <span className="text-[10px] text-zinc-400">{c.notes}</span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    {/* Right: HP Controls & Remove */}
                    <div className="flex flex-wrap items-center gap-2">
                      {c.maxHp !== undefined && (
                        <div className="flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs">
                          <span className="font-mono text-xs text-zinc-200 tabular-nums">
                            HP{' '}
                            <strong className="text-zinc-50">
                              {c.currentHp ?? c.maxHp}
                            </strong>
                            <span className="text-zinc-500">/{c.maxHp}</span>
                          </span>
                          {canEdit && (
                            <>
                              <input
                                type="number"
                                min={1}
                                value={deltaVal}
                                onChange={(e) =>
                                  setHpDeltas((prev) => ({ ...prev, [c.id]: e.target.value }))
                                }
                                aria-label={`HP delta for ${c.name}`}
                                className="w-10 rounded border border-zinc-800 bg-zinc-900 px-1 py-0.5 text-center font-mono text-[11px] text-zinc-100 outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleApplyCombatantHpDelta(c, -1)}
                                title="Apply damage"
                                className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-zinc-200 hover:border-zinc-500"
                              >
                                Dmg
                              </button>
                              <button
                                type="button"
                                onClick={() => handleApplyCombatantHpDelta(c, 1)}
                                title="Apply healing"
                                className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-950 hover:bg-white"
                              >
                                Heal
                              </button>
                            </>
                          )}
                        </div>
                      )}

                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => handleRemoveCombatant(c.id)}
                          title={`Remove ${c.name} from initiative`}
                          className="rounded p-1 text-zinc-600 transition hover:bg-zinc-800 hover:text-zinc-200"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
