import { memo } from 'react';
import { Shield } from 'lucide-react';
import type { DefenseProfile } from '../../types/compendium';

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

  const chipBg = variant === 'card' ? 'bg-zinc-950' : 'bg-zinc-900';
  const chipSize = variant === 'card' ? 'px-2 py-0.5 text-[11px]' : 'px-1.5 py-0.5 text-[10px]';

  const groupsContent = (
    <div
      className={
        variant === 'card'
          ? 'flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px]'
          : 'mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-3 py-2 text-[11px]'
      }
    >
      {defenses.resistances.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
            Resist
          </span>
          {defenses.resistances.map((r) => (
            <span
              key={`res-${r}`}
              className={`rounded border border-zinc-700/90 ${chipBg} ${chipSize} font-medium text-zinc-200`}
            >
              {r}
            </span>
          ))}
        </div>
      )}
      {defenses.immunities.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
            Immune
          </span>
          {defenses.immunities.map((im) => (
            <span
              key={`imm-${im}`}
              className={`rounded border border-zinc-500 bg-zinc-800 ${chipSize} font-medium text-zinc-100`}
            >
              {im}
            </span>
          ))}
        </div>
      )}
      {defenses.vulnerabilities.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
            Vuln
          </span>
          {defenses.vulnerabilities.map((v) => (
            <span
              key={`vul-${v}`}
              className={`rounded border border-zinc-600 bg-zinc-950 ${chipSize} font-medium text-zinc-300`}
            >
              {v}
            </span>
          ))}
        </div>
      )}
      {defenses.conditionImmunities.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
            Cond. Immune
          </span>
          {defenses.conditionImmunities.map((ci) => (
            <span
              key={`ci-${ci}`}
              className={`rounded border border-zinc-700 ${chipBg} ${chipSize} font-medium text-zinc-200`}
            >
              {ci}
            </span>
          ))}
        </div>
      )}
      {variant === 'inline' && hasSenses && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
            Senses
          </span>
          {senses!.map((s) => (
            <span
              key={`sense-${s}`}
              className="rounded border border-zinc-800 bg-zinc-900/70 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300"
            >
              {s}
            </span>
          ))}
        </div>
      )}
    </div>
  );

  if (variant === 'inline') {
    return groupsContent;
  }

  return (
    <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
      <h3 className="mb-2.5 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
        <Shield className="h-3.5 w-3.5 text-zinc-400" />
        Defenses
      </h3>
      {!hasDefenses ? (
        <p className="text-xs text-zinc-500">
          No active damage resistances, immunities, vulnerabilities, or condition immunities.
        </p>
      ) : (
        groupsContent
      )}
    </div>
  );
});
