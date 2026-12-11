import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Backpack,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Compass,
  Dices,
  Download,
  Eye,
  Layers,
  LayoutGrid,
  Moon,
  Pencil,
  Plus,
  RotateCcw,
  ScrollText,
  Search,
  Shield,
  Sparkles,
  Sun,
  Swords,
  Wand2,
  X,
} from 'lucide-react';
import type { CompendiumSpell } from '../types/compendium';
import type {
  BrutalStrikeRiderId,
  CharacterCompanion,
  CharacterRpNotes,
  CharacterSheet,
  ComputedCantripBonus,
  ComputedSpellEntry,
  CurrencyPouch,
  CustomResourceEntry,
  SubclassTrackerState,
  WildShapeKnownForm,
} from '../types/character';
import type { MonsterStatBlock } from '../types/monster';
import { loadMonsterStatBlock } from '../data/monsters';
import {
  computeWildShapeEffectiveAc,
  get2024WildShapeLimits,
} from '../rules/companions';
import { filterAndRankBySearch } from '../utils/search';
import {
  ABILITY_ORDER,
  ABILITY_SHORT,
  CONDITION_MAP,
  STANDARD_CONDITIONS,
  formatSigned,
  getConditionSummary,
  getExhaustionSummary,
} from '../engine/constants';
import {
  computeCantripScaling,
  computeSpellUpcastSummary,
  getAvailableCastSlotOptions,
  getDefaultCastSlotOption,
  type SpellSlotCastOption,
} from '../engine/spellCasting';
import {
  LAND_TERRAINS_2014,
  LAND_TERRAINS_2024,
  LUNAR_PHASES,
  isAlchemicalSavantSpell,
  isEvocationDamageSpell,
  isHealingSpell,
  isRadiantOrFireSpell,
  type LunarPhaseKey,
} from '../engine/subclassMechanics';

import type { CastSpellRequest, ConcentrationPromptState, ShortRestRequest } from '../App';
import { CharacterCompanionsPanel } from './CharacterCompanionsPanel';
import { CharacterEditorsPopover } from './CharacterEditorsPopover';
import { MonsterStatBlockPanel } from './MonsterStatBlockPanel';
import { PlayModeInventoryTab } from './PlayModeInventoryTab';
import { PlayModeNotesTab } from './PlayModeNotesTab';

const ArcaneWardHudStrip = lazy(() =>
  import('./SubclassTrackers').then((m) => ({ default: m.ArcaneWardHudStrip }))
);
const SubclassCombatTrackers = lazy(() =>
  import('./SubclassTrackers').then((m) => ({ default: m.SubclassCombatTrackers }))
);

const EMPTY_SLOT_OPTIONS: SpellSlotCastOption[] = [];

export type PlayModeTab =
  | 'all'
  | 'combat'
  | 'skills'
  | 'spellcasting'
  | 'inventory'
  | 'notes'
  | 'features';

