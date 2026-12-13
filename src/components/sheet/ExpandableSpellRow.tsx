import { memo, useState } from 'react';
import { BookOpen, ChevronDown, ChevronRight, Sparkles, Wand2, X } from 'lucide-react';
import type {
  CharacterCompanion,
  CharacterSheet,
  ComputedCantripBonus,
  ComputedSpellEntry,
} from '../../types/character';
import { isFindFamiliarSpellName } from '../../rules/companions';
import { FindFamiliarSpellPanel } from './FindFamiliarSpellPanel';
import {
  computeCantripScaling,
  computeSpellUpcastSummary,
  getDefaultCastSlotOption,
  type SpellSlotCastOption,
} from '../../engine/spellCasting';
import {
  isAlchemicalSavantSpell,
  isEvocationDamageSpell,
  isHealingSpell,
  isRadiantOrFireSpell,
} from '../../engine/subclassMechanics';
import type { CastSpellRequest } from '../../App';

export type SpellCastMode = 'standard' | 'cantrip' | 'innate' | 'ritual-only' | 'arcanum' | 'none';

/**
 * Shared memoized spell-row context passed across all 7 ExpandableSpellRow call sites
 * so subclass damage/healing bonuses and callbacks aren't repeated 12–14 times per list.
 */
export interface SpellRowContext {
  concentratingSpell: string | null;
  onToggleConcentration?: (spellName: string) => void;
  onCastSpell?: (req: CastSpellRequest) => void;
  onToggleSignatureResource?: (resourceId: string, expended: number) => void;
  showCastButton: boolean;
  allowRitualCast: boolean;
  readOnly: boolean;
  castBlockedReason?: string;
  discipleOfLife: boolean;
  graveMaxHeal: boolean;
  deathReaper: boolean;
  alchemicalSavantBonus: number | null;
  arcaneFirearmActive: boolean;
  radiantSoulBonus: number | null;
  empoweredEvocationBonus: number | null;
  characterLevel: number;
  familiarContext?: {
    sheet: CharacterSheet;
    familiarCompanion: CharacterCompanion | null;
    hasPactOfTheChain: boolean;
    campaignAllowedSources?: string[] | null;
    onUpdateCompanions?: (
      updater: (prev: CharacterCompanion[]) => CharacterCompanion[]
    ) => void;
  };
}

interface ExpandableSpellRowProps {
  spell: ComputedSpellEntry;
  context: SpellRowContext;
  badge?: string;
  originTag?: 'Level-Up' | 'Subclass' | 'Copied';
  freeCastBadge?: string;
  freeCastTooltip?: string;
  spellMasteryAtWill?: boolean;
  signatureResource?: { id: string; remaining: number; max: number } | null;
  rightNote?: string;
  castMode?: SpellCastMode;
  allowRitualCast?: boolean;
  arcanumExpended?: boolean;
  innateUsage?: string;
  potentSpellcastingBonus?: ComputedCantripBonus | null;
  slotOptions?: SpellSlotCastOption[];
}

