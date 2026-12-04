import { Cloud, Database, HardDrive, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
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
    <header className="sticky top-0 z-30 border-b border-stone-800 bg-stone-950/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-3 px-4 py-3">
        {/* Brand + Data Source Badge */}
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-500/40 bg-amber-500/15 font-serif text-lg font-bold text-amber-400">
            S0
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-semibold tracking-tight text-stone-100">
                Session Zero
              </h1>
              <span
                title={`Loaded ${manifest.counts.classes} classes, ${manifest.counts.spells} spells, ${manifest.counts.feats} feats`}
                className="inline-flex items-center gap-1 rounded-full border border-stone-700 bg-stone-900 px-2 py-0.5 text-[11px] font-medium text-stone-300"
              >
                <Database className="h-3 w-3 text-amber-400" />
                {manifest.sourceType === '5etools-src' ? '5etools Data' : 'Core Starter Data'}
              </span>
            </div>
            <p className="text-xs text-stone-400">
              D&amp;D 5e (2014 &amp; 2024) Reactive Character Sheet
            </p>
          </div>
        </div>

        {/* Character Switcher + Save/Load Controls */}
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
              className="h-9 min-w-[200px] max-w-[260px] rounded-lg border border-stone-700 bg-stone-900 px-3 text-sm text-stone-100 outline-none focus:border-amber-500"
            >
              {!hasActiveSaved && (
                <option value="__unsaved__">{activeName || 'New Adventurer'} (unsaved)</option>
              )}
              {characters.map((rec) => (
                <option key={rec.id} value={rec.id}>
                  {rec.name} (Lv {rec.data.level} · {rec.data.ruleset})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onCreateNew}
              title="Create new character"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-700 bg-stone-900 px-2.5 text-xs font-medium text-stone-200 transition hover:border-stone-500 hover:bg-stone-800"
            >
              <Plus className="h-3.5 w-3.5" />
              New
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={onSave}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition disabled:opacity-50 ${
                isDirty
                  ? 'bg-amber-500 text-stone-950 hover:bg-amber-400'
                  : 'border border-stone-700 bg-stone-800 text-stone-100 hover:bg-stone-700'
              }`}
            >
              <Save className="h-3.5 w-3.5" />
              {isDirty ? 'Save*' : 'Save'}
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={onReload}
              title="Load / refresh saved characters"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-700 bg-stone-900 px-2.5 text-xs font-medium text-stone-200 transition hover:border-stone-500 hover:bg-stone-800 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`} />
              Load
            </button>

            {hasActiveSaved && (
              <button
                type="button"
                disabled={isBusy}
                onClick={onDelete}
                title="Delete current character"
                className="inline-flex h-9 items-center justify-center rounded-lg border border-stone-800 bg-stone-900 px-2.5 text-xs text-stone-400 transition hover:border-red-900/70 hover:bg-red-950/50 hover:text-red-300 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Backend Sync Badge */}
          <div
            title={
              storageMode === 'supabase'
                ? 'Synced with Supabase characters table'
                : 'Using browser localStorage (set VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY for cloud sync)'
            }
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium ${
              storageMode === 'supabase'
                ? 'border-emerald-700/60 bg-emerald-950/40 text-emerald-300'
                : 'border-stone-700 bg-stone-900 text-stone-300'
            }`}
          >
            {storageMode === 'supabase' ? (
              <>
                <Cloud className="h-3.5 w-3.5 text-emerald-400" />
                Supabase
              </>
            ) : (
              <>
                <HardDrive className="h-3.5 w-3.5 text-amber-400" />
                Local
              </>
            )}
          </div>
        </div>
      </div>

      {statusMessage && (
        <div className="border-t border-stone-800/80 bg-stone-900/80 px-4 py-1.5 text-center text-xs text-amber-300">
          {statusMessage}
        </div>
      )}
    </header>
  );
}
