import { memo, type ReactNode } from 'react';
import { Search, X } from 'lucide-react';
import type { MonsterIndexEntry } from '../../types/monster';

interface MonsterSearchPickerProps {
  monsters: MonsterIndexEntry[];
  loading: boolean;
  error: string | null;
  query: string;
  onQueryChange: (next: string) => void;
  onSearchFocus?: () => void;
  placeholder: string;
  searchAriaLabel?: string;
  showClearButton?: boolean;
  hasSourceFilter?: boolean;
  showAllSources?: boolean;
  onToggleShowAllSources?: () => void;
  sourceFilterTitle?: string;
  toolbarExtras?: ReactNode;
  betweenToolbarAndList?: ReactNode;
  showList?: boolean;
  selectedMonsterId?: string | null;
  onSelectMonster?: (monster: MonsterIndexEntry) => void;
  renderRowPrimary?: (monster: MonsterIndexEntry) => ReactNode;
  renderRowMetrics?: (monster: MonsterIndexEntry) => ReactNode;
  renderRowActions?: (monster: MonsterIndexEntry) => ReactNode;
  loadingLabel?: string;
  emptyLabel?: ReactNode;
  listMaxHeightClass?: string;
  inputClassName?: string;
  listContainerClassName?: string;
}

export const MonsterSearchPicker = memo(function MonsterSearchPicker({
  monsters,
  loading,
  error,
  query,
  onQueryChange,
  onSearchFocus,
  placeholder,
  searchAriaLabel,
  showClearButton = false,
  hasSourceFilter = false,
  showAllSources = false,
  onToggleShowAllSources,
  sourceFilterTitle,
  toolbarExtras,
  betweenToolbarAndList,
  showList = true,
  selectedMonsterId = null,
  onSelectMonster,
  renderRowPrimary,
  renderRowMetrics,
  renderRowActions,
  loadingLabel = 'Loading bestiary index...',
  emptyLabel = 'No matching monsters.',
  listMaxHeightClass = 'max-h-44',
  inputClassName = 'folio-pencil-box w-full py-1.5 pl-8 pr-3 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)]',
  listContainerClassName = 'overflow-y-auto rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)]',
}: MonsterSearchPickerProps) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:min-w-[200px]">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--folio-ink-faint)]" />
          <input
            type="text"
            value={query}
            onFocus={onSearchFocus}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={placeholder}
            aria-label={searchAriaLabel}
            className={showClearButton ? `${inputClassName} pr-7` : inputClassName}
          />
          {showClearButton && query && (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              aria-label="Clear monster search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--folio-ink-faint)] hover:text-[var(--folio-ink)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {hasSourceFilter && onToggleShowAllSources && (
          <button
            type="button"
            onClick={onToggleShowAllSources}
            title={
              sourceFilterTitle ??
              (showAllSources
                ? 'Showing all bestiary sources. Click to filter to Campaign Sources.'
                : 'Filtered to Campaign Sources. Click to show all sources.')
            }
            className={`font-folio-mono shrink-0 rounded-[2px] border px-2 py-1.5 text-[10px] font-medium transition-colors ${
              showAllSources
                ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
            }`}
          >
            {showAllSources ? 'All Sources' : 'Campaign Sources'}
          </button>
        )}

        {toolbarExtras}
      </div>

      {betweenToolbarAndList}

      {showList && (
        <div className={`${listMaxHeightClass} ${listContainerClassName}`}>
          {loading ? (
            <div className="py-5 text-center text-xs italic text-[var(--folio-ink-muted)]">
              {loadingLabel}
            </div>
          ) : error ? (
            <div className="py-4 text-center text-xs text-[var(--folio-accent)]">{error}</div>
          ) : monsters.length === 0 ? (
            <div className="py-4 text-center text-xs italic text-[var(--folio-ink-muted)]">
              {emptyLabel}
            </div>
          ) : (
            <div className="divide-y divide-[var(--folio-rule)]">
              {monsters.map((m) => {
                const isSelected = selectedMonsterId === m.id;
                const primaryContent = renderRowPrimary ? (
                  renderRowPrimary(m)
                ) : (
                  <span className="min-w-0 truncate">
                    <strong className="font-medium text-[var(--folio-ink)]">{m.name}</strong>{' '}
                    <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                      ({m.source} · CR {m.cr})
                    </span>
                  </span>
                );
                const metricsContent = renderRowMetrics ? (
                  renderRowMetrics(m)
                ) : (
                  <span className="font-folio-mono shrink-0 text-[10px] text-[var(--folio-ink-muted)]">
                    AC {m.ac} · HP {m.hp}
                  </span>
                );

                if (renderRowActions) {
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-xs transition-colors ${
                        isSelected
                          ? 'bg-[var(--folio-paper-inset)]'
                          : 'hover:bg-[var(--folio-paper-inset)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectMonster?.(m)}
                        className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5 text-left"
                      >
                        {primaryContent}
                      </button>
                      <div className="flex shrink-0 items-center gap-2">
                        {metricsContent}
                        {renderRowActions(m)}
                      </div>
                    </div>
                  );
                }

                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSelectMonster?.(m)}
                    className={`flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs transition-colors ${
                      isSelected
                        ? 'bg-[var(--folio-paper-inset)] font-medium text-[var(--folio-ink)]'
                        : 'text-[var(--folio-ink)] hover:bg-[var(--folio-paper-inset)]'
                    }`}
                  >
                    {primaryContent}
                    {metricsContent}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
});
