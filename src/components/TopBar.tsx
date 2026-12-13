import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  Download,
  HardDrive,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Upload,
  User,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import type { CompendiumManifest } from '../types/compendium';
import type { CampaignRecord } from '../types/campaign';
import {
  isCharacterEditor,
  type RealtimeConnectionState,
  type StorageBackendMode,
  type StoredCharacterRecord,
} from '../persistence/storage';

export type AppViewMode = 'standalone' | 'campaigns';
export type SheetMode = 'play' | 'edit';
export type AutoSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

interface TopBarProps {
  viewMode: AppViewMode;
  onChangeViewMode: (mode: AppViewMode) => void;
  sheetMode: SheetMode;
  onChangeSheetMode: (mode: SheetMode) => void;
  currentUsername: string;
  onChangeUsername: (nextUsername: string) => void;
  campaigns: CampaignRecord[];
  activeCampaignName?: string | null;
  standaloneCharacters: StoredCharacterRecord[];
  activeId: string;
  activeName: string;
  showSheetActions: boolean;
  canEditActiveSheet: boolean;
  canDeleteActiveSheet?: boolean;
  isDirty: boolean;
  isBusy: boolean;
  autoSaveEnabled: boolean;
  autoSaveStatus: AutoSaveStatus;
  onToggleAutoSave: () => void;
  storageMode: StorageBackendMode;
  realtimeConnectionState?: RealtimeConnectionState;
  statusMessage: string | null;
  manifest?: CompendiumManifest | null;
  onSelectCharacter: (id: string) => void;
  onCreateNew: () => void;
  onImportStandaloneCharacter: (file: File) => void;
  onExportCurrentCharacter: () => void;
  onAssignCurrentToCampaign?: (campaignId: string) => void;
  onSave: () => void;
  onReload: () => void;
  onDelete: () => void;
  onOpenQuickSearch?: () => void;
}

function getRecordTotalLevel(rec: StoredCharacterRecord): number {
  if (Array.isArray(rec.data.classes) && rec.data.classes.length > 0) {
    return rec.data.classes.reduce((sum, c) => sum + (c.level || 0), 0);
  }
  return 1;
}