export const ExpandableSpellRow = memo(function ExpandableSpellRow({
  spell,
  context,
  badge,
  originTag,
  freeCastBadge,
  freeCastTooltip,
  spellMasteryAtWill = false,
  signatureResource = null,
  rightNote,
  castMode = 'standard',
  allowRitualCast: allowRitualCastOverride,
  arcanumExpended = false,
  innateUsage,
  potentSpellcastingBonus = null,
  slotOptions = [],
}: ExpandableSpellRowProps) {
  const {
    concentratingSpell,
    onToggleConcentration,
    onCastSpell,
    onToggleSignatureResource,
    showCastButton,
    allowRitualCast,
    readOnly,
    castBlockedReason,
    discipleOfLife,
    graveMaxHeal,
    deathReaper,
    alchemicalSavantBonus,
    arcaneFirearmActive,
    radiantSoulBonus,
    empoweredEvocationBonus,
    characterLevel,
    familiarContext,
  } = context;

  const [open, setOpen] = useState(false);
  const [castOpen, setCastOpen] = useState(false);
  const [familiarPanelMode, setFamiliarPanelMode] = useState<
    null | 'summary' | 'picker' | 'statblock'
  >(null);
  const isFindFamiliarRow = Boolean(familiarContext && isFindFamiliarSpellName(spell.name));
  const activeFamiliar = isFindFamiliarRow ? familiarContext?.familiarCompanion ?? null : null;
  const [selectedChoiceKey, setSelectedChoiceKey] = useState<string>('');

  const isCastBlocked = Boolean(castBlockedReason);
  const hasDetails = Boolean(
    spell.description || spell.range || spell.components || spell.duration
  );
  const isConcentratingHere =
    Boolean(spell.concentration) &&
    Boolean(concentratingSpell) &&
    concentratingSpell!.toLowerCase() === spell.name.toLowerCase();
  const activeOtherConcentration =
    Boolean(spell.concentration) &&
    Boolean(concentratingSpell) &&
    concentratingSpell!.toLowerCase() !== spell.name.toLowerCase()
      ? concentratingSpell!
      : null;

  const canRenderCast = showCastButton && castMode !== 'none';
  const effectiveAllowRitualCast = allowRitualCastOverride ?? allowRitualCast;
  const canRitualHere = effectiveAllowRitualCast && Boolean(spell.ritual);
  const isArcanumDisabled = castMode === 'arcanum' && arcanumExpended;
  const cantripFormula = spell.level === 0 ? computeCantripScaling(spell, characterLevel) : null;

  const hasSignatureFreeCast = Boolean(signatureResource && signatureResource.remaining > 0);
  const hasFreeOption = castMode === 'innate' || spellMasteryAtWill || hasSignatureFreeCast;

  const pickInitialChoiceKey = (): string => {
    if (hasFreeOption) return 'free';
    const def = getDefaultCastSlotOption(slotOptions);
    if (def) return `${def.kind}:${def.slotLevel}`;
    return '';
  };

  const handlePrimaryCastClick = () => {
    if (readOnly || !onCastSpell || isArcanumDisabled || isCastBlocked) return;

    if (castMode === 'cantrip' || (castMode === 'innate' && spell.level === 0)) {
      if (activeOtherConcentration) {
        setCastOpen((v) => !v);
        return;
      }
      onCastSpell({
        spell,
        mode: castMode === 'innate' ? 'free' : 'cantrip',
        usageLabel: castMode === 'innate' ? innateUsage : undefined,
        scaledFormula: cantripFormula,
      });
      return;
    }

    if (castMode === 'ritual-only') {
      if (activeOtherConcentration) {
        setCastOpen((v) => !v);
        return;
      }
      onCastSpell({ spell, mode: 'ritual' });
      return;
    }

    if (castMode === 'arcanum') {
      if (activeOtherConcentration) {
        setCastOpen((v) => !v);
        return;
      }
      const summary = computeSpellUpcastSummary(spell, spell.level);
      onCastSpell({
        spell,
        mode: 'arcanum',
        slotLevel: spell.level,
        scaledFormula: summary.scaledFormula,
      });
      return;
    }

    if (castMode === 'innate' && slotOptions.length === 0 && !canRitualHere) {
      if (activeOtherConcentration) {
        setCastOpen((v) => !v);
        return;
      }
      const summary = computeSpellUpcastSummary(spell, spell.level);
      onCastSpell({
        spell,
        mode: 'free',
        usageLabel: innateUsage,
        scaledFormula: summary.scaledFormula,
      });
      return;
    }

    setCastOpen((prev) => {
      const next = !prev;
      if (next) {
        setSelectedChoiceKey(pickInitialChoiceKey());
      }
      return next;
    });
  };

  const handleRitualCast = () => {
    if (readOnly || !onCastSpell || isCastBlocked) return;
    onCastSpell({ spell, mode: 'ritual' });
    setCastOpen(false);
  };

  const selectedSlotOption: SpellSlotCastOption | null = (() => {
    if (!selectedChoiceKey || selectedChoiceKey === 'free') return null;
    const found = slotOptions.find(
      (o) => `${o.kind}:${o.slotLevel}` === selectedChoiceKey && o.remaining > 0
    );
    if (found) return found;
    return getDefaultCastSlotOption(slotOptions);
  })();

  const isFreeChoiceSelected = hasFreeOption && selectedChoiceKey === 'free';
  const previewCastLevel = isFreeChoiceSelected
    ? spell.level
    : selectedSlotOption?.slotLevel ?? spell.level;
  const upcastSummary =
    castOpen && spell.level > 0
      ? computeSpellUpcastSummary(spell, previewCastLevel, {
          discipleOfLife,
          alchemicalSavantBonus,
          arcaneFirearmActive,
          radiantSoulBonus,
          empoweredEvocationBonus,
        })
      : null;

  const showDiscipleBadge = discipleOfLife && isHealingSpell(spell);
  const showGraveMaxBadge = graveMaxHeal && isHealingSpell(spell);
  const showDeathTwinBadge =
    deathReaper &&
    spell.level === 0 &&
    Boolean(spell.school && spell.school.toLowerCase() === 'necromancy');
  const showSavantBadge =
    Boolean(alchemicalSavantBonus && alchemicalSavantBonus > 0) &&
    isAlchemicalSavantSpell(spell);
  const showFirearmBadge =
    arcaneFirearmActive && Boolean(spell.description && /\bdamage\b/i.test(spell.description));
  const showRadiantSoulBadge =
    Boolean(radiantSoulBonus && radiantSoulBonus > 0) && isRadiantOrFireSpell(spell);
  const showEmpoweredEvocBadge =
    Boolean(empoweredEvocationBonus && empoweredEvocationBonus > 0) &&
    isEvocationDamageSpell(spell);

  const isSimpleConfirmDrawer =
    castMode === 'cantrip' ||
    castMode === 'ritual-only' ||
    castMode === 'arcanum' ||
    (castMode === 'innate' && spell.level === 0) ||
    (castMode === 'innate' && slotOptions.length === 0 && !canRitualHere);

  const handleConfirmCast = () => {
    if (readOnly || !onCastSpell || isCastBlocked) return;

    if (castMode === 'cantrip' || (castMode === 'innate' && spell.level === 0)) {
      onCastSpell({
        spell,
        mode: castMode === 'innate' ? 'free' : 'cantrip',
        usageLabel: castMode === 'innate' ? innateUsage : undefined,
        scaledFormula: cantripFormula,
      });
      setCastOpen(false);
      return;
    }

    if (castMode === 'ritual-only') {
      onCastSpell({ spell, mode: 'ritual' });
      setCastOpen(false);
      return;
    }

    if (castMode === 'arcanum') {
      const summary = computeSpellUpcastSummary(spell, spell.level);
      onCastSpell({
        spell,
        mode: 'arcanum',
        slotLevel: spell.level,
        scaledFormula: summary.scaledFormula,
      });
      setCastOpen(false);
      return;
    }

    if (isFreeChoiceSelected || (castMode === 'innate' && slotOptions.length === 0)) {
      if (hasSignatureFreeCast && signatureResource && onToggleSignatureResource) {
        onToggleSignatureResource(signatureResource.id, 1);
      }
      onCastSpell({
        spell,
        mode: 'free',
        usageLabel: spellMasteryAtWill
          ? `Spell Mastery · Lv ${spell.level} At-Will`
          : hasSignatureFreeCast
            ? 'Signature Spell · 1/SR'
            : innateUsage,
        scaledFormula: upcastSummary?.scaledFormula ?? null,
      });
      setCastOpen(false);
      return;
    }

    if (!selectedSlotOption || selectedSlotOption.remaining <= 0) return;

    onCastSpell({
      spell,
      mode: selectedSlotOption.kind === 'pact' ? 'pact' : 'slot',
      slotLevel: selectedSlotOption.slotLevel,
      scaledFormula: upcastSummary?.scaledFormula ?? null,
    });
    setCastOpen(false);
  };

  return (
    <li className="py-1.5 first:pt-0 last:pb-0">
      <div className="flex items-center justify-between gap-2 text-xs">
        <button
          type="button"
          onClick={() => hasDetails && setOpen((v) => !v)}
          className={`flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2 text-left ${
            hasDetails ? 'cursor-pointer hover:text-zinc-50' : 'cursor-default'
          }`}
        >
          <div className="flex min-w-0 items-center gap-1.5">
            {hasDetails ? (
              open ? (
                <ChevronDown className="h-3 w-3 shrink-0 text-zinc-500" />
              ) : (
                <ChevronRight className="h-3 w-3 shrink-0 text-zinc-500" />
              )
            ) : (
              <span className="w-3 shrink-0" />
            )}
            <span className="font-mono text-[10px] text-zinc-500">
              {spell.level === 0 ? 'C' : `L${spell.level}`}
            </span>
            <span className="truncate font-medium text-zinc-200">{spell.name}</span>
            {badge && (
              <span className="rounded border border-zinc-800 bg-zinc-900 px-1.5 text-[10px] text-zinc-400">
                {badge}
              </span>
            )}
            {originTag && (
              <span
                title={
                  originTag === 'Copied'
                    ? 'Copied from a scroll or found spellbook'
                    : originTag === 'Subclass'
                      ? 'Subclass-granted free spellbook spell'
                      : 'Learned via Wizard level-up'
                }
                className={`rounded border px-1 font-mono text-[9px] ${
                  originTag === 'Copied'
                    ? 'border-zinc-700 bg-zinc-900/90 text-zinc-300'
                    : originTag === 'Subclass'
                      ? 'border-zinc-700 bg-zinc-950 text-zinc-300'
                      : 'border-zinc-800/90 bg-zinc-950 text-zinc-500'
                }`}
              >
                {originTag}
              </span>
            )}
            {freeCastBadge && (
              <span
                title={freeCastTooltip ?? 'Free casts (does not expend a spell slot)'}
                className="rounded border border-zinc-600 bg-zinc-900 px-1.5 font-mono text-[9px] font-medium text-zinc-100"
              >
                {freeCastBadge}
              </span>
            )}
            {showDiscipleBadge && (
              <span
                title={`Disciple of Life: +${2 + spell.level} extra HP (or +2 + slot level when upcast)`}
                className="rounded border border-zinc-700 bg-zinc-900 px-1.5 font-mono text-[9px] text-zinc-200"
              >
                +{2 + spell.level} Life
              </span>
            )}
            {showGraveMaxBadge && (
              <span
                title="Circle of Mortality: restore maximum possible dice HP to creatures at 0 HP"
                className="rounded border border-zinc-700 bg-zinc-900 px-1.5 font-mono text-[9px] text-zinc-200"
              >
                Max @ 0 HP
              </span>
            )}
            {showDeathTwinBadge && (
              <span
                title="Reaper: Necromancy cantrip can target two creatures within 5 ft of each other"
                className="rounded border border-zinc-700 bg-zinc-900 px-1.5 font-mono text-[9px] text-zinc-200"
              >
                Twin 5 ft
              </span>
            )}
            {showSavantBadge && (
              <span
                title={`Alchemical Savant: +${alchemicalSavantBonus} (INT mod) to Acid/Fire/Necrotic/Poison damage or healing`}
                className="rounded border border-zinc-700 bg-zinc-900 px-1.5 font-mono text-[9px] text-zinc-200"
              >
                +{alchemicalSavantBonus} Savant
              </span>
            )}
            {showFirearmBadge && (
              <span
                title="Arcane Firearm: +1d8 bonus damage to one spell damage roll"
                className="rounded border border-zinc-700 bg-zinc-900 px-1.5 font-mono text-[9px] text-zinc-200"
              >
                +1d8 Firearm
              </span>
            )}
            {showRadiantSoulBadge && (
              <span
                title={`Radiant Soul: +${radiantSoulBonus} (CHA mod) to one Radiant or Fire damage roll`}
                className="rounded border border-zinc-700 bg-zinc-900 px-1.5 font-mono text-[9px] text-zinc-200"
              >
                +{radiantSoulBonus} Radiant
              </span>
            )}
            {showEmpoweredEvocBadge && (
              <span
                title={`Empowered Evocation: +${empoweredEvocationBonus} (INT mod) to one Evocation damage roll`}
                className="rounded border border-zinc-700 bg-zinc-900 px-1.5 font-mono text-[9px] text-zinc-200"
              >
                +{empoweredEvocationBonus} Evoc.
              </span>
            )}
            {spell.level === 0 &&
              potentSpellcastingBonus &&
              (Boolean(cantripFormula) || /\bdamage\b/i.test(spell.description ?? '')) && (
                <>
                  {potentSpellcastingBonus.damageBonus > 0 && (
                    <span
                      title={`${potentSpellcastingBonus.label}: +${potentSpellcastingBonus.damageBonus} (WIS mod) to ${potentSpellcastingBonus.className} cantrip damage`}
                      className="rounded border border-zinc-700 bg-zinc-900 px-1.5 font-mono text-[9px] text-zinc-100"
                    >
                      {cantripFormula
                        ? `${cantripFormula} + ${potentSpellcastingBonus.damageBonus}`
                        : `+${potentSpellcastingBonus.damageBonus} WIS`}
                    </span>
                  )}
                  {potentSpellcastingBonus.extraNote && (
                    <span
                      title={potentSpellcastingBonus.label}
                      className="rounded border border-zinc-800 bg-zinc-950 px-1.5 font-mono text-[9px] text-zinc-300"
                    >
                      {potentSpellcastingBonus.extraNote}
                    </span>
                  )}
                </>
              )}
            {spell.concentration && (
              <span className="font-mono text-[9px] text-zinc-500" title="Concentration">
                C
              </span>
            )}
            {spell.ritual && (
              <span className="font-mono text-[9px] text-zinc-500" title="Ritual">
                R
              </span>
            )}
            {isFindFamiliarRow && activeFamiliar && (
              <span
                title={`Active Familiar: ${activeFamiliar.name} (${activeFamiliar.creatureType ?? 'Fey'})`}
                className="rounded border border-zinc-700 bg-zinc-900 px-1.5 font-mono text-[9px] text-zinc-200"
              >
                {activeFamiliar.name} · {activeFamiliar.creatureType ?? 'Fey'} ·{' '}
                {activeFamiliar.active
                  ? `${activeFamiliar.currentHp}/${activeFamiliar.maxHp} HP`
                  : 'Pocket Dim.'}
              </span>
            )}
          </div>
          <span className="shrink-0 font-mono text-[10px] text-zinc-500">
            {rightNote ?? spell.castingTime ?? ''}
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          {isFindFamiliarRow && (
            <>
              {activeFamiliar ? (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setFamiliarPanelMode((prev) => (prev === 'summary' ? null : 'summary'))
                    }
                    title="Manage familiar form, HP, creature type & pocket dimension"
                    className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium transition print:hidden ${
                      familiarPanelMode === 'summary' || familiarPanelMode === 'picker'
                        ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-zinc-500 hover:text-white'
                    }`}
                  >
                    <Sparkles className="h-2.5 w-2.5" />
                    <span>Familiar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setFamiliarPanelMode((prev) => (prev === 'statblock' ? null : 'statblock'))
                    }
                    title={`View full stat block for ${activeFamiliar.name}`}
                    className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium transition print:hidden ${
                      familiarPanelMode === 'statblock'
                        ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600 hover:text-zinc-100'
                    }`}
                  >
                    <BookOpen className="h-2.5 w-2.5" />
                    <span className="hidden sm:inline">Stat Block</span>
                  </button>
                </>
              ) : (
                !readOnly &&
                familiarContext?.onUpdateCompanions && (
                  <button
                    type="button"
                    onClick={() =>
                      setFamiliarPanelMode((prev) => (prev === 'picker' ? null : 'picker'))
                    }
                    title="Choose your Find Familiar form & creature type"
                    className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium transition print:hidden ${
                      familiarPanelMode === 'picker'
                        ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                        : 'border-zinc-600 bg-zinc-900 text-zinc-100 hover:border-zinc-400 hover:bg-zinc-800'
                    }`}
                  >
                    <Sparkles className="h-2.5 w-2.5" />
                    <span>Choose Familiar</span>
                  </button>
                )
              )}
            </>
          )}
          {signatureResource && (
            <button
              type="button"
              disabled={readOnly || !onToggleSignatureResource}
              onClick={() =>
                !readOnly &&
                onToggleSignatureResource &&
                onToggleSignatureResource(
                  signatureResource.id,
                  signatureResource.remaining > 0 ? 1 : 0
                )
              }
              title={
                readOnly
                  ? signatureResource.remaining > 0
                    ? 'Signature free cast available (1/SR)'
                    : 'Signature free cast expended'
                  : signatureResource.remaining > 0
                    ? 'Signature Spell free 3rd-level cast available (1/SR) — click to mark expended'
                    : 'Signature Spell free cast expended — click to restore'
              }
              className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[9px] font-medium transition ${
                readOnly ? 'cursor-default' : ''
              } ${
                signatureResource.remaining > 0
                  ? 'border-zinc-300 bg-zinc-100 text-zinc-950 hover:bg-white'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-500 line-through hover:border-zinc-600 hover:text-zinc-300'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-[2px] border ${
                  signatureResource.remaining > 0
                    ? 'border-zinc-950 bg-zinc-950'
                    : 'border-zinc-600 bg-transparent'
                }`}
              />
              <span>{signatureResource.remaining > 0 ? '1/SR' : 'Used'}</span>
            </button>
          )}

          {canRenderCast && (
            <button
              type="button"
              disabled={readOnly || isArcanumDisabled || isCastBlocked}
              onClick={handlePrimaryCastClick}
              title={
                readOnly
                  ? 'View only'
                  : isCastBlocked
                    ? castBlockedReason
                    : isArcanumDisabled
                      ? 'Mystic Arcanum already expended'
                      : castMode === 'ritual-only'
                        ? `Cast ${spell.name} as a Ritual (no slot)`
                        : `Cast ${spell.name}`
              }
              className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium transition ${
                readOnly || isArcanumDisabled || isCastBlocked
                  ? 'cursor-not-allowed border-zinc-800/80 bg-zinc-950 text-zinc-600 opacity-50'
                  : castOpen
                    ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-zinc-400 hover:bg-zinc-800 hover:text-zinc-50'
              }`}
            >
              <Wand2 className="h-2.5 w-2.5" />
              <span>{castMode === 'ritual-only' ? 'Ritual' : 'Cast'}</span>
            </button>
          )}

          {spell.concentration &&
            (readOnly ? (
              isConcentratingHere ? (
                <span className="shrink-0 rounded border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-950">
                  Concentrating
                </span>
              ) : null
            ) : (
              onToggleConcentration && (
                <button
                  type="button"
                  disabled={isCastBlocked}
                  onClick={() => !isCastBlocked && onToggleConcentration(spell.name)}
                  title={
                    isCastBlocked
                      ? castBlockedReason
                      : isConcentratingHere
                        ? `Concentrating on ${spell.name} — click to drop`
                        : `Start concentrating on ${spell.name}`
                  }
                  className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium transition ${
                    isCastBlocked
                      ? 'cursor-not-allowed border-zinc-800/80 bg-zinc-950 text-zinc-600 opacity-50'
                      : isConcentratingHere
                        ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                  }`}
                >
                  {isConcentratingHere ? 'Concentrating' : 'Concentrate'}
                </button>
              )
            ))}
        </div>
      </div>

      {/* Inline Cast & Upcast Slot Picker Drawer */}
      {!readOnly && !isCastBlocked && castOpen && onCastSpell && (
        <div className="mt-1.5 space-y-2 rounded-md border border-zinc-700/90 bg-zinc-950/95 p-2.5 text-[11px]">
          {isSimpleConfirmDrawer ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="font-medium text-zinc-100">
                  Cast {spell.name}
                  {castMode === 'ritual-only'
                    ? ' (Ritual · No Slot)'
                    : cantripFormula
                      ? ` — ${cantripFormula}`
                      : ''}
                </div>
                {activeOtherConcentration && (
                  <p className="text-[10px] text-zinc-400">
                    Replaces active concentration on{' '}
                    <span className="font-medium text-zinc-200">{activeOtherConcentration}</span>.
                  </p>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleConfirmCast}
                  className="rounded bg-zinc-100 px-2.5 py-1 text-[10px] font-semibold text-zinc-950 transition hover:bg-white"
                >
                  Confirm Cast
                </button>
                <button
                  type="button"
                  onClick={() => setCastOpen(false)}
                  className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[10px] text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-200"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-400">
                  Select Slot Level
                </span>
                <button
                  type="button"
                  onClick={() => setCastOpen(false)}
                  aria-label="Close cast options"
                  className="text-zinc-500 hover:text-zinc-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Slot Pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                {hasFreeOption && (
                  <button
                    type="button"
                    onClick={() => setSelectedChoiceKey('free')}
                    className={`rounded border px-2 py-1 font-mono text-[10px] font-medium transition ${
                      isFreeChoiceSelected
                        ? 'border-zinc-100 bg-zinc-100 text-zinc-950'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-zinc-500'
                    }`}
                  >
                    {spellMasteryAtWill
                      ? `At-Will (Lv ${spell.level} · No Slot)`
                      : hasSignatureFreeCast
                        ? 'Free Cast (Signature · 1/SR)'
                        : `Free Cast${innateUsage ? ` (${innateUsage})` : ''}`}
                  </button>
                )}

                {slotOptions.map((opt) => {
                  const key = `${opt.kind}:${opt.slotLevel}`;
                  const depleted = opt.remaining <= 0;
                  const isSelected =
                    !isFreeChoiceSelected &&
                    selectedSlotOption !== null &&
                    selectedSlotOption.kind === opt.kind &&
                    selectedSlotOption.slotLevel === opt.slotLevel;
                  const isUpcastOpt = opt.slotLevel > spell.level;

                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={depleted}
                      onClick={() => setSelectedChoiceKey(key)}
                      title={
                        depleted
                          ? `${opt.label}: 0/${opt.total} remaining`
                          : `Expend 1 ${opt.label} slot (${opt.remaining}/${opt.total} remaining)`
                      }
                      className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 font-mono text-[10px] transition ${
                        depleted
                          ? 'cursor-not-allowed border-zinc-900 bg-zinc-950 text-zinc-600 line-through opacity-50'
                          : isSelected
                            ? 'border-zinc-100 bg-zinc-100 font-semibold text-zinc-950'
                            : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-zinc-500 hover:text-zinc-50'
                      }`}
                    >
                      <span>{opt.label}</span>
                      <span className={isSelected ? 'text-zinc-700' : 'text-zinc-500'}>
                        {opt.remaining}/{opt.total}
                      </span>
                      {isUpcastOpt && !depleted && (
                        <span
                          className={`text-[9px] ${
                            isSelected ? 'text-zinc-700' : 'text-zinc-400'
                          }`}
                        >
                          ↑
                        </span>
                      )}
                    </button>
                  );
                })}

                {slotOptions.length === 0 && castMode !== 'innate' && (
                  <span className="text-[10px] text-zinc-500">
                    No spell slots of level {spell.level} or higher on this character.
                  </span>
                )}
              </div>

              {/* Upcast Scaling Preview */}
              {upcastSummary && (isFreeChoiceSelected || selectedSlotOption) && (
                <div className="rounded border border-zinc-800/90 bg-zinc-900/60 px-2.5 py-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="font-semibold text-zinc-100">
                      {spell.name} (
                      {isFreeChoiceSelected
                        ? `Lv ${spell.level} Free`
                        : selectedSlotOption?.kind === 'pact'
                          ? `Pact Lv ${upcastSummary.castLevel}`
                          : `Lv ${upcastSummary.castLevel}`}
                      )
                    </span>
                    {upcastSummary.scaledFormula && (
                      <span className="font-mono font-semibold text-zinc-50">
                        — {upcastSummary.scaledFormula}
                      </span>
                    )}
                    {upcastSummary.isUpcast && upcastSummary.deltaNote && (
                      <span className="rounded border border-zinc-600 bg-zinc-950 px-1.5 py-0.2 font-mono text-[9px] text-zinc-200">
                        {upcastSummary.deltaNote}
                      </span>
                    )}
                  </div>
                  {upcastSummary.isUpcast && upcastSummary.higherLevelText && (
                    <p className="mt-1 text-[10px] leading-relaxed text-zinc-400">
                      {upcastSummary.higherLevelText}
                    </p>
                  )}
                  {upcastSummary.isUpcast && !upcastSummary.higherLevelText && (
                    <p className="mt-0.5 text-[10px] text-zinc-500">
                      No additional higher-level scaling listed for this spell.
                    </p>
                  )}
                </div>
              )}

              {!isFreeChoiceSelected && !selectedSlotOption && slotOptions.length > 0 && (
                <p className="text-[10px] text-zinc-400">
                  All eligible spell slots (Lv {spell.level}+) are expended.
                </p>
              )}

              {/* Concentration Notice */}
              {spell.concentration && (
                <div
                  className={`rounded border px-2 py-1 text-[10px] ${
                    activeOtherConcentration
                      ? 'border-zinc-600 bg-zinc-900 text-zinc-200'
                      : 'border-zinc-800/80 bg-zinc-900/40 text-zinc-400'
                  }`}
                >
                  {activeOtherConcentration ? (
                    <>
                      Replaces active concentration on{' '}
                      <strong className="font-semibold text-zinc-100">
                        {activeOtherConcentration}
                      </strong>
                      .
                    </>
                  ) : (
                    'Requires Concentration — starts automatically on cast.'
                  )}
                </div>
              )}

              {/* Confirm / Ritual / Cancel Action Row */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!isFreeChoiceSelected && !selectedSlotOption}
                    onClick={handleConfirmCast}
                    className="inline-flex items-center gap-1 rounded bg-zinc-100 px-2.5 py-1 text-[10px] font-semibold text-zinc-950 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Wand2 className="h-3 w-3" />
                    <span>Confirm Cast</span>
                  </button>

                  {canRitualHere && (
                    <button
                      type="button"
                      onClick={handleRitualCast}
                      className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10px] font-medium text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-800"
                    >
                      <BookOpen className="h-3 w-3" />
                      <span>Cast as Ritual (No Slot)</span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setCastOpen(false)}
                  className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[10px] text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-200"
                >
                  Cancel
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {isFindFamiliarRow && familiarPanelMode && familiarContext && (
        <FindFamiliarSpellPanel
          sheet={familiarContext.sheet}
          familiarCompanion={activeFamiliar}
          hasPactOfTheChain={familiarContext.hasPactOfTheChain}
          readOnly={readOnly}
          campaignAllowedSources={familiarContext.campaignAllowedSources}
          onUpdateCompanions={familiarContext.onUpdateCompanions}
          initialMode={familiarPanelMode}
          onClose={() => setFamiliarPanelMode(null)}
        />
      )}

      {open && hasDetails && (
        <div className="mt-1.5 space-y-1.5 rounded-md border border-zinc-800/80 bg-zinc-900/40 p-2.5 pl-3 text-[11px] leading-relaxed">
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-zinc-400">
            {spell.school && (
              <span>
                <strong className="font-medium text-zinc-300">
                  {spell.level === 0
                    ? `${spell.school} Cantrip`
                    : `Level ${spell.level} ${spell.school}`}
                </strong>
              </span>
            )}
            {spell.castingTime && (
              <span>
                <span className="text-zinc-500">Cast:</span> {spell.castingTime}
              </span>
            )}
            {spell.range && (
              <span>
                <span className="text-zinc-500">Range:</span> {spell.range}
              </span>
            )}
            {spell.components && (
              <span>
                <span className="text-zinc-500">Comp:</span> {spell.components}
              </span>
            )}
            {spell.duration && (
              <span>
                <span className="text-zinc-500">Duration:</span> {spell.duration}
              </span>
            )}
          </div>
          {spell.description && (
            <p className="whitespace-pre-line text-zinc-300">{spell.description}</p>
          )}
          {spell.atHigherLevels && (
            <p className="border-t border-zinc-800/70 pt-1.5 text-zinc-400">
              <span className="font-semibold text-zinc-300">At Higher Levels:</span>{' '}
              {spell.atHigherLevels}
            </p>
          )}
          {canRenderCast && (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-zinc-800/70 pt-2">
              <button
                type="button"
                disabled={readOnly || isArcanumDisabled || isCastBlocked}
                onClick={handlePrimaryCastClick}
                title={
                  readOnly
                    ? 'View only'
                    : isCastBlocked
                      ? castBlockedReason
                      : isArcanumDisabled
                        ? 'Mystic Arcanum already expended'
                        : undefined
                }
                className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium transition ${
                  readOnly || isArcanumDisabled || isCastBlocked
                    ? 'cursor-not-allowed border-zinc-800 bg-zinc-950 text-zinc-600 opacity-50'
                    : 'border-zinc-200 bg-zinc-100 text-zinc-950 hover:bg-white'
                }`}
              >
                <Wand2 className="h-3 w-3" />
                <span>
                  {castMode === 'ritual-only'
                    ? 'Cast as Ritual (No Slot)'
                    : castOpen
                      ? 'Hide Cast Options'
                      : 'Cast Spell'}
                </span>
              </button>
              {!readOnly && canRitualHere && castMode !== 'ritual-only' && (
                <button
                  type="button"
                  disabled={isCastBlocked}
                  onClick={handleRitualCast}
                  title={isCastBlocked ? castBlockedReason : undefined}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium transition ${
                    isCastBlocked
                      ? 'cursor-not-allowed border-zinc-800 bg-zinc-950 text-zinc-600 opacity-50'
                      : 'border-zinc-700 bg-zinc-950 text-zinc-300 hover:border-zinc-500 hover:text-zinc-100'
                  }`}
                >
                  <BookOpen className="h-3 w-3" />
                  <span>Cast as Ritual (No Slot)</span>
                </button>
              )}
              {!readOnly && spell.concentration && onToggleConcentration && (
                <button
                  type="button"
                  disabled={isCastBlocked}
                  onClick={() => !isCastBlocked && onToggleConcentration(spell.name)}
                  title={
                    isCastBlocked
                      ? castBlockedReason
                      : isConcentratingHere
                        ? `Concentrating on ${spell.name} — click to drop`
                        : `Start concentrating on ${spell.name}`
                  }
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium transition ${
                    isCastBlocked
                      ? 'cursor-not-allowed border-zinc-800 bg-zinc-950 text-zinc-600 opacity-50'
                      : isConcentratingHere
                        ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                        : 'border-zinc-700 bg-zinc-950 text-zinc-300 hover:border-zinc-500 hover:text-zinc-100'
                  }`}
                >
                  {isConcentratingHere ? 'Concentrating' : 'Concentrate'}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  );
});
