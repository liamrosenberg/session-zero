import { memo } from 'react';
import type { DefenseProfile } from '../../types/compendium';
import type { ComputedSpeciesInfo } from '../../types/character';
import { AccordionList, type AccordionEntry } from './AccordionList';
import { DefensesStrip } from './DefensesStrip';

interface SheetFeaturesSectionProps {
  showDefensesCard: boolean;
  defenses: DefenseProfile;
  species: ComputedSpeciesInfo | null;
  speciesDisplay: string | null;
  speciesAccordionEntries: AccordionEntry[];
  featureAccordionEntries: AccordionEntry[];
}

export const SheetFeaturesSection = memo(function SheetFeaturesSection({
  showDefensesCard,
  defenses,
  species,
  speciesDisplay,
  speciesAccordionEntries,
  featureAccordionEntries,
}: SheetFeaturesSectionProps) {
  return (
    <>
      {showDefensesCard && <DefensesStrip defenses={defenses} variant="card" />}

      {species && (
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              Species Traits — {speciesDisplay}
            </h3>
            <span className="font-mono text-[11px] text-zinc-500">
              {species.size} · {species.speed.walk} ft
              {species.darkvision ? ` · DV ${species.darkvision} ft` : ''}
            </span>
          </div>

          {speciesAccordionEntries.length === 0 ? (
            <p className="text-xs text-zinc-500">No additional species traits listed.</p>
          ) : (
            <AccordionList entries={speciesAccordionEntries} />
          )}
        </div>
      )}

      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
        <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
          Features, Invocations &amp; Feats
        </h3>
        <AccordionList entries={featureAccordionEntries} />
      </div>
    </>
  );
});
