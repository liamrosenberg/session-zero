import { BookOpen, Eye, Footprints, Heart, Shield, Sparkles, Zap } from 'lucide-react';
import type { CharacterSheet } from '../types/character';
import { ABILITY_ORDER, ABILITY_SHORT, formatSigned } from '../engine/constants';

interface SheetPaneProps {
  sheet: CharacterSheet;
}

export function SheetPane({ sheet }: SheetPaneProps) {
  const activeSpellSlotLevels = sheet.spellcasting.spellSlots
    .map((count, idx) => ({ level: idx + 1, count }))
    .filter((entry) => entry.count > 0);

  return (
    <section className="space-y-4">
      {/* Character Identity Banner */}
      <div className="rounded-2xl border border-stone-800 bg-gradient-to-br from-stone-900 via-stone-900 to-stone-950 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-serif text-2xl font-bold tracking-tight text-stone-100">
                {sheet.state.name.trim() || 'Unnamed Adventurer'}
              </h2>
              <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
                {sheet.state.ruleset} Rules
              </span>
            </div>
            <p className="mt-1 text-sm text-stone-300">
              Level {sheet.state.level} {sheet.className}
              {sheet.subclassName ? ` — ${sheet.subclassName}` : ''}
              {sheet.backgroundName ? ` · ${sheet.backgroundName}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-stone-800 bg-stone-950/90 px-4 py-2">
            <div className="text-right">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                Proficiency Bonus
              </div>
              <div className="font-mono text-xl font-bold text-amber-400 tabular-nums">
                {formatSigned(sheet.proficiencyBonus)}
              </div>
            </div>
          </div>
        </div>

        {/* Combat Vitals Strip */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div
            title={sheet.acFormula}
            className="rounded-xl border border-stone-800 bg-stone-950/80 p-3"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              <Shield className="h-3.5 w-3.5 text-sky-400" />
              Armor Class
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-stone-100 tabular-nums">
              {sheet.armorClass}
            </div>
            <div className="mt-0.5 truncate text-[10px] text-stone-400">{sheet.acFormula}</div>
          </div>

          <div
            title={sheet.hpBreakdown.join('\n')}
            className="rounded-xl border border-stone-800 bg-stone-950/80 p-3"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              <Heart className="h-3.5 w-3.5 text-rose-400" />
              Max HP
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-stone-100 tabular-nums">
              {sheet.maxHp}
            </div>
            <div className="mt-0.5 text-[10px] text-stone-400">
              Hit Die: {sheet.state.level}d{sheet.hitDie}
            </div>
          </div>

          <div
            title={sheet.initiativeBreakdown.join(' + ')}
            className="rounded-xl border border-stone-800 bg-stone-950/80 p-3"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              <Zap className="h-3.5 w-3.5 text-amber-400" />
              Initiative
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-stone-100 tabular-nums">
              {formatSigned(sheet.initiative)}
            </div>
            <div className="mt-0.5 truncate text-[10px] text-stone-400">
              {sheet.initiativeBreakdown.join(' ')}
            </div>
          </div>

          <div
            title={sheet.speedBreakdown.join(' + ')}
            className="rounded-xl border border-stone-800 bg-stone-950/80 p-3"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              <Footprints className="h-3.5 w-3.5 text-emerald-400" />
              Speed
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-stone-100 tabular-nums">
              {sheet.speed} <span className="text-sm font-normal text-stone-400">ft</span>
            </div>
            <div className="mt-0.5 truncate text-[10px] text-stone-400">
              {sheet.speedBreakdown.join(' ')}
            </div>
          </div>

          <div className="col-span-2 rounded-xl border border-stone-800 bg-stone-950/80 p-3 sm:col-span-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              <Eye className="h-3.5 w-3.5 text-violet-400" />
              Passive Perc.
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-stone-100 tabular-nums">
              {sheet.passivePerception}
            </div>
            <div className="mt-0.5 text-[10px] text-stone-400">10 + Perception</div>
          </div>
        </div>

        {/* 6 Ability Score Boxes */}
        <div className="mt-4 grid grid-cols-3 gap-2.5 sm:grid-cols-6">
          {ABILITY_ORDER.map((ab) => {
            const score = sheet.abilities[ab];
            return (
              <div
                key={ab}
                title={score.sources.length > 0 ? score.sources.join(', ') : 'Base score'}
                className="flex flex-col items-center rounded-xl border border-stone-800 bg-stone-950/70 py-2.5"
              >
                <span className="text-[10px] font-bold uppercase tracking-widest text-stone-400">
                  {ABILITY_SHORT[ab]}
                </span>
                <span className="mt-0.5 font-mono text-2xl font-bold text-amber-400 tabular-nums">
                  {formatSigned(score.modifier)}
                </span>
                <span className="mt-0.5 rounded-full bg-stone-900 px-2 py-0.5 font-mono text-xs text-stone-300 tabular-nums">
                  {score.total}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Saves + Mechanics Overlays | Skills */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left Column: Saving Throws + Active Mechanics + Proficiencies */}
        <div className="space-y-4 xl:col-span-5">
          {/* Saving Throws */}
          <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-stone-400">
              Saving Throws
            </h3>
            <div className="space-y-1.5">
              {ABILITY_ORDER.map((ab) => {
                const save = sheet.savingThrows[ab];
                return (
                  <div
                    key={ab}
                    title={save.breakdown}
                    className="flex items-center justify-between rounded-lg bg-stone-950/60 px-3 py-1.5 text-sm"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`h-2.5 w-2.5 rounded-full border ${
                          save.proficient
                            ? 'border-amber-400 bg-amber-400'
                            : 'border-stone-600 bg-transparent'
                        }`}
                      />
                      <span
                        className={
                          save.proficient ? 'font-medium text-stone-100' : 'text-stone-400'
                        }
                      >
                        {save.label}
                      </span>
                    </div>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        save.proficient ? 'text-amber-300' : 'text-stone-300'
                      }`}
                    >
                      {formatSigned(save.bonus)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Active Mechanics Overlays */}
          <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
            <div className="mb-2.5 flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                Active Mechanics Overlays
              </h3>
            </div>
            {sheet.activeMechanics.length === 0 ? (
              <p className="text-xs text-stone-500">
                No conditional mechanics active. Try Barbarian Unarmored Defense, Defense Fighting
                Style, Tough, or Bard Jack of All Trades.
              </p>
            ) : (
              <ul className="space-y-2">
                {sheet.activeMechanics.map((note) => (
                  <li
                    key={note.featureId}
                    className="rounded-lg border border-emerald-900/50 bg-emerald-950/20 px-3 py-2"
                  >
                    <div className="text-xs font-semibold text-emerald-300">{note.label}</div>
                    <div className="text-[11px] text-stone-300">{note.effect}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Proficiencies */}
          <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
            <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-stone-400">
              Proficiencies
            </h3>
            <dl className="space-y-2 text-xs">
              <div>
                <dt className="font-semibold text-stone-300">Armor</dt>
                <dd className="capitalize text-stone-400">
                  {sheet.proficiencies.armor.length > 0
                    ? sheet.proficiencies.armor.join(', ')
                    : 'None'}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-stone-300">Weapons</dt>
                <dd className="capitalize text-stone-400">
                  {sheet.proficiencies.weapons.length > 0
                    ? sheet.proficiencies.weapons.join(', ')
                    : 'None'}
                </dd>
              </div>
              {sheet.proficiencies.tools.length > 0 && (
                <div>
                  <dt className="font-semibold text-stone-300">Tools</dt>
                  <dd className="capitalize text-stone-400">
                    {sheet.proficiencies.tools.join(', ')}
                  </dd>
                </div>
              )}
            </dl>
          </div>
        </div>

        {/* Right Column: All 18 Skills */}
        <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4 xl:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-400">
              Skills
            </h3>
            <div className="flex items-center gap-3 text-[10px] text-stone-400">
              <span>● Prof</span>
              <span>◆ Exp</span>
              <span>½ Half</span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 xl:grid-cols-1">
            {sheet.skills.map((skill) => {
              const marker =
                skill.proficiency === 'expertise'
                  ? { symbol: '◆', cls: 'text-emerald-400' }
                  : skill.proficiency === 'proficient'
                    ? { symbol: '●', cls: 'text-amber-400' }
                    : skill.proficiency === 'half'
                      ? { symbol: '½', cls: 'text-sky-400' }
                      : { symbol: '○', cls: 'text-stone-600' };

              return (
                <div
                  key={skill.key}
                  title={skill.sources.length > 0 ? skill.sources.join(', ') : undefined}
                  className="flex items-center justify-between rounded-lg px-2.5 py-1 text-sm odd:bg-stone-950/40"
                >
                  <div className="flex items-center gap-2">
                    <span className={`w-3.5 text-center text-xs ${marker.cls}`}>
                      {marker.symbol}
                    </span>
                    <span
                      className={
                        skill.proficiency !== 'none'
                          ? 'font-medium text-stone-100'
                          : 'text-stone-400'
                      }
                    >
                      {skill.label}
                    </span>
                    <span className="font-mono text-[10px] uppercase text-stone-500">
                      {ABILITY_SHORT[skill.ability]}
                    </span>
                  </div>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      skill.proficiency === 'expertise'
                        ? 'text-emerald-300'
                        : skill.proficiency === 'proficient'
                          ? 'text-amber-300'
                          : skill.proficiency === 'half'
                            ? 'text-sky-300'
                            : 'text-stone-400'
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

      {/* Spellcasting Panel */}
      {sheet.spellcasting.enabled && (
        <div className="rounded-2xl border border-indigo-900/50 bg-stone-900/70 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-indigo-400" />
              <h3 className="text-sm font-semibold uppercase tracking-wider text-stone-200">
                Spellcasting ({sheet.spellcasting.abilityLabel})
              </h3>
            </div>

            <div className="flex items-center gap-3">
              <div className="rounded-lg border border-indigo-800/60 bg-indigo-950/40 px-3 py-1 text-xs">
                <span className="text-stone-400">Spell Save DC </span>
                <span className="font-mono text-sm font-bold text-indigo-300 tabular-nums">
                  {sheet.spellcasting.spellSaveDC}
                </span>
              </div>
              <div className="rounded-lg border border-indigo-800/60 bg-indigo-950/40 px-3 py-1 text-xs">
                <span className="text-stone-400">Spell Attack </span>
                <span className="font-mono text-sm font-bold text-indigo-300 tabular-nums">
                  {formatSigned(sheet.spellcasting.spellAttackBonus ?? 0)}
                </span>
              </div>
            </div>
          </div>

          {/* Spell Slots / Pact Magic */}
          {sheet.spellcasting.pactSlots ? (
            <div className="mb-3 inline-flex items-center gap-2 rounded-lg border border-violet-800/60 bg-violet-950/40 px-3 py-1.5 text-xs text-violet-200">
              <span className="font-semibold">Pact Magic:</span>
              <span className="font-mono font-bold">
                {sheet.spellcasting.pactSlots.count} slots
              </span>
              <span>at Spell Level {sheet.spellcasting.pactSlots.slotLevel} (Short Rest)</span>
            </div>
          ) : (
            activeSpellSlotLevels.length > 0 && (
              <div className="mb-3 flex flex-wrap gap-2">
                {activeSpellSlotLevels.map((slot) => (
                  <div
                    key={slot.level}
                    className="flex flex-col items-center rounded-lg border border-stone-800 bg-stone-950 px-3 py-1.5"
                  >
                    <span className="text-[10px] uppercase tracking-wider text-stone-400">
                      Lv {slot.level}
                    </span>
                    <span className="font-mono text-sm font-bold text-indigo-300 tabular-nums">
                      {slot.count}
                    </span>
                  </div>
                ))}
              </div>
            )
          )}

          {/* Selected Cantrips & Spells */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {sheet.spellcasting.cantripsLimit > 0 && (
              <div className="rounded-xl border border-stone-800 bg-stone-950/60 p-3">
                <div className="mb-2 flex items-center justify-between text-xs font-semibold text-stone-300">
                  <span>Cantrips</span>
                  <span className="font-mono text-stone-400">
                    {sheet.spellcasting.selectedCantrips.length} /{' '}
                    {sheet.spellcasting.cantripsLimit}
                  </span>
                </div>
                {sheet.spellcasting.selectedCantrips.length === 0 ? (
                  <p className="text-xs italic text-stone-500">
                    Choose cantrips in the left pane.
                  </p>
                ) : (
                  <ul className="space-y-1 text-xs">
                    {sheet.spellcasting.selectedCantrips.map((sp) => (
                      <li
                        key={sp.id}
                        className="flex items-center justify-between text-stone-200"
                      >
                        <span className="font-medium">{sp.name}</span>
                        <span className="text-[11px] text-stone-400">{sp.castingTime}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {sheet.spellcasting.spellsLimit > 0 && (
              <div className="rounded-xl border border-stone-800 bg-stone-950/60 p-3">
                <div className="mb-2 flex items-center justify-between text-xs font-semibold text-stone-300">
                  <span>Prepared / Known Spells</span>
                  <span className="font-mono text-stone-400">
                    {sheet.spellcasting.selectedSpells.length} / {sheet.spellcasting.spellsLimit}
                  </span>
                </div>
                {sheet.spellcasting.selectedSpells.length === 0 ? (
                  <p className="text-xs italic text-stone-500">
                    Choose spells in the left pane (up to Level {sheet.spellcasting.maxSpellLevel}
                    ).
                  </p>
                ) : (
                  <ul className="space-y-1 text-xs">
                    {sheet.spellcasting.selectedSpells.map((sp) => (
                      <li
                        key={sp.id}
                        className="flex items-center justify-between gap-2 text-stone-200"
                      >
                        <span className="font-medium">
                          <span className="mr-1.5 rounded bg-indigo-950 px-1 py-0.5 font-mono text-[10px] text-indigo-300">
                            L{sp.level}
                          </span>
                          {sp.name}
                        </span>
                        <span className="shrink-0 text-[10px] text-stone-400">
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
        </div>
      )}

      {/* Features, Fighting Styles & Feats */}
      <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-stone-400">
          Features, Fighting Styles &amp; Feats
        </h3>

        <div className="space-y-2.5">
          {sheet.activeFightingStyles.map((fs) => (
            <div
              key={fs.id}
              className="rounded-xl border border-amber-900/40 bg-amber-950/15 p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-amber-200">{fs.name}</span>
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-300">
                  Fighting Style
                </span>
              </div>
              {fs.description && (
                <p className="mt-1 text-xs leading-relaxed text-stone-300">{fs.description}</p>
              )}
            </div>
          ))}

          {sheet.activeFeats.map((feat) => (
            <div
              key={feat.id}
              className="rounded-xl border border-emerald-900/40 bg-emerald-950/15 p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-emerald-200">{feat.name}</span>
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-300">
                  Feat
                </span>
              </div>
              {feat.description && (
                <p className="mt-1 text-xs leading-relaxed text-stone-300">{feat.description}</p>
              )}
            </div>
          ))}

          {sheet.activeFeatures.map((feat, idx) => (
            <div
              key={`${feat.id}-${feat.level}-${idx}`}
              className="rounded-xl border border-stone-800 bg-stone-950/60 p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-stone-100">{feat.name}</span>
                <span className="rounded bg-stone-800 px-1.5 py-0.5 font-mono text-[10px] text-stone-300">
                  Lv {feat.level} · {feat.source}
                </span>
              </div>
              {feat.description && (
                <p className="mt-1 text-xs leading-relaxed text-stone-400">{feat.description}</p>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
