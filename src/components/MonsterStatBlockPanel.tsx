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
    <div className="space-y-2 border-t border-zinc-800/80 pt-3">
      <h4 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
        {title}
      </h4>
      {headerNote && (
        <p className="whitespace-pre-line text-[11px] leading-relaxed text-zinc-400">
          {headerNote}
        </p>
      )}
      <div className="space-y-2.5">
        {entries.map((entry, idx) => (
          <div key={`${title}-${entry.name}-${idx}`} className="text-xs leading-relaxed text-zinc-300">
            <span className="font-semibold text-zinc-100">{entry.name}.</span>{' '}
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
          ? ''
          : 'rounded-xl border border-zinc-700/90 bg-zinc-950 p-4 shadow-xl'
      }
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-zinc-800/90 pb-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <BookOpen className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
            <h3
              className={`truncate font-semibold text-zinc-50 ${
                embedded ? 'text-base tracking-tight' : 'text-sm'
              }`}
            >
              {displayName}
            </h3>
            {statBlock && (
              <span className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.2 font-mono text-[9px] text-zinc-400">
                {statBlock.source}
              </span>
            )}
            {showDmBadge && (
              <span className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.2 font-mono text-[9px] uppercase text-zinc-500">
                DM Only
              </span>
            )}
          </div>
          {statBlock && (
            <p className="mt-0.5 text-[11px] italic text-zinc-400">
              {statBlock.size}{' '}
              {creatureTypeOverride ? (
                <>
                  <span className="font-medium not-italic text-zinc-200">
                    {creatureTypeOverride}
                  </span>{' '}
                  <span className="text-zinc-500">(originally {statBlock.type})</span>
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
            className="rounded p-1 text-zinc-500 transition hover:bg-zinc-900 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {isLoading ? (
        <div className="py-10 text-center text-xs text-zinc-500">
          Loading stat block...
        </div>
      ) : error ? (
        <div className="py-8 text-center text-xs text-zinc-400">
          <p>{error}</p>
        </div>
      ) : !statBlock ? (
        <div className="py-8 text-center text-xs text-zinc-500">
          Stat block not found for <span className="font-mono text-zinc-300">{monsterId}</span>.
        </div>
      ) : (
        <div className={embedded ? 'mt-3 space-y-3 break-words' : 'mt-3 max-h-[75dvh] space-y-3 overflow-y-auto break-words pr-1'}>
          {/* Core Combat Vitals */}
          <div className="grid grid-cols-2 gap-2 rounded-lg border border-zinc-800/80 bg-zinc-900/40 p-2.5 text-xs sm:grid-cols-4">
            <div>
              <div className="text-[9px] font-semibold uppercase tracking-wider text-zinc-500">
                AC
              </div>
              <div className="font-mono text-sm font-semibold text-zinc-100 tabular-nums">
                {statBlock.ac}
              </div>
              {statBlock.acNote && (
                <div className="truncate text-[10px] text-zinc-500" title={statBlock.acNote}>
                  {statBlock.acNote}
                </div>
              )}
            </div>
            <div>
              <div className="text-[9px] font-semibold uppercase tracking-wider text-zinc-500">
                HP
              </div>
              <div className="font-mono text-sm font-semibold text-zinc-100 tabular-nums">
                {statBlock.hp}
              </div>
              {statBlock.hpFormula && (
                <div className="font-mono text-[10px] text-zinc-500">{statBlock.hpFormula}</div>
              )}
            </div>
            <div>
              <div className="text-[9px] font-semibold uppercase tracking-wider text-zinc-500">
                CR
              </div>
              <div className="font-mono text-sm font-semibold text-zinc-100 tabular-nums">
                {statBlock.cr}
              </div>
              <div className="font-mono text-[10px] text-zinc-500">
                Init {formatSigned(statBlock.dexMod)}
              </div>
            </div>
            <div>
              <div className="text-[9px] font-semibold uppercase tracking-wider text-zinc-500">
                Speed
              </div>
              <div className="text-[11px] font-medium text-zinc-200">{statBlock.speed}</div>
            </div>
          </div>

          {/* 6-Stat Grid */}
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
            {ABILITY_META.map(({ key, label }) => {
              const score = statBlock.abilities[key];
              const mod = getAbilityModifier(score);
              return (
                <div
                  key={key}
                  className="flex flex-col items-center rounded-md border border-zinc-800/80 bg-zinc-900/40 px-1 py-1.5 text-center"
                >
                  <span className="text-[9px] font-semibold uppercase tracking-wider text-zinc-500">
                    {label}
                  </span>
                  <span className="font-mono text-xs font-semibold text-zinc-100 tabular-nums">
                    {formatSigned(mod)}
                  </span>
                  <span className="font-mono text-[10px] text-zinc-500 tabular-nums">{score}</span>
                </div>
              );
            })}
          </div>

          {/* Saves, Skills, Defenses, Senses, Languages */}
          <dl className="space-y-1.5 border-t border-zinc-800/80 pt-3 text-[11px]">
            {Object.keys(statBlock.saves).length > 0 && (
              <div className="flex flex-wrap gap-x-1.5">
                <dt className="font-semibold text-zinc-400">Saving Throws</dt>
                <dd className="font-mono text-zinc-200">
                  {Object.entries(statBlock.saves)
                    .map(([k, v]) => `${k.toUpperCase()} ${v}`)
                    .join(', ')}
                </dd>
              </div>
            )}
            {Object.keys(statBlock.skills).length > 0 && (
              <div className="flex flex-wrap gap-x-1.5">
                <dt className="font-semibold text-zinc-400">Skills</dt>
                <dd className="text-zinc-200">
                  {Object.entries(statBlock.skills)
                    .map(([k, v]) => `${k} ${v}`)
                    .join(', ')}
                </dd>
              </div>
            )}
            {statBlock.vulnerabilities.length > 0 && (
              <div className="flex flex-wrap gap-x-1.5">
                <dt className="inline-flex items-center gap-1 font-semibold text-zinc-400">
                  <Shield className="h-3 w-3 text-zinc-500" />
                  Vulnerabilities
                </dt>
                <dd className="text-zinc-200">{statBlock.vulnerabilities.join('; ')}</dd>
              </div>
            )}
            {statBlock.resistances.length > 0 && (
              <div className="flex flex-wrap gap-x-1.5">
                <dt className="font-semibold text-zinc-400">Resistances</dt>
                <dd className="text-zinc-200">{statBlock.resistances.join('; ')}</dd>
              </div>
            )}
            {statBlock.immunities.length > 0 && (
              <div className="flex flex-wrap gap-x-1.5">
                <dt className="font-semibold text-zinc-400">Immunities</dt>
                <dd className="text-zinc-200">{statBlock.immunities.join('; ')}</dd>
              </div>
            )}
            {statBlock.conditionImmunities.length > 0 && (
              <div className="flex flex-wrap gap-x-1.5">
                <dt className="font-semibold text-zinc-400">Condition Immunities</dt>
                <dd className="text-zinc-200">{statBlock.conditionImmunities.join(', ')}</dd>
              </div>
            )}
            {statBlock.senses.length > 0 && (
              <div className="flex flex-wrap gap-x-1.5">
                <dt className="font-semibold text-zinc-400">Senses</dt>
                <dd className="text-zinc-300">{statBlock.senses.join(', ')}</dd>
              </div>
            )}
            <div className="flex flex-wrap gap-x-1.5">
              <dt className="font-semibold text-zinc-400">Languages</dt>
              <dd className="text-zinc-300">
                {statBlock.languages.length > 0 ? statBlock.languages.join(', ') : '—'}
              </dd>
            </div>
          </dl>

          {/* Traits */}
          <StatBlockSection title="Traits" entries={statBlock.traits} />

          {/* Spellcasting */}
          {statBlock.spellcasting.length > 0 && (
            <div className="space-y-3 border-t border-zinc-800/80 pt-3">
              {statBlock.spellcasting.map((sc, idx) => (
                <div key={`sc-${sc.name}-${idx}`} className="space-y-1.5">
                  <h4 className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
                    <Sparkles className="h-3 w-3 text-zinc-500" />
                    {sc.name}
                  </h4>
                  {sc.header && (
                    <p className="whitespace-pre-line text-xs leading-relaxed text-zinc-300">
                      {sc.header}
                    </p>
                  )}
                  <div className="space-y-1 text-xs text-zinc-300">
                    {sc.will && sc.will.length > 0 && (
                      <div>
                        <span className="font-semibold text-zinc-200">At will:</span>{' '}
                        <span className="italic text-zinc-300">{sc.will.join(', ')}</span>
                      </div>
                    )}
                    {sc.daily &&
                      Object.entries(sc.daily).map(([usage, list]) => (
                        <div key={`daily-${usage}`}>
                          <span className="font-semibold text-zinc-200">{usage}:</span>{' '}
                          <span className="italic text-zinc-300">{list.join(', ')}</span>
                        </div>
                      ))}
                    {sc.rest &&
                      Object.entries(sc.rest).map(([usage, list]) => (
                        <div key={`rest-${usage}`}>
                          <span className="font-semibold text-zinc-200">{usage} (Rest):</span>{' '}
                          <span className="italic text-zinc-300">{list.join(', ')}</span>
                        </div>
                      ))}
                    {sc.slots &&
                      sc.slots.map((slotRow) => (
                        <div key={`slot-${slotRow.level}`}>
                          <span className="font-semibold text-zinc-200">
                            {ordinalLevel(slotRow.level)}
                            {slotRow.slots !== undefined
                              ? ` (${slotRow.slots} slot${slotRow.slots === 1 ? '' : 's'})`
                              : ''}
                            :
                          </span>{' '}
                          <span className="italic text-zinc-300">
                            {slotRow.spells.join(', ')}
                          </span>
                        </div>
                      ))}
                  </div>
                  {sc.footer && (
                    <p className="whitespace-pre-line text-[11px] leading-relaxed text-zinc-400">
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
            <div className="space-y-2 border-t border-zinc-800/80 pt-3">
              <h4 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
                Lair Actions
              </h4>
              {statBlock.lairActionsHeader && (
                <p className="whitespace-pre-line text-[11px] leading-relaxed text-zinc-400">
                  {statBlock.lairActionsHeader}
                </p>
              )}
              <ul className="list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-zinc-300">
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