export function TopBar({
  viewMode,
  onChangeViewMode,
  sheetMode,
  onChangeSheetMode,
  currentUsername,
  onChangeUsername,
  campaigns,
  activeCampaignName,
  standaloneCharacters,
  activeId,
  activeName,
  showSheetActions,
  canEditActiveSheet,
  canDeleteActiveSheet = canEditActiveSheet,
  isDirty,
  isBusy,
  autoSaveEnabled,
  autoSaveStatus,
  onToggleAutoSave,
  storageMode,
  realtimeConnectionState,
  statusMessage,
  manifest,
  onSelectCharacter,
  onCreateNew,
  onImportStandaloneCharacter,
  onExportCurrentCharacter,
  onAssignCurrentToCampaign,
  onSave,
  onReload,
  onDelete,
  onOpenQuickSearch,
}: TopBarProps) {
  const [editingUser, setEditingUser] = useState(false);
  const [draftUser, setDraftUser] = useState(currentUsername);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);

  // Measure sticky header height dynamically into CSS variable `--topbar-height`
  // so sticky panels below never overlap if Tier 1/Tier 2 wraps on narrower screens.
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const syncHeight = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h > 0) {
        document.documentElement.style.setProperty('--topbar-height', `${h}px`);
      }
    };
    syncHeight();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(syncHeight);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', syncHeight);
    return () => window.removeEventListener('resize', syncHeight);
  }, []);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [moreMenuOpen]);

  const hasActiveSavedStandalone = standaloneCharacters.some((c) => c.id === activeId);
  const showCharacterToolbar = viewMode === 'standalone' || showSheetActions;

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-30 border-b border-zinc-800/90 bg-zinc-950/95 backdrop-blur-md print:hidden"
    >
      {/* Hidden file input for Import JSON (kept mounted outside dropdown) */}
      <input
        ref={importInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onImportStandaloneCharacter(file);
        }}
      />

      {/* Tier 1: Global Navigation Bar */}
      <div className="mx-auto flex max-w-[1640px] flex-wrap items-center justify-between gap-2 px-3 py-2 sm:gap-2.5 sm:px-5">
        {/* Left: Wordmark + Segmented Mode Switcher */}
        <div className="flex min-w-0 flex-wrap items-center gap-2.5 sm:gap-3">
          <div className="flex shrink-0 items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900 font-mono text-xs font-semibold tracking-tight text-zinc-100">
              S0
            </div>
            <div className="flex items-baseline gap-2">
              <h1 className="text-sm font-semibold tracking-tight text-zinc-100">Session Zero</h1>
              <span
                title={
                  manifest
                    ? `${manifest.counts.classes} classes · ${manifest.counts.races} species · ${manifest.counts.spells} spells · ${manifest.counts.feats} feats`
                    : 'Preloading 5e rules compendium in the background…'
                }
                className="hidden text-[11px] text-zinc-500 lg:inline"
              >
                {manifest
                  ? `5e · ${manifest.sourceType === '5etools-src' ? '5etools' : 'Starter'}`
                  : '5e · Loading…'}
              </span>
            </div>
          </div>

          <div className="hidden h-4 w-px shrink-0 bg-zinc-800 sm:block" />

          <nav className="inline-flex h-8 shrink-0 items-center rounded-md border border-zinc-800 bg-zinc-900/80 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => onChangeViewMode('standalone')}
              className={`inline-flex h-full items-center gap-1.5 rounded px-2.5 font-medium transition ${
                viewMode === 'standalone'
                  ? 'bg-zinc-100 text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <span>Standalone</span>
              <span className="font-mono text-[10px] opacity-70">
                {standaloneCharacters.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('campaigns')}
              className={`inline-flex h-full items-center gap-1.5 rounded px-2.5 font-medium transition ${
                viewMode === 'campaigns'
                  ? 'bg-zinc-100 text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <Users className="h-3 w-3 shrink-0" />
              <span className="max-w-[130px] truncate sm:max-w-[180px]">
                {activeCampaignName && viewMode === 'campaigns' ? activeCampaignName : 'Campaigns'}
              </span>
              <span className="font-mono text-[10px] opacity-70">{campaigns.length}</span>
            </button>
          </nav>
        </div>

        {/* Right: Quick-Search, Global Account & Sync Status */}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {onOpenQuickSearch && (
            <button
              type="button"
              onClick={onOpenQuickSearch}
              title="Search spells, conditions, masteries, feats & items (Ctrl/Cmd + K)"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900/70 px-2.5 text-xs text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-100"
            >
              <Search className="h-3.5 w-3.5 text-zinc-400" />
              <span className="hidden sm:inline">Search</span>
              <kbd className="rounded border border-zinc-800 bg-zinc-950 px-1 py-0.2 font-mono text-[10px] text-zinc-500">
                ⌘K
              </kbd>
            </button>
          )}
          {editingUser ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (draftUser.trim()) {
                  onChangeUsername(draftUser.trim());
                }
                setEditingUser(false);
              }}
              className="flex items-center gap-1"
            >
              <input
                type="text"
                value={draftUser}
                onChange={(e) => setDraftUser(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setDraftUser(currentUsername);
                    setEditingUser(false);
                  }
                }}
                aria-label="Username"
                autoFocus
                className="h-8 w-28 rounded-md border border-zinc-600 bg-zinc-900 px-2 font-mono text-xs text-zinc-100 outline-none"
              />
              <button
                type="submit"
                className="inline-flex h-8 w-7 items-center justify-center rounded-md bg-zinc-100 text-zinc-950"
                title="Switch username"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraftUser(currentUsername);
                  setEditingUser(false);
                }}
                className="inline-flex h-8 w-7 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setDraftUser(currentUsername);
                setEditingUser(true);
              }}
              title="Click to switch your player / DM username"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900/70 px-2.5 font-mono text-[11px] text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100"
            >
              <User className="h-3 w-3 text-zinc-500" />
              <span className="max-w-[110px] truncate">@{currentUsername}</span>
            </button>
          )}

          <div
            title={
              realtimeConnectionState === 'offline'
                ? 'Offline — changes are cached locally and will sync when back online'
                : realtimeConnectionState === 'reconnecting'
                  ? 'Reconnecting live sync…'
                  : storageMode === 'supabase'
                    ? 'Synced with Supabase'
                    : 'Local storage mode (configure VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY for cloud sync)'
            }
            role={
              realtimeConnectionState === 'offline' || realtimeConnectionState === 'reconnecting'
                ? 'status'
                : undefined
            }
            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-medium ${
              realtimeConnectionState === 'offline' || realtimeConnectionState === 'reconnecting'
                ? 'border-zinc-700 bg-zinc-900 text-zinc-200'
                : 'border-zinc-800/80 bg-zinc-950 text-zinc-400'
            }`}
          >
            {realtimeConnectionState === 'offline' ? (
              <>
                <WifiOff className="h-3 w-3 text-zinc-400" />
                <span>Offline</span>
              </>
            ) : realtimeConnectionState === 'reconnecting' ? (
              <>
                <RefreshCw className="h-3 w-3 animate-spin text-zinc-300" />
                <span>Reconnecting…</span>
              </>
            ) : storageMode === 'supabase' ? (
              <>
                <Cloud className="h-3 w-3 text-zinc-200" />
                <span className="hidden sm:inline">Supabase</span>
              </>
            ) : (
              <>
                <HardDrive className="h-3 w-3 text-zinc-500" />
                <span className="hidden sm:inline">Local</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Tier 2: Contextual Character Toolbar */}
      {showCharacterToolbar && (
        <div className="border-t border-zinc-800/80 bg-zinc-900/45">
          <div className="mx-auto flex max-w-[1640px] flex-wrap items-center justify-between gap-2 px-3 py-1.5 sm:px-5">
            {/* Left: Character Switcher, + New, Move to Campaign (Standalone) or Campaign Sheet label */}
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:flex-initial">
              {viewMode === 'standalone' ? (
                <>
                  <label htmlFor="character-switcher" className="sr-only">
                    Select Standalone Character
                  </label>
                  <select
                    id="character-switcher"
                    value={hasActiveSavedStandalone ? activeId : '__unsaved__'}
                    onChange={(e) => {
                      if (e.target.value !== '__unsaved__') {
                        onSelectCharacter(e.target.value);
                      }
                    }}
                    className="h-8 min-w-0 max-w-full flex-1 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 text-xs text-zinc-100 outline-none transition focus:border-zinc-500 sm:min-w-[180px] sm:max-w-[250px] sm:flex-initial"
                  >
                    {!hasActiveSavedStandalone && (
                      <option value="__unsaved__">
                        {activeName || 'John Dungeon'} (unsaved)
                      </option>
                    )}
                    {standaloneCharacters.map((rec) => {
                      const isShared = isCharacterEditor(rec, currentUsername);
                      return (
                        <option key={rec.id} value={rec.id}>
                          {rec.name} · Lv {getRecordTotalLevel(rec)} ({rec.data.ruleset})
                          {isShared ? ' · Shared' : ''}
                        </option>
                      );
                    })}
                  </select>

                  <button
                    type="button"
                    onClick={onCreateNew}
                    title="New standalone character"
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>New</span>
                  </button>

                  {campaigns.length > 0 &&
                    hasActiveSavedStandalone &&
                    canDeleteActiveSheet &&
                    onAssignCurrentToCampaign && (
                      <select
                        aria-label="Move character to campaign"
                        value=""
                        onChange={(e) => {
                          if (e.target.value) onAssignCurrentToCampaign(e.target.value);
                        }}
                        className="h-8 max-w-[190px] rounded-md border border-zinc-800 bg-zinc-950 px-2.5 text-xs text-zinc-400 outline-none transition hover:border-zinc-600 hover:text-zinc-200"
                      >
                        <option value="">Move to Campaign...</option>
                        {campaigns.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    )}
                </>
              ) : (
                <div className="flex min-w-0 items-center gap-2 text-xs">
                  <span className="truncate font-medium text-zinc-200">
                    {activeName || 'Unnamed Character'}
                  </span>
                  {activeCampaignName && (
                    <span className="hidden truncate rounded border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[11px] text-zinc-400 sm:inline">
                      {activeCampaignName}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Right: Play/Edit Segmented Toggle + Primary Save Button + Compact "⋯" More Actions Menu */}
            <div className="flex flex-wrap items-center gap-2">
              {canEditActiveSheet ? (
                <>
                  <div
                    role="group"
                    aria-label="Character sheet mode"
                    className="inline-flex h-8 items-center rounded-md border border-zinc-800 bg-zinc-950 p-0.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onChangeSheetMode('play')}
                      title="Play Mode — full-width tabbed character sheet"
                      className={`inline-flex h-full items-center gap-1 rounded px-2.5 font-medium transition ${
                        sheetMode === 'play'
                          ? 'bg-zinc-100 text-zinc-950'
                          : 'text-zinc-400 hover:text-zinc-100'
                      }`}
                    >
                      <Play className="h-3 w-3" />
                      <span>Play</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeSheetMode('edit')}
                      title="Edit Mode — character builder alongside live sheet"
                      className={`inline-flex h-full items-center gap-1 rounded px-2.5 font-medium transition ${
                        sheetMode === 'edit'
                          ? 'bg-zinc-100 text-zinc-950'
                          : 'text-zinc-400 hover:text-zinc-100'
                      }`}
                    >
                      <Pencil className="h-3 w-3" />
                      <span>Edit</span>
                    </button>
                  </div>

                  <div className="hidden h-4 w-px bg-zinc-800 sm:block" />

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={autoSaveEnabled}
                      onClick={onToggleAutoSave}
                      title={
                        autoSaveEnabled
                          ? 'Auto-Save is On (automatically saves after 1.2s). Click to switch to manual Save.'
                          : 'Auto-Save is Off (manual Save only). Click to enable Auto-Save.'
                      }
                      className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2 text-[11px] font-medium transition ${
                        autoSaveEnabled
                          ? 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-zinc-500 hover:text-zinc-100'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-500 hover:border-zinc-700 hover:text-zinc-300'
                      }`}
                    >
                      <span
                        className={`relative inline-flex h-3.5 w-6 shrink-0 items-center rounded-full border transition ${
                          autoSaveEnabled
                            ? 'border-zinc-300 bg-zinc-100'
                            : 'border-zinc-700 bg-zinc-900'
                        }`}
                      >
                        <span
                          className={`h-2.5 w-2.5 rounded-full transition-transform ${
                            autoSaveEnabled
                              ? 'translate-x-2.5 bg-zinc-950'
                              : 'translate-x-0.5 bg-zinc-500'
                          }`}
                        />
                      </span>
                      <span className="hidden sm:inline">Auto-Save</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy || autoSaveStatus === 'saving'}
                      onClick={onSave}
                      title={
                        autoSaveStatus === 'error' && isDirty
                          ? 'Auto-save failed — click Save to retry'
                          : isDirty
                            ? autoSaveEnabled
                              ? 'Unsaved changes — click to save immediately'
                              : 'Unsaved changes — click to save'
                            : 'All changes saved'
                      }
                      className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition disabled:opacity-50 ${
                        isDirty
                          ? 'bg-zinc-100 text-zinc-950 hover:bg-white'
                          : 'border border-zinc-800 bg-zinc-950 text-zinc-200 hover:border-zinc-600 hover:bg-zinc-900'
                      }`}
                    >
                      {isDirty && <span className="h-1.5 w-1.5 rounded-full bg-zinc-950" />}
                      <Save className="h-3.5 w-3.5" />
                      <span>
                        {autoSaveStatus === 'saving'
                          ? 'Saving…'
                          : autoSaveStatus === 'error' && isDirty
                            ? 'Retry Save'
                            : isDirty
                              ? 'Save'
                              : 'Saved'}
                      </span>
                    </button>
                  </div>
                </>
              ) : (
                <span className="inline-flex h-8 items-center rounded-md border border-zinc-800 bg-zinc-950 px-2.5 text-[11px] text-zinc-400">
                  Play Mode · Read-only
                </span>
              )}

              {/* Compact "⋯" More Actions Menu */}
              <div ref={moreMenuRef} className="relative">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setMoreMenuOpen((prev) => !prev)}
                  aria-haspopup="menu"
                  aria-expanded={moreMenuOpen}
                  aria-label="More character actions"
                  title="More actions (Import, Export, Reload, Delete)"
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-md border transition disabled:opacity-50 ${
                    moreMenuOpen
                      ? 'border-zinc-600 bg-zinc-800 text-zinc-100'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600 hover:text-zinc-100'
                  }`}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>

                {moreMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-full z-40 mt-1.5 w-48 overflow-hidden rounded-lg border border-zinc-700/90 bg-zinc-950 p-1 shadow-2xl"
                  >
                    {viewMode === 'standalone' && (
                      <button
                        type="button"
                        role="menuitem"
                        disabled={isBusy}
                        onClick={() => {
                          setMoreMenuOpen(false);
                          importInputRef.current?.click();
                        }}
                        className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-zinc-200 transition hover:bg-zinc-900 disabled:opacity-40"
                      >
                        <Upload className="h-3.5 w-3.5 text-zinc-400" />
                        <span>Import JSON</span>
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onExportCurrentCharacter();
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-zinc-200 transition hover:bg-zinc-900"
                    >
                      <Download className="h-3.5 w-3.5 text-zinc-400" />
                      <span>Export JSON</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      disabled={isBusy}
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onReload();
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-zinc-200 transition hover:bg-zinc-900 disabled:opacity-40"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 text-zinc-400 ${isBusy ? 'animate-spin' : ''}`}
                      />
                      <span>Reload / Load</span>
                    </button>

                    {canDeleteActiveSheet && (
                      <>
                        <div className="my-1 border-t border-zinc-800/90" />
                        <button
                          type="button"
                          role="menuitem"
                          disabled={isBusy}
                          onClick={() => {
                            setMoreMenuOpen(false);
                            onDelete();
                          }}
                          className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-red-400 transition hover:bg-red-950/60 hover:text-red-300 disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete Character</span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {statusMessage && (
        <div className="border-t border-zinc-800/70 bg-zinc-900/80 px-4 py-1 text-center text-[11px] text-zinc-300">
          {statusMessage}
        </div>
      )}
    </header>
  );
}
