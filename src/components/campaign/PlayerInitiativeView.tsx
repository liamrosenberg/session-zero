import { memo } from 'react';
import { Eye, EyeOff, Radio, RefreshCw, Shield, Swords } from 'lucide-react';
import type {
  PlayerProjectedInitiativeState,
  QualitativeHealthStatus,
} from '../../utils/initiativePrivacy';

interface PlayerInitiativeViewProps {
  projected: PlayerProjectedInitiativeState;
  viewerCharacterIds?: ReadonlySet<string>;
  isSupabaseMode?: boolean;
  isSyncing?: boolean;
  onRefresh?: () => void;
  /** Shown when a DM previews the exact Player View from inside InitiativeTracker */
  isDmPreview?: boolean;
  onExitPreview?: () => void;
}

function getHealthBadgeClasses(status: QualitativeHealthStatus): string {
  switch (status) {
    case 'Healthy':
      return 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink-muted)]';
    case 'Bloodied':
      return 'border-[var(--folio-brass)] bg-[var(--folio-paper-inset)] font-medium text-[var(--folio-brass)]';
    case 'Critical':
      return 'border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] font-semibold text-[var(--folio-accent)]';
    case 'Down':
      return 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-faint)] line-through';
  }
}

export const PlayerInitiativeView = memo(function PlayerInitiativeView({
  projected,
  viewerCharacterIds,
  isSupabaseMode = false,
  isSyncing = false,
  onRefresh,
  isDmPreview = false,
  onExitPreview,
}: PlayerInitiativeViewProps) {
  return (
    <div className="space-y-4">
      {/* DM Player Preview Banner */}
      {isDmPreview && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-4 py-2.5 text-xs"
        >
          <div className="flex min-w-0 items-center gap-2">
            <Eye className="h-3.5 w-3.5 shrink-0 text-[var(--folio-accent)]" />
            <span className="font-medium text-[var(--folio-ink)]">Previewing Player View</span>
            <span className="hidden text-[11px] text-[var(--folio-ink-muted)] sm:inline">
              Exact monster HP, AC, stat blocks, DM notes, and hidden foes are redacted.
            </span>
          </div>
          {onExitPreview && (
            <button
              type="button"
              onClick={onExitPreview}
              className="shrink-0 rounded-[2px] bg-[var(--folio-ink)] px-2.5 py-1 text-[11px] font-medium text-[var(--folio-paper)] transition hover:opacity-90"
            >
              Back to DM View
            </button>
          )}
        </div>
      )}

      {/* Whole-Tracker Hidden State */}
      {!projected.visibleToPlayers ? (
        <div className="folio-page rounded-[2px] border border-[var(--folio-rule)] p-8 text-center">
          <EyeOff className="mx-auto h-5 w-5 text-[var(--folio-ink-faint)]" />
          <h3 className="font-folio-display mt-2.5 text-base font-semibold text-[var(--folio-ink)]">
            Initiative Tracker Hidden
          </h3>
          <p className="mt-1 text-xs text-[var(--folio-ink-muted)]">
            The DM is preparing the encounter. Live turn order will appear here once revealed.
          </p>
          {onRefresh && (
            <button
              type="button"
              disabled={isSyncing}
              onClick={onRefresh}
              className="mt-4 inline-flex items-center gap-1.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3 py-1.5 text-xs font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-rule-strong)] disabled:opacity-40"
            >
              <RefreshCw className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Compact Encounter Header */}
          <div className="folio-page rounded-[2px] border border-[var(--folio-rule)] p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <Swords className="h-4 w-4 shrink-0 text-[var(--folio-ink-muted)]" />
                  <h3 className="font-folio-display text-sm font-semibold tracking-tight text-[var(--folio-ink)]">
                    Initiative
                  </h3>
                </div>
                <span className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2 py-0.5 font-folio-mono text-[11px] font-semibold text-[var(--folio-ink)] tabular-nums">
                  Round {projected.round}
                </span>
                {projected.isViewerTurn && (
                  <span className="rounded-[2px] bg-[var(--folio-accent)] px-2 py-0.5 font-folio-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-paper)]">
                    Your Turn
                  </span>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <span
                  title={
                    isSupabaseMode
                      ? 'Subscribed to live Realtime updates'
                      : 'Local storage mode'
                  }
                  className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-2 py-1 text-[10px] font-medium text-[var(--folio-ink-muted)]"
                >
                  <Radio
                    className={`h-3 w-3 ${isSupabaseMode ? 'text-[var(--folio-ink)]' : 'text-[var(--folio-ink-faint)]'}`}
                  />
                  {isSupabaseMode ? 'Live' : 'Local'}
                </span>
                {onRefresh && (
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={onRefresh}
                    title="Refresh initiative order"
                    className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 text-[11px] font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-rule-strong)] disabled:opacity-40"
                  >
                    <RefreshCw className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`} />
                    <span className="hidden sm:inline">Refresh</span>
                  </button>
                )}
              </div>
            </div>

            {/* Active Turn & On Deck Strip */}
            {(projected.combatants.length > 0 || projected.activeTurnIsHidden) && (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--folio-rule)] pt-2.5 text-xs">
                <div className="inline-flex min-w-0 items-center gap-1.5 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2.5 py-1">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                    Current
                  </span>
                  <span className="truncate font-semibold text-[var(--folio-ink)]">
                    {projected.activeTurnIsHidden
                      ? 'DM Turn'
                      : projected.activeCombatantName ?? '—'}
                  </span>
                </div>

                {projected.onDeckCombatantName && (
                  <div className="inline-flex min-w-0 items-center gap-1.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2.5 py-1">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                      On Deck:
                    </span>
                    <span className="truncate font-medium text-[var(--folio-ink)]">
                      {projected.onDeckCombatantName}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Empty / Out-of-Combat State */}
          {projected.combatants.length === 0 ? (
            <div className="rounded-[2px] border border-dashed border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] p-10 text-center">
              <Shield className="mx-auto h-5 w-5 text-[var(--folio-ink-faint)]" />
              <p className="mt-2 text-xs font-medium text-[var(--folio-ink)]">
                No active encounter yet.
              </p>
              <p className="mt-1 text-[11px] text-[var(--folio-ink-muted)]">
                When the DM starts combat, the live turn order will appear here automatically.
              </p>
            </div>
          ) : (
            /* Single-Column Combat Ledger */
            <div
              className="folio-page divide-y divide-[var(--folio-rule)] overflow-hidden rounded-[2px] border border-[var(--folio-rule)]"
              role="list"
              aria-label="Player initiative turn order"
            >
              {projected.combatants.map((c) => {
                const isActive = projected.activeCombatantId === c.id;
                const isOnDeck = projected.onDeckCombatantId === c.id;
                const isDown = c.healthStatus === 'Down';
                const isOwnPc = Boolean(
                  c.isPc && c.linkedCharacterId && viewerCharacterIds?.has(c.linkedCharacterId)
                );

                return (
                  <div
                    key={c.id}
                    role="listitem"
                    className={`px-3 py-2.5 transition sm:px-4 ${
                      isActive
                        ? 'border-l-[3px] border-l-[var(--folio-accent)] bg-[var(--folio-accent-soft)]'
                        : 'bg-[var(--folio-paper)]'
                    } ${isDown ? 'opacity-65' : ''}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {/* Left: Initiative Badge + Name + Role/Status Pills */}
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <span
                          aria-label={`Initiative ${c.initiative}`}
                          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] border font-folio-mono text-xs font-semibold tabular-nums ${
                            isActive
                              ? 'border-[var(--folio-accent)] bg-[var(--folio-accent)] text-[var(--folio-paper)]'
                              : 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)]'
                          }`}
                        >
                          {c.initiative}
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`min-w-0 truncate text-sm font-semibold ${
                                isDown
                                  ? 'text-[var(--folio-ink-faint)] line-through'
                                  : 'text-[var(--folio-ink)]'
                              }`}
                            >
                              {c.name}
                            </span>

                            <span
                              className={`rounded-[2px] border px-1.5 py-0.5 font-folio-mono text-[9px] font-medium uppercase tracking-[0.08em] ${
                                c.isPc
                                  ? 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)]'
                                  : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)]'
                              }`}
                            >
                              {c.isPc ? 'PC' : 'Foe'}
                            </span>

                            {isOwnPc && (
                              <span className="rounded-[2px] border border-[var(--folio-ink)] bg-[var(--folio-paper)] px-1.5 py-0.5 font-folio-mono text-[9px] font-semibold uppercase text-[var(--folio-ink)]">
                                You
                              </span>
                            )}

                            {isActive && (
                              <span className="rounded-[2px] bg-[var(--folio-accent)] px-1.5 py-0.5 font-folio-mono text-[9px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-paper)]">
                                {isOwnPc ? 'Your Turn' : 'Active'}
                              </span>
                            )}

                            {!isActive && isOnDeck && (
                              <span className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-folio-mono text-[9px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                                On Deck
                              </span>
                            )}

                            {c.concentrating && (
                              <span className="rounded-[2px] border border-[var(--folio-brass)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-folio-mono text-[9px] font-medium text-[var(--folio-ink)]">
                                Conc
                              </span>
                            )}
                          </div>

                          {c.conditions.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1">
                              {c.conditions.map((cond) => (
                                <span
                                  key={cond}
                                  className="inline-flex items-center rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 text-[10px] leading-none text-[var(--folio-ink)]"
                                >
                                  {cond}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Right: Exact Party HP (when allowed) or Qualitative Health Pill */}
                      <div className="flex shrink-0 items-center gap-1.5">
                        {c.isPc &&
                        typeof c.currentHp === 'number' &&
                        typeof c.maxHp === 'number' ? (
                          <span className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2 py-0.5 font-folio-mono text-xs font-medium text-[var(--folio-ink)] tabular-nums">
                            HP {c.currentHp}/{c.maxHp}
                            {c.tempHp && c.tempHp > 0 ? (
                              <span className="ml-1 text-[10px] text-[var(--folio-ink-muted)]">
                                +{c.tempHp}
                              </span>
                            ) : null}
                          </span>
                        ) : c.healthStatus ? (
                          <span
                            className={`rounded-[2px] border px-2 py-0.5 font-folio-mono text-[10px] uppercase tracking-[0.08em] ${getHealthBadgeClasses(
                              c.healthStatus
                            )}`}
                          >
                            {c.healthStatus}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
});
