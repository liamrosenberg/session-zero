import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, BookOpen, Dices, Filter, Lock, Plus, Search, X } from 'lucide-react';
import type { AbilityKey, CompendiumData, CompendiumItem, Ruleset } from '../types/compendium';
import type {
  AsiChoiceValue,
  BackgroundAbilityBonusChoice,
  CharacterSheet,
  CharacterState,
  CurrencyPouch,
  CustomItemDefinition,
  HpMethod,
} from '../types/character';
import { ABILITY_ORDER, ABILITY_SHORT, formatSigned } from '../engine/constants';
import {
  collectAvailableSources,
  getCoreSourcesForRuleset,
  getEditionSources,
  getSourceLabel,
  isSourceAllowed,
  resolveEffectiveSourceSet,
  selectEntriesForRuleset,
} from '../data/sources';
import { filterAndRankBySearch } from '../utils/search';
import { ChoiceSlotCard } from './ChoiceSlotCard';
import { InventoryPanel } from './InventoryPanel';
import { WildShapeKnownFormsSection } from './WildShapeKnownFormsSection';
import {
  DIVINE_SOUL_AFFINITIES,
  GENIE_KINDS,
  LAND_TERRAINS_2014,
  LAND_TERRAINS_2024,
  VESTIGE_COMPANION_TYPES,
  VESTIGE_DOMAINS,
  getEffectiveSubclassUnlockLevel,
  type DivineSoulAffinityKey,
  type GenieKindKey,
  type VestigeCompanionType,
  type VestigeDomainKey,
} from '../engine/subclassMechanics';
import {
  computeWizardSpellbookBudget,
  getWizardSpellBudgetBlockReason,
} from '../engine/spellCasting';
import { resolveSheetChoiceSlots } from '../engine/choiceSlots';

interface BuilderPaneProps {
  state: CharacterState;
  sheet: CharacterSheet;
  compendium: CompendiumData;
  /** Optional campaign-enforced sourcebook allowlist (null/undefined = all allowed) */
  campaignAllowedSources?: string[] | null;
  campaignName?: string | null;
  onChangeRuleset: (ruleset: Ruleset) => void;
  onPatchState: (patch: Partial<CharacterState>) => void;
  onChangeSpecies: (speciesId: string | null) => void;
  onChangeSpeciesSubOption: (subOptionId: string | null) => void;
  onChangeBackground: (backgroundId: string | null) => void;
  onUpdateClassEntry: (
    index: number,
    patch: { classId?: string; subclassId?: string | null; level?: number }
  ) => void;
  onAddClass: () => void;
  onRemoveClass: (index: number) => void;
  onChangeAbility: (ability: AbilityKey, value: number) => void;
  onApplyStandardArray: () => void;
  onUpdateHpMethod: (method: HpMethod) => void;
  onUpdateHpRoll: (levelIndex: number, roll: number) => void;
  onRollAllHp: () => void;
  onUpdateCustomBaseHp: (val: number | null) => void;
  onAddItem: (item: CompendiumItem) => void;
  onCreateCustomItem: (
    item: CustomItemDefinition,
    quantity: number,
    equipImmediately: boolean
  ) => void;
  onUpdateCustomItem: (
    instanceId: string,
    item: CustomItemDefinition,
    quantity: number
  ) => void;
  onToggleEquip: (instanceId: string, item: CompendiumItem | undefined) => void;
  onToggleAttune: (instanceId: string) => void;
  onTogglePactWeapon: (instanceId: string) => void;
  onToggleWeaponBond: (instanceId: string) => void;
  onImportStartingEquipment: (
    items: Array<{ name: string; quantity: number }>,
    goldCp: number,
    label: string
  ) => void;
  onUpdateQuantity: (instanceId: string, delta: number) => void;
  onRemoveItem: (instanceId: string) => void;
  onUpdateCurrency: (key: keyof CurrencyPouch, value: number) => void;
  onToggleSelection: (
    slotId: string,
    optionId: string,
    maxSelections: number,
    disabledOptionIds?: string[]
  ) => void;
  onUpdateAsi: (slotId: string, value: AsiChoiceValue) => void;
  onUpdateBackgroundAbility: (value: BackgroundAbilityBonusChoice) => void;
  onUpdateBonusFeatAbility: (ability: AbilityKey) => void;
  onAddWizardSpellbook: (spellId: string) => void;
  onRemoveWizardSpellbook: (spellId: string) => void;
  onMoveWizardLevelUpToCopied?: (spellId: string) => void;
  onAddCopiedSpell: (spellId: string) => void;
  onRemoveCopiedSpell: (spellId: string) => void;
}

