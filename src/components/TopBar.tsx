import { useRef, useState } from 'react';
import {
  Check,
  Cloud,
  HardDrive,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  User,
  Users,
  X,
} from 'lucide-react';
import type { CompendiumManifest } from '../types/compendium';
import type { CampaignRecord } from '../types/campaign';
import {
  isCharacterEditor,
  type StorageBackendMode,
  type StoredCharacterRecord,
} from '../persistence/storage';

export type AppViewMode = 'standalone' | 'campaigns';

interface TopBarProps {
  viewMode: AppViewMode;
  onChangeViewMode: (mode: AppViewMode) => void;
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
  storageMode: StorageBackendMode;
  statusMessage: string | null;
  manifest: CompendiumManifest;
  onSelectCharacter: (id: string) => void;
  onCreateNew: () => void;
  onImportStandaloneCharacter: (file: File) => void;
  onAssignCurrentToCampaign?: (campaignId: string) => void;
  onSave: () => void;
  onReload: () => void;
  onDelete: () => void;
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
  storageMode,
  statusMessage,
  manifest,
  onSelectCharacter,
  onCreateNew,
  onImportStandaloneCharacter,
  onAssignCurrentToCampaign,
  onSave,
  onReload,
  onDelete,
}: TopBarProps) {
  const [editingUser, setEditingUser] = useState(false);
  const [draftUser, setDraftUser] = useState(currentUsername);
  const importInputRef = useRef<HTMLInputElement>(null);

  const hasActiveSavedStandalone = standaloneCharacters.some((c) => c.id === activeId);

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800/90 bg-zinc-950/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1640px] flex-wrap items-center justify-between gap-3 px-5 py-2.5">
        {/* Wordmark + Primary Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900 font-mono text-xs font-semibold tracking-tight text-zinc-100">
              S0
            </div>
            <div className="flex items-baseline gap-2">
              <h1 className="text-sm font-semibold tracking-tight text-zinc-100">Session Zero</h1>
              <span
                title={`${manifest.counts.classes} classes · ${manifest.counts.races} species · ${manifest.counts.spells} spells · ${manifest.counts.feats} feats`}
                className="hidden text-[11px] text-zinc-500 xl:inline"
              >
                5e · {manifest.sourceType === '5etools-src' ? '5etools' : 'Starter'}
              </span>
            </div>
          </div>

          <div className="h-4 w-px bg-zinc-800" />

          {/* Mode Tabs: Standalone Characters vs Campaigns */}
          <nav className="inline-flex rounded-md border border-zinc-800 bg-zinc-900/80 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => onChangeViewMode('standalone')}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-medium transition ${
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
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-medium transition ${
                viewMode === 'campaigns'
                  ? 'bg-zinc-100 text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <Users className="h-3 w-3" />
              <span>{activeCampaignName && viewMode === 'campaigns' ? activeCampaignName : 'Campaigns'}</span>
              <span className="font-mono text-[10px] opacity-70">{campaigns.length}</span>
            </button>
          </nav>
        </div>

        {/* Right Controls: Standalone Switcher + Sheet Actions + User Handle + Sync */}
        <div className="flex flex-wrap items-center gap-2">
          {viewMode === 'standalone' && (
            <div className="flex flex-wrap items-center gap-1.5">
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
                className="h-8 min-w-[180px] max-w-[230px] rounded-md border border-zinc-800 bg-zinc-900 px-2.5 text-xs text-zinc-100 outline-none transition focus:border-zinc-500"
              >
                {!hasActiveSavedStandalone && (
                  <option value="__unsaved__">{activeName || 'New Adventurer'} (unsaved)</option>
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
                className="inline-flex h-8 items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:text-zinc-100"
              >
                <Plus className="h-3.5 w-3.5" />
                New
              </button>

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
              <button
                type="button"
                disabled={isBusy}
                onClick={() => importInputRef.current?.click()}
                title="Import a character JSON file as a Standalone Character"
                className="inline-flex h-8 items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:text-zinc-100 disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                Import JSON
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
                  className="h-8 rounded-md border border-zinc-800 bg-zinc-950 px-2 text-[11px] text-zinc-400 outline-none transition hover:border-zinc-600 hover:text-zinc-200"
                >
                  <option value="">Move to Campaign...</option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {showSheetActions && (
            <>
              <div className="hidden h-4 w-px bg-zinc-800 sm:block" />
              <div className="flex items-center gap-1.5">
                {canEditActiveSheet && (
                  <>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={onSave}
                      title={isDirty ? 'Unsaved changes — click to save' : 'All changes saved'}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition disabled:opacity-50 ${
                        isDirty
                          ? 'bg-zinc-100 text-zinc-950 hover:bg-white'
                          : 'border border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800'
                      }`}
                    >
                      {isDirty && <span className="h-1.5 w-1.5 rounded-full bg-zinc-950" />}
                      <Save className="h-3.5 w-3.5" />
                      {isDirty ? 'Save' : 'Saved'}
                    </button>
                    {isDirty && (
                      <span className="hidden text-[10px] font-medium text-zinc-400 sm:inline">
                        Unsaved
                      </span>
                    )}
                  </>
                )}

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onReload}
                  title="Reload characters & campaigns"
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:text-zinc-100 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${isBusy ? 'animate-spin' : ''}`} />
                  Load
                </button>

                {canDeleteActiveSheet && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={onDelete}
                    title="Delete character"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-zinc-500 transition hover:border-zinc-700 hover:text-zinc-200 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </>
          )}

          <div className="hidden h-4 w-px bg-zinc-800 sm:block" />

          {/* Player / DM Username Pill */}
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
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 font-mono text-[11px] text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100"
            >
              <User className="h-3 w-3 text-zinc-500" />
              <span>@{currentUsername}</span>
            </button>
          )}

          {/* Minimal Sync Indicator */}
          <div
            title={
              storageMode === 'supabase'
                ? 'Synced with Supabase'
                : 'Local storage mode (configure VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY for cloud sync)'
            }
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-zinc-800/80 bg-zinc-950 px-2.5 text-[11px] font-medium text-zinc-400"
          >
            {storageMode === 'supabase' ? (
              <>
                <Cloud className="h-3 w-3 text-zinc-200" />
                <span>Supabase</span>
              </>
            ) : (
              <>
                <HardDrive className="h-3 w-3 text-zinc-500" />
                <span>Local</span>
              </>
            )}
          </div>
        </div>
      </div>

      {statusMessage && (
        <div className="border-t border-zinc-800/70 bg-zinc-900/70 px-4 py-1 text-center text-[11px] text-zinc-300">
          {statusMessage}
        </div>
      )}
    </header>
  );
}
