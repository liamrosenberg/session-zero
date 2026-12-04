import { Cloud, HardDrive, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import type { CompendiumManifest } from '../types/compendium';
import type { StorageBackendMode, StoredCharacterRecord } from '../persistence/storage';

interface TopBarProps {
  characters: StoredCharacterRecord[];
  activeId: string;
  activeName: string;
  isDirty: boolean;
  isBusy: boolean;
  storageMode: StorageBackendMode;
  statusMessage: string | null;
  manifest: CompendiumManifest;
  onSelectCharacter: (id: string) => void;
  onCreateNew: () => void;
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
  characters,
  activeId,
  activeName,
  isDirty,
  isBusy,
  storageMode,
  statusMessage,
  manifest,
  onSelectCharacter,
  onCreateNew,
  onSave,
  onReload,
  onDelete,
}: TopBarProps) {
  const hasActiveSaved = characters.some((c) => c.id === activeId);

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800/90 bg-zinc-950/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1640px] flex-wrap items-center justify-between gap-3 px-5 py-2.5">
        {/* Wordmark */}
        <div className="flex items-center gap-3">
          <div className="flex h-7 w-7 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900 font-mono text-xs font-semibold tracking-tight text-zinc-100">
            S0
          </div>
          <div className="flex items-baseline gap-2.5">
            <h1 className="text-sm font-semibold tracking-tight text-zinc-100">Session Zero</h1>
            <span
              title={`${manifest.counts.classes} classes · ${manifest.counts.races} species · ${manifest.counts.spells} spells · ${manifest.counts.feats} feats`}
              className="hidden text-xs text-zinc-500 sm:inline"
            >
              5e Character Sheet ·{' '}
              {manifest.sourceType === '5etools-src' ? '5etools' : 'Starter'}
            </span>
          </div>
        </div>

        {/* Character Switcher + Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <label htmlFor="character-switcher" className="sr-only">
              Select Character
            </label>
            <select
              id="character-switcher"
              value={hasActiveSaved ? activeId : '__unsaved__'}
              onChange={(e) => {
                if (e.target.value !== '__unsaved__') {
                  onSelectCharacter(e.target.value);
                }
              }}
              className="h-8 min-w-[200px] max-w-[260px] rounded-md border border-zinc-800 bg-zinc-900 px-2.5 text-xs text-zinc-100 outline-none transition focus:border-zinc-500"
            >
              {!hasActiveSaved && (
                <option value="__unsaved__">{activeName || 'New Adventurer'} (unsaved)</option>
              )}
              {characters.map((rec) => (
                <option key={rec.id} value={rec.id}>
                  {rec.name} · Lv {getRecordTotalLevel(rec)} ({rec.data.ruleset})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onCreateNew}
              title="New character"
              className="inline-flex h-8 items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:text-zinc-100"
            >
              <Plus className="h-3.5 w-3.5" />
              New
            </button>
          </div>

          <div className="h-4 w-px bg-zinc-800" />

          <div className="flex items-center gap-1.5">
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

            <button
              type="button"
              disabled={isBusy}
              onClick={onReload}
              title="Reload characters"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:text-zinc-100 disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${isBusy ? 'animate-spin' : ''}`} />
              Load
            </button>

            {hasActiveSaved && (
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
