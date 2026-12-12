import { memo } from 'react';
import type { ActiveMechanicNote } from '../../types/character';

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
    <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
      <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
        Active Mechanics
      </h3>
      {mechanics.length === 0 ? (
        <p className="text-xs text-zinc-500">No conditional mechanics active.</p>
      ) : (
        <ul className={layout === 'grid' ? 'grid grid-cols-1 gap-2 md:grid-cols-2' : 'space-y-1.5'}>
          {mechanics.map((note) => (
            <li
              key={note.featureId}
              className="rounded-md border border-zinc-800 bg-zinc-950/70 px-3 py-2"
            >
              <div className="text-xs font-medium text-zinc-100">{note.label}</div>
              <div className="mt-0.5 text-[11px] text-zinc-400">{note.effect}</div>
              {note.subItems && note.subItems.length > 0 && (
                <ul className="mt-1.5 space-y-1 border-t border-zinc-800/80 pt-1.5">
                  {note.subItems.map((sub, idx) => (
                    <li
                      key={`${note.featureId}-sub-${idx}`}
                      className="text-[11px] leading-snug text-zinc-400"
                    >
                      <span className="font-medium text-zinc-200">{sub.label}:</span> {sub.effect}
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
