import { memo } from 'react';
import { BookOpen, Shield, Sparkles, X } from 'lucide-react';
import type { MonsterEntryBlock, MonsterStatBlock } from '../types/monster';
import { formatSigned, getAbilityModifier } from '../engine/constants';

interface MonsterStatBlockPanelProps {
  combatantName?: string;
  monsterId: string;
  statBlock: MonsterStatBlock | null;
  isLoading: boolean;
  error: string | null;
  onClose?: () => void;
  /** When true, renders flush inside an existing scrollable detail pane (e.g. Quick-Search modal) */
  embedded?: boolean;
  /** Whether to display the "DM Only" badge (default true for Initiative Tracker) */
  showDmBadge?: boolean;
  /** Optional creature type override (e.g. Celestial/Fey/Fiend for Find Familiar) */
  creatureTypeOverride?: string;
}

const ABILITY_META: Array<{ key: keyof MonsterStatBlock['abilities']; label: string }> = [
  { key: 'str', label: 'STR' },
  { key: 'dex', label: 'DEX' },
  { key: 'con', label: 'CON' },
  { key: 'int', label: 'INT' },
  { key: 'wis', label: 'WIS' },
  { key: 'cha', label: 'CHA' },
];

function ordinalLevel(level: number): string {
  if (level === 0) return 'Cantrips (at will)';
  if (level === 1) return '1st level';
  if (level === 2) return '2nd level';
  if (level === 3) return '3rd level';
  return `${level}th level`;
}