interface SheetPaneProps {
  sheet: CharacterSheet;
  concentrationPrompt: ConcentrationPromptState | null;
  layoutMode?: 'play' | 'edit';
  readOnly?: boolean;
  canManageEditors?: boolean;
  isOwner?: boolean;
  isSharedEditor?: boolean;
  suggestedEditorPlayers?: string[];
  isShareBusy?: boolean;
  campaignAllowedSources?: string[] | null;
  notesAutoSaveStatus?: 'idle' | 'saving' | 'saved';
  onUpdateCharacterEditors?: (editorUsernames: string[]) => Promise<boolean>;
  onRequestCharacterTransfer?: (toUsername: string) => Promise<boolean>;
  onCancelCharacterTransfer?: () => Promise<boolean>;
  onExportCharacter?: () => void;
  onUpdateRpNotes?: (patch: Partial<CharacterRpNotes>) => void;
  onUpdateCurrency?: (key: keyof CurrencyPouch, value: number) => void;
  onToggleEquip?: (instanceId: string) => void;
  onToggleAttune?: (instanceId: string) => void;
  onToggleQuestItem?: (instanceId: string) => void;
  onUpdateItemQuantity?: (instanceId: string, delta: number) => void;
  onQuickAddQuestItem?: (name: string, note: string) => void;
  onToggleHeroicInspiration: () => void;
  onToggleBuff: (buffId: string) => void;
  onToggleConcentration: (spellName: string) => void;
  onDropConcentration: () => void;
  onDismissConcentrationPrompt: () => void;
  onSetCurrentHp: (hp: number) => void;
  onSetTempHp: (tempHp: number) => void;
  onApplyDamage: (amount: number) => void;
  onApplyHeal: (amount: number) => void;
  onToggleDeathSave: (kind: 'successes' | 'failures', index: number) => void;
  onResetDeathSaves: () => void;
  onAddCondition: (condition: string) => void;
  onRemoveCondition: (condition: string) => void;
  onSetExhaustion: (level: number) => void;
  onSetResourceExpended: (resourceId: string, expended: number) => void;
  onAddCustomResource: (res: Omit<CustomResourceEntry, 'id'>) => void;
  onUpdateCustomResource: (
    id: string,
    patch: Partial<Omit<CustomResourceEntry, 'id'>>
  ) => void;
  onDeleteCustomResource: (id: string) => void;
  onSpendHitDie: (die: string, rolledValue: number) => void;
  onAdjustHitDie?: (die: string, deltaRemaining: number) => void;
  onToggleSpellSlot: (spellLevel: number, slotIndex: number) => void;
  onTogglePactSlot: (slotIndex: number) => void;
  onToggleMysticArcanum: (spellLevel: number) => void;
  onToggleWizardPrepared: (spellId: string) => void;
  wizardCopyableSpells?: CompendiumSpell[];
  onAddCopiedSpell?: (spellId: string) => void;
  onRemoveCopiedSpell?: (spellId: string) => void;
  onCastSpell?: (req: CastSpellRequest) => void;
  onPatchSubclassTrackers?: (patch: Partial<SubclassTrackerState>) => void;
  onUpdateCompanions?: (
    updater: (prev: CharacterCompanion[]) => CharacterCompanion[]
  ) => void;
  onUpdateWildShapeForms?: (nextForms: WildShapeKnownForm[]) => void;
  onTransformWildShape?: (
    form: WildShapeKnownForm,
    options: { expendUse: boolean; applyTempHp: boolean }
  ) => void;
  onRevertWildShape?: () => void;
  onExpendWildShape?: () => void;
  onSendCompanionToInitiative?: (
    comp: CharacterCompanion,
    computed: { ac: number; maxHp: number; monsterId?: string }
  ) => void;
  onIncrementRelentlessRageDc?: () => void;
  onResetRelentlessRageDc?: () => void;
  onUsePersistentRage?: () => void;
  onApplyTempHpWithNotice?: (tempHp: number, notice?: string) => void;
  onResetResourceWithNotice?: (resourceId: string, notice?: string) => void;
  onShortRest: (req?: ShortRestRequest) => void;
  onLongRest: () => void;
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

type SpellCastMode = 'standard' | 'cantrip' | 'innate' | 'ritual-only' | 'arcanum' | 'none';

function ExpandableSpellRow({
  spell,
  badge,
  originTag,
  freeCastBadge,
  freeCastTooltip,
  spellMasteryAtWill = false,
  signatureResource = null,
  onToggleSignatureResource,
  rightNote,
  concentratingSpell,
  onToggleConcentration,
  showCastButton = false,
  castMode = 'standard',
  allowRitualCast = true,
  arcanumExpended = false,
  innateUsage,
  readOnly = false,
  castBlockedReason,
  discipleOfLife = false,
  graveMaxHeal = false,
  deathReaper = false,
  alchemicalSavantBonus = null,
  arcaneFirearmActive = false,
  radiantSoulBonus = null,
  empoweredEvocationBonus = null,
  potentSpellcastingBonus = null,
  characterLevel = 1,
  slotOptions = [],
  onCastSpell,
}: {
  spell: ComputedSpellEntry;
  badge?: string;
  originTag?: 'Level-Up' | 'Subclass' | 'Copied';
  freeCastBadge?: string;
  freeCastTooltip?: string;
  spellMasteryAtWill?: boolean;
  signatureResource?: { id: string; remaining: number; max: number } | null;
  onToggleSignatureResource?: (resourceId: string, expended: number) => void;
  rightNote?: string;
  concentratingSpell?: string | null;
  onToggleConcentration?: (spellName: string) => void;
  showCastButton?: boolean;
  castMode?: SpellCastMode;
  allowRitualCast?: boolean;
  arcanumExpended?: boolean;
  innateUsage?: string;
  readOnly?: boolean;
  castBlockedReason?: string;
  discipleOfLife?: boolean;
  graveMaxHeal?: boolean;
  deathReaper?: boolean;
  alchemicalSavantBonus?: number | null;
  arcaneFirearmActive?: boolean;
  radiantSoulBonus?: number | null;
  empoweredEvocationBonus?: number | null;
  potentSpellcastingBonus?: ComputedCantripBonus | null;
  characterLevel?: number;
  slotOptions?: SpellSlotCastOption[];
  onCastSpell?: (req: CastSpellRequest) => void;
}) {
  const [open, setOpen] = useState(false);
  const [castOpen, setCastOpen] = useState(false);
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
  const canRitualHere = allowRitualCast && Boolean(spell.ritual);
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

    // Cantrip: instant cast unless replacing another active concentration spell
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

    // Unprepared ritual-only spell: instant ritual cast unless replacing concentration
    if (castMode === 'ritual-only') {
      if (activeOtherConcentration) {
        setCastOpen((v) => !v);
        return;
      }
      onCastSpell({ spell, mode: 'ritual' });
      return;
    }

    // Mystic Arcanum: instant 1/LR cast unless replacing concentration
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

    // Innate leveled spell with no caster slots: instant free cast unless replacing concentration or ritual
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

    // Standard leveled spell (or innate leveled spell with slots/ritual): toggle inline slot/upcast drawer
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

  // Resolve currently selected slot option for leveled cast drawer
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
                title={
                  freeCastTooltip ??
                  'Free casts (does not expend a spell slot)'
                }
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
          </div>
          <span className="shrink-0 font-mono text-[10px] text-zinc-500">
            {rightNote ?? spell.castingTime ?? ''}
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1">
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

      {open && hasDetails && (
        <div className="mt-1.5 space-y-1.5 rounded-md border border-zinc-800/80 bg-zinc-900/40 p-2.5 pl-3 text-[11px] leading-relaxed">
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-zinc-400">
            {spell.school && (
              <span>
                <strong className="font-medium text-zinc-300">
                  {spell.level === 0 ? `${spell.school} Cantrip` : `Level ${spell.level} ${spell.school}`}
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
}

export function SheetPane({
  sheet,
  concentrationPrompt,
  layoutMode = 'edit',
  readOnly = false,
  canManageEditors = false,
  isOwner = false,
  isSharedEditor = false,
  suggestedEditorPlayers = [],
  isShareBusy = false,
  campaignAllowedSources = null,
  notesAutoSaveStatus = 'idle',
  onUpdateCharacterEditors,
  onRequestCharacterTransfer,
  onCancelCharacterTransfer,
  onExportCharacter,
  onUpdateRpNotes,
  onUpdateCurrency,
  onToggleEquip,
  onToggleAttune,
  onToggleQuestItem,
  onUpdateItemQuantity,
  onQuickAddQuestItem,
  onToggleHeroicInspiration,
  onToggleBuff,
  onToggleConcentration,
  onDropConcentration,
  onDismissConcentrationPrompt,
  onSetCurrentHp,
  onSetTempHp,
  onApplyDamage,
  onApplyHeal,
  onToggleDeathSave,
  onResetDeathSaves,
  onAddCondition,
  onRemoveCondition,
  onSetExhaustion,
  onSetResourceExpended,
  onAddCustomResource,
  onUpdateCustomResource,
  onDeleteCustomResource,
  onSpendHitDie,
  onAdjustHitDie,
  onToggleSpellSlot,
  onTogglePactSlot,
  onToggleMysticArcanum,
  onToggleWizardPrepared,
  wizardCopyableSpells,
  onAddCopiedSpell,
  onRemoveCopiedSpell,
  onCastSpell,
  onPatchSubclassTrackers,
  onUpdateCompanions,
  onUpdateWildShapeForms,
  onTransformWildShape,
  onRevertWildShape,
  onExpendWildShape,
  onSendCompanionToInitiative,
  onIncrementRelentlessRageDc,
  onResetRelentlessRageDc,
  onUsePersistentRage,
  onApplyTempHpWithNotice,
  onResetResourceWithNotice,
  onShortRest,
  onLongRest,
}: SheetPaneProps) {
  const [hpDeltaInput, setHpDeltaInput] = useState('5');
  const [currentHpDraft, setCurrentHpDraft] = useState(() => String(sheet.currentHp));
  const [currentHpFocused, setCurrentHpFocused] = useState(false);
  const [tempHpDraft, setTempHpDraft] = useState(() => String(sheet.tempHp));
  const [tempHpFocused, setTempHpFocused] = useState(false);

  useEffect(() => {
    if (!currentHpFocused) {
      setCurrentHpDraft(String(sheet.currentHp));
    }
  }, [sheet.currentHp, sheet.state.id, currentHpFocused]);

  useEffect(() => {
    if (!tempHpFocused) {
      setTempHpDraft(String(sheet.tempHp));
    }
  }, [sheet.tempHp, sheet.state.id, tempHpFocused]);

  const commitCurrentHpDraft = () => {
    const trimmed = currentHpDraft.trim();
    if (trimmed === '') {
      setCurrentHpDraft(String(sheet.currentHp));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setCurrentHpDraft(String(sheet.currentHp));
      return;
    }
    const clamped = Math.max(0, Math.min(sheet.maxHp, Math.floor(parsed)));
    setCurrentHpDraft(String(clamped));
    if (clamped !== sheet.currentHp) {
      onSetCurrentHp(clamped);
    }
  };

  const commitTempHpDraft = () => {
    const trimmed = tempHpDraft.trim();
    if (trimmed === '') {
      setTempHpDraft(String(sheet.tempHp));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setTempHpDraft(String(sheet.tempHp));
      return;
    }
    const clamped = Math.max(0, Math.floor(parsed));
    setTempHpDraft(String(clamped));
    if (clamped !== sheet.tempHp) {
      onSetTempHp(clamped);
    }
  };
  const [selectedConditionInfo, setSelectedConditionInfo] = useState<string | null>(null);
  const [showSpendHitDie, setShowSpendHitDie] = useState(false);
  const [selectedHitDie, setSelectedHitDie] = useState<string>(
    sheet.hitDicePools[0]?.die ?? 'd8'
  );
  const [manualHitDieRoll, setManualHitDieRoll] = useState('');
  const [expandedMasteries, setExpandedMasteries] = useState<Set<string>>(new Set());
  const [showAddResource, setShowAddResource] = useState(false);
  const [newResName, setNewResName] = useState('');
  const [newResMax, setNewResMax] = useState('3');
  const [newResRecharge, setNewResRecharge] = useState<'short' | 'long' | 'none'>('long');
  const [editingCustomResId, setEditingCustomResId] = useState<string | null>(null);
  const [editResName, setEditResName] = useState('');
  const [editResMax, setEditResMax] = useState('3');
  const [editResRecharge, setEditResRecharge] = useState<'short' | 'long' | 'none'>('long');
  const [playTab, setPlayTab] = useState<PlayModeTab>('all');
  const [ritualsOnly, setRitualsOnly] = useState(false);
  const [overrideSpellRestriction, setOverrideSpellRestriction] = useState(false);
  const [spellbookOriginFilter, setSpellbookOriginFilter] = useState<
    'all' | 'level-up' | 'copied'
  >('all');
  const [playCopySpellOpen, setPlayCopySpellOpen] = useState(false);
  const [playCopySearch, setPlayCopySearch] = useState('');
  const [playCopyLevelFilter, setPlayCopyLevelFilter] = useState<'all' | number>('all');

  // Short Rest Hit Dice selector modal state
  const [shortRestOpen, setShortRestOpen] = useState(false);
  const [shortRestCounts, setShortRestCounts] = useState<Record<string, number>>({});
  const [shortRestManualTotal, setShortRestManualTotal] = useState('');
  const [shortRestRollResult, setShortRestRollResult] = useState<{
    total: number;
    lines: string[];
  } | null>(null);

  useEffect(() => {
    if (!shortRestOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShortRestOpen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [shortRestOpen]);

  const openShortRestModal = () => {
    if (readOnly) return;
    const initialCounts: Record<string, number> = {};
    for (const pool of sheet.hitDicePools) {
      initialCounts[pool.die] = 0;
    }
    setShortRestCounts(initialCounts);
    setShortRestManualTotal('');
    setShortRestRollResult(null);
    setShortRestOpen(true);
  };

  const adjustShortRestDie = (die: string, maxRemaining: number, delta: number) => {
    setShortRestCounts((prev) => {
      const cur = prev[die] ?? 0;
      const next = Math.max(0, Math.min(maxRemaining, cur + delta));
      if (next === cur) return prev;
      return { ...prev, [die]: next };
    });
    setShortRestRollResult(null);
  };

  const computeShortRestRoll = () => {
    const conMod = sheet.abilities.con.modifier;
    const minPerDie = sheet.state.ruleset === '2024' ? 1 : 0;
    let total = 0;
    const lines: string[] = [];
    for (const pool of sheet.hitDicePools) {
      const count = Math.min(pool.remaining, Math.max(0, shortRestCounts[pool.die] ?? 0));
      if (count <= 0) continue;
      const dieRolls: string[] = [];
      let poolSubtotal = 0;
      for (let i = 0; i < count; i++) {
        const raw = Math.floor(Math.random() * pool.faces) + 1;
        const gained = Math.max(minPerDie, raw + conMod);
        poolSubtotal += gained;
        dieRolls.push(`${raw}${formatSigned(conMod)}=${gained}`);
      }
      total += poolSubtotal;
      lines.push(`${count}${pool.die}: [${dieRolls.join(', ')}] → +${poolSubtotal} HP`);
    }
    return { total, lines };
  };

  const handleRollShortRestDice = () => {
    const res = computeShortRestRoll();
    setShortRestRollResult(res);
    setShortRestManualTotal('');
  };

  const totalShortRestDiceSelected = sheet.hitDicePools.reduce(
    (sum, p) => sum + Math.min(p.remaining, Math.max(0, shortRestCounts[p.die] ?? 0)),
    0
  );
  const hasManualShortRestTotal = shortRestManualTotal.trim() !== '';
  const parsedManualShortRestTotal = hasManualShortRestTotal
    ? Math.max(0, Math.floor(Number(shortRestManualTotal) || 0))
    : null;
  const effectiveShortRestHeal =
    totalShortRestDiceSelected === 0
      ? 0
      : parsedManualShortRestTotal !== null
        ? parsedManualShortRestTotal
        : shortRestRollResult?.total ?? null;

  const handleCompleteShortRest = () => {
    if (readOnly) return;
    const spentHitDice: Record<string, number> = {};
    for (const pool of sheet.hitDicePools) {
      const count = Math.min(pool.remaining, Math.max(0, shortRestCounts[pool.die] ?? 0));
      if (count > 0) spentHitDice[pool.die] = count;
    }

    let hpHealed = 0;
    let rollSummary: string | undefined;
    if (totalShortRestDiceSelected > 0) {
      if (parsedManualShortRestTotal !== null) {
        hpHealed = parsedManualShortRestTotal;
      } else if (shortRestRollResult) {
        hpHealed = shortRestRollResult.total;
        rollSummary = shortRestRollResult.lines.join(' · ');
      } else {
        const autoRes = computeShortRestRoll();
        hpHealed = autoRes.total;
        rollSummary = autoRes.lines.join(' · ');
      }
    }

    onShortRest({ spentHitDice, hpHealed, rollSummary });
    setShortRestOpen(false);
  };

  const hasSpellcastingBlockers = sheet.spellcastingBlockedReasons.length > 0;

  useEffect(() => {
    setOverrideSpellRestriction(false);
  }, [sheet.state.id, hasSpellcastingBlockers]);

  // 2024 Druid Active Wild Shape state & lazy-loaded Beast stat block
  const wildShapeLimits = useMemo(() => get2024WildShapeLimits(sheet), [sheet]);
  const activeWildShapeFormId = wildShapeLimits.unlocked
    ? sheet.state.activeWildShapeFormId ?? null
    : null;
  const activeWildShapeForm = useMemo(
    () =>
      activeWildShapeFormId
        ? (sheet.state.wildShapeKnownForms ?? []).find(
            (f) => f.monsterId === activeWildShapeFormId
          ) ?? {
            monsterId: activeWildShapeFormId,
            name: activeWildShapeFormId.split('|')[0] || 'Beast Form',
            source: activeWildShapeFormId.split('|')[1] || 'XMM',
            cr: '0',
          }
        : null,
    [activeWildShapeFormId, sheet.state.wildShapeKnownForms]
  );
  const [activeWildShapeBlock, setActiveWildShapeBlock] = useState<MonsterStatBlock | null>(null);
  const [activeWildShapeLoading, setActiveWildShapeLoading] = useState(false);
  const [activeWildShapeError, setActiveWildShapeError] = useState<string | null>(null);
  const [wildShapeBannerStatOpen, setWildShapeBannerStatOpen] = useState(false);
  const [wildShapeCombatStatOpen, setWildShapeCombatStatOpen] = useState(false);

  useEffect(() => {
    if (!activeWildShapeFormId) {
      setActiveWildShapeBlock(null);
      setActiveWildShapeLoading(false);
      setActiveWildShapeError(null);
      setWildShapeBannerStatOpen(false);
      setWildShapeCombatStatOpen(false);
      return;
    }
    let cancelled = false;
    setActiveWildShapeLoading(true);
    setActiveWildShapeError(null);
    void loadMonsterStatBlock(activeWildShapeFormId)
      .then((block) => {
        if (!cancelled) setActiveWildShapeBlock(block);
      })
      .catch((err) => {
        if (!cancelled) {
          setActiveWildShapeError(
            err instanceof Error ? err.message : 'Failed to load Beast stat block.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setActiveWildShapeLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeWildShapeFormId]);

  const activeWildShapeAc = useMemo(() => {
    if (!activeWildShapeForm) return null;
    const rawBeastAc = activeWildShapeBlock?.ac ?? activeWildShapeForm.ac ?? 10;
    const ac = computeWildShapeEffectiveAc(rawBeastAc, wildShapeLimits);
    return {
      ac,
      raisedByMoon:
        wildShapeLimits.moonAcFloor !== null && wildShapeLimits.moonAcFloor > rawBeastAc,
    };
  }, [activeWildShapeForm, activeWildShapeBlock, wildShapeLimits]);

  const isSpellcastingBlocked = hasSpellcastingBlockers && !overrideSpellRestriction;
  const spellcastingBlockTooltip = isSpellcastingBlocked
    ? sheet.spellcastingBlockedReasons.join(' · ')
    : undefined;

  const isPlayMode = layoutMode === 'play';
  const isAllPlayView = isPlayMode && playTab === 'all';
  const showCombatSection = !isPlayMode || playTab === 'combat' || isAllPlayView;
  const showSkillsSection = isPlayMode && (playTab === 'skills' || isAllPlayView);
  const showSpellcastingSection = !isPlayMode || playTab === 'spellcasting' || isAllPlayView;
  const showInventorySection = isPlayMode && (playTab === 'inventory' || isAllPlayView);
  const showNotesSection = isPlayMode && (playTab === 'notes' || isAllPlayView);
  const showFeaturesSection = !isPlayMode || playTab === 'features' || isAllPlayView;

  const hasDefenses =
    sheet.defenses.resistances.length > 0 ||
    sheet.defenses.immunities.length > 0 ||
    sheet.defenses.vulnerabilities.length > 0 ||
    sheet.defenses.conditionImmunities.length > 0;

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
      meta: [opt.categoryLabel ?? 'Feature', opt.costLabel, opt.source]
        .filter(Boolean)
        .join(' · '),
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

  const parsedDelta = Math.max(0, Math.floor(Number(hpDeltaInput) || 0));
  const isDying = sheet.currentHp === 0;
  const hasDeathSaveMarks =
    sheet.state.deathSaves.successes > 0 || sheet.state.deathSaves.failures > 0;
  const activePool =
    sheet.hitDicePools.find((p) => p.die === selectedHitDie) ?? sheet.hitDicePools[0] ?? null;
  const totalRemainingHitDice = sheet.hitDicePools.reduce((sum, p) => sum + p.remaining, 0);

  const availableConditions = STANDARD_CONDITIONS.filter(
    (c) => !sheet.state.conditions.includes(c.name)
  );

  const resolvedRpNotes = useMemo<CharacterRpNotes>(
    () => ({
      sessionScratchpad: sheet.state.rpNotes?.sessionScratchpad ?? sheet.state.notes ?? '',
      npcsAndFactions: sheet.state.rpNotes?.npcsAndFactions ?? '',
      activeQuests: sheet.state.rpNotes?.activeQuests ?? '',
      personalityTraits: sheet.state.rpNotes?.personalityTraits ?? '',
      ideals: sheet.state.rpNotes?.ideals ?? '',
      bonds: sheet.state.rpNotes?.bonds ?? '',
      flaws: sheet.state.rpNotes?.flaws ?? '',
      appearance: sheet.state.rpNotes?.appearance ?? '',
    }),
    [sheet.state.rpNotes, sheet.state.notes]
  );

  // Precompute available cast slot options once per spell level (1..9) instead of per spell row
  const castSlotOptionsByLevel = useMemo(() => {
    const byLevel: Record<number, SpellSlotCastOption[]> = {};
    for (let lv = 1; lv <= 9; lv++) {
      byLevel[lv] = getAvailableCastSlotOptions(sheet, lv);
    }
    return byLevel;
  }, [sheet]);

  const hasSubclassCombatMeta = useMemo(
    () =>
      Object.entries(sheet.subclassMeta).some(
        ([k, v]) => k !== 'arcaneWard' && (Array.isArray(v) ? v.length > 0 : Boolean(v))
      ),
    [sheet.subclassMeta]
  );

  // Ritual filter slices for Spellcasting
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

  const toggleMasteryNote = (instanceId: string) => {
    setExpandedMasteries((prev) => {
      const next = new Set(prev);
      if (next.has(instanceId)) next.delete(instanceId);
      else next.add(instanceId);
      return next;
    });
  };

  return (
    <section className="space-y-4">
      {/* 2024 Druid Active Wild Shape Banner (Top of Play Mode) */}
      {isPlayMode && activeWildShapeForm && activeWildShapeAc && (
        <div className="rounded-xl border border-zinc-400/90 bg-zinc-900/80 p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-950">
                  Active Wild Shape
                </span>
                <span className="text-sm font-semibold text-zinc-50">
                  {activeWildShapeBlock?.name ?? activeWildShapeForm.name}
                </span>
                <span className="font-mono text-[10px] text-zinc-400">
                  CR {activeWildShapeBlock?.cr ?? activeWildShapeForm.cr}
                  {activeWildShapeBlock?.size
                    ? ` · ${activeWildShapeBlock.size}`
                    : activeWildShapeForm.size
                      ? ` · ${activeWildShapeForm.size}`
                      : ''}
                  {` · Up to ${wildShapeLimits.durationHours} hr`}
                </span>
                {wildShapeLimits.isCircleOfTheMoon && (
                  <span className="rounded border border-zinc-600 bg-zinc-950 px-1.5 py-0.2 font-mono text-[9px] text-zinc-200">
                    Circle of the Moon
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-300">
                <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                  <Shield className="h-3 w-3 text-zinc-400" />
                  AC <strong className="text-zinc-50">{activeWildShapeAc.ac}</strong>
                  {activeWildShapeAc.raisedByMoon && (
                    <span className="text-[10px] text-zinc-400">(13 + WIS floor)</span>
                  )}
                </span>
                <span className="text-[11px] text-zinc-400">
                  Speed{' '}
                  <strong className="font-medium text-zinc-200">
                    {activeWildShapeBlock?.speed ?? activeWildShapeForm.speed ?? '—'}
                  </strong>
                </span>
                {activeWildShapeBlock?.senses && (
                  <span className="text-[11px] text-zinc-400">
                    Senses{' '}
                    <strong className="font-medium text-zinc-200">
                      {activeWildShapeBlock.senses}
                    </strong>
                  </span>
                )}
              </div>

              <p className="text-[11px] text-zinc-400">
                You retain your <strong className="font-medium text-zinc-200">INT / WIS / CHA</strong>{' '}
                scores, your own <strong className="font-medium text-zinc-200">Hit Points</strong>,
                and your skill &amp; saving throw proficiencies.
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setWildShapeBannerStatOpen((v) => !v)}
                className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white"
              >
                <BookOpen className="h-3 w-3" />
                {wildShapeBannerStatOpen ? 'Hide Stat Block' : 'Stat Block'}
              </button>
              {!readOnly && onRevertWildShape && (
                <button
                  type="button"
                  onClick={onRevertWildShape}
                  className="inline-flex items-center gap-1 rounded bg-zinc-100 px-2.5 py-1 text-[11px] font-medium text-zinc-950 transition hover:bg-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  Revert
                </button>
              )}
            </div>
          </div>

          {wildShapeBannerStatOpen && (
            <div className="mt-3 rounded-lg border border-zinc-800 bg-zinc-950 p-3">
              <MonsterStatBlockPanel
                embedded
                showDmBadge={false}
                combatantName={activeWildShapeBlock?.name ?? activeWildShapeForm.name}
                monsterId={activeWildShapeForm.monsterId}
                statBlock={activeWildShapeBlock}
                isLoading={activeWildShapeLoading}
                error={activeWildShapeError}
              />
            </div>
          )}
        </div>
      )}

      {/* Editorial Header + Rest Controls + Vitals + HP/Death Saves/Hit Dice/Conditions + Abilities */}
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
              {readOnly && (
                <span
                  title="Viewing another player's character sheet — controls are read-only"
                  className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-zinc-300"
                >
                  <Eye className="h-2.5 w-2.5 text-zinc-400" />
                  View Only
                </span>
              )}
              {isSharedEditor && (
                <span
                  title="Shared with you — you have edit access to this character sheet"
                  className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase text-zinc-300"
                >
                  Shared
                </span>
              )}
              {canManageEditors && onUpdateCharacterEditors && (
                <CharacterEditorsPopover
                  characterName={sheet.state.name.trim() || 'Character'}
                  ownerUsername={sheet.state.ownerUsername ?? null}
                  editors={sheet.state.editorUsernames ?? []}
                  suggestedPlayers={suggestedEditorPlayers}
                  isBusy={isShareBusy}
                  align="left"
                  compact
                  isOwner={isOwner}
                  pendingTransfer={sheet.state.pendingTransfer ?? null}
                  onUpdateEditors={onUpdateCharacterEditors}
                  onRequestTransfer={onRequestCharacterTransfer}
                  onCancelTransfer={onCancelCharacterTransfer}
                />
              )}
              {onExportCharacter && (
                <button
                  type="button"
                  onClick={onExportCharacter}
                  title="Export character as JSON"
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[10px] font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100"
                >
                  <Download className="h-3 w-3" />
                  <span>Export</span>
                </button>
              )}
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              {speciesDisplay ? `${speciesDisplay} · ` : ''}
              <span className="text-zinc-200">{sheet.classSummaryLabel}</span>
              {sheet.backgroundName ? ` · ${sheet.backgroundName}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={readOnly}
                onClick={() => !readOnly && onToggleHeroicInspiration()}
                title={
                  readOnly
                    ? sheet.state.heroicInspiration
                      ? 'Heroic Inspiration active (View only)'
                      : 'Heroic Inspiration inactive (View only)'
                    : 'Toggle Heroic Inspiration (reroll any die / gain Advantage)'
                }
                className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-[11px] font-medium transition ${
                  sheet.state.heroicInspiration
                    ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                    : readOnly
                      ? 'border-zinc-800 bg-zinc-950 text-zinc-500 opacity-60'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                } ${readOnly ? 'cursor-default' : ''}`}
              >
                <Sparkles className="h-3 w-3" />
                Heroic Inspiration
              </button>
              <button
                type="button"
                disabled={readOnly}
                onClick={openShortRestModal}
                title={
                  readOnly
                    ? 'View only'
                    : 'Spend Hit Dice to heal and restore Pact Magic & short-rest resources'
                }
                className={`inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-[11px] font-medium transition ${
                  readOnly
                    ? 'cursor-not-allowed text-zinc-500 opacity-40'
                    : 'text-zinc-300 hover:border-zinc-600 hover:text-zinc-100'
                }`}
              >
                <Sun className="h-3 w-3" />
                Short Rest
              </button>
              <button
                type="button"
                disabled={readOnly}
                onClick={() => !readOnly && onLongRest()}
                title={
                  readOnly
                    ? 'View only'
                    : 'Restore HP, spell slots, Mystic Arcanum, class/custom resources, Death Saves, and Hit Dice'
                }
                className={`inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-[11px] font-medium transition ${
                  readOnly
                    ? 'cursor-not-allowed text-zinc-500 opacity-40'
                    : 'text-zinc-300 hover:border-zinc-600 hover:text-zinc-100'
                }`}
              >
                <Moon className="h-3 w-3" />
                Long Rest
              </button>
            </div>

            <div className="hidden h-7 w-px bg-zinc-800 sm:block" />

            <div className="flex items-center gap-4">
              <div className="text-right">
                <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
                  Level
                </div>
                <div className="font-mono text-lg font-semibold text-zinc-100 tabular-nums">
                  {sheet.totalLevel}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
                  Prof
                </div>
                <div className="font-mono text-lg font-semibold text-zinc-100 tabular-nums">
                  {formatSigned(sheet.proficiencyBonus)}
                </div>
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
              Hit Points
            </div>
            <div className="mt-1 flex items-baseline gap-1 font-mono tabular-nums">
              <span className="text-2xl font-semibold text-zinc-50">{sheet.currentHp}</span>
              <span className="text-xs text-zinc-500">/ {sheet.maxHp}</span>
              {sheet.tempHp > 0 && (
                <span className="ml-1 text-xs font-medium text-zinc-300">+{sheet.tempHp}</span>
              )}
            </div>
            <div className="mt-0.5 truncate font-mono text-[10px] text-zinc-500">
              HD {sheet.hitDicePools.map((p) => `${p.remaining}/${p.total}${p.die}`).join(' · ')}
            </div>
          </div>

          <div title={sheet.initiativeBreakdown.join(' + ')} className="bg-zinc-950 p-3">
            <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
              <span>Initiative</span>
              <div className="flex items-center gap-1">
                {sheet.subclassMeta.initiativeAdvantageSources &&
                  sheet.subclassMeta.initiativeAdvantageSources.length > 0 && (
                    <span
                      title={`Advantage (${sheet.subclassMeta.initiativeAdvantageSources.join(', ')})`}
                      className="rounded border border-zinc-400 bg-zinc-800 px-1 font-mono text-[8px] text-zinc-100"
                    >
                      Adv
                    </span>
                  )}
                {sheet.subclassMeta.initiativeDisadvantageSources &&
                  sheet.subclassMeta.initiativeDisadvantageSources.length > 0 && (
                    <span
                      title={`Disadvantage (${sheet.subclassMeta.initiativeDisadvantageSources.join(', ')})`}
                      className="rounded border border-zinc-600 bg-zinc-900 px-1 font-mono text-[8px] text-zinc-200"
                    >
                      Disadv
                    </span>
                  )}
              </div>
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold text-zinc-50 tabular-nums">
              {formatSigned(sheet.initiative)}
            </div>
            <div className="mt-0.5 truncate text-[10px] text-zinc-500">
              {sheet.initiativeBreakdown.join(' ')}
            </div>
          </div>

          <div title={sheet.speedBreakdown.join(' · ')} className="bg-zinc-950 p-3">
            <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
              <span>Speed</span>
              {sheet.speedPenaltyNote && <AlertTriangle className="h-3 w-3 text-zinc-300" />}
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold text-zinc-50 tabular-nums">
              {sheet.speed.walk}
              <span className="ml-0.5 text-xs font-normal text-zinc-500">ft</span>
            </div>
            <div className="mt-0.5 truncate text-[10px] text-zinc-500">
              {sheet.speedPenaltyNote ??
                (sheet.subclassMeta.giant &&
                sheet.availableBuffs.some((b) => b.id === 'rage' && b.active)
                  ? `${sheet.subclassMeta.giant.rageSize} (Giant's Havoc)${
                      extraSpeeds.length > 0 ? ` · ${extraSpeeds.join(' · ')}` : ''
                    }`
                  : extraSpeeds.length > 0
                    ? extraSpeeds.join(' · ')
                    : sheet.species?.size ?? 'Medium')}
            </div>
          </div>

          <div
            title={sheet.senses.length > 0 ? sheet.senses.join(' · ') : 'Normal vision'}
            className="col-span-2 bg-zinc-950 p-3 sm:col-span-1"
          >
            <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
              Passive Perc.
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold text-zinc-50 tabular-nums">
              {sheet.passivePerception}
            </div>
            <div className="mt-0.5 truncate text-[10px] text-zinc-500">
              {sheet.senses.length > 0 ? sheet.senses.join(' · ') : 'No darkvision'}
            </div>
          </div>
        </div>

        {/* Live HP, Temp HP, Damage & Heal Control Bar */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-3 py-2 text-xs">
          {readOnly ? (
            <>
              <div className="flex flex-wrap items-center gap-4 text-[11px] text-zinc-400">
                <span className="flex items-center gap-1.5">
                  <span>Current HP</span>
                  <span className="rounded border border-zinc-800 bg-zinc-900/70 px-2 py-0.5 font-mono text-xs font-medium text-zinc-100 tabular-nums">
                    {sheet.currentHp} / {sheet.maxHp}
                  </span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span>Temp HP</span>
                  <span className="rounded border border-zinc-800 bg-zinc-900/70 px-2 py-0.5 font-mono text-xs font-medium text-zinc-200 tabular-nums">
                    {sheet.tempHp}
                  </span>
                </span>
              </div>
              <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                View Only
              </span>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                  <span>Current</span>
                  <input
                    type="number"
                    min={0}
                    max={sheet.maxHp}
                    value={currentHpFocused ? currentHpDraft : String(sheet.currentHp)}
                    onFocus={() => {
                      setCurrentHpDraft(String(sheet.currentHp));
                      setCurrentHpFocused(true);
                    }}
                    onChange={(e) => setCurrentHpDraft(e.target.value)}
                    onBlur={() => {
                      setCurrentHpFocused(false);
                      commitCurrentHpDraft();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        commitCurrentHpDraft();
                        e.currentTarget.blur();
                      } else if (e.key === 'Escape') {
                        setCurrentHpDraft(String(sheet.currentHp));
                        e.currentTarget.blur();
                      }
                    }}
                    className="w-14 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-center font-mono text-xs text-zinc-100 outline-none focus:border-zinc-500"
                  />
                </label>

                <label className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                  <span>Temp</span>
                  <input
                    type="number"
                    min={0}
                    value={tempHpFocused ? tempHpDraft : String(sheet.tempHp)}
                    onFocus={() => {
                      setTempHpDraft(String(sheet.tempHp));
                      setTempHpFocused(true);
                    }}
                    onChange={(e) => setTempHpDraft(e.target.value)}
                    onBlur={() => {
                      setTempHpFocused(false);
                      commitTempHpDraft();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        commitTempHpDraft();
                        e.currentTarget.blur();
                      } else if (e.key === 'Escape') {
                        setTempHpDraft(String(sheet.tempHp));
                        e.currentTarget.blur();
                      }
                    }}
                    className="w-14 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-center font-mono text-xs text-zinc-100 outline-none focus:border-zinc-500"
                  />
                </label>
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  value={hpDeltaInput}
                  onChange={(e) => setHpDeltaInput(e.target.value)}
                  aria-label="Damage or Heal amount"
                  className="w-14 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-center font-mono text-xs text-zinc-100 outline-none focus:border-zinc-500"
                />
                <button
                  type="button"
                  disabled={parsedDelta <= 0}
                  onClick={() => parsedDelta > 0 && onApplyDamage(parsedDelta)}
                  className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[11px] font-medium text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-800 disabled:opacity-40"
                >
                  Damage
                </button>
                <button
                  type="button"
                  disabled={parsedDelta <= 0}
                  onClick={() => parsedDelta > 0 && onApplyHeal(parsedDelta)}
                  className="rounded bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-950 transition hover:bg-white disabled:opacity-40"
                >
                  Heal
                </button>
              </div>
            </>
          )}
        </div>

        {/* Wizard School of Abjuration Arcane Ward HP Bar */}
        {sheet.subclassMeta.arcaneWard && (
          <Suspense fallback={null}>
            <ArcaneWardHudStrip
              sheet={sheet}
              readOnly={readOnly}
              onPatchSubclassTrackers={onPatchSubclassTrackers}
            />
          </Suspense>
        )}

        {/* Active Concentration Banner & Automatic Concentration Check Prompt */}
        {sheet.state.concentratingSpell && (
          <div className="mt-2 space-y-2 rounded-lg border border-zinc-600 bg-zinc-900/70 px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded border border-zinc-500 bg-zinc-950 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-zinc-200">
                  Concentrating
                </span>
                <span className="font-medium text-zinc-100">
                  {sheet.state.concentratingSpell}
                </span>
                <span className="font-mono text-[10px] text-zinc-400">
                  CON Save {formatSigned(sheet.concentrationMeta.conSaveBonus)}
                  {sheet.concentrationMeta.hasAdvantage
                    ? ` · Adv (${sheet.concentrationMeta.advantageSources.join(', ')})`
                    : sheet.concentrationMeta.hasDisadvantage
                      ? ` · Disadv (${sheet.concentrationMeta.disadvantageReason ?? 'CON Save'})`
                      : ''}
                  {sheet.concentrationMeta.bonusNotes.length > 0
                    ? ` · ${sheet.concentrationMeta.bonusNotes.join(' · ')}`
                    : ''}
                </span>
              </div>
              {!readOnly && (
                <button
                  type="button"
                  onClick={onDropConcentration}
                  className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-[10px] font-medium text-zinc-300 transition hover:border-zinc-500 hover:text-zinc-100"
                >
                  <X className="h-3 w-3" />
                  Drop
                </button>
              )}
            </div>

            {!readOnly && concentrationPrompt && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-400 bg-zinc-950 px-3 py-2">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-zinc-50">
                    <span>Concentration Check — DC {concentrationPrompt.dc}</span>
                    <span className="font-mono text-[10px] font-normal text-zinc-400">
                      ({concentrationPrompt.damage} dmg taken)
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-300">
                    Roll CON Save{' '}
                    <span className="font-mono font-semibold text-zinc-100">
                      {formatSigned(sheet.concentrationMeta.conSaveBonus)}
                    </span>
                    {sheet.concentrationMeta.hasAdvantage && (
                      <span className="ml-1.5 rounded border border-zinc-600 bg-zinc-900 px-1 py-0.2 font-mono text-[10px] text-zinc-100">
                        Advantage ({sheet.concentrationMeta.advantageSources.join(', ')})
                      </span>
                    )}
                    {sheet.concentrationMeta.hasDisadvantage && (
                      <span className="ml-1.5 rounded border border-zinc-600 bg-zinc-900 px-1 py-0.2 font-mono text-[10px] text-zinc-200">
                        Disadvantage ({sheet.concentrationMeta.disadvantageReason ?? 'CON Save'})
                      </span>
                    )}
                    {sheet.concentrationMeta.bonusNotes.length > 0 && (
                      <span className="ml-1.5 font-mono text-[10px] text-zinc-400">
                        · {sheet.concentrationMeta.bonusNotes.join(' · ')}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onDismissConcentrationPrompt}
                    className="rounded bg-zinc-100 px-2.5 py-1 text-[11px] font-medium text-zinc-950 transition hover:bg-white"
                  >
                    Passed
                  </button>
                  <button
                    type="button"
                    onClick={onDropConcentration}
                    className="rounded border border-zinc-600 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-zinc-400 hover:bg-zinc-800"
                  >
                    Failed — Drop Spell
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Death Saves + Hit Dice Row */}
        <div
          className={`mt-2 grid grid-cols-1 gap-2 ${
            !isPlayMode || isDying || hasDeathSaveMarks ? 'sm:grid-cols-2' : ''
          }`}
        >
          {/* Death Saves (always in Edit Mode; prominently shown at 0 HP or when marked in Play Mode) */}
          {(!isPlayMode || isDying || hasDeathSaveMarks) && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-[11px] transition ${
                isDying
                  ? 'border-zinc-400 bg-zinc-900 text-zinc-100'
                  : 'border-zinc-800/80 bg-zinc-950/60 text-zinc-400'
              }`}
            >
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="font-medium uppercase tracking-wider text-[10px] text-zinc-500">
                    Death Saves
                  </span>
                  {sheet.state.ruleset === '2014' && sheet.state.exhaustion >= 3 && (
                    <span
                      title={`Disadvantage on Death Saves (Exhaustion Lv ${sheet.state.exhaustion})`}
                      className="rounded border border-zinc-600 bg-zinc-900 px-1 font-mono text-[9px] text-zinc-200"
                    >
                      Disadv
                    </span>
                  )}
                  {sheet.state.ruleset === '2024' && sheet.state.exhaustion > 0 && (
                    <span
                      title={`Exhaustion Lv ${sheet.state.exhaustion}: −${sheet.state.exhaustion * 2} penalty to Death Saves`}
                      className="rounded border border-zinc-600 bg-zinc-900 px-1 font-mono text-[9px] text-zinc-200"
                    >
                      −{sheet.state.exhaustion * 2}
                    </span>
                  )}
                  {sheet.classes.some(
                    (c) => c.className.toLowerCase() === 'monk' && c.level >= 14
                  ) && (
                    <span
                      title={`Proficient in Death Saves (+${sheet.proficiencyBonus} PB)`}
                      className="rounded border border-zinc-500 bg-zinc-900 px-1 font-mono text-[9px] text-zinc-100"
                    >
                      +{sheet.proficiencyBonus}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1" title="Successes">
                  <span className="text-[10px] text-zinc-500">S</span>
                  {[0, 1, 2].map((i) => {
                    const filled = i < sheet.state.deathSaves.successes;
                    return (
                      <button
                        key={`s-${i}`}
                        type="button"
                        disabled={readOnly}
                        onClick={() => !readOnly && onToggleDeathSave('successes', i)}
                        aria-label={`Death save success ${i + 1}`}
                        className={`h-3 w-3 rounded-full border transition ${
                          readOnly ? 'cursor-default' : ''
                        } ${
                          filled
                            ? 'border-zinc-100 bg-zinc-100'
                            : readOnly
                              ? 'border-zinc-600 bg-transparent'
                              : 'border-zinc-600 bg-transparent hover:border-zinc-400'
                        }`}
                      />
                    );
                  })}
                </div>

                <div className="flex items-center gap-1" title="Failures">
                  <span className="text-[10px] text-zinc-500">F</span>
                  {[0, 1, 2].map((i) => {
                    const filled = i < sheet.state.deathSaves.failures;
                    return (
                      <button
                        key={`f-${i}`}
                        type="button"
                        disabled={readOnly}
                        onClick={() => !readOnly && onToggleDeathSave('failures', i)}
                        aria-label={`Death save failure ${i + 1}`}
                        className={`h-3 w-3 rounded-[2px] border transition ${
                          readOnly ? 'cursor-default' : ''
                        } ${
                          filled
                            ? 'border-zinc-300 bg-zinc-500'
                            : readOnly
                              ? 'border-zinc-700 bg-transparent'
                              : 'border-zinc-700 bg-transparent hover:border-zinc-500'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>

              {!readOnly &&
                (sheet.state.deathSaves.successes > 0 || sheet.state.deathSaves.failures > 0) && (
                  <button
                    type="button"
                    onClick={onResetDeathSaves}
                    title="Reset death saves"
                    className="inline-flex items-center gap-1 text-[10px] text-zinc-500 hover:text-zinc-200"
                  >
                    <RotateCcw className="h-2.5 w-2.5" />
                    Reset
                  </button>
                )}
            </div>
          )}

          {/* Hit Dice Spending */}
          <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-3 py-2 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                  Hit Dice
                </span>
                {sheet.hitDicePools.map((pool) => (
                  <span
                    key={pool.die}
                    className="inline-flex items-center gap-1 rounded border border-zinc-800/90 bg-zinc-900/50 px-1.5 py-0.5 font-mono text-zinc-300 tabular-nums"
                  >
                    <button
                      type="button"
                      disabled={readOnly || !onAdjustHitDie || pool.remaining <= 0}
                      onClick={() => !readOnly && onAdjustHitDie?.(pool.die, -1)}
                      aria-label={`Decrease remaining ${pool.die} Hit Dice`}
                      title={
                        readOnly
                          ? 'View only'
                          : `Spend 1 ${pool.die} Hit Die manually (no healing)`
                      }
                      className="inline-flex h-4 w-4 items-center justify-center rounded border border-zinc-800 bg-zinc-950 text-[11px] leading-none text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      −
                    </button>
                    <span className="px-0.5">
                      {pool.remaining}/{pool.total}
                      {pool.die}
                    </span>
                    <button
                      type="button"
                      disabled={readOnly || !onAdjustHitDie || pool.remaining >= pool.total}
                      onClick={() => !readOnly && onAdjustHitDie?.(pool.die, 1)}
                      aria-label={`Increase remaining ${pool.die} Hit Dice`}
                      title={
                        readOnly
                          ? 'View only'
                          : `Restore 1 ${pool.die} Hit Die manually (no healing)`
                      }
                      className="inline-flex h-4 w-4 items-center justify-center rounded border border-zinc-800 bg-zinc-950 text-[11px] leading-none text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      +
                    </button>
                  </span>
                ))}
              </div>
              {!readOnly && (
                <button
                  type="button"
                  disabled={totalRemainingHitDice <= 0}
                  onClick={() => setShowSpendHitDie((v) => !v)}
                  className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-200 hover:border-zinc-600 disabled:opacity-40"
                >
                  <Dices className="h-3 w-3" />
                  Spend
                </button>
              )}
            </div>

            {!readOnly && showSpendHitDie && activePool && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-zinc-800/70 pt-2">
                {sheet.hitDicePools.length > 1 && (
                  <select
                    value={activePool.die}
                    onChange={(e) => setSelectedHitDie(e.target.value)}
                    className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[11px] text-zinc-100"
                  >
                    {sheet.hitDicePools.map((p) => (
                      <option key={p.die} value={p.die} disabled={p.remaining <= 0}>
                        {p.die} ({p.remaining} left)
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  disabled={activePool.remaining <= 0}
                  onClick={() => {
                    const rolled = Math.floor(Math.random() * activePool.faces) + 1;
                    onSpendHitDie(activePool.die, rolled);
                  }}
                  className="rounded bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-950 hover:bg-white disabled:opacity-40"
                >
                  Roll {activePool.die} {formatSigned(sheet.abilities.con.modifier)}
                </button>

                <span className="text-[10px] text-zinc-600">or</span>

                <input
                  type="number"
                  min={1}
                  max={activePool.faces}
                  value={manualHitDieRoll}
                  onChange={(e) => setManualHitDieRoll(e.target.value)}
                  placeholder={`1–${activePool.faces}`}
                  className="w-12 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-center font-mono text-[11px] text-zinc-100 outline-none"
                />
                <button
                  type="button"
                  disabled={activePool.remaining <= 0 || !manualHitDieRoll}
                  onClick={() => {
                    const val = Math.max(
                      1,
                      Math.min(activePool.faces, Math.floor(Number(manualHitDieRoll) || 1))
                    );
                    onSpendHitDie(activePool.die, val);
                    setManualHitDieRoll('');
                  }}
                  className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-200 hover:border-zinc-500 disabled:opacity-40"
                >
                  Apply
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Conditions & Exhaustion Strip */}
        <div className="mt-2 rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                Status
              </span>

              {!readOnly && availableConditions.length > 0 && (
                <select
                  aria-label="Add condition"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) onAddCondition(e.target.value);
                  }}
                  className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-300 outline-none hover:border-zinc-700"
                >
                  <option value="">+ Condition</option>
                  {availableConditions.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}

              {readOnly && sheet.state.conditions.length === 0 && (
                <span className="text-[11px] text-zinc-500">None</span>
              )}

              {sheet.state.conditions.map((condName) => {
                const condSummary = getConditionSummary(condName, sheet.state.ruleset);
                const isSelected = selectedConditionInfo === condName;
                return (
                  <span
                    key={condName}
                    title={condSummary || undefined}
                    className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium transition ${
                      isSelected
                        ? 'border-zinc-300 bg-zinc-800 text-zinc-50'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-200'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedConditionInfo(isSelected ? null : condName)
                      }
                      className="cursor-pointer"
                    >
                      {condName}
                    </button>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => {
                          onRemoveCondition(condName);
                          if (isSelected) setSelectedConditionInfo(null);
                        }}
                        aria-label={`Remove ${condName}`}
                        className="text-zinc-500 hover:text-zinc-100"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </span>
                );
              })}
            </div>

            {/* Exhaustion 0–6 Stepper */}
            <div
              title={getExhaustionSummary(sheet.state.exhaustion, sheet.state.ruleset)}
              className="flex items-center gap-1.5"
            >
              <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                Exhaustion
              </span>
              {readOnly ? (
                <span
                  className={`rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-[11px] tabular-nums ${
                    sheet.state.exhaustion > 0 ? 'font-semibold text-zinc-100' : 'text-zinc-500'
                  }`}
                >
                  {sheet.state.exhaustion}/6
                </span>
              ) : (
                <div className="flex items-center rounded border border-zinc-800 bg-zinc-900 text-[11px]">
                  <button
                    type="button"
                    disabled={sheet.state.exhaustion <= 0}
                    onClick={() => onSetExhaustion(sheet.state.exhaustion - 1)}
                    className="px-1.5 py-0.5 text-zinc-400 hover:text-zinc-100 disabled:opacity-30"
                  >
                    −
                  </button>
                  <span
                    className={`min-w-[26px] text-center font-mono tabular-nums ${
                      sheet.state.exhaustion > 0 ? 'font-semibold text-zinc-100' : 'text-zinc-500'
                    }`}
                  >
                    {sheet.state.exhaustion}/6
                  </span>
                  <button
                    type="button"
                    disabled={sheet.state.exhaustion >= 6}
                    onClick={() => onSetExhaustion(sheet.state.exhaustion + 1)}
                    className="px-1.5 py-0.5 text-zinc-400 hover:text-zinc-100 disabled:opacity-30"
                  >
                    +
                  </button>
                </div>
              )}
            </div>
          </div>

          {selectedConditionInfo && CONDITION_MAP[selectedConditionInfo] && (
            <p className="mt-2 border-t border-zinc-800/70 pt-1.5 text-[11px] leading-relaxed text-zinc-400">
              <strong className="font-medium text-zinc-200">{selectedConditionInfo}:</strong>{' '}
              {getConditionSummary(selectedConditionInfo, sheet.state.ruleset)}
            </p>
          )}

          {sheet.state.exhaustion > 0 && (
            <p className="mt-1.5 border-t border-zinc-800/70 pt-1.5 text-[11px] text-zinc-400">
              {getExhaustionSummary(sheet.state.exhaustion, sheet.state.ruleset)}
            </p>
          )}
        </div>

        {/* Defenses Inline Strip (Edit Mode & Play Mode — Senses also inline in Edit Mode) */}
        {(hasDefenses || (!isPlayMode && sheet.senses.length > 0)) && (
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-3 py-2 text-[11px]">
            {sheet.defenses.resistances.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                  Resist
                </span>
                {sheet.defenses.resistances.map((r) => (
                  <span
                    key={`res-${r}`}
                    className="rounded border border-zinc-700/90 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-zinc-200"
                  >
                    {r}
                  </span>
                ))}
              </div>
            )}
            {sheet.defenses.immunities.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                  Immune
                </span>
                {sheet.defenses.immunities.map((im) => (
                  <span
                    key={`imm-${im}`}
                    className="rounded border border-zinc-500 bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-100"
                  >
                    {im}
                  </span>
                ))}
              </div>
            )}
            {sheet.defenses.vulnerabilities.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                  Vuln
                </span>
                {sheet.defenses.vulnerabilities.map((v) => (
                  <span
                    key={`vul-${v}`}
                    className="rounded border border-zinc-600 bg-zinc-950 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300"
                  >
                    {v}
                  </span>
                ))}
              </div>
            )}
            {sheet.defenses.conditionImmunities.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                  Cond. Immune
                </span>
                {sheet.defenses.conditionImmunities.map((ci) => (
                  <span
                    key={`ci-${ci}`}
                    className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-zinc-200"
                  >
                    {ci}
                  </span>
                ))}
              </div>
            )}
            {!isPlayMode && sheet.senses.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                  Senses
                </span>
                {sheet.senses.map((s) => (
                  <span
                    key={`sense-${s}`}
                    className="rounded border border-zinc-800 bg-zinc-900/70 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300"
                  >
                    {s}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {sheet.armorProficiencyWarning && (
          <div className="mt-3 flex items-start gap-2 rounded-md border border-zinc-600 bg-zinc-950 px-3 py-2 text-[11px] leading-relaxed text-zinc-200">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-300" />
            <span>{sheet.armorProficiencyWarning}</span>
          </div>
        )}

        {/* 6 Ability Scores (& Saving Throws inline in Play Mode) */}
        <div
          className={`mt-3 grid gap-2 ${
            isPlayMode ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6' : 'grid-cols-3 sm:grid-cols-6'
          }`}
        >
          {ABILITY_ORDER.map((ab) => {
            const score = sheet.abilities[ab];
            const save = sheet.savingThrows[ab];
            const tooltip = [
              score.sources.length > 0 ? `Score: ${score.sources.join(', ')}` : `Base ${score.total}`,
              score.checkAdvantage && score.checkAdvantageSources?.length
                ? `Advantage on ${ABILITY_SHORT[ab]} checks — ${score.checkAdvantageSources.join(', ')}`
                : null,
              `Save: ${save.breakdown}`,
            ]
              .filter(Boolean)
              .join(' | ');
            return (
              <div
                key={ab}
                title={tooltip}
                className="flex flex-col items-center rounded-lg border border-zinc-800/80 bg-zinc-950/80 px-2 py-2.5"
              >
                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-zinc-500">
                    {ABILITY_SHORT[ab]}
                  </span>
                  {score.checkAdvantage && (
                    <span
                      title={`Advantage on ${ABILITY_SHORT[ab]} checks — ${score.checkAdvantageSources?.join(', ') ?? 'Active feature'}`}
                      className="rounded border border-zinc-400 bg-zinc-800 px-1 font-mono text-[8px] text-zinc-100"
                    >
                      Adv
                    </span>
                  )}
                </div>
                <span className="mt-0.5 font-mono text-xl font-semibold text-zinc-50 tabular-nums">
                  {formatSigned(score.modifier)}
                </span>
                <span className="mt-0.5 font-mono text-[11px] text-zinc-500 tabular-nums">
                  {score.total}
                </span>

                {isPlayMode && (
                  <div className="mt-2 flex w-full flex-wrap items-center justify-center gap-1 border-t border-zinc-800/80 pt-1.5 text-[10px]">
                    <span
                      className={`h-1.5 w-1.5 rounded-full border ${
                        save.proficient
                          ? 'border-zinc-100 bg-zinc-100'
                          : 'border-zinc-700 bg-transparent'
                      }`}
                    />
                    <span className="text-zinc-500">Save</span>
                    <span
                      className={`font-mono tabular-nums ${
                        save.proficient ? 'font-semibold text-zinc-100' : 'text-zinc-300'
                      }`}
                    >
                      {formatSigned(save.bonus)}
                    </span>
                    {save.bonusDieNote && (
                      <span
                        title="Bless"
                        className="rounded border border-zinc-700 bg-zinc-900 px-1 font-mono text-[9px] text-zinc-200"
                      >
                        {save.bonusDieNote}
                      </span>
                    )}
                    {save.autoFail && (
                      <span
                        title={
                          save.autoFailReason
                            ? `Automatically fails (${save.autoFailReason})`
                            : 'Automatically fails'
                        }
                        className="rounded border border-zinc-200 bg-zinc-100 px-1 font-mono text-[8px] font-semibold text-zinc-950"
                      >
                        Fail
                      </span>
                    )}
                    {!save.autoFail && save.advantage && (
                      <span
                        title={
                          save.advantageReason
                            ? `Advantage (${save.advantageReason})`
                            : 'Advantage'
                        }
                        className="rounded border border-zinc-400 bg-zinc-800 px-1 font-mono text-[8px] text-zinc-100"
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
                        className="rounded border border-zinc-600 bg-zinc-900 px-1 font-mono text-[8px] text-zinc-200"
                      >
                        Disadv
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Play Mode Tab Navigation Bar */}
      {isPlayMode && (
        <nav
          aria-label="Character sheet tabs"
          className="flex flex-wrap items-center gap-1.5 rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-1.5"
        >
          {(
            [
              {
                id: 'all' as const,
                label: 'All',
                icon: LayoutGrid,
              },
              {
                id: 'combat' as const,
                label: 'Combat',
                icon: Swords,
                count:
                  sheet.attacks.length + sheet.speciesActions.length + sheet.classActions.length,
              },
              {
                id: 'skills' as const,
                label: 'Skills & Proficiencies',
                icon: Compass,
              },
              {
                id: 'spellcasting' as const,
                label: 'Spellcasting',
                icon: Sparkles,
                count: sheet.spellcasting.enabled
                  ? sheet.spellcasting.selectedSpells.length +
                    sheet.spellcasting.selectedCantrips.length +
                    sheet.spellcasting.subclassSpells.length +
                    sheet.spellcasting.innateSpells.length
                  : undefined,
              },
              {
                id: 'inventory' as const,
                label: 'Inventory',
                icon: Backpack,
                count: sheet.inventory.length,
              },
              {
                id: 'notes' as const,
                label: 'Notes & RP',
                icon: ScrollText,
              },
              {
                id: 'features' as const,
                label: 'Features',
                icon: Layers,
                count: featureAccordionEntries.length + speciesAccordionEntries.length,
              },
            ] satisfies Array<{
              id: PlayModeTab;
              label: string;
              icon: typeof Swords;
              count?: number;
            }>
          ).map((tab) => {
            const Icon = tab.icon;
            const active = playTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPlayTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`font-mono text-[10px] tabular-nums ${
                      active ? 'text-zinc-600' : 'text-zinc-500'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      )}

      {/* Play Mode "All" Section Heading: Combat */}
      {isAllPlayView && (
        <div className="flex items-center gap-2 pt-1">
          <Swords className="h-3.5 w-3.5 text-zinc-500" />
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
            Combat
          </h2>
          <div className="h-px flex-1 bg-zinc-800/90" />
        </div>
      )}

      {/* Subclass Combat Trackers (Wild Heart, Zealot, Giant, Wild Magic, Twilight, Moon, Stars, Companions, Portent, War Magic) */}
      {showCombatSection && hasSubclassCombatMeta && (
        <Suspense fallback={null}>
          <SubclassCombatTrackers
            sheet={sheet}
            readOnly={readOnly}
            onPatchSubclassTrackers={onPatchSubclassTrackers}
            onApplyTempHp={onApplyTempHpWithNotice}
            onResetResource={onResetResourceWithNotice}
          />
        </Suspense>
      )}

      {/* Class, Feat & Custom Resources Panel */}
      {showCombatSection && (
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
            Resources
          </h3>
          {!readOnly && (
            <button
              type="button"
              onClick={() => setShowAddResource((v) => !v)}
              className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[10px] font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100"
            >
              <Plus className="h-3 w-3" />
              Add Resource
            </button>
          )}
        </div>

        {!readOnly && showAddResource && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = newResName.trim();
              if (!trimmed) return;
              const maxVal = Math.max(1, Math.floor(Number(newResMax) || 1));
              onAddCustomResource({
                name: trimmed,
                max: maxVal,
                current: maxVal,
                recharge: newResRecharge,
              });
              setNewResName('');
              setNewResMax('3');
              setNewResRecharge('long');
              setShowAddResource(false);
            }}
            className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/80 p-2.5 text-xs"
          >
            <input
              type="text"
              value={newResName}
              onChange={(e) => setNewResName(e.target.value)}
              placeholder="Resource name (e.g. Wand Charges)"
              className="min-w-[160px] flex-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-zinc-500"
            />
            <label className="flex items-center gap-1 text-[11px] text-zinc-400">
              <span>Max</span>
              <input
                type="number"
                min={1}
                max={999}
                value={newResMax}
                onChange={(e) => setNewResMax(e.target.value)}
                className="w-14 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-1 text-center font-mono text-xs text-zinc-100 outline-none focus:border-zinc-500"
              />
            </label>
            <select
              value={newResRecharge}
              onChange={(e) =>
                setNewResRecharge(e.target.value as 'short' | 'long' | 'none')
              }
              className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-200 outline-none"
            >
              <option value="short">Short Rest</option>
              <option value="long">Long Rest</option>
              <option value="none">Manual Only</option>
            </select>
            <button
              type="submit"
              className="rounded bg-zinc-100 px-2.5 py-1 text-[11px] font-medium text-zinc-950 hover:bg-white"
            >
              Add
            </button>
          </form>
        )}

        {sheet.resources.length === 0 && sheet.state.customResources.length === 0 ? (
          <p className="text-xs text-zinc-500">
            {readOnly
              ? 'No active class or custom resources.'
              : 'No active class or custom resources yet. Use “+ Add Resource” to track item charges or homebrew pools.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {sheet.resources.map((res) => {
              const rechargeLabel =
                res.recharge === 'short'
                  ? 'Short Rest'
                  : res.recharge === 'short-1-long-all'
                    ? '+1 SR / All LR'
                    : 'Long Rest';

              return (
                <div
                  key={res.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-medium text-zinc-100">
                        {res.name}
                      </span>
                      {res.note && (
                        <span className="truncate font-mono text-[10px] text-zinc-500">
                          {res.note}
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-zinc-500">
                      {res.sourceLabel} · {rechargeLabel}
                    </div>
                  </div>

                  {res.unlimited ? (
                    <span className="font-mono text-sm font-semibold text-zinc-200">∞</span>
                  ) : res.useCounter ? (
                    readOnly ? (
                      <span className="shrink-0 rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-xs text-zinc-100 tabular-nums">
                        {res.remaining}
                        <span className="text-[10px] text-zinc-500">/{res.max}</span>
                      </span>
                    ) : (
                      <div className="flex shrink-0 items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-1 py-0.5 text-xs">
                        <button
                          type="button"
                          disabled={res.remaining <= 0}
                          onClick={() => onSetResourceExpended(res.id, res.expended + 1)}
                          className="px-1 text-zinc-400 hover:text-zinc-100 disabled:opacity-30"
                        >
                          −
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={res.max}
                          value={res.remaining}
                          onChange={(e) => {
                            const rem = Math.max(
                              0,
                              Math.min(res.max, Math.floor(Number(e.target.value) || 0))
                            );
                            onSetResourceExpended(res.id, res.max - rem);
                          }}
                          className="w-10 bg-transparent text-center font-mono text-xs text-zinc-100 outline-none"
                        />
                        <span className="font-mono text-[10px] text-zinc-500">/{res.max}</span>
                        <button
                          type="button"
                          disabled={res.remaining >= res.max}
                          onClick={() => onSetResourceExpended(res.id, Math.max(0, res.expended - 1))}
                          className="px-1 text-zinc-400 hover:text-zinc-100 disabled:opacity-30"
                        >
                          +
                        </button>
                      </div>
                    )
                  ) : (
                    <div className="flex shrink-0 items-center gap-1.5">
                      {res.id === 'barbarian-persistent-rage' &&
                        !readOnly &&
                        onUsePersistentRage &&
                        (() => {
                          const rageRes = sheet.resources.find((r) => r.id === 'barbarian-rage');
                          const canRefill =
                            res.remaining > 0 && Boolean(rageRes && rageRes.expended > 0);
                          return (
                            <button
                              type="button"
                              disabled={!canRefill}
                              onClick={onUsePersistentRage}
                              title={
                                res.remaining <= 0
                                  ? 'Persistent Rage refill already used (resets on Long Rest)'
                                  : !rageRes || rageRes.expended <= 0
                                    ? 'Rage uses are already at maximum'
                                    : 'Expend Persistent Rage (1/LR, when rolling Initiative) to immediately restore all Rage uses'
                              }
                              className="rounded border border-zinc-600 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-100 transition hover:border-zinc-400 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              Restore All Rages
                            </button>
                          );
                        })()}
                      <div className="flex shrink-0 items-center gap-1">
                        {Array.from({ length: res.max }).map((_, i) => {
                          const isExpended = i < res.expended;
                          return (
                            <button
                              key={i}
                              type="button"
                              disabled={readOnly}
                              onClick={() =>
                                !readOnly && onSetResourceExpended(res.id, isExpended ? i : i + 1)
                              }
                              title={
                                readOnly
                                  ? isExpended
                                    ? 'Expended'
                                    : 'Available'
                                  : isExpended
                                    ? 'Expended — click to restore'
                                    : 'Available — click to expend'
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
                  )}
                </div>
              );
            })}

            {sheet.state.customResources.map((cres) => {
              const isEditing = editingCustomResId === cres.id;
              const rechargeLabel =
                cres.recharge === 'short'
                  ? 'Short Rest'
                  : cres.recharge === 'long'
                    ? 'Long Rest'
                    : 'Manual';
              const expendedCount = Math.max(0, cres.max - cres.current);

              if (!readOnly && isEditing) {
                return (
                  <form
                    key={cres.id}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const nextMax = Math.max(1, Math.floor(Number(editResMax) || 1));
                      onUpdateCustomResource(cres.id, {
                        name: editResName.trim() || cres.name,
                        max: nextMax,
                        current: Math.min(cres.current, nextMax),
                        recharge: editResRecharge,
                      });
                      setEditingCustomResId(null);
                    }}
                    className="flex flex-wrap items-center gap-1.5 rounded-lg border border-zinc-600 bg-zinc-950 px-2.5 py-2 text-xs"
                  >
                    <input
                      type="text"
                      value={editResName}
                      onChange={(e) => setEditResName(e.target.value)}
                      className="min-w-[100px] flex-1 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-xs text-zinc-100 outline-none"
                    />
                    <input
                      type="number"
                      min={1}
                      max={999}
                      value={editResMax}
                      onChange={(e) => setEditResMax(e.target.value)}
                      className="w-12 rounded border border-zinc-800 bg-zinc-900 px-1 py-0.5 text-center font-mono text-xs text-zinc-100"
                    />
                    <select
                      value={editResRecharge}
                      onChange={(e) =>
                        setEditResRecharge(e.target.value as 'short' | 'long' | 'none')
                      }
                      className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-[10px] text-zinc-200"
                    >
                      <option value="short">SR</option>
                      <option value="long">LR</option>
                      <option value="none">Manual</option>
                    </select>
                    <button
                      type="submit"
                      className="rounded bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-950"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingCustomResId(null)}
                      className="text-zinc-500 hover:text-zinc-200"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </form>
                );
              }

              return (
                <div
                  key={cres.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-medium text-zinc-100">
                        {cres.name}
                      </span>
                      <span className="rounded border border-zinc-800 bg-zinc-900 px-1 font-mono text-[9px] text-zinc-400">
                        Custom
                      </span>
                    </div>
                    <div className="text-[10px] text-zinc-500">{rechargeLabel}</div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {cres.max > 10 ? (
                      readOnly ? (
                        <span className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-xs text-zinc-100 tabular-nums">
                          {cres.current}
                          <span className="text-[10px] text-zinc-500">/{cres.max}</span>
                        </span>
                      ) : (
                        <div className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-1 py-0.5 text-xs">
                          <button
                            type="button"
                            disabled={cres.current <= 0}
                            onClick={() =>
                              onUpdateCustomResource(cres.id, {
                                current: Math.max(0, cres.current - 1),
                              })
                            }
                            className="px-1 text-zinc-400 hover:text-zinc-100 disabled:opacity-30"
                          >
                            −
                          </button>
                          <span className="min-w-[24px] text-center font-mono text-xs text-zinc-100 tabular-nums">
                            {cres.current}
                          </span>
                          <span className="font-mono text-[10px] text-zinc-500">/{cres.max}</span>
                          <button
                            type="button"
                            disabled={cres.current >= cres.max}
                            onClick={() =>
                              onUpdateCustomResource(cres.id, {
                                current: Math.min(cres.max, cres.current + 1),
                              })
                            }
                            className="px-1 text-zinc-400 hover:text-zinc-100 disabled:opacity-30"
                          >
                            +
                          </button>
                        </div>
                      )
                    ) : (
                      <div className="flex items-center gap-1">
                        {Array.from({ length: cres.max }).map((_, i) => {
                          const isExpended = i < expendedCount;
                          return (
                            <button
                              key={i}
                              type="button"
                              disabled={readOnly}
                              onClick={() => {
                                if (readOnly) return;
                                const nextExpended = isExpended ? i : i + 1;
                                onUpdateCustomResource(cres.id, {
                                  current: Math.max(0, cres.max - nextExpended),
                                });
                              }}
                              title={
                                readOnly
                                  ? isExpended
                                    ? 'Expended'
                                    : 'Available'
                                  : isExpended
                                    ? 'Expended — click to restore'
                                    : 'Available — click to expend'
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
                    )}

                    {!readOnly && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCustomResId(cres.id);
                            setEditResName(cres.name);
                            setEditResMax(String(cres.max));
                            setEditResRecharge(cres.recharge);
                          }}
                          title="Edit custom resource"
                          className="rounded p-0.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-100"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteCustomResource(cres.id)}
                          title="Delete custom resource"
                          className="rounded p-0.5 text-zinc-600 hover:bg-zinc-800 hover:text-zinc-200"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}

      {/* Attacks & Actions + Active Combat Buffs Strip */}
      {showCombatSection && (
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
            Attacks &amp; Actions
          </h3>

          {/* Sleek Combat Buffs Toggle Strip */}
          {(() => {
            if (readOnly) {
              const activeBuffs = sheet.availableBuffs.filter((b) => b.active);
              if (activeBuffs.length === 0) return null;
              return (
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeBuffs.map((buff) => (
                    <span
                      key={buff.id}
                      title={buff.summary}
                      className="rounded border border-zinc-200 bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-950"
                    >
                      {buff.label}
                    </span>
                  ))}
                </div>
              );
            }

            const visibleBuffs = sheet.availableBuffs.filter(
              (b) => b.category === 'class' || b.active
            );
            const inactivePartyBuffs = sheet.availableBuffs.filter(
              (b) => b.category === 'party' && !b.active
            );
            return (
              <div className="flex flex-wrap items-center gap-1.5">
                {visibleBuffs.map((buff) => (
                  <button
                    key={buff.id}
                    type="button"
                    title={buff.summary}
                    onClick={() => onToggleBuff(buff.id)}
                    className={`rounded border px-2 py-0.5 text-[10px] font-medium transition ${
                      buff.active
                        ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                    }`}
                  >
                    {buff.label}
                  </button>
                ))}
                {sheet.subclassMeta.barbarianWildMagic && onPatchSubclassTrackers && (
                  <button
                    type="button"
                    title="Roll d8 on the Wild Magic Surge table"
                    onClick={() =>
                      onPatchSubclassTrackers({
                        wildMagicSurgeRoll: Math.floor(Math.random() * 8) + 1,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 font-mono text-[10px] font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-zinc-50"
                  >
                    <Dices className="h-2.5 w-2.5" />
                    <span>
                      Surge d8
                      {sheet.subclassMeta.barbarianWildMagic.activeRoll
                        ? ` (#${sheet.subclassMeta.barbarianWildMagic.activeRoll})`
                        : ''}
                    </span>
                  </button>
                )}
                {inactivePartyBuffs.length > 0 && (
                  <select
                    aria-label="Add combat buff"
                    value=""
                    onChange={(e) => {
                      if (e.target.value) onToggleBuff(e.target.value);
                    }}
                    className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[10px] text-zinc-400 outline-none hover:border-zinc-600 hover:text-zinc-200"
                  >
                    <option value="">+ Buff</option>
                    {inactivePartyBuffs.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.label} ({b.summary})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            );
          })()}
        </div>

        {/* 2024 Druid Active Wild Shape Compact Strip inside Attacks & Actions */}
        {isPlayMode && activeWildShapeForm && activeWildShapeAc && (
          <div className="mb-2.5 rounded-lg border border-zinc-600/80 bg-zinc-950/85 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-zinc-100 px-1.5 py-0.2 font-mono text-[9px] font-semibold uppercase text-zinc-950">
                  Wild Shape
                </span>
                <span className="font-semibold text-zinc-100">
                  {activeWildShapeBlock?.name ?? activeWildShapeForm.name}
                </span>
                <span className="font-mono text-[10px] text-zinc-400">
                  AC {activeWildShapeAc.ac}
                  {activeWildShapeAc.raisedByMoon ? ' (13+WIS)' : ''} ·{' '}
                  {activeWildShapeBlock?.speed ?? activeWildShapeForm.speed ?? '—'}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setWildShapeCombatStatOpen((v) => !v)}
                  className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white"
                >
                  <BookOpen className="h-2.5 w-2.5" />
                  {wildShapeCombatStatOpen ? 'Hide Beast Actions' : 'Beast Actions'}
                </button>
                {!readOnly && onRevertWildShape && (
                  <button
                    type="button"
                    onClick={onRevertWildShape}
                    className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-300 transition hover:border-zinc-500 hover:text-zinc-100"
                  >
                    Revert
                  </button>
                )}
              </div>
            </div>
            {wildShapeCombatStatOpen && (
              <div className="mt-2 rounded border border-zinc-800 bg-zinc-950 p-2.5">
                <MonsterStatBlockPanel
                  embedded
                  showDmBadge={false}
                  combatantName={activeWildShapeBlock?.name ?? activeWildShapeForm.name}
                  monsterId={activeWildShapeForm.monsterId}
                  statBlock={activeWildShapeBlock}
                  isLoading={activeWildShapeLoading}
                  error={activeWildShapeError}
                />
              </div>
            )}
          </div>
        )}

        {sheet.availableBuffs.some((b) => b.id === 'reckless-attack' && b.active) &&
          !sheet.brutalStrikeMeta?.active && (
            <p className="mb-2.5 rounded border border-zinc-700 bg-zinc-950/70 px-2.5 py-1.5 text-[11px] text-zinc-300">
              <strong className="font-medium text-zinc-100">Reckless Attack Active:</strong> STR melee
              attacks have Advantage; attack rolls against you have Advantage until your next turn.
            </p>
          )}

        {/* #16: 2024 Barbarian Lv 11 Relentless Rage Callout (shown while Rage is active) */}
        {sheet.relentlessRageMeta?.unlocked && sheet.relentlessRageMeta.rageActive && (
          <div className="mb-2.5 rounded-lg border border-zinc-700 bg-zinc-950/85 px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-zinc-100 px-1.5 py-0.2 font-mono text-[9px] font-semibold uppercase text-zinc-950">
                  Relentless Rage
                </span>
                <span className="font-mono text-[11px] font-semibold text-zinc-100 tabular-nums">
                  CON Save DC {sheet.relentlessRageMeta.dc}
                </span>
                <span className="font-mono text-[10px] text-zinc-400">
                  (CON {formatSigned(sheet.relentlessRageMeta.conSaveBonus)})
                </span>
                <span className="text-[11px] text-zinc-300">
                  → Drop to{' '}
                  <strong className="font-mono font-semibold text-zinc-100">
                    {sheet.relentlessRageMeta.recoveryHp} HP
                  </strong>{' '}
                  <span className="text-[10px] text-zinc-500">
                    (2×Lv {sheet.relentlessRageMeta.barbarianLevel})
                  </span>
                </span>
              </div>

              {!readOnly && onIncrementRelentlessRageDc && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onIncrementRelentlessRageDc}
                    title="Triggered Relentless Rage: increase CON Save DC by +5 (resets to DC 10 on Short or Long Rest)"
                    className="rounded border border-zinc-600 bg-zinc-900 px-2 py-0.5 font-mono text-[10px] font-medium text-zinc-100 transition hover:border-zinc-400 hover:bg-zinc-800"
                  >
                    +5 DC
                  </button>
                  {sheet.relentlessRageMeta.dc > 10 && onResetRelentlessRageDc && (
                    <button
                      type="button"
                      onClick={onResetRelentlessRageDc}
                      title="Reset Relentless Rage DC back to 10"
                      className="rounded border border-zinc-800 bg-zinc-950 px-2 py-0.5 font-mono text-[10px] text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-200"
                    >
                      Reset (DC 10)
                    </button>
                  )}
                </div>
              )}
            </div>
            {sheet.relentlessRageMeta.hasPersistentRage && (
              <p className="mt-1 text-[10px] text-zinc-500">
                Persistent Rage: lasts 10 minutes without round-to-round upkeep (ends early only if
                Unconscious or wearing Heavy armor).
              </p>
            )}
          </div>
        )}

        {/* #15: 2024 Barbarian Reckless Attack & Brutal Strike Combat Bar */}
        {sheet.brutalStrikeMeta && (
          <div className="mb-2.5 rounded-lg border border-zinc-800 bg-zinc-950/80 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() => !readOnly && onToggleBuff('reckless-attack')}
                  title="Gain Advantage on STR melee attacks; enemies have Advantage against you"
                  className={`rounded border px-2 py-0.5 text-[10px] font-medium transition ${
                    sheet.availableBuffs.some((b) => b.id === 'reckless-attack' && b.active)
                      ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                  } ${readOnly ? 'cursor-default opacity-70' : ''}`}
                >
                  Reckless
                </button>
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() => !readOnly && onToggleBuff('brutal-strike')}
                  title={`Forgo Reckless Advantage on a STR attack to deal +${sheet.brutalStrikeMeta.bonusDie} bonus damage and apply a Brutal Strike effect (1/turn)`}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium transition ${
                    sheet.brutalStrikeMeta.active
                      ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600 hover:text-zinc-100'
                  } ${readOnly ? 'cursor-default opacity-70' : ''}`}
                >
                  <span>Brutal Strike (+{sheet.brutalStrikeMeta.bonusDie})</span>
                  <span
                    className={`rounded px-1 font-mono text-[8px] ${
                      sheet.brutalStrikeMeta.active
                        ? 'bg-zinc-950/15 text-zinc-900'
                        : 'bg-zinc-950 text-zinc-500'
                    }`}
                  >
                    1/turn
                  </span>
                </button>
              </div>
              <span className="font-mono text-[10px] text-zinc-500">
                {sheet.brutalStrikeMeta.active
                  ? `Forgo Adv on STR attack · Pick ${sheet.brutalStrikeMeta.maxRiders === 2 ? 'up to 2' : '1'} effect`
                  : 'Barbarian Lv 9+'}
              </span>
            </div>

            {sheet.brutalStrikeMeta.active && (
              <div className="mt-2 space-y-1.5 border-t border-zinc-800/80 pt-2">
                <div className="flex flex-wrap gap-1.5">
                  {sheet.brutalStrikeMeta.availableRiders.map((rider) => {
                    const selected = sheet.brutalStrikeMeta!.selectedRiders.includes(rider.id);
                    const toggleRider = () => {
                      if (readOnly || !onPatchSubclassTrackers) return;
                      const current = sheet.brutalStrikeMeta!.selectedRiders;
                      let next: BrutalStrikeRiderId[];
                      if (selected) {
                        next = current.filter((id) => id !== rider.id);
                      } else if (sheet.brutalStrikeMeta!.maxRiders === 1) {
                        next = [rider.id];
                      } else {
                        next = [...current, rider.id].slice(-sheet.brutalStrikeMeta!.maxRiders);
                      }
                      onPatchSubclassTrackers({ brutalStrikeRiders: next });
                    };
                    return (
                      <button
                        key={`brutal-rider-${rider.id}`}
                        type="button"
                        disabled={readOnly}
                        onClick={toggleRider}
                        title={rider.summary}
                        className={`rounded border px-2 py-0.5 text-[10px] font-medium transition ${
                          selected
                            ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                            : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                        } ${readOnly ? 'cursor-default opacity-70' : ''}`}
                      >
                        {rider.label}
                      </button>
                    );
                  })}
                </div>
                {sheet.brutalStrikeMeta.selectedRiders.length > 0 && (
                  <div className="space-y-0.5 text-[11px] text-zinc-400">
                    {sheet.brutalStrikeMeta.selectedRiders.map((rid) => {
                      const def = sheet.brutalStrikeMeta!.availableRiders.find((r) => r.id === rid);
                      if (!def) return null;
                      return (
                        <p key={`brutal-desc-${rid}`}>
                          <strong className="font-medium text-zinc-200">{def.label}:</strong>{' '}
                          {def.summary}
                        </p>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* #8, #21, #25: Compact On-Hit & Cantrip Bonus Damage Strip */}
        {(sheet.onHitBonuses.length > 0 || sheet.cantripBonuses.length > 0) && (
          <div className="mb-2.5 flex flex-wrap gap-1.5 rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-2.5 py-2 text-[10px]">
            {sheet.onHitBonuses.map((ohb) => (
              <span
                key={ohb.id}
                title={`${ohb.label}: ${ohb.damage} ${ohb.damageTypes} (${ohb.frequency} on ${ohb.appliesTo})`}
                className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-zinc-200"
              >
                <strong className="font-medium text-zinc-100">{ohb.label}</strong>
                <span className="font-mono text-zinc-300">
                  {ohb.damage} {ohb.damageTypes}
                </span>
                <span className="font-mono text-[9px] text-zinc-500">({ohb.frequency})</span>
              </span>
            ))}
            {sheet.cantripBonuses.map((cb) => (
              <span
                key={cb.id}
                title={`${cb.label}: +${cb.damageBonus} WIS mod to ${cb.className} cantrip damage${cb.extraNote ? ` · ${cb.extraNote}` : ''}`}
                className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-zinc-200"
              >
                <strong className="font-medium text-zinc-100">{cb.label}</strong>
                <span className="font-mono text-zinc-300">
                  +{cb.damageBonus} {cb.className} Cantrips
                </span>
                {cb.extraNote && (
                  <span className="font-mono text-[9px] text-zinc-400">· {cb.extraNote}</span>
                )}
              </span>
            ))}
          </div>
        )}

        {sheet.attacks.length === 0 &&
        sheet.speciesActions.length === 0 &&
        sheet.classActions.length === 0 ? (
          <p className="text-xs text-zinc-500">
            Equip a weapon in Inventory to display attack bonuses and damage here.
          </p>
        ) : (
          <div className="divide-y divide-zinc-800/70">
            {sheet.attacks.map((atk) => {
              const masteryOpen = expandedMasteries.has(atk.instanceId);
              return (
                <div key={atk.instanceId} className="py-2 first:pt-0 last:pb-0 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-zinc-100">{atk.name}</span>
                        {atk.isPactWeapon && (
                          <span className="rounded border border-zinc-600 bg-zinc-800 px-1 font-mono text-[9px] text-zinc-100">
                            Pact
                          </span>
                        )}
                        {atk.isBondedWeapon && (
                          <span className="rounded border border-zinc-600 bg-zinc-800 px-1 font-mono text-[9px] text-zinc-100">
                            Bonded
                          </span>
                        )}
                        {atk.isSpellAttack && (
                          <span className="rounded border border-zinc-700 bg-zinc-900 px-1 font-mono text-[9px] text-zinc-300">
                            Spell
                          </span>
                        )}
                        {atk.isUnarmedStrike && (
                          <span className="rounded border border-zinc-800 bg-zinc-900 px-1 font-mono text-[9px] text-zinc-400">
                            Unarmed
                          </span>
                        )}
                        {!atk.proficient && (
                          <span className="rounded border border-zinc-700 px-1 font-mono text-[9px] text-zinc-400">
                            Non-Prof
                          </span>
                        )}
                        {atk.advantage && (
                          <span
                            title={
                              atk.advantageReason
                                ? `Advantage (${atk.advantageReason})`
                                : 'Advantage'
                            }
                            className="rounded border border-zinc-300 bg-zinc-800 px-1 font-mono text-[9px] font-medium text-zinc-100"
                          >
                            Adv
                          </span>
                        )}
                        {!atk.advantage && atk.forgoAdvantageNote && (
                          <span
                            title="Brutal Strike: forgo Reckless Advantage on this Strength attack for bonus damage & rider"
                            className="rounded border border-zinc-500 bg-zinc-900 px-1 font-mono text-[9px] font-medium text-zinc-200"
                          >
                            {atk.forgoAdvantageNote}
                          </span>
                        )}
                        {atk.disadvantage && (
                          <span
                            title={
                              atk.disadvantageReason
                                ? `Disadvantage (${atk.disadvantageReason})`
                                : 'Disadvantage'
                            }
                            className="rounded border border-zinc-600 bg-zinc-900 px-1 font-mono text-[9px] text-zinc-200"
                          >
                            Disadv
                          </span>
                        )}
                        <span className="font-mono text-[10px] uppercase text-zinc-500">
                          {ABILITY_SHORT[atk.abilityUsed]}
                        </span>
                        {atk.masteryName && (
                          <button
                            type="button"
                            onClick={() => toggleMasteryNote(atk.instanceId)}
                            className="inline-flex items-center gap-0.5 rounded border border-zinc-600 bg-zinc-900 px-1.5 py-0.2 font-mono text-[10px] font-medium text-zinc-200 hover:border-zinc-400"
                          >
                            {atk.masteryName}
                            {masteryOpen ? (
                              <ChevronDown className="h-2.5 w-2.5" />
                            ) : (
                              <ChevronRight className="h-2.5 w-2.5" />
                            )}
                          </button>
                        )}
                      </div>
                      {(atk.properties.length > 0 || atk.range) && (
                        <div className="text-[10px] text-zinc-500">
                          {[
                            ...atk.properties,
                            atk.range
                              ? /ft|feet|self|touch|mile|sight/i.test(atk.range)
                                ? `Range ${atk.range}`
                                : `Range ${atk.range} ft`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                      {atk.notes && atk.notes.length > 0 && (
                        <div className="mt-0.5 flex flex-wrap gap-1">
                          {atk.notes.map((n, idx) => (
                            <span
                              key={`${atk.instanceId}-note-${idx}`}
                              className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.2 font-mono text-[9px] text-zinc-400"
                            >
                              {n}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-4 font-mono tabular-nums">
                      <div className="text-right">
                        <div className="text-[9px] uppercase text-zinc-500">To Hit</div>
                        <div className="font-semibold text-zinc-100">
                          {formatSigned(atk.attackBonus)}
                          {atk.bonusDieNote && (
                            <span
                              title="Bless"
                              className="ml-1 rounded border border-zinc-700 bg-zinc-900 px-1 font-mono text-[9px] font-normal text-zinc-200"
                            >
                              {atk.bonusDieNote}
                            </span>
                          )}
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

                  {masteryOpen && atk.masteryDescription && (
                    <p className="mt-1.5 rounded border border-zinc-800 bg-zinc-950/70 px-2.5 py-1.5 text-[11px] leading-relaxed text-zinc-400">
                      <strong className="font-medium text-zinc-200">
                        Mastery ({atk.masteryName}):
                      </strong>{' '}
                      {atk.masteryDescription}
                    </p>
                  )}
                </div>
              );
            })}

            {sheet.speciesActions.map((sa) => {
              const linkedRes = sa.resourceId
                ? sheet.resources.find((r) => r.id === sa.resourceId) ?? null
                : null;
              return (
                <div key={sa.id} className="py-2 first:pt-0 last:pb-0 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-zinc-100">{sa.name}</span>
                        <span className="rounded border border-zinc-700 bg-zinc-900 px-1 font-mono text-[9px] text-zinc-300">
                          Species
                        </span>
                        <span className="rounded border border-zinc-800 bg-zinc-950 px-1 font-mono text-[9px] text-zinc-400">
                          {sa.actionType}
                        </span>
                        {sa.abilityUsed && (
                          <span className="font-mono text-[10px] uppercase text-zinc-500">
                            {ABILITY_SHORT[sa.abilityUsed]}
                          </span>
                        )}
                        {sa.rangeOrArea && (
                          <span className="text-[10px] text-zinc-500">· {sa.rangeOrArea}</span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] leading-snug text-zinc-400">{sa.summary}</p>
                      {linkedRes && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[9px] uppercase text-zinc-500">
                            Uses ({linkedRes.remaining}/{linkedRes.max}
                            {sa.usesLabel ? ` · ${sa.usesLabel.split('/')[1] ?? ''}` : ''})
                          </span>
                          <div className="flex items-center gap-1">
                            {Array.from({ length: linkedRes.max }).map((_, idx) => {
                              const isUsed = idx < linkedRes.expended;
                              return (
                                <button
                                  key={`${sa.id}-pip-${idx}`}
                                  type="button"
                                  disabled={readOnly}
                                  onClick={() => {
                                    if (readOnly) return;
                                    const nextExpended = isUsed ? idx : idx + 1;
                                    onSetResourceExpended(linkedRes.id, nextExpended);
                                  }}
                                  title={
                                    readOnly
                                      ? `${linkedRes.remaining}/${linkedRes.max} remaining`
                                      : isUsed
                                        ? 'Restore use'
                                        : 'Expend use'
                                  }
                                  aria-label={`${sa.name} use ${idx + 1} (${isUsed ? 'expended' : 'available'})`}
                                  className={`h-3 w-3 rounded-sm border transition ${
                                    isUsed
                                      ? 'border-zinc-700 bg-zinc-950'
                                      : 'border-zinc-300 bg-zinc-200'
                                  } ${readOnly ? 'cursor-default opacity-70' : 'hover:border-zinc-100'}`}
                                />
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-4 font-mono tabular-nums">
                      {sa.attackBonus !== undefined && (
                        <div className="text-right">
                          <div className="text-[9px] uppercase text-zinc-500">To Hit</div>
                          <div className="font-semibold text-zinc-100">
                            {formatSigned(sa.attackBonus)}
                          </div>
                        </div>
                      )}
                      {sa.saveDc !== undefined && (
                        <div className="text-right">
                          <div className="text-[9px] uppercase text-zinc-500">Save DC</div>
                          <div className="font-semibold text-zinc-100">
                            DC {sa.saveDc}
                            {sa.saveAbility && (
                              <span className="ml-1 text-[10px] font-normal text-zinc-400">
                                {sa.saveAbility}
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                      {sa.damageOrEffect && (
                        <div className="text-right">
                          <div className="text-[9px] uppercase text-zinc-500">
                            {sa.attackBonus !== undefined || sa.saveDc !== undefined
                              ? 'Damage / Effect'
                              : 'Effect'}
                          </div>
                          <div className="text-zinc-200">{sa.damageOrEffect}</div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            {sheet.classActions.map((ca) => {
              const linkedRes = ca.resourceId
                ? sheet.resources.find((r) => r.id === ca.resourceId) ?? null
                : null;
              return (
                <div key={ca.id} className="py-2 first:pt-0 last:pb-0 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-zinc-100">{ca.name}</span>
                        <span className="rounded border border-zinc-700 bg-zinc-900 px-1 font-mono text-[9px] text-zinc-300">
                          Class
                        </span>
                        <span className="rounded border border-zinc-800 bg-zinc-950 px-1 font-mono text-[9px] text-zinc-400">
                          {ca.actionType}
                        </span>
                        {ca.rangeOrArea && (
                          <span className="text-[10px] text-zinc-500">· {ca.rangeOrArea}</span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] leading-snug text-zinc-400">{ca.summary}</p>
                      {linkedRes && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[9px] uppercase text-zinc-500">
                            Uses ({linkedRes.remaining}/{linkedRes.max}
                            {ca.usesLabel ? ` · ${ca.usesLabel.split('/')[1] ?? ''}` : ''})
                          </span>
                          <div className="flex items-center gap-1">
                            {Array.from({ length: linkedRes.max }).map((_, idx) => {
                              const isUsed = idx < linkedRes.expended;
                              return (
                                <button
                                  key={`${ca.id}-pip-${idx}`}
                                  type="button"
                                  disabled={readOnly}
                                  onClick={() => {
                                    if (readOnly) return;
                                    const nextExpended = isUsed ? idx : idx + 1;
                                    onSetResourceExpended(linkedRes.id, nextExpended);
                                  }}
                                  title={
                                    readOnly
                                      ? `${linkedRes.remaining}/${linkedRes.max} remaining`
                                      : isUsed
                                        ? 'Restore use'
                                        : 'Expend use'
                                  }
                                  aria-label={`${ca.name} use ${idx + 1} (${isUsed ? 'expended' : 'available'})`}
                                  className={`h-3 w-3 rounded-sm border transition ${
                                    isUsed
                                      ? 'border-zinc-700 bg-zinc-950'
                                      : 'border-zinc-300 bg-zinc-200'
                                  } ${readOnly ? 'cursor-default opacity-70' : 'hover:border-zinc-100'}`}
                                />
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}

      {/* Play Mode Combat Tab: Active Mechanics */}
      {isPlayMode && showCombatSection && sheet.activeMechanics.length > 0 && (
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
          <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
            Active Mechanics
          </h3>
          <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {sheet.activeMechanics.map((note) => (
              <li
                key={note.featureId}
                className="rounded-md border border-zinc-800 bg-zinc-950/70 px-3 py-2"
              >
                <div className="text-xs font-medium text-zinc-100">{note.label}</div>
                <div className="mt-0.5 text-[11px] text-zinc-400">{note.effect}</div>
                {note.subItems && note.subItems.length > 0 && (
                  <ul className="mt-1.5 space-y-1 border-t border-zinc-800/80 pt-1.5">
                    {note.subItems.map((sub, idx) => (
                      <li
                        key={`${note.featureId}-sub-${idx}`}
                        className="text-[11px] leading-snug text-zinc-400"
                      >
                        <span className="font-medium text-zinc-200">{sub.label}:</span>{' '}
                        {sub.effect}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Play Mode Combat & All Tabs: Companions & Familiars */}
      {isPlayMode && showCombatSection && (
        <CharacterCompanionsPanel
          sheet={sheet}
          readOnly={readOnly}
          campaignAllowedSources={campaignAllowedSources}
          onUpdateCompanions={onUpdateCompanions}
          onExpendWildShape={onExpendWildShape}
          onUpdateWildShapeForms={onUpdateWildShapeForms}
          onTransformWildShape={onTransformWildShape}
          onRevertWildShape={onRevertWildShape}
          onSendCompanionToInitiative={onSendCompanionToInitiative}
        />
      )}

      {/* Play Mode "All" Section Heading: Skills & Proficiencies */}
      {isAllPlayView && (
        <div className="flex items-center gap-2 pt-2">
          <Compass className="h-3.5 w-3.5 text-zinc-500" />
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
            Skills &amp; Proficiencies
          </h2>
          <div className="h-px flex-1 bg-zinc-800/90" />
        </div>
      )}

      {/* Play Mode Tab 2: Skills & Proficiencies */}
      {showSkillsSection && (
        <div className="space-y-4">
          {/* Passive Scores Strip */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 px-4 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
                Passive Perception
              </div>
              <div className="mt-1 font-mono text-2xl font-semibold text-zinc-50 tabular-nums">
                {sheet.passivePerception}
              </div>
              <div className="text-[10px] text-zinc-500">Wisdom (Perception)</div>
            </div>
            <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 px-4 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
                Passive Insight
              </div>
              <div className="mt-1 font-mono text-2xl font-semibold text-zinc-50 tabular-nums">
                {sheet.passiveInsight}
              </div>
              <div className="text-[10px] text-zinc-500">Wisdom (Insight)</div>
            </div>
            <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 px-4 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
                Passive Investigation
              </div>
              <div className="mt-1 font-mono text-2xl font-semibold text-zinc-50 tabular-nums">
                {sheet.passiveInvestigation}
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
                    className="flex items-center justify-between border-b border-zinc-800/50 py-1.5 text-xs"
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
                      {skill.advantage && (
                        <span
                          title={
                            skill.advantageReason
                              ? `Advantage (${skill.advantageReason})`
                              : 'Advantage'
                          }
                          className="rounded border border-zinc-400 bg-zinc-800 px-1 font-mono text-[9px] text-zinc-100"
                        >
                          Adv
                        </span>
                      )}
                      {skill.disadvantage && (
                        <span
                          title={
                            skill.disadvantageReason
                              ? `Disadvantage (${skill.disadvantageReason})`
                              : 'Disadvantage'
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
              })}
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
                    {sheet.senses.length > 0 ? (
                      sheet.senses.map((s) => (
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
                    {sheet.proficiencies.languages.length > 0 ? (
                      sheet.proficiencies.languages.map((lang) => (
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
                <div>
                  <dt className="text-[11px] font-medium text-zinc-500">Tools &amp; Instruments</dt>
                  <dd className="text-zinc-300">
                    {sheet.proficiencies.tools.length > 0
                      ? sheet.proficiencies.tools.join(', ')
                      : 'None'}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      )}

      {/* Edit Mode Core Grid: Saves / Active Mechanics / Proficiencies | Skills */}
      {!isPlayMode && (
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-5">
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
                            save.advantageReason
                              ? `Advantage (${save.advantageReason})`
                              : 'Advantage'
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
                    {note.subItems && note.subItems.length > 0 && (
                      <ul className="mt-1.5 space-y-1 border-t border-zinc-800/80 pt-1.5">
                        {note.subItems.map((sub, idx) => (
                          <li
                            key={`${note.featureId}-esub-${idx}`}
                            className="text-[11px] leading-snug text-zinc-400"
                          >
                            <span className="font-medium text-zinc-200">{sub.label}:</span>{' '}
                            {sub.effect}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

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
              <div>
                <dt className="text-[11px] font-medium text-zinc-500">Tools &amp; Instruments</dt>
                <dd className="text-zinc-300">
                  {sheet.proficiencies.tools.length > 0
                    ? sheet.proficiencies.tools.join(', ')
                    : 'None'}
                </dd>
              </div>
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
                    {skill.advantage && (
                      <span
                        title={
                          skill.advantageReason
                            ? `Advantage (${skill.advantageReason})`
                            : 'Advantage'
                        }
                        className="rounded border border-zinc-400 bg-zinc-800 px-1 font-mono text-[9px] text-zinc-100"
                      >
                        Adv
                      </span>
                    )}
                    {skill.disadvantage && (
                      <span
                        title={
                          skill.disadvantageReason
                            ? `Disadvantage (${skill.disadvantageReason})`
                            : 'Disadvantage'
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
            })}
          </div>
        </div>
      </div>
      )}

      {/* Play Mode "All" Section Heading: Spellcasting */}
      {isAllPlayView && sheet.spellcasting.enabled && (
        <div className="flex items-center gap-2 pt-2">
          <Sparkles className="h-3.5 w-3.5 text-zinc-500" />
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
            Spellcasting
          </h2>
          <div className="h-px flex-1 bg-zinc-800/90" />
        </div>
      )}

      {/* Spellcasting + Clickable Slot Pips + Rituals Only Filter + Expandable Spell Drawers */}
      {isPlayMode && playTab === 'spellcasting' && !sheet.spellcasting.enabled && (
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-8 text-center">
          <Sparkles className="mx-auto h-5 w-5 text-zinc-600" />
          <p className="mt-2 text-xs font-medium text-zinc-300">No Spellcasting Unlocked</p>
          <p className="mt-1 text-[11px] text-zinc-500">
            {readOnly
              ? 'This character has no spellcasting features unlocked.'
              : 'Switch to Edit Mode to add a spellcasting class, feat, or magic item with attached spells.'}
          </p>
        </div>
      )}

      {showSpellcastingSection && sheet.spellcasting.enabled && (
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
              leveled spell targeting an ally lets 1 targeted ally use their Reaction to make 1
              weapon attack.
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
              <strong className="font-medium text-zinc-200">Awakened Spellbook:</strong> Swap a
              leveled Wizard spell&apos;s damage type to any damage type appearing in another
              spellbook spell of the same level.
            </div>
          )}

          {sheet.subclassMeta.graviturgyWizard?.hasGravityWell && (
            <div className="mb-3 rounded-md border border-zinc-800 bg-zinc-950/70 px-3 py-1.5 text-[11px] text-zinc-400">
              <strong className="font-medium text-zinc-200">Gravity Well:</strong> Whenever you cast
              a spell on a creature that hits, fails a save, or is willing, move it 5 ft to an
              unoccupied space.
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
                            concentratingSpell={sheet.state.concentratingSpell}
                            onToggleConcentration={onToggleConcentration}
                            showCastButton={isPlayMode}
                            castMode="cantrip"
                            readOnly={readOnly}
                            castBlockedReason={spellcastingBlockTooltip}
                            discipleOfLife={Boolean(sheet.subclassMeta.lifeDomainDisciple)}
                            graveMaxHeal={Boolean(sheet.subclassMeta.graveDomain)}
                            deathReaper={Boolean(sheet.subclassMeta.deathDomain)}
                            alchemicalSavantBonus={
                              sheet.subclassMeta.alchemist?.alchemicalSavantBonus ?? null
                            }
                            arcaneFirearmActive={Boolean(
                              sheet.subclassMeta.artillerist?.arcaneFirearmActive
                            )}
                            radiantSoulBonus={
                              sheet.subclassMeta.celestialWarlock?.radiantSoulBonus ?? null
                            }
                            empoweredEvocationBonus={
                              sheet.subclassMeta.evocationWizard?.empoweredIntBonus ?? null
                            }
                            potentSpellcastingBonus={
                              sheet.cantripBonuses.find(
                                (cb) => cb.className.toLowerCase() === sp.className.toLowerCase()
                              ) ?? null
                            }
                            characterLevel={sheet.totalLevel}
                            onCastSpell={onCastSpell}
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
                            concentratingSpell={sheet.state.concentratingSpell}
                            onToggleConcentration={onToggleConcentration}
                            showCastButton={isPlayMode}
                            castMode={sp.level === 0 ? 'cantrip' : 'standard'}
                            allowRitualCast={
                              sheet.spellcasting.casters.find((c) => c.className === sp.className)
                                ?.canRitualCast ?? Boolean(sheet.spellcasting.canRitualCast)
                            }
                            readOnly={readOnly}
                            castBlockedReason={spellcastingBlockTooltip}
                            discipleOfLife={Boolean(sheet.subclassMeta.lifeDomainDisciple)}
                            graveMaxHeal={Boolean(sheet.subclassMeta.graveDomain)}
                            deathReaper={Boolean(sheet.subclassMeta.deathDomain)}
                            alchemicalSavantBonus={
                              sheet.subclassMeta.alchemist?.alchemicalSavantBonus ?? null
                            }
                            arcaneFirearmActive={Boolean(
                              sheet.subclassMeta.artillerist?.arcaneFirearmActive
                            )}
                            radiantSoulBonus={
                              sheet.subclassMeta.celestialWarlock?.radiantSoulBonus ?? null
                            }
                            empoweredEvocationBonus={
                              sheet.subclassMeta.evocationWizard?.empoweredIntBonus ?? null
                            }
                            potentSpellcastingBonus={
                              sheet.cantripBonuses.find(
                                (cb) => cb.className.toLowerCase() === sp.className.toLowerCase()
                              ) ?? null
                            }
                            characterLevel={sheet.totalLevel}
                            slotOptions={
                              sp.level > 0
                                ? castSlotOptionsByLevel[sp.level] ?? EMPTY_SLOT_OPTIONS
                                : EMPTY_SLOT_OPTIONS
                            }
                            onCastSpell={onCastSpell}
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
                        badge={`Arcanum Lv ${arc.arcanumLevel}`}
                        concentratingSpell={sheet.state.concentratingSpell}
                        onToggleConcentration={onToggleConcentration}
                        showCastButton={isPlayMode}
                        castMode="arcanum"
                        arcanumExpended={arc.expended}
                        readOnly={readOnly}
                        castBlockedReason={spellcastingBlockTooltip}
                        discipleOfLife={Boolean(sheet.subclassMeta.lifeDomainDisciple)}
                        radiantSoulBonus={
                          sheet.subclassMeta.celestialWarlock?.radiantSoulBonus ?? null
                        }
                        empoweredEvocationBonus={
                          sheet.subclassMeta.evocationWizard?.empoweredIntBonus ?? null
                        }
                        characterLevel={sheet.totalLevel}
                        onCastSpell={onCastSpell}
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
            (!ritualsOnly || displayedSpellbook.length > 0 || playCopySpellOpen) && (() => {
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
              const playCopyResults =
                playCopySpellOpen && wizardCopyableSpells
                  ? filterAndRankBySearch(
                      wizardCopyableSpells.filter(
                        (sp) =>
                          effectivePlayCopyLv === 'all' || sp.level === effectivePlayCopyLv
                      ),
                      playCopySearch,
                      (sp) => sp.name,
                      {
                        getSecondary: (sp) => `${sp.school} ${sp.source}`,
                        getBoost: (sp) => (sp.edition === sheet.state.ruleset ? 10 : 0),
                      }
                    )
                  : [];
              const savantSchool = sheet.spellcasting.wizardSavantSchool ?? null;
              const savantIs2024 = Boolean(sheet.spellcasting.wizardSavantIs2024);

              return (
                <div className="mt-3 rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-zinc-400">
                    <div className="flex flex-wrap items-center gap-2">
                      <span>
                        Wizard Spellbook{' '}
                        <span className="font-normal text-zinc-500">
                          (Prepared{' '}
                          {
                            sheet.spellcasting.wizardSpellbook.filter(
                              (s) => s.prepared && !s.alwaysPreparedReason
                            ).length
                          }
                          /{sheet.spellcasting.wizardPreparedLimit ?? 0})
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
                          {savantSchool && !savantIs2024
                            ? ` · ½ for ${savantSchool}`
                            : ''}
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
                          ? sheet.resources.find((r) => r.id === sp.signatureResourceId) ?? null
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
                                badge={
                                  !sp.prepared && sp.ritual
                                    ? 'Ritual · Unprepared'
                                    : undefined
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
                                onToggleSignatureResource={onSetResourceExpended}
                                concentratingSpell={sheet.state.concentratingSpell}
                                onToggleConcentration={onToggleConcentration}
                                showCastButton={isPlayMode}
                                castMode={spellbookCastMode}
                                allowRitualCast={!exceedsWizMax}
                                readOnly={readOnly}
                                castBlockedReason={spellcastingBlockTooltip}
                                discipleOfLife={Boolean(sheet.subclassMeta.lifeDomainDisciple)}
                                graveMaxHeal={Boolean(sheet.subclassMeta.graveDomain)}
                                deathReaper={Boolean(sheet.subclassMeta.deathDomain)}
                                alchemicalSavantBonus={
                                  sheet.subclassMeta.alchemist?.alchemicalSavantBonus ?? null
                                }
                                arcaneFirearmActive={Boolean(
                                  sheet.subclassMeta.artillerist?.arcaneFirearmActive
                                )}
                                radiantSoulBonus={
                                  sheet.subclassMeta.celestialWarlock?.radiantSoulBonus ?? null
                                }
                                empoweredEvocationBonus={
                                  sheet.subclassMeta.evocationWizard?.empoweredIntBonus ?? null
                                }
                                characterLevel={sheet.totalLevel}
                                slotOptions={
                                  sp.prepared && sp.level > 0
                                    ? castSlotOptionsByLevel[sp.level] ?? EMPTY_SLOT_OPTIONS
                                    : EMPTY_SLOT_OPTIONS
                                }
                                onCastSpell={onCastSpell}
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
                    ? sheet.resources.find((r) => r.id === sp.signatureResourceId) ?? null
                    : null;
                  return (
                    <ExpandableSpellRow
                      key={`${sp.subclassName}-${sp.id}`}
                      spell={sp}
                      badge={sp.subclassName}
                      freeCastBadge={sp.freeCastBadge}
                      freeCastTooltip={sp.freeCastTooltip}
                      spellMasteryAtWill={Boolean(sp.spellMasteryAtWill)}
                      signatureResource={
                        sigRes
                          ? { id: sigRes.id, remaining: sigRes.remaining, max: sigRes.max }
                          : null
                      }
                      onToggleSignatureResource={onSetResourceExpended}
                      concentratingSpell={sheet.state.concentratingSpell}
                      onToggleConcentration={onToggleConcentration}
                      showCastButton={isPlayMode}
                      castMode={sp.level === 0 ? 'cantrip' : 'standard'}
                      allowRitualCast={
                        sheet.spellcasting.casters.find((c) => c.className === sp.className)
                          ?.canRitualCast ?? Boolean(sheet.spellcasting.canRitualCast)
                      }
                      readOnly={readOnly}
                      castBlockedReason={spellcastingBlockTooltip}
                      discipleOfLife={Boolean(sheet.subclassMeta.lifeDomainDisciple)}
                      graveMaxHeal={Boolean(sheet.subclassMeta.graveDomain)}
                      deathReaper={Boolean(sheet.subclassMeta.deathDomain)}
                      alchemicalSavantBonus={
                        sheet.subclassMeta.alchemist?.alchemicalSavantBonus ?? null
                      }
                      arcaneFirearmActive={Boolean(
                        sheet.subclassMeta.artillerist?.arcaneFirearmActive
                      )}
                      radiantSoulBonus={
                        sheet.subclassMeta.celestialWarlock?.radiantSoulBonus ?? null
                      }
                      empoweredEvocationBonus={
                        sheet.subclassMeta.evocationWizard?.empoweredIntBonus ?? null
                      }
                      characterLevel={sheet.totalLevel}
                      slotOptions={
                        sp.level > 0
                          ? castSlotOptionsByLevel[sp.level] ?? EMPTY_SLOT_OPTIONS
                          : EMPTY_SLOT_OPTIONS
                      }
                      onCastSpell={onCastSpell}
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
                    badge={`${sp.subclassName} · Patron`}
                    castMode="none"
                    readOnly={readOnly}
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
                    badge={sp.sourceLabel}
                    rightNote={sp.usage}
                    concentratingSpell={sheet.state.concentratingSpell}
                    onToggleConcentration={onToggleConcentration}
                    showCastButton={isPlayMode}
                    castMode="innate"
                    allowRitualCast={/ritual/i.test(sp.usage ?? '')}
                    innateUsage={sp.usage}
                    readOnly={readOnly}
                    castBlockedReason={spellcastingBlockTooltip}
                    discipleOfLife={Boolean(sheet.subclassMeta.lifeDomainDisciple)}
                    graveMaxHeal={Boolean(sheet.subclassMeta.graveDomain)}
                    deathReaper={Boolean(sheet.subclassMeta.deathDomain)}
                    alchemicalSavantBonus={
                      sheet.subclassMeta.alchemist?.alchemicalSavantBonus ?? null
                    }
                    arcaneFirearmActive={Boolean(
                      sheet.subclassMeta.artillerist?.arcaneFirearmActive
                    )}
                    radiantSoulBonus={
                      sheet.subclassMeta.celestialWarlock?.radiantSoulBonus ?? null
                    }
                    empoweredEvocationBonus={
                      sheet.subclassMeta.evocationWizard?.empoweredIntBonus ?? null
                    }
                    characterLevel={sheet.totalLevel}
                    slotOptions={
                      sp.level > 0
                        ? castSlotOptionsByLevel[sp.level] ?? EMPTY_SLOT_OPTIONS
                        : EMPTY_SLOT_OPTIONS
                    }
                    onCastSpell={onCastSpell}
                  />
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Play Mode "All" Section Heading: Inventory */}
      {isAllPlayView && (
        <div className="flex items-center gap-2 pt-2">
          <Backpack className="h-3.5 w-3.5 text-zinc-500" />
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
            Inventory
          </h2>
          <div className="h-px flex-1 bg-zinc-800/90" />
        </div>
      )}

      {/* Play Mode Tab 4: Inventory */}
      {showInventorySection && (
        <PlayModeInventoryTab
          sheet={sheet}
          readOnly={readOnly}
          onUpdateCurrency={onUpdateCurrency}
          onToggleEquip={onToggleEquip}
          onToggleAttune={onToggleAttune}
          onToggleQuestItem={onToggleQuestItem}
          onUpdateItemQuantity={onUpdateItemQuantity}
          onQuickAddQuestItem={onQuickAddQuestItem}
        />
      )}

      {/* Play Mode "All" Section Heading: Notes & RP */}
      {isAllPlayView && (
        <div className="flex items-center gap-2 pt-2">
          <ScrollText className="h-3.5 w-3.5 text-zinc-500" />
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
            Notes &amp; RP
          </h2>
          <div className="h-px flex-1 bg-zinc-800/90" />
        </div>
      )}

      {/* Play Mode Tab 5: Notes & RP */}
      {showNotesSection && (
        <PlayModeNotesTab
          characterId={sheet.state.id}
          rpNotes={resolvedRpNotes}
          readOnly={readOnly}
          autoSaveStatus={notesAutoSaveStatus}
          onUpdateRpNotes={onUpdateRpNotes}
        />
      )}

      {/* Play Mode "All" Section Heading: Features */}
      {isAllPlayView && (
        <div className="flex items-center gap-2 pt-2">
          <Layers className="h-3.5 w-3.5 text-zinc-500" />
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
            Features
          </h2>
          <div className="h-px flex-1 bg-zinc-800/90" />
        </div>
      )}

      {/* Play Mode Tab 6: Defenses Card (Resistances / Immunities / Vulnerabilities) */}
      {isPlayMode && playTab === 'features' && (
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
          <h3 className="mb-2.5 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
            <Shield className="h-3.5 w-3.5 text-zinc-400" />
            Defenses
          </h3>
          {sheet.defenses.resistances.length === 0 &&
          sheet.defenses.immunities.length === 0 &&
          sheet.defenses.vulnerabilities.length === 0 &&
          sheet.defenses.conditionImmunities.length === 0 ? (
            <p className="text-xs text-zinc-500">
              No active damage resistances, immunities, vulnerabilities, or condition immunities.
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px]">
              {sheet.defenses.resistances.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                    Resist
                  </span>
                  {sheet.defenses.resistances.map((r) => (
                    <span
                      key={`fres-${r}`}
                      className="rounded border border-zinc-700/90 bg-zinc-950 px-2 py-0.5 text-[11px] font-medium text-zinc-200"
                    >
                      {r}
                    </span>
                  ))}
                </div>
              )}
              {sheet.defenses.immunities.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                    Immune
                  </span>
                  {sheet.defenses.immunities.map((im) => (
                    <span
                      key={`fimm-${im}`}
                      className="rounded border border-zinc-500 bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-100"
                    >
                      {im}
                    </span>
                  ))}
                </div>
              )}
              {sheet.defenses.vulnerabilities.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                    Vuln
                  </span>
                  {sheet.defenses.vulnerabilities.map((v) => (
                    <span
                      key={`fvul-${v}`}
                      className="rounded border border-zinc-600 bg-zinc-950 px-2 py-0.5 text-[11px] font-medium text-zinc-300"
                    >
                      {v}
                    </span>
                  ))}
                </div>
              )}
              {sheet.defenses.conditionImmunities.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                    Cond. Immune
                  </span>
                  {sheet.defenses.conditionImmunities.map((ci) => (
                    <span
                      key={`fci-${ci}`}
                      className="rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-[11px] font-medium text-zinc-200"
                    >
                      {ci}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Species Traits Accordion */}
      {showFeaturesSection && sheet.species && (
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

      {/* Features, Invocations & Feats Accordion */}
      {showFeaturesSection && (
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
          <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
            Features, Invocations &amp; Feats
          </h3>
          <AccordionList entries={featureAccordionEntries} />
        </div>
      )}

      {/* Short Rest Hit Dice Selector Modal */}
      {shortRestOpen && !readOnly && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
          onClick={() => setShortRestOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="short-rest-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-zinc-700 bg-zinc-950 p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2 border-b border-zinc-800/90 pb-3">
              <div>
                <div className="flex items-center gap-1.5">
                  <Sun className="h-4 w-4 text-zinc-200" />
                  <h3
                    id="short-rest-modal-title"
                    className="text-sm font-semibold text-zinc-100"
                  >
                    Short Rest
                  </h3>
                </div>
                <p className="mt-0.5 text-[11px] text-zinc-500">
                  Spend Hit Dice to recover HP, then restore Pact Magic &amp; short-rest resources.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShortRestOpen(false)}
                aria-label="Close Short Rest dialog"
                className="rounded p-1 text-zinc-500 transition hover:bg-zinc-900 hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Current HP & CON Mod Strip */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800/90 bg-zinc-900/40 px-3 py-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-zinc-500">Current HP</span>
                <span className="font-mono font-semibold text-zinc-100 tabular-nums">
                  {sheet.currentHp} / {sheet.maxHp}
                </span>
              </div>
              <div className="flex items-center gap-2 font-mono text-[11px] text-zinc-400">
                <span>CON {formatSigned(sheet.abilities.con.modifier)}/die</span>
                <span className="text-zinc-600">·</span>
                <span>min {sheet.state.ruleset === '2024' ? '1' : '0'}/die</span>
              </div>
            </div>

            {/* Hit Dice Pools Grouped by Die Size */}
            <div className="mt-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span className="font-medium uppercase tracking-[0.06em] text-zinc-500">
                  Spend Hit Dice
                </span>
                <span className="font-mono text-[10px] text-zinc-500">
                  {totalRemainingHitDice} available
                </span>
              </div>

              {sheet.hitDicePools.length === 0 || totalRemainingHitDice === 0 ? (
                <p className="rounded-lg border border-zinc-800/80 bg-zinc-900/30 px-3 py-2.5 text-[11px] text-zinc-500">
                  No remaining Hit Dice available. Completing this Short Rest will still restore
                  Pact Magic slots and short-rest resources.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {sheet.hitDicePools.map((pool) => {
                    const chosen = Math.min(
                      pool.remaining,
                      Math.max(0, shortRestCounts[pool.die] ?? 0)
                    );
                    return (
                      <div
                        key={pool.die}
                        className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800/90 bg-zinc-900/35 px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-mono font-semibold text-zinc-100">{pool.die}</span>
                          <span className="ml-2 font-mono text-[11px] text-zinc-500 tabular-nums">
                            {pool.remaining} / {pool.total} left
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={chosen <= 0}
                            aria-label={`Spend fewer ${pool.die}`}
                            onClick={() => adjustShortRestDie(pool.die, pool.remaining, -1)}
                            className="h-6 w-6 rounded border border-zinc-800 bg-zinc-950 font-mono text-xs text-zinc-200 transition hover:border-zinc-600 disabled:opacity-30"
                          >
                            −
                          </button>
                          <span className="w-6 text-center font-mono text-xs font-semibold text-zinc-100 tabular-nums">
                            {chosen}
                          </span>
                          <button
                            type="button"
                            disabled={chosen >= pool.remaining}
                            aria-label={`Spend more ${pool.die}`}
                            onClick={() => adjustShortRestDie(pool.die, pool.remaining, 1)}
                            className="h-6 w-6 rounded border border-zinc-800 bg-zinc-950 font-mono text-xs text-zinc-200 transition hover:border-zinc-600 disabled:opacity-30"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Roll Selected or Manual Total */}
            {totalShortRestDiceSelected > 0 && (
              <div className="mt-3 space-y-2.5 rounded-lg border border-zinc-800/90 bg-zinc-900/35 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleRollShortRestDice}
                    className="inline-flex items-center gap-1.5 rounded-md border border-zinc-600 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-100 transition hover:border-zinc-400 hover:bg-zinc-800"
                  >
                    <Dices className="h-3.5 w-3.5" />
                    Roll Selected ({totalShortRestDiceSelected})
                  </button>

                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor="short-rest-manual-total"
                      className="text-[11px] text-zinc-500"
                    >
                      or Manual HP:
                    </label>
                    <input
                      id="short-rest-manual-total"
                      type="number"
                      min={0}
                      value={shortRestManualTotal}
                      onChange={(e) => {
                        setShortRestManualTotal(e.target.value);
                        if (e.target.value.trim() !== '') setShortRestRollResult(null);
                      }}
                      placeholder="0"
                      className="w-16 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-center font-mono text-xs text-zinc-100 outline-none focus:border-zinc-500"
                    />
                  </div>
                </div>

                {shortRestRollResult && (
                  <div className="space-y-0.5 rounded border border-zinc-800 bg-zinc-950/90 px-2.5 py-2 font-mono text-[10px] text-zinc-300">
                    {shortRestRollResult.lines.map((line, i) => (
                      <div key={i}>{line}</div>
                    ))}
                  </div>
                )}

                {effectiveShortRestHeal !== null && (
                  <div className="flex items-center justify-between border-t border-zinc-800/80 pt-2 text-xs">
                    <span className="text-zinc-400">HP After Rest</span>
                    <span className="font-mono font-semibold text-zinc-100 tabular-nums">
                      {sheet.currentHp} → {Math.min(sheet.maxHp, sheet.currentHp + effectiveShortRestHeal)}{' '}
                      / {sheet.maxHp}
                      {sheet.currentHp + effectiveShortRestHeal > sheet.maxHp && (
                        <span className="ml-1 font-normal text-[10px] text-zinc-500">(capped)</span>
                      )}
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="mt-4 flex items-center justify-end gap-2 border-t border-zinc-800/90 pt-3">
              <button
                type="button"
                onClick={() => setShortRestOpen(false)}
                className="rounded-md border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCompleteShortRest}
                className="inline-flex items-center gap-1.5 rounded-md bg-zinc-100 px-3.5 py-1.5 text-xs font-medium text-zinc-950 transition hover:bg-white"
              >
                <Sun className="h-3.5 w-3.5" />
                {totalShortRestDiceSelected > 0 && effectiveShortRestHeal === null
                  ? 'Roll & Complete Short Rest'
                  : 'Complete Short Rest'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
