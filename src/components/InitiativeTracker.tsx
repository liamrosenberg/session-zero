import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Dices,
  Eye,
  EyeOff,
  Flame,
  Heart,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  Skull,
  SlidersHorizontal,
  Tag,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  CampaignCompanion,
  CampaignRecord,
  CampaignSharedData,
  EncounterPreset,
  EncounterPresetCombatant,
  InitiativeCombatant,
  InitiativeCombatantTag,
  InitiativeState,
} from '../types/campaign';
import type { CharacterSheet } from '../types/character';
import type { MonsterIndexEntry } from '../types/monster';
import { canEditCharacter, type StoredCharacterRecord } from '../persistence/storage';
import { generateCharacterId } from '../data/defaultCharacter';
import { rollMonsterHpFormula } from '../data/monsters';
import { sortCombatants } from '../persistence/campaigns';
import { useMonsterIndex } from '../hooks/useMonsterIndex';
import { useLazyMonsterStatBlock } from '../hooks/useLazyMonsterStatBlock';
import { MonsterSearchPicker } from './shared/MonsterSearchPicker';
import { formatSigned } from '../engine/constants';
import { applyHpDelta, type CharacterVitalsAction } from '../engine/vitals';
import { DmPartyOverviewStrip } from './DmPartyOverviewStrip';
import { ConditionQuickPopover } from './campaign/ConditionQuickPopover';
import type { AoEBatchEntry, AoETargetEntry } from './campaign/AoEDamageModal';
import {
  buildNextNumberedCombatantName,
  buildPresetCombatants,
  computeConcentrationSaveDc,
  duplicateEncounterPreset,
  isCombatantConcentrating,
  renameEncounterPreset,
  snapshotMonstersToPreset,
} from '../utils/initiativeHelpers';
import {
  projectPlayerInitiativeState,
  resolveInitiativeSettings,
  type LiveCharacterVitals,
  type LiveCompanionVitals,
} from '../utils/initiativePrivacy';

const PlayerInitiativeView = lazy(() =>
  import('./campaign/PlayerInitiativeView').then((m) => ({ default: m.PlayerInitiativeView }))
);

const MonsterStatBlockPanel = lazy(() =>
  import('./MonsterStatBlockPanel').then((m) => ({ default: m.MonsterStatBlockPanel }))
);
const AoEDamageModal = lazy(() =>
  import('./campaign/AoEDamageModal').then((m) => ({ default: m.AoEDamageModal }))
);
const EncounterPresetsDrawer = lazy(() =>
  import('./campaign/EncounterPresetsDrawer').then((m) => ({ default: m.EncounterPresetsDrawer }))
);

const EMPTY_COMPANIONS: CampaignCompanion[] = [];

interface InitiativeTrackerProps {
  campaign: CampaignRecord;
  rosterEntries: Array<{ record: StoredCharacterRecord; sheet: CharacterSheet }>;
  currentUsername: string;
  canEdit: boolean;
  isSupabaseMode: boolean;
  isSyncing: boolean;
  onUpdateInitiative: (next: InitiativeState) => void;
  onUpdateLinkedCharacterVitals?: (
    characterId: string,
    action: CharacterVitalsAction
  ) => Promise<void>;
  onSaveSharedData?: (
    next: CampaignSharedData,
    changedKeys?: Array<keyof CampaignSharedData>
  ) => Promise<boolean>;
  onOpenCharacter?: (characterId: string) => void;
  onRefresh: () => void;
}

const QUICK_TAG_PRESETS: Array<{ label: string; roundsRemaining: number | null }> = [
  { label: 'Bless', roundsRemaining: 10 },
  { label: 'Stunned', roundsRemaining: 1 },
  { label: 'Concentrating', roundsRemaining: null },
  { label: 'Hex / Mark', roundsRemaining: 10 },
];

