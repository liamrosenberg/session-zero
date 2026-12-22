import { memo } from 'react';
import type { AbilityKey } from '../../types/compendium';
import type {
  ActiveMechanicNote,
  CharacterSheet,
  ComputedSavingThrow,
  ComputedSkill,
} from '../../types/character';
import { ABILITY_ORDER, ABILITY_SHORT, formatSigned } from '../../engine/constants';
import { ActiveMechanicsCard } from './ActiveMechanicsCard';
import {
  FolioAbilityFrame,
  FolioProficiencyPip,
  FolioSectionRule,
} from '../ui/FolioPrimitives';

const SkillRow = memo(function SkillRow({
  skill,
  withBorder,
}: {
  skill: ComputedSkill;
  withBorder: boolean;
}) {
  const isProficientOrBetter =
    skill.proficiency === 'expertise' || skill.proficiency === 'proficient';

  return (
    <div
      title={skill.sources.length > 0 ? skill.sources.join(', ') : undefined}
      className={`print-avoid-break flex items-center justify-between gap-2 py-1 text-xs ${
        withBorder ? 'border-b border-[var(--folio-rule)]/60 last:border-b-0' : ''
      }`}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <FolioProficiencyPip
          level={skill.proficiency}
          size={11}
          className={isProficientOrBetter ? 'text-[var(--folio-ink)]' : 'text-[var(--folio-ink-muted)]'}
        />
        <span
          className={`truncate ${
            skill.proficiency !== 'none'
              ? 'font-medium text-[var(--folio-ink)]'
              : 'text-[var(--folio-ink-muted)]'
          }`}
        >
          {skill.label}
        </span>
        <span className="font-folio-mono shrink-0 text-[9px] uppercase tracking-wider text-[var(--folio-ink-faint)]">
          {ABILITY_SHORT[skill.ability]}
        </span>
        {skill.advantage && (
          <span
            title={skill.advantageReason ? `Advantage (${skill.advantageReason})` : 'Advantage'}
            className="font-folio-mono shrink-0 text-[9px] font-semibold text-[var(--folio-accent)]"
          >
            Adv
          </span>
        )}
        {skill.disadvantage && (
          <span
            title={
              skill.disadvantageReason ? `Disadvantage (${skill.disadvantageReason})` : 'Disadvantage'
            }
            className="font-folio-mono shrink-0 text-[9px] font-semibold text-[var(--folio-ink-muted)]"
          >
            Dis
          </span>
        )}
        {skill.minRoll && (
          <span
            title={
              skill.minRollReason
                ? `${skill.minRollReason}: treat d20 rolls of ${skill.minRoll - 1} or lower as ${skill.minRoll}`
                : `Minimum d20 roll ${skill.minRoll}`
            }
            className="font-folio-mono shrink-0 text-[9px] font-medium text-[var(--folio-brass)]"
          >
            Min {skill.minRoll}
          </span>
        )}
      </div>
      <span
        className={`font-folio-mono shrink-0 ${
          isProficientOrBetter
            ? 'font-semibold text-[var(--folio-ink)]'
            : 'text-[var(--folio-ink-muted)]'
        }`}
      >
        {formatSigned(skill.bonus)}
      </span>
    </div>
  );
});

