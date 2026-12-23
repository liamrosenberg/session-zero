import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  Download,
  HardDrive,
  Moon,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sun,
  Trash2,
  Upload,
  User,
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
import type { FolioTheme } from '../hooks/useTheme';
import { isPlainLeftClick } from '../utils/router';

export type AppViewMode = 'standalone' | 'campaigns';
export type SheetMode = 'play' | 'edit';
export type AutoSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

interface TopBarProps {
  viewMode: AppViewMode;
  onChangeViewMode: (mode: AppViewMode) => void;
  onGoHome?: () => void;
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
  isPersisted?: boolean;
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
  theme?: FolioTheme;
  onToggleTheme?: () => void;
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
  onGoHome,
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
  isPersisted = true,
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
  theme = 'light',
  onToggleTheme,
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
      className="sticky top-0 z-30 border-b border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] text-[var(--folio-ink)] print:hidden"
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

      {/* Tier 1: Archival Folio Navigation Ledger */}
      <div className="mx-auto flex max-w-[1640px] flex-wrap items-center justify-between gap-2 px-3 py-2 sm:gap-3 sm:px-5">
        {/* Left: Editorial Wordmark + Text-First Navigation */}
        <div className="flex min-w-0 flex-wrap items-center gap-3 sm:gap-4">
          <div className="flex shrink-0 items-baseline gap-2">
            <h1 className="font-folio-display text-[18px] font-semibold leading-none tracking-[-0.02em] text-[var(--folio-ink)]">
              <a
                href="/"
                onClick={(e) => {
                  if (isPlainLeftClick(e)) {
                    e.preventDefault();
                    if (onGoHome) {
                      onGoHome();
                    } else {
                      onChangeViewMode('campaigns');
                    }
                  }
                }}
                className="hover:opacity-80 transition-opacity"
              >
                Session Zero
              </a>
            </h1>
            <span
              title={
                manifest
                  ? `${manifest.counts.classes} classes · ${manifest.counts.races} species · ${manifest.counts.spells} spells · ${manifest.counts.feats} feats`
                  : 'Preloading 5e rules compendium in the background…'
              }
              className="hidden text-[11px] italic text-[var(--folio-ink-muted)] lg:inline"
            >
              {manifest
                ? `5e · ${manifest.sourceType === '5etools-src' ? '5etools' : 'Starter'}`
                : '5e · Loading…'}
            </span>
          </div>

          <div className="hidden h-4 w-px shrink-0 bg-[var(--folio-rule)] sm:block" />

          <nav className="inline-flex shrink-0 items-center gap-3 text-xs sm:gap-4">
            <button
              type="button"
              onClick={() => onChangeViewMode('standalone')}
              className={`inline-flex h-8 items-center gap-1.5 border-b-2 px-0.5 font-medium transition-colors ${
                viewMode === 'standalone'
                  ? 'border-[var(--folio-accent)] text-[var(--folio-ink)]'
                  : 'border-transparent text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
              }`}
            >
              <span>Standalone</span>
              <span className="font-folio-mono text-[10px] text-[var(--folio-ink-faint)]">
                {standaloneCharacters.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('campaigns')}
              className={`inline-flex h-8 items-center gap-1.5 border-b-2 px-0.5 font-medium transition-colors ${
                viewMode === 'campaigns'
                  ? 'border-[var(--folio-accent)] text-[var(--folio-ink)]'
                  : 'border-transparent text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
              }`}
            >
              <span className="max-w-[130px] truncate sm:max-w-[180px]">
                {activeCampaignName && viewMode === 'campaigns' ? activeCampaignName : 'Campaigns'}
              </span>
              <span className="font-folio-mono text-[10px] text-[var(--folio-ink-faint)]">
                {campaigns.length}
              </span>
            </button>
          </nav>
        </div>

