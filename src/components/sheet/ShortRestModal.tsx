import { memo, useEffect, useState } from 'react';
import { Sun, X } from 'lucide-react';
import type { Ruleset } from '../../types/compendium';
import type { ComputedHitDiePool } from '../../types/character';
import { formatSigned } from '../../engine/constants';
import type { ShortRestRequest } from '../../App';
import { FolioDieIcon, type FolioDieKind } from '../ui/FolioPrimitives';

function toDieKind(die: string): FolioDieKind {
  const lower = die.trim().toLowerCase();
  if (lower === 'd4' || lower === 'd6' || lower === 'd8' || lower === 'd10' || lower === 'd12' || lower === 'd20') {
    return lower;
  }
  return 'd8';
}

interface ShortRestModalProps {
  currentHp: number;
  maxHp: number;
  conModifier: number;
  ruleset: Ruleset;
  hitDicePools: ComputedHitDiePool[];
  totalRemainingHitDice: number;
  onClose: () => void;
  onCompleteShortRest: (req: ShortRestRequest) => void;
}

export const ShortRestModal = memo(function ShortRestModal({
  currentHp,
  maxHp,
  conModifier,
  ruleset,
  hitDicePools,
  totalRemainingHitDice,
  onClose,
  onCompleteShortRest,
}: ShortRestModalProps) {
  const [counts, setCounts] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    for (const pool of hitDicePools) initial[pool.die] = 0;
    return initial;
  });
  const [manualTotal, setManualTotal] = useState('');
  const [rollResult, setRollResult] = useState<{ total: number; lines: string[] } | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const adjustDie = (die: string, maxRemaining: number, delta: number) => {
    setCounts((prev) => {
      const cur = prev[die] ?? 0;
      const next = Math.max(0, Math.min(maxRemaining, cur + delta));
      if (next === cur) return prev;
      return { ...prev, [die]: next };
    });
    setRollResult(null);
  };

  const computeRoll = () => {
    const minPerDie = ruleset === '2024' ? 1 : 0;
    let total = 0;
    const lines: string[] = [];
    for (const pool of hitDicePools) {
      const count = Math.min(pool.remaining, Math.max(0, counts[pool.die] ?? 0));
      if (count <= 0) continue;
      const dieRolls: string[] = [];
      let poolSubtotal = 0;
      for (let i = 0; i < count; i++) {
        const raw = Math.floor(Math.random() * pool.faces) + 1;
        const gained = Math.max(minPerDie, raw + conModifier);
        poolSubtotal += gained;
        dieRolls.push(`${raw}${formatSigned(conModifier)}=${gained}`);
      }
      total += poolSubtotal;
      lines.push(`${count}${pool.die}: [${dieRolls.join(', ')}] → +${poolSubtotal} HP`);
    }
    return { total, lines };
  };

  const handleRollDice = () => {
    const res = computeRoll();
    setRollResult(res);
    setManualTotal('');
  };

  const totalDiceSelected = hitDicePools.reduce(
    (sum, p) => sum + Math.min(p.remaining, Math.max(0, counts[p.die] ?? 0)),
    0
  );
  const parsedManualTotal =
    manualTotal.trim() !== '' ? Math.max(0, Math.floor(Number(manualTotal) || 0)) : null;
  const effectiveHeal =
    totalDiceSelected === 0
      ? 0
      : parsedManualTotal !== null
        ? parsedManualTotal
        : rollResult?.total ?? null;

  const handleComplete = () => {
    const spentHitDice: Record<string, number> = {};
    for (const pool of hitDicePools) {
      const count = Math.min(pool.remaining, Math.max(0, counts[pool.die] ?? 0));
      if (count > 0) spentHitDice[pool.die] = count;
    }

    let hpHealed = 0;
    let rollSummary: string | undefined;
    if (totalDiceSelected > 0) {
      if (parsedManualTotal !== null) {
        hpHealed = parsedManualTotal;
      } else if (rollResult) {
        hpHealed = rollResult.total;
        rollSummary = rollResult.lines.join(' · ');
      } else {
        const autoRes = computeRoll();
        hpHealed = autoRes.total;
        rollSummary = autoRes.lines.join(' · ');
      }
    }

    onCompleteShortRest({ spentHitDice, hpHealed, rollSummary });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--folio-backdrop)] p-2 sm:p-4 print:hidden"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="short-rest-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-[calc(100vw-1rem)] flex-col overflow-y-auto rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] p-4 text-[var(--folio-ink)] shadow-xl sm:max-w-md sm:p-5"
      >
        <div className="flex items-start justify-between gap-2 border-b-[1.5px] border-[var(--folio-rule-strong)] pb-3">
          <div>
            <h3
              id="short-rest-modal-title"
              className="font-folio-display text-base font-semibold text-[var(--folio-ink)]"
            >
              Short Rest
            </h3>
            <p className="mt-0.5 text-[11px] italic text-[var(--folio-ink-muted)]">
              Spend Hit Dice to recover HP, then restore Pact Magic &amp; short-rest resources.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Short Rest dialog"
            className="rounded-[2px] p-1 text-[var(--folio-ink-muted)] transition-colors hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Current HP & CON Mod Strip */}
        <div className="folio-pencil-box mt-3 flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-[var(--folio-ink-muted)]">Current HP</span>
            <span className="font-folio-mono font-semibold text-[var(--folio-ink)]">
              {currentHp} / {maxHp}
            </span>
          </div>
          <div className="font-folio-mono flex items-center gap-2 text-[11px] text-[var(--folio-ink-muted)]">
            <span>CON {formatSigned(conModifier)}/die</span>
            <span>·</span>
            <span>min {ruleset === '2024' ? '1' : '0'}/die</span>
          </div>
        </div>

        {/* Hit Dice Pools Grouped by Die Size */}
        <div className="mt-3 space-y-2">
          <div className="flex items-center justify-between text-[11px] text-[var(--folio-ink-muted)]">
            <span className="font-folio-mono text-[10px] font-semibold uppercase tracking-[0.1em]">
              Spend Hit Dice
            </span>
            <span className="font-folio-mono text-[10px]">{totalRemainingHitDice} available</span>
          </div>

          {hitDicePools.length === 0 || totalRemainingHitDice === 0 ? (
            <p className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-3 py-2.5 text-[11px] italic text-[var(--folio-ink-muted)]">
              No remaining Hit Dice available. Completing this Short Rest will still restore Pact
              Magic slots and short-rest resources.
            </p>
          ) : (
            <div className="divide-y divide-[var(--folio-rule)] rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)]">
              {hitDicePools.map((pool) => {
                const chosen = Math.min(pool.remaining, Math.max(0, counts[pool.die] ?? 0));
                return (
                  <div
                    key={pool.die}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-1.5">
                      <FolioDieIcon
                        die={toDieKind(pool.die)}
                        className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]"
                      />
                      <span className="font-folio-mono font-semibold text-[var(--folio-ink)]">
                        {pool.die}
                      </span>
                      <span className="font-folio-mono text-[11px] text-[var(--folio-ink-muted)]">
                        {pool.remaining} / {pool.total} left
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={chosen <= 0}
                        aria-label={`Spend fewer ${pool.die}`}
                        onClick={() => adjustDie(pool.die, pool.remaining, -1)}
                        className="font-folio-mono h-6 w-6 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] text-xs text-[var(--folio-ink)] transition-colors hover:border-[var(--folio-rule-strong)] disabled:opacity-30"
                      >
                        −
                      </button>
                      <span className="font-folio-mono w-6 text-center text-xs font-semibold text-[var(--folio-ink)]">
                        {chosen}
                      </span>
                      <button
                        type="button"
                        disabled={chosen >= pool.remaining}
                        aria-label={`Spend more ${pool.die}`}
                        onClick={() => adjustDie(pool.die, pool.remaining, 1)}
                        className="font-folio-mono h-6 w-6 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] text-xs text-[var(--folio-ink)] transition-colors hover:border-[var(--folio-rule-strong)] disabled:opacity-30"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Roll Selected or Manual Total */}
        {totalDiceSelected > 0 && (
          <div className="mt-3 space-y-2.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleRollDice}
                className="inline-flex items-center gap-1.5 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-ink)] hover:text-[var(--folio-paper)]"
              >
                <FolioDieIcon die="d8" className="h-3.5 w-3.5" />
                Roll Selected ({totalDiceSelected})
              </button>

              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="short-rest-manual-total"
                  className="text-[11px] text-[var(--folio-ink-muted)]"
                >
                  or Manual HP:
                </label>
                <input
                  id="short-rest-manual-total"
                  type="number"
                  min={0}
                  value={manualTotal}
                  onChange={(e) => {
                    setManualTotal(e.target.value);
                    if (e.target.value.trim() !== '') setRollResult(null);
                  }}
                  placeholder="0"
                  className="font-folio-mono w-16 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] px-2 py-1 text-center text-xs text-[var(--folio-ink)] outline-none focus:border-[var(--folio-rule-strong)]"
                />
              </div>
            </div>

            {rollResult && (
              <div className="font-folio-mono space-y-0.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] px-2.5 py-2 text-[10px] text-[var(--folio-ink)]">
                {rollResult.lines.map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </div>
            )}

            {effectiveHeal !== null && (
              <div className="flex items-center justify-between border-t border-[var(--folio-rule)] pt-2 text-xs">
                <span className="text-[var(--folio-ink-muted)]">HP After Rest</span>
                <span className="font-folio-mono font-semibold text-[var(--folio-ink)]">
                  {currentHp} → {Math.min(maxHp, currentHp + effectiveHeal)} / {maxHp}
                  {currentHp + effectiveHeal > maxHp && (
                    <span className="ml-1 font-normal text-[10px] text-[var(--folio-ink-muted)]">
                      (capped)
                    </span>
                  )}
                </span>
              </div>
            )}
          </div>
        )}

        <div className="mt-4 flex items-center justify-end gap-2 border-t border-[var(--folio-rule)] pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3 py-1.5 text-xs font-medium text-[var(--folio-ink-muted)] transition-colors hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleComplete}
            className="inline-flex items-center gap-1.5 rounded-[2px] bg-[var(--folio-ink)] px-3.5 py-1.5 text-xs font-medium text-[var(--folio-paper)] transition-colors hover:bg-[var(--folio-accent)]"
          >
            <Sun className="h-3.5 w-3.5" />
            {totalDiceSelected > 0 && effectiveHeal === null
              ? 'Roll & Complete Short Rest'
              : 'Complete Short Rest'}
          </button>
        </div>
      </div>
    </div>
  );
});
