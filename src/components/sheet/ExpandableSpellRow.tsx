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
import { formatCompactCastingTime } from '../../utils/spellFormatting';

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
  const compactCastingTime = formatCompactCastingTime(spell.castingTime ?? '');
  const hasDetails = Boolean(
    spell.description ||
      spell.range ||
      spell.components ||
      spell.duration ||
      compactCastingTime.hasTrigger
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
          className={`flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-left transition-colors sm:flex-nowrap ${
            hasDetails ? 'cursor-pointer hover:text-[var(--folio-ink)]' : 'cursor-default'
          }`}
        >
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            {hasDetails ? (
              open ? (
                <ChevronDown className="h-3 w-3 shrink-0 text-[var(--folio-ink-faint)]" />
              ) : (
                <ChevronRight className="h-3 w-3 shrink-0 text-[var(--folio-ink-faint)]" />
              )
            ) : (
              <span className="w-3 shrink-0" />
            )}
            <span className="font-folio-mono text-[10px] text-[var(--folio-ink-faint)]">
              {spell.level === 0 ? 'C' : `L${spell.level}`}
            </span>
            <span className="truncate font-medium text-[var(--folio-ink)]">{spell.name}</span>
            {badge && (
              <span className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 text-[10px] text-[var(--folio-ink-muted)]">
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
                className={`font-folio-mono rounded-[2px] border px-1 text-[9px] ${
                  originTag === 'Copied'
                    ? 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)]'
                    : originTag === 'Subclass'
                      ? 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink-muted)]'
                      : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-faint)]'
                }`}
              >
                {originTag}
              </span>
            )}
            {freeCastBadge && (
              <span
                title={freeCastTooltip ?? 'Free casts (does not expend a spell slot)'}
                className="font-folio-mono rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 text-[9px] font-medium text-[var(--folio-ink)]"
              >
                {freeCastBadge}
              </span>
            )}
            {showDiscipleBadge && (
              <span
                title={`Disciple of Life: +${2 + spell.level} extra HP (or +2 + slot level when upcast)`}
                className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 text-[9px] text-[var(--folio-ink)]"
              >
                +{2 + spell.level} Life
              </span>
            )}
            {showGraveMaxBadge && (
              <span
                title="Circle of Mortality: restore maximum possible dice HP to creatures at 0 HP"
                className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 text-[9px] text-[var(--folio-ink)]"
              >
                Max @ 0 HP
              </span>
            )}
            {showDeathTwinBadge && (
              <span
                title="Reaper: Necromancy cantrip can target two creatures within 5 ft of each other"
                className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 text-[9px] text-[var(--folio-ink)]"
              >
                Twin 5 ft
              </span>
            )}
            {showSavantBadge && (
              <span
                title={`Alchemical Savant: +${alchemicalSavantBonus} (INT mod) to Acid/Fire/Necrotic/Poison damage or healing`}
                className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 text-[9px] text-[var(--folio-ink)]"
              >
                +{alchemicalSavantBonus} Savant
              </span>
            )}
            {showFirearmBadge && (
              <span
                title="Arcane Firearm: +1d8 bonus damage to one spell damage roll"
                className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 text-[9px] text-[var(--folio-ink)]"
              >
                +1d8 Firearm
              </span>
            )}
            {showRadiantSoulBadge && (
              <span
                title={`Radiant Soul: +${radiantSoulBonus} (CHA mod) to one Radiant or Fire damage roll`}
                className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 text-[9px] text-[var(--folio-ink)]"
              >
                +{radiantSoulBonus} Radiant
              </span>
            )}
            {showEmpoweredEvocBadge && (
              <span
                title={`Empowered Evocation: +${empoweredEvocationBonus} (INT mod) to one Evocation damage roll`}
                className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 text-[9px] text-[var(--folio-ink)]"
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
                      className="font-folio-mono rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 text-[9px] text-[var(--folio-ink)]"
                    >
                      {cantripFormula
                        ? `${cantripFormula} + ${potentSpellcastingBonus.damageBonus}`
                        : `+${potentSpellcastingBonus.damageBonus} WIS`}
                    </span>
                  )}
                  {potentSpellcastingBonus.extraNote && (
                    <span
                      title={potentSpellcastingBonus.label}
                      className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1.5 text-[9px] text-[var(--folio-ink-muted)]"
                    >
                      {potentSpellcastingBonus.extraNote}
                    </span>
                  )}
                </>
              )}
            {spell.concentration && (
              <span
                className={`font-folio-mono text-[9px] font-semibold ${
                  isConcentratingHere
                    ? 'text-[var(--folio-accent)]'
                    : 'text-[var(--folio-ink-faint)]'
                }`}
                title="Concentration"
              >
                C
              </span>
            )}
            {spell.ritual && (
              <span
                className="font-folio-mono text-[9px] font-semibold text-[var(--folio-ink-faint)]"
                title="Ritual"
              >
                R
              </span>
            )}
            {isFindFamiliarRow && activeFamiliar && (
              <span
                title={`Active Familiar: ${activeFamiliar.name} (${activeFamiliar.creatureType ?? 'Fey'})`}
                className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 text-[9px] text-[var(--folio-ink)]"
              >
                {activeFamiliar.name} · {activeFamiliar.creatureType ?? 'Fey'} ·{' '}
                {activeFamiliar.active
                  ? `${activeFamiliar.currentHp}/${activeFamiliar.maxHp} HP`
                  : 'Pocket Dim.'}
              </span>
            )}
          </div>
          <span
            title={!rightNote && compactCastingTime.hasTrigger ? spell.castingTime : undefined}
            className="font-folio-mono shrink-0 whitespace-nowrap text-[10px] text-[var(--folio-ink-muted)]"
          >
            {rightNote ?? compactCastingTime.short}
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
                    className={`inline-flex shrink-0 items-center gap-1 rounded-[2px] border px-1.5 py-0.5 text-[10px] font-medium transition-colors print:hidden ${
                      familiarPanelMode === 'summary' || familiarPanelMode === 'picker'
                        ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                        : 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] text-[var(--folio-ink)] hover:bg-[var(--folio-paper-inset)]'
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
                    className={`inline-flex shrink-0 items-center gap-1 rounded-[2px] border px-1.5 py-0.5 text-[10px] font-medium transition-colors print:hidden ${
                      familiarPanelMode === 'statblock'
                        ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                        : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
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
                    className={`inline-flex shrink-0 items-center gap-1 rounded-[2px] border px-1.5 py-0.5 text-[10px] font-medium transition-colors print:hidden ${
                      familiarPanelMode === 'picker'
                        ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                        : 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] text-[var(--folio-ink)] hover:bg-[var(--folio-paper-inset)]'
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
              className={`font-folio-mono inline-flex shrink-0 items-center gap-1 rounded-[2px] border px-1.5 py-0.5 text-[9px] font-medium transition-colors ${
                readOnly ? 'cursor-default' : ''
              } ${
                signatureResource.remaining > 0
                  ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                  : 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink-faint)] line-through hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-[1px] border ${
                  signatureResource.remaining > 0
                    ? 'border-[var(--folio-paper)] bg-[var(--folio-paper)]'
                    : 'border-[var(--folio-rule-strong)] bg-transparent'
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
              className={`inline-flex shrink-0 items-center gap-1 rounded-[2px] border px-1.5 py-0.5 text-[10px] font-medium transition-colors print:hidden ${
                readOnly || isArcanumDisabled || isCastBlocked
                  ? 'cursor-not-allowed border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-faint)] opacity-50'
                  : castOpen
                    ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                    : 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] text-[var(--folio-ink)] hover:bg-[var(--folio-paper-inset)]'
              }`}
            >
              <Wand2 className="h-2.5 w-2.5" />
              <span>{castMode === 'ritual-only' ? 'Ritual' : 'Cast'}</span>
            </button>
          )}

          {spell.concentration &&
            (readOnly ? (
              isConcentratingHere ? (
                <span className="shrink-0 rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--folio-accent)]">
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
                  className={`shrink-0 rounded-[2px] border px-1.5 py-0.5 text-[10px] font-medium transition-colors print:hidden ${
                    isCastBlocked
                      ? 'cursor-not-allowed border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-faint)] opacity-50'
                      : isConcentratingHere
                        ? 'border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] text-[var(--folio-accent)]'
                        : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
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
        <div className="mt-1.5 space-y-2 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] p-2.5 text-[11px] print:hidden">
          {isSimpleConfirmDrawer ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="font-medium text-[var(--folio-ink)]">
                  Cast {spell.name}
                  {castMode === 'ritual-only'
                    ? ' (Ritual · No Slot)'
                    : cantripFormula
                      ? ` — ${cantripFormula}`
                      : ''}
                </div>
                {activeOtherConcentration && (
                  <p className="text-[10px] text-[var(--folio-accent)]">
                    Replaces active concentration on{' '}
                    <span className="font-semibold">{activeOtherConcentration}</span>.
                  </p>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleConfirmCast}
                  className="rounded-[2px] border border-[var(--folio-ink)] bg-[var(--folio-ink)] px-2.5 py-1 text-[10px] font-semibold text-[var(--folio-paper)] transition-opacity hover:opacity-90"
                >
                  Confirm Cast
                </button>
                <button
                  type="button"
                  onClick={() => setCastOpen(false)}
                  className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 text-[10px] text-[var(--folio-ink-muted)] transition-colors hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-folio-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                  Select Slot Level
                </span>
                <button
                  type="button"
                  onClick={() => setCastOpen(false)}
                  aria-label="Close cast options"
                  className="text-[var(--folio-ink-faint)] hover:text-[var(--folio-ink)]"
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
                    className={`font-folio-mono rounded-[2px] border px-2 py-1 text-[10px] font-medium transition-colors ${
                      isFreeChoiceSelected
                        ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                        : 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] text-[var(--folio-ink)] hover:bg-[var(--folio-paper-inset)]'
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
                      className={`font-folio-mono inline-flex items-center gap-1.5 rounded-[2px] border px-2 py-1 text-[10px] transition-colors ${
                        depleted
                          ? 'cursor-not-allowed border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-faint)] line-through opacity-50'
                          : isSelected
                            ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] font-semibold text-[var(--folio-paper)]'
                            : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink)] hover:border-[var(--folio-rule-strong)] hover:bg-[var(--folio-paper-inset)]'
                      }`}
                    >
                      <span>{opt.label}</span>
                      <span className={isSelected ? 'opacity-75' : 'text-[var(--folio-ink-muted)]'}>
                        {opt.remaining}/{opt.total}
                      </span>
                      {isUpcastOpt && !depleted && (
                        <span
                          className={`text-[9px] ${
                            isSelected ? 'opacity-80' : 'text-[var(--folio-ink-muted)]'
                          }`}
                        >
                          ↑
                        </span>
                      )}
                    </button>
                  );
                })}

                {slotOptions.length === 0 && castMode !== 'innate' && (
                  <span className="text-[10px] italic text-[var(--folio-ink-muted)]">
                    No spell slots of level {spell.level} or higher on this character.
                  </span>
                )}
              </div>

              {/* Upcast Scaling Preview */}
              {upcastSummary && (isFreeChoiceSelected || selectedSlotOption) && (
                <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-2.5 py-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="font-semibold text-[var(--folio-ink)]">
                      {spell.name} (
                      {isFreeChoiceSelected
                        ? `Lv ${spell.level} Free`
                        : selectedSlotOption?.kind === 'pact'
                          ? `Pact Lv ${upcastSummary.castLevel}`
                          : `Lv ${upcastSummary.castLevel}`}
                      )
                    </span>
                    {upcastSummary.scaledFormula && (
                      <span className="font-folio-mono font-semibold text-[var(--folio-ink)]">
                        — {upcastSummary.scaledFormula}
                      </span>
                    )}
                    {upcastSummary.isUpcast && upcastSummary.deltaNote && (
                      <span className="font-folio-mono rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-1.5 text-[9px] text-[var(--folio-ink)]">
                        {upcastSummary.deltaNote}
                      </span>
                    )}
                  </div>
                  {upcastSummary.isUpcast && upcastSummary.higherLevelText && (
                    <p className="mt-1 text-[10px] leading-relaxed text-[var(--folio-ink-muted)]">
                      {upcastSummary.higherLevelText}
                    </p>
                  )}
                  {upcastSummary.isUpcast && !upcastSummary.higherLevelText && (
                    <p className="mt-0.5 text-[10px] italic text-[var(--folio-ink-faint)]">
                      No additional higher-level scaling listed for this spell.
                    </p>
                  )}
                </div>
              )}

              {!isFreeChoiceSelected && !selectedSlotOption && slotOptions.length > 0 && (
                <p className="text-[10px] text-[var(--folio-ink-muted)]">
                  All eligible spell slots (Lv {spell.level}+) are expended.
                </p>
              )}

              {/* Concentration Notice */}
              {spell.concentration && (
                <div
                  className={`rounded-[2px] border px-2 py-1 text-[10px] ${
                    activeOtherConcentration
                      ? 'border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] text-[var(--folio-accent)]'
                      : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)]'
                  }`}
                >
                  {activeOtherConcentration ? (
                    <>
                      Replaces active concentration on{' '}
                      <strong className="font-semibold">{activeOtherConcentration}</strong>.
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
                    className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-ink)] bg-[var(--folio-ink)] px-2.5 py-1 text-[10px] font-semibold text-[var(--folio-paper)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Wand2 className="h-3 w-3" />
                    <span>Confirm Cast</span>
                  </button>

                  {canRitualHere && (
                    <button
                      type="button"
                      onClick={handleRitualCast}
                      className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2 py-1 text-[10px] font-medium text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-paper-inset)]"
                    >
                      <BookOpen className="h-3 w-3" />
                      <span>Cast as Ritual (No Slot)</span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setCastOpen(false)}
                  className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 text-[10px] text-[var(--folio-ink-muted)] transition-colors hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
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
        <div className="mt-1.5 space-y-1.5 border-l-2 border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] py-2 pl-3 pr-2.5 text-[11px] leading-relaxed">
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-[var(--folio-ink-muted)]">
            {spell.school && (
              <span>
                <strong className="font-medium italic text-[var(--folio-ink)]">
                  {spell.level === 0
                    ? `${spell.school} Cantrip`
                    : `Level ${spell.level} ${spell.school}`}
                </strong>
              </span>
            )}
            {spell.castingTime && (
              <span
                className={
                  compactCastingTime.hasTrigger ? 'w-full text-[var(--folio-ink)]' : undefined
                }
              >
                <span className="text-[var(--folio-ink-faint)]">Casting Time:</span>{' '}
                {spell.castingTime}
              </span>
            )}
            {spell.range && (
              <span>
                <span className="text-[var(--folio-ink-faint)]">Range:</span> {spell.range}
              </span>
            )}
            {spell.components && (
              <span>
                <span className="text-[var(--folio-ink-faint)]">Comp:</span> {spell.components}
              </span>
            )}
            {spell.duration && (
              <span>
                <span className="text-[var(--folio-ink-faint)]">Duration:</span> {spell.duration}
              </span>
            )}
          </div>
          {spell.description && (
            <p className="whitespace-pre-line text-[var(--folio-ink)]">{spell.description}</p>
          )}
          {spell.atHigherLevels && (
            <p className="border-t border-[var(--folio-rule)] pt-1.5 text-[var(--folio-ink-muted)]">
              <span className="font-semibold text-[var(--folio-ink)]">At Higher Levels:</span>{' '}
              {spell.atHigherLevels}
            </p>
          )}
          {canRenderCast && (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--folio-rule)] pt-2 print:hidden">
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
                className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                  readOnly || isArcanumDisabled || isCastBlocked
                    ? 'cursor-not-allowed border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-faint)] opacity-50'
                    : 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)] hover:opacity-90'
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
                  className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                    isCastBlocked
                      ? 'cursor-not-allowed border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-faint)] opacity-50'
                      : 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] text-[var(--folio-ink)] hover:bg-[var(--folio-paper-inset)]'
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
                  className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                    isCastBlocked
                      ? 'cursor-not-allowed border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-faint)] opacity-50'
                      : isConcentratingHere
                        ? 'border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] text-[var(--folio-accent)]'
                        : 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] text-[var(--folio-ink)] hover:bg-[var(--folio-paper-inset)]'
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
