import { memo } from 'react';
import type { DefenseProfile } from '../../types/compendium';
import type { ComputedSpeciesInfo } from '../../types/character';
import { AccordionList, type AccordionEntry } from './AccordionList';
import { DefensesStrip } from './DefensesStrip';
import { FolioSectionRule } from '../ui/FolioPrimitives';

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
    <div className="space-y-5">
      {showDefensesCard && <DefensesStrip defenses={defenses} variant="card" />}

      {species && (
        <div className="space-y-2">
          <FolioSectionRule
            as="h3"
            title={`Species Traits — ${speciesDisplay ?? species.name}`}
            rightSlot={
              <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                {species.size} · {species.speed.walk} ft
                {species.darkvision ? ` · DV ${species.darkvision} ft` : ''}
              </span>
            }
          />

          {speciesAccordionEntries.length === 0 ? (
            <p className="text-xs italic text-[var(--folio-ink-muted)]">
              No additional species traits listed.
            </p>
          ) : (
            <AccordionList entries={speciesAccordionEntries} />
          )}
        </div>
      )}

      <div className="space-y-2">
        <FolioSectionRule as="h3" title="Features, Invocations & Feats" />
        <AccordionList entries={featureAccordionEntries} />
      </div>
    </div>
  );
});
