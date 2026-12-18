import { memo, useEffect, useRef, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { CORE_INITIATIVE_CONDITIONS } from '../../utils/initiativeHelpers';

interface ConditionQuickPopoverProps {
  combatantName: string;
  activeConditions: string[];
  onToggleCondition: (condition: string) => void;
}

export const ConditionQuickPopover = memo(function ConditionQuickPopover({
  combatantName,
  activeConditions,
  onToggleCondition,
}: ConditionQuickPopoverProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const activeSet = new Set(activeConditions.map((c) => c.toLowerCase()));

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`Toggle conditions for ${combatantName}`}
        className={`inline-flex h-6 items-center gap-1 rounded-[2px] border px-2 text-[11px] leading-none transition ${
          open
            ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
            : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
        }`}
      >
        <Plus className="h-2.5 w-2.5 shrink-0" />
        Cond
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={`Conditions for ${combatantName}`}
          className="absolute left-0 top-full z-40 mt-1.5 w-[min(15rem,calc(100vw-2rem))] rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] p-2 text-[var(--folio-ink)] shadow-2xl"
        >
          <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
            <span>Core Conditions</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-[10px] font-normal normal-case text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]"
            >
              Done
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1">
            {CORE_INITIATIVE_CONDITIONS.map((cond) => {
              const isActive = activeSet.has(cond.toLowerCase());
              return (
                <button
                  key={cond}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => onToggleCondition(cond)}
                  className={`flex items-center justify-between rounded-[2px] border px-2 py-1 text-left text-[11px] transition ${
                    isActive
                      ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] font-medium text-[var(--folio-paper)]'
                      : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink)] hover:border-[var(--folio-rule-strong)] hover:bg-[var(--folio-paper-inset)]'
                  }`}
                >
                  <span className="truncate">{cond}</span>
                  {isActive && <Check className="h-2.5 w-2.5 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
});
