import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AbilityKey, CompendiumData, CompendiumItem, Ruleset } from './types/compendium';
import type {
  CampaignRecord,
  CampaignSharedData,
  InitiativeCombatant,
  InitiativeState,
} from './types/campaign';
import type {
  AsiChoiceValue,
  BackgroundAbilityBonusChoice,
  CharacterClassEntry,
  CharacterCompanion,
  CharacterRpNotes,
  CharacterSheet,
  CharacterState,
  ComputedSpellEntry,
  CurrencyPouch,
  CustomItemDefinition,
  CustomResourceEntry,
  HpMethod,
  SubclassTrackerState,
  WildShapeKnownForm,
} from './types/character';
import { computeCharacterSheetCore } from './engine/calculatorCore';
import { copySheetChoiceSlotInput } from './engine/choiceSlotTypes';
import {
  applyPersistentRageRefill,
  computeHitDiceAfterLongRest,
  incrementRelentlessRageDc,
} from './engine/resources';
import {
  computeWizardSpellbookBudget,
  getWizardSpellBudgetBlockReason,
} from './engine/spellCasting';
import { applyCharacterVitalsAction, type CharacterVitalsAction } from './engine/vitals';
import { computeCompanionStats, get2024WildShapeLimits } from './rules/companions';
import {
  getCompendiumSnapshot,
  loadCompendiumData,
  subscribeToCompendiumLoad,
  type CompendiumLoadStatus,
} from './data/loader';
import {
  isSourceAllowed,
  normalizeAllowedSources,
  selectEntriesForRuleset,
} from './data/sources';
import { createDefaultCharacter, generateCharacterId } from './data/defaultCharacter';
import {
  familiarStateFromCompanion,
  findPrimaryFindFamiliarCompanion,
} from './rules/companions';
import {
  acceptCharacterTransfer,
  canEditCharacter,
  canManageCharacterEditors,
  cancelCharacterTransfer,
  clearLocalCharacterCache,
  deleteCharacter,
  denyCharacterTransfer,
  fetchCharacterById,
  forceReconnectRealtime,
  getRealtimeConnectionState,
  getStorageMode,
  getUserCharacterCampaignIds,
  isCharacterEditor,
  isCharacterOwner,
  isEditingViaCharacterShare,
  isPendingTransferRecipient,
  isRemoteTimestampNewer,
  isVisibleStandaloneCharacter,
  listCharacters,
  markCharacterRealtimeEventSeen,
  requestCharacterTransfer,
  saveCharacter,
  setRealtimeBrowserOnline,
  shouldApplyWakeupCharacterRefresh,
  subscribeToCampaignSync,
  subscribeToRealtimeConnectionState,
  subscribeToUserCharacters,
  updateCharacterCampaign,
  updateCharacterEditors,
  type CampaignSyncHandle,
  type CompanionVitalsBroadcastPayload,
  type RealtimeConnectionState,
  type StorageBackendMode,
  type StoredCharacterRecord,
  type VitalsBroadcastPayload,
} from './persistence/storage';
import { isSupabaseConfigured } from './persistence/supabaseClient';
import {
  addCampaignMembers,
  canEditCampaign,
  clearLocalCampaignCache,
  collectCampaignMembers,
  createCampaign,
  createCampaignFromBackup,
  deleteCampaign,
  fetchCampaignByIdWithStatus,
  getStoredUsername,
  isCampaignMember,
  isPrimaryDm,
  joinCampaignByCode,
  leaveCampaign,
  listUserCampaigns,
  pruneLocalCampaignIds,
  regenerateCampaignJoinCode,
  removeCampaignMember,
  renameCampaign,
  restoreCampaignBackupData,
  saveCampaignInitiative,
  saveCampaignSharedData,
  setStoredUsername,
  subscribeToCampaign,
  updateCampaignAllowedSources,
  updateCampaignEditors,
} from './persistence/campaigns';
import {
  prepareImportedCampaign,
  prepareRestoredSharedData,
  type ParsedCampaignBackup,
} from './persistence/campaignBackup';
import {
  normalizeCharacterState,
  setNormalizerSpellLevelLookup,
} from './persistence/normalizer';
import {
  downloadCharacterJson,
  MAX_IMPORT_FILE_BYTES,
  parseImportedCharacterJson,
} from './persistence/exportImport';
import { TopBar, type AppViewMode, type SheetMode } from './components/TopBar';
import { CampaignHub } from './components/CampaignHub';
import type { CampaignSubTab } from './components/CampaignView';
import {
  RouteNotFoundCard,
  type RouteNotFoundTarget,
} from './components/RouteNotFoundCard';
import {
  buildPath,
  navigateTo,
  normalizePlayModeTab,
  parseRoute,
  type AppRoute,
  type PlayModeTab,
} from './utils/router';
import { useTheme } from './hooks/useTheme';

const SheetPane = lazy(() =>
  import('./components/SheetPane').then((m) => ({ default: m.SheetPane }))
);
const BuilderPane = lazy(() =>
  import('./components/BuilderPane').then((m) => ({ default: m.BuilderPane }))
);
const CampaignView = lazy(() =>
  import('./components/CampaignView').then((m) => ({ default: m.CampaignView }))
);
const CompendiumSearchModal = lazy(() =>
  import('./components/CompendiumSearchModal').then((m) => ({ default: m.CompendiumSearchModal }))
);
const LevelUpModal = lazy(() =>
  import('./components/LevelUpModal').then((m) => ({ default: m.LevelUpModal }))
);

const NOOP = () => {};

const NON_MECHANICAL_CHARACTER_KEYS = new Set<string>(['name', 'notes', 'rpNotes']);

function haveCombatVitalsChanged(a: CharacterState, b: CharacterState): boolean {
  return (
    a.currentHp !== b.currentHp ||
    a.tempHp !== b.tempHp ||
    a.concentratingSpell !== b.concentratingSpell ||
    a.deathSaves.successes !== b.deathSaves.successes ||
    a.deathSaves.failures !== b.deathSaves.failures
  );
}

function haveMechanicalCharacterFieldsChanged(a: CharacterState, b: CharacterState): boolean {
  if (a === b) return false;
  const aObj = a as unknown as Record<string, unknown>;
  const bObj = b as unknown as Record<string, unknown>;
  const keys = new Set([...Object.keys(aObj), ...Object.keys(bObj)]);
  for (const key of keys) {
    if (NON_MECHANICAL_CHARACTER_KEYS.has(key)) continue;
    if (aObj[key] !== bObj[key]) return true;
  }
  return false;
}

const SHEET_MODE_STORAGE_KEY = 'session-zero.sheet-mode.v1';
const AUTO_SAVE_STORAGE_KEY = 'dnd_autosave_enabled';

function readStoredSheetMode(): SheetMode | null {
  try {
    const val = window.localStorage.getItem(SHEET_MODE_STORAGE_KEY);
    if (val === 'play' || val === 'edit') return val;
  } catch {
    // ignore
  }
  return null;
}

function readStoredAutoSaveEnabled(): boolean {
  try {
    const val = window.localStorage.getItem(AUTO_SAVE_STORAGE_KEY);
    if (val === 'false') return false;
  } catch {
    // ignore
  }
  return true;
}

const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8] as const;

const INCAPACITATING_CONDITIONS = new Set([
  'Incapacitated',
  'Paralyzed',
  'Petrified',
  'Stunned',
  'Unconscious',
]);

export interface ConcentrationPromptState {
  spellName: string;
  damage: number;
  dc: number;
}

export interface CastSpellRequest {
  spell: ComputedSpellEntry;
  mode: 'cantrip' | 'ritual' | 'free' | 'slot' | 'pact' | 'arcanum';
  slotLevel?: number;
  usageLabel?: string;
  scaledFormula?: string | null;
}

export interface ShortRestRequest {
  /** Map of die label (e.g. "d10", "d8") -> number of Hit Dice spent */
  spentHitDice: Record<string, number>;
  /** Total HP healed from spent Hit Dice (capped at maxHp by handler) */
  hpHealed: number;
  /** Optional concise roll breakdown for the status toast */
  rollSummary?: string;
}

