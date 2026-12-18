import { memo } from 'react';
import type { AbilityKey } from '../../types/compendium';
import type { ComputedResource } from '../../types/character';
import { ABILITY_SHORT, formatSigned } from '../../engine/constants';
import { FolioPencilSlot } from '../ui/FolioPrimitives';

export interface UnifiedCombatActionItem {
  id: string;
  name: string;
  originBadge: 'Species' | 'Class' | 'Custom';
  actionType: string;
  abilityUsed?: AbilityKey;
  rangeOrArea?: string;
  summary: string;
  usesLabel?: string;
  attackBonus?: number;
  saveDc?: number;
  saveAbility?: string;
  damageOrEffect?: string;
}

interface ActionListRowProps {
  action: UnifiedCombatActionItem;
  linkedResource: ComputedResource | null;
  readOnly: boolean;
  onSetResourceExpended: (resourceId: string, expended: number) => void;
}

export const ActionListRow = memo(function ActionListRow({
  action,
  linkedResource,
  readOnly,
  onSetResourceExpended,
}: ActionListRowProps) {
  const hasRightMetrics =
    action.attackBonus !== undefined ||
    action.saveDc !== undefined ||
    Boolean(action.damageOrEffect);

  const metaParts = [
    action.originBadge,
    action.actionType,
    action.abilityUsed ? ABILITY_SHORT[action.abilityUsed] : null,
    action.rangeOrArea,
  ].filter(Boolean);

  return (
    <div className="print-avoid-break py-2 first:pt-0 last:pb-0 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="font-semibold text-[var(--folio-ink)]">{action.name}</span>
            <span className="text-[11px] italic text-[var(--folio-ink-muted)]">
              {metaParts.join(' · ')}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] leading-snug text-[var(--folio-ink-muted)]">
            {action.summary}
          </p>
          {linkedResource && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="font-folio-mono text-[9px] uppercase tracking-[0.08em] text-[var(--folio-ink-faint)]">
                Uses ({linkedResource.remaining}/{linkedResource.max}
                {action.usesLabel ? ` · ${action.usesLabel.split('/')[1] ?? ''}` : ''})
              </span>
              <div className="flex items-center gap-1">
                {Array.from({ length: linkedResource.max }).map((_, idx) => {
                  const isUsed = idx < linkedResource.expended;
                  return (
                    <FolioPencilSlot
                      key={`${action.id}-pip-${idx}`}
                      checked={isUsed}
                      disabled={readOnly}
                      size="sm"
                      onToggle={() => {
                        if (readOnly) return;
                        const nextExpended = isUsed ? idx : idx + 1;
                        onSetResourceExpended(linkedResource.id, nextExpended);
                      }}
                      title={
                        readOnly
                          ? `${linkedResource.remaining}/${linkedResource.max} remaining`
                          : isUsed
                            ? 'Restore use'
                            : 'Expend use'
                      }
                      ariaLabel={`${action.name} use ${idx + 1} (${isUsed ? 'expended' : 'available'})`}
                    />
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {hasRightMetrics && (
          <div className="font-folio-mono flex flex-wrap items-center gap-3 sm:shrink-0 sm:gap-4">
            {action.attackBonus !== undefined && (
              <div className="text-right">
                <div className="text-[9px] uppercase tracking-[0.08em] text-[var(--folio-ink-faint)]">
                  To Hit
                </div>
                <div className="font-semibold text-[var(--folio-ink)]">
                  {formatSigned(action.attackBonus)}
                </div>
              </div>
            )}
            {action.saveDc !== undefined && (
              <div className="text-right">
                <div className="text-[9px] uppercase tracking-[0.08em] text-[var(--folio-ink-faint)]">
                  Save DC
                </div>
                <div className="font-semibold text-[var(--folio-ink)]">
                  DC {action.saveDc}
                  {action.saveAbility && (
                    <span className="ml-1 text-[10px] font-normal text-[var(--folio-ink-muted)]">
                      {action.saveAbility}
                    </span>
                  )}
                </div>
              </div>
            )}
            {action.damageOrEffect && (
              <div className="text-right">
                <div className="text-[9px] uppercase tracking-[0.08em] text-[var(--folio-ink-faint)]">
                  Effect
                </div>
                <div className="text-[var(--folio-ink)]">{action.damageOrEffect}</div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
});