const SavingThrowsLedger = memo(function SavingThrowsLedger({
  savingThrows,
}: {
  savingThrows: Record<AbilityKey, ComputedSavingThrow>;
}) {
  return (
    <div className="space-y-1.5">
      <FolioSectionRule as="h3" title="Saving Throws" />
      <div className="divide-y divide-[var(--folio-rule)]/60">
        {ABILITY_ORDER.map((ab) => {
          const save = savingThrows[ab];
          return (
            <div
              key={ab}
              title={save.breakdown}
              className="print-avoid-break flex items-center justify-between gap-2 py-1 text-xs"
            >
              <div className="flex min-w-0 items-center gap-1.5">
                <FolioProficiencyPip
                  level={save.proficient ? 'proficient' : 'none'}
                  size={11}
                  className={
                    save.proficient ? 'text-[var(--folio-ink)]' : 'text-[var(--folio-ink-muted)]'
                  }
                />
                <span
                  className={`truncate ${
                    save.proficient
                      ? 'font-medium text-[var(--folio-ink)]'
                      : 'text-[var(--folio-ink-muted)]'
                  }`}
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
                    className="font-folio-mono shrink-0 text-[9px] font-semibold uppercase text-[var(--folio-accent)]"
                  >
                    Auto-Fail
                  </span>
                )}
                {!save.autoFail && save.advantage && (
                  <span
                    title={save.advantageReason ? `Advantage (${save.advantageReason})` : 'Advantage'}
                    className="font-folio-mono shrink-0 text-[9px] font-semibold text-[var(--folio-accent)]"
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
                    className="font-folio-mono shrink-0 text-[9px] font-semibold text-[var(--folio-ink-muted)]"
                  >
                    Dis
                  </span>
                )}
              </div>
              <span
                className={`font-folio-mono shrink-0 ${
                  save.proficient
                    ? 'font-semibold text-[var(--folio-ink)]'
                    : 'text-[var(--folio-ink-muted)]'
                }`}
              >
                {formatSigned(save.bonus)}
                {save.bonusDieNote && (
                  <span
                    title="Bless"
                    className="ml-1 text-[9px] font-normal text-[var(--folio-brass)]"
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
  );
});

interface SheetSkillsSectionProps {
  mode: 'play' | 'edit';
  abilities?: CharacterSheet['abilities'];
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
  savingThrows?: Record<AbilityKey, ComputedSavingThrow>;
  activeMechanics?: ActiveMechanicNote[];
}

export const SheetSkillsSection = memo(function SheetSkillsSection({
  mode,
  abilities,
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
      <div className="space-y-5">
        {/* 6 Ability Score Lockups (3×2 on < md narrow panes, 2×3 in md+ left rail) */}
        {abilities && (
          <div className="grid grid-cols-3 gap-2 md:grid-cols-2 print:grid-cols-6">
            {ABILITY_ORDER.map((ab) => {
              const score = abilities[ab];
              const save = savingThrows?.[ab];
              const tooltip = [
                score.sources.length > 0
                  ? `Score: ${score.sources.join(', ')}`
                  : `Base ${score.total}`,
                score.checkAdvantage && score.checkAdvantageSources?.length
                  ? `Advantage on ${ABILITY_SHORT[ab]} checks — ${score.checkAdvantageSources.join(', ')}`
                  : null,
                save ? `Save: ${save.breakdown}` : null,
              ]
                .filter(Boolean)
                .join(' | ');
              return (
                <FolioAbilityFrame
                  key={ab}
                  label={ABILITY_SHORT[ab]}
                  modifier={formatSigned(score.modifier)}
                  score={score.total}
                  title={tooltip}
                  badge={
                    score.checkAdvantage ? (
                      <span
                        title={`Advantage on ${ABILITY_SHORT[ab]} checks — ${score.checkAdvantageSources?.join(', ') ?? 'Active feature'}`}
                        className="font-folio-mono text-[8px] font-semibold uppercase text-[var(--folio-accent)]"
                      >
                        Adv
                      </span>
                    ) : undefined
                  }
                />
              );
            })}
          </div>
        )}

        {/* Saving Throws Ledger */}
        {savingThrows && <SavingThrowsLedger savingThrows={savingThrows} />}

        {/* All 18 Skills Ledger */}
        <div className="space-y-1.5">
          <FolioSectionRule
            as="h3"
            title="Skills (18)"
            rightSlot={
              <div className="font-folio-mono flex items-center gap-2 text-[9px] text-[var(--folio-ink-faint)]">
                <span className="inline-flex items-center gap-1">
                  <FolioProficiencyPip level="proficient" size={8} />
                  Prof
                </span>
                <span className="inline-flex items-center gap-1">
                  <FolioProficiencyPip level="expertise" size={8} />
                  Exp
                </span>
                <span className="inline-flex items-center gap-1">
                  <FolioProficiencyPip level="half" size={8} />
                  Half
                </span>
              </div>
            }
          />
          <div className="grid grid-cols-1 gap-x-5 sm:grid-cols-2 md:grid-cols-1 print:grid-cols-2">
            {skills.map((skill) => (
              <SkillRow key={skill.key} skill={skill} withBorder />
            ))}
          </div>
        </div>

        {/* Passive Senses Hairline Strip */}
        <div className="space-y-1.5">
          <FolioSectionRule as="h3" title="Passive Senses" />
          <div className="divide-y divide-[var(--folio-rule)]/60">
            <div className="print-avoid-break flex items-center justify-between py-1 text-xs">
              <span className="text-[var(--folio-ink-muted)]">Passive Perception</span>
              <span className="font-folio-mono font-semibold text-[var(--folio-ink)]">
                {passivePerception}
              </span>
            </div>
            <div className="print-avoid-break flex items-center justify-between py-1 text-xs">
              <span className="text-[var(--folio-ink-muted)]">Passive Insight</span>
              <span className="font-folio-mono font-semibold text-[var(--folio-ink)]">
                {passiveInsight}
              </span>
            </div>
            <div className="print-avoid-break flex items-center justify-between py-1 text-xs">
              <span className="text-[var(--folio-ink-muted)]">Passive Investigation</span>
              <span className="font-folio-mono font-semibold text-[var(--folio-ink)]">
                {passiveInvestigation}
              </span>
            </div>
          </div>
        </div>

        {/* Senses, Languages & Proficiencies Open Ledger */}
        <div className="space-y-1.5">
          <FolioSectionRule as="h3" title="Proficiencies & Senses" />
          <dl className="space-y-2 text-xs">
            <div className="print-avoid-break">
              <dt className="font-folio-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-faint)]">
                Senses
              </dt>
              <dd className="mt-0.5 break-words text-[var(--folio-ink)]">
                {senses.length > 0 ? senses.join(' · ') : 'Normal vision'}
              </dd>
            </div>
            <div className="print-avoid-break">
              <dt className="font-folio-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-faint)]">
                Languages
              </dt>
              <dd className="mt-0.5 break-words text-[var(--folio-ink)]">
                {proficiencies.languages.length > 0 ? proficiencies.languages.join(' · ') : 'Common'}
              </dd>
            </div>
            <div className="print-avoid-break">
              <dt className="font-folio-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-faint)]">
                Armor &amp; Shields
              </dt>
              <dd className="mt-0.5 break-words capitalize text-[var(--folio-ink)]">
                {proficiencies.armor.length > 0 ? proficiencies.armor.join(', ') : 'None'}
              </dd>
            </div>
            <div className="print-avoid-break">
              <dt className="font-folio-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-faint)]">
                Weapons
              </dt>
              <dd className="mt-0.5 break-words capitalize text-[var(--folio-ink)]">
                {proficiencies.weapons.length > 0 ? proficiencies.weapons.join(', ') : 'None'}
              </dd>
            </div>
            <div className="print-avoid-break">
              <dt className="font-folio-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-faint)]">
                Tools &amp; Instruments
              </dt>
              <dd className="mt-0.5 break-words text-[var(--folio-ink)]">
                {proficiencies.tools.length > 0 ? proficiencies.tools.join(', ') : 'None'}
              </dd>
            </div>
            {proficiencies.custom && proficiencies.custom.length > 0 && (
              <div className="print-avoid-break">
                <dt className="font-folio-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-faint)]">
                  Custom Proficiencies
                </dt>
                <dd className="mt-0.5 break-words text-[var(--folio-ink)]">
                  {proficiencies.custom.join(', ')}
                </dd>
              </div>
            )}
          </dl>
        </div>
      </div>
    );
  }

  // Edit Mode Core Grid: Saves / Active Mechanics / Proficiencies | Skills
  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      <div className="space-y-4 xl:col-span-5">
        {savingThrows && <SavingThrowsLedger savingThrows={savingThrows} />}

        <ActiveMechanicsCard mechanics={activeMechanics ?? []} layout="stack" />

        <div className="space-y-1.5">
          <FolioSectionRule as="h3" title="Proficiencies & Languages" />
          <dl className="space-y-2 text-xs">
            <div>
              <dt className="font-folio-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-faint)]">
                Armor &amp; Shields
              </dt>
              <dd className="capitalize text-[var(--folio-ink)]">
                {proficiencies.armor.length > 0 ? proficiencies.armor.join(', ') : 'None'}
              </dd>
            </div>
            <div>
              <dt className="font-folio-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-faint)]">
                Weapons
              </dt>
              <dd className="capitalize text-[var(--folio-ink)]">
                {proficiencies.weapons.length > 0 ? proficiencies.weapons.join(', ') : 'None'}
              </dd>
            </div>
            <div>
              <dt className="font-folio-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-faint)]">
                Tools &amp; Instruments
              </dt>
              <dd className="text-[var(--folio-ink)]">
                {proficiencies.tools.length > 0 ? proficiencies.tools.join(', ') : 'None'}
              </dd>
            </div>
            <div>
              <dt className="font-folio-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-faint)]">
                Languages
              </dt>
              <dd className="text-[var(--folio-ink)]">{proficiencies.languages.join(', ')}</dd>
            </div>
            {proficiencies.custom && proficiencies.custom.length > 0 && (
              <div>
                <dt className="font-folio-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-faint)]">
                  Custom Proficiencies
                </dt>
                <dd className="text-[var(--folio-ink)]">{proficiencies.custom.join(', ')}</dd>
              </div>
            )}
          </dl>
        </div>
      </div>

      {/* All 18 Skills */}
      <div className="space-y-1.5 xl:col-span-7">
        <FolioSectionRule
          as="h3"
          title="Skills (18)"
          rightSlot={
            <div className="font-folio-mono flex items-center gap-2 text-[9px] text-[var(--folio-ink-faint)]">
              <span className="inline-flex items-center gap-1">
                <FolioProficiencyPip level="proficient" size={8} />
                Prof
              </span>
              <span className="inline-flex items-center gap-1">
                <FolioProficiencyPip level="expertise" size={8} />
                Exp
              </span>
              <span className="inline-flex items-center gap-1">
                <FolioProficiencyPip level="half" size={8} />
                Half
              </span>
            </div>
          }
        />

        <div className="divide-y divide-[var(--folio-rule)]/60">
          {skills.map((skill) => (
            <SkillRow key={skill.key} skill={skill} withBorder={false} />
          ))}
        </div>
      </div>
    </div>
  );
});
