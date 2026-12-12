import { memo, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Plus, Search, Sparkles, X } from 'lucide-react';
import type { CompendiumSpell } from '../../types/compendium';
import type { CharacterSheet, SubclassTrackerState } from '../../types/character';
import { ABILITY_SHORT, formatSigned } from '../../engine/constants';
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
import { filterAndRankBySearch } from '../../utils/search';
import type { CastSpellRequest } from '../../App';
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
  showEmptyStateWhenDisabled: boolean;
  wizardCopyableSpells?: CompendiumSpell[];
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
  showEmptyStateWhenDisabled,
  wizardCopyableSpells,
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
  const [playCopySearch, setPlayCopySearch] = useState('');
  const [playCopyLevelFilter, setPlayCopyLevelFilter] = useState<'all' | number>('all');

  const hasSpellcastingBlockers = sheet.spellcastingBlockedReasons.length > 0;

  useEffect(() => {
    setOverrideSpellRestriction(false);
  }, [sheet.state.id, hasSpellcastingBlockers]);

  const playCopyResults = useMemo(() => {
    if (!playCopySpellOpen || !wizardCopyableSpells) return [];
    const wizMaxLv = sheet.spellcasting.wizardMaxSpellLevel ?? 1;
    const effectiveLv =
      playCopyLevelFilter !== 'all' && playCopyLevelFilter > wizMaxLv
        ? 'all'
        : playCopyLevelFilter;
    return filterAndRankBySearch(
      wizardCopyableSpells.filter((sp) => effectiveLv === 'all' || sp.level === effectiveLv),
      playCopySearch,
      (sp) => sp.name,
      {
        getSecondary: (sp) => `${sp.school} ${sp.source}`,
        getBoost: (sp) => (sp.edition === sheet.state.ruleset ? 10 : 0),
      }
    );
  }, [
    playCopySpellOpen,
    wizardCopyableSpells,
    playCopyLevelFilter,
    playCopySearch,
    sheet.spellcasting.wizardMaxSpellLevel,
    sheet.state.ruleset,
  ]);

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
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-8 text-center">
        <Sparkles className="mx-auto h-5 w-5 text-zinc-600" />
        <p className="mt-2 text-xs font-medium text-zinc-300">No Spellcasting Unlocked</p>
        <p className="mt-1 text-[11px] text-zinc-500">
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

  const totalRitualCount = [
    ...sheet.spellcasting.selectedCantrips,
    ...sheet.spellcasting.selectedSpells,
    ...sheet.spellcasting.mysticArcanum,
    ...sheet.spellcasting.wizardSpellbook,
    ...sheet.spellcasting.subclassSpells,
    ...sheet.spellcasting.expandedPatronSpells,
    ...sheet.spellcasting.innateSpells,
  ].filter((s) => s.ritual).length;

  const hasAnyVisibleSpellsAfterFilter =
    displayedCantrips.length > 0 ||
    displayedSpells.length > 0 ||
    displayedArcanum.length > 0 ||
    displayedSpellbook.length > 0 ||
    displayedSubclassSpells.length > 0 ||
    displayedPatronSpells.length > 0 ||
    displayedInnateSpells.length > 0;

  return (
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
          {sheet.subclassMeta.landDruid && !readOnly && onPatchSubclassTrackers && (
            <select
              aria-label="Circle of the Land Terrain"
              value={sheet.subclassMeta.landDruid.terrain}
              onChange={(e) =>
                onPatchSubclassTrackers({ landDruidTerrain: e.target.value })
              }
              className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[10px] capitalize text-zinc-200 outline-none focus:border-zinc-500"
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
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setRitualsOnly((v) => !v)}
            aria-pressed={ritualsOnly}
            title="Filter spell list to Ritual spells for out-of-combat utility"
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium transition ${
              ritualsOnly
                ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
            }`}
          >
            <span>Rituals Only</span>
            <span className="font-mono opacity-75">({totalRitualCount})</span>
          </button>
          <span className="hidden text-[10px] text-zinc-500 sm:inline">
            Click any spell to view details
          </span>
        </div>
      </div>

      {/* Spellcasting Restriction Warning Banner (Non-Proficient Armor/Shield, Rage, Incapacitating Conditions) */}
      {hasSpellcastingBlockers && (
        <div
          role="alert"
          className={`mb-3 flex flex-wrap items-start justify-between gap-3 rounded-lg border px-3 py-2.5 text-xs transition ${
            overrideSpellRestriction
              ? 'border-zinc-700 bg-zinc-950/60 text-zinc-400'
              : 'border-zinc-400 bg-zinc-950 text-zinc-100'
          }`}
        >
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <AlertTriangle
              className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                overrideSpellRestriction ? 'text-zinc-500' : 'text-zinc-100'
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
                  <span className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.2 font-mono text-[9px] uppercase tracking-wider text-zinc-300">
                    DM Override
                  </span>
                )}
              </div>
              <ul className="space-y-0.5 text-[11px] text-zinc-300">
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
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded border border-zinc-800 bg-zinc-900/90 px-2 py-1 text-[10px] font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100"
            >
              <input
                type="checkbox"
                checked={overrideSpellRestriction}
                onChange={(e) => setOverrideSpellRestriction(e.target.checked)}
                className="h-3 w-3 accent-zinc-100"
              />
              <span>Override</span>
            </label>
          )}
        </div>
      )}

      {sheet.subclassMeta.orderDomain && (
        <div className="mb-3 rounded-md border border-zinc-800 bg-zinc-950/70 px-3 py-1.5 text-[11px] text-zinc-400">
          <strong className="font-medium text-zinc-200">Voice of Authority:</strong> Casting a
          leveled spell targeting an ally lets 1 targeted ally use their Reaction to make 1 weapon
          attack.
        </div>
      )}

      {sheet.subclassMeta.lunarSorcery && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-800 bg-zinc-950/70 px-3 py-1.5 text-[11px]">
          <div className="flex flex-wrap items-center gap-2 text-zinc-400">
            <strong className="font-medium text-zinc-200">Lunar Phase:</strong>
            <span>{sheet.subclassMeta.lunarSorcery.schools}</span>
          </div>
          <div className="inline-flex rounded border border-zinc-800 bg-zinc-900 p-0.5 text-[10px]">
            {(Object.keys(LUNAR_PHASES) as LunarPhaseKey[]).map((key) => (
              <button
                key={key}
                type="button"
                disabled={readOnly}
                onClick={() => onPatchSubclassTrackers?.({ lunarPhase: key })}
                className={`rounded px-2 py-0.5 font-medium transition ${
                  sheet.subclassMeta.lunarSorcery!.phase === key
                    ? 'bg-zinc-100 text-zinc-950'
                    : readOnly
                      ? 'cursor-default text-zinc-600'
                      : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {LUNAR_PHASES[key].label}
              </button>
            ))}
          </div>
        </div>
      )}

      {sheet.subclassMeta.scribesWizard && (
        <div className="mb-3 rounded-md border border-zinc-800 bg-zinc-950/70 px-3 py-1.5 text-[11px] text-zinc-400">
          <strong className="font-medium text-zinc-200">Awakened Spellbook:</strong> Swap a leveled
          Wizard spell&apos;s damage type to any damage type appearing in another spellbook spell
          of the same level.
        </div>
      )}

      {sheet.subclassMeta.graviturgyWizard?.hasGravityWell && (
        <div className="mb-3 rounded-md border border-zinc-800 bg-zinc-950/70 px-3 py-1.5 text-[11px] text-zinc-400">
          <strong className="font-medium text-zinc-200">Gravity Well:</strong> Whenever you cast a
          spell on a creature that hits, fails a save, or is willing, move it 5 ft to an unoccupied
          space.
        </div>
      )}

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
              {caster.spellAttackAdvantage && (
                <span
                  title={`Advantage on ${caster.className} spell attack rolls (${caster.spellAttackAdvantage})`}
                  className="rounded border border-zinc-400 bg-zinc-800 px-1 font-mono text-[9px] text-zinc-100"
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
        <div className="mb-3 flex flex-wrap items-stretch gap-2">
          {activeSpellSlotLevels.map((slot) => {
            const expended = Math.min(
              slot.count,
              sheet.state.expendedSpellSlots[slot.level] ?? 0
            );
            const remaining = slot.count - expended;
            return (
              <div
                key={slot.level}
                className="flex flex-col justify-between rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5"
              >
                <div className="mb-1 flex items-center justify-between gap-2 text-[10px]">
                  <span className="uppercase text-zinc-500">Lv {slot.level}</span>
                  <span className="font-mono text-zinc-400 tabular-nums">
                    {remaining}/{slot.count}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {Array.from({ length: slot.count }).map((_, i) => {
                    const isExpended = i < expended;
                    return (
                      <button
                        key={i}
                        type="button"
                        disabled={readOnly}
                        onClick={() => !readOnly && onToggleSpellSlot(slot.level, i)}
                        title={
                          readOnly
                            ? isExpended
                              ? `Lv ${slot.level} slot expended`
                              : `Lv ${slot.level} slot available`
                            : isExpended
                              ? `Lv ${slot.level} slot expended — click to restore`
                              : `Lv ${slot.level} slot available — click to expend`
                        }
                        className={`h-3.5 w-3.5 rounded-[3px] border transition ${
                          readOnly ? 'cursor-default' : ''
                        } ${
                          isExpended
                            ? 'border-zinc-700 bg-zinc-800/80'
                            : readOnly
                              ? 'border-zinc-300 bg-zinc-100'
                              : 'border-zinc-300 bg-zinc-100 hover:bg-white'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}

          {sheet.spellcasting.pactSlots && (
            <div className="flex flex-col justify-between rounded-md border border-zinc-700 bg-zinc-950 px-3 py-1.5">
              <div className="mb-1 flex items-center justify-between gap-3 text-[10px]">
                <span className="uppercase tracking-wider text-zinc-400">
                  Pact Magic (Lv {sheet.spellcasting.pactSlots.slotLevel})
                </span>
                <span className="font-mono text-zinc-300 tabular-nums">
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
                    <button
                      key={i}
                      type="button"
                      disabled={readOnly}
                      onClick={() => !readOnly && onTogglePactSlot(i)}
                      title={
                        readOnly
                          ? isExpended
                            ? 'Pact slot expended'
                            : 'Pact slot available'
                          : isExpended
                            ? 'Pact slot expended — click to restore'
                            : 'Pact slot available — click to expend'
                      }
                      className={`h-3.5 w-3.5 rounded-[3px] border transition ${
                        readOnly ? 'cursor-default' : ''
                      } ${
                        isExpended
                          ? 'border-zinc-700 bg-zinc-800/80'
                          : readOnly
                            ? 'border-zinc-200 bg-zinc-100'
                            : 'border-zinc-200 bg-zinc-100 hover:bg-white'
                      }`}
                    />
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {ritualsOnly && !hasAnyVisibleSpellsAfterFilter && (
        <div className="rounded-lg border border-dashed border-zinc-800 bg-zinc-950/60 p-5 text-center text-xs text-zinc-500">
          No ritual spells found in this character&apos;s current spell list.
        </div>
      )}

      {/* Expandable Cantrips & Prepared/Known Spells */}
      {(!ritualsOnly || displayedCantrips.length > 0 || displayedSpells.length > 0) && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {sheet.spellcasting.cantripsLimit > 0 &&
            (!ritualsOnly || displayedCantrips.length > 0) && (
              <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-3">
                <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-zinc-400">
                  <span>Cantrips</span>
                  <span className="font-mono text-zinc-500">
                    {displayedCantrips.length}/{sheet.spellcasting.cantripsLimit}
                  </span>
                </div>
                {displayedCantrips.length === 0 ? (
                  <p className="text-[11px] text-zinc-600">
                    {readOnly ? 'No cantrips selected.' : 'Select cantrips in Edit Mode.'}
                  </p>
                ) : (
                  <ul className="divide-y divide-zinc-800/50">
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
              <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-3">
                <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-zinc-400">
                  <span>Prepared / Known Spells</span>
                  <span className="font-mono text-zinc-500">
                    {displayedSpells.length}/{sheet.spellcasting.spellsLimit}
                  </span>
                </div>
                {displayedSpells.length === 0 ? (
                  <p className="text-[11px] text-zinc-600">
                    {readOnly ? 'No prepared or known spells.' : 'Select spells in Edit Mode.'}
                  </p>
                ) : (
                  <ul className="divide-y divide-zinc-800/50">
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
        <div className="mt-3 rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-3">
          <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-zinc-400">
            <span>Mystic Arcanum (1/Long Rest Each)</span>
            <span className="font-mono text-zinc-500">
              {displayedArcanum.filter((a) => !a.expended).length}/
              {displayedArcanum.length} available
            </span>
          </div>
          <div className="divide-y divide-zinc-800/50">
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
                    className={`mt-0.5 inline-flex shrink-0 items-center rounded border px-2 py-0.5 text-[10px] font-medium ${
                      arc.expended
                        ? 'border-zinc-800 bg-zinc-900 text-zinc-500 line-through'
                        : 'border-zinc-600 bg-zinc-900 text-zinc-200'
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
                    className={`mt-0.5 inline-flex shrink-0 items-center gap-1.5 rounded border px-2 py-0.5 text-[10px] font-medium transition ${
                      arc.expended
                        ? 'border-zinc-800 bg-zinc-900 text-zinc-500 line-through'
                        : 'border-zinc-300 bg-zinc-100 text-zinc-950 hover:bg-white'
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
          const effectivePlayCopyLv =
            playCopyLevelFilter !== 'all' && playCopyLevelFilter > wizMaxLv
              ? 'all'
              : playCopyLevelFilter;
          const savantSchool = sheet.spellcasting.wizardSavantSchool ?? null;
          const savantIs2024 = Boolean(sheet.spellcasting.wizardSavantIs2024);

          return (
            <div className="mt-3 rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-zinc-400">
                <div className="flex flex-wrap items-center gap-2">
                  <span>
                    Wizard Spellbook{' '}
                    <span className="font-normal text-zinc-500">
                      (Prepared {sheet.spellcasting.wizardPreparedCount ?? 0}/
                      {sheet.spellcasting.wizardPreparedLimit ?? 0})
                    </span>
                  </span>

                  {/* Compact Origin Filter Pills */}
                  {displayedSpellbook.length > 0 && (
                    <div className="inline-flex items-center rounded border border-zinc-800 bg-zinc-900/80 p-0.5 text-[10px]">
                      {(
                        [
                          { id: 'all', label: `All (${displayedSpellbook.length})` },
                          { id: 'level-up', label: `Level-Up (${levelUpTabCount})` },
                          { id: 'copied', label: `Copied (${copiedTabCount})` },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setSpellbookOriginFilter(tab.id)}
                          className={`rounded px-1.5 py-0.2 font-medium transition ${
                            spellbookOriginFilter === tab.id
                              ? 'bg-zinc-100 text-zinc-950'
                              : 'text-zinc-400 hover:text-zinc-100'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] text-zinc-500">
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
                      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium transition ${
                        playCopySpellOpen
                          ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                          : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-zinc-500 hover:text-white'
                      }`}
                    >
                      <Plus className="h-2.5 w-2.5" />
                      {playCopySpellOpen ? 'Done' : 'Copy Spell'}
                    </button>
                  )}
                </div>
              </div>

              {/* Inline Mid-Session Copy Spell Picker (Play Mode) */}
              {!readOnly && playCopySpellOpen && onAddCopiedSpell && wizardCopyableSpells && (
                <div className="mb-3 space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/50 p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-400">
                    <span>
                      Transcribe a Wizard spell (Lv 1–{wizMaxLv}) into{' '}
                      <strong className="font-medium text-zinc-200">Copied Spells</strong>
                    </span>
                    <span className="font-mono text-zinc-500">
                      50 gp &amp; 2 hrs/lv
                      {savantSchool && !savantIs2024 ? ` · ½ for ${savantSchool}` : ''}
                    </span>
                  </div>
                  {wizMaxLv > 1 && (
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        onClick={() => setPlayCopyLevelFilter('all')}
                        className={`rounded px-2 py-0.5 text-[10px] font-medium transition ${
                          effectivePlayCopyLv === 'all'
                            ? 'bg-zinc-100 text-zinc-950'
                            : 'bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        All
                      </button>
                      {Array.from({ length: wizMaxLv }, (_, i) => i + 1).map((lv) => (
                        <button
                          key={`play-copy-lv-${lv}`}
                          type="button"
                          onClick={() => setPlayCopyLevelFilter(lv)}
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium transition ${
                            effectivePlayCopyLv === lv
                              ? 'bg-zinc-100 text-zinc-950'
                              : 'bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          L{lv}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
                    <input
                      type="text"
                      value={playCopySearch}
                      onChange={(e) => setPlayCopySearch(e.target.value)}
                      placeholder="Search Wizard spells to transcribe from scroll or book..."
                      className="w-full rounded-md border border-zinc-800 bg-zinc-950 py-1.5 pl-8 pr-2.5 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                    />
                  </div>
                  <div className="max-h-40 divide-y divide-zinc-800/50 overflow-y-auto pr-1">
                    {playCopyResults.length === 0 ? (
                      <p className="py-3 text-center text-[11px] text-zinc-500">
                        No matching Wizard spells available to copy.
                      </p>
                    ) : (
                      playCopyResults.slice(0, 40).map((sp) => (
                        <div
                          key={`play-copy-${sp.id}`}
                          className="flex items-center justify-between gap-2 py-1.5 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-[10px] text-zinc-500">
                                L{sp.level}
                              </span>
                              <span className="truncate text-zinc-200">{sp.name}</span>
                              {sp.ritual && (
                                <span className="rounded border border-zinc-800 px-1 font-mono text-[9px] text-zinc-400">
                                  Ritual
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-zinc-500">
                              {sp.school} · {sp.castingTime}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onAddCopiedSpell(sp.id)}
                            className="inline-flex shrink-0 items-center gap-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-[10px] font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white"
                          >
                            <Plus className="h-3 w-3" />
                            Copy
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {filteredOriginSpellbook.length === 0 ? (
                <p className="text-[11px] text-zinc-600">
                  {displayedSpellbook.length === 0
                    ? readOnly
                      ? 'No spells in spellbook.'
                      : 'Add Level-Up spells in Edit Mode or click "+ Copy Spell" above to transcribe a scroll.'
                    : spellbookOriginFilter === 'copied'
                      ? 'No copied spells yet. Click "+ Copy Spell" above to transcribe one.'
                      : 'No Level-Up spells match the current filter.'}
                </p>
              ) : (
                <div className="divide-y divide-zinc-800/50">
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
                              className="rounded border border-zinc-600 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-200"
                            >
                              Always Prepared
                            </span>
                          ) : readOnly ? (
                            <span
                              className={`rounded border px-2 py-0.5 text-[10px] font-medium ${
                                sp.prepared
                                  ? 'border-zinc-500 bg-zinc-900 text-zinc-200'
                                  : 'border-zinc-800/80 bg-zinc-950 text-zinc-500'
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
                              className={`rounded border px-2 py-0.5 text-[10px] font-medium transition ${
                                sp.prepared
                                  ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                                  : disablePrepare
                                    ? 'cursor-not-allowed border-zinc-900 bg-zinc-950 text-zinc-600'
                                    : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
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
                              className="rounded p-0.5 text-zinc-600 transition hover:bg-zinc-800 hover:text-zinc-200"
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
        <div className="mt-3 rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-3">
          <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-zinc-400">
            <span>
              {displayedSubclassSpells.some((sp) => Boolean(sp.freeCastBadge))
                ? 'Always Prepared Spells'
                : 'Subclass Spells (Always Prepared)'}
            </span>
            <span className="font-mono text-zinc-500">{displayedSubclassSpells.length}</span>
          </div>
          <ul className="divide-y divide-zinc-800/50">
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
        <div className="mt-3 rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-3">
          <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-zinc-400">
            <span>Patron Expanded Spell List (Selectable in Spells Known)</span>
            <span className="font-mono text-zinc-500">{displayedPatronSpells.length}</span>
          </div>
          <ul className="divide-y divide-zinc-800/50">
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
        <div className="mt-3 rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-3">
          <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-zinc-400">
            <span>Innate &amp; Invocation Spells</span>
            <span className="font-mono text-zinc-500">{displayedInnateSpells.length}</span>
          </div>
          <ul className="divide-y divide-zinc-800/50">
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
    </div>
  );
});
