import { memo } from 'react';
import type { AbilityKey } from '../../types/compendium';
import type {
  ActiveMechanicNote,
  ComputedSavingThrow,
  ComputedSkill,
} from '../../types/character';
import { ABILITY_ORDER, ABILITY_SHORT, formatSigned } from '../../engine/constants';
import { ActiveMechanicsCard } from './ActiveMechanicsCard';

const SkillRow = memo(function SkillRow({
  skill,
  withBorder,
}: {
  skill: ComputedSkill;
  withBorder: boolean;
}) {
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
      title={skill.sources.length > 0 ? skill.sources.join(', ') : undefined}
      className={`print-avoid-break flex items-center justify-between py-1.5 text-xs ${
        withBorder ? 'border-b border-zinc-800/50' : ''
      }`}
    >
      <div className="flex items-center gap-2">
        <span className={`w-3.5 text-center text-[11px] ${marker.cls}`}>{marker.symbol}</span>
        <span className={skill.proficiency !== 'none' ? 'font-medium text-zinc-100' : 'text-zinc-400'}>
          {skill.label}
        </span>
        <span className="font-mono text-[10px] uppercase text-zinc-600">
          {ABILITY_SHORT[skill.ability]}
        </span>
        {skill.advantage && (
          <span
            title={skill.advantageReason ? `Advantage (${skill.advantageReason})` : 'Advantage'}
            className="rounded border border-zinc-400 bg-zinc-800 px-1 font-mono text-[9px] text-zinc-100"
          >
            Adv
          </span>
        )}
        {skill.disadvantage && (
          <span
            title={
              skill.disadvantageReason ? `Disadvantage (${skill.disadvantageReason})` : 'Disadvantage'
            }
            className="rounded border border-zinc-600 bg-zinc-900 px-1 font-mono text-[9px] text-zinc-200"
          >
            Disadv
          </span>
        )}
        {skill.minRoll && (
          <span
            title={
              skill.minRollReason
                ? `${skill.minRollReason}: treat d20 rolls of ${skill.minRoll - 1} or lower as ${skill.minRoll}`
                : `Minimum d20 roll ${skill.minRoll}`
            }
            className="rounded border border-zinc-500 bg-zinc-900 px-1 font-mono text-[9px] text-zinc-100"
          >
            Min {skill.minRoll}
          </span>
        )}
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
});

interface SheetSkillsSectionProps {
  mode: 'play' | 'edit';
  skills: ComputedSkill[];
  passivePerception: number;
  passiveInsight: number;
  passiveInvestigation: number;
  senses: string[];
  proficiencies: {
    armor: string[];
    weapons: string[];
    tools: string[];
    languages: string[];
    custom?: string[];
  };
  /** Used in Edit Mode core grid alongside Skills */
  savingThrows?: Record<AbilityKey, ComputedSavingThrow>;
  activeMechanics?: ActiveMechanicNote[];
}

