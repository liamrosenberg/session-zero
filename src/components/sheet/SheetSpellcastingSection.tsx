import { memo, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Plus, Sparkles, X } from 'lucide-react';
import type { CompendiumSpell } from '../../types/compendium';
import type {
  CharacterCompanion,
  CharacterSheet,
  SubclassTrackerState,
} from '../../types/character';
import { ABILITY_SHORT, formatSigned } from '../../engine/constants';
import {
  detectFamiliarAccess,
  findPrimaryFindFamiliarCompanion,
} from '../../rules/companions';
import {
  getAvailableCastSlotOptions,
  type SpellSlotCastOption,
} from '../../engine/spellCasting';
import {
  LAND_TERRAINS_2014,
  LAND_TERRAINS_2024,
  LUNAR_PHASES,
  type LunarPhaseKey,
} from '../../engine/subclassMechanics';
import type { CastSpellRequest } from '../../App';
import { FolioPencilSlot, FolioSectionRule } from '../ui/FolioPrimitives';
import { WizardSpellPicker } from '../shared/WizardSpellPicker';
import {
  ExpandableSpellRow,
  type SpellCastMode,
  type SpellRowContext,
} from './ExpandableSpellRow';

const EMPTY_SLOT_OPTIONS: SpellSlotCastOption[] = [];

interface SheetSpellcastingSectionProps {
  sheet: CharacterSheet;
  isPlayMode: boolean;
  readOnly: boolean;
  campaignAllowedSources?: string[] | null;
  showEmptyStateWhenDisabled: boolean;
  wizardCopyableSpells?: CompendiumSpell[];
  onUpdateCompanions?: (
    updater: (prev: CharacterCompanion[]) => CharacterCompanion[]
  ) => void;
  onToggleConcentration: (spellName: string) => void;
  onToggleSpellSlot: (spellLevel: number, slotIndex: number) => void;
  onTogglePactSlot: (slotIndex: number) => void;
  onToggleMysticArcanum: (spellLevel: number) => void;
  onToggleWizardPrepared: (spellId: string) => void;
  onAddCopiedSpell?: (spellId: string) => void;
  onRemoveCopiedSpell?: (spellId: string) => void;
  onCastSpell?: (req: CastSpellRequest) => void;
  onSetResourceExpended: (resourceId: string, expended: number) => void;
  onPatchSubclassTrackers?: (patch: Partial<SubclassTrackerState>) => void;
}

