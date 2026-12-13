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
      return 'border-zinc-700 bg-zinc-950 text-zinc-300';
    case 'Bloodied':
      return 'border-zinc-500 bg-zinc-800 text-zinc-100';
    case 'Critical':
      return 'border-zinc-100 bg-zinc-100 font-semibold text-zinc-950';
    case 'Down':
      return 'border-zinc-800 bg-zinc-950 text-zinc-500 line-through';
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
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-400 bg-zinc-900/90 px-4 py-2.5 text-xs"
        >
          <div className="flex min-w-0 items-center gap-2">
            <Eye className="h-3.5 w-3.5 shrink-0 text-zinc-200" />
            <span className="font-medium text-zinc-100">Previewing Player View</span>
            <span className="hidden text-[11px] text-zinc-400 sm:inline">
              Exact monster HP, AC, stat blocks, DM notes, and hidden foes are redacted.
            </span>
          </div>
          {onExitPreview && (
            <button
              type="button"
              onClick={onExitPreview}
              className="shrink-0 rounded-md bg-zinc-100 px-2.5 py-1 text-[11px] font-medium text-zinc-950 transition hover:bg-white"
            >
              Back to DM View
            </button>
          )}
        </div>
      )}

      {/* Whole-Tracker Hidden State */}
      {!projected.visibleToPlayers ? (
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-8 text-center">
          <EyeOff className="mx-auto h-5 w-5 text-zinc-500" />
          <h3 className="mt-2.5 text-sm font-semibold text-zinc-200">Initiative Tracker Hidden</h3>
          <p className="mt-1 text-xs text-zinc-500">
            The DM is preparing the encounter. Live turn order will appear here once revealed.
          </p>
          {onRefresh && (
            <button
              type="button"
              disabled={isSyncing}
              onClick={onRefresh}
              className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100 disabled:opacity-40"
            >
              <RefreshCw className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Compact Encounter Header */}
          <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <Swords className="h-4 w-4 shrink-0 text-zinc-400" />
                  <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-zinc-200">
                    Initiative
                  </h3>
                </div>
                <span className="rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 font-mono text-[11px] font-semibold text-zinc-100 tabular-nums">
                  Round {projected.round}
                </span>
                {projected.isViewerTurn && (
                  <span className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-950">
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
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[10px] font-medium text-zinc-400"
                >
                  <Radio
                    className={`h-3 w-3 ${isSupabaseMode ? 'text-zinc-100' : 'text-zinc-600'}`}
                  />
                  {isSupabaseMode ? 'Live' : 'Local'}
                </span>
                {onRefresh && (
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={onRefresh}
                    title="Refresh initiative order"
                    className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100 disabled:opacity-40"
                  >
                    <RefreshCw className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`} />
                    <span className="hidden sm:inline">Refresh</span>
                  </button>
                )}
              </div>
            </div>

            {/* Active Turn & On Deck Strip */}
            {(projected.combatants.length > 0 || projected.activeTurnIsHidden) && (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-zinc-800/70 pt-2.5 text-xs">
                <div className="inline-flex min-w-0 items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Current
                  </span>
                  <span className="truncate font-semibold text-zinc-100">
                    {projected.activeTurnIsHidden
                      ? 'DM Turn'
                      : projected.activeCombatantName ?? '—'}
                  </span>
                </div>

                {projected.onDeckCombatantName && (
                  <div className="inline-flex min-w-0 items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-950/70 px-2.5 py-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                      On Deck:
                    </span>
                    <span className="truncate font-medium text-zinc-300">
                      {projected.onDeckCombatantName}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Empty / Out-of-Combat State */}
          {projected.combatants.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/20 p-10 text-center">
              <Shield className="mx-auto h-5 w-5 text-zinc-600" />
              <p className="mt-2 text-xs font-medium text-zinc-300">No active encounter yet.</p>
              <p className="mt-1 text-[11px] text-zinc-500">
                When the DM starts combat, the live turn order will appear here automatically.
              </p>
            </div>
          ) : (
            /* Single-Column Turn Order List */
            <div className="space-y-2" role="list" aria-label="Player initiative turn order">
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
                    className={`rounded-xl border px-3 py-2.5 transition sm:px-4 ${
                      isActive
                        ? 'border-zinc-300 border-l-4 border-l-zinc-100 bg-zinc-900/90'
                        : 'border-zinc-800/90 bg-zinc-900/35'
                    } ${isDown ? 'opacity-60' : ''}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {/* Left: Initiative Badge + Name + Role/Status Pills */}
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <span
                          aria-label={`Initiative ${c.initiative}`}
                          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-semibold tabular-nums ${
                            isActive
                              ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                              : 'border-zinc-800 bg-zinc-950 text-zinc-200'
                          }`}
                        >
                          {c.initiative}
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`min-w-0 truncate text-sm font-semibold ${
                                isDown ? 'text-zinc-400 line-through' : 'text-zinc-100'
                              }`}
                            >
                              {c.name}
                            </span>

                            <span
                              className={`rounded border px-1.5 py-0.2 font-mono text-[9px] font-medium uppercase tracking-wider ${
                                c.isPc
                                  ? 'border-zinc-600 bg-zinc-800 text-zinc-100'
                                  : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                              }`}
                            >
                              {c.isPc ? 'PC' : 'Foe'}
                            </span>

                            {isOwnPc && (
                              <span className="rounded border border-zinc-500 bg-zinc-900 px-1.5 py-0.2 font-mono text-[9px] font-medium uppercase text-zinc-200">
                                You
                              </span>
                            )}

                            {isActive && (
                              <span className="rounded bg-zinc-100 px-1.5 py-0.2 font-mono text-[9px] font-semibold uppercase tracking-wider text-zinc-950">
                                {isOwnPc ? 'Your Turn' : 'Active'}
                              </span>
                            )}

                            {!isActive && isOnDeck && (
                              <span className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.2 font-mono text-[9px] uppercase tracking-wider text-zinc-300">
                                On Deck
                              </span>
                            )}

                            {c.concentrating && (
                              <span className="rounded border border-zinc-600 bg-zinc-900 px-1.5 py-0.2 font-mono text-[9px] font-medium text-zinc-200">
                                Conc
                              </span>
                            )}
                          </div>

                          {c.conditions.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1">
                              {c.conditions.map((cond) => (
                                <span
                                  key={cond}
                                  className="inline-flex items-center rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 text-[10px] leading-none text-zinc-300"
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
                          <span className="rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 font-mono text-xs font-medium text-zinc-100 tabular-nums">
                            HP {c.currentHp}/{c.maxHp}
                            {c.tempHp && c.tempHp > 0 ? (
                              <span className="ml-1 text-[10px] text-zinc-400">+{c.tempHp}</span>
                            ) : null}
                          </span>
                        ) : c.healthStatus ? (
                          <span
                            className={`rounded border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${getHealthBadgeClasses(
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
