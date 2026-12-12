import { memo, useState } from 'react';
import { BookOpen, ChevronDown, ChevronRight, ExternalLink, Shield, Users } from 'lucide-react';
import type { CampaignCompanion } from '../types/campaign';
import type { CharacterSheet } from '../types/character';
import type { StoredCharacterRecord } from '../persistence/storage';

interface DmPartyOverviewStripProps {
  rosterEntries: Array<{ record: StoredCharacterRecord; sheet: CharacterSheet }>;
  companions?: CampaignCompanion[];
  onOpenCharacter?: (characterId: string) => void;
  onOpenCompanionStatBlock?: (companion: CampaignCompanion) => void;
  collapsible?: boolean;
  defaultCollapsed?: boolean;
  title?: string;
}

export const DmPartyOverviewStrip = memo(function DmPartyOverviewStrip({
  rosterEntries,
  companions = [],
  onOpenCharacter,
  onOpenCompanionStatBlock,
  collapsible = false,
  defaultCollapsed = false,
  title = 'Party Overview (Live)',
}: DmPartyOverviewStripProps) {
  const [collapsed, setCollapsed] = useState(collapsible ? defaultCollapsed : false);

  return (
    <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {collapsible ? (
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              aria-expanded={!collapsed}
              className="inline-flex items-center gap-1.5 text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-300 transition hover:text-zinc-100"
            >
              {collapsed ? (
                <ChevronRight className="h-3.5 w-3.5 text-zinc-500" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-zinc-500" />
              )}
              <Users className="h-3.5 w-3.5 text-zinc-400" />
              <span>{title}</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-300">
              <Users className="h-3.5 w-3.5 text-zinc-400" />
              <span>{title}</span>
            </div>
          )}
          <span className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
            {rosterEntries.length} PC{rosterEntries.length === 1 ? '' : 's'}
          </span>
          {companions.length > 0 && (
            <span className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500">
              {companions.length} NPC{companions.length === 1 ? '' : 's'}
            </span>
          )}
        </div>

        <span className="font-mono text-[10px] text-zinc-500">
          DM / Co-DM only · PP / PIn / PIv
        </span>
      </div>

      {!collapsed && (
        <div className="mt-3">
          {rosterEntries.length === 0 && companions.length === 0 ? (
            <p className="rounded-lg border border-dashed border-zinc-800 bg-zinc-950/60 px-4 py-5 text-center text-xs text-zinc-500">
              No characters or companions in this campaign roster yet.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-zinc-800/80 bg-zinc-950/70">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-800/90 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    <th className="px-3 py-2">Character</th>
                    <th className="px-3 py-2">HP / Temp</th>
                    <th className="px-3 py-2">AC</th>
                    <th className="px-3 py-2">Passives</th>
                    <th className="px-3 py-2">Concentration</th>
                    <th className="px-3 py-2">Conditions &amp; Exh.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {rosterEntries.map(({ record, sheet }) => {
                    const isDown = sheet.currentHp <= 0;
                    const isBloodied = !isDown && sheet.currentHp <= Math.floor(sheet.maxHp / 2);
                    const conds = sheet.state.conditions ?? [];
                    const exh = sheet.state.exhaustion ?? 0;

                    return (
                      <tr
                        key={record.id}
                        className="transition hover:bg-zinc-900/50"
                      >
                        <td className="px-3 py-2">
                          <div className="flex flex-col">
                            {onOpenCharacter ? (
                              <button
                                type="button"
                                onClick={() => onOpenCharacter(record.id)}
                                className="group inline-flex w-fit items-center gap-1 font-medium text-zinc-100 transition hover:text-white hover:underline"
                              >
                                <span>{record.name}</span>
                                <ExternalLink className="h-2.5 w-2.5 text-zinc-500 opacity-0 transition group-hover:opacity-100" />
                              </button>
                            ) : (
                              <span className="font-medium text-zinc-100">{record.name}</span>
                            )}
                            <span className="text-[10px] text-zinc-500">
                              {sheet.classSummaryLabel}
                            </span>
                          </div>
                        </td>

                        <td className="px-3 py-2">
                          <div className="flex flex-wrap items-center gap-1.5 font-mono tabular-nums">
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[11px] font-semibold ${
                                isDown
                                  ? 'border-red-900/80 bg-red-950/50 text-red-300'
                                  : isBloodied
                                    ? 'border-amber-800/70 bg-amber-950/35 text-amber-200'
                                    : 'border-zinc-800 bg-zinc-900/80 text-zinc-100'
                              }`}
                            >
                              {sheet.currentHp} / {sheet.maxHp}
                            </span>
                            {sheet.tempHp > 0 && (
                              <span className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] text-zinc-300">
                                +{sheet.tempHp} temp
                              </span>
                            )}
                            {isDown && (
                              <span className="rounded border border-red-900/70 bg-zinc-950 px-1 font-mono text-[9px] uppercase text-red-300">
                                0 HP
                              </span>
                            )}
                            {isBloodied && (
                              <span className="rounded border border-amber-900/70 bg-zinc-950 px-1 font-mono text-[9px] uppercase text-amber-300">
                                Bloodied
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-3 py-2 font-mono font-semibold text-zinc-200 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Shield className="h-3 w-3 text-zinc-500" />
                            {sheet.armorClass}
                          </span>
                        </td>

                        <td className="px-3 py-2 font-mono text-[11px] text-zinc-300 tabular-nums">
                          <span title="Passive Perception">PP {sheet.passivePerception}</span>
                          <span className="mx-1 text-zinc-600">/</span>
                          <span title="Passive Insight">PIn {sheet.passiveInsight}</span>
                          <span className="mx-1 text-zinc-600">/</span>
                          <span title="Passive Investigation">PIv {sheet.passiveInvestigation}</span>
                        </td>

                        <td className="px-3 py-2">
                          {sheet.state.concentratingSpell ? (
                            <span className="inline-flex rounded border border-zinc-600 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-zinc-100">
                              {sheet.state.concentratingSpell}
                            </span>
                          ) : (
                            <span className="text-zinc-600">—</span>
                          )}
                        </td>

                        <td className="px-3 py-2">
                          {conds.length === 0 && exh <= 0 ? (
                            <span className="text-zinc-600">—</span>
                          ) : (
                            <div className="flex flex-wrap items-center gap-1">
                              {conds.map((c) => (
                                <span
                                  key={c}
                                  className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] text-zinc-200"
                                >
                                  {c}
                                </span>
                              ))}
                              {exh > 0 && (
                                <span className="rounded border border-zinc-600 bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-100">
                                  Exh {exh}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}

                  {companions.map((comp) => {
                    const isDown = comp.currentHp <= 0;
                    const isBloodied = !isDown && comp.currentHp <= Math.floor(comp.maxHp / 2);
                    const baseMonsterName = comp.monsterId
                      ? comp.monsterId.split('|')[0]?.trim() ?? ''
                      : '';
                    const hasCustomName = Boolean(
                      baseMonsterName &&
                        baseMonsterName.toLowerCase() !== comp.name.trim().toLowerCase()
                    );
                    const canOpenStat = Boolean(comp.monsterId && onOpenCompanionStatBlock);

                    return (
                      <tr
                        key={`companion-${comp.id}`}
                        className="bg-zinc-950/40 transition hover:bg-zinc-900/50"
                      >
                        <td className="px-3 py-2">
                          <div className="flex flex-col">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {canOpenStat ? (
                                <button
                                  type="button"
                                  onClick={() => onOpenCompanionStatBlock!(comp)}
                                  title={`Open ${comp.name} stat block`}
                                  className="group inline-flex w-fit items-center gap-1.5 font-medium text-zinc-100 transition hover:text-white hover:underline"
                                >
                                  <span>{comp.name}</span>
                                  <span className="inline-flex items-center gap-0.5 rounded border border-zinc-700 bg-zinc-900 px-1 py-0.2 font-mono text-[9px] text-zinc-300 no-underline transition group-hover:border-zinc-500">
                                    <BookOpen className="h-2.5 w-2.5" />
                                    Stat
                                  </span>
                                </button>
                              ) : (
                                <span className="font-medium text-zinc-100">{comp.name}</span>
                              )}
                              <span className="rounded border border-zinc-800 bg-zinc-950 px-1 font-mono text-[9px] uppercase text-zinc-400">
                                Companion
                              </span>
                            </div>
                            {(hasCustomName || comp.customNotes) && (
                              <span className="truncate text-[10px] text-zinc-500">
                                {hasCustomName ? baseMonsterName : comp.customNotes}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-3 py-2">
                          <div className="flex flex-wrap items-center gap-1.5 font-mono tabular-nums">
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[11px] font-semibold ${
                                isDown
                                  ? 'border-red-900/80 bg-red-950/50 text-red-300'
                                  : isBloodied
                                    ? 'border-amber-800/70 bg-amber-950/35 text-amber-200'
                                    : 'border-zinc-800 bg-zinc-900/80 text-zinc-100'
                              }`}
                            >
                              {comp.currentHp} / {comp.maxHp}
                            </span>
                            {comp.tempHp > 0 && (
                              <span className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] text-zinc-300">
                                +{comp.tempHp} temp
                              </span>
                            )}
                            {isDown && (
                              <span className="rounded border border-red-900/70 bg-zinc-950 px-1 font-mono text-[9px] uppercase text-red-300">
                                0 HP
                              </span>
                            )}
                            {isBloodied && (
                              <span className="rounded border border-amber-900/70 bg-zinc-950 px-1 font-mono text-[9px] uppercase text-amber-300">
                                Bloodied
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-3 py-2 font-mono font-semibold text-zinc-200 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Shield className="h-3 w-3 text-zinc-500" />
                            {comp.ac}
                          </span>
                        </td>

                        <td className="px-3 py-2 font-mono text-[11px] text-zinc-600">—</td>

                        <td className="px-3 py-2 text-zinc-600">—</td>

                        <td className="px-3 py-2">
                          {!comp.visibleToPlayers ? (
                            <span className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 font-mono text-[9px] uppercase text-zinc-500">
                              Hidden
                            </span>
                          ) : (
                            <span className="text-zinc-600">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
});
