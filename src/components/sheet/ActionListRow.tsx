import { memo } from 'react';
import type { AbilityKey } from '../../types/compendium';
import type { ComputedResource } from '../../types/character';
import { ABILITY_SHORT, formatSigned } from '../../engine/constants';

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

  return (
    <div className="print-avoid-break py-2 first:pt-0 last:pb-0 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-zinc-100">{action.name}</span>
            <span className="rounded border border-zinc-700 bg-zinc-900 px-1 font-mono text-[9px] text-zinc-300">
              {action.originBadge}
            </span>
            <span className="rounded border border-zinc-800 bg-zinc-950 px-1 font-mono text-[9px] text-zinc-400">
              {action.actionType}
            </span>
            {action.abilityUsed && (
              <span className="font-mono text-[10px] uppercase text-zinc-500">
                {ABILITY_SHORT[action.abilityUsed]}
              </span>
            )}
            {action.rangeOrArea && (
              <span className="text-[10px] text-zinc-500">· {action.rangeOrArea}</span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] leading-snug text-zinc-400">{action.summary}</p>
          {linkedResource && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[9px] uppercase text-zinc-500">
                Uses ({linkedResource.remaining}/{linkedResource.max}
                {action.usesLabel ? ` · ${action.usesLabel.split('/')[1] ?? ''}` : ''})
              </span>
              <div className="flex items-center gap-1">
                {Array.from({ length: linkedResource.max }).map((_, idx) => {
                  const isUsed = idx < linkedResource.expended;
                  return (
                    <button
                      key={`${action.id}-pip-${idx}`}
                      type="button"
                      disabled={readOnly}
                      onClick={() => {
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
                      aria-label={`${action.name} use ${idx + 1} (${isUsed ? 'expended' : 'available'})`}
                      className={`h-3 w-3 rounded-sm border transition ${
                        isUsed
                          ? 'print-pip-filled border-zinc-700 bg-zinc-950'
                          : 'print-pip-empty border-zinc-300 bg-zinc-200'
                      } ${readOnly ? 'cursor-default opacity-70' : 'hover:border-zinc-100'}`}
                    />
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {hasRightMetrics && (
          <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums sm:shrink-0 sm:gap-4">
            {action.attackBonus !== undefined && (
              <div className="text-right">
                <div className="text-[9px] uppercase text-zinc-500">To Hit</div>
                <div className="font-semibold text-zinc-100">
                  {formatSigned(action.attackBonus)}
                </div>
              </div>
            )}
            {action.saveDc !== undefined && (
              <div className="text-right">
                <div className="text-[9px] uppercase text-zinc-500">Save DC</div>
                <div className="font-semibold text-zinc-100">
                  DC {action.saveDc}
                  {action.saveAbility && (
                    <span className="ml-1 text-[10px] font-normal text-zinc-400">
                      {action.saveAbility}
                    </span>
                  )}
                </div>
              </div>
            )}
            {action.damageOrEffect && (
              <div className="text-right">
                <div className="text-[9px] uppercase text-zinc-500">
                  {action.attackBonus !== undefined || action.saveDc !== undefined
                    ? 'Damage / Effect'
                    : 'Effect'}
                </div>
                <div className="text-zinc-200">{action.damageOrEffect}</div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
});
