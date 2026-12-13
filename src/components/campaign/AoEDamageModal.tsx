import { memo, useEffect, useMemo, useState } from 'react';
import { Flame, Heart, X } from 'lucide-react';
import {
  applyAoEDeltaToVitals,
  computeAoEDelta,
  type AoETargetMode,
} from '../../utils/initiativeHelpers';

export interface AoETargetEntry {
  combatantId: string;
  name: string;
  role: 'pc' | 'companion' | 'monster';
  currentHp: number;
  maxHp: number;
  tempHp: number;
  isConcentrating: boolean;
}

export interface AoEBatchEntry {
  combatantId: string;
  mode: AoETargetMode;
  effectiveAmount: number;
}

interface AoEDamageModalProps {
  targets: AoETargetEntry[];
  onClose: () => void;
  onApply: (kind: 'damage' | 'heal', baseAmount: number, entries: AoEBatchEntry[]) => void;
}

export const AoEDamageModal = memo(function AoEDamageModal({
  targets,
  onClose,
  onApply,
}: AoEDamageModalProps) {
  const [kind, setKind] = useState<'damage' | 'heal'>('damage');
  const [amountInput, setAmountInput] = useState('10');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => {
    const monsterIds = targets.filter((t) => t.role === 'monster').map((t) => t.combatantId);
    return new Set(monsterIds.length > 0 ? monsterIds : targets.map((t) => t.combatantId));
  });
  const [targetModes, setTargetModes] = useState<Record<string, AoETargetMode>>({});

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const parsedAmount = useMemo(() => {
    const n = Number(amountInput);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.floor(n));
  }, [amountInput]);

  const toggleTarget = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const setMode = (id: string, mode: AoETargetMode) => {
    setTargetModes((prev) => ({ ...prev, [id]: mode }));
  };

  const selectAllMonsters = () => {
    setSelectedIds(new Set(targets.filter((t) => t.role === 'monster').map((t) => t.combatantId)));
  };

  const selectAllParty = () => {
    setSelectedIds(
      new Set(
        targets
          .filter((t) => t.role === 'pc' || t.role === 'companion')
          .map((t) => t.combatantId)
      )
    );
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  const selectedCount = useMemo(
    () => targets.filter((t) => selectedIds.has(t.combatantId)).length,
    [targets, selectedIds]
  );

  const handleConfirm = () => {
    if (parsedAmount <= 0 || selectedCount === 0) return;
    const batch: AoEBatchEntry[] = [];
    for (const t of targets) {
      if (!selectedIds.has(t.combatantId)) continue;
      const mode: AoETargetMode = targetModes[t.combatantId] ?? 'full';
      const effectiveAmount = computeAoEDelta(parsedAmount, mode);
      batch.push({ combatantId: t.combatantId, mode, effectiveAmount });
    }
    onApply(kind, parsedAmount, batch);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="AoE / Group Damage"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-xl border border-zinc-700 bg-zinc-950 p-3.5 shadow-2xl sm:max-w-xl sm:p-4">
        <div className="flex shrink-0 items-start justify-between gap-2 border-b border-zinc-800 pb-3">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">AoE / Group Damage &amp; Healing</h3>
            <p className="mt-0.5 text-[11px] text-zinc-500">
              Enter your physical dice total and select Full, Half, or None (Saved) per combatant.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AoE modal"
            className="rounded p-1 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode + Amount Controls */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800/90 bg-zinc-900/40 p-3">
          <div className="inline-flex rounded-md border border-zinc-800 bg-zinc-950 p-0.5">
            <button
              type="button"
              onClick={() => setKind('damage')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium transition ${
                kind === 'damage'
                  ? 'bg-zinc-100 text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Flame className="h-3 w-3" />
              Damage
            </button>
            <button
              type="button"
              onClick={() => setKind('heal')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium transition ${
                kind === 'heal'
                  ? 'bg-zinc-100 text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Heart className="h-3 w-3" />
              Heal
            </button>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="aoe-amount-input" className="text-xs font-medium text-zinc-400">
              Amount
            </label>
            <input
              id="aoe-amount-input"
              aria-label="AoE Amount"
              type="number"
              min={0}
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="w-24 rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-center font-mono text-sm font-semibold text-zinc-100 outline-none focus:border-zinc-400"
            />
            {parsedAmount > 0 && (
              <span className="font-mono text-[10px] text-zinc-500">
                Half: {Math.floor(parsedAmount / 2)}
              </span>
            )}
          </div>
        </div>

        {/* Quick-Select Toolbar */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="font-mono text-zinc-400">
            {selectedCount} of {targets.length} selected
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={selectAllMonsters}
              className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100"
            >
              All Monsters
            </button>
            <button
              type="button"
              onClick={selectAllParty}
              className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100"
            >
              All Party
            </button>
            <button
              type="button"
              onClick={clearSelection}
              className="rounded border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[10px] font-medium text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-200"
            >
              Clear
            </button>
          </div>
        </div>

        {/* Combatant List */}
        {targets.length === 0 ? (
          <p className="mt-3 rounded-lg border border-dashed border-zinc-800 py-6 text-center text-xs text-zinc-500">
            No combatants with HP in the initiative tracker.
          </p>
        ) : (
          <div className="mt-2 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
            {targets.map((t) => {
              const checked = selectedIds.has(t.combatantId);
              const mode: AoETargetMode = targetModes[t.combatantId] ?? 'full';
              const preview = checked
                ? applyAoEDeltaToVitals(
                    { currentHp: t.currentHp, maxHp: t.maxHp, tempHp: t.tempHp },
                    kind,
                    parsedAmount,
                    mode
                  )
                : null;

              return (
                <div
                  key={t.combatantId}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs transition ${
                    checked
                      ? 'border-zinc-600 bg-zinc-900/70'
                      : 'border-zinc-800/80 bg-zinc-950/60 opacity-65'
                  }`}
                >
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleTarget(t.combatantId)}
                      aria-label={`Select ${t.name}`}
                      className="h-3.5 w-3.5 rounded border-zinc-700 bg-zinc-900 accent-zinc-100"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate font-medium text-zinc-100">{t.name}</span>
                        <span className="rounded border border-zinc-800 bg-zinc-950 px-1 font-mono text-[9px] uppercase text-zinc-400">
                          {t.role === 'pc' ? 'PC' : t.role === 'companion' ? 'Companion' : 'NPC'}
                        </span>
                        {t.isConcentrating && (
                          <span className="rounded border border-zinc-600 bg-zinc-900 px-1 font-mono text-[9px] text-zinc-200">
                            Conc
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[10px] text-zinc-500 tabular-nums">
                        HP {t.currentHp}/{t.maxHp}
                        {t.tempHp > 0 ? ` (+${t.tempHp} THP)` : ''}
                        {preview && preview.effectiveAmount > 0 && (
                          <span className="ml-2 text-zinc-200">
                            → {preview.currentHp}/{t.maxHp}
                            {preview.tempHp > 0 ? ` (+${preview.tempHp} THP)` : ''}
                            {' '}({kind === 'damage' ? '-' : '+'}
                            {preview.effectiveAmount})
                          </span>
                        )}
                        {preview &&
                          t.isConcentrating &&
                          kind === 'damage' &&
                          preview.concentrationDc !== null && (
                            <span className="ml-1.5 rounded border border-zinc-500 bg-zinc-800 px-1 text-[9px] text-zinc-100">
                              Conc DC {preview.concentrationDc}
                            </span>
                          )}
                      </div>
                    </div>
                  </label>

                  {/* Per-Target Full / Half / None Toggle */}
                  <div
                    role="group"
                    aria-label={`Multiplier for ${t.name}`}
                    className="inline-flex shrink-0 rounded border border-zinc-800 bg-zinc-950 p-0.5 text-[10px]"
                  >
                    {(
                      [
                        { id: 'full', label: 'Full' },
                        { id: 'half', label: 'Half' },
                        { id: 'none', label: 'None' },
                      ] as const
                    ).map((opt) => {
                      const active = mode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={!checked}
                          aria-pressed={active}
                          onClick={() => setMode(t.combatantId, opt.id)}
                          className={`rounded px-2 py-0.5 font-medium transition ${
                            active && checked
                              ? 'bg-zinc-100 text-zinc-950'
                              : 'text-zinc-400 hover:text-zinc-200 disabled:opacity-40'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Footer */}
        <div className="mt-4 flex shrink-0 items-center justify-end gap-2 border-t border-zinc-800 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-200"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={parsedAmount <= 0 || selectedCount === 0}
            onClick={handleConfirm}
            className="rounded-md bg-zinc-100 px-3.5 py-1.5 text-xs font-medium text-zinc-950 transition hover:bg-white disabled:opacity-40"
          >
            Apply {kind === 'damage' ? 'Damage' : 'Healing'} ({selectedCount})
          </button>
        </div>
      </div>
    </div>
  );
});