export const SheetSpellcastingSection = memo(function SheetSpellcastingSection({
  sheet,
  isPlayMode,
  readOnly,
  campaignAllowedSources = null,
  showEmptyStateWhenDisabled,
  wizardCopyableSpells,
  onUpdateCompanions,
  onToggleConcentration,
  onToggleSpellSlot,
  onTogglePactSlot,
  onToggleMysticArcanum,
  onToggleWizardPrepared,
  onAddCopiedSpell,
  onRemoveCopiedSpell,
  onCastSpell,
  onSetResourceExpended,
  onPatchSubclassTrackers,
}: SheetSpellcastingSectionProps) {
  const [ritualsOnly, setRitualsOnly] = useState(false);
  const [overrideSpellRestriction, setOverrideSpellRestriction] = useState(false);
  const [spellbookOriginFilter, setSpellbookOriginFilter] = useState<
    'all' | 'level-up' | 'copied'
  >('all');
  const [playCopySpellOpen, setPlayCopySpellOpen] = useState(false);

  const hasSpellcastingBlockers = sheet.spellcastingBlockedReasons.length > 0;

  useEffect(() => {
    setOverrideSpellRestriction(false);
  }, [sheet.state.id, hasSpellcastingBlockers]);

  const castSlotOptionsByLevel = useMemo(() => {
    const byLevel: Record<number, SpellSlotCastOption[]> = {};
    for (let lv = 1; lv <= 9; lv++) {
      byLevel[lv] = getAvailableCastSlotOptions(sheet, lv);
    }
    return byLevel;
  }, [sheet]);

  const isSpellcastingBlocked = hasSpellcastingBlockers && !overrideSpellRestriction;
  const spellcastingBlockTooltip = isSpellcastingBlocked
    ? sheet.spellcastingBlockedReasons.join(' · ')
    : undefined;

  const familiarContext = useMemo(() => {
    const { hasPactOfTheChain } = detectFamiliarAccess(sheet);
    const familiarCompanion = findPrimaryFindFamiliarCompanion(sheet.state.companions);
    return {
      sheet,
      familiarCompanion,
      hasPactOfTheChain,
      campaignAllowedSources,
      onUpdateCompanions,
    };
  }, [sheet, campaignAllowedSources, onUpdateCompanions]);

  const spellRowContext = useMemo<SpellRowContext>(
    () => ({
      concentratingSpell: sheet.state.concentratingSpell,
      onToggleConcentration,
      onCastSpell,
      onToggleSignatureResource: onSetResourceExpended,
      showCastButton: isPlayMode,
      allowRitualCast: false,
      readOnly,
      castBlockedReason: spellcastingBlockTooltip,
      discipleOfLife: Boolean(sheet.subclassMeta.lifeDomainDisciple),
      graveMaxHeal: Boolean(sheet.subclassMeta.graveDomain),
      deathReaper: Boolean(sheet.subclassMeta.deathDomain),
      alchemicalSavantBonus: sheet.subclassMeta.alchemist?.alchemicalSavantBonus ?? null,
      arcaneFirearmActive: Boolean(sheet.subclassMeta.artillerist?.arcaneFirearmActive),
      radiantSoulBonus: sheet.subclassMeta.celestialWarlock?.radiantSoulBonus ?? null,
      empoweredEvocationBonus: sheet.subclassMeta.evocationWizard?.empoweredIntBonus ?? null,
      characterLevel: sheet.totalLevel,
      familiarContext,
    }),
    [
      sheet.state.concentratingSpell,
      onToggleConcentration,
      onCastSpell,
      onSetResourceExpended,
      isPlayMode,
      readOnly,
      spellcastingBlockTooltip,
      sheet.subclassMeta.lifeDomainDisciple,
      sheet.subclassMeta.graveDomain,
      sheet.subclassMeta.deathDomain,
      sheet.subclassMeta.alchemist?.alchemicalSavantBonus,
      sheet.subclassMeta.artillerist?.arcaneFirearmActive,
      sheet.subclassMeta.celestialWarlock?.radiantSoulBonus,
      sheet.subclassMeta.evocationWizard?.empoweredIntBonus,
      sheet.totalLevel,
      familiarContext,
    ]
  );

  const resourceById = useMemo(() => {
    const map = new Map<string, (typeof sheet.resources)[number]>();
    for (const r of sheet.resources) map.set(r.id, r);
    return map;
  }, [sheet.resources]);

  const casterRitualMap = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const c of sheet.spellcasting.casters) {
      map.set(c.className, Boolean(c.canRitualCast));
    }
    return map;
  }, [sheet.spellcasting.casters]);

  const potentBonusByClass = useMemo(() => {
    const map = new Map<string, (typeof sheet.cantripBonuses)[number]>();
    for (const cb of sheet.cantripBonuses) {
      map.set(cb.className.toLowerCase(), cb);
    }
    return map;
  }, [sheet.cantripBonuses]);

  if (!sheet.spellcasting.enabled) {
    if (!showEmptyStateWhenDisabled) return null;
    return (
      <div className="border-y border-[var(--folio-rule)] py-8 text-center">
        <Sparkles className="mx-auto h-5 w-5 text-[var(--folio-ink-faint)]" />
        <p className="font-folio-display mt-2 text-sm font-semibold text-[var(--folio-ink)]">
          No Spellcasting Unlocked
        </p>
        <p className="mt-1 text-[11px] italic text-[var(--folio-ink-muted)]">
          {readOnly
            ? 'This character has no spellcasting features unlocked.'
            : 'Switch to Edit Mode to add a spellcasting class, feat, or magic item with attached spells.'}
        </p>
      </div>
    );
  }

  const activeSpellSlotLevels = sheet.spellcasting.spellSlots
    .map((count, idx) => ({ level: idx + 1, count }))
    .filter((entry) => entry.count > 0);

  const displayedCantrips = ritualsOnly
    ? sheet.spellcasting.selectedCantrips.filter((s) => s.ritual)
    : sheet.spellcasting.selectedCantrips;
  const displayedSpells = ritualsOnly
    ? sheet.spellcasting.selectedSpells.filter((s) => s.ritual)
    : sheet.spellcasting.selectedSpells;
  const displayedArcanum = ritualsOnly
    ? sheet.spellcasting.mysticArcanum.filter((s) => s.ritual)
    : sheet.spellcasting.mysticArcanum;
  const displayedSpellbook = ritualsOnly
    ? sheet.spellcasting.wizardSpellbook.filter((s) => s.ritual)
    : sheet.spellcasting.wizardSpellbook;
  const displayedSubclassSpells = ritualsOnly
    ? sheet.spellcasting.subclassSpells.filter((s) => s.ritual)
    : sheet.spellcasting.subclassSpells;
  const displayedPatronSpells = ritualsOnly
    ? sheet.spellcasting.expandedPatronSpells.filter((s) => s.ritual)
    : sheet.spellcasting.expandedPatronSpells;
  const displayedInnateSpells = ritualsOnly
    ? sheet.spellcasting.innateSpells.filter((s) => s.ritual)
    : sheet.spellcasting.innateSpells;
  const displayedCustomSpells = ritualsOnly
    ? sheet.spellcasting.customSpells.filter((s) => s.ritual)
    : sheet.spellcasting.customSpells;

  const totalRitualCount = [
    ...sheet.spellcasting.selectedCantrips,
    ...sheet.spellcasting.selectedSpells,
    ...sheet.spellcasting.mysticArcanum,
    ...sheet.spellcasting.wizardSpellbook,
    ...sheet.spellcasting.subclassSpells,
    ...sheet.spellcasting.expandedPatronSpells,
    ...sheet.spellcasting.innateSpells,
    ...sheet.spellcasting.customSpells,
  ].filter((s) => s.ritual).length;

  const hasAnyVisibleSpellsAfterFilter =
    displayedCantrips.length > 0 ||
    displayedSpells.length > 0 ||
    displayedArcanum.length > 0 ||
    displayedSpellbook.length > 0 ||
    displayedSubclassSpells.length > 0 ||
    displayedPatronSpells.length > 0 ||
    displayedInnateSpells.length > 0 ||
    displayedCustomSpells.length > 0;

  return (
    <section className="space-y-3">
      <FolioSectionRule
        as="h3"
        title="Spellcasting"
        subtitle={
          sheet.spellcasting.isMulticlassCaster
            ? `Multiclass Caster Lv ${sheet.spellcasting.effectiveCasterLevel}`
            : undefined
        }
        rightSlot={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {sheet.subclassMeta.landDruid && !readOnly && onPatchSubclassTrackers && (
              <select
                aria-label="Circle of the Land Terrain"
                value={sheet.subclassMeta.landDruid.terrain}
                onChange={(e) =>
                  onPatchSubclassTrackers({ landDruidTerrain: e.target.value })
                }
                className="folio-pencil-box px-1.5 py-0.5 text-[10px] capitalize text-[var(--folio-ink)] outline-none"
              >
                {(sheet.subclassMeta.landDruid.ruleset === '2024'
                  ? LAND_TERRAINS_2024
                  : LAND_TERRAINS_2014
                ).map((t) => (
                  <option key={t} value={t}>
                    Land: {t.charAt(0).toUpperCase() + t.slice(1)}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => setRitualsOnly((v) => !v)}
              aria-pressed={ritualsOnly}
              title="Filter spell list to Ritual spells for out-of-combat utility"
              className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                ritualsOnly
                  ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                  : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
              }`}
            >
              <span>Rituals Only</span>
              <span className="font-folio-mono opacity-75">({totalRitualCount})</span>
            </button>
          </div>
        }
      />

      {/* Spellcasting Restriction Warning Banner (Non-Proficient Armor/Shield, Rage, Incapacitating Conditions) */}
      {hasSpellcastingBlockers && (
        <div
          role="alert"
          className={`flex flex-wrap items-start justify-between gap-3 border-l-2 px-3 py-2 text-xs transition-colors ${
            overrideSpellRestriction
              ? 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink-muted)]'
              : 'border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] text-[var(--folio-ink)]'
          }`}
        >
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <AlertTriangle
              className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                overrideSpellRestriction
                  ? 'text-[var(--folio-ink-faint)]'
                  : 'text-[var(--folio-accent)]'
              }`}
            />
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold tracking-tight">
                  {overrideSpellRestriction
                    ? 'Spellcasting Restriction Overridden'
                    : 'Spellcasting Restricted'}
                </span>
                {overrideSpellRestriction && (
                  <span className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1.5 text-[9px] uppercase tracking-wider text-[var(--folio-ink-muted)]">
                    DM Override
                  </span>
                )}
              </div>
              <ul className="space-y-0.5 text-[11px] text-[var(--folio-ink-muted)]">
                {sheet.spellcastingBlockedReasons.map((reason) => (
                  <li key={reason} className="leading-snug">
                    • {reason}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {!readOnly && (
            <label
              title="Allow casting despite active restrictions (DM house rule or magic item exception)"
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2 py-1 text-[10px] font-medium text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-paper-elevated)] print:hidden"
            >
              <input
                type="checkbox"
                checked={overrideSpellRestriction}
                onChange={(e) => setOverrideSpellRestriction(e.target.checked)}
                className="h-3 w-3 accent-[var(--folio-accent)]"
              />
              <span>Override</span>
            </label>
          )}
        </div>
      )}

      {sheet.subclassMeta.orderDomain && (
        <div className="border-l-2 border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-3 py-1.5 text-[11px] text-[var(--folio-ink-muted)]">
          <strong className="font-semibold text-[var(--folio-ink)]">Voice of Authority:</strong>{' '}
          Casting a leveled spell targeting an ally lets 1 targeted ally use their Reaction to make
          1 weapon attack.
        </div>
      )}

      {sheet.subclassMeta.lunarSorcery && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-l-2 border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-3 py-1.5 text-[11px]">
          <div className="flex flex-wrap items-center gap-2 text-[var(--folio-ink-muted)]">
            <strong className="font-semibold text-[var(--folio-ink)]">Lunar Phase:</strong>
            <span>{sheet.subclassMeta.lunarSorcery.schools}</span>
          </div>
          <div className="inline-flex overflow-hidden rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] text-[10px]">
            {(Object.keys(LUNAR_PHASES) as LunarPhaseKey[]).map((key, idx) => (
              <button
                key={key}
                type="button"
                disabled={readOnly}
                onClick={() => onPatchSubclassTrackers?.({ lunarPhase: key })}
                className={`px-2 py-0.5 font-medium transition-colors ${
                  idx > 0 ? 'border-l border-[var(--folio-rule)]' : ''
                } ${
                  sheet.subclassMeta.lunarSorcery!.phase === key
                    ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                    : readOnly
                      ? 'cursor-default text-[var(--folio-ink-faint)]'
                      : 'text-[var(--folio-ink-muted)] hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]'
                }`}
              >
                {LUNAR_PHASES[key].label}
              </button>
            ))}
          </div>
        </div>
      )}

      {sheet.subclassMeta.scribesWizard && (
        <div className="border-l-2 border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-3 py-1.5 text-[11px] text-[var(--folio-ink-muted)]">
          <strong className="font-semibold text-[var(--folio-ink)]">Awakened Spellbook:</strong>{' '}
          Swap a leveled Wizard spell&apos;s damage type to any damage type appearing in another
          spellbook spell of the same level.
        </div>
      )}

      {sheet.subclassMeta.graviturgyWizard?.hasGravityWell && (
        <div className="border-l-2 border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-3 py-1.5 text-[11px] text-[var(--folio-ink-muted)]">
          <strong className="font-semibold text-[var(--folio-ink)]">Gravity Well:</strong> Whenever
          you cast a spell on a creature that hits, fails a save, or is willing, move it 5 ft to an
          unoccupied space.
        </div>
      )}

      {sheet.spellcasting.casters.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {sheet.spellcasting.casters.map((caster) => (
            <div
              key={caster.classId}
              className="flex items-center gap-3 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-3 py-1.5 text-xs"
            >
              <span className="font-semibold text-[var(--folio-ink)]">
                {caster.className}{' '}
                <span className="font-folio-mono font-normal text-[var(--folio-ink-muted)]">
                  ({ABILITY_SHORT[caster.ability]})
                </span>
              </span>
              <span className="text-[var(--folio-ink-muted)]">
                DC{' '}
                <strong className="font-folio-mono font-semibold text-[var(--folio-ink)] tabular-nums">
                  {caster.spellSaveDC}
                </strong>
              </span>
              <span className="text-[var(--folio-ink-muted)]">
                Atk{' '}
                <strong className="font-folio-mono font-semibold text-[var(--folio-ink)] tabular-nums">
                  {formatSigned(caster.spellAttackBonus)}
                </strong>
              </span>
              {caster.spellAttackAdvantage && (
                <span
                  title={`Advantage on ${caster.className} spell attack rolls (${caster.spellAttackAdvantage})`}
                  className="font-folio-mono rounded-[2px] border border-[var(--folio-ink)] bg-[var(--folio-ink)] px-1 text-[9px] text-[var(--folio-paper)]"
                >
                  Adv
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Clickable Spell Slot & Pact Magic Pips */}
      {(activeSpellSlotLevels.length > 0 || sheet.spellcasting.pactSlots) && (
        <div className="flex flex-wrap items-stretch gap-2">
          {activeSpellSlotLevels.map((slot) => {
            const expended = Math.min(
              slot.count,
              sheet.state.expendedSpellSlots[slot.level] ?? 0
            );
            const remaining = slot.count - expended;
            return (
              <div
                key={slot.level}
                className="folio-pencil-box flex flex-col justify-between px-2.5 py-1.5"
              >
                <div className="mb-1 flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-folio-mono uppercase tracking-[0.06em] text-[var(--folio-ink-muted)]">
                    Lv {slot.level}
                  </span>
                  <span className="font-folio-mono text-[var(--folio-ink)] tabular-nums">
                    {remaining}/{slot.count}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {Array.from({ length: slot.count }).map((_, i) => {
                    const isExpended = i < expended;
                    return (
                      <FolioPencilSlot
                        key={i}
                        checked={isExpended}
                        disabled={readOnly}
                        size="sm"
                        variant="slash"
                        onToggle={() => !readOnly && onToggleSpellSlot(slot.level, i)}
                        title={
                          readOnly
                            ? isExpended
                              ? `Lv ${slot.level} slot expended`
                              : `Lv ${slot.level} slot available`
                            : isExpended
                              ? `Lv ${slot.level} slot expended — click to restore`
                              : `Lv ${slot.level} slot available — click to expend`
                        }
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}

          {sheet.spellcasting.pactSlots && (
            <div className="folio-pencil-box flex flex-col justify-between border-[var(--folio-rule-strong)] px-3 py-1.5">
              <div className="mb-1 flex items-center justify-between gap-3 text-[10px]">
                <span className="font-folio-mono uppercase tracking-[0.08em] text-[var(--folio-ink)]">
                  Pact Magic (Lv {sheet.spellcasting.pactSlots.slotLevel})
                </span>
                <span className="font-folio-mono text-[var(--folio-ink)] tabular-nums">
                  {sheet.spellcasting.pactSlots.count -
                    Math.min(
                      sheet.spellcasting.pactSlots.count,
                      sheet.state.expendedPactSlots
                    )}
                  /{sheet.spellcasting.pactSlots.count}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {Array.from({ length: sheet.spellcasting.pactSlots.count }).map((_, i) => {
                  const isExpended = i < sheet.state.expendedPactSlots;
                  return (
                    <FolioPencilSlot
                      key={i}
                      checked={isExpended}
                      disabled={readOnly}
                      size="sm"
                      variant="slash"
                      accent
                      onToggle={() => !readOnly && onTogglePactSlot(i)}
                      title={
                        readOnly
                          ? isExpended
                            ? 'Pact slot expended'
                            : 'Pact slot available'
                          : isExpended
                            ? 'Pact slot expended — click to restore'
                            : 'Pact slot available — click to expend'
                      }
                    />
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {ritualsOnly && !hasAnyVisibleSpellsAfterFilter && (
        <div className="border-y border-dashed border-[var(--folio-rule)] py-5 text-center text-xs italic text-[var(--folio-ink-muted)]">
          No ritual spells found in this character&apos;s current spell list.
        </div>
      )}

      {/* Expandable Cantrips & Prepared/Known Spells */}
      {(!ritualsOnly || displayedCantrips.length > 0 || displayedSpells.length > 0) && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {sheet.spellcasting.cantripsLimit > 0 &&
            (!ritualsOnly || displayedCantrips.length > 0) && (
              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between border-b border-[var(--folio-rule-strong)] pb-1 text-[11px]">
                  <span className="font-folio-display font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink)]">
                    Cantrips
                  </span>
                  <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                    {displayedCantrips.length}/{sheet.spellcasting.cantripsLimit}
                  </span>
                </div>
                {displayedCantrips.length === 0 ? (
                  <p className="text-[11px] italic text-[var(--folio-ink-muted)]">
                    {readOnly ? 'No cantrips selected.' : 'Select cantrips in Edit Mode.'}
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--folio-rule)]">
                    {displayedCantrips.map((sp) => (
                      <ExpandableSpellRow
                        key={`${sp.className}-${sp.id}`}
                        spell={sp}
                        context={spellRowContext}
                        castMode="cantrip"
                        potentSpellcastingBonus={
                          potentBonusByClass.get(sp.className.toLowerCase()) ?? null
                        }
                      />
                    ))}
                  </ul>
                )}
              </div>
            )}

          {sheet.spellcasting.spellsLimit > 0 &&
            (!ritualsOnly || displayedSpells.length > 0) && (
              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between border-b border-[var(--folio-rule-strong)] pb-1 text-[11px]">
                  <span className="font-folio-display font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink)]">
                    Prepared / Known Spells
                  </span>
                  <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                    {displayedSpells.length}/{sheet.spellcasting.spellsLimit}
                  </span>
                </div>
                {displayedSpells.length === 0 ? (
                  <p className="text-[11px] italic text-[var(--folio-ink-muted)]">
                    {readOnly ? 'No prepared or known spells.' : 'Select spells in Edit Mode.'}
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--folio-rule)]">
                    {displayedSpells.map((sp) => (
                      <ExpandableSpellRow
                        key={`${sp.className}-${sp.id}`}
                        spell={sp}
                        context={spellRowContext}
                        castMode={sp.level === 0 ? 'cantrip' : 'standard'}
                        allowRitualCast={
                          casterRitualMap.get(sp.className) ??
                          Boolean(sheet.spellcasting.canRitualCast)
                        }
                        potentSpellcastingBonus={
                          potentBonusByClass.get(sp.className.toLowerCase()) ?? null
                        }
                        slotOptions={
                          sp.level > 0
                            ? castSlotOptionsByLevel[sp.level] ?? EMPTY_SLOT_OPTIONS
                            : EMPTY_SLOT_OPTIONS
                        }
                      />
                    ))}
                  </ul>
                )}
              </div>
            )}
        </div>
      )}

      {/* Warlock Mystic Arcanum (6th–9th level 1/Long Rest spells) */}
      {displayedArcanum.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-baseline justify-between border-b border-[var(--folio-rule-strong)] pb-1 text-[11px]">
            <span className="font-folio-display font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink)]">
              Mystic Arcanum (1/Long Rest Each)
            </span>
            <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
              {displayedArcanum.filter((a) => !a.expended).length}/
              {displayedArcanum.length} available
            </span>
          </div>
          <div className="divide-y divide-[var(--folio-rule)]">
            {displayedArcanum.map((arc) => (
              <div
                key={`arc-${arc.arcanumLevel}`}
                className="flex items-start justify-between gap-2 py-1.5 first:pt-0 last:pb-0"
              >
                <ul className="min-w-0 flex-1">
                  <ExpandableSpellRow
                    spell={arc}
                    context={spellRowContext}
                    badge={`Arcanum Lv ${arc.arcanumLevel}`}
                    castMode="arcanum"
                    arcanumExpended={arc.expended}
                  />
                </ul>
                {readOnly ? (
                  <span
                    className={`mt-0.5 inline-flex shrink-0 items-center rounded-[2px] border px-2 py-0.5 text-[10px] font-medium ${
                      arc.expended
                        ? 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink-faint)] line-through'
                        : 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] text-[var(--folio-ink)]'
                    }`}
                  >
                    {arc.expended ? 'Expended' : '1/LR Ready'}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onToggleMysticArcanum(arc.arcanumLevel)}
                    title={
                      arc.expended
                        ? 'Expended — click to restore'
                        : 'Available (1/Long Rest) — click to mark expended'
                    }
                    className={`mt-0.5 inline-flex shrink-0 items-center gap-1.5 rounded-[2px] border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                      arc.expended
                        ? 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink-faint)] line-through'
                        : 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)] hover:opacity-90'
                    }`}
                  >
                    {arc.expended ? 'Expended' : '1/LR Ready'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Wizard Spellbook (Unified Level-Up + Subclass + Copied · Toggle Prepared & Ritual Castable Unprepared) */}
      {sheet.spellcasting.wizardClassId &&
        (!ritualsOnly || displayedSpellbook.length > 0 || playCopySpellOpen) &&
        (() => {
          const wizMaxLv = sheet.spellcasting.wizardMaxSpellLevel ?? 1;
          const filteredOriginSpellbook = displayedSpellbook.filter((sp) => {
            if (spellbookOriginFilter === 'all') return true;
            if (spellbookOriginFilter === 'level-up') {
              return sp.origin === 'level-up' || sp.origin === 'subclass';
            }
            return sp.origin === 'copied';
          });
          const levelUpTabCount = displayedSpellbook.filter(
            (sp) => sp.origin === 'level-up' || sp.origin === 'subclass'
          ).length;
          const copiedTabCount = displayedSpellbook.filter(
            (sp) => sp.origin === 'copied'
          ).length;
          const savantSchool = sheet.spellcasting.wizardSavantSchool ?? null;
          const savantIs2024 = Boolean(sheet.spellcasting.wizardSavantIs2024);

          return (
            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--folio-rule-strong)] pb-1.5 text-[11px]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-folio-display font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink)]">
                    Wizard Spellbook{' '}
                    <span className="font-folio-mono font-normal normal-case tracking-normal text-[var(--folio-ink-muted)]">
                      (Prepared {sheet.spellcasting.wizardPreparedCount ?? 0}/
                      {sheet.spellcasting.wizardPreparedLimit ?? 0})
                    </span>
                  </span>

                  {/* Compact Origin Filter Pills */}
                  {displayedSpellbook.length > 0 && (
                    <div className="inline-flex items-center overflow-hidden rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[10px] print:hidden">
                      {(
                        [
                          { id: 'all', label: `All (${displayedSpellbook.length})` },
                          { id: 'level-up', label: `Level-Up (${levelUpTabCount})` },
                          { id: 'copied', label: `Copied (${copiedTabCount})` },
                        ] as const
                      ).map((tab, idx) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setSpellbookOriginFilter(tab.id)}
                          className={`px-1.5 py-0.5 font-medium transition-colors ${
                            idx > 0 ? 'border-l border-[var(--folio-rule)]' : ''
                          } ${
                            spellbookOriginFilter === tab.id
                              ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                              : 'text-[var(--folio-ink-muted)] hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                    {sheet.spellcasting.wizardLevelUpCount ?? 0}/
                    {sheet.spellcasting.wizardLevelUpCap ??
                      sheet.spellcasting.wizardSpellbookExpectedCount ??
                      6}{' '}
                    lv-up · {sheet.spellcasting.wizardCopiedSpellCount ?? 0} copied
                  </span>
                  {!readOnly && onAddCopiedSpell && wizardCopyableSpells && (
                    <button
                      type="button"
                      onClick={() => setPlayCopySpellOpen((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[10px] font-medium transition-colors print:hidden ${
                        playCopySpellOpen
                          ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                          : 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] text-[var(--folio-ink)] hover:bg-[var(--folio-paper-inset)]'
                      }`}
                    >
                      <Plus className="h-2.5 w-2.5" />
                      {playCopySpellOpen ? 'Done' : 'Copy Spell'}
                    </button>
                  )}
                </div>
              </div>

              {/* Inline Mid-Session Copy Spell Picker (Play Mode) */}
              {!readOnly && onAddCopiedSpell && wizardCopyableSpells && (
                <WizardSpellPicker
                  isOpen={playCopySpellOpen}
                  spells={wizardCopyableSpells}
                  maxSpellLevel={wizMaxLv}
                  ruleset={sheet.state.ruleset}
                  placeholder="Search Wizard spells to transcribe from scroll or book..."
                  actionLabel="Copy"
                  emptyMessage="No matching Wizard spells available to copy."
                  maxVisible={40}
                  containerClassName="mb-3 space-y-2 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] p-2.5"
                  inputClassName="folio-pencil-box w-full py-1.5 pl-8 pr-2.5 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)]"
                  listMaxHeightClass="max-h-40"
                  renderHeaderLeft={() => (
                    <span className="text-[10px] text-[var(--folio-ink-muted)]">
                      Transcribe a Wizard spell (Lv 1–{wizMaxLv}) into{' '}
                      <strong className="font-semibold text-[var(--folio-ink)]">
                        Copied Spells
                      </strong>
                    </span>
                  )}
                  headerRight={
                    <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                      50 gp &amp; 2 hrs/lv
                      {savantSchool && !savantIs2024 ? ` · ½ for ${savantSchool}` : ''}
                    </span>
                  }
                  onSelectSpell={(sp) => onAddCopiedSpell(sp.id)}
                />
              )}

              {filteredOriginSpellbook.length === 0 ? (
                <p className="text-[11px] italic text-[var(--folio-ink-muted)]">
                  {displayedSpellbook.length === 0
                    ? readOnly
                      ? 'No spells in spellbook.'
                      : 'Add Level-Up spells in Edit Mode or click "+ Copy Spell" above to transcribe a scroll.'
                    : spellbookOriginFilter === 'copied'
                      ? 'No copied spells yet. Click "+ Copy Spell" above to transcribe one.'
                      : 'No Level-Up spells match the current filter.'}
                </p>
              ) : (
                <div className="divide-y divide-[var(--folio-rule)]">
                  {filteredOriginSpellbook.map((sp) => {
                    const exceedsWizMax = sp.level > wizMaxLv;
                    const disablePrepare = !sp.prepared && exceedsWizMax;
                    const spellbookCastMode: SpellCastMode = sp.prepared
                      ? sp.level === 0
                        ? 'cantrip'
                        : 'standard'
                      : sp.ritual && !exceedsWizMax
                        ? 'ritual-only'
                        : 'none';

                    const sigRes = sp.signatureResourceId
                      ? resourceById.get(sp.signatureResourceId) ?? null
                      : null;
                    const originLabel: 'Level-Up' | 'Subclass' | 'Copied' =
                      sp.origin === 'copied'
                        ? 'Copied'
                        : sp.origin === 'subclass'
                          ? 'Subclass'
                          : 'Level-Up';

                    return (
                      <div
                        key={`wb-${sp.id}`}
                        className="flex items-start justify-between gap-2 py-1.5 first:pt-0 last:pb-0"
                      >
                        <ul className="min-w-0 flex-1">
                          <ExpandableSpellRow
                            spell={sp}
                            context={spellRowContext}
                            badge={
                              !sp.prepared && sp.ritual ? 'Ritual · Unprepared' : undefined
                            }
                            originTag={originLabel}
                            freeCastBadge={sp.freeCastBadge}
                            freeCastTooltip={sp.freeCastTooltip}
                            spellMasteryAtWill={Boolean(sp.spellMasteryAtWill)}
                            signatureResource={
                              sigRes
                                ? { id: sigRes.id, remaining: sigRes.remaining, max: sigRes.max }
                                : null
                            }
                            castMode={spellbookCastMode}
                            allowRitualCast={!exceedsWizMax}
                            slotOptions={
                              sp.prepared && sp.level > 0
                                ? castSlotOptionsByLevel[sp.level] ?? EMPTY_SLOT_OPTIONS
                                : EMPTY_SLOT_OPTIONS
                            }
                          />
                        </ul>
                        <div className="mt-0.5 flex shrink-0 items-center gap-1">
                          {sp.alwaysPreparedReason ? (
                            <span
                              title={`${sp.alwaysPreparedReason}: always prepared and does not count against your prepared spell limit`}
                              className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink)]"
                            >
                              Always Prepared
                            </span>
                          ) : readOnly ? (
                            <span
                              className={`rounded-[2px] border px-2 py-0.5 text-[10px] font-medium ${
                                sp.prepared
                                  ? 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)]'
                                  : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-faint)]'
                              }`}
                            >
                              {sp.prepared ? 'Prepared' : 'Spellbook'}
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={disablePrepare}
                              title={
                                disablePrepare
                                  ? `Exceeds Wizard max preparable spell level (Lv ${wizMaxLv})`
                                  : sp.prepared
                                    ? 'Click to unprepare'
                                    : 'Click to prepare'
                              }
                              onClick={() => onToggleWizardPrepared(sp.id)}
                              className={`rounded-[2px] border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                                sp.prepared
                                  ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                                  : disablePrepare
                                    ? 'cursor-not-allowed border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-faint)] opacity-50 print:hidden'
                                    : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)] print:hidden'
                              }`}
                            >
                              {sp.prepared ? 'Prepared' : 'Prepare'}
                            </button>
                          )}
                          {!readOnly && sp.origin === 'copied' && onRemoveCopiedSpell && (
                            <button
                              type="button"
                              onClick={() => onRemoveCopiedSpell(sp.id)}
                              title={`Remove ${sp.name} from Copied Spells`}
                              className="rounded-[2px] p-0.5 text-[var(--folio-ink-faint)] transition-colors hover:bg-[var(--folio-accent-soft)] hover:text-[var(--folio-accent)] print:hidden"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

      {/* Always-Prepared Class & Subclass Spells */}
      {displayedSubclassSpells.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-baseline justify-between border-b border-[var(--folio-rule-strong)] pb-1 text-[11px]">
            <span className="font-folio-display font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink)]">
              {displayedSubclassSpells.some((sp) => Boolean(sp.freeCastBadge))
                ? 'Always Prepared Spells'
                : 'Subclass Spells (Always Prepared)'}
            </span>
            <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
              {displayedSubclassSpells.length}
            </span>
          </div>
          <ul className="divide-y divide-[var(--folio-rule)]">
            {displayedSubclassSpells.map((sp) => {
              const sigRes = sp.signatureResourceId
                ? resourceById.get(sp.signatureResourceId) ?? null
                : null;
              return (
                <ExpandableSpellRow
                  key={`${sp.subclassName}-${sp.id}`}
                  spell={sp}
                  context={spellRowContext}
                  badge={sp.subclassName}
                  freeCastBadge={sp.freeCastBadge}
                  freeCastTooltip={sp.freeCastTooltip}
                  spellMasteryAtWill={Boolean(sp.spellMasteryAtWill)}
                  signatureResource={
                    sigRes
                      ? { id: sigRes.id, remaining: sigRes.remaining, max: sigRes.max }
                      : null
                  }
                  castMode={sp.level === 0 ? 'cantrip' : 'standard'}
                  allowRitualCast={
                    casterRitualMap.get(sp.className) ??
                    Boolean(sheet.spellcasting.canRitualCast)
                  }
                  slotOptions={
                    sp.level > 0
                      ? castSlotOptionsByLevel[sp.level] ?? EMPTY_SLOT_OPTIONS
                      : EMPTY_SLOT_OPTIONS
                  }
                />
              );
            })}
          </ul>
        </div>
      )}

      {/* 2014 Warlock Patron Expanded Spell List */}
      {displayedPatronSpells.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-baseline justify-between border-b border-[var(--folio-rule-strong)] pb-1 text-[11px]">
            <span className="font-folio-display font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink)]">
              Patron Expanded Spell List (Selectable in Spells Known)
            </span>
            <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
              {displayedPatronSpells.length}
            </span>
          </div>
          <ul className="divide-y divide-[var(--folio-rule)]">
            {displayedPatronSpells.map((sp) => (
              <ExpandableSpellRow
                key={`${sp.subclassName}-${sp.id}`}
                spell={sp}
                context={spellRowContext}
                badge={`${sp.subclassName} · Patron`}
                castMode="none"
              />
            ))}
          </ul>
        </div>
      )}

      {/* Innate Species & Invocation Spells */}
      {displayedInnateSpells.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-baseline justify-between border-b border-[var(--folio-rule-strong)] pb-1 text-[11px]">
            <span className="font-folio-display font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink)]">
              Innate &amp; Invocation Spells
            </span>
            <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
              {displayedInnateSpells.length}
            </span>
          </div>
          <ul className="divide-y divide-[var(--folio-rule)]">
            {displayedInnateSpells.map((sp) => (
              <ExpandableSpellRow
                key={`${sp.sourceLabel}-${sp.id}`}
                spell={sp}
                context={spellRowContext}
                badge={sp.sourceLabel}
                rightNote={sp.usage}
                castMode="innate"
                allowRitualCast={/ritual/i.test(sp.usage ?? '')}
                innateUsage={sp.usage}
                slotOptions={
                  sp.level > 0
                    ? castSlotOptionsByLevel[sp.level] ?? EMPTY_SLOT_OPTIONS
                    : EMPTY_SLOT_OPTIONS
                }
              />
            ))}
          </ul>
        </div>
      )}

      {/* Custom / Homebrew Spells */}
      {displayedCustomSpells.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-baseline justify-between border-b border-[var(--folio-rule-strong)] pb-1 text-[11px]">
            <span className="font-folio-display font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink)]">
              Custom / Homebrew Spells
            </span>
            <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
              {displayedCustomSpells.length}
            </span>
          </div>
          <ul className="divide-y divide-[var(--folio-rule)]">
            {displayedCustomSpells.map((sp) => (
              <ExpandableSpellRow
                key={`custom-spell-${sp.id}`}
                spell={sp}
                context={spellRowContext}
                badge={sp.alwaysPrepared ? 'Custom · Always Prepared' : 'Custom'}
                rightNote={sp.damageOrEffect}
                castMode={
                  sp.level === 0
                    ? 'cantrip'
                    : sheet.spellcasting.casters.length > 0
                      ? 'standard'
                      : 'innate'
                }
                allowRitualCast={Boolean(sp.ritual)}
                slotOptions={
                  sp.level > 0
                    ? castSlotOptionsByLevel[sp.level] ?? EMPTY_SLOT_OPTIONS
                    : EMPTY_SLOT_OPTIONS
                }
              />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
});
