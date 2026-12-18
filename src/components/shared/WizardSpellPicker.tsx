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
  containerClassName = 'mt-2.5 space-y-2 border-t border-[var(--folio-rule)] pt-2.5',
  inputClassName = 'folio-pencil-box w-full py-1.5 pl-8 pr-2.5 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)]',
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
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--folio-ink-muted)]">
          <span>{renderHeaderLeft ? renderHeaderLeft(filteredSpells.length) : null}</span>
          {headerRight}
        </div>
      )}

      {maxSpellLevel > 1 && (
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => setLevelFilter('all')}
            className={`rounded-[2px] border px-2 py-0.5 text-[10px] font-medium transition-colors ${
              effectiveLevelFilter === 'all'
                ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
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
                className={`font-folio-mono rounded-[2px] border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                  effectiveLevelFilter === lv
                    ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                    : pill.locked
                      ? 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink-faint)] hover:text-[var(--folio-ink-muted)]'
                      : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      )}

      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--folio-ink-faint)]" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={placeholder}
          className={inputClassName}
        />
      </div>

      <div className={`${listMaxHeightClass} divide-y divide-[var(--folio-rule)] overflow-y-auto pr-1`}>
        {visibleSpells.length === 0 ? (
          <p className="py-3 text-center text-[11px] italic text-[var(--folio-ink-muted)]">
            {emptyMessage}
          </p>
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
                    <span className="font-folio-mono text-[10px] text-[var(--folio-ink-faint)]">
                      L{sp.level}
                    </span>
                    <span
                      className={`truncate ${
                        isBlocked
                          ? 'text-[var(--folio-ink-faint)] line-through'
                          : 'font-medium text-[var(--folio-ink)]'
                      }`}
                    >
                      {sp.name}
                    </span>
                    {sp.ritual && (
                      <span className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] px-1 text-[9px] text-[var(--folio-ink-muted)]">
                        Ritual
                      </span>
                    )}
                    {blockReason && (
                      <span className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1 text-[8px] text-[var(--folio-ink-muted)]">
                        {blockReason}
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] italic text-[var(--folio-ink-muted)]">
                    {sp.school} · {sp.castingTime}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isBlocked}
                  title={title}
                  onClick={() => onSelectSpell(sp)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-paper-inset)] disabled:cursor-not-allowed disabled:opacity-40"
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
