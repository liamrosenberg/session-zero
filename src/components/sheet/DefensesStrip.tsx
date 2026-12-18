import { memo } from 'react';
import type { DefenseProfile } from '../../types/compendium';
import { FolioSectionRule } from '../ui/FolioPrimitives';

interface DefensesStripProps {
  defenses: DefenseProfile;
  /** Optional senses list (rendered inline only in Edit Mode header). */
  senses?: string[];
  variant: 'inline' | 'card';
}

export const DefensesStrip = memo(function DefensesStrip({
  defenses,
  senses,
  variant,
}: DefensesStripProps) {
  const hasDefenses =
    defenses.resistances.length > 0 ||
    defenses.immunities.length > 0 ||
    defenses.vulnerabilities.length > 0 ||
    defenses.conditionImmunities.length > 0;
  const hasSenses = Boolean(senses && senses.length > 0);

  if (variant === 'inline' && !hasDefenses && !hasSenses) {
    return null;
  }

  const groupsContent = (
    <div
      className={
        variant === 'card'
          ? 'flex flex-wrap items-baseline gap-x-5 gap-y-1.5 text-xs'
          : 'flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-[var(--folio-rule)] pb-2 text-[11px]'
      }
    >
      {defenses.resistances.length > 0 && (
        <div className="flex flex-wrap items-baseline gap-1.5">
          <span className="font-folio-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-faint)]">
            Resist
          </span>
          <span className="font-medium text-[var(--folio-ink)]">
            {defenses.resistances.join(' · ')}
          </span>
        </div>
      )}
      {defenses.immunities.length > 0 && (
        <div className="flex flex-wrap items-baseline gap-1.5">
          <span className="font-folio-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-faint)]">
            Immune
          </span>
          <span className="font-semibold text-[var(--folio-ink)]">
            {defenses.immunities.join(' · ')}
          </span>
        </div>
      )}
      {defenses.vulnerabilities.length > 0 && (
        <div className="flex flex-wrap items-baseline gap-1.5">
          <span className="font-folio-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-accent)]">
            Vuln
          </span>
          <span className="font-semibold text-[var(--folio-accent)]">
            {defenses.vulnerabilities.join(' · ')}
          </span>
        </div>
      )}
      {defenses.conditionImmunities.length > 0 && (
        <div className="flex flex-wrap items-baseline gap-1.5">
          <span className="font-folio-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-faint)]">
            Cond. Immune
          </span>
          <span className="font-medium text-[var(--folio-ink)]">
            {defenses.conditionImmunities.join(' · ')}
          </span>
        </div>
      )}
      {variant === 'inline' && hasSenses && (
        <div className="flex flex-wrap items-baseline gap-1.5">
          <span className="font-folio-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-faint)]">
            Senses
          </span>
          <span className="font-folio-mono text-[11px] text-[var(--folio-ink)]">
            {senses!.join(' · ')}
          </span>
        </div>
      )}
    </div>
  );

  if (variant === 'inline') {
    return groupsContent;
  }

  return (
    <div className="space-y-2">
      <FolioSectionRule as="h3" title="Defenses" />
      {!hasDefenses ? (
        <p className="text-xs italic text-[var(--folio-ink-muted)]">
          No active damage resistances, immunities, vulnerabilities, or condition immunities.
        </p>
      ) : (
        groupsContent
      )}
    </div>
  );
});
