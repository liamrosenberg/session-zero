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
    <div className="folio-page rounded-[2px] border border-[var(--folio-rule)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {collapsible ? (
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              aria-expanded={!collapsed}
              className="inline-flex items-center gap-1.5 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink)] transition hover:opacity-80"
            >
              {collapsed ? (
                <ChevronRight className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              )}
              <Users className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span>{title}</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink)]">
              <Users className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span>{title}</span>
            </div>
          )}
          <span className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-folio-mono text-[10px] text-[var(--folio-ink-muted)] tabular-nums">
            {rosterEntries.length} PC{rosterEntries.length === 1 ? '' : 's'}
          </span>
          {companions.length > 0 && (
            <span className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-folio-mono text-[10px] text-[var(--folio-ink-muted)] tabular-nums">
              {companions.length} NPC{companions.length === 1 ? '' : 's'}
            </span>
          )}
        </div>

        <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
          DM / Co-DM only · PP / PIn / PIv
        </span>
      </div>

      {!collapsed && (
        <div className="mt-3">
          {rosterEntries.length === 0 && companions.length === 0 ? (
            <p className="rounded-[2px] border border-dashed border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-4 py-5 text-center text-xs text-[var(--folio-ink-muted)]">
              No characters or companions in this campaign roster yet.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)]">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                    <th className="px-3 py-2">Character</th>
                    <th className="px-3 py-2">HP / Temp</th>
                    <th className="px-3 py-2">AC</th>
                    <th className="px-3 py-2">Passives</th>
                    <th className="px-3 py-2">Concentration</th>
                    <th className="px-3 py-2">Conditions &amp; Exh.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--folio-rule)]">
                  {rosterEntries.map(({ record, sheet }) => {
                    const isDown = sheet.currentHp <= 0;
                    const isBloodied = !isDown && sheet.currentHp <= Math.floor(sheet.maxHp / 2);
                    const conds = sheet.state.conditions ?? [];
                    const exh = sheet.state.exhaustion ?? 0;

                    return (
                      <tr
                        key={record.id}
                        className="transition hover:bg-[var(--folio-paper-inset)]/60"
                      >
                        <td className="px-3 py-2">
                          <div className="flex flex-col">
                            {onOpenCharacter ? (
                              <button
                                type="button"
                                onClick={() => onOpenCharacter(record.id)}
                                className="group inline-flex w-fit items-center gap-1 font-medium text-[var(--folio-ink)] transition hover:underline"
                              >
                                <span>{record.name}</span>
                                <ExternalLink className="h-2.5 w-2.5 text-[var(--folio-ink-muted)] opacity-0 transition group-hover:opacity-100" />
                              </button>
                            ) : (
                              <span className="font-medium text-[var(--folio-ink)]">
                                {record.name}
                              </span>
                            )}
                            <span className="text-[10px] text-[var(--folio-ink-muted)]">
                              {sheet.classSummaryLabel}
                            </span>
                          </div>
                        </td>

                        <td className="px-3 py-2">
                          <div className="flex flex-wrap items-center gap-1.5 font-folio-mono tabular-nums">
                            <span
                              className={`rounded-[2px] border px-1.5 py-0.5 text-[11px] font-semibold ${
                                isDown
                                  ? 'border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] text-[var(--folio-accent)]'
                                  : isBloodied
                                    ? 'border-[var(--folio-brass)] bg-[var(--folio-paper-inset)] text-[var(--folio-brass)]'
                                    : 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)]'
                              }`}
                            >
                              {sheet.currentHp} / {sheet.maxHp}
                            </span>
                            {sheet.tempHp > 0 && (
                              <span className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1.5 py-0.5 text-[10px] text-[var(--folio-ink-muted)]">
                                +{sheet.tempHp} temp
                              </span>
                            )}
                            {isDown && (
                              <span className="rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-1 font-folio-mono text-[9px] uppercase text-[var(--folio-accent)]">
                                0 HP
                              </span>
                            )}
                            {isBloodied && (
                              <span className="rounded-[2px] border border-[var(--folio-brass)] bg-[var(--folio-paper)] px-1 font-folio-mono text-[9px] uppercase text-[var(--folio-brass)]">
                                Bloodied
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-3 py-2 font-folio-mono font-semibold text-[var(--folio-ink)] tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Shield className="h-3 w-3 text-[var(--folio-ink-muted)]" />
                            {sheet.armorClass}
                          </span>
                        </td>

                        <td className="px-3 py-2 font-folio-mono text-[11px] text-[var(--folio-ink)] tabular-nums">
                          <span title="Passive Perception">PP {sheet.passivePerception}</span>
                          <span className="mx-1 text-[var(--folio-ink-faint)]">/</span>
                          <span title="Passive Insight">PIn {sheet.passiveInsight}</span>
                          <span className="mx-1 text-[var(--folio-ink-faint)]">/</span>
                          <span title="Passive Investigation">PIv {sheet.passiveInvestigation}</span>
                        </td>

                        <td className="px-3 py-2">
                          {sheet.state.concentratingSpell ? (
                            <span className="inline-flex rounded-[2px] border border-[var(--folio-brass)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--folio-ink)]">
                              {sheet.state.concentratingSpell}
                            </span>
                          ) : (
                            <span className="text-[var(--folio-ink-faint)]">—</span>
                          )}
                        </td>

                        <td className="px-3 py-2">
                          {conds.length === 0 && exh <= 0 ? (
                            <span className="text-[var(--folio-ink-faint)]">—</span>
                          ) : (
                            <div className="flex flex-wrap items-center gap-1">
                              {conds.map((c) => (
                                <span
                                  key={c}
                                  className="rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-1.5 py-0.5 text-[10px] text-[var(--folio-accent)]"
                                >
                                  {c}
                                </span>
                              ))}
                              {exh > 0 && (
                                <span className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-folio-mono text-[10px] text-[var(--folio-ink)]">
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
                        className="bg-[var(--folio-paper-inset)]/35 transition hover:bg-[var(--folio-paper-inset)]/70"
                      >
                        <td className="px-3 py-2">
                          <div className="flex flex-col">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {canOpenStat ? (
                                <button
                                  type="button"
                                  onClick={() => onOpenCompanionStatBlock!(comp)}
                                  title={`Open ${comp.name} stat block`}
                                  className="group inline-flex w-fit items-center gap-1.5 font-medium text-[var(--folio-ink)] transition hover:underline"
                                >
                                  <span>{comp.name}</span>
                                  <span className="inline-flex items-center gap-0.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1 py-0.5 font-folio-mono text-[9px] text-[var(--folio-ink-muted)] no-underline transition group-hover:border-[var(--folio-rule-strong)] group-hover:text-[var(--folio-ink)]">
                                    <BookOpen className="h-2.5 w-2.5" />
                                    Stat
                                  </span>
                                </button>
                              ) : (
                                <span className="font-medium text-[var(--folio-ink)]">
                                  {comp.name}
                                </span>
                              )}
                              <span className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1 font-folio-mono text-[9px] uppercase text-[var(--folio-ink-muted)]">
                                Companion
                              </span>
                            </div>
                            {(hasCustomName || comp.customNotes) && (
                              <span className="truncate text-[10px] text-[var(--folio-ink-muted)]">
                                {hasCustomName ? baseMonsterName : comp.customNotes}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-3 py-2">
                          <div className="flex flex-wrap items-center gap-1.5 font-folio-mono tabular-nums">
                            <span
                              className={`rounded-[2px] border px-1.5 py-0.5 text-[11px] font-semibold ${
                                isDown
                                  ? 'border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] text-[var(--folio-accent)]'
                                  : isBloodied
                                    ? 'border-[var(--folio-brass)] bg-[var(--folio-paper-inset)] text-[var(--folio-brass)]'
                                    : 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)]'
                              }`}
                            >
                              {comp.currentHp} / {comp.maxHp}
                            </span>
                            {comp.tempHp > 0 && (
                              <span className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1.5 py-0.5 text-[10px] text-[var(--folio-ink-muted)]">
                                +{comp.tempHp} temp
                              </span>
                            )}
                            {isDown && (
                              <span className="rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-1 font-folio-mono text-[9px] uppercase text-[var(--folio-accent)]">
                                0 HP
                              </span>
                            )}
                            {isBloodied && (
                              <span className="rounded-[2px] border border-[var(--folio-brass)] bg-[var(--folio-paper)] px-1 font-folio-mono text-[9px] uppercase text-[var(--folio-brass)]">
                                Bloodied
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-3 py-2 font-folio-mono font-semibold text-[var(--folio-ink)] tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Shield className="h-3 w-3 text-[var(--folio-ink-muted)]" />
                            {comp.ac}
                          </span>
                        </td>

                        <td className="px-3 py-2 font-folio-mono text-[11px] text-[var(--folio-ink-faint)]">
                          —
                        </td>

                        <td className="px-3 py-2 text-[var(--folio-ink-faint)]">—</td>

                        <td className="px-3 py-2">
                          {!comp.visibleToPlayers ? (
                            <span className="rounded-[2px] border border-dashed border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-1.5 py-0.5 font-folio-mono text-[9px] italic uppercase text-[var(--folio-ink-muted)]">
                              Hidden
                            </span>
                          ) : (
                            <span className="text-[var(--folio-ink-faint)]">—</span>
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
