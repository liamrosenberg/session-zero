import { memo, useEffect, useState } from 'react';
import { Dices, Sun, X } from 'lucide-react';
import type { Ruleset } from '../../types/compendium';
import type { ComputedHitDiePool } from '../../types/character';
import { formatSigned } from '../../engine/constants';
import type { ShortRestRequest } from '../../App';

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 backdrop-blur-[2px] sm:p-4 print:hidden"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="short-rest-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-[calc(100vw-1rem)] flex-col overflow-y-auto rounded-xl border border-zinc-700 bg-zinc-950 p-4 shadow-2xl sm:max-w-md sm:p-5"
      >
        <div className="flex items-start justify-between gap-2 border-b border-zinc-800/90 pb-3">
          <div>
            <div className="flex items-center gap-1.5">
              <Sun className="h-4 w-4 text-zinc-200" />
              <h3 id="short-rest-modal-title" className="text-sm font-semibold text-zinc-100">
                Short Rest
              </h3>
            </div>
            <p className="mt-0.5 text-[11px] text-zinc-500">
              Spend Hit Dice to recover HP, then restore Pact Magic &amp; short-rest resources.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Short Rest dialog"
            className="rounded p-1 text-zinc-500 transition hover:bg-zinc-900 hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Current HP & CON Mod Strip */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800/90 bg-zinc-900/40 px-3 py-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-zinc-500">Current HP</span>
            <span className="font-mono font-semibold text-zinc-100 tabular-nums">
              {currentHp} / {maxHp}
            </span>
          </div>
          <div className="flex items-center gap-2 font-mono text-[11px] text-zinc-400">
            <span>CON {formatSigned(conModifier)}/die</span>
            <span className="text-zinc-600">·</span>
            <span>min {ruleset === '2024' ? '1' : '0'}/die</span>
          </div>
        </div>

        {/* Hit Dice Pools Grouped by Die Size */}
        <div className="mt-3 space-y-2">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span className="font-medium uppercase tracking-[0.06em] text-zinc-500">
              Spend Hit Dice
            </span>
            <span className="font-mono text-[10px] text-zinc-500">
              {totalRemainingHitDice} available
            </span>
          </div>

          {hitDicePools.length === 0 || totalRemainingHitDice === 0 ? (
            <p className="rounded-lg border border-zinc-800/80 bg-zinc-900/30 px-3 py-2.5 text-[11px] text-zinc-500">
              No remaining Hit Dice available. Completing this Short Rest will still restore Pact
              Magic slots and short-rest resources.
            </p>
          ) : (
            <div className="space-y-1.5">
              {hitDicePools.map((pool) => {
                const chosen = Math.min(pool.remaining, Math.max(0, counts[pool.die] ?? 0));
                return (
                  <div
                    key={pool.die}
                    className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800/90 bg-zinc-900/35 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-mono font-semibold text-zinc-100">{pool.die}</span>
                      <span className="ml-2 font-mono text-[11px] text-zinc-500 tabular-nums">
                        {pool.remaining} / {pool.total} left
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={chosen <= 0}
                        aria-label={`Spend fewer ${pool.die}`}
                        onClick={() => adjustDie(pool.die, pool.remaining, -1)}
                        className="h-6 w-6 rounded border border-zinc-800 bg-zinc-950 font-mono text-xs text-zinc-200 transition hover:border-zinc-600 disabled:opacity-30"
                      >
                        −
                      </button>
                      <span className="w-6 text-center font-mono text-xs font-semibold text-zinc-100 tabular-nums">
                        {chosen}
                      </span>
                      <button
                        type="button"
                        disabled={chosen >= pool.remaining}
                        aria-label={`Spend more ${pool.die}`}
                        onClick={() => adjustDie(pool.die, pool.remaining, 1)}
                        className="h-6 w-6 rounded border border-zinc-800 bg-zinc-950 font-mono text-xs text-zinc-200 transition hover:border-zinc-600 disabled:opacity-30"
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
          <div className="mt-3 space-y-2.5 rounded-lg border border-zinc-800/90 bg-zinc-900/35 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleRollDice}
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-600 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-100 transition hover:border-zinc-400 hover:bg-zinc-800"
              >
                <Dices className="h-3.5 w-3.5" />
                Roll Selected ({totalDiceSelected})
              </button>

              <div className="flex items-center gap-1.5">
                <label htmlFor="short-rest-manual-total" className="text-[11px] text-zinc-500">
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
                  className="w-16 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-center font-mono text-xs text-zinc-100 outline-none focus:border-zinc-500"
                />
              </div>
            </div>

            {rollResult && (
              <div className="space-y-0.5 rounded border border-zinc-800 bg-zinc-950/90 px-2.5 py-2 font-mono text-[10px] text-zinc-300">
                {rollResult.lines.map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </div>
            )}

            {effectiveHeal !== null && (
              <div className="flex items-center justify-between border-t border-zinc-800/80 pt-2 text-xs">
                <span className="text-zinc-400">HP After Rest</span>
                <span className="font-mono font-semibold text-zinc-100 tabular-nums">
                  {currentHp} → {Math.min(maxHp, currentHp + effectiveHeal)} / {maxHp}
                  {currentHp + effectiveHeal > maxHp && (
                    <span className="ml-1 font-normal text-[10px] text-zinc-500">(capped)</span>
                  )}
                </span>
              </div>
            )}
          </div>
        )}

        <div className="mt-4 flex items-center justify-end gap-2 border-t border-zinc-800/90 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-200"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleComplete}
            className="inline-flex items-center gap-1.5 rounded-md bg-zinc-100 px-3.5 py-1.5 text-xs font-medium text-zinc-950 transition hover:bg-white"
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
