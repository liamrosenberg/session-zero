import { useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight } from 'lucide-react';
import type { CharacterSheet } from '../types/character';
import { ABILITY_ORDER, ABILITY_SHORT, formatSigned } from '../engine/constants';

interface SheetPaneProps {
  sheet: CharacterSheet;
}

interface AccordionEntry {
  key: string;
  title: string;
  meta: string;
  description: string;
}

function AccordionList({ entries }: { entries: AccordionEntry[] }) {
  const [openKeys, setOpenKeys] = useState<Set<string>>(new Set());

  const toggle = (key: string) => {
    setOpenKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const allOpen = entries.length > 0 && openKeys.size >= entries.length;
  const toggleAll = () => {
    if (allOpen) setOpenKeys(new Set());
    else setOpenKeys(new Set(entries.map((e) => e.key)));
  };

  return (
    <div>
      {entries.length > 1 && (
        <div className="mb-2 flex justify-end">
          <button
            type="button"
            onClick={toggleAll}
            className="text-[10px] font-medium text-zinc-500 transition hover:text-zinc-200"
          >
            {allOpen ? 'Collapse all' : 'Expand all'}
          </button>
        </div>
      )}

      <div className="divide-y divide-zinc-800/70">
        {entries.map((entry) => {
          const isOpen = openKeys.has(entry.key);
          const hasDesc = Boolean(entry.description.trim());

          return (
            <div key={entry.key} className="py-1.5 first:pt-0 last:pb-0">
              <button
                type="button"
                disabled={!hasDesc}
                onClick={() => hasDesc && toggle(entry.key)}
                className={`flex w-full items-center justify-between gap-2 py-1 text-left ${
                  hasDesc ? 'cursor-pointer hover:text-zinc-50' : 'cursor-default'
                }`}
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  {hasDesc ? (
                    isOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                    )
                  ) : (
                    <span className="w-3.5 shrink-0" />
                  )}
                  <span className="truncate text-xs font-medium text-zinc-100">{entry.title}</span>
                </div>
                <span className="shrink-0 font-mono text-[10px] text-zinc-500">{entry.meta}</span>
              </button>

              {isOpen && hasDesc && (
                <div className="pb-1.5 pl-5 pr-1 pt-1">
                  <p className="whitespace-pre-line text-xs leading-relaxed text-zinc-400">
                    {entry.description}
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function SheetPane({ sheet }: SheetPaneProps) {
  const activeSpellSlotLevels = sheet.spellcasting.spellSlots
    .map((count, idx) => ({ level: idx + 1, count }))
    .filter((entry) => entry.count > 0);

  const extraSpeeds: string[] = [];
  if (sheet.speed.fly) extraSpeeds.push(`Fly ${sheet.speed.fly} ft`);
  if (sheet.speed.swim) extraSpeeds.push(`Swim ${sheet.speed.swim} ft`);
  if (sheet.speed.climb) extraSpeeds.push(`Climb ${sheet.speed.climb} ft`);

  const speciesDisplay = sheet.species
    ? sheet.species.subOptionName
      ? `${sheet.species.name} (${sheet.species.subOptionName})`
      : sheet.species.name
    : null;

  const featureAccordionEntries: AccordionEntry[] = [
    ...sheet.activeFightingStyles.map((fs) => ({
      key: `fs-${fs.id}`,
      title: fs.name,
      meta: 'Fighting Style',
      description: fs.description,
    })),
    ...sheet.activeOptionalFeatures.map((opt) => ({
      key: `opt-${opt.id}`,
      title: opt.name,
      meta: `Invocation · ${opt.source}`,
      description: opt.description,
    })),
    ...sheet.activeFeats.map((feat) => ({
      key: `feat-${feat.id}`,
      title: feat.name,
      meta: 'Feat',
      description: feat.description,
    })),
    ...sheet.activeFeatures.map((feat, idx) => ({
      key: `cls-${feat.className}-${feat.id}-${feat.level}-${idx}`,
      title: feat.name,
      meta: `${feat.className} Lv ${feat.level}`,
      description: feat.description,
    })),
  ];

  const speciesAccordionEntries: AccordionEntry[] = (sheet.species?.traits ?? []).map(
    (trait, idx) => ({
      key: `sp-${trait.name}-${idx}`,
      title: trait.name,
      meta: sheet.species?.name ?? 'Species',
      description: trait.description,
    })
  );

  return (
    <section className="space-y-4">
      {/* Editorial Header + Vitals + Ability Strip */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-800/80 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-2xl font-semibold tracking-tight text-zinc-50">
                {sheet.state.name.trim() || 'Unnamed Adventurer'}
              </h2>
              <span className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-400">
                {sheet.state.ruleset}
              </span>
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              {speciesDisplay ? `${speciesDisplay} · ` : ''}
              <span className="text-zinc-200">{sheet.classSummaryLabel}</span>
              {sheet.backgroundName ? ` · ${sheet.backgroundName}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-5">
            <div className="text-right">
              <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
                Level
              </div>
              <div className="font-mono text-lg font-semibold text-zinc-100 tabular-nums">
                {sheet.totalLevel}
              </div>
            </div>
            <div className="h-7 w-px bg-zinc-800" />
            <div className="text-right">
              <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
                Proficiency
              </div>
              <div className="font-mono text-lg font-semibold text-zinc-100 tabular-nums">
                {formatSigned(sheet.proficiencyBonus)}
              </div>
            </div>
          </div>
        </div>

        {/* Combat Vitals Strip */}
        <div className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-zinc-800/90 bg-zinc-800/80 sm:grid-cols-5">
          <div title={sheet.acFormula} className="bg-zinc-950 p-3">
            <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
              <span>Armor Class</span>
              {sheet.armorProficiencyWarning && (
                <AlertTriangle className="h-3 w-3 text-zinc-200" />
              )}
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold text-zinc-50 tabular-nums">
              {sheet.armorClass}
            </div>
            <div className="mt-0.5 truncate text-[10px] text-zinc-500">{sheet.acFormula}</div>
          </div>

          <div title={sheet.hpBreakdown.join('\n')} className="bg-zinc-950 p-3">
            <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
              Max HP
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold text-zinc-50 tabular-nums">
              {sheet.maxHp}
            </div>
            <div className="mt-0.5 truncate font-mono text-[10px] text-zinc-500">
              {sheet.hitDiceLabel}
            </div>
          </div>

          <div title={sheet.initiativeBreakdown.join(' + ')} className="bg-zinc-950 p-3">
            <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
              Initiative
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold text-zinc-50 tabular-nums">
              {formatSigned(sheet.initiative)}
            </div>
            <div className="mt-0.5 truncate text-[10px] text-zinc-500">
              {sheet.initiativeBreakdown.join(' ')}
            </div>
          </div>

          <div title={sheet.speedBreakdown.join(' + ')} className="bg-zinc-950 p-3">
            <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
              Speed
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold text-zinc-50 tabular-nums">
              {sheet.speed.walk}
              <span className="ml-0.5 text-xs font-normal text-zinc-500">ft</span>
            </div>
            <div className="mt-0.5 truncate text-[10px] text-zinc-500">
              {extraSpeeds.length > 0 ? extraSpeeds.join(' · ') : sheet.species?.size ?? 'Medium'}
            </div>
          </div>

          <div className="col-span-2 bg-zinc-950 p-3 sm:col-span-1">
            <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
              Passive Perc.
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold text-zinc-50 tabular-nums">
              {sheet.passivePerception}
            </div>
            <div className="mt-0.5 truncate text-[10px] text-zinc-500">
              {sheet.species?.darkvision
                ? `Darkvision ${sheet.species.darkvision} ft`
                : 'No darkvision'}
            </div>
          </div>
        </div>

        {/* Non-proficient armor warning on sheet */}
        {sheet.armorProficiencyWarning && (
          <div className="mt-3 flex items-start gap-2 rounded-md border border-zinc-600 bg-zinc-950 px-3 py-2 text-[11px] leading-relaxed text-zinc-200">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-300" />
            <span>{sheet.armorProficiencyWarning}</span>
          </div>
        )}

        {/* 6 Ability Scores */}
        <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {ABILITY_ORDER.map((ab) => {
            const score = sheet.abilities[ab];
            return (
              <div
                key={ab}
                title={score.sources.length > 0 ? score.sources.join(', ') : 'Base score'}
                className="flex flex-col items-center rounded-lg border border-zinc-800/80 bg-zinc-950/80 py-2.5"
              >
                <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-zinc-500">
                  {ABILITY_SHORT[ab]}
                </span>
                <span className="mt-0.5 font-mono text-xl font-semibold text-zinc-50 tabular-nums">
                  {formatSigned(score.modifier)}
                </span>
                <span className="mt-0.5 font-mono text-[11px] text-zinc-500 tabular-nums">
                  {score.total}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Attacks & Actions (Equipped Weapons) */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
        <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
          Attacks &amp; Actions
        </h3>

        {sheet.attacks.length === 0 ? (
          <p className="text-xs text-zinc-500">
            Equip a weapon in Inventory to display attack bonuses and damage here.
          </p>
        ) : (
          <div className="divide-y divide-zinc-800/70">
            {sheet.attacks.map((atk) => (
              <div
                key={atk.instanceId}
                className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-zinc-100">{atk.name}</span>
                    {!atk.proficient && (
                      <span className="rounded border border-zinc-700 px-1 py-0.2 font-mono text-[9px] text-zinc-400">
                        Non-Prof
                      </span>
                    )}
                    <span className="font-mono text-[10px] uppercase text-zinc-500">
                      {ABILITY_SHORT[atk.abilityUsed]}
                    </span>
                  </div>
                  {(atk.properties.length > 0 || atk.range) && (
                    <div className="text-[10px] text-zinc-500">
                      {[...atk.properties, atk.range ? `Range ${atk.range} ft` : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-4 font-mono tabular-nums">
                  <div className="text-right">
                    <div className="text-[9px] uppercase text-zinc-500">To Hit</div>
                    <div className="font-semibold text-zinc-100">
                      {formatSigned(atk.attackBonus)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[9px] uppercase text-zinc-500">Damage</div>
                    <div className="text-zinc-200">
                      {atk.damage} <span className="text-zinc-500">{atk.damageType}</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Core Grid: Saves / Mechanics / Proficiencies | Skills */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-5">
          {/* Saving Throws */}
          <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
            <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              Saving Throws
            </h3>
            <div className="divide-y divide-zinc-800/60">
              {ABILITY_ORDER.map((ab) => {
                const save = sheet.savingThrows[ab];
                return (
                  <div
                    key={ab}
                    title={save.breakdown}
                    className="flex items-center justify-between py-1.5 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`h-2 w-2 rounded-full border ${
                          save.proficient
                            ? 'border-zinc-100 bg-zinc-100'
                            : 'border-zinc-700 bg-transparent'
                        }`}
                      />
                      <span
                        className={save.proficient ? 'font-medium text-zinc-100' : 'text-zinc-400'}
                      >
                        {save.label}
                      </span>
                    </div>
                    <span
                      className={`font-mono tabular-nums ${
                        save.proficient ? 'font-semibold text-zinc-100' : 'text-zinc-400'
                      }`}
                    >
                      {formatSigned(save.bonus)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Active Mechanics */}
          <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
            <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              Active Mechanics
            </h3>
            {sheet.activeMechanics.length === 0 ? (
              <p className="text-xs text-zinc-500">No conditional mechanics active.</p>
            ) : (
              <ul className="space-y-1.5">
                {sheet.activeMechanics.map((note) => (
                  <li
                    key={note.featureId}
                    className="rounded-md border border-zinc-800 bg-zinc-950/70 px-3 py-2"
                  >
                    <div className="text-xs font-medium text-zinc-100">{note.label}</div>
                    <div className="mt-0.5 text-[11px] text-zinc-400">{note.effect}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Proficiencies & Languages */}
          <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
            <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              Proficiencies &amp; Languages
            </h3>
            <dl className="space-y-2 text-xs">
              <div>
                <dt className="text-[11px] font-medium text-zinc-500">Armor &amp; Shields</dt>
                <dd className="capitalize text-zinc-300">
                  {sheet.proficiencies.armor.length > 0
                    ? sheet.proficiencies.armor.join(', ')
                    : 'None'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-zinc-500">Weapons</dt>
                <dd className="capitalize text-zinc-300">
                  {sheet.proficiencies.weapons.length > 0
                    ? sheet.proficiencies.weapons.join(', ')
                    : 'None'}
                </dd>
              </div>
              {sheet.proficiencies.tools.length > 0 && (
                <div>
                  <dt className="text-[11px] font-medium text-zinc-500">Tools</dt>
                  <dd className="capitalize text-zinc-300">
                    {sheet.proficiencies.tools.join(', ')}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-[11px] font-medium text-zinc-500">Languages</dt>
                <dd className="text-zinc-300">{sheet.proficiencies.languages.join(', ')}</dd>
              </div>
            </dl>
          </div>
        </div>

        {/* All 18 Skills */}
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4 xl:col-span-7">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              Skills
            </h3>
            <div className="flex items-center gap-3 text-[10px] text-zinc-500">
              <span>● Prof</span>
              <span>◆ Exp</span>
              <span>◐ Half</span>
            </div>
          </div>

          <div className="divide-y divide-zinc-800/50">
            {sheet.skills.map((skill) => {
              const marker =
                skill.proficiency === 'expertise'
                  ? { symbol: '◆', cls: 'text-zinc-100' }
                  : skill.proficiency === 'proficient'
                    ? { symbol: '●', cls: 'text-zinc-200' }
                    : skill.proficiency === 'half'
                      ? { symbol: '◐', cls: 'text-zinc-400' }
                      : { symbol: '○', cls: 'text-zinc-700' };

              return (
                <div
                  key={skill.key}
                  title={skill.sources.length > 0 ? skill.sources.join(', ') : undefined}
                  className="flex items-center justify-between py-1.5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className={`w-3.5 text-center text-[11px] ${marker.cls}`}>
                      {marker.symbol}
                    </span>
                    <span
                      className={
                        skill.proficiency !== 'none'
                          ? 'font-medium text-zinc-100'
                          : 'text-zinc-400'
                      }
                    >
                      {skill.label}
                    </span>
                    <span className="font-mono text-[10px] uppercase text-zinc-600">
                      {ABILITY_SHORT[skill.ability]}
                    </span>
                  </div>
                  <span
                    className={`font-mono tabular-nums ${
                      skill.proficiency === 'expertise' || skill.proficiency === 'proficient'
                        ? 'font-semibold text-zinc-100'
                        : 'text-zinc-400'
                    }`}
                  >
                    {formatSigned(skill.bonus)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Spellcasting + Innate Species & Invocation Spells */}
      {sheet.spellcasting.enabled && (
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
                Spellcasting
              </h3>
              {sheet.spellcasting.isMulticlassCaster && (
                <span className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                  Multiclass Caster Lv {sheet.spellcasting.effectiveCasterLevel}
                </span>
              )}
            </div>
          </div>

          {sheet.spellcasting.casters.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-2">
              {sheet.spellcasting.casters.map((caster) => (
                <div
                  key={caster.classId}
                  className="flex items-center gap-3 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs"
                >
                  <span className="font-medium text-zinc-200">
                    {caster.className}{' '}
                    <span className="text-zinc-500">({ABILITY_SHORT[caster.ability]})</span>
                  </span>
                  <span className="text-zinc-500">
                    DC{' '}
                    <strong className="font-mono font-semibold text-zinc-100 tabular-nums">
                      {caster.spellSaveDC}
                    </strong>
                  </span>
                  <span className="text-zinc-500">
                    Atk{' '}
                    <strong className="font-mono font-semibold text-zinc-100 tabular-nums">
                      {formatSigned(caster.spellAttackBonus)}
                    </strong>
                  </span>
                </div>
              ))}
            </div>
          )}

          {(activeSpellSlotLevels.length > 0 || sheet.spellcasting.pactSlots) && (
            <div className="mb-3 flex flex-wrap items-center gap-2">
              {activeSpellSlotLevels.map((slot) => (
                <div
                  key={slot.level}
                  className="flex flex-col items-center rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1"
                >
                  <span className="text-[10px] uppercase text-zinc-500">Lv {slot.level}</span>
                  <span className="font-mono text-sm font-semibold text-zinc-100 tabular-nums">
                    {slot.count}
                  </span>
                </div>
              ))}

              {sheet.spellcasting.pactSlots && (
                <div className="flex flex-col justify-center rounded-md border border-zinc-700 bg-zinc-950 px-3 py-1">
                  <span className="text-[10px] uppercase tracking-wider text-zinc-500">
                    Pact Magic (Short Rest)
                  </span>
                  <span className="font-mono text-xs font-semibold text-zinc-100 tabular-nums">
                    {sheet.spellcasting.pactSlots.count} × Lv{' '}
                    {sheet.spellcasting.pactSlots.slotLevel}
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {sheet.spellcasting.cantripsLimit > 0 && (
              <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-3">
                <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-zinc-400">
                  <span>Cantrips</span>
                  <span className="font-mono text-zinc-500">
                    {sheet.spellcasting.selectedCantrips.length}/{sheet.spellcasting.cantripsLimit}
                  </span>
                </div>
                {sheet.spellcasting.selectedCantrips.length === 0 ? (
                  <p className="text-[11px] text-zinc-600">Select cantrips in the builder pane.</p>
                ) : (
                  <ul className="space-y-1 text-xs">
                    {sheet.spellcasting.selectedCantrips.map((sp) => (
                      <li key={`${sp.className}-${sp.id}`} className="flex justify-between gap-2">
                        <span className="text-zinc-200">{sp.name}</span>
                        <span className="text-[11px] text-zinc-500">{sp.castingTime}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {sheet.spellcasting.spellsLimit > 0 && (
              <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-3">
                <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-zinc-400">
                  <span>Prepared / Known Spells</span>
                  <span className="font-mono text-zinc-500">
                    {sheet.spellcasting.selectedSpells.length}/{sheet.spellcasting.spellsLimit}
                  </span>
                </div>
                {sheet.spellcasting.selectedSpells.length === 0 ? (
                  <p className="text-[11px] text-zinc-600">Select spells in the builder pane.</p>
                ) : (
                  <ul className="space-y-1 text-xs">
                    {sheet.spellcasting.selectedSpells.map((sp) => (
                      <li key={`${sp.className}-${sp.id}`} className="flex justify-between gap-2">
                        <span className="text-zinc-200">
                          <span className="mr-1.5 font-mono text-[10px] text-zinc-500">
                            L{sp.level}
                          </span>
                          {sp.name}
                        </span>
                        <span className="shrink-0 text-[10px] text-zinc-500">
                          {sp.concentration ? 'Conc. · ' : ''}
                          {sp.castingTime}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Innate Species & Eldritch Invocation Spells */}
          {sheet.spellcasting.innateSpells.length > 0 && (
            <div className="mt-3 rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-3">
              <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-zinc-400">
                <span>Innate &amp; Invocation Spells</span>
                <span className="font-mono text-zinc-500">
                  {sheet.spellcasting.innateSpells.length}
                </span>
              </div>
              <ul className="divide-y divide-zinc-800/50 text-xs">
                {sheet.spellcasting.innateSpells.map((sp) => (
                  <li
                    key={`${sp.sourceLabel}-${sp.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 py-1.5 first:pt-0 last:pb-0"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] text-zinc-500">
                        {sp.level === 0 ? 'C' : `L${sp.level}`}
                      </span>
                      <span className="font-medium text-zinc-200">{sp.name}</span>
                      <span className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.2 text-[10px] text-zinc-400">
                        {sp.sourceLabel}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-zinc-400">{sp.usage}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Species Traits (Compact Expandable Accordion) */}
      {sheet.species && (
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              Species Traits — {speciesDisplay}
            </h3>
            <span className="font-mono text-[11px] text-zinc-500">
              {sheet.species.size} · {sheet.species.speed.walk} ft
              {sheet.species.darkvision ? ` · DV ${sheet.species.darkvision} ft` : ''}
            </span>
          </div>

          {speciesAccordionEntries.length === 0 ? (
            <p className="text-xs text-zinc-500">No additional species traits listed.</p>
          ) : (
            <AccordionList entries={speciesAccordionEntries} />
          )}
        </div>
      )}

      {/* Features, Subclass Features, Invocations, Fighting Styles & Feats (Compact Expandable Accordion) */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
        <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
          Features, Invocations &amp; Feats
        </h3>
        <AccordionList entries={featureAccordionEntries} />
      </div>
    </section>
  );
}
