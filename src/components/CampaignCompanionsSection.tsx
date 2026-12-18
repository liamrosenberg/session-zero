import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  RotateCcw,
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
import type { MonsterIndexEntry } from '../types/monster';
import { generateCharacterId } from '../data/defaultCharacter';
import { sortCombatants } from '../persistence/campaigns';
import { applyHpDelta } from '../engine/vitals';
import { useMonsterIndex } from '../hooks/useMonsterIndex';
import { useLazyMonsterStatBlock } from '../hooks/useLazyMonsterStatBlock';
import { MonsterSearchPicker } from './shared/MonsterSearchPicker';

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
  const {
    activeTarget: statTarget,
    statBlock,
    loading: statLoading,
    error: statError,
    openStatBlock,
    closeStatBlock,
    updateActiveTarget,
  } = useLazyMonsterStatBlock<{ key: string; name: string; monsterId: string }>();

  const {
    monsters: monsterIndex,
    filteredMonsters,
    loading: monsterLoading,
    error: monsterError,
    allowedSourceSet,
  } = useMonsterIndex({
    enabled: canManage && addOpen && addTab === 'bestiary',
    allowedSources: campaign.allowed_sources,
    ignoreSourceFilter: showAllSources,
    search: monsterQuery,
    limit: 30,
  });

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
    if (statTarget?.key === comp.id) {
      updateActiveTarget((prev) => (prev ? { ...prev, name: trimmed } : prev));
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
    const matched = allCompanions.find((c) => c.id === statTarget.key);
    const stillAllowed = Boolean(
      matched &&
        matched.monsterId &&
        (canManage || (matched.visibleToPlayers && matched.statBlockVisibleToPlayers))
    );
    if (!stillAllowed) {
      closeStatBlock();
    }
  }, [allCompanions, canManage, statTarget, closeStatBlock]);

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
    if (statTarget?.key === comp.id) {
      closeStatBlock();
    }
    void persistCompanions(allCompanions.filter((c) => c.id !== comp.id));
  };

  const handleViewStatBlock = (comp: CampaignCompanion) => {
    const allowed = Boolean(
      comp.monsterId &&
        (canManage || (comp.visibleToPlayers && comp.statBlockVisibleToPlayers))
    );
    if (!allowed || !comp.monsterId) return;
    openStatBlock(
      { key: comp.id, name: comp.name, monsterId: comp.monsterId },
      { toggle: true }
    );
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
      <div className="folio-page flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] px-4 py-3">
        <div className="flex items-center gap-2">
          <Shield className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink)]">
            Companions &amp; Allied NPCs
          </h3>
          <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)] tabular-nums">
            ({visibleCompanions.length})
          </span>
        </div>

        {canManage && (
          <button
            type="button"
            disabled={isBusy || saving}
            onClick={() => setAddOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2.5 py-1 text-xs font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-ink)] hover:bg-[var(--folio-paper-inset)] disabled:opacity-40"
          >
            <UserPlus className="h-3.5 w-3.5" />
            {addOpen ? 'Close' : '+ Add Companion'}
          </button>
        )}
      </div>

      {/* DM-Only Add Companion Drawer */}
      {canManage && addOpen && (
        <div className="folio-page space-y-3 rounded-[2px] border border-[var(--folio-rule-strong)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--folio-rule)] pb-2.5">
            <div className="inline-flex rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setAddTab('bestiary')}
                className={`rounded-[2px] px-2.5 py-1 font-medium transition ${
                  addTab === 'bestiary'
                    ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                    : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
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
                className={`rounded-[2px] px-2.5 py-1 font-medium transition ${
                  addTab === 'custom'
                    ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                    : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                }`}
              >
                Custom NPC
              </button>
            </div>
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              aria-label="Close add companion form"
              className="rounded-[2px] p-1 text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {addTab === 'bestiary' && (
            <MonsterSearchPicker
              monsters={filteredMonsters}
              loading={monsterLoading}
              error={monsterError}
              query={monsterQuery}
              onQueryChange={setMonsterQuery}
              placeholder="Search 5etools monster (e.g. Guard, Wolf, Veteran, Mastiff)..."
              hasSourceFilter={Boolean(allowedSourceSet)}
              showAllSources={showAllSources}
              onToggleShowAllSources={() => setShowAllSources((v) => !v)}
              selectedMonsterId={draftMonsterId ?? null}
              onSelectMonster={handleSelectBestiaryMonster}
              loadingLabel="Loading 5etools bestiary..."
              listMaxHeightClass="max-h-44"
              inputClassName="folio-pencil-box w-full rounded-[2px] py-1.5 pl-8 pr-3 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)]"
              listContainerClassName="overflow-y-auto rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)]"
              renderRowPrimary={(m) => (
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate font-medium">{m.name}</span>
                  <span className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1 font-folio-mono text-[9px] text-[var(--folio-ink-muted)]">
                    {m.source}
                  </span>
                  <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                    CR {m.cr}
                  </span>
                </div>
              )}
            />
          )}

          {/* Companion Details & Submit */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-12">
            <div className="col-span-2 sm:col-span-4">
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                  Companion Name
                </label>
                {draftMonsterId && (
                  <span className="truncate font-folio-mono text-[9px] text-[var(--folio-ink-muted)]">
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
                className="folio-pencil-box w-full rounded-[2px] px-2.5 py-1.5 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                AC
              </label>
              <input
                type="number"
                min={0}
                value={draftAc}
                onChange={(e) => setDraftAc(e.target.value)}
                className="folio-pencil-box w-full rounded-[2px] px-2 py-1.5 text-center font-folio-mono text-xs text-[var(--folio-ink)] outline-none tabular-nums"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Max HP
              </label>
              <input
                type="number"
                min={1}
                value={draftMaxHp}
                onChange={(e) => setDraftMaxHp(e.target.value)}
                className="folio-pencil-box w-full rounded-[2px] px-2 py-1.5 text-center font-folio-mono text-xs text-[var(--folio-ink)] outline-none tabular-nums"
              />
            </div>
            <div className="col-span-2 sm:col-span-4">
              <label className="mb-1 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Notes (optional)
              </label>
              <input
                type="text"
                value={draftNotes}
                onChange={(e) => setDraftNotes(e.target.value)}
                placeholder="Role, loyalty, equipment..."
                className="folio-pencil-box w-full rounded-[2px] px-2.5 py-1.5 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--folio-ink)]">
              <input
                type="checkbox"
                checked={draftVisible}
                onChange={(e) => setDraftVisible(e.target.checked)}
                className="h-3.5 w-3.5 accent-[var(--folio-ink)]"
              />
              <span>Visible to Players</span>
            </label>
            <button
              type="button"
              disabled={!draftName.trim() || saving || isBusy}
              onClick={() => void handleAddCompanion()}
              className="inline-flex items-center gap-1.5 rounded-[2px] bg-[var(--folio-ink)] px-3 py-1.5 text-xs font-medium text-[var(--folio-paper)] transition hover:opacity-90 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              Add to Roster
            </button>
          </div>
        </div>
      )}

      {/* Companion Cards Grid */}
      {visibleCompanions.length === 0 ? (
        <div className="rounded-[2px] border border-dashed border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-6 py-7 text-center text-xs text-[var(--folio-ink-muted)]">
          No allied NPCs or party companions yet. Click{' '}
          <strong className="text-[var(--folio-ink)]">+ Add Companion</strong> above to add a
          sidekick, mount, or hireling.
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
                className="folio-page flex flex-col justify-between gap-3 rounded-[2px] border border-[var(--folio-rule)] p-4 transition hover:border-[var(--folio-rule-strong)]"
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
                            className="folio-pencil-box min-w-0 flex-1 rounded-[2px] px-2 py-0.5 text-xs font-semibold text-[var(--folio-ink)] outline-none"
                          />
                          <button
                            type="button"
                            disabled={!editingNameDraft.trim() || saving || isBusy}
                            onClick={() => void handleCommitRename(comp)}
                            title="Save name"
                            aria-label="Save companion name"
                            className="rounded-[2px] bg-[var(--folio-ink)] p-1 text-[var(--folio-paper)] transition hover:opacity-90 disabled:opacity-40"
                          >
                            <Check className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={handleCancelRename}
                            title="Cancel rename"
                            aria-label="Cancel rename"
                            className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-1 text-[var(--folio-ink-muted)] transition hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h4 className="font-folio-display truncate text-base font-semibold text-[var(--folio-ink)]">
                            {comp.name}
                          </h4>
                          {canManage && (
                            <button
                              type="button"
                              disabled={saving || isBusy}
                              onClick={() => handleStartRename(comp)}
                              title={`Rename ${comp.name}`}
                              aria-label={`Rename ${comp.name}`}
                              className="rounded-[2px] p-0.5 text-[var(--folio-ink-muted)] transition hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)] disabled:opacity-40"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          )}
                          <span className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1 font-folio-mono text-[9px] uppercase text-[var(--folio-ink-muted)]">
                            NPC
                          </span>
                          {canManage && hasCustomMonsterName && (
                            <span
                              title={`Stat block: ${cleanBaseName}${monsterSource ? ` (${monsterSource})` : ''}`}
                              className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 font-folio-mono text-[9px] text-[var(--folio-ink-muted)]"
                            >
                              {cleanBaseName}
                            </span>
                          )}
                          {canManage && !hasCustomMonsterName && monsterSource && (
                            <span className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1 font-folio-mono text-[9px] text-[var(--folio-ink-muted)]">
                              {monsterSource}
                            </span>
                          )}
                        </div>
                      )}
                      {comp.customNotes && (
                        <p className="mt-0.5 text-[11px] text-[var(--folio-ink-muted)]">
                          {comp.customNotes}
                        </p>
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
                          className={`inline-flex shrink-0 items-center gap-1 rounded-[2px] border px-1.5 py-0.5 font-folio-mono text-[9px] transition ${
                            comp.visibleToPlayers
                              ? 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)] hover:border-[var(--folio-ink)]'
                              : 'border-dashed border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-faint)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink-muted)]'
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
                            className={`inline-flex shrink-0 items-center gap-1 rounded-[2px] border px-1.5 py-0.5 font-folio-mono text-[9px] transition disabled:cursor-not-allowed disabled:opacity-35 ${
                              comp.visibleToPlayers && comp.statBlockVisibleToPlayers
                                ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)] hover:opacity-90'
                                : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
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
                  <div className="mt-3 grid grid-cols-3 divide-x divide-[var(--folio-rule)] overflow-hidden rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-center">
                    <div className="px-2 py-1.5">
                      <div className="text-[9px] uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                        HP
                      </div>
                      <div className="font-folio-mono text-xs font-semibold text-[var(--folio-ink)] tabular-nums">
                        {comp.currentHp}/{comp.maxHp}
                      </div>
                    </div>
                    <div className="px-2 py-1.5">
                      <div className="text-[9px] uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                        Temp HP
                      </div>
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
                            className="w-12 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-1 py-0 text-center font-folio-mono text-xs text-[var(--folio-ink)] outline-none tabular-nums"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setTempDrafts((prev) => ({ ...prev, [comp.id]: String(comp.tempHp) }))
                            }
                            title="Click to edit Temp HP"
                            className="font-folio-mono text-xs font-semibold text-[var(--folio-ink)] underline decoration-[var(--folio-rule-strong)] decoration-dotted underline-offset-2 hover:opacity-80 tabular-nums"
                          >
                            {comp.tempHp > 0 ? `+${comp.tempHp}` : '0'}
                          </button>
                        )
                      ) : (
                        <div className="font-folio-mono text-xs font-semibold text-[var(--folio-ink)] tabular-nums">
                          {comp.tempHp > 0 ? `+${comp.tempHp}` : '—'}
                        </div>
                      )}
                    </div>
                    <div className="px-2 py-1.5">
                      <div className="text-[9px] uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                        AC
                      </div>
                      <div className="font-folio-mono text-xs font-semibold text-[var(--folio-ink)] tabular-nums">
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
                        className="folio-pencil-box w-12 rounded-[2px] px-1.5 py-1 text-center font-folio-mono text-[11px] text-[var(--folio-ink)] outline-none tabular-nums"
                      />
                      <button
                        type="button"
                        disabled={saving || isBusy}
                        onClick={() => handleAdjustHp(comp, -1)}
                        className="flex-1 rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-2 py-1 text-[10px] font-medium text-[var(--folio-accent)] transition hover:opacity-90 disabled:opacity-40"
                      >
                        Dmg
                      </button>
                      <button
                        type="button"
                        disabled={saving || isBusy}
                        onClick={() => handleAdjustHp(comp, 1)}
                        className="flex-1 rounded-[2px] bg-[var(--folio-ink)] px-2 py-1 text-[10px] font-medium text-[var(--folio-paper)] transition hover:opacity-90 disabled:opacity-40"
                      >
                        Heal
                      </button>
                      {(comp.currentHp < comp.maxHp || comp.tempHp > 0) && (
                        <button
                          type="button"
                          disabled={saving || isBusy}
                          onClick={() => handleResetHp(comp)}
                          title="Restore to full HP"
                          className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-1 text-[var(--folio-ink-muted)] transition hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
                        >
                          <RotateCcw className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Footer Actions */}
                {canManage ? (
                  <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[var(--folio-rule)] pt-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSendToInitiative(comp)}
                        className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2 py-1 text-[10px] font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-ink)] hover:bg-[var(--folio-paper-inset)]"
                      >
                        <Swords className="h-3 w-3" />
                        {sentNoticeId === comp.id ? 'Added!' : 'Send to Initiative'}
                      </button>
                      {comp.monsterId && (
                        <button
                          type="button"
                          onClick={() => handleViewStatBlock(comp)}
                          className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-1 text-[10px] font-medium transition ${
                            statTarget?.key === comp.id
                              ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                              : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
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
                      className="rounded-[2px] p-1 text-[var(--folio-ink-faint)] transition hover:bg-[var(--folio-accent-soft)] hover:text-[var(--folio-accent)] disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : comp.visibleToPlayers && comp.statBlockVisibleToPlayers && comp.monsterId ? (
                  <div className="flex items-center justify-start border-t border-[var(--folio-rule)] pt-2.5">
                    <button
                      type="button"
                      onClick={() => handleViewStatBlock(comp)}
                      className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-1 text-[10px] font-medium transition ${
                        statTarget?.key === comp.id
                          ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                          : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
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
            <div className="folio-page rounded-[2px] border border-[var(--folio-rule)] p-6 text-center text-xs text-[var(--folio-ink-muted)]">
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
            onClose={closeStatBlock}
          />
        </Suspense>
      )}
    </div>
  );
}