export function InitiativeTracker({
  campaign,
  rosterEntries,
  currentUsername,
  canEdit,
  isSupabaseMode,
  isSyncing,
  onUpdateInitiative,
  onUpdateLinkedCharacterVitals,
  onSaveSharedData,
  onOpenCharacter,
  onRefresh,
}: InitiativeTrackerProps) {
  const initState = campaign.initiative_state;
  const { round, activeIndex, combatants } = initState;
  const isVisibleToPlayers = initState.visibleToPlayers !== false;
  const visibilityField: Partial<InitiativeState> = isVisibleToPlayers
    ? {}
    : { visibleToPlayers: false };

  const rosterByCharId = useMemo(() => {
    const map = new Map<string, { record: StoredCharacterRecord; sheet: CharacterSheet }>();
    for (const entry of rosterEntries) {
      map.set(entry.record.id, entry);
    }
    return map;
  }, [rosterEntries]);

  // Exact case-insensitive name lookup for backfilling pre-existing PC combatants missing `characterId`
  const rosterByNameLower = useMemo(() => {
    const map = new Map<string, { record: StoredCharacterRecord; sheet: CharacterSheet }>();
    const counts = new Map<string, number>();
    for (const entry of rosterEntries) {
      const key = entry.record.name.trim().toLowerCase();
      if (!key) continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
      if (!map.has(key)) map.set(key, entry);
    }
    // Only allow unambiguous exact name matches
    for (const [key, count] of counts.entries()) {
      if (count > 1) map.delete(key);
    }
    return map;
  }, [rosterEntries]);

  const campaignCompanions = campaign.shared_data.companions ?? EMPTY_COMPANIONS;

  const companionById = useMemo(() => {
    const map = new Map<string, CampaignCompanion>();
    for (const comp of campaignCompanions) {
      map.set(comp.id, comp);
    }
    return map;
  }, [campaignCompanions]);

  const companionByNameLower = useMemo(() => {
    const map = new Map<string, CampaignCompanion>();
    const counts = new Map<string, number>();
    for (const comp of campaignCompanions) {
      const key = comp.name.trim().toLowerCase();
      if (!key) continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
      if (!map.has(key)) map.set(key, comp);
    }
    for (const [key, count] of counts.entries()) {
      if (count > 1) map.delete(key);
    }
    return map;
  }, [campaignCompanions]);

  const resolveLinkedRoster = (
    combatant: InitiativeCombatant
  ): { record: StoredCharacterRecord; sheet: CharacterSheet } | undefined => {
    if (combatant.companionId || combatant.type === 'companion' || combatant.isPc === false) {
      return undefined;
    }
    if (combatant.characterId) {
      const byId = rosterByCharId.get(combatant.characterId);
      if (byId) return byId;
    }
    // Fallback: match pre-existing PC combatants (never companions or monsters) by exact case-insensitive name
    if (combatant.type === 'pc') {
      return rosterByNameLower.get(combatant.name.trim().toLowerCase());
    }
    return undefined;
  };

  const resolveLinkedCompanion = (
    combatant: InitiativeCombatant
  ): CampaignCompanion | undefined => {
    if (combatant.characterId) return undefined;
    if (combatant.companionId) {
      const byId = companionById.get(combatant.companionId);
      if (byId) return byId;
    }
    // Fallback: match pre-existing companion combatants by exact case-insensitive name
    if (combatant.type !== 'monster') {
      return companionByNameLower.get(combatant.name.trim().toLowerCase());
    }
    return undefined;
  };

  /** Canonical combatant role evaluated in strict priority order: Companion -> PC -> Monster/NPC */
  const resolveCombatantRole = (
    combatant: InitiativeCombatant,
    linkedRoster?: { record: StoredCharacterRecord; sheet: CharacterSheet },
    linkedCompanion?: CampaignCompanion
  ): 'companion' | 'pc' | 'monster' => {
    if (combatant.companionId || combatant.type === 'companion' || linkedCompanion) {
      return 'companion';
    }
    if (
      combatant.isPc === true ||
      Boolean(combatant.characterId) ||
      Boolean(linkedRoster) ||
      (combatant.type === 'pc' && combatant.isPc !== false)
    ) {
      return 'pc';
    }
    return 'monster';
  };

  const backfillCharacterIds = (list: InitiativeCombatant[]): InitiativeCombatant[] => {
    let changed = false;
    const mapped = list.map((c) => {
      if (c.companionId && (c.type !== 'companion' || c.isPc !== false)) {
        changed = true;
        return { ...c, type: 'companion' as const, isPc: false };
      }
      if (c.type !== 'monster' && !c.characterId && !c.companionId) {
        const matchedComp = companionByNameLower.get(c.name.trim().toLowerCase());
        if (matchedComp) {
          changed = true;
          return { ...c, type: 'companion' as const, isPc: false, companionId: matchedComp.id };
        }
        if (c.type === 'pc' && c.isPc !== false) {
          const matchedPc = rosterByNameLower.get(c.name.trim().toLowerCase());
          if (matchedPc) {
            changed = true;
            return { ...c, isPc: true, characterId: matchedPc.record.id };
          }
        }
      }
      return c;
    });
    return changed ? mapped : list;
  };

  // Add Monster / NPC inline form state
  const [addMonsterMode, setAddMonsterMode] = useState<'bestiary' | 'custom'>('bestiary');
  const [monsterPickerOpen, setMonsterPickerOpen] = useState(false);
  const [monsterQuery, setMonsterQuery] = useState('');
  const [monsterCount, setMonsterCount] = useState('1');
  const [monsterHpMode, setMonsterHpMode] = useState<'avg' | 'roll'>('avg');
  const [showAllMonsterSources, setShowAllMonsterSources] = useState(false);
  const [selectedMonster, setSelectedMonster] = useState<MonsterIndexEntry | null>(null);
  // DM-Only Monster Stat Block Side Panel state
  const {
    activeTarget: activeStatBlockTarget,
    statBlock: activeStatBlock,
    loading: statBlockLoading,
    error: statBlockError,
    openStatBlock,
    closeStatBlock,
  } = useLazyMonsterStatBlock<{ key: string; combatantName: string; monsterId: string }>();

  const [npcName, setNpcName] = useState('');
  const [npcInit, setNpcInit] = useState('10');
  const [npcMod, setNpcMod] = useState('0');
  const [npcHp, setNpcHp] = useState('');
  const [npcAc, setNpcAc] = useState('');
  const [npcQty, setNpcQty] = useState('1');
  const [hpDeltas, setHpDeltas] = useState<Record<string, string>>({});
  // Inline direct HP & Temp HP edit buffers
  const [directHpDrafts, setDirectHpDrafts] = useState<Record<string, string>>({});
  const [directTempDrafts, setDirectTempDrafts] = useState<Record<string, string>>({});
  // U3: Local draft buffers so typing negative numbers or notes doesn't spam Supabase or re-sort mid-keystroke
  const [initDrafts, setInitDrafts] = useState<Record<string, string>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  // Combatant duration/condition tag editor & expiry banner state
  const [tagEditorForId, setTagEditorForId] = useState<string | null>(null);
  const [newTagLabel, setNewTagLabel] = useState('');
  const [newTagRounds, setNewTagRounds] = useState('');
  const [expiredNotice, setExpiredNotice] = useState<string | null>(null);
  // DM Encounter Presets drawer state
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [focusSavePresetSeq, setFocusSavePresetSeq] = useState(0);
  const [presetBusy, setPresetBusy] = useState(false);
  // DM AoE / Group Damage modal & Concentration Save prompts
  const [aoeModalOpen, setAoeModalOpen] = useState(false);
  const [concPrompts, setConcPrompts] = useState<Record<string, { dc: number; damage: number }>>(
    {}
  );
  // DM "Add Companions" selection modal state
  const [companionsModalOpen, setCompanionsModalOpen] = useState(false);
  const [selectedCompanionIds, setSelectedCompanionIds] = useState<Set<string>>(() => new Set());
  // DM Player View settings popover & Player Preview toggle
  const [playerPreviewOpen, setPlayerPreviewOpen] = useState(false);
  const [playerSettingsOpen, setPlayerSettingsOpen] = useState(false);
  const playerSettingsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!playerSettingsOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (playerSettingsRef.current && !playerSettingsRef.current.contains(e.target as Node)) {
        setPlayerSettingsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPlayerSettingsOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [playerSettingsOpen]);

  const resolvedPlayerSettings = resolveInitiativeSettings(campaign.shared_data.initiativeSettings);

  const handleTogglePlayerSetting = async (
    key: 'showMonsterHealthStatus' | 'showPartyExactHp'
  ) => {
    if (!canEdit || !onSaveSharedData) return;
    const nextSettings = {
      showMonsterHealthStatus: resolvedPlayerSettings.showMonsterHealthStatus,
      showPartyExactHp: resolvedPlayerSettings.showPartyExactHp,
      [key]: !resolvedPlayerSettings[key],
    };
    await onSaveSharedData(
      {
        ...campaign.shared_data,
        initiativeSettings: nextSettings,
      },
      ['initiativeSettings']
    );
  };

  const previewProjectedState = useMemo(() => {
    if (!playerPreviewOpen) return null;
    const liveVitalsByCharId = new Map<string, LiveCharacterVitals>();
    for (const { record, sheet } of rosterEntries) {
      liveVitalsByCharId.set(record.id, {
        currentHp: sheet.currentHp,
        maxHp: sheet.maxHp,
        tempHp: sheet.tempHp,
        concentratingSpell: sheet.state.concentratingSpell,
      });
    }
    const liveCompanionsById = new Map<string, LiveCompanionVitals>();
    for (const comp of campaignCompanions) {
      liveCompanionsById.set(comp.id, {
        currentHp: comp.currentHp,
        maxHp: comp.maxHp,
        tempHp: comp.tempHp,
        visibleToPlayers: comp.visibleToPlayers,
      });
    }
    return projectPlayerInitiativeState(
      initState,
      campaign.shared_data.initiativeSettings,
      null,
      { liveVitalsByCharId, liveCompanionsById }
    );
  }, [
    playerPreviewOpen,
    initState,
    campaign.shared_data.initiativeSettings,
    rosterEntries,
    campaignCompanions,
  ]);

  const encounterPresets = campaign.shared_data.encounterPresets ?? [];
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

  // Monster IDs of campaign companions whose stat blocks the DM explicitly shared with players
  const sharedCompanionMonsterIds = useMemo(() => {
    const set = new Set<string>();
    for (const comp of campaign.shared_data.companions ?? []) {
      if (comp.visibleToPlayers && comp.statBlockVisibleToPlayers && comp.monsterId) {
        set.add(comp.monsterId);
      }
    }
    return set;
  }, [campaign.shared_data.companions]);

  const canViewCombatantStatBlock = (combatant: InitiativeCombatant): boolean => {
    if (!combatant.monsterId) return false;
    if (canEdit) return true;
    return (
      isVisibleToPlayers &&
      combatant.type !== 'monster' &&
      sharedCompanionMonsterIds.has(combatant.monsterId)
    );
  };

  // Immediately close monster stat block UI if permissions drop or DM unshares companion stat block
  useEffect(() => {
    if (!activeStatBlockTarget) return;
    if (canEdit) return;
    const combatant = combatants.find((c) => c.id === activeStatBlockTarget.key);
    const stillAllowed = Boolean(
      isVisibleToPlayers &&
        combatant &&
        combatant.type !== 'monster' &&
        combatant.monsterId &&
        sharedCompanionMonsterIds.has(combatant.monsterId)
    );
    if (!stillAllowed) {
      closeStatBlock();
    }
  }, [canEdit, isVisibleToPlayers, combatants, sharedCompanionMonsterIds, activeStatBlockTarget, closeStatBlock]);

  // Close Add Companions modal on Escape or if edit permissions drop
  useEffect(() => {
    if (!companionsModalOpen) return;
    if (!canEdit) {
      setCompanionsModalOpen(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCompanionsModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [companionsModalOpen, canEdit]);

  const {
    monsters: monsterIndex,
    filteredMonsters,
    loading: monsterIndexLoading,
    error: monsterIndexError,
    allowedSourceSet,
  } = useMonsterIndex({
    enabled: canEdit && (monsterPickerOpen || companionsModalOpen),
    allowedSources: campaign.allowed_sources,
    ignoreSourceFilter: showAllMonsterSources,
    search: monsterQuery,
    limit: monsterPickerOpen ? 40 : 0,
  });

  const openMonsterStatBlockPanel = (
    targetKey: string,
    displayName: string,
    targetMonsterId: string
  ) => {
    openStatBlock(
      { key: targetKey, combatantName: displayName, monsterId: targetMonsterId },
      { toggle: true }
    );
  };

  const handleOpenMonsterStatBlock = (combatant: InitiativeCombatant) => {
    if (!canViewCombatantStatBlock(combatant) || !combatant.monsterId) return;
    openMonsterStatBlockPanel(combatant.id, combatant.name, combatant.monsterId);
  };

  const handleOpenCompanionStatBlock = (companion: CampaignCompanion) => {
    if (!canEdit || !companion.monsterId) return;
    openMonsterStatBlockPanel(`companion:${companion.id}`, companion.name, companion.monsterId);
  };

  const handleAddBestiaryMonster = (monster: MonsterIndexEntry) => {
    if (!canEdit) return;
    const qty = Math.max(1, Math.min(20, Math.floor(Number(monsterCount) || 1)));
    const trimmed = monster.name.trim();
    if (!trimmed) return;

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
      const initVal = Math.floor(Math.random() * 20) + 1 + monster.dexMod;
      const rolledHp =
        monsterHpMode === 'roll'
          ? rollMonsterHpFormula(monster.hpFormula, monster.hp)
          : monster.hp;
      created.push({
        id: generateCharacterId(),
        name: `${trimmed}${numLabel}`,
        initiative: initVal,
        initModifier: monster.dexMod,
        type: 'monster',
        monsterId: monster.id,
        maxHp: rolledHp,
        currentHp: rolledHp,
        ac: monster.ac,
        conditions: [],
      });
    }

    commitWithSort([...combatants, ...created], activeCombatantId);
    setMonsterCount('1');
  };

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
      combatants: backfillCharacterIds(
        latestInitStateRef.current.combatants.map((x) =>
          x.id === id ? { ...x, notes: val } : x
        )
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
    const sorted = sortCombatants(backfillCharacterIds(nextCombatants));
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
      combatants: backfillCharacterIds(combatants),
      visibleToPlayers: !isVisibleToPlayers,
    });
  };

  const handleNextTurn = () => {
    if (!canEdit || combatants.length === 0) return;
    const wrapsRound = activeIndex + 1 >= combatants.length;
    const nextIdx = wrapsRound ? 0 : activeIndex + 1;
    const nextRound = wrapsRound ? round + 1 : round;

    // Decrement round-timed tags on the combatant whose turn is now starting
    const startingCombatant = combatants[nextIdx];
    const expiredLabels: string[] = [];
    let tagsChanged = false;
    const nextCombatants = combatants.map((c, idx) => {
      if (idx !== nextIdx || !c.tags || c.tags.length === 0) return c;
      const updatedTags: InitiativeCombatantTag[] = [];
      for (const tag of c.tags) {
        if (typeof tag.roundsRemaining === 'number') {
          tagsChanged = true;
          const decremented = tag.roundsRemaining - 1;
          if (decremented <= 0) {
            expiredLabels.push(tag.label);
          } else {
            updatedTags.push({ ...tag, roundsRemaining: decremented });
          }
        } else {
          updatedTags.push(tag);
        }
      }
      return { ...c, tags: updatedTags };
    });

    if (expiredLabels.length > 0 && startingCombatant) {
      setExpiredNotice(
        `Expired at start of ${startingCombatant.name}'s turn: ${expiredLabels.join(', ')}`
      );
    } else if (expiredNotice) {
      setExpiredNotice(null);
    }

    onUpdateInitiative({
      round: nextRound,
      activeIndex: nextIdx,
      combatants: backfillCharacterIds(tagsChanged ? nextCombatants : combatants),
      ...visibilityField,
    });
  };

  const handleAddCombatantTag = (
    combatantId: string,
    label: string,
    roundsRemaining: number | null
  ) => {
    if (!canEdit) return;
    const cleaned = label.trim();
    if (!cleaned) return;
    const target = combatants.find((c) => c.id === combatantId);
    if (!target) return;
    const nextTag: InitiativeCombatantTag = {
      id: generateCharacterId(),
      label: cleaned,
      roundsRemaining:
        typeof roundsRemaining === 'number' && Number.isFinite(roundsRemaining)
          ? Math.max(1, Math.floor(roundsRemaining))
          : null,
    };
    handleUpdateCombatant(combatantId, {
      tags: [...(target.tags ?? []), nextTag],
    });
  };

  const handleRemoveCombatantTag = (combatantId: string, tagId: string) => {
    if (!canEdit) return;
    const target = combatants.find((c) => c.id === combatantId);
    if (!target) return;
    handleUpdateCombatant(combatantId, {
      tags: (target.tags ?? []).filter((t) => t.id !== tagId),
    });
  };

  const handleSaveCurrentMonstersAsPreset = async (presetName: string): Promise<boolean> => {
    if (!canEdit || !onSaveSharedData) return false;
    const newPreset = snapshotMonstersToPreset(presetName, combatants);
    if (!newPreset) return false;

    setPresetBusy(true);
    try {
      return await onSaveSharedData(
        {
          ...campaign.shared_data,
          encounterPresets: [newPreset, ...encounterPresets],
        },
        ['encounterPresets']
      );
    } finally {
      setPresetBusy(false);
    }
  };

  const handleCreateCustomPreset = async (
    name: string,
    notes: string | undefined,
    validCombatants: EncounterPresetCombatant[]
  ): Promise<boolean> => {
    if (!canEdit || !onSaveSharedData || !name.trim() || validCombatants.length === 0) {
      return false;
    }

    const newPreset: EncounterPreset = {
      id: generateCharacterId(),
      name: name.trim(),
      notes,
      combatants: validCombatants,
    };
    setPresetBusy(true);
    try {
      return await onSaveSharedData(
        {
          ...campaign.shared_data,
          encounterPresets: [newPreset, ...encounterPresets],
        },
        ['encounterPresets']
      );
    } finally {
      setPresetBusy(false);
    }
  };

  const handleRenamePreset = async (presetId: string, nextName: string): Promise<boolean> => {
    if (!canEdit || !onSaveSharedData) return false;
    const nextPresets = renameEncounterPreset(encounterPresets, presetId, nextName);
    if (!nextPresets) return false;
    setPresetBusy(true);
    try {
      return await onSaveSharedData(
        {
          ...campaign.shared_data,
          encounterPresets: nextPresets,
        },
        ['encounterPresets']
      );
    } finally {
      setPresetBusy(false);
    }
  };

  const handleDuplicatePreset = async (preset: EncounterPreset): Promise<boolean> => {
    if (!canEdit || !onSaveSharedData) return false;
    const copy = duplicateEncounterPreset(preset, encounterPresets);
    const idx = encounterPresets.findIndex((p) => p.id === preset.id);
    const nextPresets = [...encounterPresets];
    nextPresets.splice(idx >= 0 ? idx + 1 : 0, 0, copy);
    setPresetBusy(true);
    try {
      return await onSaveSharedData(
        {
          ...campaign.shared_data,
          encounterPresets: nextPresets,
        },
        ['encounterPresets']
      );
    } finally {
      setPresetBusy(false);
    }
  };

  const handleDeletePreset = async (presetId: string) => {
    if (!canEdit || !onSaveSharedData) return;
    setPresetBusy(true);
    try {
      await onSaveSharedData(
        {
          ...campaign.shared_data,
          encounterPresets: encounterPresets.filter((p) => p.id !== presetId),
        },
        ['encounterPresets']
      );
    } finally {
      setPresetBusy(false);
    }
  };

  const handleLoadPresetIntoInitiative = (
    preset: EncounterPreset,
    mode: 'append' | 'replace-monsters' = 'append'
  ) => {
    if (!canEdit || preset.combatants.length === 0) return;
    const baseList =
      mode === 'replace-monsters'
        ? combatants.filter(
            (c) =>
              resolveCombatantRole(c, resolveLinkedRoster(c), resolveLinkedCompanion(c)) !==
              'monster'
          )
        : [...combatants];

    const created = buildPresetCombatants(preset, baseList);
    if (created.length === 0) return;
    commitWithSort([...baseList, ...created], activeCombatantId);
    setPresetsOpen(false);
  };

  const handlePrevTurn = () => {
    if (!canEdit || combatants.length === 0 || (round <= 1 && activeIndex === 0)) return;
    const syncedCombatants = backfillCharacterIds(combatants);
    if (activeIndex === 0) {
      onUpdateInitiative({
        round: Math.max(1, round - 1),
        activeIndex: syncedCombatants.length - 1,
        combatants: syncedCombatants,
        ...visibilityField,
      });
    } else {
      onUpdateInitiative({
        round,
        activeIndex: activeIndex - 1,
        combatants: syncedCombatants,
        ...visibilityField,
      });
    }
  };

  const handleAddParty = () => {
    if (!canEdit) return;
    const backfilled = backfillCharacterIds(combatants);
    const existingCharIds = new Set(backfilled.map((c) => c.characterId).filter(Boolean));
    const existingPcNames = new Set(
      backfilled.filter((c) => c.type === 'pc').map((c) => c.name.trim().toLowerCase())
    );
    const additions: InitiativeCombatant[] = [];
    for (const { record, sheet } of rosterEntries) {
      if (existingCharIds.has(record.id) || existingPcNames.has(record.name.trim().toLowerCase())) {
        continue;
      }
      additions.push({
        id: generateCharacterId(),
        name: record.name,
        initiative: sheet.initiative,
        initModifier: sheet.initiative,
        type: 'pc',
        isPc: true,
        characterId: record.id,
        maxHp: sheet.maxHp,
        currentHp: sheet.currentHp,
        ac: sheet.armorClass,
        conditions: [...sheet.state.conditions],
        notes: sheet.state.concentratingSpell ? `Conc: ${sheet.state.concentratingSpell}` : undefined,
      });
    }
    if (additions.length === 0 && backfilled === combatants) return;
    commitWithSort([...backfilled, ...additions], activeCombatantId);
  };

  const companionInInitiativeSet = useMemo(() => {
    const ids = new Set<string>();
    const names = new Set<string>();
    for (const c of combatants) {
      if (c.companionId) ids.add(c.companionId);
      else if (!c.characterId) names.add(c.name.trim().toLowerCase());
    }
    const inInit = new Set<string>();
    for (const comp of campaignCompanions) {
      if (ids.has(comp.id) || names.has(comp.name.trim().toLowerCase())) {
        inInit.add(comp.id);
      }
    }
    return inInit;
  }, [combatants, campaignCompanions]);

  const handleOpenAddCompanionsModal = () => {
    if (!canEdit || campaignCompanions.length === 0) return;
    const notInInit = campaignCompanions
      .filter((c) => !companionInInitiativeSet.has(c.id))
      .map((c) => c.id);
    setSelectedCompanionIds(
      new Set(notInInit.length > 0 ? notInInit : campaignCompanions.map((c) => c.id))
    );
    setCompanionsModalOpen(true);
  };

  const handleToggleCompanionSelection = (companionId: string) => {
    setSelectedCompanionIds((prev) => {
      const next = new Set(prev);
      if (next.has(companionId)) next.delete(companionId);
      else next.add(companionId);
      return next;
    });
  };

  const handleAddSelectedCompanions = () => {
    if (!canEdit || selectedCompanionIds.size === 0) return;
    const chosen = campaignCompanions.filter((c) => selectedCompanionIds.has(c.id));
    if (chosen.length === 0) return;

    const additions: InitiativeCombatant[] = chosen.map((comp) => {
      const dexMod =
        monsterIndex && comp.monsterId
          ? monsterIndex.find((m) => m.id === comp.monsterId)?.dexMod ?? 0
          : 0;
      const roll = Math.floor(Math.random() * 20) + 1 + dexMod;
      return {
        id: generateCharacterId(),
        name: comp.name,
        initiative: roll,
        initModifier: dexMod,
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
    });

    commitWithSort([...combatants, ...additions], activeCombatantId);
    setCompanionsModalOpen(false);
  };

  const handleRollAllPcs = () => {
    if (!canEdit) return;
    const updated = combatants.map((c) => {
      if (resolveCombatantRole(c, resolveLinkedRoster(c), resolveLinkedCompanion(c)) !== 'pc') {
        return c;
      }
      const linked = resolveLinkedRoster(c);
      const mod = linked ? linked.sheet.initiative : (c.initModifier ?? 0);
      const roll = Math.floor(Math.random() * 20) + 1;
      return {
        ...c,
        ...(linked && !c.characterId ? { characterId: linked.record.id } : {}),
        initModifier: mod,
        initiative: roll + mod,
      };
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
    const next = backfillCharacterIds(
      combatants.map((c) => (c.id === id ? { ...c, ...patch } : c))
    );
    if (resort) {
      commitWithSort(next, activeCombatantId);
    } else {
      onUpdateInitiative({ ...initState, combatants: next });
    }
  };

  const canEditLinkedPc = (record: StoredCharacterRecord): boolean =>
    Boolean(
      onUpdateLinkedCharacterVitals &&
        (canEdit || canEditCharacter(record, campaign, currentUsername))
    );

  const ensureBackfilledCombatantLink = (
    combatant: InitiativeCombatant,
    characterId: string
  ) => {
    if (canEdit && !combatant.characterId) {
      handleUpdateCombatant(combatant.id, { characterId });
    }
  };

  const ensureBackfilledCompanionLink = (
    combatant: InitiativeCombatant,
    companionId: string
  ) => {
    if (canEdit && (!combatant.companionId || combatant.type !== 'companion' || combatant.isPc !== false)) {
      handleUpdateCombatant(combatant.id, { companionId, type: 'companion', isPc: false });
    }
  };

  const updateLinkedCompanionVitals = (
    companion: CampaignCompanion,
    nextCurrentHp: number,
    nextTempHp: number
  ) => {
    if (!canEdit || !onSaveSharedData) return;
    const clampedHp = Math.max(0, Math.min(companion.maxHp, Math.floor(nextCurrentHp)));
    const clampedTemp = Math.max(0, Math.floor(nextTempHp));
    if (clampedHp === companion.currentHp && clampedTemp === companion.tempHp) return;
    void onSaveSharedData(
      {
        ...campaign.shared_data,
        companions: campaignCompanions.map((c) =>
          c.id === companion.id
            ? { ...c, currentHp: clampedHp, tempHp: clampedTemp }
            : c
        ),
      },
      ['companions']
    );
  };

  const dismissConcPrompt = (combatantId: string) => {
    setConcPrompts((prev) => {
      if (!(combatantId in prev)) return prev;
      const copy = { ...prev };
      delete copy[combatantId];
      return copy;
    });
  };

  const triggerConcPromptIfNeeded = (
    combatant: InitiativeCombatant,
    damageTaken: number,
    nextHp: number,
    linkedPcConc?: string | null
  ) => {
    if (damageTaken <= 0) return;
    if (!isCombatantConcentrating(combatant, linkedPcConc)) return;
    if (nextHp <= 0) {
      dismissConcPrompt(combatant.id);
      return;
    }
    setConcPrompts((prev) => ({
      ...prev,
      [combatant.id]: {
        dc: computeConcentrationSaveDc(damageTaken),
        damage: damageTaken,
      },
    }));
  };

  const handleToggleCondition = (combatant: InitiativeCombatant, condition: string) => {
    if (!canEdit) return;
    const conds = combatant.conditions ?? [];
    const exists = conds.some((c) => c.toLowerCase() === condition.toLowerCase());
    const nextConds = exists
      ? conds.filter((c) => c.toLowerCase() !== condition.toLowerCase())
      : [...conds, condition];
    handleUpdateCombatant(combatant.id, { conditions: nextConds });
  };

  const handleToggleConcentration = (combatant: InitiativeCombatant) => {
    if (!canEdit) return;
    const currentlyConc = isCombatantConcentrating(combatant);
    if (currentlyConc) {
      const cleanedTags = (combatant.tags ?? []).filter(
        (t) => !/^concentrat/i.test(t.label.trim())
      );
      handleUpdateCombatant(combatant.id, {
        concentrating: false,
        tags: cleanedTags,
      });
      dismissConcPrompt(combatant.id);
    } else {
      handleUpdateCombatant(combatant.id, { concentrating: true });
    }
  };

  const handleDropConcentration = (combatant: InitiativeCombatant) => {
    if (!canEdit) return;
    const cleanedTags = (combatant.tags ?? []).filter(
      (t) => !/^concentrat/i.test(t.label.trim())
    );
    handleUpdateCombatant(combatant.id, {
      concentrating: false,
      tags: cleanedTags,
    });
    dismissConcPrompt(combatant.id);
  };

  const handleDuplicateMonster = (combatant: InitiativeCombatant) => {
    if (!canEdit) return;
    const nextName = buildNextNumberedCombatantName(
      combatant.name,
      combatants.map((c) => c.name)
    );
    const clone: InitiativeCombatant = {
      id: generateCharacterId(),
      name: nextName,
      initiative: combatant.initiative,
      initModifier: combatant.initModifier,
      type: 'monster',
      isPc: false,
      ...(combatant.monsterId ? { monsterId: combatant.monsterId } : {}),
      maxHp: combatant.maxHp,
      currentHp: combatant.maxHp,
      ac: combatant.ac,
      conditions: [],
      tags: [],
      notes: combatant.notes,
    };
    commitWithSort([...combatants, clone], activeCombatantId);
  };

  const handleKoMonster = (combatant: InitiativeCombatant) => {
    if (!canEdit) return;
    const cleanedTags = (combatant.tags ?? []).filter(
      (t) => !/^concentrat/i.test(t.label.trim())
    );
    handleUpdateCombatant(combatant.id, {
      currentHp: 0,
      tempHp: 0,
      concentrating: false,
      tags: cleanedTags,
    });
    dismissConcPrompt(combatant.id);
  };

  const handleFullHealMonster = (combatant: InitiativeCombatant) => {
    if (!canEdit || combatant.maxHp === undefined) return;
    handleUpdateCombatant(combatant.id, {
      currentHp: combatant.maxHp,
    });
  };

  const handleApplyCombatantHpDelta = (combatant: InitiativeCombatant, sign: -1 | 1) => {
    const raw = hpDeltas[combatant.id] ?? '5';
    const amt = Math.max(0, Math.floor(Number(raw) || 0));
    if (amt <= 0) return;

    const linked = resolveLinkedRoster(combatant);
    if (linked) {
      if (!canEditLinkedPc(linked.record) || !onUpdateLinkedCharacterVitals) return;
      ensureBackfilledCombatantLink(combatant, linked.record.id);
      if (sign < 0) {
        const preview = applyHpDelta(
          {
            currentHp: linked.sheet.currentHp,
            maxHp: linked.sheet.maxHp,
            tempHp: linked.sheet.tempHp,
          },
          'damage',
          amt
        );
        triggerConcPromptIfNeeded(
          combatant,
          amt,
          preview.currentHp,
          linked.sheet.state.concentratingSpell
        );
      }
      void onUpdateLinkedCharacterVitals(linked.record.id, {
        kind: sign < 0 ? 'damage' : 'heal',
        amount: amt,
      });
      return;
    }

    const linkedComp = resolveLinkedCompanion(combatant);
    if (linkedComp && onSaveSharedData) {
      if (!canEdit) return;
      ensureBackfilledCompanionLink(combatant, linkedComp.id);
      const { currentHp: nextHp, tempHp: nextTemp } = applyHpDelta(
        {
          currentHp: linkedComp.currentHp,
          maxHp: linkedComp.maxHp,
          tempHp: linkedComp.tempHp,
        },
        sign < 0 ? 'damage' : 'heal',
        amt
      );
      if (sign < 0) {
        if (nextHp <= 0 && isCombatantConcentrating(combatant)) {
          handleDropConcentration(combatant);
        } else {
          triggerConcPromptIfNeeded(combatant, amt, nextHp);
        }
      }
      updateLinkedCompanionVitals(linkedComp, nextHp, nextTemp);
      return;
    }

    if (!canEdit) return;
    const cur = combatant.currentHp ?? combatant.maxHp ?? 0;
    const curTemp = combatant.tempHp ?? 0;
    const max = combatant.maxHp ?? Math.max(cur, cur + amt);
    const { currentHp: nextHp, tempHp: nextTemp } = applyHpDelta(
      { currentHp: cur, maxHp: max, tempHp: curTemp },
      sign < 0 ? 'damage' : 'heal',
      amt
    );
    const droppedConc = sign < 0 && nextHp <= 0 && isCombatantConcentrating(combatant);
    handleUpdateCombatant(combatant.id, {
      currentHp: nextHp,
      ...(sign < 0 && curTemp > 0 ? { tempHp: nextTemp } : {}),
      ...(droppedConc
        ? {
            concentrating: false,
            tags: (combatant.tags ?? []).filter((t) => !/^concentrat/i.test(t.label.trim())),
          }
        : {}),
    });
    if (sign < 0) {
      if (droppedConc) dismissConcPrompt(combatant.id);
      else triggerConcPromptIfNeeded(combatant, amt, nextHp);
    }
  };

  const aoeTargets = useMemo<AoETargetEntry[]>(() => {
    const list: AoETargetEntry[] = [];
    for (const c of combatants) {
      const linkedRoster = resolveLinkedRoster(c);
      const linkedCompanion = linkedRoster ? undefined : resolveLinkedCompanion(c);
      const role = resolveCombatantRole(c, linkedRoster, linkedCompanion);
      const hasHp = Boolean(linkedRoster || linkedCompanion || c.maxHp !== undefined);
      if (!hasHp) continue;
      const maxHp = linkedRoster
        ? linkedRoster.sheet.maxHp
        : linkedCompanion
          ? linkedCompanion.maxHp
          : (c.maxHp ?? 1);
      const currentHp = linkedRoster
        ? linkedRoster.sheet.currentHp
        : linkedCompanion
          ? linkedCompanion.currentHp
          : (c.currentHp ?? maxHp);
      const tempHp = linkedRoster
        ? linkedRoster.sheet.tempHp
        : linkedCompanion
          ? linkedCompanion.tempHp
          : (c.tempHp ?? 0);
      list.push({
        combatantId: c.id,
        name: linkedRoster ? linkedRoster.record.name : linkedCompanion ? linkedCompanion.name : c.name,
        role,
        currentHp,
        maxHp,
        tempHp,
        isConcentrating: isCombatantConcentrating(
          c,
          linkedRoster?.sheet.state.concentratingSpell
        ),
      });
    }
    return list;
  }, [combatants, rosterByCharId, rosterByNameLower, companionById, companionByNameLower]);

  const handleApplyAoEBatch = (
    kind: 'damage' | 'heal',
    _baseAmount: number,
    entries: AoEBatchEntry[]
  ) => {
    if (!canEdit || entries.length === 0) return;
    const entryById = new Map<string, AoEBatchEntry>();
    for (const e of entries) {
      if (e.effectiveAmount > 0) entryById.set(e.combatantId, e);
    }
    if (entryById.size === 0) return;

    let initChanged = false;
    const companionUpdates = new Map<string, { currentHp: number; tempHp: number }>();
    const newConcPrompts: Record<string, { dc: number; damage: number }> = {};
    const clearConcPromptIds: string[] = [];

    const nextCombatants = backfillCharacterIds(
      combatants.map((c) => {
        const entry = entryById.get(c.id);
        if (!entry) return c;

        const linkedRoster = resolveLinkedRoster(c);
        if (linkedRoster) {
          if (canEditLinkedPc(linkedRoster.record) && onUpdateLinkedCharacterVitals) {
            if (kind === 'damage') {
              const preview = applyHpDelta(
                {
                  currentHp: linkedRoster.sheet.currentHp,
                  maxHp: linkedRoster.sheet.maxHp,
                  tempHp: linkedRoster.sheet.tempHp,
                },
                'damage',
                entry.effectiveAmount
              );
              if (
                isCombatantConcentrating(c, linkedRoster.sheet.state.concentratingSpell)
              ) {
                if (preview.currentHp > 0) {
                  newConcPrompts[c.id] = {
                    dc: computeConcentrationSaveDc(entry.effectiveAmount),
                    damage: entry.effectiveAmount,
                  };
                } else {
                  clearConcPromptIds.push(c.id);
                }
              }
            }
            void onUpdateLinkedCharacterVitals(linkedRoster.record.id, {
              kind,
              amount: entry.effectiveAmount,
            });
          }
          return c;
        }

        const linkedComp = resolveLinkedCompanion(c);
        if (linkedComp && onSaveSharedData) {
          const prevComp = companionUpdates.get(linkedComp.id) ?? {
            currentHp: linkedComp.currentHp,
            tempHp: linkedComp.tempHp,
          };
          const { currentHp: nextHp, tempHp: nextTemp } = applyHpDelta(
            {
              currentHp: prevComp.currentHp,
              maxHp: linkedComp.maxHp,
              tempHp: prevComp.tempHp,
            },
            kind,
            entry.effectiveAmount
          );
          companionUpdates.set(linkedComp.id, { currentHp: nextHp, tempHp: nextTemp });
          if (kind === 'damage' && isCombatantConcentrating(c)) {
            if (nextHp <= 0) {
              clearConcPromptIds.push(c.id);
              initChanged = true;
              return {
                ...c,
                concentrating: false,
                tags: (c.tags ?? []).filter((t) => !/^concentrat/i.test(t.label.trim())),
              };
            }
            newConcPrompts[c.id] = {
              dc: computeConcentrationSaveDc(entry.effectiveAmount),
              damage: entry.effectiveAmount,
            };
          }
          return c;
        }

        // Monster / manual NPC row
        const cur = c.currentHp ?? c.maxHp ?? 0;
        const curTemp = c.tempHp ?? 0;
        const max = c.maxHp ?? Math.max(cur, cur + entry.effectiveAmount);
        const { currentHp: nextHp, tempHp: nextTemp } = applyHpDelta(
          { currentHp: cur, maxHp: max, tempHp: curTemp },
          kind,
          entry.effectiveAmount
        );
        initChanged = true;
        const droppedConc = kind === 'damage' && nextHp <= 0 && isCombatantConcentrating(c);
        if (kind === 'damage' && isCombatantConcentrating(c)) {
          if (droppedConc) {
            clearConcPromptIds.push(c.id);
          } else {
            newConcPrompts[c.id] = {
              dc: computeConcentrationSaveDc(entry.effectiveAmount),
              damage: entry.effectiveAmount,
            };
          }
        }
        return {
          ...c,
          currentHp: nextHp,
          ...(kind === 'damage' && curTemp > 0 ? { tempHp: nextTemp } : {}),
          ...(droppedConc
            ? {
                concentrating: false,
                tags: (c.tags ?? []).filter((t) => !/^concentrat/i.test(t.label.trim())),
              }
            : {}),
        };
      })
    );

    if (initChanged) {
      onUpdateInitiative({ ...initState, combatants: nextCombatants });
    }

    if (companionUpdates.size > 0 && onSaveSharedData) {
      void onSaveSharedData(
        {
          ...campaign.shared_data,
          companions: campaignCompanions.map((comp) => {
            const upd = companionUpdates.get(comp.id);
            return upd ? { ...comp, currentHp: upd.currentHp, tempHp: upd.tempHp } : comp;
          }),
        },
        ['companions']
      );
    }

    if (Object.keys(newConcPrompts).length > 0 || clearConcPromptIds.length > 0) {
      setConcPrompts((prev) => {
        const next = { ...prev, ...newConcPrompts };
        for (const id of clearConcPromptIds) delete next[id];
        return next;
      });
    }
  };

  const commitDirectHpDraft = (
    combatant: InitiativeCombatant,
    linked: { record: StoredCharacterRecord; sheet: CharacterSheet } | undefined,
    linkedComp?: CampaignCompanion
  ) => {
    const raw = directHpDrafts[combatant.id];
    setDirectHpDrafts((prev) => {
      if (!(combatant.id in prev)) return prev;
      const copy = { ...prev };
      delete copy[combatant.id];
      return copy;
    });
    if (raw === undefined) return;
    const trimmed = raw.trim();
    if (trimmed === '') return;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return;

    if (linked) {
      if (!canEditLinkedPc(linked.record) || !onUpdateLinkedCharacterVitals) return;
      ensureBackfilledCombatantLink(combatant, linked.record.id);
      const nextHp = Math.max(0, Math.min(linked.sheet.maxHp, Math.floor(parsed)));
      if (nextHp !== linked.sheet.currentHp) {
        if (nextHp < linked.sheet.currentHp) {
          triggerConcPromptIfNeeded(
            combatant,
            linked.sheet.currentHp - nextHp,
            nextHp,
            linked.sheet.state.concentratingSpell
          );
        }
        void onUpdateLinkedCharacterVitals(linked.record.id, {
          kind: 'setHp',
          currentHp: nextHp,
          clampToMax: true,
        });
      }
      return;
    }

    if (linkedComp && onSaveSharedData) {
      if (!canEdit) return;
      ensureBackfilledCompanionLink(combatant, linkedComp.id);
      const nextHp = Math.max(0, Math.min(linkedComp.maxHp, Math.floor(parsed)));
      if (nextHp < linkedComp.currentHp) {
        if (nextHp <= 0 && isCombatantConcentrating(combatant)) {
          handleDropConcentration(combatant);
        } else {
          triggerConcPromptIfNeeded(combatant, linkedComp.currentHp - nextHp, nextHp);
        }
      }
      updateLinkedCompanionVitals(linkedComp, nextHp, linkedComp.tempHp);
      return;
    }

    if (!canEdit || combatant.maxHp === undefined) return;
    const prevHp = combatant.currentHp ?? combatant.maxHp;
    const nextHp = Math.max(0, Math.min(combatant.maxHp, Math.floor(parsed)));
    if (nextHp !== prevHp) {
      const droppedConc = nextHp <= 0 && isCombatantConcentrating(combatant);
      handleUpdateCombatant(combatant.id, {
        currentHp: nextHp,
        ...(droppedConc
          ? {
              concentrating: false,
              tags: (combatant.tags ?? []).filter((t) => !/^concentrat/i.test(t.label.trim())),
            }
          : {}),
      });
      if (nextHp < prevHp) {
        if (droppedConc) dismissConcPrompt(combatant.id);
        else triggerConcPromptIfNeeded(combatant, prevHp - nextHp, nextHp);
      }
    }
  };

  const commitDirectTempDraft = (
    combatant: InitiativeCombatant,
    linked: { record: StoredCharacterRecord; sheet: CharacterSheet } | undefined,
    linkedComp?: CampaignCompanion
  ) => {
    const raw = directTempDrafts[combatant.id];
    setDirectTempDrafts((prev) => {
      if (!(combatant.id in prev)) return prev;
      const copy = { ...prev };
      delete copy[combatant.id];
      return copy;
    });
    if (raw === undefined) return;
    const trimmed = raw.trim();
    const parsed = trimmed === '' ? 0 : Number(trimmed);
    if (!Number.isFinite(parsed)) return;
    const nextTemp = Math.max(0, Math.floor(parsed));

    if (linked) {
      if (!canEditLinkedPc(linked.record) || !onUpdateLinkedCharacterVitals) return;
      ensureBackfilledCombatantLink(combatant, linked.record.id);
      if (nextTemp !== linked.sheet.tempHp) {
        void onUpdateLinkedCharacterVitals(linked.record.id, {
          kind: 'setTempHp',
          tempHp: nextTemp,
        });
      }
      return;
    }

    if (linkedComp && onSaveSharedData) {
      if (!canEdit) return;
      ensureBackfilledCompanionLink(combatant, linkedComp.id);
      updateLinkedCompanionVitals(linkedComp, linkedComp.currentHp, nextTemp);
    }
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
    if (activeStatBlockTarget?.key === id) {
      closeStatBlock();
    }
    onUpdateInitiative({
      ...initState,
      round: nextRound,
      activeIndex: nextActive,
      combatants: backfillCharacterIds(next),
    });
  };

  const handleClearMonsters = () => {
    if (!canEdit) return;
    closeStatBlock();
    const remaining = combatants.filter(
      (c) => resolveCombatantRole(c, resolveLinkedRoster(c), resolveLinkedCompanion(c)) !== 'monster'
    );
    commitWithSort(remaining, activeCombatantId, round);
  };

  const handleResetCombat = () => {
    if (!canEdit) return;
    if (combatants.length > 0 && !window.confirm('Reset combat and clear all combatants?')) {
      return;
    }
    closeStatBlock();
    onUpdateInitiative({ round: 1, activeIndex: 0, combatants: [], ...visibilityField });
  };

  const hasPcsInTracker = combatants.some(
    (c) => resolveCombatantRole(c, resolveLinkedRoster(c), resolveLinkedCompanion(c)) === 'pc'
  );
  const hasMonstersInTracker = combatants.some(
    (c) => resolveCombatantRole(c, resolveLinkedRoster(c), resolveLinkedCompanion(c)) === 'monster'
  );

  if (canEdit && playerPreviewOpen && previewProjectedState) {
    return (
      <Suspense
        fallback={
          <div className="folio-page rounded-[2px] border border-[var(--folio-rule)] p-8 text-center text-xs text-[var(--folio-ink-muted)]">
            Loading player preview...
          </div>
        }
      >
        <PlayerInitiativeView
          projected={previewProjectedState}
          isSupabaseMode={isSupabaseMode}
          isSyncing={isSyncing}
          onRefresh={onRefresh}
          isDmPreview
          onExitPreview={() => setPlayerPreviewOpen(false)}
        />
      </Suspense>
    );
  }

  if (!canEdit && !isVisibleToPlayers) {
    return (
      <div className="space-y-4">
        <div className="folio-page rounded-[2px] border border-[var(--folio-rule)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-2.5 py-1 text-[11px] text-[var(--folio-ink-muted)]">
              <EyeOff className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              Hidden by DM
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                title={
                  isSupabaseMode
                    ? 'Subscribed to live Supabase Realtime updates'
                    : 'Local mode (configure Supabase for multi-player live sync)'
                }
                className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-2 py-1 text-[10px] font-medium text-[var(--folio-ink-muted)]"
              >
                <Radio
                  className={`h-3 w-3 ${isSupabaseMode ? 'text-[var(--folio-ink)]' : 'text-[var(--folio-ink-faint)]'}`}
                />
                {isSupabaseMode ? 'Live' : 'Local'}
              </span>
              <button
                type="button"
                onClick={onRefresh}
                disabled={isSyncing}
                title="Refresh initiative state from server"
                className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 text-[11px] font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-rule-strong)]"
              >
                <RefreshCw className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          <div className="mt-4 rounded-[2px] border border-dashed border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-6 py-12 text-center">
            <EyeOff className="mx-auto h-5 w-5 text-[var(--folio-ink-faint)]" />
            <p className="mt-2.5 text-xs font-medium text-[var(--folio-ink)]">
              Initiative tracker is currently hidden by the DM
            </p>
            <p className="mt-1 text-[11px] text-[var(--folio-ink-muted)]">
              Turn order will appear automatically once the DM makes it visible to players.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Collapsible DM Live Party Overview Strip (DM / Co-DM only) */}
      {canEdit && (
        <DmPartyOverviewStrip
          rosterEntries={rosterEntries}
          companions={campaignCompanions}
          onOpenCharacter={onOpenCharacter}
          onOpenCompanionStatBlock={handleOpenCompanionStatBlock}
          collapsible
          defaultCollapsed
          title="Party Overview"
        />
      )}

      {/* Turn Controls & Combat Toolbar */}
      <div className="folio-page rounded-[2px] border border-[var(--folio-rule)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-3 py-1.5 text-center">
              <div className="text-[9px] font-semibold uppercase tracking-[0.14em] text-[var(--folio-ink-muted)]">
                Round
              </div>
              <div className="font-folio-mono text-xl font-semibold text-[var(--folio-ink)] tabular-nums">
                {round}
              </div>
            </div>

            {canEdit && !isVisibleToPlayers && (
              <span className="inline-flex items-center gap-1 rounded-[2px] border border-dashed border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2 py-1 font-folio-mono text-[10px] font-medium italic uppercase tracking-[0.08em] text-[var(--folio-ink)]">
                <EyeOff className="h-3 w-3 text-[var(--folio-ink-muted)]" />
                Hidden from Players
              </span>
            )}

            {canEdit ? (
              <div className="inline-flex items-stretch overflow-hidden rounded-[2px] border border-[var(--folio-rule-strong)]">
                <button
                  type="button"
                  disabled={combatants.length === 0 || (round <= 1 && activeIndex === 0)}
                  onClick={handlePrevTurn}
                  className="inline-flex items-center gap-1 border-r border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2.5 py-1.5 text-xs font-medium text-[var(--folio-ink)] transition hover:bg-[var(--folio-paper-inset)] disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev Turn
                </button>
                <button
                  type="button"
                  disabled={combatants.length === 0}
                  onClick={handleNextTurn}
                  className="inline-flex items-center gap-1 bg-[var(--folio-ink)] px-3 py-1.5 text-xs font-medium text-[var(--folio-paper)] transition hover:opacity-90 disabled:opacity-40"
                >
                  Next Turn
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <span className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-2.5 py-1 text-[11px] text-[var(--folio-ink-muted)]">
                View only · DM &amp; Editors control combat
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {canEdit && onSaveSharedData && (
              <button
                type="button"
                onClick={() => setPresetsOpen((v) => !v)}
                aria-expanded={presetsOpen}
                className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 text-[11px] font-medium transition ${
                  presetsOpen
                    ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                    : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink)] hover:border-[var(--folio-rule-strong)]'
                }`}
              >
                <Bookmark className="h-3 w-3 opacity-80" />
                Presets
                {encounterPresets.length > 0 && (
                  <span className="font-folio-mono text-[10px] opacity-75 tabular-nums">
                    ({encounterPresets.length})
                  </span>
                )}
              </button>
            )}
            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => setPlayerPreviewOpen(true)}
                  title="Preview exact Player Initiative View (redacted monster HP, AC, notes & hidden foes)"
                  className="inline-flex items-center gap-1.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2.5 py-1 text-[11px] font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-rule-strong)]"
                >
                  <Eye className="h-3 w-3 text-[var(--folio-ink-muted)]" />
                  Player Preview
                </button>

                {onSaveSharedData && (
                  <div ref={playerSettingsRef} className="relative inline-flex items-center">
                    <button
                      type="button"
                      aria-expanded={playerSettingsOpen}
                      aria-label="Player view settings"
                      onClick={() => setPlayerSettingsOpen((v) => !v)}
                      title="Configure Player View fog-of-war settings"
                      className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 text-[11px] font-medium transition ${
                        playerSettingsOpen
                          ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                          : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink)] hover:border-[var(--folio-rule-strong)]'
                      }`}
                    >
                      <SlidersHorizontal className="h-3 w-3 opacity-80" />
                      Player View
                    </button>

                    {playerSettingsOpen && (
                      <div
                        role="dialog"
                        aria-label="Player View Settings"
                        className="absolute right-0 top-full z-40 mt-1.5 w-64 max-w-[calc(100vw-2rem)] rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] p-3 text-[var(--folio-ink)] shadow-xl"
                      >
                        <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink-muted)]">
                          Player View Settings
                        </div>
                        <div className="space-y-2.5 text-xs">
                          <label className="flex cursor-pointer items-start gap-2 text-[var(--folio-ink)]">
                            <input
                              type="checkbox"
                              checked={resolvedPlayerSettings.showMonsterHealthStatus}
                              onChange={() =>
                                void handleTogglePlayerSetting('showMonsterHealthStatus')
                              }
                              className="mt-0.5 h-3.5 w-3.5 accent-[var(--folio-ink)]"
                            />
                            <div>
                              <div className="font-medium text-[var(--folio-ink)]">
                                Show Monster Health
                              </div>
                              <div className="text-[10px] text-[var(--folio-ink-muted)]">
                                Healthy / Bloodied / Critical / Down bands
                              </div>
                            </div>
                          </label>
                          <label className="flex cursor-pointer items-start gap-2 text-[var(--folio-ink)]">
                            <input
                              type="checkbox"
                              checked={resolvedPlayerSettings.showPartyExactHp}
                              onChange={() => void handleTogglePlayerSetting('showPartyExactHp')}
                              className="mt-0.5 h-3.5 w-3.5 accent-[var(--folio-ink)]"
                            />
                            <div>
                              <div className="font-medium text-[var(--folio-ink)]">
                                Show Party Exact HP
                              </div>
                              <div className="text-[10px] text-[var(--folio-ink-muted)]">
                                Players always see exact HP on their own PC
                              </div>
                            </div>
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleToggleVisibility}
                  title={
                    isVisibleToPlayers
                      ? 'Click to hide initiative tracker from regular players'
                      : 'Click to show initiative tracker to regular players'
                  }
                  className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 text-[11px] font-medium transition ${
                    isVisibleToPlayers
                      ? 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink)] hover:border-[var(--folio-rule-strong)]'
                      : 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)] hover:opacity-90'
                  }`}
                >
                  {isVisibleToPlayers ? (
                    <>
                      <Eye className="h-3 w-3 text-[var(--folio-ink-muted)]" />
                      Visible to Players
                    </>
                  ) : (
                    <>
                      <EyeOff className="h-3 w-3" />
                      Hidden from Players
                    </>
                  )}
                </button>
              </>
            )}
            <span
              title={
                isSupabaseMode
                  ? 'Subscribed to live Supabase Realtime updates'
                  : 'Local mode (configure Supabase for multi-player live sync)'
              }
              className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-2 py-1 text-[10px] font-medium text-[var(--folio-ink-muted)]"
            >
              <Radio
                className={`h-3 w-3 ${isSupabaseMode ? 'text-[var(--folio-ink)]' : 'text-[var(--folio-ink-faint)]'}`}
              />
              {isSupabaseMode ? 'Live' : 'Local'}
            </span>

            <button
              type="button"
              onClick={onRefresh}
              disabled={isSyncing}
              title="Refresh initiative state from server"
              className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 text-[11px] font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-rule-strong)]"
            >
              <RefreshCw className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Party & Combat Quick Actions (DM & Editors only) */}
        {canEdit && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--folio-rule)] pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={rosterEntries.length === 0}
                onClick={handleAddParty}
                className="inline-flex items-center gap-1.5 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2.5 py-1 text-[11px] font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-ink)] disabled:opacity-40"
              >
                <Users className="h-3 w-3" />
                Add Party ({rosterEntries.length})
              </button>
              {campaignCompanions.length > 0 && (
                <button
                  type="button"
                  onClick={handleOpenAddCompanionsModal}
                  className="inline-flex items-center gap-1.5 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2.5 py-1 text-[11px] font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-ink)]"
                >
                  <UserPlus className="h-3 w-3" />
                  Add Companions ({campaignCompanions.length})
                </button>
              )}
              {hasPcsInTracker && (
                <button
                  type="button"
                  onClick={handleRollAllPcs}
                  className="inline-flex items-center gap-1.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2.5 py-1 text-[11px] font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-rule-strong)]"
                >
                  <Dices className="h-3 w-3" />
                  Roll All PCs
                </button>
              )}
              {aoeTargets.length > 0 && (
                <button
                  type="button"
                  onClick={() => setAoeModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--folio-accent)] transition hover:opacity-90"
                >
                  <Flame className="h-3 w-3" />
                  AoE / Group Damage
                </button>
              )}
              {hasMonstersInTracker && onSaveSharedData && (
                <button
                  type="button"
                  onClick={() => {
                    setPresetsOpen(true);
                    setFocusSavePresetSeq((n) => n + 1);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2.5 py-1 text-[11px] font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-rule-strong)]"
                >
                  <Save className="h-3 w-3" />
                  Save Current as Preset
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {hasMonstersInTracker && (
                <button
                  type="button"
                  onClick={handleClearMonsters}
                  className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2.5 py-1 text-[11px] font-medium text-[var(--folio-ink-muted)] transition hover:border-[var(--folio-accent)] hover:text-[var(--folio-accent)]"
                >
                  <Skull className="h-3 w-3" />
                  Clear Monsters
                </button>
              )}
              {combatants.length > 0 && (
                <button
                  type="button"
                  onClick={handleResetCombat}
                  className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2.5 py-1 text-[11px] font-medium text-[var(--folio-ink-muted)] transition hover:border-[var(--folio-accent)] hover:text-[var(--folio-accent)]"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset Combat
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* DM Encounter Presets Drawer (Strictly DM / Co-DM Only) */}
      {canEdit && onSaveSharedData && presetsOpen && (
        <Suspense
          fallback={
            <div className="folio-page rounded-[2px] border border-[var(--folio-rule)] p-4 text-center text-xs text-[var(--folio-ink-muted)]">
              Loading encounter presets...
            </div>
          }
        >
          <EncounterPresetsDrawer
            encounterPresets={encounterPresets}
            hasMonstersInTracker={hasMonstersInTracker}
            presetBusy={presetBusy}
            focusSaveCurrentTrigger={focusSavePresetSeq}
            onSaveCurrentMonsters={handleSaveCurrentMonstersAsPreset}
            onCreateCustomPreset={handleCreateCustomPreset}
            onLoadPreset={handleLoadPresetIntoInitiative}
            onRenamePreset={handleRenamePreset}
            onDuplicatePreset={handleDuplicatePreset}
            onDeletePreset={handleDeletePreset}
            onClose={() => setPresetsOpen(false)}
          />
        </Suspense>
      )}

      {/* Add Monsters / NPCs Card (DM & Editors only) */}
      {canEdit && (
        <div className="folio-page rounded-[2px] border border-[var(--folio-rule)] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink)]">
                Add Monster / NPC
              </h3>
              <div className="inline-flex rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-0.5 text-[10px]">
                <button
                  type="button"
                  onClick={() => {
                    setAddMonsterMode('bestiary');
                    setMonsterPickerOpen(true);
                  }}
                  className={`rounded-[2px] px-2 py-0.5 font-medium transition ${
                    addMonsterMode === 'bestiary'
                      ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                      : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                  }`}
                >
                  5etools Bestiary
                </button>
                <button
                  type="button"
                  onClick={() => setAddMonsterMode('custom')}
                  className={`rounded-[2px] px-2 py-0.5 font-medium transition ${
                    addMonsterMode === 'custom'
                      ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                      : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                  }`}
                >
                  Custom NPC
                </button>
              </div>
            </div>
            <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
              {addMonsterMode === 'bestiary'
                ? 'Auto-rolls 1d20 + DEX · Click added monster for stat block'
                : 'Qty > 1 auto-numbers (e.g. Goblin 1, 2, 3)'}
            </span>
          </div>

          {addMonsterMode === 'bestiary' ? (
            <MonsterSearchPicker
              monsters={filteredMonsters}
              loading={monsterIndexLoading}
              error={monsterIndexError}
              query={monsterQuery}
              onQueryChange={(next) => {
                setMonsterQuery(next);
                setMonsterPickerOpen(true);
              }}
              onSearchFocus={() => setMonsterPickerOpen(true)}
              placeholder="Search monster by name, CR (e.g. 1/4, CR 5), or type (e.g. undead)..."
              searchAriaLabel="Search 5etools monsters"
              showClearButton
              hasSourceFilter={Boolean(allowedSourceSet)}
              showAllSources={showAllMonsterSources}
              onToggleShowAllSources={() => setShowAllMonsterSources((v) => !v)}
              sourceFilterTitle={
                showAllMonsterSources
                  ? 'Showing monsters from all sourcebooks — click to filter by campaign sources'
                  : 'Filtered to campaign allowed sourcebooks — click to show all sources'
              }
              showList={monsterPickerOpen}
              selectedMonsterId={selectedMonster?.id ?? null}
              onSelectMonster={setSelectedMonster}
              loadingLabel="Loading 5etools bestiary index..."
              listMaxHeightClass="max-h-56"
              inputClassName="folio-pencil-box w-full rounded-[2px] py-1.5 pl-8 pr-3 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)]"
              listContainerClassName="overflow-y-auto rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)]"
              emptyLabel={
                <>
                  No matching monsters found.
                  {allowedSourceSet && !showAllMonsterSources && (
                    <>
                      {' '}
                      Try toggling <strong className="text-[var(--folio-ink)]">All Sources</strong>.
                    </>
                  )}
                </>
              }
              toolbarExtras={
                <>
                  <div className="flex items-center gap-1">
                    <label
                      htmlFor="bestiary-qty"
                      className="text-[10px] text-[var(--folio-ink-muted)]"
                    >
                      Qty
                    </label>
                    <input
                      id="bestiary-qty"
                      type="number"
                      min={1}
                      max={20}
                      value={monsterCount}
                      onChange={(e) => setMonsterCount(e.target.value)}
                      className="folio-pencil-box w-14 rounded-[2px] px-1.5 py-1.5 text-center font-folio-mono text-xs text-[var(--folio-ink)] outline-none tabular-nums"
                    />
                  </div>
                  <div
                    className="inline-flex items-center rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-0.5 text-[10px]"
                    title="Choose Average HP or Roll HP formula for each monster"
                  >
                    <button
                      type="button"
                      onClick={() => setMonsterHpMode('avg')}
                      className={`rounded-[2px] px-2 py-1 font-medium transition ${
                        monsterHpMode === 'avg'
                          ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                          : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                      }`}
                    >
                      Avg HP
                    </button>
                    <button
                      type="button"
                      onClick={() => setMonsterHpMode('roll')}
                      className={`inline-flex items-center gap-1 rounded-[2px] px-2 py-1 font-medium transition ${
                        monsterHpMode === 'roll'
                          ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                          : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                      }`}
                    >
                      <Dices className="h-3 w-3" />
                      Roll HP
                    </button>
                  </div>
                  {monsterPickerOpen && (
                    <button
                      type="button"
                      onClick={() => setMonsterPickerOpen(false)}
                      className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1.5 text-[10px] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
                    >
                      Hide List
                    </button>
                  )}
                </>
              }
              betweenToolbarAndList={
                selectedMonster && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-3 py-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[var(--folio-ink)]">
                        {selectedMonster.name}
                      </span>
                      <span className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1.5 py-0.5 font-folio-mono text-[9px] text-[var(--folio-ink-muted)]">
                        {selectedMonster.source}
                      </span>
                      <span className="font-folio-mono text-[11px] text-[var(--folio-ink-muted)] tabular-nums">
                        CR {selectedMonster.cr} · AC {selectedMonster.ac} · HP {selectedMonster.hp}
                        {selectedMonster.hpFormula ? ` (${selectedMonster.hpFormula})` : ''} · Init{' '}
                        {formatSigned(selectedMonster.dexMod)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleAddBestiaryMonster(selectedMonster)}
                        className="inline-flex items-center gap-1 rounded-[2px] bg-[var(--folio-ink)] px-2.5 py-1 text-[11px] font-medium text-[var(--folio-paper)] transition hover:opacity-90"
                      >
                        <Plus className="h-3 w-3" />
                        Add{' '}
                        {Math.max(1, Math.min(20, Math.floor(Number(monsterCount) || 1))) > 1
                          ? `${Math.max(1, Math.min(20, Math.floor(Number(monsterCount) || 1)))}×`
                          : ''}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedMonster(null)}
                        aria-label="Clear selected monster"
                        className="rounded-[2px] p-1 text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )
              }
              renderRowPrimary={(m) => (
                <>
                  <span className="font-medium text-[var(--folio-ink)]">{m.name}</span>
                  <span className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1 font-folio-mono text-[9px] text-[var(--folio-ink-muted)]">
                    {m.source}
                  </span>
                  <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                    CR {m.cr}
                  </span>
                  <span className="truncate text-[11px] text-[var(--folio-ink-muted)]">
                    {m.size} {m.type}
                  </span>
                </>
              )}
              renderRowMetrics={(m) => (
                <span className="hidden font-folio-mono text-[10px] text-[var(--folio-ink-muted)] sm:inline tabular-nums">
                  AC {m.ac} · HP {m.hp}
                </span>
              )}
              renderRowActions={(m) => (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMonster(m);
                    handleAddBestiaryMonster(m);
                  }}
                  title={`Add ${m.name} (${m.source}) to Initiative (${monsterHpMode === 'roll' ? 'Roll HP' : 'Avg HP'}, auto-roll Init)`}
                  className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink)] transition hover:bg-[var(--folio-ink)] hover:text-[var(--folio-paper)]"
                >
                  <Plus className="h-3 w-3" />
                  Add
                </button>
              )}
            />
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-12">
              <div className="col-span-2 sm:col-span-4">
                <label className="mb-1 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                  Name
                </label>
                <input
                  type="text"
                  value={npcName}
                  onChange={(e) => setNpcName(e.target.value)}
                  placeholder="e.g. Goblin, Owlbear..."
                  className="folio-pencil-box w-full rounded-[2px] px-2.5 py-1.5 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                  Init / Mod
                </label>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    value={npcInit}
                    onChange={(e) => setNpcInit(e.target.value)}
                    title="Fixed initiative score"
                    className="folio-pencil-box w-1/2 rounded-[2px] px-1.5 py-1.5 text-center font-folio-mono text-xs text-[var(--folio-ink)] outline-none tabular-nums"
                  />
                  <input
                    type="number"
                    value={npcMod}
                    onChange={(e) => setNpcMod(e.target.value)}
                    title="Initiative modifier when rolling"
                    placeholder="+0"
                    className="folio-pencil-box w-1/2 rounded-[2px] px-1.5 py-1.5 text-center font-folio-mono text-xs text-[var(--folio-ink-muted)] outline-none tabular-nums"
                  />
                </div>
              </div>

              <div className="sm:col-span-1">
                <label className="mb-1 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                  HP
                </label>
                <input
                  type="number"
                  min={1}
                  aria-label="Custom NPC HP"
                  value={npcHp}
                  onChange={(e) => setNpcHp(e.target.value)}
                  placeholder="opt"
                  className="folio-pencil-box w-full rounded-[2px] px-1.5 py-1.5 text-center font-folio-mono text-xs text-[var(--folio-ink)] outline-none tabular-nums placeholder:text-[var(--folio-ink-faint)]"
                />
              </div>

              <div className="sm:col-span-1">
                <label className="mb-1 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                  AC
                </label>
                <input
                  type="number"
                  min={0}
                  aria-label="Custom NPC AC"
                  value={npcAc}
                  onChange={(e) => setNpcAc(e.target.value)}
                  placeholder="opt"
                  className="folio-pencil-box w-full rounded-[2px] px-1.5 py-1.5 text-center font-folio-mono text-xs text-[var(--folio-ink)] outline-none tabular-nums placeholder:text-[var(--folio-ink-faint)]"
                />
              </div>

              <div className="sm:col-span-1">
                <label className="mb-1 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                  Qty
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={npcQty}
                  onChange={(e) => setNpcQty(e.target.value)}
                  className="folio-pencil-box w-full rounded-[2px] px-1.5 py-1.5 text-center font-folio-mono text-xs text-[var(--folio-ink)] outline-none tabular-nums"
                />
              </div>

              <div className="col-span-2 flex items-end gap-1.5 sm:col-span-3">
                <button
                  type="button"
                  disabled={!npcName.trim()}
                  onClick={() => handleAddMonster(false)}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2 py-1.5 text-xs font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-ink)] hover:bg-[var(--folio-paper-inset)] disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
                <button
                  type="button"
                  disabled={!npcName.trim()}
                  onClick={() => handleAddMonster(true)}
                  title="Roll 1d20 + Mod for each added NPC/monster"
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-[2px] bg-[var(--folio-ink)] px-2 py-1.5 text-xs font-medium text-[var(--folio-paper)] transition hover:opacity-90 disabled:opacity-40"
                >
                  <Dices className="h-3.5 w-3.5" />
                  Roll
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Turn Order List (+ Side Stat Block Panel when a permitted linked stat block is selected) */}
      <div
        className={
          activeStatBlockTarget
            ? 'grid grid-cols-1 items-start gap-4 xl:grid-cols-12'
            : ''
        }
      >
      <div
        className={`folio-page rounded-[2px] border border-[var(--folio-rule)] p-4 ${
          activeStatBlockTarget ? 'xl:col-span-7' : ''
        }`}
      >
        <div className="mb-3 flex items-center justify-between border-b border-[var(--folio-rule)] pb-2">
          <h3 className="font-folio-display text-sm font-semibold tracking-tight text-[var(--folio-ink)]">
            Turn Order
          </h3>
          <span className="font-folio-mono text-[11px] text-[var(--folio-ink-muted)] tabular-nums">
            {combatants.length} combatant{combatants.length === 1 ? '' : 's'}
          </span>
        </div>

        {expiredNotice && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-brass)] bg-[var(--folio-paper-inset)] px-3 py-2 text-xs text-[var(--folio-ink)]">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-[var(--folio-brass)]" />
              <span>{expiredNotice}</span>
            </span>
            <button
              type="button"
              onClick={() => setExpiredNotice(null)}
              aria-label="Dismiss expired timer notice"
              className="rounded-[2px] p-0.5 text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {combatants.length === 0 ? (
          <div className="rounded-[2px] border border-dashed border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] p-8 text-center text-xs text-[var(--folio-ink-muted)]">
            {canEdit ? (
              <>
                No combatants yet. Click <strong className="text-[var(--folio-ink)]">Add Party</strong> or add
                monsters above to start tracking initiative.
              </>
            ) : (
              <>No active combat yet. Waiting for the DM or an Editor to start initiative.</>
            )}
          </div>
        ) : (
          <div
            role="list"
            aria-label="Initiative turn order"
            className="divide-y divide-[var(--folio-rule)] overflow-hidden rounded-[2px] border border-[var(--folio-rule)]"
          >
            {combatants.map((c, idx) => {
              const isActive = idx === activeIndex;
              const linkedRoster = resolveLinkedRoster(c);
              const linkedCompanion = linkedRoster ? undefined : resolveLinkedCompanion(c);
              const combatantRole = resolveCombatantRole(c, linkedRoster, linkedCompanion);
              // Single source of truth: read live vitals from linked PC sheet or linked CampaignCompanion
              // Never expose enemy monster HP/AC/stat blocks to non-DM players even when initiative is visible
              const hasHp =
                linkedRoster !== undefined ||
                linkedCompanion !== undefined ||
                (canEdit && c.maxHp !== undefined);
              const displayName = linkedRoster
                ? linkedRoster.record.name
                : linkedCompanion
                  ? linkedCompanion.name
                  : c.name;
              const displayMaxHp = linkedRoster
                ? linkedRoster.sheet.maxHp
                : linkedCompanion
                  ? linkedCompanion.maxHp
                  : (c.maxHp ?? 0);
              const displayCurrentHp = linkedRoster
                ? linkedRoster.sheet.currentHp
                : linkedCompanion
                  ? linkedCompanion.currentHp
                  : (c.currentHp ?? c.maxHp ?? 0);
              const displayTempHp = linkedRoster
                ? linkedRoster.sheet.tempHp
                : linkedCompanion
                  ? linkedCompanion.tempHp
                  : canEdit
                    ? (c.tempHp ?? 0)
                    : 0;
              const displayAc = linkedRoster
                ? linkedRoster.sheet.armorClass
                : linkedCompanion
                  ? linkedCompanion.ac
                  : canEdit
                    ? c.ac
                    : undefined;
              const displayConc = linkedRoster ? linkedRoster.sheet.state.concentratingSpell : null;
              const displayDeathSaves = linkedRoster ? linkedRoster.sheet.state.deathSaves : null;
              const isDown = hasHp && displayCurrentHp <= 0;
              const canEditRowHp = linkedRoster ? canEditLinkedPc(linkedRoster.record) : canEdit;
              const canViewStatBlock = canViewCombatantStatBlock(c);
              const isStatBlockSelected =
                canViewStatBlock && activeStatBlockTarget?.key === c.id;
              const conds = c.conditions ?? [];
              const isRowConcentrating = isCombatantConcentrating(c, displayConc);
              const concPrompt = concPrompts[c.id];
              const deltaVal = hpDeltas[c.id] ?? '5';
              const isEditingDirectHp = c.id in directHpDrafts;
              const isEditingDirectTemp = c.id in directTempDrafts;

              return (
                <div
                  key={c.id}
                  role="listitem"
                  className={`p-3 transition ${
                    isActive
                      ? 'border-l-[3px] border-l-[var(--folio-accent)] bg-[var(--folio-accent-soft)]'
                      : c.hiddenFromPlayers
                        ? 'border-l-[3px] border-l-[var(--folio-rule-strong)] border-dashed bg-[var(--folio-paper-inset)]/70'
                        : 'bg-[var(--folio-paper)]'
                  } ${(isDown && !linkedRoster) || c.hiddenFromPlayers ? 'opacity-75' : ''}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    {/* Left: Initiative score + Name + Type + AC */}
                    <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center">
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
                            className={`w-12 rounded-[2px] border py-1 text-center font-folio-mono text-sm font-semibold tabular-nums outline-none ${
                              isActive
                                ? 'border-[var(--folio-accent)] bg-[var(--folio-paper)] text-[var(--folio-ink)]'
                                : 'folio-pencil-box text-[var(--folio-ink)]'
                            }`}
                          />
                        ) : (
                          <div
                            className={`w-12 rounded-[2px] border py-1 text-center font-folio-mono text-sm font-semibold tabular-nums ${
                              isActive
                                ? 'border-[var(--folio-accent)] bg-[var(--folio-accent)] text-[var(--folio-paper)]'
                                : 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)]'
                            }`}
                          >
                            {c.initiative}
                          </div>
                        )}
                        {c.initModifier !== undefined && (
                          <span className="mt-0.5 font-folio-mono text-[9px] text-[var(--folio-ink-muted)] tabular-nums">
                            mod {formatSigned(c.initModifier)}
                          </span>
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isActive && (
                            <span className="rounded-[2px] bg-[var(--folio-accent)] px-1.5 py-0.5 font-folio-mono text-[9px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-paper)]">
                              Active
                            </span>
                          )}
                          {canViewStatBlock ? (
                            <button
                              type="button"
                              onClick={() => handleOpenMonsterStatBlock(c)}
                              title={
                                canEdit
                                  ? 'View 5etools Monster Stat Block'
                                  : 'View Shared Companion Stat Block'
                              }
                              className={`inline-flex items-center gap-1.5 truncate text-left text-sm font-semibold transition hover:underline ${
                                isDown
                                  ? 'text-[var(--folio-ink-faint)] line-through'
                                  : 'text-[var(--folio-ink)]'
                              }`}
                            >
                              <span className="truncate">{displayName}</span>
                              <span
                                className={`inline-flex items-center gap-0.5 rounded-[2px] border px-1 py-0.5 font-folio-mono text-[9px] font-medium not-italic no-underline ${
                                  isStatBlockSelected
                                    ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                                    : 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)] hover:border-[var(--folio-ink)]'
                                }`}
                              >
                                <BookOpen className="h-2.5 w-2.5" />
                                Stat Block
                              </span>
                            </button>
                          ) : (
                            <span
                              className={`truncate text-sm font-semibold ${
                                isDown
                                  ? 'text-[var(--folio-ink-faint)] line-through'
                                  : 'text-[var(--folio-ink)]'
                              }`}
                            >
                              {displayName}
                            </span>
                          )}
                          <span
                            className={`rounded-[2px] border px-1 font-folio-mono text-[9px] uppercase ${
                              combatantRole === 'companion'
                                ? 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)]'
                                : combatantRole === 'pc'
                                  ? 'border-[var(--folio-ink)] bg-[var(--folio-paper-inset)] font-medium text-[var(--folio-ink)]'
                                  : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)]'
                            }`}
                          >
                            {combatantRole === 'companion'
                              ? 'Companion'
                              : combatantRole === 'pc'
                                ? 'PC'
                                : 'NPC'}
                          </span>
                          {canEdit && c.hiddenFromPlayers && (
                            <span className="inline-flex items-center gap-0.5 rounded-[2px] border border-dashed border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-1 font-folio-mono text-[9px] italic uppercase text-[var(--folio-ink-muted)]">
                              <EyeOff className="h-2.5 w-2.5" />
                              Hidden
                            </span>
                          )}
                          {displayAc !== undefined && (
                            <span className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 font-folio-mono text-[10px] text-[var(--folio-ink-muted)] tabular-nums">
                              AC {displayAc}
                            </span>
                          )}
                          {displayConc && (
                            <span
                              title={`Concentrating on ${displayConc} (synced from character sheet)`}
                              className="rounded-[2px] border border-[var(--folio-brass)] bg-[var(--folio-paper-inset)] px-1.5 font-folio-mono text-[10px] text-[var(--folio-ink)]"
                            >
                              Conc: {displayConc}
                            </span>
                          )}
                        </div>

                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {conds.map((cond) => (
                            <span
                              key={cond}
                              className="inline-flex h-6 items-center gap-1 rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-2 text-[11px] leading-none text-[var(--folio-accent)]"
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
                                  className="inline-flex items-center text-[var(--folio-accent)] hover:opacity-75"
                                >
                                  <X className="h-2.5 w-2.5" />
                                </button>
                              )}
                            </span>
                          ))}

                          {canEdit && (
                            <ConditionQuickPopover
                              combatantName={displayName}
                              activeConditions={conds}
                              onToggleCondition={(cond) => handleToggleCondition(c, cond)}
                            />
                          )}

                          {canEdit ? (
                            <button
                              type="button"
                              aria-pressed={isRowConcentrating}
                              aria-label={`Toggle concentration for ${displayName}`}
                              onClick={() => handleToggleConcentration(c)}
                              title={
                                isRowConcentrating
                                  ? 'Concentrating (click to drop)'
                                  : 'Mark as concentrating'
                              }
                              className={`inline-flex h-6 items-center rounded-[2px] border px-2 font-folio-mono text-[11px] font-medium leading-none transition ${
                                isRowConcentrating
                                  ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                                  : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                              }`}
                            >
                              Conc
                            </button>
                          ) : (
                            c.concentrating && !displayConc && (
                              <span className="inline-flex h-6 items-center rounded-[2px] border border-[var(--folio-brass)] bg-[var(--folio-paper-inset)] px-2 font-folio-mono text-[11px] leading-none text-[var(--folio-ink)]">
                                Conc
                              </span>
                            )
                          )}

                          {(c.tags ?? []).map((tag) => (
                            <span
                              key={tag.id}
                              className={`inline-flex h-6 items-center gap-1 rounded-[2px] border px-2 text-[11px] leading-none ${
                                tag.roundsRemaining === 0
                                  ? 'border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] text-[var(--folio-accent)]'
                                  : 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)]'
                              }`}
                            >
                              <Clock className="h-2.5 w-2.5 shrink-0 opacity-75" />
                              <span>{tag.label}</span>
                              {tag.roundsRemaining !== null && (
                                <span className="font-folio-mono text-[10px] leading-none opacity-75 tabular-nums">
                                  {tag.roundsRemaining}r
                                </span>
                              )}
                              {canEdit && (
                                <button
                                  type="button"
                                  aria-label={`Remove tag ${tag.label}`}
                                  onClick={() => handleRemoveCombatantTag(c.id, tag.id)}
                                  className="inline-flex items-center opacity-70 hover:opacity-100"
                                >
                                  <X className="h-2.5 w-2.5" />
                                </button>
                              )}
                            </span>
                          ))}

                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => {
                                if (tagEditorForId === c.id) {
                                  setTagEditorForId(null);
                                } else {
                                  setTagEditorForId(c.id);
                                  setNewTagLabel('');
                                  setNewTagRounds('');
                                }
                              }}
                              className={`inline-flex h-6 items-center gap-1 rounded-[2px] border px-2 text-[11px] leading-none transition ${
                                tagEditorForId === c.id
                                  ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                                  : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                              }`}
                            >
                              <Tag className="h-2.5 w-2.5 shrink-0" />
                              + Tag
                            </button>
                          )}

                          {canEdit && combatantRole === 'monster' && (
                            <button
                              type="button"
                              aria-pressed={Boolean(c.hiddenFromPlayers)}
                              aria-label={`Toggle visibility for ${displayName}`}
                              onClick={() =>
                                handleUpdateCombatant(c.id, {
                                  hiddenFromPlayers: !c.hiddenFromPlayers,
                                })
                              }
                              title={
                                c.hiddenFromPlayers
                                  ? 'Hidden from players (click to reveal)'
                                  : 'Hide this combatant from Player View'
                              }
                              className={`inline-flex h-6 items-center gap-1 rounded-[2px] border px-2 font-folio-mono text-[11px] font-medium leading-none transition ${
                                c.hiddenFromPlayers
                                  ? 'border-dashed border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] italic text-[var(--folio-ink)]'
                                  : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                              }`}
                            >
                              <EyeOff className="h-2.5 w-2.5 shrink-0" />
                              {c.hiddenFromPlayers ? 'Hidden' : 'Hide'}
                            </button>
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
                              className="h-6 w-36 rounded-[2px] border border-transparent bg-transparent px-1.5 text-xs leading-none text-[var(--folio-ink-muted)] outline-none placeholder:text-[var(--folio-ink-faint)] hover:border-[var(--folio-rule)] focus:border-[var(--folio-rule-strong)] focus:bg-[var(--folio-paper)] focus:text-[var(--folio-ink)]"
                            />
                          ) : c.notes ? (
                            <span className="inline-flex h-6 items-center text-xs leading-none text-[var(--folio-ink-muted)]">
                              {c.notes}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    {/* Right: HP Controls & Remove */}
                    <div className="flex flex-wrap items-center gap-2">
                      {hasHp && (
                        <div className="folio-pencil-box flex flex-wrap items-center gap-1.5 rounded-[2px] px-2 py-1 text-xs">
                          <span className="inline-flex items-center gap-0.5 font-folio-mono text-xs text-[var(--folio-ink)] tabular-nums">
                            <span className="mr-0.5 text-[var(--folio-ink-muted)]">HP</span>
                            {canEditRowHp ? (
                              isEditingDirectHp ? (
                                <input
                                  type="number"
                                  min={0}
                                  max={displayMaxHp}
                                  autoFocus
                                  aria-label={`Set current HP for ${linkedRoster ? linkedRoster.record.name : c.name}`}
                                  value={directHpDrafts[c.id]}
                                  onChange={(e) =>
                                    setDirectHpDrafts((prev) => ({
                                      ...prev,
                                      [c.id]: e.target.value,
                                    }))
                                  }
                                  onBlur={() => commitDirectHpDraft(c, linkedRoster, linkedCompanion)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      commitDirectHpDraft(c, linkedRoster, linkedCompanion);
                                      e.currentTarget.blur();
                                    } else if (e.key === 'Escape') {
                                      setDirectHpDrafts((prev) => {
                                        const copy = { ...prev };
                                        delete copy[c.id];
                                        return copy;
                                      });
                                      e.currentTarget.blur();
                                    }
                                  }}
                                  className="w-11 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-1 py-0 text-center font-folio-mono text-xs font-semibold text-[var(--folio-ink)] outline-none tabular-nums"
                                />
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDirectHpDrafts((prev) => ({
                                      ...prev,
                                      [c.id]: String(displayCurrentHp),
                                    }))
                                  }
                                  title="Click to directly edit current HP"
                                  className="rounded-[2px] px-0.5 font-semibold text-[var(--folio-ink)] underline decoration-[var(--folio-rule-strong)] decoration-dotted underline-offset-2 transition hover:bg-[var(--folio-paper)]"
                                >
                                  {displayCurrentHp}
                                </button>
                              )
                            ) : (
                              <strong className="text-[var(--folio-ink)]">{displayCurrentHp}</strong>
                            )}
                            <span className="text-[var(--folio-ink-muted)]">/{displayMaxHp}</span>
                          </span>

                          {/* Linked PC or Companion Temp HP Display / Inline Editor */}
                          {(linkedRoster || linkedCompanion) && (
                            isEditingDirectTemp && canEditRowHp ? (
                              <input
                                type="number"
                                min={0}
                                autoFocus
                                aria-label={`Set temp HP for ${displayName}`}
                                value={directTempDrafts[c.id]}
                                onChange={(e) =>
                                  setDirectTempDrafts((prev) => ({
                                    ...prev,
                                    [c.id]: e.target.value,
                                  }))
                                }
                                onBlur={() => commitDirectTempDraft(c, linkedRoster, linkedCompanion)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    commitDirectTempDraft(c, linkedRoster, linkedCompanion);
                                    e.currentTarget.blur();
                                  } else if (e.key === 'Escape') {
                                    setDirectTempDrafts((prev) => {
                                      const copy = { ...prev };
                                      delete copy[c.id];
                                      return copy;
                                    });
                                    e.currentTarget.blur();
                                  }
                                }}
                                placeholder="THP"
                                className="w-11 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-1 py-0 text-center font-folio-mono text-[11px] text-[var(--folio-ink)] outline-none tabular-nums"
                              />
                            ) : displayTempHp > 0 ? (
                              canEditRowHp ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDirectTempDrafts((prev) => ({
                                      ...prev,
                                      [c.id]: String(displayTempHp),
                                    }))
                                  }
                                  title="Click to edit Temporary HP"
                                  className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-1.5 py-0.5 font-folio-mono text-[10px] font-medium text-[var(--folio-ink)] tabular-nums transition hover:border-[var(--folio-ink)]"
                                >
                                  +{displayTempHp} THP
                                </button>
                              ) : (
                                <span className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1.5 py-0.5 font-folio-mono text-[10px] text-[var(--folio-ink-muted)] tabular-nums">
                                  +{displayTempHp} THP
                                </span>
                              )
                            ) : canEditRowHp ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setDirectTempDrafts((prev) => ({
                                    ...prev,
                                    [c.id]: '0',
                                  }))
                                }
                                title="Set Temporary HP"
                                className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1 py-0.5 font-folio-mono text-[9px] text-[var(--folio-ink-muted)] transition hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
                              >
                                +THP
                              </button>
                            ) : null
                          )}

                          {canEditRowHp && (
                            <>
                              <input
                                type="number"
                                min={1}
                                value={deltaVal}
                                onChange={(e) =>
                                  setHpDeltas((prev) => ({ ...prev, [c.id]: e.target.value }))
                                }
                                aria-label={`HP delta for ${linkedRoster ? linkedRoster.record.name : c.name}`}
                                className="w-10 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1 py-0.5 text-center font-folio-mono text-[11px] text-[var(--folio-ink)] outline-none tabular-nums focus:border-[var(--folio-rule-strong)]"
                              />
                              <button
                                type="button"
                                onClick={() => handleApplyCombatantHpDelta(c, -1)}
                                title={
                                  linkedRoster
                                    ? 'Apply damage (absorbs Temp HP first; syncs live to character sheet)'
                                    : 'Apply damage'
                                }
                                className="rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--folio-accent)] hover:opacity-90"
                              >
                                Dmg
                              </button>
                              <button
                                type="button"
                                onClick={() => handleApplyCombatantHpDelta(c, 1)}
                                title={
                                  linkedRoster
                                    ? 'Apply healing (caps at Max HP, resets Death Saves from 0 HP; syncs live)'
                                    : 'Apply healing'
                                }
                                className="rounded-[2px] bg-[var(--folio-ink)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--folio-paper)] hover:opacity-90"
                              >
                                Heal
                              </button>
                            </>
                          )}
                        </div>
                      )}

                      {canEdit && combatantRole === 'monster' && (
                        <div className="flex items-center gap-1">
                          {hasHp && displayCurrentHp < displayMaxHp && (
                            <button
                              type="button"
                              onClick={() => handleFullHealMonster(c)}
                              title={`Full heal ${displayName} (${displayMaxHp}/${displayMaxHp} HP)`}
                              aria-label={`Full heal ${displayName}`}
                              className="inline-flex items-center gap-0.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1.5 py-1 text-[10px] font-medium text-[var(--folio-ink-muted)] transition hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
                            >
                              <Heart className="h-2.5 w-2.5" />
                              Full
                            </button>
                          )}
                          {hasHp && displayCurrentHp > 0 && (
                            <button
                              type="button"
                              onClick={() => handleKoMonster(c)}
                              title={`KO ${displayName} (set to 0 HP)`}
                              aria-label={`KO ${displayName}`}
                              className="inline-flex items-center gap-0.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1.5 py-1 text-[10px] font-medium text-[var(--folio-ink-muted)] transition hover:border-[var(--folio-accent)] hover:text-[var(--folio-accent)]"
                            >
                              <Skull className="h-2.5 w-2.5" />
                              KO
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDuplicateMonster(c)}
                            title={`Duplicate ${displayName} (fresh HP, same initiative)`}
                            aria-label={`Duplicate ${displayName}`}
                            className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-1 text-[var(--folio-ink-muted)] transition hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}

                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => handleRemoveCombatant(c.id)}
                          title={`Remove ${c.name} from initiative`}
                          className="rounded-[2px] p-1 text-[var(--folio-ink-faint)] transition hover:bg-[var(--folio-accent-soft)] hover:text-[var(--folio-accent)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Non-blocking Concentration Save Reminder Prompt (DM only) */}
                  {canEdit && concPrompt && (
                    <div
                      role="status"
                      aria-label={`Concentration save reminder for ${displayName}`}
                      className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-2.5 py-1.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-folio-mono font-semibold text-[var(--folio-accent)] tabular-nums">
                          Conc Save DC {concPrompt.dc}
                        </span>
                        <span className="text-[11px] text-[var(--folio-ink-muted)]">
                          ({displayName} took {concPrompt.damage} dmg)
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => dismissConcPrompt(c.id)}
                          className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-ink)]"
                        >
                          Pass
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDropConcentration(c)}
                          className="rounded-[2px] bg-[var(--folio-accent)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-paper)] transition hover:opacity-90"
                        >
                          Drop Conc
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Real-Time Linked PC Death Saves Control (visible at 0 HP) */}
                  {linkedRoster && displayDeathSaves && displayCurrentHp <= 0 && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--folio-rule)] pt-2">
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                            Death Saves
                          </span>
                          {linkedRoster.sheet.deathSaveMeta.badges.map((badge) => (
                            <span
                              key={badge.label}
                              title={badge.title}
                              className={`rounded-[2px] border bg-[var(--folio-paper-inset)] px-1 font-folio-mono text-[9px] ${
                                badge.emphasis
                                  ? 'border-[var(--folio-ink)] text-[var(--folio-ink)]'
                                  : 'border-[var(--folio-rule)] text-[var(--folio-ink-muted)]'
                              }`}
                            >
                              {badge.label}
                            </span>
                          ))}
                        </div>

                        <div className="flex items-center gap-1" title="Death Save Successes">
                          <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                            S
                          </span>
                          {[0, 1, 2].map((pipIdx) => {
                            const filled = pipIdx < displayDeathSaves.successes;
                            return (
                              <button
                                key={`init-ds-s-${c.id}-${pipIdx}`}
                                type="button"
                                disabled={!canEditRowHp}
                                onClick={() => {
                                  if (!canEditRowHp || !onUpdateLinkedCharacterVitals) return;
                                  ensureBackfilledCombatantLink(c, linkedRoster.record.id);
                                  void onUpdateLinkedCharacterVitals(linkedRoster.record.id, {
                                    kind: 'toggleDeathSave',
                                    saveKind: 'successes',
                                    index: pipIdx,
                                  });
                                }}
                                aria-label={`${linkedRoster.record.name} death save success ${pipIdx + 1}`}
                                className={`h-3 w-3 rounded-full border transition ${
                                  !canEditRowHp ? 'cursor-default' : 'cursor-pointer'
                                } ${
                                  filled
                                    ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)]'
                                    : canEditRowHp
                                      ? 'border-[var(--folio-rule-strong)] bg-transparent hover:border-[var(--folio-ink)]'
                                      : 'border-[var(--folio-rule-strong)] bg-transparent'
                                }`}
                              />
                            );
                          })}
                        </div>

                        <div className="flex items-center gap-1" title="Death Save Failures">
                          <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                            F
                          </span>
                          {[0, 1, 2].map((pipIdx) => {
                            const filled = pipIdx < displayDeathSaves.failures;
                            return (
                              <button
                                key={`init-ds-f-${c.id}-${pipIdx}`}
                                type="button"
                                disabled={!canEditRowHp}
                                onClick={() => {
                                  if (!canEditRowHp || !onUpdateLinkedCharacterVitals) return;
                                  ensureBackfilledCombatantLink(c, linkedRoster.record.id);
                                  void onUpdateLinkedCharacterVitals(linkedRoster.record.id, {
                                    kind: 'toggleDeathSave',
                                    saveKind: 'failures',
                                    index: pipIdx,
                                  });
                                }}
                                aria-label={`${linkedRoster.record.name} death save failure ${pipIdx + 1}`}
                                className={`h-3 w-3 rounded-[2px] border transition ${
                                  !canEditRowHp ? 'cursor-default' : 'cursor-pointer'
                                } ${
                                  filled
                                    ? 'border-[var(--folio-accent)] bg-[var(--folio-accent)]'
                                    : canEditRowHp
                                      ? 'border-[var(--folio-rule-strong)] bg-transparent hover:border-[var(--folio-accent)]'
                                      : 'border-[var(--folio-rule-strong)] bg-transparent'
                                }`}
                              />
                            );
                          })}
                        </div>

                        {displayDeathSaves.failures >= 3 ? (
                          <span className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-1.5 py-0.5 font-folio-mono text-[9px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-accent)]">
                            <Skull className="h-2.5 w-2.5" />
                            Dead
                          </span>
                        ) : displayDeathSaves.successes >= 3 ? (
                          <span className="rounded-[2px] bg-[var(--folio-ink)] px-1.5 py-0.5 font-folio-mono text-[9px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-paper)]">
                            Stabilized
                          </span>
                        ) : null}
                      </div>

                      {canEditRowHp &&
                        (displayDeathSaves.successes > 0 || displayDeathSaves.failures > 0) && (
                          <button
                            type="button"
                            onClick={() => {
                              if (!onUpdateLinkedCharacterVitals) return;
                              ensureBackfilledCombatantLink(c, linkedRoster.record.id);
                              void onUpdateLinkedCharacterVitals(linkedRoster.record.id, {
                                kind: 'resetDeathSaves',
                              });
                            }}
                            title="Reset death saves"
                            className="inline-flex items-center gap-1 text-[10px] text-[var(--folio-ink-muted)] transition hover:text-[var(--folio-ink)]"
                          >
                            <RotateCcw className="h-2.5 w-2.5" />
                            Reset
                          </button>
                        )}
                    </div>
                  )}

                  {/* Inline Condition / Buff Duration Tag Editor (DM & Co-DM only) */}
                  {canEdit && tagEditorForId === c.id && (
                    <div className="mt-2.5 space-y-2 border-t border-[var(--folio-rule)] pt-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                          Quick:
                        </span>
                        {QUICK_TAG_PRESETS.map((qp) => (
                          <button
                            key={qp.label}
                            type="button"
                            onClick={() => {
                              handleAddCombatantTag(c.id, qp.label, qp.roundsRemaining);
                              setTagEditorForId(null);
                            }}
                            className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-0.5 text-[10px] text-[var(--folio-ink)] transition hover:border-[var(--folio-rule-strong)]"
                          >
                            {qp.label}
                            {qp.roundsRemaining !== null ? ` (${qp.roundsRemaining}r)` : ''}
                          </button>
                        ))}
                      </div>

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!newTagLabel.trim()) return;
                          const parsedRounds =
                            newTagRounds.trim() !== '' && Number.isFinite(Number(newTagRounds))
                              ? Math.max(1, Math.floor(Number(newTagRounds)))
                              : null;
                          handleAddCombatantTag(c.id, newTagLabel, parsedRounds);
                          setNewTagLabel('');
                          setNewTagRounds('');
                          setTagEditorForId(null);
                        }}
                        className="flex flex-wrap items-center gap-1.5"
                      >
                        <input
                          type="text"
                          value={newTagLabel}
                          onChange={(e) => setNewTagLabel(e.target.value)}
                          placeholder="Custom tag (e.g. Faerie Fire, Dodge...)"
                          className="folio-pencil-box min-w-0 flex-1 rounded-[2px] px-2 py-1 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)] sm:min-w-[160px]"
                        />
                        <input
                          type="number"
                          min={1}
                          max={999}
                          value={newTagRounds}
                          onChange={(e) => setNewTagRounds(e.target.value)}
                          placeholder="Rounds (opt)"
                          aria-label="Duration in rounds"
                          className="folio-pencil-box w-24 rounded-[2px] px-2 py-1 text-center font-folio-mono text-xs text-[var(--folio-ink)] outline-none tabular-nums placeholder:text-[var(--folio-ink-faint)]"
                        />
                        <button
                          type="submit"
                          disabled={!newTagLabel.trim()}
                          className="rounded-[2px] bg-[var(--folio-ink)] px-2.5 py-1 text-[11px] font-medium text-[var(--folio-paper)] transition hover:opacity-90 disabled:opacity-40"
                        >
                          Add
                        </button>
                        <button
                          type="button"
                          onClick={() => setTagEditorForId(null)}
                          className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 text-[11px] text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]"
                        >
                          Cancel
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {activeStatBlockTarget && (
        <div className="xl:col-span-5 xl:sticky xl:top-24">
          <Suspense
            fallback={
              <div className="folio-page rounded-[2px] border border-[var(--folio-rule)] p-6 text-center text-xs text-[var(--folio-ink-muted)]">
                Loading stat block...
              </div>
            }
          >
            <MonsterStatBlockPanel
              combatantName={activeStatBlockTarget.combatantName}
              monsterId={activeStatBlockTarget.monsterId}
              statBlock={activeStatBlock}
              isLoading={statBlockLoading}
              error={statBlockError}
              onClose={closeStatBlock}
            />
          </Suspense>
        </div>
      )}
      </div>

      {/* DM "Add Companions" Selection Modal */}
      {canEdit && companionsModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Add Companions to Initiative"
          onClick={() => setCompanionsModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--folio-backdrop)] p-2 backdrop-blur-[2px] sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90dvh] w-full max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] text-[var(--folio-ink)] shadow-2xl sm:max-w-md"
          >
            <div className="flex shrink-0 items-center justify-between gap-2 px-4 py-3">
              <div className="flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-[var(--folio-ink-muted)]" />
                <h3 className="font-folio-display text-sm font-semibold tracking-tight text-[var(--folio-ink)]">
                  Add Companions to Initiative
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCompanionsModalOpen(false)}
                aria-label="Close Add Companions modal"
                className="rounded-[2px] p-1 text-[var(--folio-ink-muted)] transition hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="folio-rule-double shrink-0" aria-hidden="true" />

            <div className="flex items-center justify-between gap-2 border-b border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-4 py-2">
              <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)] tabular-nums">
                {selectedCompanionIds.size} of {campaignCompanions.length} selected · auto-rolls 1d20 + DEX
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedCompanionIds(new Set(campaignCompanions.map((c) => c.id)))
                  }
                  className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-rule-strong)]"
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedCompanionIds(new Set())}
                  className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink-muted)] transition hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
                >
                  None
                </button>
              </div>
            </div>

            <div className="max-h-72 min-h-0 flex-1 divide-y divide-[var(--folio-rule)] overflow-y-auto">
              {campaignCompanions.map((comp) => {
                const checked = selectedCompanionIds.has(comp.id);
                const inInit = companionInInitiativeSet.has(comp.id);
                return (
                  <label
                    key={comp.id}
                    className={`flex cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-xs transition ${
                      checked
                        ? 'bg-[var(--folio-paper-inset)] text-[var(--folio-ink)]'
                        : 'text-[var(--folio-ink-muted)] hover:bg-[var(--folio-paper-inset)]/50'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleCompanionSelection(comp.id)}
                        className="h-3.5 w-3.5 shrink-0 accent-[var(--folio-ink)]"
                      />
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span className="truncate font-medium text-[var(--folio-ink)]">
                          {comp.name}
                        </span>
                        {inInit && (
                          <span className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1 py-0.5 font-folio-mono text-[9px] text-[var(--folio-ink-muted)]">
                            In Initiative
                          </span>
                        )}
                        {!comp.visibleToPlayers && (
                          <span className="rounded-[2px] border border-dashed border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-1 py-0.5 font-folio-mono text-[9px] italic uppercase text-[var(--folio-ink-muted)]">
                            Hidden
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="shrink-0 font-folio-mono text-[10px] text-[var(--folio-ink-muted)] tabular-nums">
                      AC {comp.ac} · HP {comp.currentHp}/{comp.maxHp}
                      {comp.tempHp > 0 ? ` (+${comp.tempHp})` : ''}
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="flex shrink-0 items-center justify-end gap-2 border-t border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-4 py-3">
              <button
                type="button"
                onClick={() => setCompanionsModalOpen(false)}
                className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3 py-1.5 text-xs font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-rule-strong)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={selectedCompanionIds.size === 0}
                onClick={handleAddSelectedCompanions}
                className="inline-flex items-center gap-1.5 rounded-[2px] bg-[var(--folio-ink)] px-3 py-1.5 text-xs font-medium text-[var(--folio-paper)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Selected ({selectedCompanionIds.size})
              </button>
            </div>
          </div>
        </div>
      )}
      {/* DM AoE / Group Damage Modal */}
      {canEdit && aoeModalOpen && (
        <Suspense fallback={null}>
          <AoEDamageModal
            targets={aoeTargets}
            onClose={() => setAoeModalOpen(false)}
            onApply={handleApplyAoEBatch}
          />
        </Suspense>
      )}
    </div>
  );
}