function StatBlockSection({
  title,
  headerNote,
  entries,
}: {
  title: string;
  headerNote?: string;
  entries: MonsterEntryBlock[];
}) {
  if (entries.length === 0) return null;
  return (
    <div className="space-y-2 pt-3">
      <h4 className="font-folio-display border-b border-[var(--folio-accent)] pb-0.5 text-sm font-semibold tracking-tight text-[var(--folio-accent)]">
        {title}
      </h4>
      {headerNote && (
        <p className="whitespace-pre-line text-[11px] italic leading-relaxed text-[var(--folio-ink-muted)]">
          {headerNote}
        </p>
      )}
      <div className="space-y-2">
        {entries.map((entry, idx) => (
          <div
            key={`${title}-${entry.name}-${idx}`}
            className="pl-2 -indent-2 text-xs leading-relaxed text-[var(--folio-ink)]"
          >
            <span className="font-semibold italic text-[var(--folio-ink)]">{entry.name}.</span>{' '}
            <span className="whitespace-pre-line">{entry.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export const MonsterStatBlockPanel = memo(function MonsterStatBlockPanel({
  combatantName,
  monsterId,
  statBlock,
  isLoading,
  error,
  onClose,
  embedded = false,
  showDmBadge = true,
  creatureTypeOverride,
}: MonsterStatBlockPanelProps) {
  const displayName = statBlock?.name ?? combatantName ?? monsterId.split('|')[0];

  return (
    <aside
      aria-label={`Stat block for ${displayName}`}
      className={
        embedded
          ? 'rounded-[2px] border border-[var(--folio-rule)] border-y-2 border-y-[var(--folio-accent)] bg-[var(--folio-paper-elevated)] p-3.5 text-[var(--folio-ink)]'
          : 'rounded-[2px] border border-[var(--folio-rule-strong)] border-y-2 border-y-[var(--folio-accent)] bg-[var(--folio-paper-elevated)] p-4 text-[var(--folio-ink)] shadow-lg'
      }
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 pb-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-2">
            <BookOpen className="h-3.5 w-3.5 shrink-0 translate-y-0.5 text-[var(--folio-accent)]" />
            <h3
              className={`font-folio-display truncate font-bold tracking-tight text-[var(--folio-ink)] ${
                embedded ? 'text-lg leading-tight' : 'text-base leading-tight'
              }`}
            >
              {displayName}
            </h3>
            {statBlock && (
              <span className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 text-[9px] text-[var(--folio-ink-muted)]">
                {statBlock.source}
              </span>
            )}
            {showDmBadge && (
              <span className="font-folio-mono rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-1.5 text-[9px] uppercase text-[var(--folio-accent)]">
                DM Only
              </span>
            )}
          </div>
          {statBlock && (
            <p className="mt-0.5 text-[11px] italic text-[var(--folio-ink-muted)]">
              {statBlock.size}{' '}
              {creatureTypeOverride ? (
                <>
                  <span className="font-semibold not-italic text-[var(--folio-ink)]">
                    {creatureTypeOverride}
                  </span>{' '}
                  <span>(originally {statBlock.type})</span>
                </>
              ) : (
                statBlock.type
              )}
              {statBlock.alignment ? `, ${statBlock.alignment}` : ''}
            </p>
          )}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close stat block"
            className="rounded-[2px] p-1 text-[var(--folio-ink-faint)] transition-colors hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)] print:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="h-[2px] w-full bg-[var(--folio-accent)]" aria-hidden="true" />

      {isLoading ? (
        <div className="py-10 text-center text-xs italic text-[var(--folio-ink-muted)]">
          Loading stat block...
        </div>
      ) : error ? (
        <div className="py-8 text-center text-xs text-[var(--folio-accent)]">
          <p>{error}</p>
        </div>
      ) : !statBlock ? (
        <div className="py-8 text-center text-xs text-[var(--folio-ink-muted)]">
          Stat block not found for{' '}
          <span className="font-folio-mono text-[var(--folio-ink)]">{monsterId}</span>.
        </div>
      ) : (
        <div
          className={
            embedded
              ? 'mt-2.5 space-y-2.5 break-words'
              : 'mt-2.5 max-h-[75dvh] space-y-2.5 overflow-y-auto break-words pr-1'
          }
        >
          {/* Core Combat Vitals — Classic Tabletop Summary Lines */}
          <dl className="space-y-1 text-xs">
            <div className="flex flex-wrap items-baseline gap-x-1.5">
              <dt className="font-semibold text-[var(--folio-accent)]">Armor Class</dt>
              <dd className="font-folio-mono font-semibold text-[var(--folio-ink)] tabular-nums">
                {statBlock.ac}
                {statBlock.acNote && (
                  <span className="ml-1 font-sans text-[11px] font-normal italic text-[var(--folio-ink-muted)]">
                    ({statBlock.acNote})
                  </span>
                )}
              </dd>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-1.5">
              <dt className="font-semibold text-[var(--folio-accent)]">Hit Points</dt>
              <dd className="font-folio-mono font-semibold text-[var(--folio-ink)] tabular-nums">
                {statBlock.hp}
                {statBlock.hpFormula && (
                  <span className="ml-1 text-[11px] font-normal text-[var(--folio-ink-muted)]">
                    ({statBlock.hpFormula})
                  </span>
                )}
              </dd>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-1.5">
              <dt className="font-semibold text-[var(--folio-accent)]">Speed</dt>
              <dd className="text-[var(--folio-ink)]">{statBlock.speed}</dd>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-3">
              <div className="inline-flex items-baseline gap-x-1.5">
                <dt className="font-semibold text-[var(--folio-accent)]">Challenge</dt>
                <dd className="font-folio-mono font-semibold text-[var(--folio-ink)] tabular-nums">
                  {statBlock.cr}
                </dd>
              </div>
              <div className="inline-flex items-baseline gap-x-1.5">
                <dt className="font-semibold text-[var(--folio-accent)]">Initiative</dt>
                <dd className="font-folio-mono text-[var(--folio-ink)] tabular-nums">
                  {formatSigned(statBlock.dexMod)}
                </dd>
              </div>
            </div>
          </dl>

          {/* 6-Stat Hairline Table */}
          <div className="grid grid-cols-3 border-y border-[var(--folio-accent)] py-2 sm:grid-cols-6">
            {ABILITY_META.map(({ key, label }, idx) => {
              const score = statBlock.abilities[key];
              const mod = getAbilityModifier(score);
              return (
                <div
                  key={key}
                  className={`flex flex-col items-center px-1 py-0.5 text-center ${
                    idx > 0 ? 'sm:border-l sm:border-[var(--folio-rule)]' : ''
                  }`}
                >
                  <span className="font-folio-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-accent)]">
                    {label}
                  </span>
                  <span className="font-folio-mono text-xs font-semibold text-[var(--folio-ink)] tabular-nums">
                    {score} ({formatSigned(mod)})
                  </span>
                </div>
              );
            })}
          </div>

          {/* Saves, Skills, Defenses, Senses, Languages */}
          <dl className="space-y-1 border-b border-[var(--folio-accent)] pb-2.5 text-[11px]">
            {Object.keys(statBlock.saves).length > 0 && (
              <div className="flex flex-wrap gap-x-1.5">
                <dt className="font-semibold text-[var(--folio-accent)]">Saving Throws</dt>
                <dd className="font-folio-mono text-[var(--folio-ink)]">
                  {Object.entries(statBlock.saves)
                    .map(([k, v]) => `${k.toUpperCase()} ${v}`)
                    .join(', ')}
                </dd>
              </div>
            )}
            {Object.keys(statBlock.skills).length > 0 && (
              <div className="flex flex-wrap gap-x-1.5">
                <dt className="font-semibold text-[var(--folio-accent)]">Skills</dt>
                <dd className="text-[var(--folio-ink)]">
                  {Object.entries(statBlock.skills)
                    .map(([k, v]) => `${k} ${v}`)
                    .join(', ')}
                </dd>
              </div>
            )}
            {statBlock.vulnerabilities.length > 0 && (
              <div className="flex flex-wrap gap-x-1.5">
                <dt className="inline-flex items-center gap-1 font-semibold text-[var(--folio-accent)]">
                  <Shield className="h-3 w-3" />
                  Vulnerabilities
                </dt>
                <dd className="text-[var(--folio-ink)]">{statBlock.vulnerabilities.join('; ')}</dd>
              </div>
            )}
            {statBlock.resistances.length > 0 && (
              <div className="flex flex-wrap gap-x-1.5">
                <dt className="font-semibold text-[var(--folio-accent)]">Resistances</dt>
                <dd className="text-[var(--folio-ink)]">{statBlock.resistances.join('; ')}</dd>
              </div>
            )}
            {statBlock.immunities.length > 0 && (
              <div className="flex flex-wrap gap-x-1.5">
                <dt className="font-semibold text-[var(--folio-accent)]">Immunities</dt>
                <dd className="text-[var(--folio-ink)]">{statBlock.immunities.join('; ')}</dd>
              </div>
            )}
            {statBlock.conditionImmunities.length > 0 && (
              <div className="flex flex-wrap gap-x-1.5">
                <dt className="font-semibold text-[var(--folio-accent)]">Condition Immunities</dt>
                <dd className="text-[var(--folio-ink)]">
                  {statBlock.conditionImmunities.join(', ')}
                </dd>
              </div>
            )}
            {statBlock.senses.length > 0 && (
              <div className="flex flex-wrap gap-x-1.5">
                <dt className="font-semibold text-[var(--folio-accent)]">Senses</dt>
                <dd className="text-[var(--folio-ink)]">{statBlock.senses.join(', ')}</dd>
              </div>
            )}
            <div className="flex flex-wrap gap-x-1.5">
              <dt className="font-semibold text-[var(--folio-accent)]">Languages</dt>
              <dd className="text-[var(--folio-ink)]">
                {statBlock.languages.length > 0 ? statBlock.languages.join(', ') : '—'}
              </dd>
            </div>
          </dl>

          {/* Traits */}
          <StatBlockSection title="Traits" entries={statBlock.traits} />

          {/* Spellcasting */}
          {statBlock.spellcasting.length > 0 && (
            <div className="space-y-3 pt-2">
              {statBlock.spellcasting.map((sc, idx) => (
                <div key={`sc-${sc.name}-${idx}`} className="space-y-1.5">
                  <h4 className="font-folio-display inline-flex w-full items-center gap-1.5 border-b border-[var(--folio-accent)] pb-0.5 text-sm font-semibold tracking-tight text-[var(--folio-accent)]">
                    <Sparkles className="h-3 w-3" />
                    {sc.name}
                  </h4>
                  {sc.header && (
                    <p className="whitespace-pre-line text-xs leading-relaxed text-[var(--folio-ink)]">
                      {sc.header}
                    </p>
                  )}
                  <div className="space-y-1 text-xs text-[var(--folio-ink)]">
                    {sc.will && sc.will.length > 0 && (
                      <div>
                        <span className="font-semibold">At will:</span>{' '}
                        <span className="italic">{sc.will.join(', ')}</span>
                      </div>
                    )}
                    {sc.daily &&
                      Object.entries(sc.daily).map(([usage, list]) => (
                        <div key={`daily-${usage}`}>
                          <span className="font-semibold">{usage}:</span>{' '}
                          <span className="italic">{list.join(', ')}</span>
                        </div>
                      ))}
                    {sc.rest &&
                      Object.entries(sc.rest).map(([usage, list]) => (
                        <div key={`rest-${usage}`}>
                          <span className="font-semibold">{usage} (Rest):</span>{' '}
                          <span className="italic">{list.join(', ')}</span>
                        </div>
                      ))}
                    {sc.slots &&
                      sc.slots.map((slotRow) => (
                        <div key={`slot-${slotRow.level}`}>
                          <span className="font-semibold">
                            {ordinalLevel(slotRow.level)}
                            {slotRow.slots !== undefined
                              ? ` (${slotRow.slots} slot${slotRow.slots === 1 ? '' : 's'})`
                              : ''}
                            :
                          </span>{' '}
                          <span className="italic">{slotRow.spells.join(', ')}</span>
                        </div>
                      ))}
                  </div>
                  {sc.footer && (
                    <p className="whitespace-pre-line text-[11px] italic leading-relaxed text-[var(--folio-ink-muted)]">
                      {sc.footer}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Actions, Bonus Actions, Reactions, Legendary, Mythic & Lair Actions */}
          <StatBlockSection title="Actions" entries={statBlock.actions} />
          <StatBlockSection title="Bonus Actions" entries={statBlock.bonusActions} />
          <StatBlockSection title="Reactions" entries={statBlock.reactions} />
          <StatBlockSection
            title="Legendary Actions"
            headerNote={statBlock.legendaryHeader}
            entries={statBlock.legendaryActions}
          />
          {statBlock.mythicActions && statBlock.mythicActions.length > 0 && (
            <StatBlockSection
              title="Mythic Actions"
              headerNote={statBlock.mythicHeader}
              entries={statBlock.mythicActions}
            />
          )}
          {statBlock.lairActions && statBlock.lairActions.length > 0 && (
            <div className="space-y-2 pt-3">
              <h4 className="font-folio-display border-b border-[var(--folio-accent)] pb-0.5 text-sm font-semibold tracking-tight text-[var(--folio-accent)]">
                Lair Actions
              </h4>
              {statBlock.lairActionsHeader && (
                <p className="whitespace-pre-line text-[11px] italic leading-relaxed text-[var(--folio-ink-muted)]">
                  {statBlock.lairActionsHeader}
                </p>
              )}
              <ul className="list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-[var(--folio-ink)]">
                {statBlock.lairActions.map((action, idx) => (
                  <li key={`lair-${idx}`} className="whitespace-pre-line">
                    {action}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </aside>
  );
});