        {/* Right: Quick-Search, Account & Sync Ledger */}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {onOpenQuickSearch && (
            <button
              type="button"
              onClick={onOpenQuickSearch}
              title="Search spells, conditions, masteries, feats & items (Ctrl/Cmd + K)"
              className="inline-flex h-8 items-center gap-1.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] px-2.5 text-xs text-[var(--folio-ink-muted)] transition-colors hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
            >
              <Search className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Search</span>
              <kbd className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1 py-0.2 text-[10px] text-[var(--folio-ink-faint)]">
                ⌘K
              </kbd>
            </button>
          )}
          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={
                theme === 'dark'
                  ? 'Switch to Light Paper mode'
                  : 'Switch to Dark mode'
              }
              className="inline-flex h-8 items-center gap-1.5 rounded-[2px] border border-transparent px-2 text-xs text-[var(--folio-ink-muted)] transition-colors hover:border-[var(--folio-rule)] hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)] print:hidden"
            >
              {theme === 'dark' ? (
                <Sun className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Moon className="h-3.5 w-3.5 shrink-0" />
              )}
              <span className="hidden sm:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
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
                className="font-folio-mono h-8 w-28 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] px-2 text-xs text-[var(--folio-ink)] outline-none"
              />
              <button
                type="submit"
                className="inline-flex h-8 w-7 items-center justify-center rounded-[2px] bg-[var(--folio-ink)] text-[var(--folio-paper)]"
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
                className="inline-flex h-8 w-7 items-center justify-center rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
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
              className="font-folio-mono inline-flex h-8 items-center gap-1.5 rounded-[2px] border border-transparent px-2 text-[11px] text-[var(--folio-ink-muted)] transition-colors hover:border-[var(--folio-rule)] hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]"
            >
              <User className="h-3 w-3 shrink-0 text-[var(--folio-ink-faint)]" />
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
            className={`inline-flex h-8 items-center gap-1.5 px-1.5 text-[11px] font-medium ${
              realtimeConnectionState === 'offline' || realtimeConnectionState === 'reconnecting'
                ? 'rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-2 text-[var(--folio-accent)]'
                : 'text-[var(--folio-ink-muted)]'
            }`}
          >
            {realtimeConnectionState === 'offline' ? (
              <>
                <WifiOff className="h-3 w-3 shrink-0" />
                <span>Offline</span>
              </>
            ) : realtimeConnectionState === 'reconnecting' ? (
              <>
                <RefreshCw className="h-3 w-3 shrink-0 animate-spin" />
                <span>Reconnecting…</span>
              </>
            ) : storageMode === 'supabase' ? (
              <>
                <Cloud className="h-3 w-3 shrink-0 text-[var(--folio-ink-muted)]" />
                <span className="hidden sm:inline">Synced</span>
              </>
            ) : (
              <>
                <HardDrive className="h-3 w-3 shrink-0 text-[var(--folio-ink-faint)]" />
                <span className="hidden sm:inline">Local</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Tier 2: Contextual Character Ledger Toolbar */}
      {showCharacterToolbar && (
        <div className="border-t border-[var(--folio-rule)] bg-[var(--folio-paper-inset)]">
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
                    className="h-8 min-w-0 max-w-full flex-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] px-2.5 text-xs text-[var(--folio-ink)] outline-none transition-colors focus:border-[var(--folio-rule-strong)] sm:min-w-[180px] sm:max-w-[250px] sm:flex-initial"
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
                    className="inline-flex h-8 items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] px-2.5 text-xs font-medium text-[var(--folio-ink)] transition-colors hover:border-[var(--folio-rule-strong)] hover:bg-[var(--folio-paper)]"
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
                        className="h-8 max-w-[190px] rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] px-2.5 text-xs text-[var(--folio-ink-muted)] outline-none transition-colors hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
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
                <div className="flex min-w-0 items-baseline gap-2 text-xs">
                  <span className="font-folio-display truncate text-sm font-semibold text-[var(--folio-ink)]">
                    {activeName || 'Unnamed Character'}
                  </span>
                  {activeCampaignName && (
                    <span className="hidden truncate text-[11px] italic text-[var(--folio-ink-muted)] sm:inline">
                      · {activeCampaignName}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Right: Play/Edit Ledger Switch + Auto-Save + Primary Save + Compact "⋯" Menu */}
            <div className="flex flex-wrap items-center gap-2">
              {canEditActiveSheet ? (
                <>
                  <div
                    role="group"
                    aria-label="Character sheet mode"
                    className="inline-flex h-8 items-center rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] p-0.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onChangeSheetMode('play')}
                      title="Play Mode — full-width tabbed character sheet"
                      className={`inline-flex h-full items-center gap-1 rounded-[1px] px-2.5 font-medium transition-colors ${
                        sheetMode === 'play'
                          ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                          : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                      }`}
                    >
                      <Play className="h-3 w-3" />
                      <span>Play</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeSheetMode('edit')}
                      title="Edit Mode — character builder alongside live sheet"
                      className={`inline-flex h-full items-center gap-1 rounded-[1px] px-2.5 font-medium transition-colors ${
                        sheetMode === 'edit'
                          ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                          : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                      }`}
                    >
                      <Pencil className="h-3 w-3" />
                      <span>Edit</span>
                    </button>
                  </div>

                  <div className="hidden h-4 w-px bg-[var(--folio-rule)] sm:block" />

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
                      className={`inline-flex h-8 items-center gap-1.5 rounded-[2px] border px-2 text-[11px] font-medium transition-colors ${
                        autoSaveEnabled
                          ? 'border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] text-[var(--folio-ink)] hover:border-[var(--folio-rule-strong)]'
                          : 'border-transparent text-[var(--folio-ink-faint)] hover:border-[var(--folio-rule)] hover:text-[var(--folio-ink-muted)]'
                      }`}
                    >
                      <span
                        className={`relative inline-flex h-3.5 w-6 shrink-0 items-center rounded-full border transition-colors ${
                          autoSaveEnabled
                            ? 'border-[var(--folio-rule-strong)] bg-[var(--folio-ink)]'
                            : 'border-[var(--folio-rule)] bg-[var(--folio-paper)]'
                        }`}
                      >
                        <span
                          className={`h-2.5 w-2.5 rounded-full transition-transform ${
                            autoSaveEnabled
                              ? 'translate-x-2.5 bg-[var(--folio-paper)]'
                              : 'translate-x-0.5 bg-[var(--folio-ink-faint)]'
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
                            : !isPersisted
                              ? 'Pristine draft — edit to auto-save or click Save to create now'
                              : 'All changes saved'
                      }
                      className={`inline-flex h-8 items-center gap-1.5 rounded-[2px] px-3 text-xs font-medium transition-colors disabled:opacity-50 ${
                        isDirty
                          ? 'bg-[var(--folio-accent)] text-[var(--folio-paper)] hover:bg-[var(--folio-ink)]'
                          : 'border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] text-[var(--folio-ink)] hover:border-[var(--folio-rule-strong)]'
                      }`}
                    >
                      {isDirty && <span className="h-1.5 w-1.5 rounded-full bg-[var(--folio-paper)]" />}
                      <Save className="h-3.5 w-3.5" />
                      <span>
                        {autoSaveStatus === 'saving'
                          ? 'Saving…'
                          : autoSaveStatus === 'error' && isDirty
                            ? 'Retry Save'
                            : isDirty || !isPersisted
                              ? 'Save'
                              : 'Saved'}
                      </span>
                    </button>
                  </div>
                </>
              ) : (
                <span className="inline-flex h-8 items-center text-[11px] italic text-[var(--folio-ink-muted)]">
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
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-[2px] border transition-colors disabled:opacity-50 ${
                    moreMenuOpen
                      ? 'border-[var(--folio-rule-strong)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                      : 'border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                  }`}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>

                {moreMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-full z-40 mt-1.5 w-48 overflow-hidden rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] p-1 shadow-lg"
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
                        className="flex w-full items-center gap-2 rounded-[2px] px-2.5 py-1.5 text-left text-xs text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-paper-inset)] disabled:opacity-40"
                      >
                        <Upload className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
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
                      className="flex w-full items-center gap-2 rounded-[2px] px-2.5 py-1.5 text-left text-xs text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-paper-inset)]"
                    >
                      <Download className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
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
                      className="flex w-full items-center gap-2 rounded-[2px] px-2.5 py-1.5 text-left text-xs text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-paper-inset)] disabled:opacity-40"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 text-[var(--folio-ink-muted)] ${isBusy ? 'animate-spin' : ''}`}
                      />
                      <span>Reload / Load</span>
                    </button>

                    {canDeleteActiveSheet && (
                      <>
                        <div className="my-1 border-t border-[var(--folio-rule)]" />
                        <button
                          type="button"
                          role="menuitem"
                          disabled={isBusy}
                          onClick={() => {
                            setMoreMenuOpen(false);
                            onDelete();
                          }}
                          className="flex w-full items-center gap-2 rounded-[2px] px-2.5 py-1.5 text-left text-xs font-medium text-[var(--folio-accent)] transition-colors hover:bg-[var(--folio-accent-soft)] disabled:opacity-40"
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
        <div className="border-t border-[var(--folio-rule)] bg-[var(--folio-accent-soft)] px-4 py-1 text-center text-[11px] font-medium text-[var(--folio-ink)]">
          {statusMessage}
        </div>
      )}
    </header>
  );
}
