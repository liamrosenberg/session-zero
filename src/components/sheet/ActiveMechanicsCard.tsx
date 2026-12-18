import { memo } from 'react';
import type { ActiveMechanicNote } from '../../types/character';
import { FolioSectionRule } from '../ui/FolioPrimitives';

interface ActiveMechanicsCardProps {
  mechanics: ActiveMechanicNote[];
  /** Play Mode uses a 2-column grid and hides when empty; Edit Mode uses a 1-column stack with an empty placeholder. */
  layout: 'grid' | 'stack';
}

export const ActiveMechanicsCard = memo(function ActiveMechanicsCard({
  mechanics,
  layout,
}: ActiveMechanicsCardProps) {
  if (layout === 'grid' && mechanics.length === 0) return null;

  return (
    <div className="space-y-2">
      <FolioSectionRule as="h3" title="Active Mechanics" />
      {mechanics.length === 0 ? (
        <p className="text-xs italic text-[var(--folio-ink-muted)]">
          No conditional mechanics active.
        </p>
      ) : (
        <ul
          className={
            layout === 'grid'
              ? 'grid grid-cols-1 gap-2.5 md:grid-cols-2'
              : 'divide-y divide-[var(--folio-rule)]/70'
          }
        >
          {mechanics.map((note) => (
            <li
              key={note.featureId}
              className={`print-avoid-break ${
                layout === 'grid'
                  ? 'border-l-2 border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)]/60 py-1.5 pl-3 pr-2'
                  : 'py-1.5 first:pt-0 last:pb-0'
              }`}
            >
              <div className="text-xs font-semibold text-[var(--folio-ink)]">{note.label}</div>
              <div className="mt-0.5 text-[11px] leading-snug text-[var(--folio-ink-muted)]">
                {note.effect}
              </div>
              {note.subItems && note.subItems.length > 0 && (
                <ul className="mt-1.5 space-y-1 border-t border-[var(--folio-rule)] pt-1.5">
                  {note.subItems.map((sub, idx) => (
                    <li
                      key={`${note.featureId}-sub-${idx}`}
                      className="text-[11px] leading-snug text-[var(--folio-ink-muted)]"
                    >
                      <span className="font-semibold text-[var(--folio-ink)]">{sub.label}:</span>{' '}
                      {sub.effect}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
});