export function BuilderPane({
  state,
  sheet,
  compendium,
  campaignAllowedSources = null,
  campaignName = null,
  onChangeRuleset,
  onPatchState,
  onChangeSpecies,
  onChangeSpeciesSubOption,
  onChangeBackground,
  onUpdateClassEntry,
  onAddClass,
  onRemoveClass,
  onChangeAbility,
  onApplyStandardArray,
  onUpdateHpMethod,
  onUpdateHpRoll,
  onRollAllHp,
  onUpdateCustomBaseHp,
  onAddItem,
  onCreateCustomItem,
  onUpdateCustomItem,
  onToggleEquip,
  onToggleAttune,
  onTogglePactWeapon,
  onToggleWeaponBond,
  onImportStartingEquipment,
  onUpdateQuantity,
  onRemoveItem,
  onUpdateCurrency,
  onToggleSelection,
  onUpdateAsi,
  onUpdateBackgroundAbility,
  onUpdateBonusFeatAbility,
  onAddWizardSpellbook,
  onRemoveWizardSpellbook,
  onMoveWizardLevelUpToCopied,
  onAddCopiedSpell,
  onRemoveCopiedSpell,
}: BuilderPaneProps) {
  const [spellbookSearch, setSpellbookSearch] = useState('');
  const [spellbookOpen, setSpellbookOpen] = useState(false);
  const [spellbookLevelFilter, setSpellbookLevelFilter] = useState<'all' | number>('all');
  const [copiedSpellSearch, setCopiedSpellSearch] = useState('');
  const [copiedSpellOpen, setCopiedSpellOpen] = useState(false);
  const [copiedSpellLevelFilter, setCopiedSpellLevelFilter] = useState<'all' | number>('all');
  const [sourcesPopoverOpen, setSourcesPopoverOpen] = useState(false);
  const [personalSources, setPersonalSources] = useState<string[] | null>(null);
  const [abilityDrafts, setAbilityDrafts] = useState<Partial<Record<AbilityKey, string>>>({});
  const [hpRollDrafts, setHpRollDrafts] = useState<Record<number, string>>({});
  const [customHpDraft, setCustomHpDraft] = useState<string | null>(null);

  const commitAbilityDraft = (ab: AbilityKey) => {
    const raw = abilityDrafts[ab];
    setAbilityDrafts((prev) => {
      if (!(ab in prev)) return prev;
      const copy = { ...prev };
      delete copy[ab];
      return copy;
    });
    if (raw === undefined) return;
    const trimmed = raw.trim();
    if (trimmed === '') return;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return;
    onChangeAbility(ab, Math.max(1, Math.min(20, Math.floor(parsed))));
  };

  const commitHpRollDraft = (idx: number, hitDie: number) => {
    const raw = hpRollDrafts[idx];
    setHpRollDrafts((prev) => {
      if (!(idx in prev)) return prev;
      const copy = { ...prev };
      delete copy[idx];
      return copy;
    });
    if (raw === undefined) return;
    const trimmed = raw.trim();
    if (trimmed === '') return;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return;
    onUpdateHpRoll(idx, Math.max(1, Math.min(hitDie, Math.floor(parsed))));
  };

  const commitCustomHpDraft = () => {
    const raw = customHpDraft;
    setCustomHpDraft(null);
    if (raw === null) return;
    const trimmed = raw.trim();
    if (trimmed === '') return;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return;
    onUpdateCustomBaseHp(Math.max(1, Math.floor(parsed)));
  };
  const sourcesPopoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!sourcesPopoverOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (sourcesPopoverRef.current && !sourcesPopoverRef.current.contains(e.target as Node)) {
        setSourcesPopoverOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSourcesPopoverOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [sourcesPopoverOpen]);

  const availableSources = useMemo(() => collectAvailableSources(compendium), [compendium]);

  const {
    effectiveSet: effectiveSourceSet,
    permittedSources,
    permittedUpperSet,
    isCampaignRestricted,
    isPersonallyFiltered,
  } = useMemo(
    () => resolveEffectiveSourceSet(availableSources, campaignAllowedSources, personalSources),
    [availableSources, campaignAllowedSources, personalSources]
  );

  const optionSourceMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of compendium.feats) if (f.source) map.set(f.id, f.source);
    for (const sp of compendium.spells) if (sp.source) map.set(sp.id, sp.source);
    for (const opt of compendium.optionalFeatures ?? []) if (opt.source) map.set(opt.id, opt.source);
    for (const it of compendium.items) if (it.source) map.set(it.id, it.source);
    return map;
  }, [compendium.feats, compendium.spells, compendium.optionalFeatures, compendium.items]);

  const togglePersonalSource = (code: string) => {
    const upper = code.toUpperCase();
    if (isCampaignRestricted && !permittedUpperSet.has(upper)) return;
    const currentList =
      personalSources !== null
        ? personalSources.filter((s) => !isCampaignRestricted || permittedUpperSet.has(s.toUpperCase()))
        : [...permittedSources];
    const exists = currentList.some((s) => s.toUpperCase() === upper);
    const next = exists
      ? currentList.filter((s) => s.toUpperCase() !== upper)
      : [...currentList, code];
    if (next.length >= permittedSources.length) {
      setPersonalSources(null);
    } else {
      setPersonalSources(next);
    }
  };

  const applyCoreSourcesPreset = () => {
    const core = getCoreSourcesForRuleset(state.ruleset);
    const filteredCore = isCampaignRestricted
      ? core.filter((c) => permittedUpperSet.has(c.toUpperCase()))
      : core;
    const matchingAvailable = availableSources.filter((s) =>
      filteredCore.some((c) => c.toUpperCase() === s.toUpperCase())
    );
    setPersonalSources(matchingAvailable.length > 0 ? matchingAvailable : []);
  };

  const applyEditionSourcesPreset = (edition: '2014' | '2024') => {
    const editionList = getEditionSources(
      availableSources,
      edition,
      compendium.manifest?.sources2024
    );
    const permittedEdition = isCampaignRestricted
      ? editionList.filter((s) => permittedUpperSet.has(s.toUpperCase()))
      : editionList;
    if (permittedEdition.length === permittedSources.length) {
      setPersonalSources(null);
    } else {
      setPersonalSources(permittedEdition);
    }
  };

  const isEditionPresetActive = (edition: '2014' | '2024'): boolean => {
    if (!isPersonallyFiltered) return false;
    const editionList = getEditionSources(
      availableSources,
      edition,
      compendium.manifest?.sources2024
    );
    const target = isCampaignRestricted
      ? editionList.filter((s) => permittedUpperSet.has(s.toUpperCase()))
      : editionList;
    if (target.length === 0 || target.length !== effectiveSourceSet.size) return false;
    return target.every((s) => effectiveSourceSet.has(s.toUpperCase()));
  };

  const [nameDraft, setNameDraft] = useState(state.name);
  const [customLanguageDraft, setCustomLanguageDraft] = useState('');
  const nameDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingNameRef = useRef<string | null>(null);
  const prevCharIdForNameRef = useRef(state.id);
  const onPatchStateRef = useRef(onPatchState);
  onPatchStateRef.current = onPatchState;

  const flushNameDraft = () => {
    if (nameDebounceRef.current !== null) {
      clearTimeout(nameDebounceRef.current);
      nameDebounceRef.current = null;
    }
    if (pendingNameRef.current !== null) {
      const nextName = pendingNameRef.current;
      pendingNameRef.current = null;
      onPatchStateRef.current({ name: nextName });
    }
  };

  useEffect(() => {
    if (prevCharIdForNameRef.current !== state.id) {
      prevCharIdForNameRef.current = state.id;
      if (nameDebounceRef.current !== null) {
        clearTimeout(nameDebounceRef.current);
        nameDebounceRef.current = null;
      }
      pendingNameRef.current = null;
      setNameDraft(state.name);
      return;
    }
    if (pendingNameRef.current === null) {
      setNameDraft((prev) => (prev === state.name ? prev : state.name));
    }
  }, [state.id, state.name]);

  useEffect(() => {
    return () => {
      if (nameDebounceRef.current !== null) {
        clearTimeout(nameDebounceRef.current);
        nameDebounceRef.current = null;
      }
      if (pendingNameRef.current !== null) {
        const nextName = pendingNameRef.current;
        pendingNameRef.current = null;
        onPatchStateRef.current({ name: nextName });
      }
    };
  }, []);

  const handleNameInputChange = (val: string) => {
    setNameDraft(val);
    pendingNameRef.current = val;
    if (nameDebounceRef.current !== null) {
      clearTimeout(nameDebounceRef.current);
    }
    nameDebounceRef.current = setTimeout(() => {
      nameDebounceRef.current = null;
      flushNameDraft();
    }, 250);
  };

  const editionClasses = useMemo(
    () => compendium.classes.filter((c) => c.edition === state.ruleset),
    [compendium.classes, state.ruleset]
  );
  const editionRaces = useMemo(
    () =>
      [...selectEntriesForRuleset(compendium.races, state.ruleset)].sort(
        (a, b) => a.name.localeCompare(b.name) || a.source.localeCompare(b.source)
      ),
    [compendium.races, state.ruleset]
  );
  const editionBackgrounds = useMemo(
    () =>
      [...selectEntriesForRuleset(compendium.backgrounds, state.ruleset)].sort(
        (a, b) => a.name.localeCompare(b.name) || a.source.localeCompare(b.source)
      ),
    [compendium.backgrounds, state.ruleset]
  );
  const editionFeats = useMemo(
    () =>
      [...selectEntriesForRuleset(compendium.feats, state.ruleset)].sort(
        (a, b) => a.name.localeCompare(b.name) || a.source.localeCompare(b.source)
      ),
    [compendium.feats, state.ruleset]
  );

  const visibleRaces = useMemo(
    () =>
      editionRaces.filter(
        (r) => r.id === sheet.state.speciesId || isSourceAllowed(r.source, effectiveSourceSet)
      ),
    [editionRaces, sheet.state.speciesId, effectiveSourceSet]
  );

  const visibleBackgrounds = useMemo(
    () =>
      editionBackgrounds.filter(
        (b) => b.id === sheet.state.backgroundId || isSourceAllowed(b.source, effectiveSourceSet)
      ),
    [editionBackgrounds, sheet.state.backgroundId, effectiveSourceSet]
  );

  // Standard gear matches active ruleset; Magic Items include cross-edition items (preferring active edition when names collide)
  // Both respect the active sourcebook filter.
  const catalogItems = useMemo(() => {
    const standard = compendium.items.filter(
      (i) => !i.isMagic && i.edition === state.ruleset && isSourceAllowed(i.source, effectiveSourceSet)
    );
    const magicByName = new Map<string, CompendiumItem>();
    for (const item of compendium.items) {
      if (!item.isMagic) continue;
      if (!isSourceAllowed(item.source, effectiveSourceSet)) continue;
      const key = item.name.toLowerCase();
      const existing = magicByName.get(key);
      if (!existing || (item.edition === state.ruleset && existing.edition !== state.ruleset)) {
        magicByName.set(key, item);
      }
    }
    const magic = [...magicByName.values()].sort((a, b) => a.name.localeCompare(b.name));
    return [...standard, ...magic];
  }, [compendium.items, state.ruleset, effectiveSourceSet]);

  const wizardMaxSpellLevel = sheet.spellcasting.wizardMaxSpellLevel ?? 1;

  // Precomputed Sorcerer Clockwork Soul / Aberrant Mind Bonus Spell Swap metadata from CharacterSheet
  const sorcererBonusSwapMeta = sheet.sorcererBonusSwapMeta ?? null;
  const effectiveSpellbookLevelFilter =
    spellbookLevelFilter !== 'all' && spellbookLevelFilter > wizardMaxSpellLevel
      ? 'all'
      : spellbookLevelFilter;
  const effectiveCopiedLevelFilter =
    copiedSpellLevelFilter !== 'all' && copiedSpellLevelFilter > wizardMaxSpellLevel
      ? 'all'
      : copiedSpellLevelFilter;

  const wizardEligibleBaseSpells = useMemo(() => {
    if (!sheet.spellcasting.wizardClassId || (!spellbookOpen && !copiedSpellOpen)) return [];
    const inBook = new Set(sheet.spellcasting.wizardSpellbook.map((s) => s.id));
    return selectEntriesForRuleset(compendium.spells, state.ruleset, effectiveSourceSet).filter(
      (sp) => {
        if (sp.level < 1 || sp.level > wizardMaxSpellLevel) return false;
        if (sp.classes.length > 0 && !sp.classes.includes('wizard')) return false;
        if (inBook.has(sp.id)) return false;
        return true;
      }
    );
  }, [
    compendium.spells,
    state.ruleset,
    effectiveSourceSet,
    sheet.spellcasting.wizardClassId,
    sheet.spellcasting.wizardSpellbook,
    wizardMaxSpellLevel,
    spellbookOpen,
    copiedSpellOpen,
  ]);

  const wizardLevelUpCatalog = useMemo(() => {
    if (!spellbookOpen) return [];
    const byLevel =
      effectiveSpellbookLevelFilter === 'all'
        ? wizardEligibleBaseSpells
        : wizardEligibleBaseSpells.filter((sp) => sp.level === effectiveSpellbookLevelFilter);
    return filterAndRankBySearch(byLevel, spellbookSearch, (sp) => sp.name, {
      getSecondary: (sp) => `${sp.school} ${sp.source}`,
      getBoost: (sp) => (sp.edition === state.ruleset ? 10 : 0),
    });
  }, [
    spellbookOpen,
    wizardEligibleBaseSpells,
    effectiveSpellbookLevelFilter,
    spellbookSearch,
    state.ruleset,
  ]);

  const wizardCopiedCatalog = useMemo(() => {
    if (!copiedSpellOpen) return [];
    const byLevel =
      effectiveCopiedLevelFilter === 'all'
        ? wizardEligibleBaseSpells
        : wizardEligibleBaseSpells.filter((sp) => sp.level === effectiveCopiedLevelFilter);
    return filterAndRankBySearch(byLevel, copiedSpellSearch, (sp) => sp.name, {
      getSecondary: (sp) => `${sp.school} ${sp.source}`,
      getBoost: (sp) => (sp.edition === state.ruleset ? 10 : 0),
    });
  }, [
    copiedSpellOpen,
    wizardEligibleBaseSpells,
    effectiveCopiedLevelFilter,
    copiedSpellSearch,
    state.ruleset,
  ]);

  const activeSpecies = editionRaces.find((r) => r.id === sheet.state.speciesId) ?? null;
  const activeBackground =
    editionBackgrounds.find((b) => b.id === sheet.state.backgroundId) ?? null;
  const startingClass =
    editionClasses.find((c) => c.id === sheet.state.classes[0]?.classId) ?? null;
  const remainingLevelBudget = 20 - sheet.totalLevel;

  const resolvedChoiceSlots = useMemo(() => resolveSheetChoiceSlots(sheet), [sheet]);

  const backgroundAbilitySlot = useMemo(
    () => resolvedChoiceSlots.find((s) => s.kind === 'background-ability') ?? null,
    [resolvedChoiceSlots]
  );

  const remainingChoiceSlots = useMemo(
    () => resolvedChoiceSlots.filter((s) => s.kind !== 'background-ability'),
    [resolvedChoiceSlots]
  );

  const handleSlotToggleSelection = useCallback(
    (slotId: string, optionId: string, maxSelections: number) => {
      const slotMeta = resolvedChoiceSlots.find((s) => s.id === slotId);
      const disabledOptionIds = (slotMeta?.options ?? [])
        .filter((o) => o.disabled)
        .map((o) => o.id);
      onToggleSelection(slotId, optionId, maxSelections, disabledOptionIds);
    },
    [resolvedChoiceSlots, onToggleSelection]
  );

  const formatSpeciesMeta = () => {
    if (!sheet.species) return null;
    const parts: string[] = [sheet.species.size, `${sheet.species.speed.walk} ft`];
    if (sheet.species.speed.fly) parts.push(`Fly ${sheet.species.speed.fly} ft`);
    if (sheet.species.speed.swim) parts.push(`Swim ${sheet.species.speed.swim} ft`);
    if (sheet.species.darkvision) parts.push(`Darkvision ${sheet.species.darkvision} ft`);
    return parts.join(' · ');
  };

  return (
    <section className="space-y-4">
      {/* Identity, Ruleset, Species (+ Sub-Option/Lineage) & Background */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              Character
            </h2>
            {sheet.multiclassWarnings.length > 0 && (
              <span
                title={sheet.multiclassWarnings.join(' · ')}
                className="inline-flex items-center gap-1 rounded border border-zinc-600 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-zinc-200"
              >
                <AlertTriangle className="h-2.5 w-2.5 text-zinc-300" />
                <span>
                  {sheet.multiclassWarnings.length} Multiclass{' '}
                  {sheet.multiclassWarnings.length === 1 ? 'Warning' : 'Warnings'}
                </span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Compact Sourcebook Filter Popover */}
            <div ref={sourcesPopoverRef} className="relative">
              <button
                type="button"
                onClick={() => setSourcesPopoverOpen((v) => !v)}
                aria-expanded={sourcesPopoverOpen}
                title={
                  isCampaignRestricted
                    ? `Campaign restricted to ${permittedSources.length} sourcebooks`
                    : 'Filter editor pickers by sourcebook'
                }
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                  sourcesPopoverOpen || isCampaignRestricted || isPersonallyFiltered
                    ? 'border-zinc-500 bg-zinc-800 text-zinc-100'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                }`}
              >
                {isCampaignRestricted ? (
                  <Lock className="h-3 w-3 text-zinc-200" />
                ) : (
                  <Filter className="h-3 w-3" />
                )}
                <span>Sources</span>
                <span className="font-mono text-[10px] text-zinc-300">
                  {!isCampaignRestricted && !isPersonallyFiltered
                    ? 'All'
                    : `${effectiveSourceSet.size}/${availableSources.length}`}
                </span>
              </button>

              {sourcesPopoverOpen && (
                <div className="absolute right-0 top-full z-40 mt-1.5 w-[min(20rem,calc(100vw-2rem))] rounded-xl border border-zinc-700 bg-zinc-950 p-3.5 shadow-2xl">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-xs font-semibold text-zinc-100">Sourcebooks</h3>
                        {isCampaignRestricted && (
                          <span className="inline-flex items-center gap-1 rounded border border-zinc-600 bg-zinc-800 px-1.5 py-0.2 font-mono text-[9px] font-medium uppercase text-zinc-100">
                            <Lock className="h-2.5 w-2.5" />
                            Campaign Restricted
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[10px] text-zinc-500">
                        {isCampaignRestricted
                          ? `DM restricted ${campaignName ?? 'this campaign'} to ${permittedSources.length} sourcebook${permittedSources.length === 1 ? '' : 's'}. You can narrow further below.`
                          : 'Filter Species, Classes, Subclasses, Backgrounds, Feats, Spells & Magic Items.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSourcesPopoverOpen(false)}
                      aria-label="Close sources filter"
                      className="rounded p-0.5 text-zinc-500 hover:text-zinc-200"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Quick Presets */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-b border-zinc-800/80 pb-2.5">
                    <button
                      type="button"
                      onClick={() => setPersonalSources(null)}
                      className={`rounded border px-2 py-0.5 text-[10px] font-medium transition ${
                        !isPersonallyFiltered
                          ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600'
                      }`}
                    >
                      {isCampaignRestricted ? 'All Permitted' : 'All'}
                    </button>
                    <button
                      type="button"
                      onClick={applyCoreSourcesPreset}
                      className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100"
                    >
                      Core Only ({state.ruleset})
                    </button>
                    <button
                      type="button"
                      onClick={() => applyEditionSourcesPreset('2024')}
                      className={`rounded border px-2 py-0.5 text-[10px] font-medium transition ${
                        isEditionPresetActive('2024')
                          ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600 hover:text-zinc-100'
                      }`}
                    >
                      All 2024
                    </button>
                    <button
                      type="button"
                      onClick={() => applyEditionSourcesPreset('2014')}
                      className={`rounded border px-2 py-0.5 text-[10px] font-medium transition ${
                        isEditionPresetActive('2014')
                          ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600 hover:text-zinc-100'
                      }`}
                    >
                      All 2014
                    </button>
                    <span className="ml-auto font-mono text-[10px] text-zinc-500">
                      {effectiveSourceSet.size} active
                    </span>
                  </div>

                  {/* Sourcebook Pills Grid */}
                  <div className="mt-2.5 flex max-h-52 flex-wrap gap-1.5 overflow-y-auto pr-1">
                    {availableSources.map((code) => {
                      const upper = code.toUpperCase();
                      const disallowedByCampaign =
                        isCampaignRestricted && !permittedUpperSet.has(upper);
                      const checked = !disallowedByCampaign && effectiveSourceSet.has(upper);
                      return (
                        <button
                          key={code}
                          type="button"
                          disabled={disallowedByCampaign}
                          onClick={() => togglePersonalSource(code)}
                          title={
                            disallowedByCampaign
                              ? `${getSourceLabel(code)} — Disallowed by campaign DM`
                              : getSourceLabel(code)
                          }
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] font-medium transition ${
                            disallowedByCampaign
                              ? 'cursor-not-allowed border-zinc-900 bg-zinc-950 text-zinc-700 line-through'
                              : checked
                                ? 'border-zinc-300 bg-zinc-100 text-zinc-950'
                                : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                          }`}
                        >
                          {disallowedByCampaign && <Lock className="h-2.5 w-2.5" />}
                          <span>{code}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="inline-flex rounded-md border border-zinc-800 bg-zinc-950 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => onChangeRuleset('2014')}
                className={`rounded px-2.5 py-0.5 font-medium transition ${
                  state.ruleset === '2014'
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                2014
              </button>
              <button
                type="button"
                onClick={() => onChangeRuleset('2024')}
                className={`rounded px-2.5 py-0.5 font-medium transition ${
                  state.ruleset === '2024'
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                2024
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-medium text-zinc-400">Name</label>
            <input
              type="text"
              value={nameDraft}
              onChange={(e) => handleNameInputChange(e.target.value)}
              onBlur={flushNameDraft}
              placeholder="Character name"
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-sm text-zinc-100 outline-none transition focus:border-zinc-500"
            />
          </div>

          {/* Species Selector */}
          <div>
            <div className="mb-1 flex items-center justify-between gap-1">
              <label className="block text-[11px] font-medium text-zinc-400">
                Species / Race
              </label>
              {activeSpecies && !isSourceAllowed(activeSpecies.source, effectiveSourceSet) && (
                <span className="rounded border border-zinc-700 bg-zinc-900 px-1 font-mono text-[8px] uppercase text-zinc-400">
                  Off-Filter
                </span>
              )}
            </div>
            <select
              aria-label="Species / Race"
              value={sheet.state.speciesId ?? ''}
              onChange={(e) => onChangeSpecies(e.target.value || null)}
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 outline-none transition focus:border-zinc-500"
            >
              <option value="">Select Species...</option>
              {visibleRaces.map((race) => {
                const off = !isSourceAllowed(race.source, effectiveSourceSet);
                return (
                  <option key={race.id} value={race.id}>
                    {race.name} ({race.source}){off ? ' [Outside Filter]' : ''}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Background Selector */}
          <div>
            <div className="mb-1 flex items-center justify-between gap-1">
              <label className="block text-[11px] font-medium text-zinc-400">Background</label>
              {activeBackground && !isSourceAllowed(activeBackground.source, effectiveSourceSet) && (
                <span className="rounded border border-zinc-700 bg-zinc-900 px-1 font-mono text-[8px] uppercase text-zinc-400">
                  Off-Filter
                </span>
              )}
            </div>
            <select
              aria-label="Background"
              value={sheet.state.backgroundId ?? ''}
              onChange={(e) => onChangeBackground(e.target.value || null)}
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 outline-none transition focus:border-zinc-500"
            >
              <option value="">Select Background...</option>
              {visibleBackgrounds.map((bg) => {
                const off = !isSourceAllowed(bg.source, effectiveSourceSet);
                return (
                  <option key={bg.id} value={bg.id}>
                    {bg.name} ({bg.source}){off ? ' [Outside Filter]' : ''}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Species Sub-Option / Subrace / Lineage / Ancestry Selector */}
          {activeSpecies && activeSpecies.subOptions && activeSpecies.subOptions.length > 0 && (
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                {activeSpecies.subOptionLabel ?? 'Subrace / Lineage'}
              </label>
              <select
                value={sheet.state.speciesSubOptionId ?? ''}
                onChange={(e) => onChangeSpeciesSubOption(e.target.value || null)}
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 outline-none transition focus:border-zinc-500"
              >
                <option value="">
                  Select {(activeSpecies.subOptionLabel ?? 'sub-option').toLowerCase()}...
                </option>
                {activeSpecies.subOptions
                  .filter(
                    (opt) =>
                      opt.id === sheet.state.speciesSubOptionId ||
                      isSourceAllowed(opt.source, effectiveSourceSet)
                  )
                  .map((opt) => {
                    const off = !isSourceAllowed(opt.source, effectiveSourceSet);
                    return (
                      <option key={opt.id} value={opt.id}>
                        {opt.name}
                        {opt.source !== activeSpecies.source ? ` (${opt.source})` : ''}
                        {off ? ' [Outside Filter]' : ''}
                      </option>
                    );
                  })}
              </select>
            </div>
          )}
        </div>

        {(sheet.species || activeBackground) && (
          <div className="mt-3 space-y-1 border-t border-zinc-800/70 pt-2.5 text-[11px] text-zinc-400">
            {sheet.species && (
              <p>
                <span className="font-medium text-zinc-200">
                  {sheet.species.name}
                  {sheet.species.subOptionName ? ` (${sheet.species.subOptionName})` : ''}:
                </span>{' '}
                {formatSpeciesMeta()}
              </p>
            )}
            {activeBackground && (
              <p>
                <span className="font-medium text-zinc-200">{activeBackground.name}:</span>{' '}
                {activeBackground.skillProficiencies
                  .map((s) => s.replace(/_/g, ' '))
                  .join(', ') || 'No fixed skills'}
                {activeBackground.originFeat && state.ruleset === '2024'
                  ? ` · Origin Feat: ${activeBackground.originFeat}`
                  : ''}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Multiclassing Classes Card */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              Classes
            </h2>
            <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
              Total Lv {sheet.totalLevel} / 20
            </span>
          </div>

          <button
            type="button"
            disabled={sheet.totalLevel >= 20}
            onClick={onAddClass}
            className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-zinc-600 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="h-3 w-3" />
            Add Class
          </button>
        </div>

        <div className="space-y-2.5">
          {sheet.state.classes.map((entry, idx) => {
            const cls =
              editionClasses.find((c) => c.id === entry.classId) ?? editionClasses[0];
            const effectiveUnlockLv = cls
              ? getEffectiveSubclassUnlockLevel(cls, state.ruleset)
              : 3;
            const subclassUnlocked = cls ? entry.level >= effectiveUnlockLv : false;
            const maxForThisRow = entry.level + remainingLevelBudget;
            const prereqWarning = sheet.classes[idx]?.prerequisiteWarning ?? null;

            return (
              <div
                key={`${entry.classId}-${idx}`}
                className="rounded-lg border border-zinc-800/90 bg-zinc-950/70 p-3"
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                      {idx === 0 ? 'Starting Class' : `Multiclass ${idx}`}
                    </span>
                    {prereqWarning && (
                      <span
                        title={prereqWarning}
                        className="inline-flex items-center gap-1 rounded border border-zinc-600 bg-zinc-900 px-1.5 py-0.2 text-[10px] font-medium text-zinc-200"
                      >
                        <AlertTriangle className="h-2.5 w-2.5 text-zinc-300" />
                        Prereq
                      </span>
                    )}
                  </div>
                  {idx > 0 && (
                    <button
                      type="button"
                      onClick={() => onRemoveClass(idx)}
                      title="Remove class"
                      className="rounded p-0.5 text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-200"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                  <div className="sm:col-span-5">
                    <select
                      aria-label={`Class ${idx + 1}`}
                      value={entry.classId}
                      onChange={(e) =>
                        onUpdateClassEntry(idx, {
                          classId: e.target.value,
                          subclassId: null,
                        })
                      }
                      className="w-full rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-100 outline-none focus:border-zinc-500"
                    >
                      {editionClasses
                        .filter(
                          (opt) =>
                            opt.id === entry.classId ||
                            isSourceAllowed(opt.source, effectiveSourceSet)
                        )
                        .map((opt) => {
                          const off = !isSourceAllowed(opt.source, effectiveSourceSet);
                          const usedElsewhere = state.classes.some(
                            (other, otherIdx) => otherIdx !== idx && other.classId === opt.id
                          );
                          return (
                            <option key={opt.id} value={opt.id} disabled={usedElsewhere}>
                              {opt.name} (d{opt.hitDie} · {opt.source})
                              {usedElsewhere ? ' [Already Added]' : ''}
                              {off ? ' [Outside Filter]' : ''}
                            </option>
                          );
                        })}
                    </select>
                  </div>

                  <div className="sm:col-span-4">
                    <select
                      aria-label={`Subclass ${idx + 1}`}
                      disabled={!subclassUnlocked}
                      value={entry.subclassId ?? ''}
                      onChange={(e) =>
                        onUpdateClassEntry(idx, { subclassId: e.target.value || null })
                      }
                      className="w-full rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 outline-none focus:border-zinc-500 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <option value="">
                        {subclassUnlocked
                          ? 'Select subclass...'
                          : `Subclass Lv ${effectiveUnlockLv}`}
                      </option>
                      {[...(cls?.subclasses ?? [])]
                        .filter(
                          (sc) =>
                            sc.id === entry.subclassId ||
                            isSourceAllowed(sc.source, effectiveSourceSet)
                        )
                        .sort((a, b) => {
                          const aMatch = a.edition === state.ruleset ? 0 : 1;
                          const bMatch = b.edition === state.ruleset ? 0 : 1;
                          return aMatch - bMatch || a.name.localeCompare(b.name);
                        })
                        .map((sc) => {
                          const off = !isSourceAllowed(sc.source, effectiveSourceSet);
                          return (
                            <option key={sc.id} value={sc.id}>
                              {sc.name} ({sc.source}){off ? ' [Outside Filter]' : ''}
                            </option>
                          );
                        })}
                    </select>
                  </div>

                  <div className="flex items-center justify-between rounded-md border border-zinc-800 bg-zinc-900 px-1.5 py-1 sm:col-span-3">
                    <button
                      type="button"
                      aria-label={`Decrease Class ${idx + 1} level`}
                      disabled={entry.level <= 1}
                      onClick={() =>
                        onUpdateClassEntry(idx, { level: Math.max(1, entry.level - 1) })
                      }
                      className="flex h-5 w-5 items-center justify-center rounded text-xs text-zinc-300 transition hover:bg-zinc-800 disabled:opacity-30"
                    >
                      −
                    </button>
                    <span className="font-mono text-xs font-semibold text-zinc-100 tabular-nums">
                      Lv {entry.level}
                    </span>
                    <button
                      type="button"
                      aria-label={`Increase Class ${idx + 1} level`}
                      disabled={entry.level >= maxForThisRow}
                      onClick={() =>
                        onUpdateClassEntry(idx, {
                          level: Math.min(maxForThisRow, entry.level + 1),
                        })
                      }
                      className="flex h-5 w-5 items-center justify-center rounded text-xs text-zinc-300 transition hover:bg-zinc-800 disabled:opacity-30"
                    >
                      +
                    </button>
                  </div>
                </div>
                {prereqWarning && (
                  <p className="mt-1.5 text-[10px] text-zinc-400">
                    Multiclass prerequisite: {prereqWarning}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {sheet.multiclassWarnings.length > 0 && (
          <div
            role="alert"
            aria-label="Multiclass prerequisite warnings"
            className="mt-3 rounded-lg border border-zinc-600/90 bg-zinc-950/90 px-3 py-2.5 text-xs text-zinc-200"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-medium text-zinc-100">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-zinc-300" />
                <span>Multiclass Prerequisites Unmet</span>
              </div>
              <span className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">
                Informational · DM Waiver OK
              </span>
            </div>
            <ul className="mt-1.5 space-y-0.5 pl-5 text-[11px] text-zinc-300 list-disc">
              {sheet.multiclassWarnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Base Ability Scores */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
            Base Ability Scores
          </h2>
          <button
            type="button"
            onClick={onApplyStandardArray}
            className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[11px] font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100"
          >
            Standard Array
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {ABILITY_ORDER.map((ab) => {
            const computed = sheet.abilities[ab];
            return (
              <div
                key={ab}
                className="flex flex-col items-center rounded-lg border border-zinc-800/80 bg-zinc-950/80 p-2"
              >
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  {ABILITY_SHORT[ab]}
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label={`${ABILITY_SHORT[ab]} base score`}
                  value={ab in abilityDrafts ? abilityDrafts[ab] ?? '' : String(state.baseAbilities[ab])}
                  onFocus={() =>
                    setAbilityDrafts((prev) => ({
                      ...prev,
                      [ab]: String(state.baseAbilities[ab]),
                    }))
                  }
                  onChange={(e) =>
                    setAbilityDrafts((prev) => ({ ...prev, [ab]: e.target.value }))
                  }
                  onBlur={() => commitAbilityDraft(ab)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      commitAbilityDraft(ab);
                      e.currentTarget.blur();
                    } else if (e.key === 'Escape') {
                      setAbilityDrafts((prev) => {
                        const copy = { ...prev };
                        delete copy[ab];
                        return copy;
                      });
                      e.currentTarget.blur();
                    }
                  }}
                  className="mt-1 w-12 rounded border border-zinc-800 bg-zinc-900 py-0.5 text-center font-mono text-sm font-semibold text-zinc-100 outline-none focus:border-zinc-500"
                />
                <div className="mt-1 font-mono text-[10px] text-zinc-500 tabular-nums">
                  {computed.bonus !== 0
                    ? `${formatSigned(computed.bonus)} → ${computed.total}`
                    : `${computed.total}`}
                </div>
                <span className="font-mono text-xs font-medium text-zinc-200 tabular-nums">
                  {formatSigned(computed.modifier)}
                </span>
              </div>
            );
          })}
        </div>

        {/* 2024 Background Ability Score Bonuses (+2/+1 or +1/+1/+1) right beneath Base Ability Scores */}
        {backgroundAbilitySlot && (
          <div className="mt-3 border-t border-zinc-800/70 pt-3">
            <ChoiceSlotCard
              slot={backgroundAbilitySlot}
              state={state}
              abilities={sheet.abilities}
              feats={editionFeats}
              effectiveSources={effectiveSourceSet}
              optionSourceMap={optionSourceMap}
              onToggleSelection={handleSlotToggleSelection}
              onUpdateAsi={onUpdateAsi}
              onUpdateBackgroundAbility={onUpdateBackgroundAbility}
              onUpdateBonusFeatAbility={onUpdateBonusFeatAbility}
            />
          </div>
        )}
      </div>

      {/* Hit Points Mode (Fixed Average / Rolled per Level / Custom Base) */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
            Hit Points
          </h2>

          <div className="inline-flex rounded-md border border-zinc-800 bg-zinc-950 p-0.5 text-[11px]">
            {(
              [
                { id: 'average', label: 'Fixed (Avg)' },
                { id: 'rolled', label: 'Rolled' },
                { id: 'custom', label: 'Custom' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateHpMethod(opt.id)}
                className={`rounded px-2 py-0.5 font-medium transition ${
                  state.hpMethod === opt.id
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {state.hpMethod === 'average' && (
          <p className="text-xs text-zinc-400">
            Level 1 uses max Hit Die, subsequent levels use fixed average, plus CON mod × total
            level and HP bonuses.
          </p>
        )}

        {state.hpMethod === 'rolled' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-[11px] text-zinc-500">
              <span>Enter die roll per level (CON mod &amp; bonuses added automatically)</span>
              <button
                type="button"
                onClick={onRollAllHp}
                className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[11px] text-zinc-300 hover:border-zinc-600 hover:text-zinc-100"
              >
                <Dices className="h-3 w-3" />
                Roll Lv 2+
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-5">
              {sheet.levelHitDice.map((slot, idx) => {
                const val = state.hpRolls?.[idx] ?? slot.defaultRoll;
                return (
                  <div
                    key={slot.level}
                    className="flex flex-col items-center rounded-md border border-zinc-800/80 bg-zinc-950/70 p-1.5"
                  >
                    <span className="text-[9px] font-medium text-zinc-500">
                      L{slot.level} · d{slot.hitDie}
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label={`Level ${slot.level} HP roll`}
                      value={idx in hpRollDrafts ? hpRollDrafts[idx] : String(val)}
                      onFocus={() =>
                        setHpRollDrafts((prev) => ({ ...prev, [idx]: String(val) }))
                      }
                      onChange={(e) =>
                        setHpRollDrafts((prev) => ({ ...prev, [idx]: e.target.value }))
                      }
                      onBlur={() => commitHpRollDraft(idx, slot.hitDie)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          commitHpRollDraft(idx, slot.hitDie);
                          e.currentTarget.blur();
                        } else if (e.key === 'Escape') {
                          setHpRollDrafts((prev) => {
                            const copy = { ...prev };
                            delete copy[idx];
                            return copy;
                          });
                          e.currentTarget.blur();
                        }
                      }}
                      className="mt-0.5 w-11 rounded border border-zinc-800 bg-zinc-900 py-0.5 text-center font-mono text-xs text-zinc-100 outline-none focus:border-zinc-500"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {state.hpMethod === 'custom' && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-zinc-400">
              Custom Base HP (before CON {formatSigned(sheet.abilities.con.modifier)} × Lv{' '}
              {sheet.totalLevel} &amp; bonuses)
            </div>
            <input
              type="text"
              inputMode="numeric"
              aria-label="Custom Base HP"
              value={
                customHpDraft !== null
                  ? customHpDraft
                  : String(
                      state.customBaseHp ??
                        sheet.levelHitDice.reduce((sum, d) => sum + d.defaultRoll, 0)
                    )
              }
              onFocus={() =>
                setCustomHpDraft(
                  String(
                    state.customBaseHp ??
                      sheet.levelHitDice.reduce((sum, d) => sum + d.defaultRoll, 0)
                  )
                )
              }
              onChange={(e) => setCustomHpDraft(e.target.value)}
              onBlur={commitCustomHpDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitCustomHpDraft();
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  setCustomHpDraft(null);
                  e.currentTarget.blur();
                }
              }}
              className="w-20 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-center font-mono text-xs text-zinc-100 outline-none focus:border-zinc-500"
            />
          </div>
        )}
      </div>

      {/* Inventory & Equipment Panel */}
      <InventoryPanel
        sheet={sheet}
        items={catalogItems}
        allItems={compendium.items}
        customItems={state.customItems}
        currency={state.currency}
        onAddItem={onAddItem}
        onCreateCustomItem={onCreateCustomItem}
        onUpdateCustomItem={onUpdateCustomItem}
        onToggleEquip={onToggleEquip}
        onToggleAttune={onToggleAttune}
        onTogglePactWeapon={onTogglePactWeapon}
        onToggleWeaponBond={onToggleWeaponBond}
        onUpdateQuantity={onUpdateQuantity}
        onRemoveItem={onRemoveItem}
        onUpdateCurrency={onUpdateCurrency}
        startingClassName={startingClass?.name}
        classStartingPackages={startingClass?.startingEquipment}
        backgroundName={activeBackground?.name}
        backgroundStartingPackages={activeBackground?.startingEquipment}
        onImportStartingEquipment={onImportStartingEquipment}
      />

      {/* Druid Circle of the Land Terrain Selector */}
      {sheet.subclassMeta.landDruid && (
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
                Circle of the Land — Terrain
              </h2>
              <p className="mt-0.5 text-[10px] text-zinc-500">
                Select your Land type to automatically prepare its Circle Spells
                {sheet.subclassMeta.landDruid.ruleset === '2024'
                  ? ' (switchable on Long Rest)'
                  : ''}
                .
              </p>
            </div>
            <select
              aria-label="Circle of the Land Terrain"
              value={sheet.subclassMeta.landDruid.terrain}
              onChange={(e) =>
                onPatchState({
                  subclassTrackers: {
                    ...(state.subclassTrackers ?? {}),
                    landDruidTerrain: e.target.value,
                  },
                })
              }
              className="rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs capitalize text-zinc-100 outline-none focus:border-zinc-500"
            >
              {(sheet.subclassMeta.landDruid.ruleset === '2024'
                ? LAND_TERRAINS_2024
                : LAND_TERRAINS_2014
              ).map((t) => (
                <option key={t} value={t}>
                  {t.charAt(0).toUpperCase() + t.slice(1)}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Sorcerer Bonus Spell Swap (Clockwork Soul & Aberrant Mind) */}
      {sorcererBonusSwapMeta && sorcererBonusSwapMeta.unlockedGrants.length > 0 && (
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
                Bonus Spell Swaps — {sorcererBonusSwapMeta.subclassName}
              </h2>
              <p className="mt-0.5 text-[10px] text-zinc-500">
                Swap any origin spell for a same-level{' '}
                {sorcererBonusSwapMeta.rules.schools.join(' or ')} spell from the Sorcerer, Warlock,
                or Wizard list.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            {sorcererBonusSwapMeta.unlockedGrants.map((grant) => {
              const swapKey = grant.spellName.toLowerCase();
              const currentSwapId =
                state.subclassTrackers?.sorcererBonusSpellSwaps?.[swapKey] ?? '';
              const options = sorcererBonusSwapMeta.eligibleSpells
                .filter(
                  (sp) =>
                    sp.level === grant.level &&
                    (sp.id === currentSwapId || isSourceAllowed(sp.source, effectiveSourceSet))
                )
                .sort((a, b) => a.name.localeCompare(b.name));

              return (
                <div
                  key={swapKey}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-2.5 py-1.5 text-xs"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[10px] text-zinc-500">
                      L{grant.level}
                    </span>
                    <span className="text-[11px] text-zinc-300">{grant.spellName}</span>
                  </div>

                  <select
                    aria-label={`Swap ${grant.spellName}`}
                    value={currentSwapId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const prevSwaps = {
                        ...(state.subclassTrackers?.sorcererBonusSpellSwaps ?? {}),
                      };
                      if (nextId) prevSwaps[swapKey] = nextId;
                      else delete prevSwaps[swapKey];
                      onPatchState({
                        subclassTrackers: {
                          ...(state.subclassTrackers ?? {}),
                          sorcererBonusSpellSwaps: prevSwaps,
                        },
                      });
                    }}
                    className="max-w-[230px] rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-100 outline-none focus:border-zinc-500"
                  >
                    <option value="">Default: {grant.spellName}</option>
                    {options.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.name} ({sp.school.slice(0, 4)} · {sp.source})
                        {!isSourceAllowed(sp.source, effectiveSourceSet) ? ' [Off-Filter]' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Divine Soul Affinity Picker (Edit Mode) */}
      {sheet.subclassMeta.divineSoul && (
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
                Divine Magic Affinity
              </h2>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                Bonus spell:{' '}
                <strong className="font-medium text-zinc-200">
                  {sheet.subclassMeta.divineSoul.bonusSpellName}
                </strong>{' '}
                (Cleric list unlocked in Sorcerer spell pickers)
              </p>
            </div>
            <div className="inline-flex flex-wrap rounded-md border border-zinc-800 bg-zinc-950 p-0.5 text-[10px]">
              {(Object.keys(DIVINE_SOUL_AFFINITIES) as DivineSoulAffinityKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() =>
                    onPatchState({
                      subclassTrackers: {
                        ...(state.subclassTrackers ?? {}),
                        divineSoulAffinity: key,
                      },
                    })
                  }
                  className={`rounded px-2 py-0.5 font-medium transition ${
                    sheet.subclassMeta.divineSoul!.affinity === key
                      ? 'bg-zinc-100 text-zinc-950'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {DIVINE_SOUL_AFFINITIES[key].label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Genie Warlock Patron Kind Picker (Edit Mode) */}
      {sheet.subclassMeta.genieWarlock && (
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
                Genie Patron Kind
              </h2>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                Genie&apos;s Wrath &amp; Lv 6 Resistance:{' '}
                <strong className="font-medium text-zinc-200">
                  {sheet.subclassMeta.genieWarlock.damageType}
                </strong>
              </p>
            </div>
            <div className="inline-flex flex-wrap rounded-md border border-zinc-800 bg-zinc-950 p-0.5 text-[10px]">
              {(Object.keys(GENIE_KINDS) as GenieKindKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() =>
                    onPatchState({
                      subclassTrackers: {
                        ...(state.subclassTrackers ?? {}),
                        genieKind: key,
                      },
                    })
                  }
                  className={`rounded px-2 py-0.5 font-medium transition ${
                    sheet.subclassMeta.genieWarlock!.kind === key
                      ? 'bg-zinc-100 text-zinc-950'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {GENIE_KINDS[key].label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Vestige Patron Domain & Form Picker (Edit Mode) */}
      {sheet.subclassMeta.vestigeWarlock && (
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
                Vestige Patron Domain &amp; Form
              </h2>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                Domain Spells:{' '}
                <strong className="font-medium text-zinc-200">
                  {VESTIGE_DOMAINS[sheet.subclassMeta.vestigeWarlock.domain].label}
                </strong>{' '}
                · Companion:{' '}
                <strong className="font-medium text-zinc-200">
                  {VESTIGE_COMPANION_TYPES[sheet.subclassMeta.vestigeWarlock.type].label} (
                  {sheet.subclassMeta.vestigeWarlock.damageType})
                </strong>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex flex-wrap rounded-md border border-zinc-800 bg-zinc-950 p-0.5 text-[10px]">
              {(Object.keys(VESTIGE_DOMAINS) as VestigeDomainKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() =>
                    onPatchState({
                      subclassTrackers: {
                        ...(state.subclassTrackers ?? {}),
                        vestigeDomain: key,
                      },
                    })
                  }
                  className={`rounded px-2 py-0.5 font-medium transition ${
                    sheet.subclassMeta.vestigeWarlock!.domain === key
                      ? 'bg-zinc-100 text-zinc-950'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {VESTIGE_DOMAINS[key].label}
                </button>
              ))}
            </div>
            <div className="inline-flex flex-wrap rounded-md border border-zinc-800 bg-zinc-950 p-0.5 text-[10px]">
              {(Object.keys(VESTIGE_COMPANION_TYPES) as VestigeCompanionType[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() =>
                    onPatchState({
                      subclassTrackers: {
                        ...(state.subclassTrackers ?? {}),
                        vestigeType: key,
                      },
                    })
                  }
                  className={`rounded px-2 py-0.5 font-medium transition ${
                    sheet.subclassMeta.vestigeWarlock!.type === key
                      ? 'bg-zinc-100 text-zinc-950'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {VESTIGE_COMPANION_TYPES[key].label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Wizard Spellbook Manager (Split into Level-Up Spellbook & Copied Spells) */}
      {sheet.spellcasting.wizardClassId && (() => {
        const levelUpSpells = sheet.spellcasting.wizardSpellbook.filter(
          (sp) => sp.origin === 'level-up'
        );
        const subclassSpellsInBook = sheet.spellcasting.wizardSpellbook.filter(
          (sp) => sp.origin === 'subclass'
        );
        const copiedSpellsInBook = sheet.spellcasting.wizardSpellbook.filter(
          (sp) => sp.origin === 'copied'
        );
        const levelUpCap =
          sheet.spellcasting.wizardLevelUpCap ??
          sheet.spellcasting.wizardSpellbookExpectedCount ??
          6;
        const levelUpCount = sheet.spellcasting.wizardLevelUpCount ?? levelUpSpells.length;
        const wizardClassLevel =
          sheet.spellcasting.wizardLevel ??
          sheet.classes.find((c) => c.className.toLowerCase() === 'wizard')?.level ??
          1;
        const levelUpBudget =
          sheet.spellcasting.wizardLevelUpBudget ??
          computeWizardSpellbookBudget(
            wizardClassLevel,
            levelUpSpells.map((s) => s.level)
          );
        const levelUpAtCap = levelUpBudget.totalRemaining <= 0;
        const savantSchool = sheet.spellcasting.wizardSavantSchool ?? null;
        const savantIs2024 = Boolean(sheet.spellcasting.wizardSavantIs2024);

        const capSummaryParts: string[] = [];
        if (levelUpBudget.maxWizardSpellLevel <= 1) {
          capSummaryParts.push(`Lv 1 only`);
        } else {
          capSummaryParts.push(`${levelUpBudget.minRequiredLevel1}+ Lv 1`);
          for (let k = 2; k <= levelUpBudget.maxWizardSpellLevel; k++) {
            const suffix = k < levelUpBudget.maxWizardSpellLevel ? '+' : '';
            capSummaryParts.push(`Max ${levelUpBudget.capAtLeast[k]} Lv ${k}${suffix}`);
          }
        }
        const highestLockedTier = (() => {
          for (let k = 2; k <= levelUpBudget.maxWizardSpellLevel; k++) {
            if (levelUpBudget.remAtLeast[k] <= 0) return k;
          }
          return null;
        })();

        return (
          <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <BookOpen className="h-3.5 w-3.5 text-zinc-400" />
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
                  Wizard Spellbook
                </h2>
                <span className="font-mono text-[10px] text-zinc-500 tabular-nums">
                  ({sheet.spellcasting.wizardSpellbook.length} total · Wizard Lv {wizardClassLevel}{' '}
                  · up to Lv {wizardMaxSpellLevel})
                </span>
              </div>
            </div>

            {/* Subsection 1: Level-Up Spellbook (capped at 6 + 2 * (wizardLevel - 1) + per-spell-level tier caps) */}
            <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h3 className="text-xs font-semibold text-zinc-100">Level-Up Spellbook</h3>
                  <span
                    className={`rounded border px-1.5 py-0.2 font-mono text-[10px] tabular-nums ${
                      levelUpBudget.isOverCap
                        ? 'border-zinc-300 bg-zinc-100 font-semibold text-zinc-950'
                        : levelUpAtCap
                          ? 'border-zinc-500 bg-zinc-800 text-zinc-100'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                    }`}
                  >
                    {levelUpCount} / {levelUpCap} Spells
                  </span>
                  {subclassSpellsInBook.length > 0 && (
                    <span
                      title="Subclass-granted free spellbook spells do not count against your Level-Up cap"
                      className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.2 font-mono text-[10px] text-zinc-400"
                    >
                      +{subclassSpellsInBook.length} Subclass
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={!spellbookOpen && levelUpAtCap}
                  onClick={() => setSpellbookOpen((v) => !v)}
                  title={
                    levelUpAtCap && !spellbookOpen
                      ? `Level-Up cap reached (${levelUpCount}/${levelUpCap}). Add scrolls or found spells under Copied Spells below.`
                      : 'Add Wizard level-up spells'
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] font-medium text-zinc-200 transition hover:border-zinc-600 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Plus className="h-3 w-3" />
                  {spellbookOpen
                    ? 'Done'
                    : levelUpAtCap
                      ? 'Cap Reached'
                      : 'Add Level-Up Spell'}
                </button>
              </div>

              {/* Compact Cumulative Tier Budget Strip */}
              <div className="mb-2 rounded border border-zinc-800/80 bg-zinc-900/45 px-2.5 py-1.5 text-[10px] text-zinc-400">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-mono text-zinc-300">
                    {levelUpCap} Total ({capSummaryParts.join(' • ')})
                  </span>
                  {levelUpBudget.maxWizardSpellLevel >= 2 && (
                    <div className="flex flex-wrap items-center gap-1.5 font-mono">
                      {Array.from(
                        { length: levelUpBudget.maxWizardSpellLevel - 1 },
                        (_, idx) => idx + 2
                      ).map((k) => {
                        const used = levelUpBudget.usedAtLeast[k];
                        const cap = levelUpBudget.capAtLeast[k];
                        const over = used > cap;
                        const full = used === cap;
                        const suffix = k < levelUpBudget.maxWizardSpellLevel ? '+' : '';
                        return (
                          <span
                            key={`tier-cap-${k}`}
                            className={`rounded border px-1 py-0.2 tabular-nums ${
                              over
                                ? 'border-zinc-300 bg-zinc-100 font-semibold text-zinc-950'
                                : full
                                  ? 'border-zinc-600 bg-zinc-800 text-zinc-200'
                                  : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                            }`}
                          >
                            Lv {k}
                            {suffix}: {used}/{cap}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
                {levelUpBudget.isOverCap ? (
                  <p className="mt-1 text-[10px] text-zinc-200">
                    Over level-up tier budget for Wizard Lv {wizardClassLevel}. Remove highlighted
                    spells or click <strong className="font-medium">→ Copied</strong> to move them
                    to Copied Spells.
                  </p>
                ) : (
                  highestLockedTier !== null &&
                  levelUpBudget.totalRemaining > 0 && (
                    <p className="mt-1 text-[10px] text-zinc-500">
                      Lv {highestLockedTier}
                      {highestLockedTier < levelUpBudget.maxWizardSpellLevel ? '+' : ''}:{' '}
                      {levelUpBudget.usedAtLeast[highestLockedTier]}/
                      {levelUpBudget.capAtLeast[highestLockedTier]} used — remaining{' '}
                      {levelUpBudget.totalRemaining} pick
                      {levelUpBudget.totalRemaining === 1 ? '' : 's'} must be Lv{' '}
                      {highestLockedTier === 2 ? '1' : `1–${highestLockedTier - 1}`}.
                    </p>
                  )
                )}
              </div>

              {levelUpSpells.length > 0 || subclassSpellsInBook.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {levelUpSpells.map((sp) => (
                    <span
                      key={sp.id}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] ${
                        sp.overBudget
                          ? 'border-zinc-300 bg-zinc-900 text-zinc-100'
                          : sp.prepared
                            ? 'border-zinc-400 bg-zinc-800 text-zinc-100'
                            : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                      }`}
                    >
                      <span className="font-mono text-[9px] text-zinc-500">L{sp.level}</span>
                      <span>{sp.name}</span>
                      {sp.overBudget && (
                        <span
                          title={`Exceeds Wizard Lv ${wizardClassLevel} level-up spell-level cap`}
                          className="rounded border border-zinc-400 bg-zinc-800 px-1 font-mono text-[8px] uppercase text-zinc-100"
                        >
                          {sp.level > wizardMaxSpellLevel ? `> Lv ${wizardMaxSpellLevel}` : 'Over Cap'}
                        </span>
                      )}
                      {sp.overBudget && onMoveWizardLevelUpToCopied && (
                        <button
                          type="button"
                          onClick={() => onMoveWizardLevelUpToCopied(sp.id)}
                          title={`Move ${sp.name} to Copied Spells`}
                          className="rounded border border-zinc-700 bg-zinc-950 px-1 font-mono text-[8px] text-zinc-300 transition hover:border-zinc-400 hover:text-white"
                        >
                          → Copied
                        </button>
                      )}
                      {!isSourceAllowed(optionSourceMap.get(sp.id), effectiveSourceSet) && (
                        <span
                          title="Outside active sourcebook filter"
                          className="rounded border border-zinc-700 bg-zinc-950 px-1 font-mono text-[8px] uppercase text-zinc-400"
                        >
                          Off-Filter
                        </span>
                      )}
                      {sp.ritual && (
                        <span className="font-mono text-[9px] text-zinc-500" title="Ritual">
                          R
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemoveWizardSpellbook(sp.id)}
                        title={`Remove ${sp.name} from Level-Up Spellbook`}
                        className="text-zinc-500 hover:text-zinc-100"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                  {subclassSpellsInBook.map((sp) => (
                    <span
                      key={`sub-${sp.id}`}
                      title="Subclass-granted free spellbook spell (edit via Savant slot below)"
                      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] ${
                        sp.overBudget
                          ? 'border-zinc-300 bg-zinc-900 text-zinc-100'
                          : sp.prepared
                            ? 'border-zinc-400 bg-zinc-800 text-zinc-100'
                            : 'border-zinc-700/80 bg-zinc-900/70 text-zinc-300'
                      }`}
                    >
                      <span className="font-mono text-[9px] text-zinc-500">L{sp.level}</span>
                      <span>{sp.name}</span>
                      <span className="rounded border border-zinc-700 bg-zinc-950 px-1 font-mono text-[8px] uppercase text-zinc-400">
                        Subclass
                      </span>
                      {sp.overBudget && (
                        <span className="rounded border border-zinc-400 bg-zinc-800 px-1 font-mono text-[8px] uppercase text-zinc-100">
                          Over Cap
                        </span>
                      )}
                      {sp.ritual && (
                        <span className="font-mono text-[9px] text-zinc-500" title="Ritual">
                          R
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-zinc-500">
                  Pick up to {levelUpCap} Wizard spells (6 at Lv 1 + 2 per additional Wizard level),
                  then prepare your daily subset below or on the Spellcasting tab.
                </p>
              )}

              {spellbookOpen && (
                <div className="mt-2.5 space-y-2 border-t border-zinc-800/70 pt-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
                    <span>
                      Showing {wizardLevelUpCatalog.length} eligible spell
                      {wizardLevelUpCatalog.length === 1 ? '' : 's'} (Lv 1–{wizardMaxSpellLevel})
                    </span>
                    <span className="font-mono text-[10px] text-zinc-500">
                      {levelUpBudget.totalRemaining} slot
                      {levelUpBudget.totalRemaining === 1 ? '' : 's'} remaining
                    </span>
                  </div>
                  {wizardMaxSpellLevel > 1 && (
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        onClick={() => setSpellbookLevelFilter('all')}
                        className={`rounded px-2 py-0.5 text-[10px] font-medium transition ${
                          effectiveSpellbookLevelFilter === 'all'
                            ? 'bg-zinc-100 text-zinc-950'
                            : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        All
                      </button>
                      {Array.from({ length: wizardMaxSpellLevel }, (_, i) => i + 1).map((lv) => {
                        const remForLv = levelUpBudget.remainingForLevel[lv] ?? 0;
                        return (
                          <button
                            key={lv}
                            type="button"
                            onClick={() => setSpellbookLevelFilter(lv)}
                            title={
                              remForLv > 0
                                ? `Up to ${remForLv} more Lv ${lv} spell${remForLv === 1 ? '' : 's'} can be added`
                                : getWizardSpellBudgetBlockReason(levelUpBudget, lv, 'level-up')
                            }
                            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium transition ${
                              effectiveSpellbookLevelFilter === lv
                                ? 'bg-zinc-100 text-zinc-950'
                                : remForLv <= 0
                                  ? 'bg-zinc-950 text-zinc-600 hover:text-zinc-400'
                                  : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            L{lv} ({remForLv})
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
                    <input
                      type="text"
                      value={spellbookSearch}
                      onChange={(e) => setSpellbookSearch(e.target.value)}
                      placeholder="Search Wizard level-up spells..."
                      className="w-full rounded-md border border-zinc-800 bg-zinc-900 py-1.5 pl-8 pr-2.5 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                    />
                  </div>
                  <div className="max-h-44 divide-y divide-zinc-800/50 overflow-y-auto pr-1">
                    {wizardLevelUpCatalog.length === 0 ? (
                      <p className="py-3 text-center text-[11px] text-zinc-500">
                        No matching Wizard spells available.
                      </p>
                    ) : (
                      wizardLevelUpCatalog.map((sp) => {
                        const blockReason = getWizardSpellBudgetBlockReason(
                          levelUpBudget,
                          sp.level,
                          'level-up'
                        );
                        const isBlocked = Boolean(blockReason);
                        return (
                          <div
                            key={sp.id}
                            className={`flex items-center justify-between gap-2 py-1.5 text-xs ${
                              isBlocked ? 'opacity-55' : ''
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-[10px] text-zinc-500">
                                  L{sp.level}
                                </span>
                                <span
                                  className={`truncate ${
                                    isBlocked ? 'text-zinc-500 line-through' : 'text-zinc-200'
                                  }`}
                                >
                                  {sp.name}
                                </span>
                                {sp.ritual && (
                                  <span className="rounded border border-zinc-800 px-1 font-mono text-[9px] text-zinc-400">
                                    Ritual
                                  </span>
                                )}
                                {blockReason && (
                                  <span className="rounded border border-zinc-800 bg-zinc-950 px-1 font-mono text-[8px] text-zinc-500">
                                    {blockReason}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-zinc-500">
                                {sp.school} · {sp.castingTime}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={isBlocked}
                              title={blockReason ?? `Add ${sp.name} to Level-Up Spellbook`}
                              onClick={() => onAddWizardSpellbook(sp.id)}
                              className="inline-flex shrink-0 items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <Plus className="h-3 w-3" />
                              Add
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Subsection 2: Copied Spells (Scrolls & Found Books — Uncapped) */}
            <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-3">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h3 className="text-xs font-semibold text-zinc-100">
                    Copied Spells{' '}
                    <span className="font-normal text-zinc-500">(Scrolls &amp; Found Books)</span>
                  </h3>
                  <span className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.2 font-mono text-[10px] text-zinc-400 tabular-nums">
                    {copiedSpellsInBook.length} copied
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setCopiedSpellOpen((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] font-medium text-zinc-200 transition hover:border-zinc-600"
                >
                  <Plus className="h-3 w-3" />
                  {copiedSpellOpen ? 'Done' : 'Add Copied Spell'}
                </button>
              </div>
              <p className="mb-2 text-[10px] text-zinc-500">
                RAW: 50 gp &amp; 2 hrs per spell level
                {savantSchool && !savantIs2024
                  ? ` · 25 gp & 1 hr for ${savantSchool} spells (${savantSchool} Savant)`
                  : ''}
                . Uncapped; eligible for preparation, Rituals, Spell Mastery &amp; Signature Spells.
              </p>

              {copiedSpellsInBook.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {copiedSpellsInBook.map((sp) => (
                    <span
                      key={`copied-${sp.id}`}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] ${
                        sp.prepared
                          ? 'border-zinc-400 bg-zinc-800 text-zinc-100'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                      }`}
                    >
                      <span className="font-mono text-[9px] text-zinc-500">L{sp.level}</span>
                      <span>{sp.name}</span>
                      {!isSourceAllowed(optionSourceMap.get(sp.id), effectiveSourceSet) && (
                        <span
                          title="Outside active sourcebook filter"
                          className="rounded border border-zinc-700 bg-zinc-950 px-1 font-mono text-[8px] uppercase text-zinc-400"
                        >
                          Off-Filter
                        </span>
                      )}
                      {sp.ritual && (
                        <span className="font-mono text-[9px] text-zinc-500" title="Ritual">
                          R
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemoveCopiedSpell(sp.id)}
                        title={`Remove ${sp.name} from Copied Spells`}
                        className="text-zinc-500 hover:text-zinc-100"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-zinc-500">
                  No spells copied from scrolls or found spellbooks yet.
                </p>
              )}

              {copiedSpellOpen && (
                <div className="mt-2.5 space-y-2 border-t border-zinc-800/70 pt-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
                    <span>
                      Showing {wizardCopiedCatalog.length} spell
                      {wizardCopiedCatalog.length === 1 ? '' : 's'} (Lv 1–{wizardMaxSpellLevel})
                    </span>
                    <span className="font-mono text-[10px] text-zinc-500">Uncapped</span>
                  </div>
                  {wizardMaxSpellLevel > 1 && (
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        onClick={() => setCopiedSpellLevelFilter('all')}
                        className={`rounded px-2 py-0.5 text-[10px] font-medium transition ${
                          effectiveCopiedLevelFilter === 'all'
                            ? 'bg-zinc-100 text-zinc-950'
                            : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        All
                      </button>
                      {Array.from({ length: wizardMaxSpellLevel }, (_, i) => i + 1).map((lv) => (
                        <button
                          key={lv}
                          type="button"
                          onClick={() => setCopiedSpellLevelFilter(lv)}
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium transition ${
                            effectiveCopiedLevelFilter === lv
                              ? 'bg-zinc-100 text-zinc-950'
                              : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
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
                      value={copiedSpellSearch}
                      onChange={(e) => setCopiedSpellSearch(e.target.value)}
                      placeholder="Search Wizard spells to transcribe..."
                      className="w-full rounded-md border border-zinc-800 bg-zinc-900 py-1.5 pl-8 pr-2.5 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                    />
                  </div>
                  <div className="max-h-44 divide-y divide-zinc-800/50 overflow-y-auto pr-1">
                    {wizardCopiedCatalog.length === 0 ? (
                      <p className="py-3 text-center text-[11px] text-zinc-500">
                        No matching Wizard spells available.
                      </p>
                    ) : (
                      wizardCopiedCatalog.map((sp) => (
                        <div
                          key={`copy-opt-${sp.id}`}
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
                            className="inline-flex shrink-0 items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100"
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
            </div>
          </div>
        );
      })()}

      {/* 2024 Druid Wild Shape Known Forms (Edit Mode) */}
      <WildShapeKnownFormsSection
        sheet={sheet}
        readOnly={false}
        showTransformControls={false}
        campaignAllowedSources={campaignAllowedSources}
        onUpdateWildShapeForms={(nextForms) =>
          onPatchState({
            wildShapeKnownForms: nextForms,
            ...(state.activeWildShapeFormId &&
            !nextForms.some((f) => f.monsterId === state.activeWildShapeFormId)
              ? { activeWildShapeFormId: null }
              : {}),
          })
        }
      />

      {/* Unlocked Choice Slots */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
            Choices
          </h2>
          <span className="font-mono text-[11px] text-zinc-500">
            {remainingChoiceSlots.length} unlocked
          </span>
        </div>

        <div className="space-y-2.5">
          {remainingChoiceSlots.map((slot) => (
            <ChoiceSlotCard
              key={slot.id}
              slot={slot}
              state={state}
              abilities={sheet.abilities}
              feats={editionFeats}
              effectiveSources={effectiveSourceSet}
              optionSourceMap={optionSourceMap}
              onToggleSelection={handleSlotToggleSelection}
              onUpdateAsi={onUpdateAsi}
              onUpdateBackgroundAbility={onUpdateBackgroundAbility}
              onUpdateBonusFeatAbility={onUpdateBonusFeatAbility}
            />
          ))}

          {/* Custom / Setting-Specific Languages */}
          <div className="rounded-lg border border-zinc-800/90 bg-zinc-950/60 p-3.5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-semibold text-zinc-100">Custom Languages</h4>
                <p className="text-[11px] text-zinc-500">
                  Add setting-specific or DM-granted tongues (preserved across rulesets)
                </p>
              </div>
              <span className="font-mono text-[10px] text-zinc-500">
                {sheet.proficiencies.languages.length} known
              </span>
            </div>

            {(state.customLanguages ?? []).length > 0 && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {(state.customLanguages ?? []).map((lang) => (
                  <span
                    key={`custom-lang-${lang}`}
                    className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-200"
                  >
                    <span>{lang}</span>
                    <button
                      type="button"
                      onClick={() =>
                        onPatchState({
                          customLanguages: (state.customLanguages ?? []).filter(
                            (l) => l.toLowerCase() !== lang.toLowerCase()
                          ),
                        })
                      }
                      aria-label={`Remove ${lang}`}
                      className="text-zinc-500 hover:text-zinc-100"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="flex gap-1.5">
              <input
                type="text"
                value={customLanguageDraft}
                onChange={(e) => setCustomLanguageDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const cleaned = customLanguageDraft.trim();
                    if (!cleaned) return;
                    const existing = state.customLanguages ?? [];
                    if (!existing.some((l) => l.toLowerCase() === cleaned.toLowerCase())) {
                      onPatchState({ customLanguages: [...existing, cleaned] });
                    }
                    setCustomLanguageDraft('');
                  }
                }}
                placeholder="e.g. Quori, Thayan, Qualith..."
                className="min-w-0 flex-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-zinc-500"
              />
              <button
                type="button"
                disabled={!customLanguageDraft.trim()}
                onClick={() => {
                  const cleaned = customLanguageDraft.trim();
                  if (!cleaned) return;
                  const existing = state.customLanguages ?? [];
                  if (!existing.some((l) => l.toLowerCase() === cleaned.toLowerCase())) {
                    onPatchState({ customLanguages: [...existing, cleaned] });
                  }
                  setCustomLanguageDraft('');
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus className="h-3 w-3" />
                Add
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
