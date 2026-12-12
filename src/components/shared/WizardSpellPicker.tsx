import { memo, useMemo, useState, type ReactNode } from 'react';
import { Plus, Search } from 'lucide-react';
import type { CompendiumSpell, Ruleset } from '../../types/compendium';
import { isSourceAllowed } from '../../data/sources';
import { filterAndRankBySearch } from '../../utils/search';

export interface WizardSpellLevelPillInfo {
  label: string;
  title?: string;
  locked?: boolean;
}

interface WizardSpellPickerProps {
  /** Closed-picker gating: skips filtering/sorting and renders nothing when false */
  isOpen: boolean;
  /** Pre-filtered or raw Wizard spells eligible for selection */
  spells: CompendiumSpell[];
  /** Maximum Wizard spell level currently accessible (1..9) */
  maxSpellLevel: number;
  /** Active character ruleset (used to boost same-edition spells in search ranking) */
  ruleset: Ruleset;
  /** Optional spell IDs already in the spellbook to exclude */
  excludedIds?: Set<string>;
  /** Optional allowed sourcebook set (null/undefined = no extra source filter) */
  allowedSourceSet?: Set<string> | null;
  /** Search input placeholder */
  placeholder: string;
  /** Action button label ("Add" or "Copy") */
  actionLabel: string;
  /** Optional title tooltip builder for each row's action button */
  getActionTitle?: (spell: CompendiumSpell, blockReason: string | null) => string;
  /** Optional per-spell lock/block reason (e.g. cumulative Wizard level-up tier caps) */
  getBlockReason?: (spell: CompendiumSpell) => string | null | undefined;
  /** Optional custom level pill label/title/locked metadata (e.g. "L2 (4)") */
  getLevelPillInfo?: (level: number) => WizardSpellLevelPillInfo;
  /** Optional header left renderer receiving the filtered result count */
  renderHeaderLeft?: (matchCount: number) => ReactNode;
  /** Optional header right slot (e.g. "4 slots remaining", "Uncapped", or RAW cost note) */
  headerRight?: ReactNode;
  /** Message shown when zero spells match */
  emptyMessage?: string;
  /** Optional cap on rendered rows (e.g. 40 in Play Mode) */
  maxVisible?: number;
  /** Visual container styling override */
  containerClassName?: string;
  /** Input background styling override */
  inputClassName?: string;
  /** List max-height class */
  listMaxHeightClass?: string;
  /** Called when the user selects a spell */
  onSelectSpell: (spell: CompendiumSpell) => void;
}

export const WizardSpellPicker = memo(function WizardSpellPicker({
  isOpen,
  spells,
  maxSpellLevel,
  ruleset,
  excludedIds,
  allowedSourceSet,
  placeholder,
  actionLabel,
  getActionTitle,
  getBlockReason,
  getLevelPillInfo,
  renderHeaderLeft,
  headerRight,
  emptyMessage = 'No matching Wizard spells available.',
  maxVisible,
  containerClassName = 'mt-2.5 space-y-2 border-t border-zinc-800/70 pt-2.5',
  inputClassName = 'w-full rounded-md border border-zinc-800 bg-zinc-900 py-1.5 pl-8 pr-2.5 text-xs text-zinc-100 outline-none focus:border-zinc-500',
  listMaxHeightClass = 'max-h-44',
  onSelectSpell,
}: WizardSpellPickerProps) {
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<'all' | number>('all');

  const effectiveLevelFilter =
    levelFilter !== 'all' && levelFilter > maxSpellLevel ? 'all' : levelFilter;

  const filteredSpells = useMemo(() => {
    if (!isOpen) return [];
    const pool = spells.filter((sp) => {
      if (effectiveLevelFilter !== 'all' && sp.level !== effectiveLevelFilter) return false;
      if (excludedIds && excludedIds.has(sp.id)) return false;
      if (allowedSourceSet && !isSourceAllowed(sp.source, allowedSourceSet)) return false;
      return true;
    });
    return filterAndRankBySearch(pool, search, (sp) => sp.name, {
      getSecondary: (sp) => `${sp.school} ${sp.source}`,
      getBoost: (sp) => (sp.edition === ruleset ? 10 : 0),
    });
  }, [isOpen, spells, effectiveLevelFilter, excludedIds, allowedSourceSet, search, ruleset]);

  if (!isOpen) return null;

  const visibleSpells = maxVisible ? filteredSpells.slice(0, maxVisible) : filteredSpells;

  return (
    <div className={containerClassName}>
      {(renderHeaderLeft || headerRight) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
          <span>{renderHeaderLeft ? renderHeaderLeft(filteredSpells.length) : null}</span>
          {headerRight}
        </div>
      )}

      {maxSpellLevel > 1 && (
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => setLevelFilter('all')}
            className={`rounded px-2 py-0.5 text-[10px] font-medium transition ${
              effectiveLevelFilter === 'all'
                ? 'bg-zinc-100 text-zinc-950'
                : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            All
          </button>
          {Array.from({ length: maxSpellLevel }, (_, i) => i + 1).map((lv) => {
            const pill = getLevelPillInfo ? getLevelPillInfo(lv) : { label: `L${lv}` };
            return (
              <button
                key={`wiz-lv-${lv}`}
                type="button"
                onClick={() => setLevelFilter(lv)}
                title={pill.title}
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium transition ${
                  effectiveLevelFilter === lv
                    ? 'bg-zinc-100 text-zinc-950'
                    : pill.locked
                      ? 'bg-zinc-950 text-zinc-600 hover:text-zinc-400'
                      : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      )}

      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={placeholder}
          className={inputClassName}
        />
      </div>

      <div className={`${listMaxHeightClass} divide-y divide-zinc-800/50 overflow-y-auto pr-1`}>
        {visibleSpells.length === 0 ? (
          <p className="py-3 text-center text-[11px] text-zinc-500">{emptyMessage}</p>
        ) : (
          visibleSpells.map((sp) => {
            const blockReason = (getBlockReason ? getBlockReason(sp) : null) ?? null;
            const isBlocked = Boolean(blockReason);
            const title = getActionTitle
              ? getActionTitle(sp, blockReason)
              : blockReason ?? `${actionLabel} ${sp.name}`;
            return (
              <div
                key={sp.id}
                className={`flex items-center justify-between gap-2 py-1.5 text-xs ${
                  isBlocked ? 'opacity-55' : ''
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[10px] text-zinc-500">L{sp.level}</span>
                    <span
                      className={`truncate ${
                        isBlocked ? 'text-zinc-500 line-through' : 'text-zinc-200'
                      }`}
                    >
                      {sp.name}
                    </span>
                    {sp.ritual && (
                      <span className="rounded border border-zinc-800 px-1 font-mono text-[9px] text-zinc-400">
                        Ritual
                      </span>
                    )}
                    {blockReason && (
                      <span className="rounded border border-zinc-800 bg-zinc-950 px-1 font-mono text-[8px] text-zinc-500">
                        {blockReason}
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-zinc-500">
                    {sp.school} · {sp.castingTime}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isBlocked}
                  title={title}
                  onClick={() => onSelectSpell(sp)}
                  className="inline-flex shrink-0 items-center gap-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-[10px] font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Plus className="h-3 w-3" />
                  {actionLabel}
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
});