export const SheetSkillsSection = memo(function SheetSkillsSection({
  mode,
  skills,
  passivePerception,
  passiveInsight,
  passiveInvestigation,
  senses,
  proficiencies,
  savingThrows,
  activeMechanics,
}: SheetSkillsSectionProps) {
  if (mode === 'play') {
    return (
      <div className="space-y-4">
        {/* Passive Scores Strip */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="print-avoid-break rounded-xl border border-zinc-800/90 bg-zinc-900/35 px-4 py-3">
            <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              Passive Perception
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold text-zinc-50 tabular-nums">
              {passivePerception}
            </div>
            <div className="text-[10px] text-zinc-500">Wisdom (Perception)</div>
          </div>
          <div className="print-avoid-break rounded-xl border border-zinc-800/90 bg-zinc-900/35 px-4 py-3">
            <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              Passive Insight
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold text-zinc-50 tabular-nums">
              {passiveInsight}
            </div>
            <div className="text-[10px] text-zinc-500">Wisdom (Insight)</div>
          </div>
          <div className="print-avoid-break rounded-xl border border-zinc-800/90 bg-zinc-900/35 px-4 py-3">
            <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              Passive Investigation
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold text-zinc-50 tabular-nums">
              {passiveInvestigation}
            </div>
            <div className="text-[10px] text-zinc-500">Intelligence (Investigation)</div>
          </div>
        </div>

        {/* All 18 Skills (2-Column Grid on Desktop) */}
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              Skills (18)
            </h3>
            <div className="flex items-center gap-3 text-[10px] text-zinc-500">
              <span>● Prof</span>
              <span>◆ Exp</span>
              <span>◐ Half</span>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-x-6 md:grid-cols-2">
            {skills.map((skill) => (
              <SkillRow key={skill.key} skill={skill} withBorder />
            ))}
          </div>
        </div>

        {/* Senses, Languages & Tool/Weapon/Armor Proficiencies */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
            <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              Senses &amp; Languages
            </h3>
            <dl className="space-y-2.5 text-xs">
              <div>
                <dt className="text-[11px] font-medium text-zinc-500">Senses</dt>
                <dd className="mt-1 flex flex-wrap gap-1.5">
                  {senses.length > 0 ? (
                    senses.map((s) => (
                      <span
                        key={`psense-${s}`}
                        className="rounded border border-zinc-800 bg-zinc-950 px-2 py-0.5 font-mono text-[11px] text-zinc-200"
                      >
                        {s}
                      </span>
                    ))
                  ) : (
                    <span className="text-zinc-400">Normal vision</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-zinc-500">Languages</dt>
                <dd className="mt-1 flex flex-wrap gap-1.5">
                  {proficiencies.languages.length > 0 ? (
                    proficiencies.languages.map((lang) => (
                      <span
                        key={`plang-${lang}`}
                        className="rounded border border-zinc-800 bg-zinc-950 px-2 py-0.5 font-mono text-[11px] text-zinc-200"
                      >
                        {lang}
                      </span>
                    ))
                  ) : (
                    <span className="text-zinc-400">Common</span>
                  )}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
            <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              Armor, Weapon &amp; Tool Proficiencies
            </h3>
            <dl className="space-y-2 text-xs">
              <div>
                <dt className="text-[11px] font-medium text-zinc-500">Armor &amp; Shields</dt>
                <dd className="capitalize text-zinc-300">
                  {proficiencies.armor.length > 0 ? proficiencies.armor.join(', ') : 'None'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-zinc-500">Weapons</dt>
                <dd className="capitalize text-zinc-300">
                  {proficiencies.weapons.length > 0 ? proficiencies.weapons.join(', ') : 'None'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-zinc-500">Tools &amp; Instruments</dt>
                <dd className="text-zinc-300">
                  {proficiencies.tools.length > 0 ? proficiencies.tools.join(', ') : 'None'}
                </dd>
              </div>
              {proficiencies.custom && proficiencies.custom.length > 0 && (
                <div>
                  <dt className="text-[11px] font-medium text-zinc-500">Custom Proficiencies</dt>
                  <dd className="text-zinc-300">{proficiencies.custom.join(', ')}</dd>
                </div>
              )}
            </dl>
          </div>
        </div>
      </div>
    );
  }

  // Edit Mode Core Grid: Saves / Active Mechanics / Proficiencies | Skills
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      <div className="space-y-4 xl:col-span-5">
        {savingThrows && (
          <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
            <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              Saving Throws
            </h3>
            <div className="divide-y divide-zinc-800/60">
              {ABILITY_ORDER.map((ab) => {
                const save = savingThrows[ab];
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
                      {save.autoFail && (
                        <span
                          title={
                            save.autoFailReason
                              ? `Automatically fails (${save.autoFailReason})`
                              : 'Automatically fails'
                          }
                          className="rounded border border-zinc-200 bg-zinc-100 px-1 font-mono text-[9px] font-semibold text-zinc-950"
                        >
                          Auto-Fail
                        </span>
                      )}
                      {!save.autoFail && save.advantage && (
                        <span
                          title={
                            save.advantageReason ? `Advantage (${save.advantageReason})` : 'Advantage'
                          }
                          className="rounded border border-zinc-400 bg-zinc-800 px-1 font-mono text-[9px] text-zinc-100"
                        >
                          Adv
                        </span>
                      )}
                      {!save.autoFail && save.disadvantage && (
                        <span
                          title={
                            save.disadvantageReason
                              ? `Disadvantage (${save.disadvantageReason})`
                              : 'Disadvantage'
                          }
                          className="rounded border border-zinc-600 bg-zinc-900 px-1 font-mono text-[9px] text-zinc-200"
                        >
                          Disadv
                        </span>
                      )}
                    </div>
                    <span
                      className={`font-mono tabular-nums ${
                        save.proficient ? 'font-semibold text-zinc-100' : 'text-zinc-400'
                      }`}
                    >
                      {formatSigned(save.bonus)}
                      {save.bonusDieNote && (
                        <span
                          title="Bless"
                          className="ml-1 rounded border border-zinc-700 bg-zinc-900 px-1 font-mono text-[9px] font-normal text-zinc-200"
                        >
                          {save.bonusDieNote}
                        </span>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <ActiveMechanicsCard mechanics={activeMechanics ?? []} layout="stack" />

        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
          <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
            Proficiencies &amp; Languages
          </h3>
          <dl className="space-y-2 text-xs">
            <div>
              <dt className="text-[11px] font-medium text-zinc-500">Armor &amp; Shields</dt>
              <dd className="capitalize text-zinc-300">
                {proficiencies.armor.length > 0 ? proficiencies.armor.join(', ') : 'None'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium text-zinc-500">Weapons</dt>
              <dd className="capitalize text-zinc-300">
                {proficiencies.weapons.length > 0 ? proficiencies.weapons.join(', ') : 'None'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium text-zinc-500">Tools &amp; Instruments</dt>
              <dd className="text-zinc-300">
                {proficiencies.tools.length > 0 ? proficiencies.tools.join(', ') : 'None'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium text-zinc-500">Languages</dt>
              <dd className="text-zinc-300">{proficiencies.languages.join(', ')}</dd>
            </div>
            {proficiencies.custom && proficiencies.custom.length > 0 && (
              <div>
                <dt className="text-[11px] font-medium text-zinc-500">Custom Proficiencies</dt>
                <dd className="text-zinc-300">{proficiencies.custom.join(', ')}</dd>
              </div>
            )}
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
          {skills.map((skill) => (
            <SkillRow key={skill.key} skill={skill} withBorder={false} />
          ))}
        </div>
      </div>
    </div>
  );
});