export default function App() {
  const [compendium, setCompendium] = useState<CompendiumData | null>(
    () => getCompendiumSnapshot().data
  );
  const [compendiumStatus, setCompendiumStatus] = useState<CompendiumLoadStatus>(
    () => getCompendiumSnapshot().status
  );
  const [loadError, setLoadError] = useState<string | null>(
    () => getCompendiumSnapshot().error
  );

  const [savedCharacters, setSavedCharacters] = useState<StoredCharacterRecord[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignRecord[]>([]);
  const [currentUsername, setCurrentUsername] = useState<string>(() => getStoredUsername());
  const [viewMode, setViewMode] = useState<AppViewMode>('campaigns');
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [levelUpModalOpen, setLevelUpModalOpen] = useState(false);

  // Global Ctrl/Cmd + K shortcut for Compendium & Rules Quick-Search
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);
  const [sheetMode, setSheetMode] = useState<SheetMode>(() => readStoredSheetMode() ?? 'play');
  const [autoSaveEnabled, setAutoSaveEnabled] = useState<boolean>(() => readStoredAutoSaveEnabled());
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [realtimeConnectionState, setRealtimeConnectionState] = useState<RealtimeConnectionState>(
    () => getRealtimeConnectionState()
  );
  const [activeCampaignId, setActiveCampaignId] = useState<string | null>(null);
  const [campaignSubTab, setCampaignSubTab] = useState<CampaignSubTab>('roster');
  const initialRouteRef = useRef<AppRoute>(
    typeof window !== 'undefined'
      ? parseRoute(window.location.pathname, window.location.search)
      : { view: 'home' }
  );
  const [persistenceLoaded, setPersistenceLoaded] = useState(false);
  const [routeNotFound, setRouteNotFound] = useState<RouteNotFoundTarget | null>(() =>
    initialRouteRef.current.view === 'not-found'
      ? { kind: 'page', pathname: initialRouteRef.current.pathname }
      : null
  );
  const [pendingJoinCode, setPendingJoinCode] = useState<string | null>(() =>
    initialRouteRef.current.view === 'join'
      ? initialRouteRef.current.code.trim().toUpperCase()
      : null
  );
  const [playModeTab, setPlayModeTab] = useState<PlayModeTab>(() =>
    (initialRouteRef.current.view === 'character' ||
      initialRouteRef.current.view === 'campaign-character') &&
    initialRouteRef.current.mode === 'play'
      ? normalizePlayModeTab(initialRouteRef.current.tab)
      : 'all'
  );
  const urlSyncModeRef = useRef<'push' | 'replace' | 'skip'>('skip');
  const routeNotFoundRef = useRef<RouteNotFoundTarget | null>(routeNotFound);
  routeNotFoundRef.current = routeNotFound;

  const campaignsRef = useRef<CampaignRecord[]>(campaigns);
  campaignsRef.current = campaigns;
  const currentUsernameRef = useRef<string>(currentUsername);
  currentUsernameRef.current = currentUsername;

  const [character, setCharacter] = useState<CharacterState | null>(() => ({
    ...createDefaultCharacter(getCompendiumSnapshot().data, '2024'),
    ownerUsername: getStoredUsername(),
    editorUsernames: [],
  }));
  const [editVersion, setEditVersion] = useState<number>(0);
  const [savedVersion, setSavedVersion] = useState<number>(0);
  const [isPersisted, setIsPersisted] = useState<boolean>(false);
  const [editRevision, setEditRevision] = useState<number>(0);
  const autoSaveTimerRef = useRef<number | null>(null);
  const autoSaveSeqRef = useRef<number>(0);
  const rpAutoSaveTimerRef = useRef<number | null>(null);
  const rpSavedResetTimerRef = useRef<number | null>(null);
  const latestCharacterRef = useRef<CharacterState | null>(null);
  latestCharacterRef.current = character;
  const savedCharactersRef = useRef<StoredCharacterRecord[]>(savedCharacters);
  savedCharactersRef.current = savedCharacters;
  const savedBaselineRef = useRef<CharacterState | null>(null);
  const editVersionRef = useRef<number>(0);
  const savedVersionRef = useRef<number>(0);
  const isPersistedRef = useRef<boolean>(false);
  const editRevisionRef = useRef<number>(0);
  const recentlySavedSigRef = useRef<Map<string, string>>(new Map());
  const lastAppliedRealtimeSigRef = useRef<Map<string, string>>(new Map());
  const vitalsWriteSeqRef = useRef<Record<string, number>>({});
  const vitalsInFlightRef = useRef<Record<string, number>>({});
  const campaignSyncHandleRef = useRef<CampaignSyncHandle | null>(null);

  const recordSavedSignature = useCallback((record: StoredCharacterRecord) => {
    if (!record.id || !record.updated_at) return;
    recentlySavedSigRef.current.set(record.id, record.updated_at);
    lastAppliedRealtimeSigRef.current.set(record.id, record.updated_at);
    markCharacterRealtimeEventSeen(record.id, record.updated_at);
  }, []);

  const setCleanCharacter = useCallback((next: CharacterState) => {
    const nextVer = editVersionRef.current + 1;
    editVersionRef.current = nextVer;
    savedVersionRef.current = nextVer;
    isPersistedRef.current = true;
    editRevisionRef.current = 0;
    savedBaselineRef.current = next;
    latestCharacterRef.current = next;
    setCharacter(next);
    setEditVersion(nextVer);
    setSavedVersion(nextVer);
    setIsPersisted(true);
    setEditRevision(0);
    setAutoSaveStatus('idle');
  }, []);

  const setDraftCharacter = useCallback((next: CharacterState) => {
    const nextVer = editVersionRef.current + 1;
    editVersionRef.current = nextVer;
    savedVersionRef.current = nextVer;
    isPersistedRef.current = false;
    editRevisionRef.current = 0;
    savedBaselineRef.current = null;
    latestCharacterRef.current = next;
    setCharacter(next);
    setEditVersion(nextVer);
    setSavedVersion(nextVer);
    setIsPersisted(false);
    setEditRevision(0);
    setAutoSaveStatus('idle');
  }, []);

  const patchOpenCharacterPreservingDirty = useCallback(
    (next: CharacterState, baselinePatch: Partial<CharacterState>) => {
      latestCharacterRef.current = next;
      setCharacter(next);
      if (savedBaselineRef.current && savedBaselineRef.current.id === next.id) {
        savedBaselineRef.current = { ...savedBaselineRef.current, ...baselinePatch };
      } else if (editVersionRef.current === savedVersionRef.current) {
        savedBaselineRef.current = next;
      }
    },
    []
  );
  const [concentrationPrompt, setConcentrationPrompt] =
    useState<ConcentrationPromptState | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [storageMode, setStorageMode] = useState<StorageBackendMode>(getStorageMode());
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [campaignError, setCampaignError] = useState<string | null>(null);

  const userCharacterCampaignIds = useMemo(
    () => getUserCharacterCampaignIds(savedCharacters, currentUsername),
    [savedCharacters, currentUsername]
  );

  const visibleCampaigns = useMemo(
    () =>
      campaigns.filter((c) =>
        isCampaignMember(c, currentUsername, userCharacterCampaignIds)
      ),
    [campaigns, currentUsername, userCharacterCampaignIds]
  );
  const visibleCampaignsRef = useRef<CampaignRecord[]>(visibleCampaigns);
  visibleCampaignsRef.current = visibleCampaigns;

  const activeCampaign = useMemo(
    () => visibleCampaigns.find((c) => c.id === activeCampaignId) ?? null,
    [visibleCampaigns, activeCampaignId]
  );

  // Guard activeCampaignId: if user switches usernames or loses membership, return to Hub
  useEffect(() => {
    if (!activeCampaignId) return;
    if (!visibleCampaigns.some((c) => c.id === activeCampaignId)) {
      setActiveCampaignId(null);
      setCampaignSubTab('roster');
    }
  }, [activeCampaignId, visibleCampaigns]);

  const standaloneCharacters = useMemo(
    () => savedCharacters.filter((r) => isVisibleStandaloneCharacter(r, currentUsername)),
    [savedCharacters, currentUsername]
  );

  const activeCharacterCampaign = useMemo(() => {
    if (!character?.campaignId) return null;
    return visibleCampaigns.find((c) => c.id === character.campaignId) ?? null;
  }, [character?.campaignId, visibleCampaigns]);

  const isReadOnlySheet = useMemo(() => {
    if (!character) return false;
    return !canEditCharacter(character, activeCharacterCampaign, currentUsername);
  }, [activeCharacterCampaign, character, currentUsername]);

  const isReadOnlyRef = useRef<boolean>(false);
  isReadOnlyRef.current = isReadOnlySheet;

  const canManageActiveCharacter = useMemo(() => {
    if (!character) return false;
    return canManageCharacterEditors(character, activeCharacterCampaign, currentUsername);
  }, [activeCharacterCampaign, character, currentUsername]);

  const isActiveCharacterOwner = useMemo(() => {
    if (!character) return false;
    return isCharacterOwner(character, currentUsername);
  }, [character, currentUsername]);

  const incomingTransfers = useMemo(
    () => savedCharacters.filter((rec) => isPendingTransferRecipient(rec, currentUsername)),
    [savedCharacters, currentUsername]
  );

  const activeCampaignIdRef = useRef<string | null>(activeCampaignId);
  activeCampaignIdRef.current = activeCampaignId;

  const isActiveSheetShared = useMemo(() => {
    if (!character) return false;
    return isEditingViaCharacterShare(character, activeCharacterCampaign, currentUsername);
  }, [activeCharacterCampaign, character, currentUsername]);

  const activeCampaignRosterPlayers = useMemo(() => {
    const campId =
      viewMode === 'campaigns' && activeCampaign
        ? activeCampaign.id
        : character?.campaignId ?? null;
    if (!campId) return [];
    const targetCamp =
      (activeCampaign && activeCampaign.id === campId ? activeCampaign : null) ??
      campaigns.find((c) => c.id === campId) ??
      null;
    if (targetCamp) {
      return collectCampaignMembers(targetCamp, savedCharacters).map((m) => m.username);
    }
    const seen = new Set<string>();
    const players: string[] = [];
    const addUser = (raw: string) => {
      const u = raw.trim();
      if (!u) return;
      const lower = u.toLowerCase();
      if (seen.has(lower)) return;
      seen.add(lower);
      players.push(u);
    };
    for (const rec of savedCharacters) {
      if (rec.campaign_id !== campId) continue;
      addUser(rec.username ?? rec.data.ownerUsername ?? '');
      for (const ed of rec.editor_usernames ?? []) addUser(ed);
    }
    return players.sort((a, b) => a.localeCompare(b));
  }, [viewMode, activeCampaign, character?.campaignId, campaigns, savedCharacters]);

  const hasUnsavedChanges = useMemo(() => {
    if (isReadOnlySheet) return false;
    if (!character) return false;
    return editVersion !== savedVersion;
  }, [character, editVersion, savedVersion, isReadOnlySheet]);

  const showingSheet =
    viewMode === 'standalone' ||
    (viewMode === 'campaigns' && activeCampaign !== null && campaignSubTab === 'sheet');

  const { theme, toggleTheme } = useTheme();
  const handleChangeSheetMode = useCallback((nextMode: SheetMode) => {
    setSheetMode(nextMode);
    try {
      window.localStorage.setItem(SHEET_MODE_STORAGE_KEY, nextMode);
    } catch {
      // ignore
    }
  }, []);

  const handleChangePlayModeTab = useCallback((nextTab: PlayModeTab) => {
    urlSyncModeRef.current = 'replace';
    setPlayModeTab(nextTab);
  }, []);

  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
      if (rpAutoSaveTimerRef.current !== null) {
        window.clearTimeout(rpAutoSaveTimerRef.current);
      }
      if (rpSavedResetTimerRef.current !== null) {
        window.clearTimeout(rpSavedResetTimerRef.current);
      }
    };
  }, []);

  // Warn before closing or refreshing the browser tab when unsaved changes exist
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  const statusTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current !== null) {
        window.clearTimeout(statusTimerRef.current);
        statusTimerRef.current = null;
      }
    };
  }, []);

  const flashStatus = useCallback((msg: string, durationMs = 3500) => {
    if (statusTimerRef.current !== null) {
      window.clearTimeout(statusTimerRef.current);
      statusTimerRef.current = null;
    }
    setStatusMessage(msg);
    statusTimerRef.current = window.setTimeout(() => {
      statusTimerRef.current = null;
      setStatusMessage((prev) => (prev === msg ? null : prev));
    }, durationMs);
  }, []);

  const cancelPendingRpAutoSave = useCallback(() => {
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    autoSaveSeqRef.current += 1;
    if (rpAutoSaveTimerRef.current !== null) {
      window.clearTimeout(rpAutoSaveTimerRef.current);
      rpAutoSaveTimerRef.current = null;
    }
    if (rpSavedResetTimerRef.current !== null) {
      window.clearTimeout(rpSavedResetTimerRef.current);
      rpSavedResetTimerRef.current = null;
    }
    setAutoSaveStatus('idle');
  }, []);

  const handleToggleAutoSave = useCallback(() => {
    setAutoSaveEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(AUTO_SAVE_STORAGE_KEY, String(next));
      } catch {
        // ignore
      }
      if (!next) {
        if (autoSaveTimerRef.current !== null) {
          window.clearTimeout(autoSaveTimerRef.current);
          autoSaveTimerRef.current = null;
        }
        autoSaveSeqRef.current += 1;
        setAutoSaveStatus('idle');
      }
      return next;
    });
  }, []);

  const discardUnsavedChanges = useCallback(() => {
    cancelPendingRpAutoSave();
    const baseline = savedBaselineRef.current;
    if (baseline) {
      const restored = normalizeCharacterState(baseline, latestCharacterRef.current?.id);
      setCleanCharacter(restored);
    } else if (latestCharacterRef.current) {
      const curVer = editVersionRef.current;
      savedVersionRef.current = curVer;
      editRevisionRef.current = 0;
      setSavedVersion(curVer);
      setEditRevision(0);
    }
    setConcentrationPrompt(null);
  }, [cancelPendingRpAutoSave, setCleanCharacter]);

  const detachPrunedCampaignsInMemory = useCallback(
    (prunedIds: string[]) => {
      if (prunedIds.length === 0) return;
      const prunedSet = new Set(prunedIds);
      setSavedCharacters((prev) =>
        prev.map((rec) =>
          rec.campaign_id && prunedSet.has(rec.campaign_id)
            ? { ...rec, campaign_id: null, data: { ...rec.data, campaignId: null } }
            : rec
        )
      );
      const currentChar = latestCharacterRef.current;
      if (currentChar && currentChar.campaignId && prunedSet.has(currentChar.campaignId)) {
        const detached = { ...currentChar, campaignId: null };
        patchOpenCharacterPreservingDirty(detached, { campaignId: null });
      }
      setActiveCampaignId((prev) => (prev && prunedSet.has(prev) ? null : prev));
    },
    [patchOpenCharacterPreservingDirty]
  );

  const compendiumMountedRef = useRef(true);
  useEffect(() => {
    compendiumMountedRef.current = true;
    return () => {
      compendiumMountedRef.current = false;
    };
  }, []);

  const triggerCompendiumLoad = useCallback(async (): Promise<CompendiumData | null> => {
    const snap = getCompendiumSnapshot();
    if (snap.data) {
      setCompendium(snap.data);
      setCompendiumStatus('ready');
      setLoadError(null);
      return snap.data;
    }
    setCompendiumStatus('loading');
    setLoadError(null);
    try {
      const data = await loadCompendiumData();
      if (!compendiumMountedRef.current) return data;
      setNormalizerSpellLevelLookup(new Map(data.spells.map((sp) => [sp.id, sp.level])));
      setCompendium(data);
      setCompendiumStatus('ready');
      setLoadError(null);
      return data;
    } catch (err) {
      if (compendiumMountedRef.current) {
        setCompendiumStatus('error');
        setLoadError(err instanceof Error ? err.message : 'Failed to load compendium data.');
      }
      return null;
    }
  }, []);

  // Sync React state with the singleton compendium loader (handles StrictMode & concurrent callers cleanly)
  useEffect(() => {
    const syncSnapshot = () => {
      const snap = getCompendiumSnapshot();
      setCompendiumStatus(snap.status);
      setLoadError(snap.error);
      if (snap.data) {
        setNormalizerSpellLevelLookup(new Map(snap.data.spells.map((sp) => [sp.id, sp.level])));
        setCompendium(snap.data);
      }
    };
    syncSnapshot();
    return subscribeToCompendiumLoad(syncSnapshot);
  }, []);

  // 1. Background Compendium Preload (non-blocking: starts after initial paint via requestIdleCallback fallback)
  useEffect(() => {
    let idleHandle: number | null = null;
    let timeoutHandle: number | null = null;

    const start = () => {
      void triggerCompendiumLoad();
    };

    const winWithIdle = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof winWithIdle.requestIdleCallback === 'function') {
      idleHandle = winWithIdle.requestIdleCallback(start, { timeout: 250 });
    } else {
      timeoutHandle = window.setTimeout(start, 0);
    }

    return () => {
      if (idleHandle !== null && typeof winWithIdle.cancelIdleCallback === 'function') {
        winWithIdle.cancelIdleCallback(idleHandle);
      }
      if (timeoutHandle !== null) {
        window.clearTimeout(timeoutHandle);
      }
    };
  }, [triggerCompendiumLoad]);

  const applyResolvedRoute = useCallback(
    (
      route: AppRoute,
      records: StoredCharacterRecord[],
      userCampaigns: CampaignRecord[],
      source: 'boot' | 'popstate'
    ) => {
      if (route.view === 'home') {
        urlSyncModeRef.current = 'skip';
        setRouteNotFound(null);
        setPendingJoinCode(null);
        setViewMode('campaigns');
        setActiveCampaignId(null);
        setCampaignSubTab('roster');
        return;
      }

      if (route.view === 'not-found') {
        urlSyncModeRef.current = 'skip';
        setPendingJoinCode(null);
        setRouteNotFound({ kind: 'page', pathname: route.pathname });
        return;
      }

      if (route.view === 'join') {
        const normalizedCode = route.code.trim().toUpperCase();
        const existingCamp = userCampaigns.find(
          (c) => c.join_code.trim().toUpperCase() === normalizedCode
        );
        if (existingCamp) {
          urlSyncModeRef.current = 'replace';
          setRouteNotFound(null);
          setPendingJoinCode(null);
          setViewMode('campaigns');
          setActiveCampaignId(existingCamp.id);
          setCampaignSubTab('roster');
          void triggerCompendiumLoad();
        } else {
          urlSyncModeRef.current = 'skip';
          setRouteNotFound(null);
          setViewMode('campaigns');
          setActiveCampaignId(null);
          setCampaignSubTab('roster');
          setPendingJoinCode(normalizedCode);
        }
        return;
      }

      if (route.view === 'campaign') {
        const camp = userCampaigns.find((c) => c.id === route.campaignId);
        if (camp) {
          urlSyncModeRef.current = 'skip';
          setRouteNotFound(null);
          setPendingJoinCode(null);
          setViewMode('campaigns');
          setActiveCampaignId(camp.id);
          setCampaignSubTab(
            route.section === 'initiative'
              ? 'initiative'
              : route.section === 'hub'
                ? 'shared'
                : 'roster'
          );
          void triggerCompendiumLoad();
        } else {
          urlSyncModeRef.current = 'skip';
          setPendingJoinCode(null);
          setRouteNotFound({
            kind: 'campaign',
            id: route.campaignId,
            pathname: buildPath(route),
          });
        }
        return;
      }

      if (route.view === 'campaign-character') {
        const camp = userCampaigns.find((c) => c.id === route.campaignId);
        if (!camp) {
          urlSyncModeRef.current = 'skip';
          setPendingJoinCode(null);
          setRouteNotFound({
            kind: 'campaign',
            id: route.campaignId,
            pathname: buildPath(route),
          });
          return;
        }
        const rec = records.find(
          (r) => r.id === route.characterId && r.campaign_id === camp.id
        );
        const inMemoryMatch =
          !rec &&
          source === 'popstate' &&
          latestCharacterRef.current !== null &&
          latestCharacterRef.current.id === route.characterId &&
          latestCharacterRef.current.campaignId === camp.id;
        if (rec || inMemoryMatch) {
          const normalizedTab = route.mode === 'play' ? normalizePlayModeTab(route.tab) : 'all';
          const needsTabNormalize =
            route.mode === 'play' && Boolean(route.tab) && normalizedTab !== route.tab;
          urlSyncModeRef.current = needsTabNormalize ? 'replace' : 'skip';
          setRouteNotFound(null);
          setPendingJoinCode(null);
          setViewMode('campaigns');
          setActiveCampaignId(camp.id);
          setCampaignSubTab('sheet');
          if (rec) setCleanCharacter(rec.data);
          setSheetMode(route.mode);
          setPlayModeTab(normalizedTab);
          void triggerCompendiumLoad();
        } else {
          urlSyncModeRef.current = 'skip';
          setPendingJoinCode(null);
          setRouteNotFound({
            kind: 'character',
            id: route.characterId,
            pathname: buildPath(route),
          });
        }
        return;
      }

      // route.view === 'character'
      const rec = records.find((r) => r.id === route.characterId);
      if (rec && rec.campaign_id) {
        const camp = userCampaigns.find((c) => c.id === rec.campaign_id);
        if (camp) {
          urlSyncModeRef.current = 'replace';
          setRouteNotFound(null);
          setPendingJoinCode(null);
          setViewMode('campaigns');
          setActiveCampaignId(camp.id);
          setCampaignSubTab('sheet');
          setCleanCharacter(rec.data);
          setSheetMode(route.mode);
          setPlayModeTab(route.mode === 'play' ? normalizePlayModeTab(route.tab) : 'all');
          void triggerCompendiumLoad();
          return;
        }
        urlSyncModeRef.current = 'skip';
        setPendingJoinCode(null);
        setRouteNotFound({
          kind: 'character',
          id: route.characterId,
          pathname: buildPath(route),
        });
        return;
      }

      const inMemoryStandaloneMatch =
        !rec &&
        source === 'popstate' &&
        latestCharacterRef.current !== null &&
        latestCharacterRef.current.id === route.characterId &&
        !latestCharacterRef.current.campaignId;

      if (rec || inMemoryStandaloneMatch) {
        const normalizedTab = route.mode === 'play' ? normalizePlayModeTab(route.tab) : 'all';
        const needsTabNormalize =
          route.mode === 'play' && Boolean(route.tab) && normalizedTab !== route.tab;
        urlSyncModeRef.current = needsTabNormalize ? 'replace' : 'skip';
        setRouteNotFound(null);
        setPendingJoinCode(null);
        setViewMode('standalone');
        setActiveCampaignId(null);
        if (rec) setCleanCharacter(rec.data);
        setSheetMode(route.mode);
        setPlayModeTab(normalizedTab);
        void triggerCompendiumLoad();
      } else {
        urlSyncModeRef.current = 'skip';
        setPendingJoinCode(null);
        setRouteNotFound({
          kind: 'character',
          id: route.characterId,
          pathname: buildPath(route),
        });
      }
    },
    [setCleanCharacter, triggerCompendiumLoad]
  );

  // 2. Immediate Persistence Boot (renders CampaignHub and saved lists on first paint without awaiting compendium)
  useEffect(() => {
    let cancelled = false;

    async function bootPersistence() {
      const bootUser = getStoredUsername();
      const initialRoute = initialRouteRef.current;
      if (
        initialRoute.view === 'character' ||
        initialRoute.view === 'campaign' ||
        initialRoute.view === 'campaign-character'
      ) {
        void triggerCompendiumLoad();
      }

      try {
        const res = await listCharacters(bootUser);
        if (cancelled) return;
        setSavedCharacters(res.records);
        setStorageMode(res.backend);
        if (res.warning) flashStatus(res.warning);

        const visibleStandalone = res.records.filter((r) =>
          isVisibleStandaloneCharacter(r, bootUser)
        );
        if (visibleStandalone.length > 0) {
          const firstStandalone = visibleStandalone[0];
          setCleanCharacter(firstStandalone.data);
          if (!readStoredSheetMode()) setSheetMode('play');
        } else {
          const starter = {
            ...createDefaultCharacter(getCompendiumSnapshot().data, '2024'),
            ownerUsername: bootUser,
            editorUsernames: [],
          };
          setDraftCharacter(starter);
          if (!readStoredSheetMode()) setSheetMode('edit');
        }

        const userCampIds = getUserCharacterCampaignIds(res.records, bootUser);
        const campRes = await listUserCampaigns(bootUser, userCampIds);
        if (!cancelled) {
          setCampaigns(campRes.campaigns);
          if (campRes.prunedCampaignIds.length > 0) {
            detachPrunedCampaignsInMemory(campRes.prunedCampaignIds);
          }
          if (campRes.warning) flashStatus(campRes.warning, 6000);

          const visibleBootCampaigns = campRes.campaigns.filter((c) =>
            isCampaignMember(c, bootUser, userCampIds)
          );
          if (initialRoute.view !== 'home') {
            applyResolvedRoute(initialRoute, res.records, visibleBootCampaigns, 'boot');
          } else {
            urlSyncModeRef.current = 'skip';
          }
          setPersistenceLoaded(true);
        }
      } catch (err) {
        if (!cancelled) {
          const starter = {
            ...createDefaultCharacter(getCompendiumSnapshot().data, '2024'),
            ownerUsername: bootUser,
            editorUsernames: [],
          };
          setDraftCharacter(starter);
          if (initialRoute.view !== 'home') {
            applyResolvedRoute(initialRoute, [], [], 'boot');
          } else {
            urlSyncModeRef.current = 'skip';
          }
          setPersistenceLoaded(true);
          flashStatus(
            `Persistence warning: ${err instanceof Error ? err.message : 'could not load saved data'}. Working locally.`,
            7000
          );
        }
      }
    }

    void bootPersistence();
    return () => {
      cancelled = true;
    };
  }, [
    flashStatus,
    detachPrunedCampaignsInMemory,
    setCleanCharacter,
    setDraftCharacter,
    applyResolvedRoute,
    triggerCompendiumLoad,
  ]);

  // Browser Back / Forward navigation sync
  useEffect(() => {
    const handlePopState = () => {
      const nextRoute = parseRoute(window.location.pathname, window.location.search);
      applyResolvedRoute(
        nextRoute,
        savedCharactersRef.current,
        visibleCampaignsRef.current,
        'popstate'
      );
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [applyResolvedRoute]);

  const broadcastSavedVitals = useCallback((record: StoredCharacterRecord) => {
    if (!record.campaign_id) return;
    const handle = campaignSyncHandleRef.current;
    if (!handle) return;
    void handle.broadcastVitals({
      characterId: record.id,
      currentHp: record.data.currentHp,
      tempHp: record.data.tempHp,
      deathSaves: {
        successes: record.data.deathSaves.successes,
        failures: record.data.deathSaves.failures,
      },
      concentratingSpell: record.data.concentratingSpell,
      updatedAt: record.updated_at,
    });
  }, []);

  const companionVitalsInFlightRef = useRef<Record<string, number>>({});

  const applyIncomingCompanionVitalsBroadcast = useCallback(
    (payload: CompanionVitalsBroadcastPayload) => {
      // Skip stale echoes while a local vitals write for this companion is in flight
      if ((companionVitalsInFlightRef.current[payload.companionId] ?? 0) > 0) return;

      setCampaigns((prev) =>
        prev.map((camp) => {
          if (camp.id !== payload.campaignId) return camp;
          const existing = camp.shared_data.companions;
          if (!existing || !existing.some((comp) => comp.id === payload.companionId)) return camp;
          return {
            ...camp,
            updated_at: payload.updatedAt,
            shared_data: {
              ...camp.shared_data,
              companions: existing.map((comp) =>
                comp.id === payload.companionId
                  ? {
                      ...comp,
                      currentHp: Math.max(0, Math.min(comp.maxHp, payload.currentHp)),
                      tempHp: Math.max(0, payload.tempHp),
                    }
                  : comp
              ),
            },
          };
        })
      );
    },
    []
  );

  const applyIncomingVitalsBroadcast = useCallback((payload: VitalsBroadcastPayload) => {
    // Skip stale echoes while a local vitals write for this character is in flight
    if ((vitalsInFlightRef.current[payload.characterId] ?? 0) > 0) return;

    const vitalsPatch: Partial<CharacterState> = {
      currentHp: payload.currentHp,
      tempHp: payload.tempHp,
      deathSaves: {
        successes: payload.deathSaves.successes,
        failures: payload.deathSaves.failures,
      },
      concentratingSpell: payload.concentratingSpell,
    };

    const prevRecords = savedCharactersRef.current;
    if (prevRecords.some((r) => r.id === payload.characterId)) {
      const updated = prevRecords.map((r) =>
        r.id === payload.characterId
          ? {
              ...r,
              updated_at: payload.updatedAt,
              data: {
                ...r.data,
                ...vitalsPatch,
              },
            }
          : r
      );
      savedCharactersRef.current = updated;
      setSavedCharacters(updated);
    }

    const openChar = latestCharacterRef.current;
    if (openChar && openChar.id === payload.characterId) {
      const merged: CharacterState = {
        ...openChar,
        ...vitalsPatch,
      };
      patchOpenCharacterPreservingDirty(merged, vitalsPatch);

      if (
        (payload.currentHp !== null && payload.currentHp <= 0) ||
        !payload.concentratingSpell
      ) {
        setConcentrationPrompt(null);
      }
    }
  }, [patchOpenCharacterPreservingDirty]);

  const applyIncomingRealtimeCharacter = useCallback(
    (rec: StoredCharacterRecord, requireRelevance = false) => {
      // Skip our own in-flight vitals save echo so rapid local clicks are never clobbered
      if ((vitalsInFlightRef.current[rec.id] ?? 0) > 0) return;

      // Drop duplicate / post-save Postgres WAL echoes already applied by `(id, updated_at)`
      if (
        rec.updated_at &&
        (recentlySavedSigRef.current.get(rec.id) === rec.updated_at ||
          lastAppliedRealtimeSigRef.current.get(rec.id) === rec.updated_at)
      ) {
        return;
      }
      if (rec.updated_at) {
        lastAppliedRealtimeSigRef.current.set(rec.id, rec.updated_at);
      }

      const prevRecords = savedCharactersRef.current;
      const exists = prevRecords.some((r) => r.id === rec.id);
      const liveCampId = activeCampaignIdRef.current ?? latestCharacterRef.current?.campaignId ?? null;
      const relevant =
        !requireRelevance ||
        isCharacterOwner(rec, currentUsername) ||
        isCharacterEditor(rec, currentUsername) ||
        isPendingTransferRecipient(rec, currentUsername) ||
        (rec.campaign_id !== null && rec.campaign_id === liveCampId);

      if (exists) {
        const updated = prevRecords.map((r) => (r.id === rec.id ? rec : r));
        savedCharactersRef.current = updated;
        setSavedCharacters(updated);
      } else if (relevant) {
        const updated = [rec, ...prevRecords];
        savedCharactersRef.current = updated;
        setSavedCharacters(updated);
      }

      const openChar = latestCharacterRef.current;
      if (openChar && openChar.id === rec.id) {
        const isClean =
          isReadOnlyRef.current || editVersionRef.current === savedVersionRef.current;
        if (isClean) {
          setCleanCharacter(rec.data);
        } else {
          // Preserve other local unsaved builder edits while live-merging incoming combat vitals & metadata
          const livePatch: Partial<CharacterState> = {
            currentHp: rec.data.currentHp,
            tempHp: rec.data.tempHp,
            deathSaves: { ...rec.data.deathSaves },
            concentratingSpell: rec.data.concentratingSpell,
            ownerUsername: rec.data.ownerUsername,
            editorUsernames: rec.editor_usernames,
            pendingTransfer: rec.data.pendingTransfer ?? null,
          };
          const merged: CharacterState = {
            ...openChar,
            ...livePatch,
          };
          patchOpenCharacterPreservingDirty(merged, livePatch);
        }
        if (
          (rec.data.currentHp !== null && rec.data.currentHp <= 0) ||
          !rec.data.concentratingSpell
        ) {
          setConcentrationPrompt(null);
        }
      }
    },
    [currentUsername, setCleanCharacter, patchOpenCharacterPreservingDirty]
  );

  // U4: Subscribe to Supabase Realtime UPDATE/DELETE on the active (or open-character's) campaign
  const liveCampaignIdForChars = activeCampaignId || character?.campaignId || null;
  const sourcesSaveSeqRef = useRef(0);
  const sourcesInFlightRef = useRef<{
    campaignId: string;
    count: number;
    rollbackSources: string[] | null;
  } | null>(null);

  useEffect(() => {
    if (!liveCampaignIdForChars) return;
    const unsubCampaign = subscribeToCampaign(
      liveCampaignIdForChars,
      (updated) => {
        setCampaigns((prev) =>
          prev.map((c) => {
            if (c.id !== updated.id) return c;
            let nextCamp = updated;
            const inFlight = sourcesInFlightRef.current;
            if (inFlight && inFlight.campaignId === updated.id && inFlight.count > 0) {
              // Preserve newer optimistic allowed_sources while a local write is still in flight
              nextCamp = { ...nextCamp, allowed_sources: c.allowed_sources };
            }
            // Preserve newer optimistic companion HP/Temp HP while a local write is still in flight
            const localCompanions = c.shared_data.companions ?? [];
            const incomingCompanions = nextCamp.shared_data.companions;
            if (incomingCompanions && localCompanions.length > 0) {
              const inFlightMap = companionVitalsInFlightRef.current;
              const hasInFlightCompanion = incomingCompanions.some(
                (comp) => (inFlightMap[comp.id] ?? 0) > 0
              );
              if (hasInFlightCompanion) {
                const localById = new Map(localCompanions.map((comp) => [comp.id, comp]));
                nextCamp = {
                  ...nextCamp,
                  shared_data: {
                    ...nextCamp.shared_data,
                    companions: incomingCompanions.map((comp) => {
                      if ((inFlightMap[comp.id] ?? 0) <= 0) return comp;
                      const localComp = localById.get(comp.id);
                      if (!localComp) return comp;
                      return {
                        ...comp,
                        currentHp: localComp.currentHp,
                        tempHp: localComp.tempHp,
                      };
                    }),
                  },
                };
              }
            }
            return nextCamp;
          })
        );
      },
      currentUsername,
      (deletedId) => {
        setCampaigns((prev) => prev.filter((c) => c.id !== deletedId));
        detachPrunedCampaignsInMemory([deletedId]);
        flashStatus('This campaign was deleted by the DM. Linked characters moved to Standalone.', 6500);
      }
    );

    return () => {
      unsubCampaign();
    };
  }, [liveCampaignIdForChars, currentUsername, detachPrunedCampaignsInMemory, flashStatus]);

  // Subscribe to unified `campaign-sync-${liveCampaignId}` Realtime channel (Postgres Changes + Broadcast)
  // whenever viewing a campaign OR viewing a character that belongs to a campaign (`character.campaignId`).
  useEffect(() => {
    if (!liveCampaignIdForChars) {
      campaignSyncHandleRef.current = null;
      return;
    }
    const syncHandle = subscribeToCampaignSync(liveCampaignIdForChars, {
      onUpsert: (rec) => {
        applyIncomingRealtimeCharacter(rec, false);
      },
      onDelete: (deletedCharId) => {
        const nextRecords = savedCharactersRef.current.filter((r) => r.id !== deletedCharId);
        savedCharactersRef.current = nextRecords;
        setSavedCharacters(nextRecords);
        const openChar = latestCharacterRef.current;
        if (openChar && openChar.id === deletedCharId) {
          setCampaignSubTab('roster');
          flashStatus(`"${openChar.name}" was deleted remotely.`, 6000);
        }
      },
      onVitalsBroadcast: (payload) => {
        applyIncomingVitalsBroadcast(payload);
      },
      onCompanionVitalsBroadcast: (payload) => {
        applyIncomingCompanionVitalsBroadcast(payload);
      },
    });
    campaignSyncHandleRef.current = syncHandle;

    return () => {
      if (campaignSyncHandleRef.current === syncHandle) {
        campaignSyncHandleRef.current = null;
      }
      syncHandle.unsubscribe();
    };
  }, [
    liveCampaignIdForChars,
    applyIncomingRealtimeCharacter,
    applyIncomingVitalsBroadcast,
    applyIncomingCompanionVitalsBroadcast,
    flashStatus,
  ]);

  // Global Realtime subscription for incoming, cancelled, accepted, and denied character transfers
  useEffect(() => {
    if (!currentUsername) return;
    const unsubUserChars = subscribeToUserCharacters(currentUsername, {
      onUpsert: (rec) => {
        applyIncomingRealtimeCharacter(rec, true);
      },
      onDelete: (deletedId) => {
        const nextRecords = savedCharactersRef.current.filter((r) => r.id !== deletedId);
        savedCharactersRef.current = nextRecords;
        setSavedCharacters(nextRecords);
      },
    });

    return () => {
      unsubUserChars();
    };
  }, [currentUsername, applyIncomingRealtimeCharacter]);

  // Reactive Realtime connection state indicator (silent when healthy or local-only)
  useEffect(() => {
    return subscribeToRealtimeConnectionState(setRealtimeConnectionState);
  }, []);

  // Mobile Sleep-Wake, bfcache & Network Recovery Lifecycle:
  // Re-establishes frozen sockets and performs a silent catch-up refresh without ever clobbering unsaved local edits.
  const lastHiddenAtRef = useRef<number | null>(null);
  const lastWakeupRecoveryAtRef = useRef<number>(0);
  const wakeupInFlightRef = useRef<boolean>(false);

  useEffect(() => {
    const SLEEP_THRESHOLD_MS = 10_000;
    const WAKEUP_DEBOUNCE_MS = 2_000;
    let disposed = false;

    const runWakeupRecovery = async () => {
      if (disposed || !isSupabaseConfigured) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const now = Date.now();
      if (wakeupInFlightRef.current || now - lastWakeupRecoveryAtRef.current < WAKEUP_DEBOUNCE_MS) {
        return;
      }
      wakeupInFlightRef.current = true;
      lastWakeupRecoveryAtRef.current = now;

      try {
        // 1. Cleanly tear down stale sockets and re-establish active Realtime channels
        forceReconnectRealtime({ forceAll: true });

        // 2. Silent catch-up fetch for the open character & active campaign (in parallel)
        const openChar = latestCharacterRef.current;
        const liveCampId = activeCampaignIdRef.current ?? openChar?.campaignId ?? null;
        const activeUser = currentUsernameRef.current;

        const charPromise = openChar
          ? fetchCharacterById(openChar.id).catch(() => null)
          : Promise.resolve(null);
        const campPromise = liveCampId
          ? fetchCampaignByIdWithStatus(liveCampId, activeUser).catch(() => null)
          : Promise.resolve(null);

        const [charRes, campRes] = await Promise.all([charPromise, campPromise]);
        if (disposed) return;

        // 2a. Apply character catch-up ONLY if clean & strictly newer; otherwise flush pending local edits
        if (openChar && charRes && charRes.backend === 'supabase') {
          if (charRes.record) {
            const incoming = charRes.record;
            const currentOpen = latestCharacterRef.current;
            const isSameOpen = Boolean(currentOpen && currentOpen.id === incoming.id);
            const hasUnsavedLocalEdits =
              isSameOpen &&
              !isReadOnlyRef.current &&
              editVersionRef.current !== savedVersionRef.current;
            const cachedRec = savedCharactersRef.current.find((r) => r.id === incoming.id);
            const lastKnownUpdatedAt =
              lastAppliedRealtimeSigRef.current.get(incoming.id) ??
              recentlySavedSigRef.current.get(incoming.id) ??
              cachedRec?.updated_at ??
              null;

            const decision = shouldApplyWakeupCharacterRefresh({
              remoteUpdatedAt: incoming.updated_at,
              lastAppliedUpdatedAt: lastKnownUpdatedAt,
              hasUnsavedLocalEdits,
            });

            if (decision === 'apply') {
              markCharacterRealtimeEventSeen(incoming.id, incoming.updated_at);
              lastAppliedRealtimeSigRef.current.set(incoming.id, incoming.updated_at);
              const nextList = [
                incoming,
                ...savedCharactersRef.current.filter((r) => r.id !== incoming.id),
              ];
              savedCharactersRef.current = nextList;
              setSavedCharacters(nextList);
              if (isSameOpen) {
                setCleanCharacter(incoming.data);
                if (
                  (incoming.data.currentHp !== null && incoming.data.currentHp <= 0) ||
                  !incoming.data.concentratingSpell
                ) {
                  setConcentrationPrompt(null);
                }
              }
            } else if (decision === 'flush_local' && currentOpen) {
              // Retry flushing pending unsaved local edits without clobbering user work
              const flushVersion = editVersionRef.current;
              const saveRes = await saveCharacter(currentOpen, activeUser);
              if (!disposed && !saveRes.warning) {
                setStorageMode(saveRes.backend);
                recordSavedSignature(saveRes.record);
                const nextList = [
                  saveRes.record,
                  ...savedCharactersRef.current.filter((r) => r.id !== saveRes.record.id),
                ];
                savedCharactersRef.current = nextList;
                setSavedCharacters(nextList);
                if (
                  editVersionRef.current === flushVersion &&
                  latestCharacterRef.current?.id === saveRes.record.id
                ) {
                  savedVersionRef.current = flushVersion;
                  setSavedVersion(flushVersion);
                  savedBaselineRef.current = latestCharacterRef.current;
                  setAutoSaveStatus('saved');
                }
              }
            }
          }
        }

        // 2b. Apply campaign catch-up ONLY if strictly newer (preserving in-flight optimistic writes)
        if (liveCampId && campRes && campRes.backend === 'supabase') {
          if (campRes.deletedRemotely) {
            setCampaigns((prev) => prev.filter((c) => c.id !== liveCampId));
            detachPrunedCampaignsInMemory([liveCampId]);
          } else if (campRes.campaign) {
            const incomingCamp = campRes.campaign;
            const currentCamp = campaignsRef.current.find((c) => c.id === incomingCamp.id);
            if (!currentCamp || isRemoteTimestampNewer(incomingCamp.updated_at, currentCamp.updated_at)) {
              setCampaigns((prev) =>
                prev.map((c) => {
                  if (c.id !== incomingCamp.id) return c;
                  let nextCamp = incomingCamp;
                  const inFlight = sourcesInFlightRef.current;
                  if (inFlight && inFlight.campaignId === incomingCamp.id && inFlight.count > 0) {
                    nextCamp = { ...nextCamp, allowed_sources: c.allowed_sources };
                  }
                  const localCompanions = c.shared_data.companions ?? [];
                  const incomingCompanions = nextCamp.shared_data.companions;
                  if (incomingCompanions && localCompanions.length > 0) {
                    const inFlightMap = companionVitalsInFlightRef.current;
                    if (incomingCompanions.some((comp) => (inFlightMap[comp.id] ?? 0) > 0)) {
                      const localById = new Map(localCompanions.map((comp) => [comp.id, comp]));
                      nextCamp = {
                        ...nextCamp,
                        shared_data: {
                          ...nextCamp.shared_data,
                          companions: incomingCompanions.map((comp) => {
                            if ((inFlightMap[comp.id] ?? 0) <= 0) return comp;
                            const localComp = localById.get(comp.id);
                            return localComp
                              ? { ...comp, currentHp: localComp.currentHp, tempHp: localComp.tempHp }
                              : comp;
                          }),
                        },
                      };
                    }
                  }
                  return nextCamp;
                })
              );
            }
          }
        }
      } finally {
        wakeupInFlightRef.current = false;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        lastHiddenAtRef.current = Date.now();
        return;
      }
      if (document.visibilityState === 'visible') {
        const hiddenAt = lastHiddenAtRef.current;
        lastHiddenAtRef.current = null;
        if (hiddenAt !== null && Date.now() - hiddenAt >= SLEEP_THRESHOLD_MS) {
          void runWakeupRecovery();
        }
      }
    };

    const handleOnline = () => {
      setRealtimeBrowserOnline(true);
      void runWakeupRecovery();
    };

    const handleOffline = () => {
      setRealtimeBrowserOnline(false);
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setRealtimeBrowserOnline(typeof navigator === 'undefined' ? true : navigator.onLine);
        void runWakeupRecovery();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [setCleanCharacter, recordSavedSignature, detachPrunedCampaignsInMemory]);

  // Debounced Auto-Save Effect (1200ms) with Realtime echo loop protection & error handling
  useEffect(() => {
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }

    if (
      !autoSaveEnabled ||
      isReadOnlySheet ||
      !showingSheet ||
      !character ||
      editRevision === 0 ||
      editVersion === savedVersion
    ) {
      if (editVersion === savedVersion) {
        setAutoSaveStatus((prev) => (prev === 'error' ? 'idle' : prev));
      }
      return;
    }

    const scheduledCharId = character.id;
    const scheduledEditVersion = editVersionRef.current;

    autoSaveTimerRef.current = window.setTimeout(() => {
      autoSaveTimerRef.current = null;
      const latest = latestCharacterRef.current;
      if (
        isReadOnlyRef.current ||
        !latest ||
        latest.id !== scheduledCharId ||
        editRevisionRef.current === 0 ||
        editVersionRef.current === savedVersionRef.current
      ) {
        return;
      }

      const prevBaseline = savedBaselineRef.current;
      const seq = autoSaveSeqRef.current + 1;
      autoSaveSeqRef.current = seq;
      vitalsInFlightRef.current[scheduledCharId] =
        (vitalsInFlightRef.current[scheduledCharId] ?? 0) + 1;
      setAutoSaveStatus('saving');

      void (async () => {
        try {
          const res = await saveCharacter(latest, currentUsername);
          setStorageMode(res.backend);
          recordSavedSignature(res.record);

          // Drop stale completion if user switched characters, manually saved, or turned auto-save off
          if (autoSaveSeqRef.current !== seq || latestCharacterRef.current?.id !== scheduledCharId) {
            return;
          }

          if (res.warning) {
            // Keep character dirty so the user can retry manually
            console.error('[Session Zero] Auto-save failed:', res.warning);
            setAutoSaveStatus('error');
            flashStatus(res.warning, 6500);
            return;
          }

          const unchangedLive =
            editVersionRef.current === scheduledEditVersion &&
            latestCharacterRef.current?.id === res.record.id &&
            !res.detachedFromMissingCampaign;
          const recordForList: StoredCharacterRecord =
            unchangedLive && latestCharacterRef.current
              ? { ...res.record, data: latestCharacterRef.current }
              : res.record;
          const syncedRecords = [
            recordForList,
            ...savedCharactersRef.current.filter((r) => r.id !== res.record.id),
          ];
          savedCharactersRef.current = syncedRecords;
          setSavedCharacters(syncedRecords);

          if (res.detachedFromMissingCampaign && res.detachedCampaignId) {
            const deadId = res.detachedCampaignId;
            pruneLocalCampaignIds([deadId]);
            setCampaigns((prev) => prev.filter((c) => c.id !== deadId));
            detachPrunedCampaignsInMemory([deadId]);
          }

          if (editVersionRef.current === scheduledEditVersion) {
            savedVersionRef.current = scheduledEditVersion;
            setSavedVersion(scheduledEditVersion);
            savedBaselineRef.current =
              unchangedLive && latestCharacterRef.current
                ? latestCharacterRef.current
                : res.record.data;
            if (res.detachedFromMissingCampaign) {
              latestCharacterRef.current = res.record.data;
              setCharacter(res.record.data);
            }
          } else {
            savedBaselineRef.current = res.record.data;
          }
          if (!isPersistedRef.current) {
            urlSyncModeRef.current = 'replace';
            isPersistedRef.current = true;
            setIsPersisted(true);
          }
          setAutoSaveStatus('saved');
          if (!prevBaseline || haveCombatVitalsChanged(prevBaseline, res.record.data)) {
            broadcastSavedVitals(res.record);
          }

          if (res.notice) {
            flashStatus(res.notice, 6000);
          }
        } catch (err) {
          if (autoSaveSeqRef.current !== seq) return;
          console.error('[Session Zero] Auto-save failed:', err);
          setAutoSaveStatus('error');
          flashStatus(
            `Auto-save failed (${err instanceof Error ? err.message : 'unknown error'}). Click Save to retry.`,
            6500
          );
        } finally {
          vitalsInFlightRef.current[scheduledCharId] = Math.max(
            0,
            (vitalsInFlightRef.current[scheduledCharId] ?? 1) - 1
          );
        }
      })();
    }, 1200);

    return () => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [
    autoSaveEnabled,
    isReadOnlySheet,
    showingSheet,
    character?.id,
    editVersion,
    savedVersion,
    editRevision,
    currentUsername,
    recordSavedSignature,
    broadcastSavedVitals,
    detachPrunedCampaignsInMemory,
    flashStatus,
  ]);

  const mechanicalSheetCacheRef = useRef<{
    compendium: CompendiumData;
    state: CharacterState;
    sheet: CharacterSheet;
  } | null>(null);

  const sheet = useMemo(() => {
    if (!compendium || !character) return null;
    const cached = mechanicalSheetCacheRef.current;
    if (
      cached &&
      cached.compendium === compendium &&
      !haveMechanicalCharacterFieldsChanged(cached.state, character)
    ) {
      const nextSheet =
        cached.state === character ? cached.sheet : { ...cached.sheet, state: character };
      if (nextSheet !== cached.sheet) {
        copySheetChoiceSlotInput(cached.sheet, nextSheet);
      }
      mechanicalSheetCacheRef.current = {
        compendium,
        state: character,
        sheet: nextSheet,
      };
      return nextSheet;
    }
    const computed = computeCharacterSheetCore(character, compendium);
    mechanicalSheetCacheRef.current = {
      compendium,
      state: character,
      sheet: computed,
    };
    return computed;
  }, [compendium, character]);

  const updateCharacter = useCallback(
    (updater: (prev: CharacterState) => CharacterState) => {
      if (isReadOnlyRef.current) return;
      const cur = latestCharacterRef.current;
      if (!cur) return;
      const next = updater(cur);
      if (next === cur) return;

      const vitalsChanged = haveCombatVitalsChanged(cur, next);
      const existingSaved =
        vitalsChanged && next.campaignId
          ? savedCharactersRef.current.find((r) => r.id === next.id)
          : undefined;
      const wasClean =
        Boolean(existingSaved) && editVersionRef.current === savedVersionRef.current;

      const nextVer = editVersionRef.current + 1;
      const nextRev = editRevisionRef.current + 1;
      editVersionRef.current = nextVer;
      editRevisionRef.current = nextRev;
      latestCharacterRef.current = next;
      setCharacter(next);
      setEditVersion(nextVer);
      setEditRevision(nextRev);

      if (!vitalsChanged || !existingSaved) return;

      const vitalsPatch: Partial<CharacterState> = {
        currentHp: next.currentHp,
        tempHp: next.tempHp,
        deathSaves: { ...next.deathSaves },
        concentratingSpell: next.concentratingSpell,
      };
      // If the sheet had no other unsaved edits, persist the full state (e.g. rests + vitals).
      // Otherwise persist only the updated combat vitals on top of the last saved record so
      // unrelated in-progress builder edits are preserved without prematurely saving them.
      const stateToSave: CharacterState = wasClean
        ? next
        : {
            ...existingSaved.data,
            ...vitalsPatch,
          };

      if (wasClean) {
        savedVersionRef.current = nextVer;
        savedBaselineRef.current = next;
        setSavedVersion(nextVer);
      } else if (savedBaselineRef.current && savedBaselineRef.current.id === next.id) {
        savedBaselineRef.current = { ...savedBaselineRef.current, ...vitalsPatch };
      }

      const optimisticRec: StoredCharacterRecord = {
        ...existingSaved,
        data: stateToSave,
        updated_at: new Date().toISOString(),
      };
      const nextRecords = savedCharactersRef.current.map((r) =>
        r.id === next.id ? optimisticRec : r
      );
      savedCharactersRef.current = nextRecords;
      setSavedCharacters(nextRecords);

      const charId = next.id;
      const seq = (vitalsWriteSeqRef.current[charId] ?? 0) + 1;
      vitalsWriteSeqRef.current[charId] = seq;
      vitalsInFlightRef.current[charId] = (vitalsInFlightRef.current[charId] ?? 0) + 1;
      const saveEditVersion = nextVer;

      void (async () => {
        try {
          const res = await saveCharacter(stateToSave, currentUsername);
          setStorageMode(res.backend);
          recordSavedSignature(res.record);
          if (vitalsWriteSeqRef.current[charId] !== seq) return;

          const preserveLiveRef =
            wasClean &&
            editVersionRef.current === saveEditVersion &&
            latestCharacterRef.current?.id === res.record.id;
          const syncedRec: StoredCharacterRecord =
            preserveLiveRef && latestCharacterRef.current
              ? { ...res.record, data: latestCharacterRef.current }
              : res.record;
          const syncedRecords = savedCharactersRef.current.map((r) =>
            r.id === res.record.id ? syncedRec : r
          );
          savedCharactersRef.current = syncedRecords;
          setSavedCharacters(syncedRecords);

          if (latestCharacterRef.current?.id === res.record.id) {
            if (preserveLiveRef) {
              savedVersionRef.current = saveEditVersion;
              setSavedVersion(saveEditVersion);
              savedBaselineRef.current = latestCharacterRef.current;
            } else if (savedBaselineRef.current && savedBaselineRef.current.id === res.record.id) {
              savedBaselineRef.current = {
                ...savedBaselineRef.current,
                currentHp: res.record.data.currentHp,
                tempHp: res.record.data.tempHp,
                deathSaves: { ...res.record.data.deathSaves },
                concentratingSpell: res.record.data.concentratingSpell,
              };
            }
          }

          if (res.warning) {
            console.error('[Session Zero] Live vitals sync warning:', res.warning);
            flashStatus(res.warning, 6000);
          } else {
            broadcastSavedVitals(res.record);
          }
        } catch (err) {
          console.error('[Session Zero] Live vitals auto-save failed:', err);
          flashStatus(
            `Live HP sync failed (${err instanceof Error ? err.message : 'unknown error'}).`,
            6000
          );
        } finally {
          vitalsInFlightRef.current[charId] = Math.max(
            0,
            (vitalsInFlightRef.current[charId] ?? 1) - 1
          );
        }
      })();
    },
    [currentUsername, recordSavedSignature, broadcastSavedVitals, flashStatus]
  );

  const handleOpenLevelUp = useCallback(() => {
    if (isReadOnlyRef.current) return;
    if (!compendium) {
      void triggerCompendiumLoad();
    }
    setLevelUpModalOpen(true);
  }, [compendium, triggerCompendiumLoad]);

  const handleApplyLevelUp = useCallback(
    (nextCharacter: CharacterState) => {
      if (isReadOnlyRef.current) return;
      updateCharacter(() => nextCharacter);
      const nextTotal = nextCharacter.classes.reduce((sum, c) => sum + c.level, 0);
      flashStatus(`Leveled up "${nextCharacter.name}" to Level ${nextTotal}.`, 4500);
    },
    [updateCharacter, flashStatus]
  );

  const buildCampaignSourceSet = useCallback(
    (allowedSources: string[] | null | undefined): Set<string> | null => {
      const normalized = normalizeAllowedSources(allowedSources);
      return normalized ? new Set(normalized.map((s) => s.toUpperCase())) : null;
    },
    []
  );

  const pickDefaultSubOptionId = useCallback(
    (
      race: CompendiumData['races'][number] | null | undefined,
      ruleset: Ruleset,
      allowedSources: string[] | null
    ): string | null => {
      if (!race?.subOptions || race.subOptions.length === 0) return null;
      const sourceSet = buildCampaignSourceSet(allowedSources);
      const allowed = sourceSet
        ? race.subOptions.filter((s) => isSourceAllowed(s.source, sourceSet))
        : race.subOptions;
      const pool = allowed.length > 0 ? allowed : race.subOptions;
      const coreCode = ruleset === '2024' ? 'XPHB' : 'PHB';
      const preferred =
        pool.find((s) => s.source.toUpperCase() === coreCode) ??
        pool.find((s) => s.source.toUpperCase() === race.source.toUpperCase()) ??
        pool[0];
      return preferred?.id ?? null;
    },
    [buildCampaignSourceSet]
  );

  const handleChangeRuleset = useCallback(
    (nextRuleset: Ruleset) => {
      if (!compendium) return;
      const allowedSources = activeCharacterCampaign?.allowed_sources ?? null;
      const sourceSet = buildCampaignSourceSet(allowedSources);
      const isPermitted = (src?: string | null) =>
        sourceSet ? isSourceAllowed(src, sourceSet) : true;
      const coreCode = nextRuleset === '2024' ? 'XPHB' : 'PHB';

      updateCharacter((prev) => {
        if (prev.ruleset === nextRuleset) return prev;

        const allNextClasses = compendium.classes.filter((c) => c.edition === nextRuleset);
        const allowedNextClasses = allNextClasses.filter((c) => isPermitted(c.source));
        const nextClasses = allowedNextClasses.length > 0 ? allowedNextClasses : allNextClasses;
        const fallbackClass =
          nextClasses.find((c) => c.source.toUpperCase() === coreCode) ?? nextClasses[0];

        const usedMappedIds = new Set<string>();
        const mappedClasses: CharacterClassEntry[] = [];
        for (const entry of prev.classes) {
          const prevClass = compendium.classes.find((c) => c.id === entry.classId);
          const matched =
            nextClasses.find(
              (c) => prevClass && c.name.toLowerCase() === prevClass.name.toLowerCase()
            ) ??
            nextClasses.find((c) => !usedMappedIds.has(c.id) && c.source.toUpperCase() === coreCode) ??
            nextClasses.find((c) => !usedMappedIds.has(c.id)) ??
            fallbackClass;
          if (!matched || usedMappedIds.has(matched.id)) continue;
          usedMappedIds.add(matched.id);
          mappedClasses.push({
            classId: matched.id,
            subclassId: null,
            level: entry.level,
          });
        }

        const prevRace = prev.speciesId
          ? compendium.races.find((r) => r.id === prev.speciesId)
          : null;
        const allNextRaces = compendium.races.filter((r) => r.edition === nextRuleset);
        const allowedNextRaces = allNextRaces.filter((r) => isPermitted(r.source));
        const nextRaces = allowedNextRaces.length > 0 ? allowedNextRaces : allNextRaces;
        const matchedRace = prev.speciesId
          ? nextRaces.find(
              (r) =>
                prevRace &&
                (r.name.toLowerCase() === prevRace.name.toLowerCase() ||
                  r.baseRaceName.toLowerCase() === prevRace.baseRaceName.toLowerCase())
            ) ??
            nextRaces.find(
              (r) => r.baseRaceName.toLowerCase() === 'human' && r.source.toUpperCase() === coreCode
            ) ??
            nextRaces.find((r) => r.baseRaceName.toLowerCase() === 'human') ??
            nextRaces.find((r) => r.source.toUpperCase() === coreCode) ??
            nextRaces[0] ??
            null
          : null;

        const prevBg = prev.backgroundId
          ? compendium.backgrounds.find((b) => b.id === prev.backgroundId)
          : null;
        const allNextBgs = compendium.backgrounds.filter((b) => b.edition === nextRuleset);
        const allowedNextBgs = allNextBgs.filter((b) => isPermitted(b.source));
        const nextBgs = allowedNextBgs.length > 0 ? allowedNextBgs : allNextBgs;
        const matchedBg = prev.backgroundId
          ? nextBgs.find(
              (b) => prevBg && b.name.toLowerCase() === prevBg.name.toLowerCase()
            ) ??
            nextBgs.find((b) => b.source.toUpperCase() === coreCode) ??
            nextBgs[0] ??
            null
          : null;

        const bgAbilityBonus: BackgroundAbilityBonusChoice | undefined =
          nextRuleset === '2024' && matchedBg?.abilityOptions && matchedBg.abilityOptions.length >= 2
            ? {
                mode: '+2/+1',
                plusTwo: matchedBg.abilityOptions[0],
                plusOne: matchedBg.abilityOptions[1],
              }
            : undefined;

        // R4: Remap wizardSpellbook & copiedSpells to matching spells in the target edition (drop stale old-edition IDs)
        const nextEditionSpells = compendium.spells.filter(
          (sp) => sp.edition === nextRuleset && isPermitted(sp.source)
        );
        const remappedSpellbook: string[] = [];
        const remappedCopiedSpells: string[] = [];
        const seenSpellbookIds = new Set<string>();
        const remapOneSpellId = (oldId: string): string | null => {
          const oldSpell = compendium.spells.find((sp) => sp.id === oldId);
          if (!oldSpell) return null;
          const replacement =
            nextEditionSpells.find(
              (sp) => sp.name.toLowerCase() === oldSpell.name.toLowerCase()
            ) ??
            compendium.spells.find(
              (sp) =>
                sp.edition === nextRuleset &&
                sp.name.toLowerCase() === oldSpell.name.toLowerCase()
            );
          return replacement?.id ?? null;
        };
        for (const oldId of prev.wizardSpellbook ?? []) {
          const nextId = remapOneSpellId(oldId);
          if (nextId && !seenSpellbookIds.has(nextId)) {
            seenSpellbookIds.add(nextId);
            remappedSpellbook.push(nextId);
          }
        }
        for (const oldId of prev.copiedSpells ?? []) {
          const nextId = remapOneSpellId(oldId);
          if (nextId && !seenSpellbookIds.has(nextId)) {
            seenSpellbookIds.add(nextId);
            remappedCopiedSpells.push(nextId);
          }
        }

        return {
          ...prev,
          ruleset: nextRuleset,
          speciesId: matchedRace?.id ?? null,
          speciesSubOptionId: pickDefaultSubOptionId(matchedRace, nextRuleset, allowedSources),
          classes: mappedClasses.length > 0 ? mappedClasses : prev.classes,
          backgroundId: matchedBg?.id ?? null,
          wizardSpellbook: remappedSpellbook,
          copiedSpells: remappedCopiedSpells,
          choices: {
            selections: {},
            asiChoices: {},
            backgroundAbilityBonus: bgAbilityBonus,
          },
        };
      });
    },
    [
      compendium,
      activeCharacterCampaign?.allowed_sources,
      buildCampaignSourceSet,
      pickDefaultSubOptionId,
      updateCharacter,
    ]
  );

  const handleChangeSpecies = useCallback(
    (speciesId: string | null) => {
      if (!compendium) return;
      const race = speciesId ? compendium.races.find((r) => r.id === speciesId) : null;
      const allowedSources = activeCharacterCampaign?.allowed_sources ?? null;
      updateCharacter((prev) => {
        const nextSelections = { ...prev.choices.selections };
        delete nextSelections['species-ability'];
        delete nextSelections['species-skills'];
        delete nextSelections['species-bonus-feat'];
        return {
          ...prev,
          speciesId,
          speciesSubOptionId: pickDefaultSubOptionId(race, prev.ruleset, allowedSources),
          choices: {
            ...prev.choices,
            selections: nextSelections,
          },
        };
      });
    },
    [compendium, activeCharacterCampaign?.allowed_sources, pickDefaultSubOptionId, updateCharacter]
  );

  const handleChangeSpeciesSubOption = useCallback(
    (speciesSubOptionId: string | null) => {
      updateCharacter((prev) => {
        const nextSelections = { ...prev.choices.selections };
        delete nextSelections['species-bonus-feat'];
        return {
          ...prev,
          speciesSubOptionId,
          choices: {
            ...prev.choices,
            selections: nextSelections,
          },
        };
      });
    },
    [updateCharacter]
  );

  const handleChangeBackground = useCallback(
    (backgroundId: string | null) => {
      if (!compendium) return;
      const bg = backgroundId
        ? compendium.backgrounds.find((b) => b.id === backgroundId)
        : null;
      updateCharacter((prev) => ({
        ...prev,
        backgroundId,
        choices: {
          ...prev.choices,
          backgroundAbilityBonus:
            prev.ruleset === '2024' && bg?.abilityOptions && bg.abilityOptions.length >= 2
              ? {
                  mode: '+2/+1',
                  plusTwo: bg.abilityOptions[0],
                  plusOne: bg.abilityOptions[1],
                }
              : undefined,
        },
      }));
    },
    [compendium, updateCharacter]
  );

  const handleUpdateClassEntry = useCallback(
    (
      index: number,
      patch: { classId?: string; subclassId?: string | null; level?: number }
    ) => {
      updateCharacter((prev) => {
        if (
          patch.classId &&
          prev.classes.some((c, i) => i !== index && c.classId === patch.classId)
        ) {
          return prev;
        }
        const otherTotal = prev.classes.reduce(
          (sum, c, i) => (i === index ? sum : sum + c.level),
          0
        );
        const maxAllowed = Math.max(1, 20 - otherTotal);

        const nextClasses = prev.classes.map((entry, i) => {
          if (i !== index) return entry;
          const nextLevel =
            patch.level !== undefined
              ? Math.max(1, Math.min(maxAllowed, patch.level))
              : entry.level;
          return {
            classId: patch.classId ?? entry.classId,
            subclassId: patch.subclassId !== undefined ? patch.subclassId : entry.subclassId,
            level: nextLevel,
          };
        });

        return {
          ...prev,
          classes: nextClasses,
        };
      });
    },
    [updateCharacter]
  );

  const handleAddClass = useCallback(() => {
    if (!compendium) return;
    const allowedSources = activeCharacterCampaign?.allowed_sources ?? null;
    const sourceSet = buildCampaignSourceSet(allowedSources);
    updateCharacter((prev) => {
      const total = prev.classes.reduce((sum, c) => sum + c.level, 0);
      if (total >= 20) return prev;

      const coreCode = prev.ruleset === '2024' ? 'XPHB' : 'PHB';
      const editionClasses = compendium.classes.filter(
        (c) => c.edition === prev.ruleset && (!sourceSet || isSourceAllowed(c.source, sourceSet))
      );
      const usedIds = new Set(prev.classes.map((c) => c.classId));
      // Prefer core PHB/XPHB classes before supplement classes (e.g. Artificer)
      const candidate =
        editionClasses.find((c) => !usedIds.has(c.id) && c.source.toUpperCase() === coreCode) ??
        editionClasses.find((c) => !usedIds.has(c.id));
      if (!candidate) return prev;

      return {
        ...prev,
        classes: [...prev.classes, { classId: candidate.id, subclassId: null, level: 1 }],
      };
    });
  }, [compendium, activeCharacterCampaign?.allowed_sources, buildCampaignSourceSet, updateCharacter]);

  const handleRemoveClass = useCallback(
    (index: number) => {
      if (index === 0) return;
      updateCharacter((prev) => ({
        ...prev,
        classes: prev.classes.filter((_, i) => i !== index),
      }));
    },
    [updateCharacter]
  );

  const handleChangeAbility = useCallback(
    (ability: AbilityKey, value: number) => {
      updateCharacter((prev) => ({
        ...prev,
        baseAbilities: {
          ...prev.baseAbilities,
          [ability]: value,
        },
      }));
    },
    [updateCharacter]
  );

  const handleApplyStandardArray = useCallback(() => {
    if (!compendium || !character) return;
    const primaryClassId = character.classes[0]?.classId;
    const cls = compendium.classes.find((c) => c.id === primaryClassId);
    const priority: AbilityKey[] = [...(cls?.primaryAbilities ?? ['str'])];
    for (const fallback of ['con', 'dex', 'wis', 'cha', 'int', 'str'] as AbilityKey[]) {
      if (!priority.includes(fallback)) priority.push(fallback);
    }

    const assigned = {} as Record<AbilityKey, number>;
    priority.forEach((ab, idx) => {
      assigned[ab] = STANDARD_ARRAY[idx] ?? 10;
    });

    updateCharacter((prev) => ({
      ...prev,
      baseAbilities: assigned,
    }));
  }, [compendium, character, updateCharacter]);

  const handleUpdateHpMethod = useCallback(
    (hpMethod: HpMethod) => {
      updateCharacter((prev) => ({ ...prev, hpMethod }));
    },
    [updateCharacter]
  );

  const handleUpdateHpRoll = useCallback(
    (levelIndex: number, roll: number) => {
      updateCharacter((prev) => {
        const nextRolls = [...(prev.hpRolls ?? [])];
        if (sheet) {
          for (let i = 0; i < sheet.levelHitDice.length; i++) {
            if (nextRolls[i] === undefined) nextRolls[i] = sheet.levelHitDice[i].defaultRoll;
          }
        }
        nextRolls[levelIndex] = roll;
        return { ...prev, hpRolls: nextRolls };
      });
    },
    [sheet, updateCharacter]
  );

  const handleRollAllHp = useCallback(() => {
    if (!sheet) return;
    const rolled = sheet.levelHitDice.map((slot, idx) =>
      idx === 0 ? slot.hitDie : Math.floor(Math.random() * slot.hitDie) + 1
    );
    updateCharacter((prev) => ({ ...prev, hpMethod: 'rolled', hpRolls: rolled }));
  }, [sheet, updateCharacter]);

  const handleUpdateCustomBaseHp = useCallback(
    (customBaseHp: number | null) => {
      updateCharacter((prev) => ({ ...prev, customBaseHp }));
    },
    [updateCharacter]
  );

  // Inventory Handlers
  const handleAddItem = useCallback(
    (item: CompendiumItem) => {
      updateCharacter((prev) => {
        // Stack non-equippable gear if already in inventory
        if (item.category === 'gear') {
          const existingIdx = prev.inventory.findIndex((i) => i.itemId === item.id);
          if (existingIdx >= 0) {
            return {
              ...prev,
              inventory: prev.inventory.map((entry, idx) =>
                idx === existingIdx ? { ...entry, quantity: entry.quantity + 1 } : entry
              ),
            };
          }
        }

        return {
          ...prev,
          inventory: [
            ...prev.inventory,
            {
              instanceId: generateCharacterId(),
              itemId: item.id,
              quantity: 1,
              equipped: false,
              attuned: item.requiresAttunement ? false : undefined,
            },
          ],
        };
      });
    },
    [updateCharacter]
  );

  const handleCreateCustomItem = useCallback(
    (item: CustomItemDefinition, quantity: number, equipImmediately: boolean) => {
      updateCharacter((prev) => {
        const nextInventory = equipImmediately && (item.category === 'armor' || item.category === 'shield')
          ? prev.inventory.map((entry) => {
              const existingItem =
                compendium?.items.find((i) => i.id === entry.itemId) ??
                prev.customItems.find((i) => i.id === entry.itemId);
              if (existingItem && existingItem.category === item.category) {
                return { ...entry, equipped: false };
              }
              return entry;
            })
          : prev.inventory;

        return {
          ...prev,
          customItems: [...prev.customItems, item],
          inventory: [
            ...nextInventory,
            {
              instanceId: generateCharacterId(),
              itemId: item.id,
              quantity,
              equipped: equipImmediately,
              attuned: item.requiresAttunement ? true : undefined,
            },
          ],
        };
      });
      flashStatus(`Created custom item "${item.name}".`);
    },
    [compendium, updateCharacter, flashStatus]
  );

  const handleUpdateCustomItem = useCallback(
    (instanceId: string, updatedItem: CustomItemDefinition, quantity: number) => {
      updateCharacter((prev) => ({
        ...prev,
        customItems: prev.customItems.map((c) =>
          c.id === updatedItem.id ? updatedItem : c
        ),
        inventory: prev.inventory.map((entry) =>
          entry.instanceId === instanceId
            ? {
                ...entry,
                quantity: Math.max(1, quantity),
                attuned: updatedItem.requiresAttunement
                  ? entry.attuned ?? true
                  : undefined,
              }
            : entry
        ),
      }));
      flashStatus(`Updated custom item "${updatedItem.name}".`);
    },
    [updateCharacter, flashStatus]
  );

  const handleToggleAttune = useCallback(
    (instanceId: string) => {
      updateCharacter((prev) => ({
        ...prev,
        inventory: prev.inventory.map((e) => {
          if (e.instanceId !== instanceId) return e;
          const currentlyAttuned = e.attuned === true;
          return { ...e, attuned: !currentlyAttuned };
        }),
      }));
    },
    [updateCharacter]
  );

  const handleToggleWeaponBond = useCallback(
    (instanceId: string) => {
      updateCharacter((prev) => {
        const target = prev.inventory.find((e) => e.instanceId === instanceId);
        if (!target) return prev;
        const willBond = !target.isBondedWeapon;
        if (!willBond) {
          return {
            ...prev,
            inventory: prev.inventory.map((e) =>
              e.instanceId === instanceId ? { ...e, isBondedWeapon: undefined } : e
            ),
          };
        }
        // Eldritch Knight can have up to 2 bonded weapons; if 2 already bonded, replace the oldest
        const bondedIds = prev.inventory
          .filter((e) => e.isBondedWeapon)
          .map((e) => e.instanceId);
        const dropId = bondedIds.length >= 2 ? bondedIds[0] : null;
        return {
          ...prev,
          inventory: prev.inventory.map((e) => {
            if (e.instanceId === instanceId) return { ...e, isBondedWeapon: true };
            if (dropId && e.instanceId === dropId) return { ...e, isBondedWeapon: undefined };
            return e;
          }),
        };
      });
    },
    [updateCharacter]
  );

  const handleToggleHeroicInspiration = useCallback(() => {
    updateCharacter((prev) => ({
      ...prev,
      heroicInspiration: !prev.heroicInspiration,
    }));
  }, [updateCharacter]);

  const handleToggleBuff = useCallback(
    (buffId: string) => {
      if (isReadOnlyRef.current) return;
      const cur = latestCharacterRef.current;
      const turningOnRage = Boolean(
        cur && buffId === 'rage' && !cur.activeBuffs.includes('rage')
      );
      const droppedConcForRage = Boolean(turningOnRage && cur?.concentratingSpell);

      updateCharacter((prev) => {
        const exists = prev.activeBuffs.includes(buffId);
        let nextBuffs = exists
          ? prev.activeBuffs.filter((b) => b !== buffId)
          : [...prev.activeBuffs, buffId];
        // #15: Turning Brutal Strike ON automatically enables Reckless Attack; turning it OFF leaves Reckless ON.
        // Turning Reckless Attack OFF also clears Brutal Strike.
        if (!exists && buffId === 'brutal-strike' && !nextBuffs.includes('reckless-attack')) {
          nextBuffs = [...nextBuffs, 'reckless-attack'];
        } else if (exists && buffId === 'reckless-attack') {
          nextBuffs = nextBuffs.filter((b) => b !== 'brutal-strike');
        }
        const enteringRage = !exists && buffId === 'rage';
        return {
          ...prev,
          activeBuffs: nextBuffs,
          concentratingSpell: enteringRage ? null : prev.concentratingSpell,
        };
      });

      if (droppedConcForRage) {
        setConcentrationPrompt(null);
        flashStatus('Entered Rage — concentration dropped.');
      }
    },
    [updateCharacter, flashStatus]
  );

  const handleToggleConcentration = useCallback(
    (spellName: string) => {
      setConcentrationPrompt(null);
      updateCharacter((prev) => ({
        ...prev,
        concentratingSpell: prev.concentratingSpell === spellName ? null : spellName,
      }));
    },
    [updateCharacter]
  );

  const handleDropConcentration = useCallback(() => {
    setConcentrationPrompt(null);
    updateCharacter((prev) => ({
      ...prev,
      concentratingSpell: null,
    }));
  }, [updateCharacter]);

  const handleDismissConcentrationPrompt = useCallback(() => {
    setConcentrationPrompt(null);
  }, []);

  const handleToggleMysticArcanum = useCallback(
    (spellLevel: number) => {
      updateCharacter((prev) => ({
        ...prev,
        expendedMysticArcanum: {
          ...prev.expendedMysticArcanum,
          [spellLevel]: !prev.expendedMysticArcanum[spellLevel],
        },
      }));
    },
    [updateCharacter]
  );

  const handleAddWizardSpellbook = useCallback(
    (spellId: string) => {
      let blockedReason: string | null = null;
      updateCharacter((prev) => {
        const wizLevel = prev.classes.reduce(
          (sum, c) => (/^wizard\b/i.test(c.classId) ? sum + c.level : sum),
          0
        );
        const curLevelUp = prev.wizardSpellbook ?? [];
        const curCopied = prev.copiedSpells ?? [];
        const curSavant = prev.choices.selections['wizard-savant-spells'] ?? [];
        if (
          curLevelUp.includes(spellId) ||
          curCopied.includes(spellId) ||
          curSavant.includes(spellId)
        ) {
          return prev;
        }
        const spellObj = compendium?.spells.find((s) => s.id === spellId);
        const spellLv = spellObj?.level ?? 1;
        const selectedLevels = curLevelUp.map(
          (id) => compendium?.spells.find((s) => s.id === id)?.level ?? 1
        );
        const budget = computeWizardSpellbookBudget(wizLevel, selectedLevels);
        const reason = getWizardSpellBudgetBlockReason(budget, spellLv, 'level-up');
        if (reason) {
          blockedReason = `${reason}. Add scrolls or found spells under Copied Spells instead.`;
          return prev;
        }
        return {
          ...prev,
          wizardSpellbook: [...curLevelUp, spellId],
        };
      });
      if (blockedReason) flashStatus(blockedReason, 4500);
    },
    [compendium, updateCharacter, flashStatus]
  );

  const handleMoveWizardLevelUpToCopied = useCallback(
    (spellId: string) => {
      if (isReadOnlyRef.current) return;
      let movedName: string | null = null;
      updateCharacter((prev) => {
        const curLevelUp = prev.wizardSpellbook ?? [];
        if (!curLevelUp.includes(spellId)) return prev;
        const curCopied = prev.copiedSpells ?? [];
        movedName = compendium?.spells.find((s) => s.id === spellId)?.name ?? 'Spell';
        return {
          ...prev,
          wizardSpellbook: curLevelUp.filter((id) => id !== spellId),
          copiedSpells: curCopied.includes(spellId) ? curCopied : [...curCopied, spellId],
        };
      });
      if (movedName) {
        flashStatus(`Moved ${movedName} to Copied Spells.`, 3500);
      }
    },
    [compendium, updateCharacter, flashStatus]
  );

  const handleRemoveWizardSpellbook = useCallback(
    (spellId: string) => {
      updateCharacter((prev) => {
        const nextSelections = { ...prev.choices.selections };
        for (const key of Object.keys(nextSelections)) {
          if (
            key.startsWith('spells-wizard') ||
            key === 'wizard-spell-mastery-1' ||
            key === 'wizard-spell-mastery-2' ||
            key === 'wizard-signature-spells'
          ) {
            nextSelections[key] = nextSelections[key].filter((id) => id !== spellId);
          }
        }
        return {
          ...prev,
          wizardSpellbook: (prev.wizardSpellbook ?? []).filter((id) => id !== spellId),
          choices: {
            ...prev.choices,
            selections: nextSelections,
          },
        };
      });
    },
    [updateCharacter]
  );

  const handleAddCopiedSpell = useCallback(
    (spellId: string) => {
      if (isReadOnlyRef.current) return;
      let addedName: string | null = null;
      updateCharacter((prev) => {
        const curLevelUp = prev.wizardSpellbook ?? [];
        const curCopied = prev.copiedSpells ?? [];
        const curSavant = prev.choices.selections['wizard-savant-spells'] ?? [];
        if (
          curLevelUp.includes(spellId) ||
          curCopied.includes(spellId) ||
          curSavant.includes(spellId)
        ) {
          return prev;
        }
        const spellObj = compendium?.spells.find((s) => s.id === spellId);
        addedName = spellObj?.name ?? 'Spell';
        return {
          ...prev,
          copiedSpells: [...curCopied, spellId],
        };
      });
      if (addedName) {
        flashStatus(`Copied ${addedName} into Copied Spells.`, 3500);
      }
    },
    [compendium, updateCharacter, flashStatus]
  );

  const handleRemoveCopiedSpell = useCallback(
    (spellId: string) => {
      if (isReadOnlyRef.current) return;
      updateCharacter((prev) => {
        const nextSelections = { ...prev.choices.selections };
        for (const key of Object.keys(nextSelections)) {
          if (
            key.startsWith('spells-wizard') ||
            key === 'wizard-spell-mastery-1' ||
            key === 'wizard-spell-mastery-2' ||
            key === 'wizard-signature-spells'
          ) {
            nextSelections[key] = nextSelections[key].filter((id) => id !== spellId);
          }
        }
        return {
          ...prev,
          copiedSpells: (prev.copiedSpells ?? []).filter((id) => id !== spellId),
          choices: {
            ...prev.choices,
            selections: nextSelections,
          },
        };
      });
    },
    [updateCharacter]
  );

  const handleToggleWizardPrepared = useCallback(
    (spellId: string) => {
      if (isReadOnlyRef.current) return;
      const cur = latestCharacterRef.current;
      if (!cur || !sheet?.spellcasting.wizardClassId) return;
      const slotId = `spells-${sheet.spellcasting.wizardClassId}`;
      const limit = sheet.spellcasting.wizardPreparedLimit ?? 1;
      const maxLv = sheet.spellcasting.wizardMaxSpellLevel ?? 9;
      const spellObj = compendium?.spells.find((s) => s.id === spellId);
      const currentPrepared = cur.choices.selections[slotId] ?? [];

      if (!currentPrepared.includes(spellId)) {
        if (spellObj && spellObj.level > maxLv) {
          flashStatus(
            `Cannot prepare Lv ${spellObj.level} spell (Wizard max preparable level is Lv ${maxLv}).`
          );
          return;
        }
        if (currentPrepared.length >= limit) {
          flashStatus(`Prepared spell limit reached (${limit}). Unprepare a spell first.`);
          return;
        }
      }

      updateCharacter((prev) => {
        const existing = prev.choices.selections[slotId] ?? [];
        let next: string[];
        if (existing.includes(spellId)) {
          next = existing.filter((id) => id !== spellId);
        } else if ((spellObj && spellObj.level > maxLv) || existing.length >= limit) {
          return prev;
        } else {
          next = [...existing, spellId];
        }
        return {
          ...prev,
          choices: {
            ...prev.choices,
            selections: {
              ...prev.choices.selections,
              [slotId]: next,
            },
          },
        };
      });
    },
    [compendium?.spells, sheet, updateCharacter, flashStatus]
  );

  const handleAddCustomResource = useCallback(
    (res: Omit<CustomResourceEntry, 'id'>) => {
      updateCharacter((prev) => ({
        ...prev,
        customResources: [
          ...prev.customResources,
          { ...res, id: generateCharacterId() },
        ],
      }));
    },
    [updateCharacter]
  );

  const handleUpdateCustomResource = useCallback(
    (id: string, patch: Partial<Omit<CustomResourceEntry, 'id'>>) => {
      updateCharacter((prev) => ({
        ...prev,
        customResources: prev.customResources.map((r) =>
          r.id === id ? { ...r, ...patch } : r
        ),
      }));
    },
    [updateCharacter]
  );

  const handleDeleteCustomResource = useCallback(
    (id: string) => {
      updateCharacter((prev) => ({
        ...prev,
        customResources: prev.customResources.filter((r) => r.id !== id),
      }));
    },
    [updateCharacter]
  );

  const handleTogglePactWeapon = useCallback(
    (instanceId: string) => {
      updateCharacter((prev) => {
        const target = prev.inventory.find((e) => e.instanceId === instanceId);
        if (!target) return prev;
        const willBePact = !target.isPactWeapon;
        return {
          ...prev,
          inventory: prev.inventory.map((e) => ({
            ...e,
            isPactWeapon: e.instanceId === instanceId ? willBePact || undefined : undefined,
          })),
        };
      });
    },
    [updateCharacter]
  );

  const handleImportStartingEquipment = useCallback(
    (
      pkgItems: Array<{ name: string; quantity: number }>,
      goldCp: number,
      label: string
    ) => {
      if (!compendium) return;

      const normalizeName = (s: string) =>
        s
          .toLowerCase()
          .replace(/['’]/g, '')
          .replace(/[^a-z0-9]+/g, ' ')
          .trim();

      updateCharacter((prev) => {
        const editionItems = compendium.items.filter((i) => i.edition === prev.ruleset);
        const allItems = [...editionItems, ...compendium.items];

        const nextInventory = [...prev.inventory];
        const nextCustomItems = [...prev.customItems];

        for (const raw of pkgItems) {
          const qty = Math.max(1, Math.floor(raw.quantity || 1));
          const norm = normalizeName(raw.name);
          const singular = norm.endsWith('s') && norm.length > 3 ? norm.slice(0, -1) : norm;

          const matchedCompendium =
            allItems.find((it) => normalizeName(it.name) === norm) ??
            allItems.find((it) => normalizeName(it.name) === singular) ??
            allItems.find((it) => {
              const n = normalizeName(it.name);
              return n === `${norm} armor` || n === `${singular} armor`;
            });

          if (matchedCompendium) {
            if (matchedCompendium.category === 'gear') {
              const existingIdx = nextInventory.findIndex(
                (inv) => inv.itemId === matchedCompendium.id
              );
              if (existingIdx >= 0) {
                nextInventory[existingIdx] = {
                  ...nextInventory[existingIdx],
                  quantity: nextInventory[existingIdx].quantity + qty,
                };
                continue;
              }
            }
            nextInventory.push({
              instanceId: generateCharacterId(),
              itemId: matchedCompendium.id,
              quantity: qty,
              equipped: false,
            });
          } else {
            let customDef = nextCustomItems.find((c) => normalizeName(c.name) === norm);
            if (!customDef) {
              customDef = {
                id: `custom-start-${norm.replace(/\s+/g, '-')}-${generateCharacterId().slice(0, 6)}`,
                name: raw.name,
                category: 'gear',
                description: `Starting equipment (${label})`,
              };
              nextCustomItems.push(customDef);
            }
            const existingIdx = nextInventory.findIndex((inv) => inv.itemId === customDef!.id);
            if (existingIdx >= 0) {
              nextInventory[existingIdx] = {
                ...nextInventory[existingIdx],
                quantity: nextInventory[existingIdx].quantity + qty,
              };
            } else {
              nextInventory.push({
                instanceId: generateCharacterId(),
                itemId: customDef.id,
                quantity: qty,
                equipped: false,
              });
            }
          }
        }

        const addGp = Math.floor(goldCp / 100);
        const remSp = goldCp % 100;
        const addSp = Math.floor(remSp / 10);
        const addCp = remSp % 10;

        return {
          ...prev,
          customItems: nextCustomItems,
          inventory: nextInventory,
          currency: {
            ...prev.currency,
            gp: prev.currency.gp + addGp,
            sp: prev.currency.sp + addSp,
            cp: prev.currency.cp + addCp,
          },
        };
      });

      const gpNote = goldCp > 0 ? ` (+${Math.floor(goldCp / 100)} GP)` : '';
      flashStatus(`Imported ${label}: ${pkgItems.length} item${pkgItems.length === 1 ? '' : 's'}${gpNote}.`);
    },
    [compendium, updateCharacter, flashStatus]
  );

  // Helper: Apply HP / Temp HP / Death Save changes on the active sheet via the unified
  // `updateCharacter` path (which automatically persists live combat vitals on campaign characters).
  const applyActiveSheetVitals = useCallback(
    (action: CharacterVitalsAction) => {
      if (isReadOnlyRef.current) return;
      const cur = latestCharacterRef.current;
      if (!cur) return;
      const maxHp =
        sheet && sheet.state.id === cur.id
          ? sheet.maxHp
          : compendium
            ? computeCharacterSheetCore(cur, compendium).maxHp
            : Math.max(1, cur.currentHp ?? 1);
      updateCharacter((prev) => applyCharacterVitalsAction(prev, maxHp, action));
    },
    [sheet, compendium, updateCharacter]
  );

  // Live HP, Temp HP, Damage, Heal, Spell Slot Pips & Short/Long Rest Handlers
  const handleSetCurrentHp = useCallback(
    (currentHp: number) => {
      if (isReadOnlyRef.current || !Number.isFinite(currentHp)) return;
      const clampedHp = Math.max(0, Math.floor(currentHp));
      const activeConc = latestCharacterRef.current?.concentratingSpell;
      if (clampedHp <= 0 && activeConc) {
        setConcentrationPrompt(null);
        flashStatus(`Dropped concentration on ${activeConc} (0 HP).`);
      }
      applyActiveSheetVitals({ kind: 'setHp', currentHp: clampedHp });
    },
    [applyActiveSheetVitals, flashStatus]
  );

  const handleSetTempHp = useCallback(
    (tempHp: number) => {
      if (isReadOnlyRef.current || !Number.isFinite(tempHp)) return;
      applyActiveSheetVitals({ kind: 'setTempHp', tempHp });
    },
    [applyActiveSheetVitals]
  );

  const handlePatchSubclassTrackers = useCallback(
    (patch: Partial<SubclassTrackerState>) => {
      if (isReadOnlySheet) return;
      updateCharacter((prev) => ({
        ...prev,
        subclassTrackers: {
          ...(prev.subclassTrackers ?? {}),
          ...patch,
        },
      }));
    },
    [isReadOnlySheet, updateCharacter]
  );

  const handleApplyTempHpWithNotice = useCallback(
    (tempHp: number, notice?: string) => {
      if (isReadOnlySheet) return;
      const incoming = Math.max(0, Math.floor(tempHp));
      updateCharacter((prev) => ({
        ...prev,
        // D&D 5e/5.5e RAW: Temp HP never stacks; replace only if the new total is higher.
        tempHp: Math.max(Math.max(0, prev.tempHp || 0), incoming),
      }));
      if (notice) flashStatus(notice, 4500);
    },
    [isReadOnlySheet, updateCharacter, flashStatus]
  );

  const handleResetResourceWithNotice = useCallback(
    (resourceId: string, notice?: string) => {
      if (isReadOnlySheet) return;
      updateCharacter((prev) => ({
        ...prev,
        expendedResources: {
          ...prev.expendedResources,
          [resourceId]: 0,
        },
      }));
      if (notice) flashStatus(notice, 4000);
    },
    [isReadOnlySheet, updateCharacter, flashStatus]
  );

  const handleApplyDamage = useCallback(
    (amount: number) => {
      if (isReadOnlyRef.current || !sheet || !Number.isFinite(amount)) return;
      const dmg = Math.floor(amount);
      if (dmg <= 0) return;

      const cur = latestCharacterRef.current;
      if (cur && cur.concentratingSpell) {
        const previewTemp = Math.max(0, cur.tempHp || 0);
        const previewHp = cur.currentHp === null ? sheet.maxHp : cur.currentHp;
        const previewRemaining = Math.max(0, dmg - Math.min(previewTemp, dmg));
        const previewNextHp = Math.max(0, previewHp - previewRemaining);
        if (previewNextHp <= 0) {
          setConcentrationPrompt(null);
          flashStatus(`Dropped concentration on ${cur.concentratingSpell} (reduced to 0 HP).`);
        } else {
          const rawDc = Math.max(10, Math.floor(dmg / 2));
          setConcentrationPrompt({
            spellName: cur.concentratingSpell,
            damage: dmg,
            dc: sheet.state.ruleset === '2024' ? Math.min(30, rawDc) : rawDc,
          });
        }
      }

      applyActiveSheetVitals({ kind: 'damage', amount: dmg });
    },
    [sheet, applyActiveSheetVitals, flashStatus]
  );

  const handleApplyHeal = useCallback(
    (amount: number) => {
      if (isReadOnlyRef.current || !sheet || !Number.isFinite(amount)) return;
      const heal = Math.floor(amount);
      if (heal <= 0) return;
      applyActiveSheetVitals({ kind: 'heal', amount: heal });
    },
    [sheet, applyActiveSheetVitals]
  );

  const handleToggleDeathSave = useCallback(
    (kind: 'successes' | 'failures', index: number) => {
      applyActiveSheetVitals({ kind: 'toggleDeathSave', saveKind: kind, index });
    },
    [applyActiveSheetVitals]
  );

  const handleResetDeathSaves = useCallback(() => {
    applyActiveSheetVitals({ kind: 'resetDeathSaves' });
  }, [applyActiveSheetVitals]);

  const handleAddCondition = useCallback(
    (condition: string) => {
      const breaksConc = INCAPACITATING_CONDITIONS.has(condition);
      if (breaksConc && character?.concentratingSpell) {
        setConcentrationPrompt(null);
        flashStatus(`Dropped concentration on ${character.concentratingSpell} (${condition}).`);
      }
      updateCharacter((prev) =>
        prev.conditions.includes(condition)
          ? prev
          : {
              ...prev,
              conditions: [...prev.conditions, condition],
              concentratingSpell: breaksConc ? null : prev.concentratingSpell,
            }
      );
    },
    [character?.concentratingSpell, updateCharacter, flashStatus]
  );

  const handleRemoveCondition = useCallback(
    (condition: string) => {
      updateCharacter((prev) => ({
        ...prev,
        conditions: prev.conditions.filter((c) => c !== condition),
      }));
    },
    [updateCharacter]
  );

  const handleSetExhaustion = useCallback(
    (level: number) => {
      updateCharacter((prev) => ({
        ...prev,
        exhaustion: Math.max(0, Math.min(6, Math.floor(level))),
      }));
    },
    [updateCharacter]
  );

  const handleSetResourceExpended = useCallback(
    (resourceId: string, expended: number) => {
      updateCharacter((prev) => ({
        ...prev,
        expendedResources: {
          ...prev.expendedResources,
          [resourceId]: Math.max(0, Math.floor(expended)),
        },
      }));
    },
    [updateCharacter]
  );

  const handleSpendHitDie = useCallback(
    (die: string, rolledValue: number) => {
      if (!sheet) return;
      const pool = sheet.hitDicePools.find((p) => p.die === die);
      if (!pool || pool.remaining <= 0) return;

      const conMod = sheet.abilities.con.modifier;
      const minHeal = sheet.state.ruleset === '2024' ? 1 : 0;
      const healed = Math.max(minHeal, rolledValue + conMod);

      updateCharacter((prev) => {
        const curHp = prev.currentHp === null ? sheet.maxHp : prev.currentHp;
        const nextHp = Math.min(sheet.maxHp, curHp + healed);
        const curExp = prev.expendedHitDice[die] ?? 0;
        return {
          ...prev,
          currentHp: nextHp,
          deathSaves: nextHp > 0 ? { successes: 0, failures: 0 } : prev.deathSaves,
          expendedHitDice: {
            ...prev.expendedHitDice,
            [die]: Math.min(pool.total, curExp + 1),
          },
        };
      });

      flashStatus(
        `Spent 1${die}: rolled ${rolledValue} ${conMod >= 0 ? '+' : '−'} ${Math.abs(conMod)} CON → healed ${healed} HP.`
      );
    },
    [sheet, updateCharacter, flashStatus]
  );

  const handleAdjustHitDie = useCallback(
    (die: string, deltaRemaining: number) => {
      if (!sheet || deltaRemaining === 0) return;
      const pool = sheet.hitDicePools.find((p) => p.die === die);
      if (!pool) return;

      updateCharacter((prev) => {
        const curExp = Math.max(0, Math.min(pool.total, prev.expendedHitDice[die] ?? 0));
        const curRemaining = pool.total - curExp;
        const nextRemaining = Math.max(
          0,
          Math.min(pool.total, curRemaining + Math.trunc(deltaRemaining))
        );
        const nextExp = pool.total - nextRemaining;
        if (nextExp === curExp) return prev;
        return {
          ...prev,
          expendedHitDice: {
            ...prev.expendedHitDice,
            [die]: nextExp,
          },
        };
      });
    },
    [sheet, updateCharacter]
  );

  const handleToggleSpellSlot = useCallback(
    (spellLevel: number, slotIndex: number) => {
      updateCharacter((prev) => {
        const cur = prev.expendedSpellSlots[spellLevel] ?? 0;
        const next = slotIndex < cur ? slotIndex : slotIndex + 1;
        return {
          ...prev,
          expendedSpellSlots: {
            ...prev.expendedSpellSlots,
            [spellLevel]: next,
          },
        };
      });
    },
    [updateCharacter]
  );

  const handleTogglePactSlot = useCallback(
    (slotIndex: number) => {
      updateCharacter((prev) => {
        const cur = prev.expendedPactSlots ?? 0;
        const next = slotIndex < cur ? slotIndex : slotIndex + 1;
        return {
          ...prev,
          expendedPactSlots: next,
        };
      });
    },
    [updateCharacter]
  );

  const handleCastSpell = useCallback(
    (req: CastSpellRequest) => {
      if (isReadOnlySheet || !sheet || !character) return;

      if (req.mode === 'slot') {
        const lv = req.slotLevel ?? req.spell.level;
        const total = sheet.spellcasting.spellSlots[lv - 1] ?? 0;
        const cur = character.expendedSpellSlots[lv] ?? 0;
        if (total <= 0 || cur >= total) {
          flashStatus(`No remaining Lv ${lv} spell slots.`);
          return;
        }
      } else if (req.mode === 'pact') {
        const pact = sheet.spellcasting.pactSlots;
        const cur = character.expendedPactSlots ?? 0;
        if (!pact || cur >= pact.count) {
          flashStatus('No remaining Pact Magic slots.');
          return;
        }
      } else if (req.mode === 'arcanum') {
        const lv = req.slotLevel ?? req.spell.level;
        if (character.expendedMysticArcanum[lv]) {
          flashStatus(`Mystic Arcanum Lv ${lv} is already expended.`);
          return;
        }
      }

      const willConcentrate = Boolean(req.spell.concentration);
      const prevConc = character.concentratingSpell;
      const replacedConc =
        willConcentrate &&
        prevConc &&
        prevConc.toLowerCase() !== req.spell.name.toLowerCase()
          ? prevConc
          : null;

      if (willConcentrate) {
        setConcentrationPrompt(null);
      }

      updateCharacter((prev) => {
        const nextConc = willConcentrate ? req.spell.name : prev.concentratingSpell;

        if (req.mode === 'slot') {
          const lv = req.slotLevel ?? req.spell.level;
          const total = sheet.spellcasting.spellSlots[lv - 1] ?? 0;
          const cur = prev.expendedSpellSlots[lv] ?? 0;
          return {
            ...prev,
            concentratingSpell: nextConc,
            expendedSpellSlots: {
              ...prev.expendedSpellSlots,
              [lv]: Math.min(total, cur + 1),
            },
          };
        }

        if (req.mode === 'pact') {
          const total = sheet.spellcasting.pactSlots?.count ?? 0;
          const cur = prev.expendedPactSlots ?? 0;
          return {
            ...prev,
            concentratingSpell: nextConc,
            expendedPactSlots: Math.min(total, cur + 1),
          };
        }

        if (req.mode === 'arcanum') {
          const lv = req.slotLevel ?? req.spell.level;
          return {
            ...prev,
            concentratingSpell: nextConc,
            expendedMysticArcanum: {
              ...prev.expendedMysticArcanum,
              [lv]: true,
            },
          };
        }

        return {
          ...prev,
          concentratingSpell: nextConc,
        };
      });

      const formulaTag = req.scaledFormula ? ` · ${req.scaledFormula}` : '';
      let msg: string;
      if (req.mode === 'cantrip') {
        msg = `Cast ${req.spell.name}${req.scaledFormula ? ` — ${req.scaledFormula}` : ''}.`;
      } else if (req.mode === 'ritual') {
        msg = `Cast ${req.spell.name} as a Ritual (no slot expended).`;
      } else if (req.mode === 'free') {
        const usage = req.usageLabel ? ` (${req.usageLabel})` : '';
        msg = `Cast ${req.spell.name}${usage}${req.scaledFormula ? ` — ${req.scaledFormula}` : ''}.`;
      } else if (req.mode === 'pact') {
        const lv = req.slotLevel ?? sheet.spellcasting.pactSlots?.slotLevel ?? req.spell.level;
        msg = `Cast ${req.spell.name} (Pact Lv ${lv}${formulaTag}) — 1 Pact slot expended.`;
      } else if (req.mode === 'arcanum') {
        const lv = req.slotLevel ?? req.spell.level;
        msg = `Cast ${req.spell.name} (Mystic Arcanum Lv ${lv}${formulaTag}).`;
      } else {
        const lv = req.slotLevel ?? req.spell.level;
        msg = `Cast ${req.spell.name} (Lv ${lv}${formulaTag}) — 1 Lv ${lv} slot expended.`;
      }

      if (willConcentrate) {
        msg += replacedConc
          ? ` Concentrating (replaced ${replacedConc}).`
          : ' Concentrating.';
      }

      flashStatus(msg, 4500);
    },
    [isReadOnlySheet, sheet, character, updateCharacter, flashStatus]
  );

  const handleShortRest = useCallback(
    (req?: ShortRestRequest) => {
      if (!sheet) return;
      const spentParts: string[] = [];
      const spentCounts: Record<string, number> = {};
      if (req?.spentHitDice) {
        for (const pool of sheet.hitDicePools) {
          const requested = Math.max(0, Math.floor(req.spentHitDice[pool.die] ?? 0));
          const clamped = Math.min(pool.remaining, requested);
          if (clamped > 0) {
            spentCounts[pool.die] = clamped;
            spentParts.push(`${clamped}${pool.die}`);
          }
        }
      }
      const rawHeal = Math.max(0, Math.floor(req?.hpHealed ?? 0));
      const actualHealed =
        rawHeal > 0 ? Math.max(0, Math.min(sheet.maxHp, sheet.currentHp + rawHeal) - sheet.currentHp) : 0;

      updateCharacter((prev) => {
        const nextResources = { ...prev.expendedResources };
        for (const res of sheet.resources) {
          if (res.recharge === 'short') {
            nextResources[res.id] = 0;
          } else if (res.recharge === 'short-1-long-all') {
            nextResources[res.id] = Math.max(0, (nextResources[res.id] ?? 0) - 1);
          }
        }

        const nextHitDice = { ...prev.expendedHitDice };
        for (const pool of sheet.hitDicePools) {
          const spent = spentCounts[pool.die] ?? 0;
          if (spent > 0) {
            nextHitDice[pool.die] = Math.min(pool.total, (nextHitDice[pool.die] ?? 0) + spent);
          }
        }

        const curHp = prev.currentHp === null ? sheet.maxHp : prev.currentHp;
        const nextHp = rawHeal > 0 ? Math.min(sheet.maxHp, curHp + rawHeal) : prev.currentHp;

        return {
          ...prev,
          currentHp: nextHp,
          deathSaves:
            rawHeal > 0 && typeof nextHp === 'number' && nextHp > 0
              ? { successes: 0, failures: 0 }
              : prev.deathSaves,
          expendedHitDice: nextHitDice,
          expendedPactSlots: 0,
          expendedResources: nextResources,
          relentlessRageDc: 10,
          customResources: prev.customResources.map((r) =>
            r.recharge === 'short' ? { ...r, current: r.max } : r
          ),
        };
      });

      if (spentParts.length > 0) {
        const healClause =
          actualHealed > 0
            ? `healed ${actualHealed} HP`
            : rawHeal > 0
              ? 'HP already full'
              : '0 HP healed';
        flashStatus(
          `Short Rest completed: spent ${spentParts.join(' + ')} (${healClause}); Pact Magic and short-rest resources restored.`,
          5000
        );
      } else {
        flashStatus('Short Rest completed: Pact Magic and short-rest resources restored.');
      }
    },
    [sheet, updateCharacter, flashStatus]
  );

  const handleLongRest = useCallback(() => {
    if (!sheet) return;
    const recoveredHitDice = computeHitDiceAfterLongRest(
      sheet.hitDicePools,
      sheet.state.ruleset
    );
    const hadExhaustion = sheet.state.exhaustion > 0;
    const hasResourcefulTrait = Boolean(
      sheet.species?.traits.some((t) => t.name.trim().toLowerCase() === 'resourceful') ||
        (sheet.state.ruleset === '2024' &&
          sheet.species?.name.trim().toLowerCase() === 'human')
    );
    setConcentrationPrompt(null);
    updateCharacter((prev) => ({
      ...prev,
      // Set currentHp to null so full post-rest maxHp is computed cleanly (important if 2014 Exhaustion drops from 4 -> 3)
      currentHp: null,
      tempHp: 0,
      exhaustion: Math.max(0, prev.exhaustion - 1),
      heroicInspiration: hasResourcefulTrait ? true : prev.heroicInspiration,
      concentratingSpell: null,
      deathSaves: { successes: 0, failures: 0 },
      expendedSpellSlots: {},
      expendedPactSlots: 0,
      expendedMysticArcanum: {},
      expendedResources: {},
      expendedHitDice: recoveredHitDice,
      customResources: prev.customResources.map((r) =>
        r.recharge === 'short' || r.recharge === 'long' ? { ...r, current: r.max } : r
      ),
      subclassTrackers: prev.subclassTrackers
        ? {
            ...prev.subclassTrackers,
            arcaneWardHp: null,
            portentDice: [],
            companionHp: null,
            companionHpById: {},
            starryForm: null,
            wildMagicSurgeRoll: null,
            alchemistElixirs: [],
            spiritsActiveTaleRoll: null,
          }
        : prev.subclassTrackers,
      companions: (prev.companions ?? []).map((comp) => {
        const stats = computeCompanionStats(comp, sheet);
        const isWildCompanion =
          comp.summonSource === 'wild-companion' || comp.templateId === 'wild-companion';
        return {
          ...comp,
          active: isWildCompanion ? false : comp.active,
          currentHp: stats.maxHp,
          maxHp: stats.maxHp,
          ac: stats.ac,
          tempHp: stats.recommendedTempHp ?? 0,
        };
      }),
      activeWildShapeFormId: null,
      relentlessRageDc: 10,
    }));
    flashStatus(
      `${
        sheet.state.ruleset === '2024'
          ? 'Long Rest completed: HP, spell slots, resources, and all Hit Dice restored'
          : 'Long Rest completed: HP, spell slots, resources, and half Hit Dice restored'
      }; Temp HP cleared${hadExhaustion ? '; Exhaustion reduced by 1' : ''}${
        hasResourcefulTrait ? '; Heroic Inspiration gained (Resourceful)' : ''
      }.`,
      hasResourcefulTrait ? 5000 : 3500
    );
  }, [sheet, updateCharacter, flashStatus]);

  const handleUpdateCompanions = useCallback(
    (updater: (prev: CharacterCompanion[]) => CharacterCompanion[]) => {
      updateCharacter((prev) => {
        const nextCompanions = updater(prev.companions ?? []);
        const primaryFamiliar = findPrimaryFindFamiliarCompanion(nextCompanions);
        return {
          ...prev,
          companions: nextCompanions,
          familiar: primaryFamiliar ? familiarStateFromCompanion(primaryFamiliar) : null,
        };
      });
    },
    [updateCharacter]
  );

  const handleUpdateWildShapeForms = useCallback(
    (nextForms: WildShapeKnownForm[]) => {
      if (isReadOnlySheet) return;
      updateCharacter((prev) => ({
        ...prev,
        wildShapeKnownForms: nextForms,
        activeWildShapeFormId:
          prev.activeWildShapeFormId &&
          !nextForms.some((f) => f.monsterId === prev.activeWildShapeFormId)
            ? null
            : prev.activeWildShapeFormId ?? null,
      }));
    },
    [isReadOnlySheet, updateCharacter]
  );

  const handleExpendWildShape = useCallback(() => {
    if (isReadOnlySheet || !sheet) return;
    const wsRes = sheet.resources.find((r) => r.id === 'druid-wild-shape');
    if (!wsRes) return;
    updateCharacter((prev) => {
      const cur = prev.expendedResources['druid-wild-shape'] ?? 0;
      return {
        ...prev,
        expendedResources: {
          ...prev.expendedResources,
          'druid-wild-shape': Math.min(wsRes.max, cur + 1),
        },
      };
    });
    flashStatus('Expended 1 Wild Shape use.', 3500);
  }, [isReadOnlySheet, sheet, updateCharacter, flashStatus]);

  const handleTransformWildShape = useCallback(
    (form: WildShapeKnownForm, options: { expendUse: boolean; applyTempHp: boolean }) => {
      if (isReadOnlySheet || !sheet) return;
      const limits = get2024WildShapeLimits(sheet);
      const wsRes = sheet.resources.find((r) => r.id === 'druid-wild-shape');
      updateCharacter((prev) => {
        const nextExpended = { ...prev.expendedResources };
        if (options.expendUse && wsRes) {
          const cur = nextExpended['druid-wild-shape'] ?? 0;
          nextExpended['druid-wild-shape'] = Math.min(wsRes.max, cur + 1);
        }
        const nextTempHp = options.applyTempHp
          ? Math.max(Math.max(0, prev.tempHp || 0), limits.tempHp)
          : prev.tempHp;
        return {
          ...prev,
          activeWildShapeFormId: form.monsterId,
          tempHp: nextTempHp,
          expendedResources: nextExpended,
        };
      });
      const parts = [`Transformed into ${form.name} (CR ${form.cr})`];
      if (options.applyTempHp && limits.tempHp > 0) parts.push(`+${limits.tempHp} Temp HP`);
      if (options.expendUse) parts.push('1 Wild Shape expended');
      flashStatus(`${parts.join(' · ')}.`, 4500);
    },
    [isReadOnlySheet, sheet, updateCharacter, flashStatus]
  );

  const handleRevertWildShape = useCallback(() => {
    if (isReadOnlySheet) return;
    updateCharacter((prev) => ({
      ...prev,
      activeWildShapeFormId: null,
    }));
    flashStatus('Reverted from Wild Shape.', 3000);
  }, [isReadOnlySheet, updateCharacter, flashStatus]);

  const handleIncrementRelentlessRageDc = useCallback(() => {
    if (isReadOnlySheet) return;
    let nextDc = 15;
    updateCharacter((prev) => {
      nextDc = incrementRelentlessRageDc(prev.relentlessRageDc);
      return {
        ...prev,
        relentlessRageDc: nextDc,
      };
    });
    flashStatus(`Relentless Rage DC increased to ${nextDc} (resets to DC 10 on Short/Long Rest).`, 4000);
  }, [isReadOnlySheet, updateCharacter, flashStatus]);

  const handleResetRelentlessRageDc = useCallback(() => {
    if (isReadOnlySheet) return;
    updateCharacter((prev) => ({
      ...prev,
      relentlessRageDc: 10,
    }));
    flashStatus('Relentless Rage DC reset to 10.', 3000);
  }, [isReadOnlySheet, updateCharacter, flashStatus]);

  const handleUsePersistentRage = useCallback(() => {
    if (isReadOnlySheet) return;
    let didRefill = false;
    updateCharacter((prev) => {
      const res = applyPersistentRageRefill(prev.expendedResources ?? {});
      if (!res.changed) return prev;
      didRefill = true;
      return {
        ...prev,
        expendedResources: res.nextExpendedResources,
      };
    });
    if (didRefill) {
      flashStatus('Persistent Rage used: all Rage uses restored (1/Long Rest).', 4500);
    }
  }, [isReadOnlySheet, updateCharacter, flashStatus]);

  const handleSendCharacterCompanionToInitiative = useCallback(
    async (
      comp: CharacterCompanion,
      computed: { ac: number; maxHp: number; monsterId?: string }
    ) => {
      if (!activeCharacterCampaign || !canEditCampaign(activeCharacterCampaign, currentUsername)) {
        return;
      }
      const initState = activeCharacterCampaign.initiative_state;
      const roll = Math.floor(Math.random() * 20) + 1;
      const activeId = initState.combatants[initState.activeIndex]?.id ?? null;
      const newCombatant: InitiativeCombatant = {
        id: generateCharacterId(),
        name: comp.name,
        initiative: roll,
        initModifier: 0,
        type: 'companion',
        isPc: false,
        ...(computed.monsterId ? { monsterId: computed.monsterId } : {}),
        maxHp: computed.maxHp,
        currentHp: Math.min(computed.maxHp, comp.currentHp),
        ...(comp.tempHp > 0 ? { tempHp: comp.tempHp } : {}),
        ac: computed.ac,
        conditions: [],
        ...(comp.summonSource === 'wild-companion' || comp.templateId === 'wild-companion'
          ? { notes: 'Wild Companion (Fey)' }
          : comp.notes
            ? { notes: comp.notes }
            : {}),
      };
      const sorted = [...initState.combatants, newCombatant].sort((a, b) => {
        if (b.initiative !== a.initiative) return b.initiative - a.initiative;
        return (b.initModifier ?? 0) - (a.initModifier ?? 0);
      });
      const nextActiveIndex = activeId
        ? Math.max(0, sorted.findIndex((c) => c.id === activeId))
        : 0;
      const nextInit: InitiativeState = {
        ...initState,
        activeIndex: nextActiveIndex,
        combatants: sorted,
      };
      const optimistic: CampaignRecord = {
        ...activeCharacterCampaign,
        initiative_state: nextInit,
        updated_at: new Date().toISOString(),
      };
      setCampaigns((prev) => prev.map((c) => (c.id === optimistic.id ? optimistic : c)));
      const res = await saveCampaignInitiative(activeCharacterCampaign, nextInit);
      setCampaigns((prev) => prev.map((c) => (c.id === res.campaign.id ? res.campaign : c)));
      flashStatus(
        res.warning ??
          `Sent ${comp.name} to ${activeCharacterCampaign.name} Initiative (rolled ${roll}).`,
        4000
      );
    },
    [activeCharacterCampaign, currentUsername, flashStatus]
  );

  const handleToggleEquip = useCallback(
    (instanceId: string, item?: CompendiumItem) => {
      if (!compendium) return;
      updateCharacter((prev) => {
        const target = prev.inventory.find((e) => e.instanceId === instanceId);
        if (!target) return prev;
        const willEquip = !target.equipped;
        const targetMeta =
          item ??
          compendium.items.find((i) => i.id === target.itemId) ??
          prev.customItems.find((c) => c.id === target.itemId);

        return {
          ...prev,
          inventory: prev.inventory.map((entry) => {
            if (entry.instanceId === instanceId) {
              return { ...entry, equipped: willEquip };
            }
            if (
              willEquip &&
              targetMeta &&
              (targetMeta.category === 'armor' || targetMeta.category === 'shield')
            ) {
              const otherMeta =
                compendium.items.find((i) => i.id === entry.itemId) ??
                prev.customItems.find((c) => c.id === entry.itemId);
              if (otherMeta && otherMeta.category === targetMeta.category) {
                return { ...entry, equipped: false };
              }
            }
            return entry;
          }),
        };
      });
    },
    [compendium, updateCharacter]
  );

  const handleUpdateQuantity = useCallback(
    (instanceId: string, delta: number) => {
      updateCharacter((prev) => {
        const nextInventory = prev.inventory
          .map((e) =>
            e.instanceId === instanceId ? { ...e, quantity: e.quantity + delta } : e
          )
          .filter((e) => e.quantity > 0);
        // U9: Prune unreferenced customItems when their last inventory entry is removed
        const remainingIds = new Set(nextInventory.map((e) => e.itemId));
        return {
          ...prev,
          inventory: nextInventory,
          customItems: prev.customItems.filter((c) => remainingIds.has(c.id)),
        };
      });
    },
    [updateCharacter]
  );

  const handleRemoveItem = useCallback(
    (instanceId: string) => {
      updateCharacter((prev) => {
        const nextInventory = prev.inventory.filter((e) => e.instanceId !== instanceId);
        // U9: Prune unreferenced customItems when their last inventory entry is deleted
        const remainingIds = new Set(nextInventory.map((e) => e.itemId));
        return {
          ...prev,
          inventory: nextInventory,
          customItems: prev.customItems.filter((c) => remainingIds.has(c.id)),
        };
      });
    },
    [updateCharacter]
  );

  const handleUpdateCurrency = useCallback(
    (key: keyof CurrencyPouch, value: number) => {
      updateCharacter((prev) => ({
        ...prev,
        currency: {
          ...prev.currency,
          [key]: value,
        },
      }));
    },
    [updateCharacter]
  );

  const handleToggleSelection = useCallback(
    (
      slotId: string,
      optionId: string,
      maxSelections: number,
      disabledOptionIdsList?: string[]
    ) => {
      const disabledOptionIds = new Set(disabledOptionIdsList ?? []);

      updateCharacter((prev) => {
        const existing = prev.choices.selections[slotId] ?? [];
        let next: string[];

        if (existing.includes(optionId)) {
          next = existing.filter((id) => id !== optionId);
        } else {
          // U8: Prune overlapping disabled/fixed selections so they never permanently lock out replacement picks
          const cleaned = existing.filter((id) => !disabledOptionIds.has(id));
          if (maxSelections === 1) {
            next = [optionId];
          } else if (cleaned.length < maxSelections) {
            next = [...cleaned, optionId];
          } else {
            next = cleaned;
          }
        }

        return {
          ...prev,
          choices: {
            ...prev.choices,
            selections: {
              ...prev.choices.selections,
              [slotId]: next,
            },
          },
        };
      });
    },
    [updateCharacter]
  );

  const handleUpdateAsi = useCallback(
    (slotId: string, value: AsiChoiceValue) => {
      updateCharacter((prev) => ({
        ...prev,
        choices: {
          ...prev.choices,
          asiChoices: {
            ...prev.choices.asiChoices,
            [slotId]: value,
          },
        },
      }));
    },
    [updateCharacter]
  );

  const handleUpdateBackgroundAbility = useCallback(
    (value: BackgroundAbilityBonusChoice) => {
      updateCharacter((prev) => ({
        ...prev,
        choices: {
          ...prev.choices,
          backgroundAbilityBonus: value,
        },
      }));
    },
    [updateCharacter]
  );

  const handleUpdateBonusFeatAbility = useCallback(
    (ability: AbilityKey) => {
      updateCharacter((prev) => ({
        ...prev,
        choices: {
          ...prev.choices,
          bonusFeatAbility: ability,
        },
      }));
    },
    [updateCharacter]
  );

  const handleSave = useCallback(async () => {
    if (!character || isReadOnlySheet) return;
    cancelPendingRpAutoSave();
    // U2: Track edit version so edits typed while the save request is in flight are never clobbered
    const saveVersion = editVersionRef.current;
    const savedCharId = character.id;
    const prevBaseline = savedBaselineRef.current;
    vitalsInFlightRef.current[savedCharId] = (vitalsInFlightRef.current[savedCharId] ?? 0) + 1;
    setIsBusy(true);
    try {
      const res = await saveCharacter(character, currentUsername);
      setStorageMode(res.backend);
      recordSavedSignature(res.record);
      const unchangedLive =
        editVersionRef.current === saveVersion &&
        latestCharacterRef.current?.id === savedCharId &&
        !res.detachedFromMissingCampaign;
      const recordForList: StoredCharacterRecord =
        unchangedLive && latestCharacterRef.current
          ? { ...res.record, data: latestCharacterRef.current }
          : res.record;
      const nextRecords = [
        recordForList,
        ...savedCharactersRef.current.filter((r) => r.id !== res.record.id),
      ];
      savedCharactersRef.current = nextRecords;
      setSavedCharacters(nextRecords);
      if (latestCharacterRef.current?.id === savedCharId) {
        if (!isPersistedRef.current) {
          urlSyncModeRef.current = 'replace';
          isPersistedRef.current = true;
          setIsPersisted(true);
        }
        if (editVersionRef.current === saveVersion) {
          savedVersionRef.current = saveVersion;
          setSavedVersion(saveVersion);
          savedBaselineRef.current =
            unchangedLive && latestCharacterRef.current
              ? latestCharacterRef.current
              : res.record.data;
          if (res.detachedFromMissingCampaign) {
            latestCharacterRef.current = res.record.data;
            setCharacter(res.record.data);
          }
        } else {
          savedBaselineRef.current = res.record.data;
        }
      }

      if (res.detachedFromMissingCampaign && res.detachedCampaignId) {
        const deadId = res.detachedCampaignId;
        pruneLocalCampaignIds([deadId]);
        setCampaigns((prev) => prev.filter((c) => c.id !== deadId));
        detachPrunedCampaignsInMemory([deadId]);
      }

      setAutoSaveStatus(res.warning ? 'error' : 'saved');
      if (!res.warning && (!prevBaseline || haveCombatVitalsChanged(prevBaseline, res.record.data))) {
        broadcastSavedVitals(res.record);
      }

      if (res.notice) {
        flashStatus(res.notice, 6500);
      } else if (res.warning) {
        flashStatus(res.warning, 6500);
      } else {
        flashStatus(
          `Saved "${res.record.name}" to ${res.backend === 'supabase' ? 'Supabase' : 'Local Storage'}.`
        );
      }
    } finally {
      vitalsInFlightRef.current[savedCharId] = Math.max(
        0,
        (vitalsInFlightRef.current[savedCharId] ?? 1) - 1
      );
      setIsBusy(false);
    }
  }, [
    character,
    isReadOnlySheet,
    cancelPendingRpAutoSave,
    currentUsername,
    recordSavedSignature,
    broadcastSavedVitals,
    detachPrunedCampaignsInMemory,
    flashStatus,
  ]);

  const handleReload = useCallback(async () => {
    if (
      hasUnsavedChanges &&
      !window.confirm('You have unsaved changes. Reload and discard them?')
    ) {
      return;
    }
    cancelPendingRpAutoSave();
    setIsBusy(true);
    try {
      const res = await listCharacters(currentUsername);
      const previouslySaved = character
        ? savedCharacters.some((r) => r.id === character.id)
        : false;
      setSavedCharacters(res.records);
      setStorageMode(res.backend);
      let deletedOpenCharName: string | null = null;
      if (character) {
        const refreshed = res.records.find((r) => r.id === character.id);
        if (refreshed) {
          setCleanCharacter(refreshed.data);
          setConcentrationPrompt(null);
        } else if (previouslySaved && compendium) {
          // U4: Handle open character having been deleted remotely
          deletedOpenCharName = character.name;
          const fallback = res.records.find((r) =>
            isVisibleStandaloneCharacter(r, currentUsername)
          );
          if (fallback) {
            setCleanCharacter(fallback.data);
          } else {
            const fresh: CharacterState = {
              ...createDefaultCharacter(compendium, '2024'),
              campaignId: null,
              ownerUsername: currentUsername,
              editorUsernames: [],
            };
            setDraftCharacter(fresh);
          }
          if (viewMode === 'campaigns' && campaignSubTab === 'sheet') {
            setCampaignSubTab('roster');
          }
          setConcentrationPrompt(null);
        }
      }
      const userCampIds = getUserCharacterCampaignIds(res.records, currentUsername);
      const campRes = await listUserCampaigns(currentUsername, userCampIds);
      setCampaigns(campRes.campaigns);
      if (campRes.prunedCampaignIds.length > 0) {
        detachPrunedCampaignsInMemory(campRes.prunedCampaignIds);
      }
      if (activeCampaignId && !campRes.campaigns.some((c) => c.id === activeCampaignId)) {
        setActiveCampaignId(null);
        setCampaignSubTab('roster');
      }

      flashStatus(
        deletedOpenCharName
          ? `"${deletedOpenCharName}" was deleted remotely and removed from view.`
          : res.warning ??
              campRes.warning ??
              `Loaded ${res.records.length} character${res.records.length === 1 ? '' : 's'} & ${campRes.campaigns.length} campaign${campRes.campaigns.length === 1 ? '' : 's'}.`,
        deletedOpenCharName || res.warning || campRes.warning ? 6000 : 3500
      );
    } finally {
      setIsBusy(false);
    }
  }, [
    character,
    compendium,
    savedCharacters,
    viewMode,
    campaignSubTab,
    currentUsername,
    activeCampaignId,
    hasUnsavedChanges,
    cancelPendingRpAutoSave,
    detachPrunedCampaignsInMemory,
    flashStatus,
  ]);

  const handleSelectCharacter = useCallback(
    (id: string) => {
      if (id === character?.id) return;
      if (
        hasUnsavedChanges &&
        !window.confirm('You have unsaved changes. Switch characters and discard them?')
      ) {
        return;
      }
      const found = savedCharacters.find((r) => r.id === id);
      if (found) {
        cancelPendingRpAutoSave();
        setCleanCharacter(found.data);
        setConcentrationPrompt(null);
        setSheetMode(readStoredSheetMode() ?? 'play');
        flashStatus(`Loaded "${found.name}".`);
      }
    },
    [
      character?.id,
      hasUnsavedChanges,
      savedCharacters,
      cancelPendingRpAutoSave,
      setCleanCharacter,
      flashStatus,
    ]
  );

  const handleCreateNew = useCallback(() => {
    if (
      hasUnsavedChanges &&
      !window.confirm('You have unsaved changes. Create a new character and discard them?')
    ) {
      return;
    }
    if (!compendium) {
      void triggerCompendiumLoad();
    }
    cancelPendingRpAutoSave();
    const next: CharacterState = {
      ...createDefaultCharacter(compendium, character?.ruleset ?? '2024'),
      campaignId: null,
      ownerUsername: currentUsername,
      editorUsernames: [],
    };
    setDraftCharacter(next);
    setConcentrationPrompt(null);
    setSheetMode('edit');
  }, [
    compendium,
    triggerCompendiumLoad,
    character?.ruleset,
    currentUsername,
    hasUnsavedChanges,
    cancelPendingRpAutoSave,
    setDraftCharacter,
  ]);

  const handleDelete = useCallback(async () => {
    if (!character || !canManageActiveCharacter) return;
    if (!window.confirm(`Delete "${character.name}" permanently?`)) return;
    cancelPendingRpAutoSave();
    setIsBusy(true);
    try {
      const res = await deleteCharacter(character.id);
      setStorageMode(res.backend);
      const remaining = savedCharacters.filter((r) => r.id !== character.id);
      setSavedCharacters(remaining);
      setConcentrationPrompt(null);

      if (viewMode === 'campaigns' && activeCampaignId) {
        setCampaignSubTab('roster');
      }

      const fallback = remaining.find((r) => isVisibleStandaloneCharacter(r, currentUsername));
      if (fallback) {
        setCleanCharacter(fallback.data);
      } else {
        const fresh: CharacterState = {
          ...createDefaultCharacter(compendium, '2024'),
          campaignId: null,
          ownerUsername: currentUsername,
          editorUsernames: [],
        };
        setDraftCharacter(fresh);
      }
      flashStatus(res.warning ?? `Deleted "${character.name}".`);
    } finally {
      setIsBusy(false);
    }
  }, [
    character,
    compendium,
    canManageActiveCharacter,
    cancelPendingRpAutoSave,
    savedCharacters,
    viewMode,
    activeCampaignId,
    currentUsername,
    flashStatus,
  ]);

  // --- Campaign & Username Handlers ---
  const handleChangeUsername = useCallback(
    async (nextUser: string) => {
      if (nextUser.trim().toLowerCase() === currentUsername.trim().toLowerCase()) return;
      if (
        hasUnsavedChanges &&
        !window.confirm('You have unsaved changes. Switch user and discard them?')
      ) {
        return;
      }
      // U1: Actually discard unsaved changes on confirmed user switch
      if (hasUnsavedChanges) discardUnsavedChanges();
      else cancelPendingRpAutoSave();
      const savedUser = setStoredUsername(nextUser);
      setCurrentUsername(savedUser);
      setIsBusy(true);
      try {
        // B1: Clear cached Supabase data from the previous user when switching @Username
        if (getStorageMode() === 'supabase') {
          clearLocalCampaignCache();
          clearLocalCharacterCache();
        }
        const charRes = await listCharacters(savedUser);
        const latestRecords = charRes.records;
        setSavedCharacters(latestRecords);
        setStorageMode(charRes.backend);

        const userCampIds = getUserCharacterCampaignIds(latestRecords, savedUser);
        const campRes = await listUserCampaigns(savedUser, userCampIds);
        setCampaigns(campRes.campaigns);
        if (campRes.prunedCampaignIds.length > 0) {
          detachPrunedCampaignsInMemory(campRes.prunedCampaignIds);
        }

        // Guard active campaign selection: clear if the switched user is not a member
        const stillInActiveCampaign =
          activeCampaignId !== null && campRes.campaigns.some((c) => c.id === activeCampaignId);
        if (activeCampaignId && !stillInActiveCampaign) {
          setActiveCampaignId(null);
          setCampaignSubTab('roster');
        }

        // If user switched username from a Not Found recovery screen, retry resolving the URL
        if (routeNotFoundRef.current) {
          const nextVisibleCampaigns = campRes.campaigns.filter((c) =>
            isCampaignMember(c, savedUser, userCampIds)
          );
          const currentUrlRoute = parseRoute(window.location.pathname, window.location.search);
          applyResolvedRoute(currentUrlRoute, latestRecords, nextVisibleCampaigns, 'boot');
        }

        // Ensure the loaded character is visible to the switched user
        if (compendium && (viewMode === 'standalone' || !stillInActiveCampaign)) {
          const currentSaved = character
            ? latestRecords.find((r) => r.id === character.id)
            : null;
          const keepCurrent =
            currentSaved &&
            (!currentSaved.campaign_id
              ? isVisibleStandaloneCharacter(currentSaved, savedUser)
              : stillInActiveCampaign);
          if (keepCurrent && currentSaved) {
            // Refresh clean snapshot so any discarded edits cannot linger
            setCleanCharacter(currentSaved.data);
          } else {
            const nextVisible = latestRecords.find((r) =>
              isVisibleStandaloneCharacter(r, savedUser)
            );
            if (nextVisible) {
              setCleanCharacter(nextVisible.data);
            } else {
              const fresh: CharacterState = {
                ...createDefaultCharacter(compendium, '2024'),
                campaignId: null,
                ownerUsername: savedUser,
                editorUsernames: [],
              };
              setDraftCharacter(fresh);
            }
            setConcentrationPrompt(null);
          }
        }

        flashStatus(`Switched active user to @${savedUser}.`);
      } finally {
        setIsBusy(false);
      }
    },
    [
      currentUsername,
      hasUnsavedChanges,
      discardUnsavedChanges,
      cancelPendingRpAutoSave,
      activeCampaignId,
      viewMode,
      compendium,
      character,
      detachPrunedCampaignsInMemory,
      applyResolvedRoute,
      flashStatus,
    ]
  );

  const handleGoHome = useCallback(() => {
    if (
      hasUnsavedChanges &&
      !window.confirm('You have unsaved changes. Return Home and discard them?')
    ) {
      return;
    }
    if (hasUnsavedChanges) discardUnsavedChanges();
    else cancelPendingRpAutoSave();
    setRouteNotFound(null);
    setPendingJoinCode(null);
    setActiveCampaignId(null);
    setCampaignSubTab('roster');
    setConcentrationPrompt(null);
    setViewMode('campaigns');
  }, [hasUnsavedChanges, discardUnsavedChanges, cancelPendingRpAutoSave]);

  const handleChangeViewMode = useCallback(
    (nextMode: AppViewMode) => {
      if (routeNotFoundRef.current) {
        setRouteNotFound(null);
        setPendingJoinCode(null);
        if (nextMode === 'standalone') {
          if (!compendium) {
            void triggerCompendiumLoad();
          }
          const standalone = savedCharacters.find((r) =>
            isVisibleStandaloneCharacter(r, currentUsername)
          );
          if (standalone) {
            setCleanCharacter(standalone.data);
          } else {
            const fresh: CharacterState = {
              ...createDefaultCharacter(compendium, '2024'),
              campaignId: null,
              ownerUsername: currentUsername,
              editorUsernames: [],
            };
            setDraftCharacter(fresh);
          }
          setActiveCampaignId(null);
          setViewMode('standalone');
          return;
        }
        setActiveCampaignId(null);
        setCampaignSubTab('roster');
        setViewMode('campaigns');
        return;
      }

      if (nextMode === viewMode) {
        if (nextMode === 'campaigns' && (activeCampaignId || pendingJoinCode)) {
          if (
            hasUnsavedChanges &&
            !window.confirm('You have unsaved changes. Leave sheet and discard them?')
          ) {
            return;
          }
          if (hasUnsavedChanges) discardUnsavedChanges();
          else cancelPendingRpAutoSave();
          setPendingJoinCode(null);
          setActiveCampaignId(null);
          setCampaignSubTab('roster');
        }
        return;
      }
      if (
        hasUnsavedChanges &&
        !window.confirm('You have unsaved changes. Switch views and discard them?')
      ) {
        return;
      }
      if (hasUnsavedChanges) discardUnsavedChanges();
      else cancelPendingRpAutoSave();
      setPendingJoinCode(null);
      if (nextMode === 'standalone') {
        if (!compendium) {
          void triggerCompendiumLoad();
        }
        const standalone = savedCharacters.find((r) =>
          isVisibleStandaloneCharacter(r, currentUsername)
        );
        if (standalone) {
          setCleanCharacter(standalone.data);
        } else if (character?.campaignId) {
          const fresh: CharacterState = {
            ...createDefaultCharacter(compendium, '2024'),
            campaignId: null,
            ownerUsername: currentUsername,
            editorUsernames: [],
          };
          setDraftCharacter(fresh);
        }
      }
      setConcentrationPrompt(null);
      setViewMode(nextMode);
    },
    [
      viewMode,
      activeCampaignId,
      pendingJoinCode,
      hasUnsavedChanges,
      discardUnsavedChanges,
      cancelPendingRpAutoSave,
      compendium,
      triggerCompendiumLoad,
      savedCharacters,
      character?.campaignId,
      currentUsername,
      setCleanCharacter,
    ]
  );

  const handleCreateCampaign = useCallback(
    async (name: string): Promise<boolean> => {
      setCampaignError(null);
      setIsBusy(true);
      try {
        const res = await createCampaign(name, currentUsername);
        if (!res.campaign) {
          const errMsg = res.error ?? 'Failed to create campaign.';
          setCampaignError(errMsg);
          flashStatus(errMsg, 7000);
          return false;
        }
        setCampaigns((prev) => [res.campaign!, ...prev.filter((c) => c.id !== res.campaign!.id)]);
        setActiveCampaignId(res.campaign.id);
        setCampaignSubTab('roster');
        flashStatus(
          `Created campaign "${res.campaign.name}" — Join Code: ${res.campaign.join_code}`
        );
        return true;
      } finally {
        setIsBusy(false);
      }
    },
    [currentUsername, flashStatus]
  );

  const handleJoinCampaign = useCallback(
    async (code: string): Promise<boolean> => {
      setCampaignError(null);
      setIsBusy(true);
      try {
        const res = await joinCampaignByCode(code, currentUsername);
        if (!res.campaign) {
          const errMsg = res.error ?? 'Could not find campaign.';
          setCampaignError(errMsg);
          flashStatus(errMsg, 6000);
          return false;
        }
        setCampaigns((prev) => [res.campaign!, ...prev.filter((c) => c.id !== res.campaign!.id)]);
        const charRes = await listCharacters(currentUsername);
        setSavedCharacters(charRes.records);
        setPendingJoinCode(null);
        setRouteNotFound(null);
        setActiveCampaignId(res.campaign.id);
        setCampaignSubTab('roster');
        flashStatus(`Joined campaign "${res.campaign.name}".`);
        return true;
      } finally {
        setIsBusy(false);
      }
    },
    [currentUsername, flashStatus]
  );

  const handleRenameCampaign = useCallback(
    async (newName: string) => {
      if (!activeCampaign || !isPrimaryDm(activeCampaign, currentUsername)) return;
      setIsBusy(true);
      try {
        const res = await renameCampaign(activeCampaign, newName);
        setCampaigns((prev) => prev.map((c) => (c.id === res.campaign.id ? res.campaign : c)));
        flashStatus(res.warning ?? `Renamed campaign to "${res.campaign.name}".`);
      } finally {
        setIsBusy(false);
      }
    },
    [activeCampaign, currentUsername, flashStatus]
  );

  const handleUpdateCampaignEditors = useCallback(
    async (editorUsernames: string[]): Promise<boolean> => {
      if (!activeCampaign || !isPrimaryDm(activeCampaign, currentUsername)) return false;
      setIsBusy(true);
      try {
        const res = await updateCampaignEditors(activeCampaign, editorUsernames);
        if (!res.campaign) {
          flashStatus(res.error ?? 'Failed to update campaign editors.', 6500);
          return false;
        }
        setCampaigns((prev) => prev.map((c) => (c.id === res.campaign!.id ? res.campaign! : c)));
        flashStatus('Updated campaign editor permissions.');
        return true;
      } finally {
        setIsBusy(false);
      }
    },
    [activeCampaign, currentUsername, flashStatus]
  );

  const handleUpdateCampaignAllowedSources = useCallback(
    async (allowedSources: string[] | null): Promise<boolean> => {
      if (!activeCampaign || !canEditCampaign(activeCampaign, currentUsername)) return false;

      const campaignId = activeCampaign.id;
      const normalizedNext = normalizeAllowedSources(allowedSources);
      const existingInFlight = sourcesInFlightRef.current;
      const rollbackSources =
        existingInFlight && existingInFlight.campaignId === campaignId && existingInFlight.count > 0
          ? existingInFlight.rollbackSources
          : activeCampaign.allowed_sources;

      sourcesInFlightRef.current = {
        campaignId,
        count:
          existingInFlight && existingInFlight.campaignId === campaignId
            ? existingInFlight.count + 1
            : 1,
        rollbackSources,
      };
      const seq = sourcesSaveSeqRef.current + 1;
      sourcesSaveSeqRef.current = seq;

      // Optimistically update local state immediately so CampaignView, InitiativeTracker,
      // QuickSearch, and Character Builder reflect the change right away
      setCampaigns((prev) =>
        prev.map((c) => (c.id === campaignId ? { ...c, allowed_sources: normalizedNext } : c))
      );

      try {
        const res = await updateCampaignAllowedSources(activeCampaign, normalizedNext);
        if (sourcesSaveSeqRef.current !== seq) {
          return Boolean(res.campaign);
        }
        if (!res.campaign) {
          // Revert optimistic change on Supabase write failure
          setCampaigns((prev) =>
            prev.map((c) =>
              c.id === campaignId ? { ...c, allowed_sources: rollbackSources } : c
            )
          );
          flashStatus(res.error ?? 'Failed to update allowed sourcebooks.', 6500);
          return false;
        }
        setCampaigns((prev) => prev.map((c) => (c.id === res.campaign!.id ? res.campaign! : c)));
        return true;
      } finally {
        const cur = sourcesInFlightRef.current;
        if (cur && cur.campaignId === campaignId) {
          const remaining = cur.count - 1;
          sourcesInFlightRef.current = remaining > 0 ? { ...cur, count: remaining } : null;
        }
      }
    },
    [activeCampaign, currentUsername, flashStatus]
  );

  const handleSaveCampaignSharedData = useCallback(
    async (
      nextShared: CampaignSharedData,
      changedKeys?: Array<keyof CampaignSharedData>
    ): Promise<boolean> => {
      if (!activeCampaign) return false;
      if (!isCampaignMember(activeCampaign, currentUsername, userCharacterCampaignIds)) {
        flashStatus('You must be a member of this campaign to update shared data.', 5000);
        return false;
      }
      const isDmOrCoDm = canEditCampaign(activeCampaign, currentUsername);
      const touchesDmOnly =
        changedKeys
          ? changedKeys.includes('dmNotes') ||
            changedKeys.includes('handouts') ||
            changedKeys.includes('encounterPresets') ||
            changedKeys.includes('companions')
          : nextShared.dmNotes !== activeCampaign.shared_data.dmNotes ||
            JSON.stringify(nextShared.handouts) !== JSON.stringify(activeCampaign.shared_data.handouts) ||
            JSON.stringify(nextShared.encounterPresets ?? []) !==
              JSON.stringify(activeCampaign.shared_data.encounterPresets ?? []) ||
            JSON.stringify(nextShared.companions ?? []) !==
              JSON.stringify(activeCampaign.shared_data.companions ?? []);
      if (touchesDmOnly && !isDmOrCoDm) {
        flashStatus('Only the DM or Co-DMs can modify DM Notes, Handouts, Companions, or Encounter Presets.', 5000);
        return false;
      }

      const previousCampaign = activeCampaign;
      const updatedAt = new Date().toISOString();

      // Detect any companion whose currentHp or tempHp changed so we broadcast instantly
      const prevCompById = new Map(
        (previousCampaign.shared_data.companions ?? []).map((comp) => [comp.id, comp])
      );
      const changedCompanionVitals = (nextShared.companions ?? []).filter((comp) => {
        const prevComp = prevCompById.get(comp.id);
        return (
          prevComp !== undefined &&
          (prevComp.currentHp !== comp.currentHp || prevComp.tempHp !== comp.tempHp)
        );
      });

      for (const comp of changedCompanionVitals) {
        companionVitalsInFlightRef.current[comp.id] =
          (companionVitalsInFlightRef.current[comp.id] ?? 0) + 1;
      }

      const optimistic: CampaignRecord = {
        ...activeCampaign,
        shared_data: nextShared,
        updated_at: updatedAt,
      };
      setCampaigns((prev) => prev.map((c) => (c.id === optimistic.id ? optimistic : c)));

      const syncHandle = campaignSyncHandleRef.current;
      if (syncHandle && changedCompanionVitals.length > 0) {
        for (const comp of changedCompanionVitals) {
          void syncHandle.broadcastCompanionVitals({
            campaignId: previousCampaign.id,
            companionId: comp.id,
            currentHp: comp.currentHp,
            tempHp: comp.tempHp,
            updatedAt,
          });
        }
      }

      try {
        const res = await saveCampaignSharedData(previousCampaign, nextShared, {
          changedKeys,
          currentUsername,
        });
        // Decrement in-flight counts before patching state so we can tell if a newer click is still pending
        for (const comp of changedCompanionVitals) {
          const nextCount = (companionVitalsInFlightRef.current[comp.id] ?? 1) - 1;
          if (nextCount <= 0) delete companionVitalsInFlightRef.current[comp.id];
          else companionVitalsInFlightRef.current[comp.id] = nextCount;
        }
        const stillInFlight = new Set(
          changedCompanionVitals
            .filter((comp) => (companionVitalsInFlightRef.current[comp.id] ?? 0) > 0)
            .map((comp) => comp.id)
        );
        if (!res.campaign) {
          // B8: Roll back optimistic update on failure (unless superseded by a newer in-flight write)
          if (stillInFlight.size === 0) {
            setCampaigns((prev) =>
              prev.map((c) => (c.id === previousCampaign.id ? previousCampaign : c))
            );
          }
          flashStatus(res.error ?? 'Failed to save shared campaign data.', 6500);
          return false;
        }
        setCampaigns((prev) =>
          prev.map((c) => {
            if (c.id !== res.campaign!.id) return c;
            if (stillInFlight.size === 0 || !res.campaign!.shared_data.companions) {
              return res.campaign!;
            }
            const localById = new Map(
              (c.shared_data.companions ?? []).map((comp) => [comp.id, comp])
            );
            return {
              ...res.campaign!,
              shared_data: {
                ...res.campaign!.shared_data,
                companions: res.campaign!.shared_data.companions.map((comp) => {
                  if (!stillInFlight.has(comp.id)) return comp;
                  const localComp = localById.get(comp.id);
                  return localComp
                    ? { ...comp, currentHp: localComp.currentHp, tempHp: localComp.tempHp }
                    : comp;
                }),
              },
            };
          })
        );
        return true;
      } catch (err) {
        for (const comp of changedCompanionVitals) {
          const nextCount = (companionVitalsInFlightRef.current[comp.id] ?? 1) - 1;
          if (nextCount <= 0) delete companionVitalsInFlightRef.current[comp.id];
          else companionVitalsInFlightRef.current[comp.id] = nextCount;
        }
        throw err;
      }
    },
    [activeCampaign, currentUsername, userCharacterCampaignIds, flashStatus]
  );

  const handleRemoveCampaignMember = useCallback(
    async (targetUsername: string, detachCharacters: boolean): Promise<boolean> => {
      if (!activeCampaign || !isPrimaryDm(activeCampaign, currentUsername)) return false;
      setIsBusy(true);
      try {
        const res = await removeCampaignMember(
          activeCampaign,
          targetUsername,
          detachCharacters
        );
        if (!res.campaign) {
          flashStatus(res.error ?? `Failed to remove @${targetUsername}.`, 6500);
          return false;
        }
        setCampaigns((prev) => prev.map((c) => (c.id === res.campaign!.id ? res.campaign! : c)));
        const detachedSet = new Set(res.detachedCharacterIds);
        const strippedSet = new Set(res.strippedEditorCharacterIds);
        const transferredSet = new Set(res.transferredCharacterIds);
        const targetLower = targetUsername.trim().toLowerCase();
        const dmOwner = activeCampaign.dm_username;

        if (detachedSet.size > 0 || strippedSet.size > 0 || transferredSet.size > 0) {
          setSavedCharacters((prev) =>
            prev.map((rec) => {
              let nextRec = rec;
              if (strippedSet.has(rec.id)) {
                const nextEditors = rec.editor_usernames.filter(
                  (u) => u.trim().toLowerCase() !== targetLower
                );
                nextRec = {
                  ...nextRec,
                  editor_usernames: nextEditors,
                  data: { ...nextRec.data, editorUsernames: nextEditors },
                };
              }
              if (detachedSet.has(rec.id)) {
                nextRec = {
                  ...nextRec,
                  campaign_id: null,
                  data: { ...nextRec.data, campaignId: null },
                };
              }
              if (transferredSet.has(rec.id)) {
                nextRec = {
                  ...nextRec,
                  username: dmOwner,
                  data: { ...nextRec.data, ownerUsername: dmOwner },
                };
              }
              return nextRec;
            })
          );

          const cur = latestCharacterRef.current;
          if (cur && (detachedSet.has(cur.id) || strippedSet.has(cur.id) || transferredSet.has(cur.id))) {
            let nextChar = cur;
            if (strippedSet.has(cur.id)) {
              nextChar = {
                ...nextChar,
                editorUsernames: (nextChar.editorUsernames ?? []).filter(
                  (u) => u.trim().toLowerCase() !== targetLower
                ),
              };
            }
            const metaPatch: Partial<CharacterState> = {};
            if (detachedSet.has(cur.id)) {
              nextChar = { ...nextChar, campaignId: null };
              metaPatch.campaignId = null;
            }
            if (transferredSet.has(cur.id)) {
              nextChar = { ...nextChar, ownerUsername: dmOwner };
              metaPatch.ownerUsername = dmOwner;
            }
            patchOpenCharacterPreservingDirty(nextChar, metaPatch);
          }
        }
        flashStatus(
          res.detachedCharacterIds.length > 0
            ? `Removed @${targetUsername} and moved ${res.detachedCharacterIds.length} character${res.detachedCharacterIds.length === 1 ? '' : 's'} to Standalone.`
            : res.transferredCharacterIds.length > 0
              ? `Removed @${targetUsername} and transferred ${res.transferredCharacterIds.length} character${res.transferredCharacterIds.length === 1 ? '' : 's'} to @${dmOwner}.`
              : `Removed @${targetUsername} from "${activeCampaign.name}".`
        );
        return true;
      } finally {
        setIsBusy(false);
      }
    },
    [activeCampaign, currentUsername, flashStatus]
  );

  const handleRegenerateJoinCode = useCallback(async (): Promise<boolean> => {
    if (!activeCampaign || !isPrimaryDm(activeCampaign, currentUsername)) return false;
    setIsBusy(true);
    try {
      const res = await regenerateCampaignJoinCode(activeCampaign);
      if (!res.campaign) {
        flashStatus(res.error ?? 'Failed to regenerate join code.', 6500);
        return false;
      }
      setCampaigns((prev) => prev.map((c) => (c.id === res.campaign!.id ? res.campaign! : c)));
      flashStatus(`New Join Code generated: ${res.campaign.join_code}`, 5000);
      return true;
    } finally {
      setIsBusy(false);
    }
  }, [activeCampaign, currentUsername, flashStatus]);

  const handleDeleteCampaign = useCallback(async () => {
    if (!activeCampaign || !isPrimaryDm(activeCampaign, currentUsername)) return;
    if (
      !window.confirm(
        `Delete campaign "${activeCampaign.name}"? Characters in this campaign will NOT be deleted—they will move to Standalone Characters.`
      )
    ) {
      return;
    }
    setIsBusy(true);
    try {
      const deletedId = activeCampaign.id;
      const deletedName = activeCampaign.name;
      const res = await deleteCampaign(deletedId);
      if (!res.deleted) {
        flashStatus(res.error ?? res.warning ?? `Failed to delete "${deletedName}".`, 6500);
        return;
      }
      setCampaigns((prev) => prev.filter((c) => c.id !== deletedId));
      // B13: Also detach the currently loaded character + savedSnapshotJson in memory
      detachPrunedCampaignsInMemory([deletedId]);
      flashStatus(
        res.warning ?? `Deleted "${deletedName}". Linked characters moved to Standalone.`
      );
    } finally {
      setIsBusy(false);
    }
  }, [activeCampaign, currentUsername, detachPrunedCampaignsInMemory, flashStatus]);

  const handleLeaveCampaign = useCallback(async () => {
    if (!activeCampaign || isPrimaryDm(activeCampaign, currentUsername)) return;
    if (!window.confirm(`Leave campaign "${activeCampaign.name}"?`)) return;
    setIsBusy(true);
    try {
      const target = activeCampaign;
      const res = await leaveCampaign(target, currentUsername);
      if (!res.campaign) {
        flashStatus(res.error ?? `Failed to leave "${target.name}".`, 6500);
        return;
      }
      const updatedCamp = res.campaign;
      const stillHasLink = isCampaignMember(
        updatedCamp,
        currentUsername,
        userCharacterCampaignIds
      );
      if (stillHasLink) {
        setCampaigns((prev) => prev.map((c) => (c.id === updatedCamp.id ? updatedCamp : c)));
      } else {
        setCampaigns((prev) => prev.filter((c) => c.id !== target.id));
      }
      setActiveCampaignId(null);
      setCampaignSubTab('roster');
      flashStatus(
        stillHasLink
          ? `Removed from "${target.name}" members (still listed while you have a character or editor role in it).`
          : `Left "${target.name}".`,
        stillHasLink ? 6000 : 3500
      );
    } finally {
      setIsBusy(false);
    }
  }, [activeCampaign, currentUsername, userCharacterCampaignIds, flashStatus]);

  const handleImportCampaignBackup = useCallback(
    async (
      backup: ParsedCampaignBackup,
      options: { campaignName: string; includeCharacters: boolean }
    ): Promise<boolean> => {
      setCampaignError(null);
      setIsBusy(true);
      try {
        // Ensure spell-level lookup is initialized before normalizing bundled characters
        if (!compendium && options.includeCharacters && backup.characters.length > 0) {
          await triggerCompendiumLoad();
        }
        const prepared = prepareImportedCampaign(backup, {
          campaignName: options.campaignName,
          currentUsername,
          includeCharacters: options.includeCharacters,
        });
        const createdRes = await createCampaignFromBackup(
          {
            name: prepared.campaignName,
            allowedSources: prepared.allowedSources,
            sharedData: prepared.sharedData,
            initiativeState: prepared.initiativeState,
          },
          currentUsername
        );
        if (createdRes.error || !createdRes.campaign) {
          setCampaignError(createdRes.error ?? 'Failed to import campaign backup.');
          return false;
        }
        const createdCampaign = createdRes.campaign;
        setCampaigns((prev) => [
          createdCampaign,
          ...prev.filter((c) => c.id !== createdCampaign.id),
        ]);

        let importedCharCount = 0;
        if (options.includeCharacters && prepared.characters.length > 0) {
          const newRecords: StoredCharacterRecord[] = [];
          for (const bundledChar of prepared.characters) {
            const linkedChar: CharacterState = {
              ...bundledChar,
              campaignId: createdCampaign.id,
            };
            const saveRes = await saveCharacter(linkedChar, currentUsername);
            setStorageMode(saveRes.backend);
            recordSavedSignature(saveRes.record);
            newRecords.push(saveRes.record);
            importedCharCount += 1;
          }
          if (newRecords.length > 0) {
            const importedIds = new Set(newRecords.map((r) => r.id));
            const nextSaved = [
              ...newRecords,
              ...savedCharactersRef.current.filter((r) => !importedIds.has(r.id)),
            ];
            savedCharactersRef.current = nextSaved;
            setSavedCharacters(nextSaved);
          }
        }

        setActiveCampaignId(createdCampaign.id);
        setCampaignSubTab('roster');
        flashStatus(
          importedCharCount > 0
            ? `Imported "${createdCampaign.name}" with ${importedCharCount} character${importedCharCount === 1 ? '' : 's'}.`
            : `Imported "${createdCampaign.name}".`,
          5000
        );
        return true;
      } finally {
        setIsBusy(false);
      }
    },
    [compendium, triggerCompendiumLoad, currentUsername, recordSavedSignature, flashStatus]
  );

  const handleRestoreCampaignBackup = useCallback(
    async (backup: ParsedCampaignBackup): Promise<boolean> => {
      if (!activeCampaign) return false;
      if (!isPrimaryDm(activeCampaign, currentUsername)) {
        flashStatus('Only the primary DM can restore shared data from a backup.', 5000);
        return false;
      }
      setIsBusy(true);
      try {
        const activeCampChars = savedCharactersRef.current.filter(
          (r) => r.campaign_id === activeCampaign.id
        );
        const restored = prepareRestoredSharedData(backup, activeCampChars);
        const res = await restoreCampaignBackupData(activeCampaign, restored);
        setCampaigns((prev) => prev.map((c) => (c.id === res.campaign.id ? res.campaign : c)));
        flashStatus(
          res.warning ?? `Restored shared data from "${backup.campaignName}" into "${activeCampaign.name}".`,
          5000
        );
        return true;
      } finally {
        setIsBusy(false);
      }
    },
    [activeCampaign, currentUsername, flashStatus]
  );

  const handleCreateCharacterInCampaign = useCallback(() => {
    if (!activeCampaign) return;
    if (
      hasUnsavedChanges &&
      !window.confirm('You have unsaved changes. Create a new campaign character and discard them?')
    ) {
      return;
    }
    if (!compendium) {
      void triggerCompendiumLoad();
    }
    cancelPendingRpAutoSave();
    const next: CharacterState = {
      ...createDefaultCharacter(compendium, '2024'),
      campaignId: activeCampaign.id,
      ownerUsername: currentUsername,
      editorUsernames: [],
    };
    setDraftCharacter(next);
    setConcentrationPrompt(null);
    setSheetMode('edit');
    setCampaignSubTab('sheet');
  }, [
    compendium,
    triggerCompendiumLoad,
    activeCampaign,
    currentUsername,
    hasUnsavedChanges,
    cancelPendingRpAutoSave,
    setDraftCharacter,
  ]);

  const handleAssignCharacterToCampaign = useCallback(
    async (characterId: string, targetCampaignId: string | null) => {
      const rec = savedCharacters.find((r) => r.id === characterId);
      if (!rec) return;
      // B3: Enforce ownership/DM authorization before reassigning or detaching
      const sourceCampaign = rec.campaign_id
        ? visibleCampaigns.find((c) => c.id === rec.campaign_id) ?? null
        : null;
      if (!canManageCharacterEditors(rec, sourceCampaign, currentUsername)) {
        flashStatus('You do not have permission to move this character.', 5000);
        return;
      }
      if (targetCampaignId !== null) {
        const destCampaign = visibleCampaigns.find((c) => c.id === targetCampaignId) ?? null;
        if (
          !destCampaign ||
          !isCampaignMember(destCampaign, currentUsername, userCharacterCampaignIds)
        ) {
          flashStatus('You must be a member of the target campaign to assign characters to it.', 5000);
          return;
        }
      }

      // U2: Never silently drop unsaved edits when moving the active character
      const isMovingActive = Boolean(character && character.id === characterId);
      let recordToMove = rec;
      if (isMovingActive && hasUnsavedChanges && character) {
        const saveFirst = window.confirm(
          `Save your unsaved edits on "${character.name}" before moving? Click OK to save & move, or Cancel to abort.`
        );
        if (!saveFirst) return;
        cancelPendingRpAutoSave();
        recordToMove = {
          ...rec,
          name: character.name.trim() || rec.name,
          data: character,
        };
      }

      setIsBusy(true);
      try {
        const res = await updateCharacterCampaign(recordToMove, targetCampaignId);
        recordSavedSignature(res.record);
        setSavedCharacters((prev) =>
          prev.map((r) => (r.id === res.record.id ? res.record : r))
        );
        if (isMovingActive) {
          setCleanCharacter(res.record.data);
          // U2: When moving the open character out of Standalone into a campaign, follow it cleanly
          if (viewMode === 'standalone' && targetCampaignId && res.record.campaign_id === targetCampaignId) {
            setViewMode('campaigns');
            setActiveCampaignId(targetCampaignId);
            setCampaignSubTab('sheet');
          }
        }
        if (res.detachedFromMissingCampaign && res.detachedCampaignId) {
          const deadId = res.detachedCampaignId;
          pruneLocalCampaignIds([deadId]);
          setCampaigns((prev) => prev.filter((c) => c.id !== deadId));
          detachPrunedCampaignsInMemory([deadId]);
        } else if (
          targetCampaignId !== null &&
          res.record.campaign_id === targetCampaignId &&
          res.record.editor_usernames.length > 0
        ) {
          const destCampaign = visibleCampaigns.find((c) => c.id === targetCampaignId) ?? null;
          if (destCampaign) {
            const syncRes = await addCampaignMembers(
              destCampaign,
              res.record.editor_usernames,
              currentUsername
            );
            if (syncRes.campaign && syncRes.added.length > 0) {
              setCampaigns((prev) =>
                prev.map((c) => (c.id === syncRes.campaign!.id ? syncRes.campaign! : c))
              );
            }
          }
        }
        const campName = campaigns.find((c) => c.id === targetCampaignId)?.name;
        const msg =
          res.notice ??
          res.warning ??
          (targetCampaignId
            ? `Assigned "${res.record.name}" to ${campName ?? 'campaign'}.`
            : `Moved "${res.record.name}" to Standalone Characters.`);
        flashStatus(msg, res.notice || res.warning ? 6500 : 3500);
      } finally {
        setIsBusy(false);
      }
    },
    [
      savedCharacters,
      visibleCampaigns,
      currentUsername,
      userCharacterCampaignIds,
      character,
      hasUnsavedChanges,
      viewMode,
      cancelPendingRpAutoSave,
      campaigns,
      detachPrunedCampaignsInMemory,
      flashStatus,
    ]
  );

  const handleUpdateCharacterEditors = useCallback(
    async (characterId: string, editorUsernames: string[]): Promise<boolean> => {
      const existingRec = savedCharacters.find((r) => r.id === characterId) ?? null;
      const targetCampaignId = existingRec?.campaign_id ?? character?.campaignId ?? null;
      const targetCampaign = targetCampaignId
        ? campaigns.find((c) => c.id === targetCampaignId) ?? null
        : null;

      if (existingRec) {
        if (!canManageCharacterEditors(existingRec, targetCampaign, currentUsername)) {
          return false;
        }
        setIsBusy(true);
        try {
          const prevEditorLowerSet = new Set(
            (existingRec.editor_usernames ?? []).map((u) => u.trim().toLowerCase())
          );
          const res = await updateCharacterEditors(existingRec, editorUsernames);
          if (!res.record) {
            flashStatus(res.error ?? 'Failed to update character editors.', 6500);
            return false;
          }
          const updatedRecord = res.record;
          recordSavedSignature(updatedRecord);
          setSavedCharacters((prev) =>
            prev.map((r) => (r.id === updatedRecord.id ? updatedRecord : r))
          );
          const curChar = latestCharacterRef.current;
          if (curChar && curChar.id === updatedRecord.id) {
            const nextChar = { ...curChar, editorUsernames: updatedRecord.editor_usernames };
            patchOpenCharacterPreservingDirty(nextChar, {
              editorUsernames: updatedRecord.editor_usernames,
            });
          }
          // Auto-sync newly added character editors into campaigns.member_usernames
          if (targetCampaign && updatedRecord.campaign_id === targetCampaign.id) {
            const newlyAddedEditors = updatedRecord.editor_usernames.filter(
              (u) => !prevEditorLowerSet.has(u.trim().toLowerCase())
            );
            if (newlyAddedEditors.length > 0) {
              const syncRes = await addCampaignMembers(
                targetCampaign,
                newlyAddedEditors,
                currentUsername
              );
              if (syncRes.campaign && syncRes.added.length > 0) {
                setCampaigns((prev) =>
                  prev.map((c) => (c.id === syncRes.campaign!.id ? syncRes.campaign! : c))
                );
              }
            }
          }
          flashStatus(`Updated share permissions for "${updatedRecord.name}".`);
          return true;
        } finally {
          setIsBusy(false);
        }
      }

      // Unsaved draft character: save it first with the requested editor list
      if (character && character.id === characterId) {
        if (!canManageCharacterEditors(character, targetCampaign, currentUsername)) {
          return false;
        }
        setIsBusy(true);
        try {
          const res = await saveCharacter(
            { ...character, editorUsernames },
            currentUsername
          );
          setStorageMode(res.backend);
          recordSavedSignature(res.record);
          setSavedCharacters((prev) => [
            res.record,
            ...prev.filter((r) => r.id !== res.record.id),
          ]);
          setCleanCharacter(res.record.data);
          if (
            targetCampaign &&
            res.record.campaign_id === targetCampaign.id &&
            res.record.editor_usernames.length > 0
          ) {
            const syncRes = await addCampaignMembers(
              targetCampaign,
              res.record.editor_usernames,
              currentUsername
            );
            if (syncRes.campaign && syncRes.added.length > 0) {
              setCampaigns((prev) =>
                prev.map((c) => (c.id === syncRes.campaign!.id ? syncRes.campaign! : c))
              );
            }
          }
          flashStatus(
            res.notice ??
              res.warning ??
              `Saved & updated share permissions for "${res.record.name}".`,
            res.notice || res.warning ? 6500 : 3500
          );
          return !res.warning;
        } finally {
          setIsBusy(false);
        }
      }

      return false;
    },
    [savedCharacters, character, campaigns, currentUsername, flashStatus]
  );

  const handleRequestCharacterTransfer = useCallback(
    async (characterId: string, toUsername: string): Promise<boolean> => {
      const existingRec = savedCharacters.find((r) => r.id === characterId) ?? null;
      const cleanTarget = toUsername.trim().replace(/^@+/, '').trim();
      if (!cleanTarget) return false;

      if (existingRec) {
        if (!isCharacterOwner(existingRec, currentUsername)) {
          flashStatus('Only the current character owner can initiate a transfer.', 5000);
          return false;
        }
        setIsBusy(true);
        try {
          const res = await requestCharacterTransfer(existingRec, currentUsername, cleanTarget);
          if (!res.record) {
            flashStatus(res.error ?? 'Failed to send transfer request.', 6500);
            return false;
          }
          const updatedRecord = res.record;
          recordSavedSignature(updatedRecord);
          setSavedCharacters((prev) =>
            prev.map((r) => (r.id === updatedRecord.id ? updatedRecord : r))
          );
          const curChar = latestCharacterRef.current;
          if (curChar && curChar.id === updatedRecord.id) {
            const nextTransfer = updatedRecord.data.pendingTransfer ?? null;
            const nextChar = { ...curChar, pendingTransfer: nextTransfer };
            patchOpenCharacterPreservingDirty(nextChar, { pendingTransfer: nextTransfer });
          }
          flashStatus(`Transfer request for "${updatedRecord.name}" sent to @${cleanTarget}.`);
          return true;
        } finally {
          setIsBusy(false);
        }
      }

      // Unsaved draft character: save it first with the pending transfer attached
      if (character && character.id === characterId && isCharacterOwner(character, currentUsername)) {
        if (cleanTarget.toLowerCase() === currentUsername.trim().toLowerCase()) {
          flashStatus('You already own this character.', 4500);
          return false;
        }
        setIsBusy(true);
        try {
          const res = await saveCharacter(
            {
              ...character,
              pendingTransfer: {
                fromUsername: character.ownerUsername ?? currentUsername,
                toUsername: cleanTarget,
                requestedAt: new Date().toISOString(),
              },
            },
            currentUsername
          );
          setStorageMode(res.backend);
          recordSavedSignature(res.record);
          setSavedCharacters((prev) => [
            res.record,
            ...prev.filter((r) => r.id !== res.record.id),
          ]);
          setCleanCharacter(res.record.data);
          flashStatus(
            res.warning ?? `Saved & sent transfer request for "${res.record.name}" to @${cleanTarget}.`,
            res.warning ? 6500 : 4000
          );
          return !res.warning;
        } finally {
          setIsBusy(false);
        }
      }

      return false;
    },
    [savedCharacters, character, currentUsername, flashStatus]
  );

  const handleCancelCharacterTransfer = useCallback(
    async (characterId: string): Promise<boolean> => {
      const existingRec = savedCharacters.find((r) => r.id === characterId) ?? null;
      if (!existingRec || !isCharacterOwner(existingRec, currentUsername)) {
        flashStatus('Only the current character owner can cancel a pending transfer.', 5000);
        return false;
      }
      setIsBusy(true);
      try {
        const res = await cancelCharacterTransfer(existingRec, currentUsername);
        if (!res.record) {
          flashStatus(res.error ?? 'Failed to cancel transfer.', 6500);
          return false;
        }
        const updatedRecord = res.record;
        recordSavedSignature(updatedRecord);
        setSavedCharacters((prev) =>
          prev.map((r) => (r.id === updatedRecord.id ? updatedRecord : r))
        );
        const curChar = latestCharacterRef.current;
        if (curChar && curChar.id === updatedRecord.id) {
          const nextChar = { ...curChar, pendingTransfer: null };
          patchOpenCharacterPreservingDirty(nextChar, { pendingTransfer: null });
        }
        flashStatus(`Cancelled ownership transfer for "${updatedRecord.name}".`);
        return true;
      } finally {
        setIsBusy(false);
      }
    },
    [savedCharacters, currentUsername, flashStatus]
  );

  const handleAcceptCharacterTransfer = useCallback(
    async (record: StoredCharacterRecord): Promise<boolean> => {
      if (!isPendingTransferRecipient(record, currentUsername)) {
        flashStatus('Only the designated recipient can accept this transfer.', 5000);
        return false;
      }
      setIsBusy(true);
      try {
        const res = await acceptCharacterTransfer(record, currentUsername);
        if (!res.record) {
          flashStatus(res.error ?? 'Failed to accept character transfer.', 6500);
          return false;
        }
        const updatedRecord = res.record;
        setSavedCharacters((prev) => {
          const exists = prev.some((r) => r.id === updatedRecord.id);
          return exists
            ? prev.map((r) => (r.id === updatedRecord.id ? updatedRecord : r))
            : [updatedRecord, ...prev];
        });

        const curChar = latestCharacterRef.current;
        if (curChar && curChar.id === updatedRecord.id) {
          setCleanCharacter(updatedRecord.data);
        }

        // If the transferred character belongs to a campaign, ensure new owner is in campaigns.member_usernames
        if (updatedRecord.campaign_id) {
          let targetCamp = campaigns.find((c) => c.id === updatedRecord.campaign_id) ?? null;
          if (!targetCamp) {
            const fetched = await fetchCampaignByIdWithStatus(
              updatedRecord.campaign_id,
              currentUsername
            );
            targetCamp = fetched.campaign;
          }
          if (targetCamp) {
            const syncRes = await addCampaignMembers(
              targetCamp,
              [currentUsername],
              currentUsername
            );
            const finalCamp = syncRes.campaign ?? targetCamp;
            setCampaigns((prev) => {
              const exists = prev.some((c) => c.id === finalCamp.id);
              return exists
                ? prev.map((c) => (c.id === finalCamp.id ? finalCamp : c))
                : [finalCamp, ...prev];
            });
          }
        }

        flashStatus(`Ownership of ${updatedRecord.name} accepted`, 4500);
        return true;
      } finally {
        setIsBusy(false);
      }
    },
    [currentUsername, campaigns, flashStatus]
  );

  const handleDenyCharacterTransfer = useCallback(
    async (record: StoredCharacterRecord): Promise<boolean> => {
      if (!isPendingTransferRecipient(record, currentUsername)) {
        flashStatus('Only the designated recipient can decline this transfer.', 5000);
        return false;
      }
      setIsBusy(true);
      try {
        const res = await denyCharacterTransfer(record, currentUsername);
        if (!res.record) {
          flashStatus(res.error ?? 'Failed to decline transfer.', 6500);
          return false;
        }
        const updatedRecord = res.record;
        recordSavedSignature(updatedRecord);
        setSavedCharacters((prev) =>
          prev.map((r) => (r.id === updatedRecord.id ? updatedRecord : r))
        );
        const curChar = latestCharacterRef.current;
        if (curChar && curChar.id === updatedRecord.id) {
          const nextChar = { ...curChar, pendingTransfer: null };
          patchOpenCharacterPreservingDirty(nextChar, { pendingTransfer: null });
        }
        flashStatus('Transfer declined');
        return true;
      } finally {
        setIsBusy(false);
      }
    },
    [currentUsername, flashStatus]
  );

  const handlePreviewIncomingTransfer = useCallback(
    (record: StoredCharacterRecord) => {
      const isAlreadyViewingSheet =
        (viewMode === 'standalone' ||
          (viewMode === 'campaigns' && activeCampaignId !== null && campaignSubTab === 'sheet')) &&
        character?.id === record.id;
      if (isAlreadyViewingSheet) return;
      if (
        hasUnsavedChanges &&
        !window.confirm('You have unsaved changes. Preview this transferred character and discard them?')
      ) {
        return;
      }
      cancelPendingRpAutoSave();
      setCleanCharacter(record.data);
      setConcentrationPrompt(null);
      if (record.campaign_id && campaigns.some((c) => c.id === record.campaign_id)) {
        setViewMode('campaigns');
        setActiveCampaignId(record.campaign_id);
        setCampaignSubTab('sheet');
      } else {
        setViewMode('standalone');
      }
    },
    [
      viewMode,
      activeCampaignId,
      campaignSubTab,
      character,
      hasUnsavedChanges,
      cancelPendingRpAutoSave,
      campaigns,
    ]
  );

  const handleExportCharacter = useCallback(
    (target: CharacterState) => {
      try {
        const filename = downloadCharacterJson(target);
        flashStatus(`Exported "${target.name.trim() || 'Character'}" to ${filename}.`);
      } catch (err) {
        flashStatus(
          `Failed to export character: ${err instanceof Error ? err.message : 'unknown error'}`,
          6000
        );
      }
    },
    [flashStatus]
  );

  const handleImportCharacterFile = useCallback(
    async (file: File, targetCampaignId: string | null) => {
      if (file.size > MAX_IMPORT_FILE_BYTES) {
        flashStatus('Import failed: JSON file exceeds the 5 MB size limit.', 6500);
        return;
      }
      if (
        hasUnsavedChanges &&
        !window.confirm('You have unsaved changes. Import character and discard them?')
      ) {
        return;
      }

      let rawText: string;
      try {
        rawText = await file.text();
      } catch {
        flashStatus('Import failed: could not read the selected file.', 6000);
        return;
      }

      // Ensure spell-level lookup is initialized before normalizing an imported character
      if (!compendium) {
        await triggerCompendiumLoad();
      }

      const parsed = parseImportedCharacterJson(rawText, {
        currentUsername,
        campaignId: targetCampaignId,
      });

      if ('error' in parsed) {
        flashStatus(parsed.error, 6500);
        return;
      }

      cancelPendingRpAutoSave();
      setIsBusy(true);
      try {
        const res = await saveCharacter(parsed.character, currentUsername);
        setStorageMode(res.backend);
        recordSavedSignature(res.record);
        setSavedCharacters((prev) => [
          res.record,
          ...prev.filter((r) => r.id !== res.record.id),
        ]);
        setCleanCharacter(res.record.data);
        setConcentrationPrompt(null);

        // U12: Handle missing-campaign detachment cleanly on import
        if (res.detachedFromMissingCampaign && res.detachedCampaignId) {
          const deadId = res.detachedCampaignId;
          pruneLocalCampaignIds([deadId]);
          setCampaigns((prev) => prev.filter((c) => c.id !== deadId));
          detachPrunedCampaignsInMemory([deadId]);
        } else if (
          targetCampaignId !== null &&
          res.record.campaign_id === targetCampaignId &&
          res.record.editor_usernames.length > 0
        ) {
          const destCampaign = visibleCampaigns.find((c) => c.id === targetCampaignId) ?? null;
          if (destCampaign) {
            const syncRes = await addCampaignMembers(
              destCampaign,
              res.record.editor_usernames,
              currentUsername
            );
            if (syncRes.campaign && syncRes.added.length > 0) {
              setCampaigns((prev) =>
                prev.map((c) => (c.id === syncRes.campaign!.id ? syncRes.campaign! : c))
              );
            }
          }
        }

        if (targetCampaignId && res.record.campaign_id === targetCampaignId) {
          setCampaignSubTab('sheet');
        }

        const destLabel =
          targetCampaignId && res.record.campaign_id === targetCampaignId
            ? visibleCampaigns.find((c) => c.id === targetCampaignId)?.name ?? 'campaign'
            : 'Standalone Characters';
        flashStatus(
          res.notice ??
            res.warning ??
            `Imported "${res.record.name}" into ${destLabel}.`,
          res.notice || res.warning ? 6500 : 4000
        );
      } finally {
        setIsBusy(false);
      }
    },
    [
      hasUnsavedChanges,
      currentUsername,
      visibleCampaigns,
      cancelPendingRpAutoSave,
      detachPrunedCampaignsInMemory,
      flashStatus,
    ]
  );

  const handleToggleQuestItem = useCallback(
    (instanceId: string) => {
      updateCharacter((prev) => ({
        ...prev,
        inventory: prev.inventory.map((e) =>
          e.instanceId === instanceId ? { ...e, isQuestItem: !e.isQuestItem } : e
        ),
      }));
    },
    [updateCharacter]
  );

  const handleQuickAddQuestItem = useCallback(
    (name: string, note: string) => {
      const cleanName = name.trim();
      if (!cleanName) return;
      const customId = `custom-quest-${generateCharacterId()}`;
      const newCustomDef: CustomItemDefinition = {
        id: customId,
        name: cleanName,
        category: 'gear',
        description: note.trim() || undefined,
      };
      updateCharacter((prev) => ({
        ...prev,
        customItems: [...prev.customItems, newCustomDef],
        inventory: [
          ...prev.inventory,
          {
            instanceId: generateCharacterId(),
            itemId: customId,
            quantity: 1,
            equipped: false,
            isQuestItem: true,
          },
        ],
      }));
    },
    [updateCharacter]
  );

  const handleUpdateRpNotes = useCallback(
    (patch: Partial<CharacterRpNotes>) => {
      if (isReadOnlyRef.current) return;
      updateCharacter((prev) => {
        const currentRp: CharacterRpNotes = {
          sessionScratchpad: prev.rpNotes?.sessionScratchpad ?? prev.notes ?? '',
          npcsAndFactions: prev.rpNotes?.npcsAndFactions ?? '',
          activeQuests: prev.rpNotes?.activeQuests ?? '',
          personalityTraits: prev.rpNotes?.personalityTraits ?? '',
          ideals: prev.rpNotes?.ideals ?? '',
          bonds: prev.rpNotes?.bonds ?? '',
          flaws: prev.rpNotes?.flaws ?? '',
          appearance: prev.rpNotes?.appearance ?? '',
        };
        const nextRp: CharacterRpNotes = { ...currentRp, ...patch };
        return {
          ...prev,
          notes: nextRp.sessionScratchpad,
          rpNotes: nextRp,
        };
      });
    },
    [updateCharacter]
  );

  const handleOpenCampaignCharacter = useCallback(
    (charId: string) => {
      if (
        hasUnsavedChanges &&
        !window.confirm('You have unsaved changes. Open another character and discard them?')
      ) {
        return;
      }
      const found = savedCharacters.find((r) => r.id === charId);
      if (!found) return;
      cancelPendingRpAutoSave();
      setCleanCharacter(found.data);
      setConcentrationPrompt(null);
      setSheetMode(readStoredSheetMode() ?? 'play');
      setCampaignSubTab('sheet');
    },
    [hasUnsavedChanges, savedCharacters, cancelPendingRpAutoSave]
  );

  const handleUpdateInitiative = useCallback(
    async (nextInit: InitiativeState) => {
      if (!activeCampaign || !canEditCampaign(activeCampaign, currentUsername)) return;
      // Optimistic local update for responsive turns
      const optimistic: CampaignRecord = {
        ...activeCampaign,
        initiative_state: nextInit,
        updated_at: new Date().toISOString(),
      };
      setCampaigns((prev) => prev.map((c) => (c.id === optimistic.id ? optimistic : c)));
      const res = await saveCampaignInitiative(activeCampaign, nextInit);
      setCampaigns((prev) => prev.map((c) => (c.id === res.campaign.id ? res.campaign : c)));
      if (res.warning) flashStatus(res.warning);
    },
    [activeCampaign, currentUsername, flashStatus]
  );

  const handleUpdateLinkedCharacterVitals = useCallback(
    async (characterId: string, action: CharacterVitalsAction) => {
      if (!compendium) return;
      const targetRec = savedCharactersRef.current.find((r) => r.id === characterId);
      if (!targetRec) return;

      const targetCamp = targetRec.campaign_id
        ? campaigns.find((c) => c.id === targetRec.campaign_id) ?? activeCampaign
        : activeCampaign;
      const allowed =
        canEditCharacter(targetRec, targetCamp, currentUsername) ||
        (targetCamp ? canEditCampaign(targetCamp, currentUsername) : false);
      if (!allowed) return;

      const openChar = latestCharacterRef.current;
      const openMatches = openChar?.id === characterId;
      const openWasClean =
        Boolean(openMatches && openChar) &&
        editVersionRef.current === savedVersionRef.current;

      const baseForSave = openMatches && openWasClean && openChar ? openChar : targetRec.data;
      const maxHp = computeCharacterSheetCore(baseForSave, compendium).maxHp;
      const nextState = applyCharacterVitalsAction(baseForSave, maxHp, action);
      if (nextState === baseForSave) return;

      const seq = (vitalsWriteSeqRef.current[characterId] ?? 0) + 1;
      vitalsWriteSeqRef.current[characterId] = seq;
      vitalsInFlightRef.current[characterId] = (vitalsInFlightRef.current[characterId] ?? 0) + 1;

      // Optimistic update to savedCharacters (single source of truth for Initiative & Roster)
      const optimisticRec: StoredCharacterRecord = {
        ...targetRec,
        data: nextState,
        updated_at: new Date().toISOString(),
      };
      const nextRecords = savedCharactersRef.current.map((r) =>
        r.id === characterId ? optimisticRec : r
      );
      savedCharactersRef.current = nextRecords;
      setSavedCharacters(nextRecords);

      // Keep currently open character & baseline synchronized so no false unsaved warning fires
      let saveEditVersion = editVersionRef.current;
      if (openMatches && openChar) {
        const vitalsPatch: Partial<CharacterState> = {
          currentHp: nextState.currentHp,
          tempHp: nextState.tempHp,
          deathSaves: { ...nextState.deathSaves },
          concentratingSpell: nextState.concentratingSpell,
        };
        if (openWasClean) {
          setCleanCharacter(nextState);
          saveEditVersion = editVersionRef.current;
        } else {
          const mergedOpen: CharacterState = { ...openChar, ...vitalsPatch };
          patchOpenCharacterPreservingDirty(mergedOpen, vitalsPatch);
        }
        if (nextState.currentHp !== null && nextState.currentHp <= 0) {
          setConcentrationPrompt(null);
        }
      }

      try {
        const res = await saveCharacter(nextState, currentUsername);
        setStorageMode(res.backend);
        recordSavedSignature(res.record);
        if (vitalsWriteSeqRef.current[characterId] !== seq) return;

        const preserveLiveRef =
          openWasClean &&
          editVersionRef.current === saveEditVersion &&
          latestCharacterRef.current?.id === res.record.id;
        const syncedRec: StoredCharacterRecord =
          preserveLiveRef && latestCharacterRef.current
            ? { ...res.record, data: latestCharacterRef.current }
            : res.record;
        const syncedRecords = savedCharactersRef.current.map((r) =>
          r.id === res.record.id ? syncedRec : r
        );
        savedCharactersRef.current = syncedRecords;
        setSavedCharacters(syncedRecords);

        if (latestCharacterRef.current?.id === res.record.id) {
          if (preserveLiveRef) {
            savedVersionRef.current = saveEditVersion;
            setSavedVersion(saveEditVersion);
            savedBaselineRef.current = latestCharacterRef.current;
          } else if (savedBaselineRef.current && savedBaselineRef.current.id === res.record.id) {
            savedBaselineRef.current = {
              ...savedBaselineRef.current,
              currentHp: res.record.data.currentHp,
              tempHp: res.record.data.tempHp,
              deathSaves: { ...res.record.data.deathSaves },
              concentratingSpell: res.record.data.concentratingSpell,
            };
          }
        }

        if (res.warning) {
          console.error('[Session Zero] Initiative vitals write warning:', res.warning);
          flashStatus(res.warning, 6000);
        } else {
          broadcastSavedVitals(res.record);
        }
      } catch (err) {
        console.error('[Session Zero] Initiative vitals saveCharacter failed:', err);
        flashStatus(
          `Failed to sync HP/Death Saves to Supabase (${err instanceof Error ? err.message : 'unknown error'}).`,
          6000
        );
      } finally {
        vitalsInFlightRef.current[characterId] = Math.max(
          0,
          (vitalsInFlightRef.current[characterId] ?? 1) - 1
        );
      }
    },
    [
      compendium,
      campaigns,
      activeCampaign,
      currentUsername,
      setCleanCharacter,
      patchOpenCharacterPreservingDirty,
      recordSavedSignature,
      broadcastSavedVitals,
      flashStatus,
    ]
  );

  const handleRefreshActiveCampaign = useCallback(async () => {
    if (!activeCampaignId) return;
    setIsBusy(true);
    try {
      // U5: Propagate Supabase/offline warnings rather than flashing a false "Synced" toast
      const [campRes, latestChars] = await Promise.all([
        fetchCampaignByIdWithStatus(activeCampaignId, currentUsername),
        listCharacters(currentUsername, new Set(visibleCampaigns.map((c) => c.id))),
      ]);
      setSavedCharacters(latestChars.records);
      setStorageMode(latestChars.backend);
      if (campRes.deletedRemotely) {
        setCampaigns((prev) => prev.filter((c) => c.id !== activeCampaignId));
        detachPrunedCampaignsInMemory([activeCampaignId]);
        flashStatus('This campaign no longer exists in Supabase and was removed.', 6000);
      } else if (campRes.campaign) {
        setCampaigns((prev) =>
          prev.map((c) => (c.id === campRes.campaign!.id ? campRes.campaign! : c))
        );
        const warning = campRes.warning ?? latestChars.warning;
        flashStatus(
          warning ?? 'Synced campaign roster & initiative.',
          warning ? 6000 : 3500
        );
      } else if (campRes.warning) {
        flashStatus(campRes.warning, 6000);
      }
    } finally {
      setIsBusy(false);
    }
  }, [
    activeCampaignId,
    currentUsername,
    visibleCampaigns,
    detachPrunedCampaignsInMemory,
    flashStatus,
  ]);

  const wizardCopyableSpells = useMemo(() => {
    if (!compendium || !sheet?.spellcasting.wizardClassId) return undefined;
    const maxLv = sheet.spellcasting.wizardMaxSpellLevel ?? 1;
    const inBook = new Set(sheet.spellcasting.wizardSpellbook.map((s) => s.id));
    const allowedSet = buildCampaignSourceSet(activeCharacterCampaign?.allowed_sources ?? null);
    return selectEntriesForRuleset(compendium.spells, sheet.state.ruleset, allowedSet).filter(
      (sp) => {
        if (sp.level < 1 || sp.level > maxLv) return false;
        if (sp.classes.length > 0 && !sp.classes.includes('wizard')) return false;
        if (inBook.has(sp.id)) return false;
        return true;
      }
    );
  }, [
    compendium,
    sheet?.spellcasting.wizardClassId,
    sheet?.spellcasting.wizardMaxSpellLevel,
    sheet?.spellcasting.wizardSpellbook,
    sheet?.state.ruleset,
    activeCharacterCampaign?.allowed_sources,
    buildCampaignSourceSet,
  ]);

  const renderCompendiumGate = (subtitle = 'Loading rules compendium…') => (
    <div className="mx-auto max-w-md py-12">
      <div className="folio-page p-6 text-center">
        {compendiumStatus === 'error' || loadError ? (
          <>
            <h2 className="font-folio-display text-base font-semibold text-[var(--folio-ink)]">
              Failed to Load Rules Compendium
            </h2>
            <p className="mt-2 text-xs text-[var(--folio-ink-muted)]">
              {loadError ?? 'Could not fetch rules data.'}
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => void triggerCompendiumLoad()}
                className="rounded-[2px] bg-[var(--folio-ink)] px-3 py-1.5 text-xs font-medium text-[var(--folio-paper)] transition-colors hover:bg-[var(--folio-accent)]"
              >
                Retry
              </button>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-[var(--folio-rule)] border-t-[var(--folio-ink)]" />
            <div>
              <p className="text-xs font-medium text-[var(--folio-ink)]">{subtitle}</p>
              <p className="mt-1 text-[11px] italic text-[var(--folio-ink-muted)]">
                Preparing 5e classes, species, spells, and items.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  const effectiveSheetMode: SheetMode = isReadOnlySheet ? 'play' : sheetMode;

  const renderCharacterWorkspace = (readOnly: boolean) => {
    if (!compendium || !character || !sheet) {
      return renderCompendiumGate('Loading rules compendium…');
    }
    if (readOnly) {
      return (
        <div className="print-workspace-root mx-auto max-w-[1160px] space-y-4 print:max-w-none print:p-0">
          <div className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] px-4 py-2.5 text-xs text-[var(--folio-ink-muted)] print:hidden">
            Viewing{' '}
            <strong className="font-folio-mono text-[var(--folio-ink)]">
              @{character.ownerUsername}
            </strong>
            &apos;s character sheet (Read-only — only{' '}
            <span className="font-folio-mono text-[var(--folio-ink)]">
              @{character.ownerUsername}
            </span>
            {activeCampaign
              ? (
                  <>
                    , DM{' '}
                    <span className="font-folio-mono text-[var(--folio-ink)]">
                      @{activeCampaign.dm_username}
                    </span>
                    , campaign editors,
                  </>
                )
              : ''}
            {' '}or shared sheet editors can edit).
          </div>
          <Suspense
            fallback={
              <div className="folio-page p-8 text-center text-xs italic text-[var(--folio-ink-muted)]">
                Loading character sheet...
              </div>
            }
          >
            <SheetPane
              key={`ro-${character.id}`}
              sheet={sheet}
              concentrationPrompt={null}
              layoutMode="play"
              playTab={playModeTab}
              onChangePlayTab={handleChangePlayModeTab}
              readOnly
              campaignAllowedSources={activeCharacterCampaign?.allowed_sources ?? null}
              campaignName={activeCharacterCampaign?.name ?? null}
              playerUsername={character.ownerUsername ?? currentUsername}
              onExportCharacter={() => handleExportCharacter(character)}
              onToggleHeroicInspiration={NOOP}
              onToggleBuff={NOOP}
              onToggleConcentration={NOOP}
              onDropConcentration={NOOP}
              onDismissConcentrationPrompt={NOOP}
              onSetCurrentHp={NOOP}
              onSetTempHp={NOOP}
              onApplyDamage={NOOP}
              onApplyHeal={NOOP}
              onToggleDeathSave={NOOP}
              onResetDeathSaves={NOOP}
              onAddCondition={NOOP}
              onRemoveCondition={NOOP}
              onSetExhaustion={NOOP}
              onSetResourceExpended={NOOP}
              onAddCustomResource={NOOP}
              onUpdateCustomResource={NOOP}
              onDeleteCustomResource={NOOP}
              onSpendHitDie={NOOP}
              onAdjustHitDie={NOOP}
              onToggleSpellSlot={NOOP}
              onTogglePactSlot={NOOP}
              onToggleMysticArcanum={NOOP}
              onToggleWizardPrepared={NOOP}
              onShortRest={NOOP}
              onLongRest={NOOP}
            />
          </Suspense>
        </div>
      );
    }

    if (effectiveSheetMode === 'play') {
      return (
        <div className="print-workspace-root mx-auto max-w-[1160px] print:max-w-none print:p-0">
          <Suspense
            fallback={
              <div className="folio-page p-8 text-center text-xs italic text-[var(--folio-ink-muted)]">
                Loading character sheet...
              </div>
            }
          >
            <SheetPane
              key={`play-${character.id}`}
            sheet={sheet}
            concentrationPrompt={concentrationPrompt}
            layoutMode="play"
            playTab={playModeTab}
            onChangePlayTab={handleChangePlayModeTab}
            readOnly={false}
            canManageEditors={canManageActiveCharacter}
            isOwner={isActiveCharacterOwner}
            isSharedEditor={isActiveSheetShared}
            suggestedEditorPlayers={activeCampaignRosterPlayers}
            isShareBusy={isBusy}
            campaignAllowedSources={activeCharacterCampaign?.allowed_sources ?? null}
            campaignName={activeCharacterCampaign?.name ?? null}
            playerUsername={character.ownerUsername ?? currentUsername}
            notesAutoSaveStatus={
              autoSaveEnabled
                ? autoSaveStatus === 'saving'
                  ? 'saving'
                  : isPersisted && !hasUnsavedChanges && autoSaveStatus === 'saved'
                    ? 'saved'
                    : 'idle'
                : 'idle'
            }
            onUpdateCharacterEditors={(nextEditors) =>
              handleUpdateCharacterEditors(character.id, nextEditors)
            }
            onRequestCharacterTransfer={(toUsername) =>
              handleRequestCharacterTransfer(character.id, toUsername)
            }
            onCancelCharacterTransfer={() => handleCancelCharacterTransfer(character.id)}
            onExportCharacter={() => handleExportCharacter(character)}
            onOpenLevelUp={handleOpenLevelUp}
            onUpdateRpNotes={handleUpdateRpNotes}
            onUpdateCurrency={handleUpdateCurrency}
            onToggleEquip={handleToggleEquip}
            onToggleAttune={handleToggleAttune}
            onToggleQuestItem={handleToggleQuestItem}
            onUpdateItemQuantity={handleUpdateQuantity}
            onQuickAddQuestItem={handleQuickAddQuestItem}
            onToggleHeroicInspiration={handleToggleHeroicInspiration}
            onToggleBuff={handleToggleBuff}
            onToggleConcentration={handleToggleConcentration}
            onDropConcentration={handleDropConcentration}
            onDismissConcentrationPrompt={handleDismissConcentrationPrompt}
            onSetCurrentHp={handleSetCurrentHp}
            onSetTempHp={handleSetTempHp}
            onApplyDamage={handleApplyDamage}
            onApplyHeal={handleApplyHeal}
            onToggleDeathSave={handleToggleDeathSave}
            onResetDeathSaves={handleResetDeathSaves}
            onAddCondition={handleAddCondition}
            onRemoveCondition={handleRemoveCondition}
            onSetExhaustion={handleSetExhaustion}
            onSetResourceExpended={handleSetResourceExpended}
            onAddCustomResource={handleAddCustomResource}
            onUpdateCustomResource={handleUpdateCustomResource}
            onDeleteCustomResource={handleDeleteCustomResource}
            onSpendHitDie={handleSpendHitDie}
            onAdjustHitDie={handleAdjustHitDie}
            onToggleSpellSlot={handleToggleSpellSlot}
            onTogglePactSlot={handleTogglePactSlot}
            onToggleMysticArcanum={handleToggleMysticArcanum}
            onToggleWizardPrepared={handleToggleWizardPrepared}
            wizardCopyableSpells={wizardCopyableSpells}
            onAddCopiedSpell={handleAddCopiedSpell}
            onRemoveCopiedSpell={handleRemoveCopiedSpell}
            onCastSpell={handleCastSpell}
            onPatchSubclassTrackers={handlePatchSubclassTrackers}
            onUpdateCompanions={handleUpdateCompanions}
            onUpdateWildShapeForms={handleUpdateWildShapeForms}
            onTransformWildShape={handleTransformWildShape}
            onRevertWildShape={handleRevertWildShape}
            onExpendWildShape={handleExpendWildShape}
            onSendCompanionToInitiative={
              activeCharacterCampaign && canEditCampaign(activeCharacterCampaign, currentUsername)
                ? handleSendCharacterCompanionToInitiative
                : undefined
            }
            onIncrementRelentlessRageDc={handleIncrementRelentlessRageDc}
            onResetRelentlessRageDc={handleResetRelentlessRageDc}
            onUsePersistentRage={handleUsePersistentRage}
            onApplyTempHpWithNotice={handleApplyTempHpWithNotice}
            onResetResourceWithNotice={handleResetResourceWithNotice}
            onShortRest={handleShortRest}
            onLongRest={handleLongRest}
            />
          </Suspense>
        </div>
      );
    }

    return (
      <div className="print-workspace-root grid grid-cols-1 items-start gap-5 lg:grid-cols-12 print:block print:p-0">
        <div className="lg:col-span-5 print:hidden">
          <Suspense
            fallback={
              <div className="folio-page p-6 text-center text-xs italic text-[var(--folio-ink-muted)]">
                Loading character builder...
              </div>
            }
          >
            <BuilderPane
              key={`builder-${character.id}`}
              state={character}
              sheet={sheet}
              compendium={compendium}
              campaignAllowedSources={activeCharacterCampaign?.allowed_sources ?? null}
              campaignName={activeCharacterCampaign?.name ?? null}
              onChangeRuleset={handleChangeRuleset}
              onPatchState={(patch) => updateCharacter((prev) => ({ ...prev, ...patch }))}
              onChangeSpecies={handleChangeSpecies}
              onChangeSpeciesSubOption={handleChangeSpeciesSubOption}
              onChangeBackground={handleChangeBackground}
              onUpdateClassEntry={handleUpdateClassEntry}
              onAddClass={handleAddClass}
              onRemoveClass={handleRemoveClass}
              onChangeAbility={handleChangeAbility}
              onApplyStandardArray={handleApplyStandardArray}
              onUpdateHpMethod={handleUpdateHpMethod}
              onUpdateHpRoll={handleUpdateHpRoll}
              onRollAllHp={handleRollAllHp}
              onUpdateCustomBaseHp={handleUpdateCustomBaseHp}
              onAddItem={handleAddItem}
              onCreateCustomItem={handleCreateCustomItem}
              onUpdateCustomItem={handleUpdateCustomItem}
              onToggleEquip={handleToggleEquip}
              onToggleAttune={handleToggleAttune}
              onTogglePactWeapon={handleTogglePactWeapon}
              onToggleWeaponBond={handleToggleWeaponBond}
              onImportStartingEquipment={handleImportStartingEquipment}
              onUpdateQuantity={handleUpdateQuantity}
              onRemoveItem={handleRemoveItem}
              onUpdateCurrency={handleUpdateCurrency}
              onToggleSelection={handleToggleSelection}
              onUpdateAsi={handleUpdateAsi}
              onUpdateBackgroundAbility={handleUpdateBackgroundAbility}
              onUpdateBonusFeatAbility={handleUpdateBonusFeatAbility}
              onAddWizardSpellbook={handleAddWizardSpellbook}
              onRemoveWizardSpellbook={handleRemoveWizardSpellbook}
              onMoveWizardLevelUpToCopied={handleMoveWizardLevelUpToCopied}
              onAddCopiedSpell={handleAddCopiedSpell}
              onRemoveCopiedSpell={handleRemoveCopiedSpell}
              readOnly={false}
              autoSaveStatus={
                autoSaveStatus === 'saving'
                  ? 'saving'
                  : isPersisted && !hasUnsavedChanges && autoSaveStatus === 'saved'
                    ? 'saved'
                    : 'idle'
              }
              onUpdateRpNotes={handleUpdateRpNotes}
              onOpenLevelUp={handleOpenLevelUp}
            />
          </Suspense>
        </div>

        <div className="print-workspace-root lg:col-span-7 lg:sticky lg:top-[calc(var(--topbar-height,96px)+0.75rem)] lg:z-10 lg:max-h-[calc(100vh-var(--topbar-height,96px)-1.5rem)] lg:overflow-y-auto lg:pr-1 print:static print:col-span-12 print:max-h-none print:overflow-visible print:pr-0">
          <Suspense
            fallback={
              <div className="folio-page p-8 text-center text-xs italic text-[var(--folio-ink-muted)]">
                Loading character sheet...
              </div>
            }
          >
            <SheetPane
              key={`edit-${character.id}`}
              sheet={sheet}
              concentrationPrompt={concentrationPrompt}
              layoutMode="edit"
              readOnly={false}
              canManageEditors={canManageActiveCharacter}
              isOwner={isActiveCharacterOwner}
              isSharedEditor={isActiveSheetShared}
              suggestedEditorPlayers={activeCampaignRosterPlayers}
              isShareBusy={isBusy}
              campaignAllowedSources={activeCharacterCampaign?.allowed_sources ?? null}
              campaignName={activeCharacterCampaign?.name ?? null}
              playerUsername={character.ownerUsername ?? currentUsername}
              onUpdateCharacterEditors={(nextEditors) =>
                handleUpdateCharacterEditors(character.id, nextEditors)
              }
              onRequestCharacterTransfer={(toUsername) =>
                handleRequestCharacterTransfer(character.id, toUsername)
              }
              onCancelCharacterTransfer={() => handleCancelCharacterTransfer(character.id)}
              onExportCharacter={() => handleExportCharacter(character)}
              onOpenLevelUp={handleOpenLevelUp}
              onToggleHeroicInspiration={handleToggleHeroicInspiration}
              onToggleBuff={handleToggleBuff}
              onToggleConcentration={handleToggleConcentration}
              onDropConcentration={handleDropConcentration}
              onDismissConcentrationPrompt={handleDismissConcentrationPrompt}
              onSetCurrentHp={handleSetCurrentHp}
              onSetTempHp={handleSetTempHp}
              onApplyDamage={handleApplyDamage}
              onApplyHeal={handleApplyHeal}
              onToggleDeathSave={handleToggleDeathSave}
              onResetDeathSaves={handleResetDeathSaves}
              onAddCondition={handleAddCondition}
              onRemoveCondition={handleRemoveCondition}
              onSetExhaustion={handleSetExhaustion}
              onSetResourceExpended={handleSetResourceExpended}
              onAddCustomResource={handleAddCustomResource}
              onUpdateCustomResource={handleUpdateCustomResource}
              onDeleteCustomResource={handleDeleteCustomResource}
              onSpendHitDie={handleSpendHitDie}
            onAdjustHitDie={handleAdjustHitDie}
              onToggleSpellSlot={handleToggleSpellSlot}
              onTogglePactSlot={handleTogglePactSlot}
              onToggleMysticArcanum={handleToggleMysticArcanum}
              onToggleWizardPrepared={handleToggleWizardPrepared}
              wizardCopyableSpells={wizardCopyableSpells}
              onAddCopiedSpell={handleAddCopiedSpell}
              onRemoveCopiedSpell={handleRemoveCopiedSpell}
              onCastSpell={handleCastSpell}
              onPatchSubclassTrackers={handlePatchSubclassTrackers}
              onUpdateCompanions={handleUpdateCompanions}
              onUpdateWildShapeForms={handleUpdateWildShapeForms}
              onTransformWildShape={handleTransformWildShape}
              onRevertWildShape={handleRevertWildShape}
              onExpendWildShape={handleExpendWildShape}
              onSendCompanionToInitiative={
                activeCharacterCampaign && canEditCampaign(activeCharacterCampaign, currentUsername)
                  ? handleSendCharacterCompanionToInitiative
                  : undefined
              }
              onIncrementRelentlessRageDc={handleIncrementRelentlessRageDc}
              onResetRelentlessRageDc={handleResetRelentlessRageDc}
              onUsePersistentRage={handleUsePersistentRage}
              onApplyTempHpWithNotice={handleApplyTempHpWithNotice}
              onResetResourceWithNotice={handleResetResourceWithNotice}
              onShortRest={handleShortRest}
              onLongRest={handleLongRest}
            />
          </Suspense>
        </div>
      </div>
    );
  };

  const currentAppRoute = useMemo<AppRoute>(() => {
    if (routeNotFound) {
      return { view: 'not-found', pathname: routeNotFound.pathname };
    }
    if (viewMode === 'standalone' && character) {
      if (!isPersisted) {
        return { view: 'home' };
      }
      return effectiveSheetMode === 'edit'
        ? { view: 'character', characterId: character.id, mode: 'edit' }
        : {
            view: 'character',
            characterId: character.id,
            mode: 'play',
            tab: playModeTab,
          };
    }
    if (viewMode === 'campaigns' && activeCampaign) {
      if (
        campaignSubTab === 'sheet' &&
        character &&
        character.campaignId === activeCampaign.id
      ) {
        if (!isPersisted) {
          return { view: 'campaign', campaignId: activeCampaign.id, section: 'party' };
        }
        return effectiveSheetMode === 'edit'
          ? {
              view: 'campaign-character',
              campaignId: activeCampaign.id,
              characterId: character.id,
              mode: 'edit',
            }
          : {
              view: 'campaign-character',
              campaignId: activeCampaign.id,
              characterId: character.id,
              mode: 'play',
              tab: playModeTab,
            };
      }
      if (campaignSubTab === 'initiative') {
        return { view: 'campaign', campaignId: activeCampaign.id, section: 'initiative' };
      }
      if (campaignSubTab === 'shared') {
        return { view: 'campaign', campaignId: activeCampaign.id, section: 'hub' };
      }
      return { view: 'campaign', campaignId: activeCampaign.id, section: 'party' };
    }
    if (pendingJoinCode) {
      return { view: 'join', code: pendingJoinCode };
    }
    return { view: 'home' };
  }, [
    routeNotFound,
    viewMode,
    character,
    isPersisted,
    effectiveSheetMode,
    playModeTab,
    activeCampaign,
    campaignSubTab,
    pendingJoinCode,
  ]);

  // Two-way URL sync: reflect UI navigation changes into browser History API
  useEffect(() => {
    if (!persistenceLoaded) return;
    if (routeNotFound) {
      urlSyncModeRef.current = 'push';
      return;
    }
    const mode = urlSyncModeRef.current;
    urlSyncModeRef.current = 'push';
    if (mode === 'skip') return;
    navigateTo(currentAppRoute, { replace: mode === 'replace' });
  }, [persistenceLoaded, routeNotFound, currentAppRoute]);

  // Dynamic document title reflecting active view, character, or campaign
  useEffect(() => {
    if (routeNotFound) {
      document.title = 'Not Found — Session Zero';
      return;
    }
    if (pendingJoinCode && !activeCampaign && viewMode === 'campaigns') {
      document.title = `Join Campaign ${pendingJoinCode} — Session Zero`;
      return;
    }
    if (viewMode === 'standalone' && character) {
      const charName = character.name.trim() || 'Unnamed Adventurer';
      document.title =
        effectiveSheetMode === 'edit'
          ? `${charName} (Edit) — Session Zero`
          : `${charName} — Session Zero`;
      return;
    }
    if (viewMode === 'campaigns' && activeCampaign) {
      if (
        campaignSubTab === 'sheet' &&
        character &&
        character.campaignId === activeCampaign.id
      ) {
        const charName = character.name.trim() || 'Unnamed Adventurer';
        document.title =
          effectiveSheetMode === 'edit'
            ? `${charName} (Edit) · ${activeCampaign.name} — Session Zero`
            : `${charName} · ${activeCampaign.name} — Session Zero`;
        return;
      }
      if (campaignSubTab === 'initiative') {
        document.title = `${activeCampaign.name} · Initiative — Session Zero`;
        return;
      }
      if (campaignSubTab === 'shared') {
        document.title = `${activeCampaign.name} · Shared Hub — Session Zero`;
        return;
      }
      document.title = `${activeCampaign.name} — Session Zero`;
      return;
    }
    document.title = 'Session Zero';
  }, [
    routeNotFound,
    pendingJoinCode,
    viewMode,
    character,
    effectiveSheetMode,
    activeCampaign,
    campaignSubTab,
  ]);

  const isResolvingDeepLink =
    !persistenceLoaded &&
    initialRouteRef.current.view !== 'home' &&
    initialRouteRef.current.view !== 'not-found';

  return (
    <div className="print-app-shell relative min-h-screen bg-[var(--folio-desk)] text-[var(--folio-ink)]">
      <div className="folio-grain" aria-hidden="true" />
      <TopBar
        viewMode={routeNotFound || isResolvingDeepLink ? 'campaigns' : viewMode}
        onChangeViewMode={handleChangeViewMode}
        onGoHome={handleGoHome}
        sheetMode={effectiveSheetMode}
        onChangeSheetMode={handleChangeSheetMode}
        currentUsername={currentUsername}
        onChangeUsername={handleChangeUsername}
        campaigns={visibleCampaigns}
        activeCampaignName={activeCampaign?.name ?? null}
        standaloneCharacters={standaloneCharacters}
        activeId={character?.id ?? ''}
        activeName={character?.name ?? 'Unnamed Adventurer'}
        showSheetActions={!routeNotFound && !isResolvingDeepLink && showingSheet}
        canEditActiveSheet={!isReadOnlySheet}
        canDeleteActiveSheet={canManageActiveCharacter && isPersisted}
        isPersisted={isPersisted}
        isDirty={hasUnsavedChanges}
        isBusy={isBusy}
        autoSaveEnabled={autoSaveEnabled}
        autoSaveStatus={autoSaveStatus}
        onToggleAutoSave={handleToggleAutoSave}
        storageMode={storageMode}
        realtimeConnectionState={realtimeConnectionState}
        statusMessage={statusMessage}
        manifest={compendium?.manifest ?? null}
        onSelectCharacter={handleSelectCharacter}
        onCreateNew={handleCreateNew}
        onImportStandaloneCharacter={(file) => handleImportCharacterFile(file, null)}
        onExportCurrentCharacter={() => {
          if (character) handleExportCharacter(character);
        }}
        onAssignCurrentToCampaign={(targetCampId) => {
          if (character) void handleAssignCharacterToCampaign(character.id, targetCampId);
        }}
        onSave={handleSave}
        onReload={handleReload}
        onDelete={handleDelete}
        onOpenQuickSearch={() => setQuickSearchOpen(true)}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      {/* Incoming Character Ownership Transfers Banner */}
      {incomingTransfers.length > 0 && (
        <div className="border-b border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] print:hidden">
          <div className="mx-auto max-w-[1640px] space-y-2 px-3 py-2.5 sm:px-5">
            {incomingTransfers.map((rec) => {
              const fromUser = rec.data.pendingTransfer?.fromUsername ?? 'Unknown';
              const isViewingThis = showingSheet && character?.id === rec.id;
              return (
                <div
                  key={`transfer-${rec.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] px-3.5 py-2 text-xs text-[var(--folio-ink)]"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-folio-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-accent)]">
                      Transfer ·
                    </span>
                    <span>
                      <strong className="font-folio-mono text-[var(--folio-ink)]">@{fromUser}</strong>{' '}
                      wants to transfer <strong className="font-folio-display text-sm">{rec.name}</strong> to you
                    </span>
                    {rec.campaign_id && (
                      <span className="text-[11px] italic text-[var(--folio-ink-muted)]">
                        (Campaign Character)
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {!isViewingThis && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handlePreviewIncomingTransfer(rec)}
                        className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2.5 py-1 text-[11px] font-medium text-[var(--folio-ink)] transition-colors hover:border-[var(--folio-rule-strong)] disabled:opacity-40"
                      >
                        Preview
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleAcceptCharacterTransfer(rec)}
                      className="rounded-[2px] bg-[var(--folio-ink)] px-2.5 py-1 text-[11px] font-medium text-[var(--folio-paper)] transition-colors hover:bg-[var(--folio-accent)] disabled:opacity-40"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDenyCharacterTransfer(rec)}
                      className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2.5 py-1 text-[11px] font-medium text-[var(--folio-ink-muted)] transition-colors hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)] disabled:opacity-40"
                    >
                      Deny
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {isResolvingDeepLink ? (
        <main className="mx-auto max-w-2xl px-3 py-10 sm:px-5 sm:py-14">
          <div className="folio-page space-y-2 px-6 py-8 text-center">
            <div className="font-folio-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--folio-ink-faint)]">
              Session Zero
            </div>
            <p className="font-folio-display text-lg font-medium text-[var(--folio-ink)]">
              {initialRouteRef.current.view === 'join'
                ? 'Checking campaign invite…'
                : initialRouteRef.current.view === 'campaign'
                  ? 'Opening campaign…'
                  : 'Opening character sheet…'}
            </p>
            <p className="text-xs italic text-[var(--folio-ink-muted)]">
              Syncing local and cloud records…
            </p>
          </div>
        </main>
      ) : routeNotFound ? (
        <RouteNotFoundCard
          target={routeNotFound}
          currentUsername={currentUsername}
          isSupabaseConfigured={isSupabaseConfigured}
          isBusy={isBusy}
          onReturnHome={handleGoHome}
          onSyncWithUsername={async (nextUsername) => {
            if (nextUsername.trim().toLowerCase() === currentUsername.trim().toLowerCase()) {
              await handleReload();
              const currentUrlRoute = parseRoute(window.location.pathname, window.location.search);
              applyResolvedRoute(
                currentUrlRoute,
                savedCharactersRef.current,
                visibleCampaignsRef.current,
                'boot'
              );
              return;
            }
            await handleChangeUsername(nextUsername);
          }}
        />
      ) : viewMode === 'standalone' ? (
        <main className="mx-auto max-w-[1640px] px-3 py-4 sm:px-5 sm:py-5">
          {renderCharacterWorkspace(isReadOnlySheet)}
        </main>
      ) : activeCampaign ? (
        !compendium ? (
          <main className="mx-auto max-w-[1640px] px-3 py-4 sm:px-5 sm:py-5">
            {renderCompendiumGate('Loading rules compendium…')}
          </main>
        ) : (
        <Suspense
          fallback={
            <div className="mx-auto max-w-[1640px] px-3 py-10 sm:px-5">
              <div className="folio-page p-8 text-center text-xs italic text-[var(--folio-ink-muted)]">
                Loading campaign view...
              </div>
            </div>
          }
        >
          <div className="print-workspace-root print:p-0">
          <CampaignView
            key={activeCampaign.id}
            campaign={activeCampaign}
            subTab={campaignSubTab}
            onChangeSubTab={(tab) => {
              if (
                campaignSubTab === 'sheet' &&
                tab !== 'sheet' &&
                hasUnsavedChanges &&
                !window.confirm('You have unsaved changes on this character. Leave and discard them?')
              ) {
                return;
              }
              if (campaignSubTab === 'sheet' && tab !== 'sheet') {
                if (hasUnsavedChanges) discardUnsavedChanges();
                else cancelPendingRpAutoSave();
              }
              setCampaignSubTab(tab);
            }}
            allCharacters={savedCharacters}
            compendium={compendium}
            currentUsername={currentUsername}
            isSupabaseMode={storageMode === 'supabase'}
            isBusy={isBusy}
            hasActiveSheet={Boolean(character && character.campaignId === activeCampaign.id)}
            activeSheetId={character?.id ?? null}
            activeSheetName={character?.name}
            onBackToHub={() => {
              if (
                hasUnsavedChanges &&
                !window.confirm('You have unsaved changes. Return to Campaigns and discard them?')
              ) {
                return;
              }
              if (hasUnsavedChanges) discardUnsavedChanges();
              else cancelPendingRpAutoSave();
              setActiveCampaignId(null);
            }}
            onRenameCampaign={handleRenameCampaign}
            onUpdateEditors={handleUpdateCampaignEditors}
            onUpdateAllowedSources={handleUpdateCampaignAllowedSources}
            onSaveSharedData={handleSaveCampaignSharedData}
            onRemoveMember={handleRemoveCampaignMember}
            onRegenerateJoinCode={handleRegenerateJoinCode}
            onRestoreCampaignBackup={handleRestoreCampaignBackup}
            onDeleteCampaign={handleDeleteCampaign}
            onLeaveCampaign={handleLeaveCampaign}
            onCreateCharacterInCampaign={handleCreateCharacterInCampaign}
            onImportCharacterInCampaign={(file) =>
              handleImportCharacterFile(file, activeCampaign.id)
            }
            onExportCharacter={(record) => handleExportCharacter(record.data)}
            onAssignStandaloneToCampaign={(charId) =>
              handleAssignCharacterToCampaign(charId, activeCampaign.id)
            }
            onDetachCharacterToStandalone={(charId) =>
              handleAssignCharacterToCampaign(charId, null)
            }
            onUpdateCharacterEditors={handleUpdateCharacterEditors}
            onRequestCharacterTransfer={handleRequestCharacterTransfer}
            onCancelCharacterTransfer={handleCancelCharacterTransfer}
            onOpenCharacter={handleOpenCampaignCharacter}
            onUpdateInitiative={handleUpdateInitiative}
            onUpdateLinkedCharacterVitals={handleUpdateLinkedCharacterVitals}
            onRefreshCampaign={handleRefreshActiveCampaign}
            sheetSlot={campaignSubTab === 'sheet' ? renderCharacterWorkspace(isReadOnlySheet) : null}
          />
          </div>
        </Suspense>
        )
      ) : (
        <CampaignHub
          campaigns={visibleCampaigns}
          allCharacters={savedCharacters}
          currentUsername={currentUsername}
          isBusy={isBusy}
          initialJoinCode={pendingJoinCode}
          onClearInitialJoinCode={() => setPendingJoinCode(null)}
          errorMessage={campaignError}
          onDismissError={() => setCampaignError(null)}
          onCreateCampaign={handleCreateCampaign}
          onJoinCampaign={handleJoinCampaign}
          onImportCampaignBackup={handleImportCampaignBackup}
          onOpenCampaign={(campId) => {
            setCampaignError(null);
            setPendingJoinCode(null);
            setActiveCampaignId(campId);
            setCampaignSubTab('roster');
          }}
        />
      )}

      {levelUpModalOpen && character && !isReadOnlySheet && (
        compendium ? (
          <Suspense
            fallback={
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--folio-backdrop)] p-4 print:hidden">
                <div className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] px-6 py-4 text-xs text-[var(--folio-ink)]">
                  Loading level-up wizard...
                </div>
              </div>
            }
          >
            <LevelUpModal
              character={character}
              compendium={compendium}
              campaignAllowedSources={activeCharacterCampaign?.allowed_sources ?? null}
              onClose={() => setLevelUpModalOpen(false)}
              onApplyLevelUp={handleApplyLevelUp}
            />
          </Suspense>
        ) : (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--folio-backdrop)] p-2 sm:p-4 print:hidden"
            onClick={() => setLevelUpModalOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Loading rules compendium"
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[90dvh] w-full max-w-[calc(100vw-1rem)] flex-col overflow-y-auto rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] p-4 text-[var(--folio-ink)] shadow-xl sm:max-w-md"
            >
              {renderCompendiumGate('Loading rules compendium…')}
              <div className="mt-2 flex justify-center">
                <button
                  type="button"
                  onClick={() => setLevelUpModalOpen(false)}
                  className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3 py-1 text-xs text-[var(--folio-ink-muted)] transition-colors hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )
      )}

      {quickSearchOpen &&
        (compendium ? (
          <Suspense fallback={null}>
            <CompendiumSearchModal
              open={quickSearchOpen}
              onClose={() => setQuickSearchOpen(false)}
              compendium={compendium}
              ruleset={character?.ruleset ?? '2024'}
              allowedSources={
                activeCampaign?.allowed_sources ?? activeCharacterCampaign?.allowed_sources ?? null
              }
            />
          </Suspense>
        ) : (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--folio-backdrop)] p-2 sm:p-4 print:hidden"
            onClick={() => setQuickSearchOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Loading rules compendium"
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[90dvh] w-full max-w-[calc(100vw-1rem)] flex-col overflow-y-auto rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] p-4 text-[var(--folio-ink)] shadow-xl sm:max-w-md"
            >
              {renderCompendiumGate('Loading rules compendium…')}
              <div className="mt-2 flex justify-center">
                <button
                  type="button"
                  onClick={() => setQuickSearchOpen(false)}
                  className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3 py-1 text-xs text-[var(--folio-ink-muted)] transition-colors hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        ))}
    </div>
  );
}
