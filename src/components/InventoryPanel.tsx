import { Suspense, lazy, useMemo, useState } from 'react';
import { AlertTriangle, Package, Pencil, Plus, Search, Sparkles, X } from 'lucide-react';
import type {
  CompendiumItem,
  ItemCategory,
  StartingEquipmentPackage,
} from '../types/compendium';
import type {
  CharacterSheet,
  CurrencyPouch,
  CustomItemDefinition,
} from '../types/character';
import { CURRENCY_KEYS, isItemProficientForSheet } from '../engine/constants';
import { filterAndRankBySearch } from '../utils/search';

const CustomItemModal = lazy(() =>
  import('./CustomItemModal').then((m) => ({ default: m.CustomItemModal }))
);

interface InventoryPanelProps {
  sheet: CharacterSheet;
  items: CompendiumItem[];
  /** Full unfiltered compendium items used to resolve metadata on already-owned off-filter items */
  allItems?: CompendiumItem[];
  customItems: CustomItemDefinition[];
  currency: CurrencyPouch;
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
  onUpdateQuantity: (instanceId: string, delta: number) => void;
  onRemoveItem: (instanceId: string) => void;
  onUpdateCurrency: (key: keyof CurrencyPouch, value: number) => void;
  startingClassName?: string;
  classStartingPackages?: StartingEquipmentPackage[];
  backgroundName?: string;
  backgroundStartingPackages?: StartingEquipmentPackage[];
  onImportStartingEquipment: (
    items: Array<{ name: string; quantity: number }>,
    goldCp: number,
    label: string
  ) => void;
}

const CATEGORIES: Array<{ id: 'all' | ItemCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'armor', label: 'Armor' },
  { id: 'shield', label: 'Shields' },
  { id: 'weapon', label: 'Weapons' },
  { id: 'gear', label: 'Gear' },
];

export function InventoryPanel({
  sheet,
  items,
  allItems,
  customItems,
  currency,
  onAddItem,
  onCreateCustomItem,
  onUpdateCustomItem,
  onToggleEquip,
  onToggleAttune,
  onTogglePactWeapon,
  onToggleWeaponBond,
  onUpdateQuantity,
  onRemoveItem,
  onUpdateCurrency,
  startingClassName,
  classStartingPackages,
  backgroundName,
  backgroundStartingPackages,
  onImportStartingEquipment,
}: InventoryPanelProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'all' | ItemCategory>('all');
  const [itemSourceFilter, setItemSourceFilter] = useState<'standard' | 'magic' | 'all'>('standard');
  const [includeLegacyMagic, setIncludeLegacyMagic] = useState(true);
  const [rarityFilter, setRarityFilter] = useState<string>('all');
  const [proficientOnly, setProficientOnly] = useState(false);
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [showStartingGear, setShowStartingGear] = useState(false);
  const [selectedClassPkgIdx, setSelectedClassPkgIdx] = useState(0);
  const [selectedBgPkgIdx, setSelectedBgPkgIdx] = useState(0);
  const [editingEntry, setEditingEntry] = useState<{
    instanceId: string;
    def: CustomItemDefinition;
    quantity: number;
  } | null>(null);

  const hasStartingPackages =
    (classStartingPackages && classStartingPackages.length > 0) ||
    (backgroundStartingPackages && backgroundStartingPackages.length > 0);
  const activeClassPkg =
    classStartingPackages?.[Math.min(selectedClassPkgIdx, (classStartingPackages.length || 1) - 1)] ??
    null;
  const activeBgPkg =
    backgroundStartingPackages?.[
      Math.min(selectedBgPkgIdx, (backgroundStartingPackages.length || 1) - 1)
    ] ?? null;

  const formatPackageSummary = (pkg: StartingEquipmentPackage) => {
    const parts = pkg.items.map((it) => (it.quantity > 1 ? `${it.quantity}× ${it.name}` : it.name));
    if (pkg.goldCp > 0) {
      const gp = Math.floor(pkg.goldCp / 100);
      const sp = Math.floor((pkg.goldCp % 100) / 10);
      const cp = pkg.goldCp % 10;
      const coinParts = [gp ? `${gp} GP` : '', sp ? `${sp} SP` : '', cp ? `${cp} CP` : ''].filter(
        Boolean
      );
      parts.push(coinParts.join(' '));
    }
    return parts.join(', ') || 'No items';
  };

  const itemMap = useMemo(
    () => new Map((allItems ?? items).map((i) => [i.id, i])),
    [allItems, items]
  );
  const customMap = useMemo(() => new Map(customItems.map((c) => [c.id, c])), [customItems]);

  const isItemProficient = (item: CompendiumItem): boolean | null => {
    if (item.category !== 'armor' && item.category !== 'shield' && item.category !== 'weapon') {
      return null;
    }
    return isItemProficientForSheet(item, sheet.armorProficiencies, sheet.proficiencies.weapons);
  };

  const filteredCatalog = useMemo(() => {
    const eligible = items.filter((item) => {
      const isMagic = Boolean(item.isMagic);
      if (itemSourceFilter === 'standard' && isMagic) return false;
      if (itemSourceFilter === 'magic' && !isMagic) return false;
      if (
        isMagic &&
        sheet.state.ruleset === '2024' &&
        !includeLegacyMagic &&
        item.edition !== '2024'
      ) {
        return false;
      }
      if (rarityFilter !== 'all' && (item.rarity ?? '').toLowerCase() !== rarityFilter) {
        return false;
      }
      if (category !== 'all' && item.category !== category) return false;
      if (proficientOnly) {
        const prof = isItemProficient(item);
        if (prof === false) return false;
      }
      return true;
    });

    return filterAndRankBySearch(eligible, search, (item) => item.name, {
      getSecondary: (item) => `${item.rarity ?? ''} ${item.category} ${item.source}`,
      getBoost: (item) => (item.edition === sheet.state.ruleset ? 10 : 0),
      limit: 50,
    });
  }, [
    items,
    itemSourceFilter,
    includeLegacyMagic,
    rarityFilter,
    category,
    proficientOnly,
    search,
    sheet.state.ruleset,
    sheet.armorProficiencies,
    sheet.proficiencies.weapons,
  ]);

  return (
    <div className="space-y-3 border-t border-[var(--folio-rule)] pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--folio-rule)] pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-folio-display text-sm font-semibold tracking-tight text-[var(--folio-ink)]">
            Inventory &amp; Equipment
          </h2>
          <span className="font-folio-mono text-[11px] text-[var(--folio-ink-muted)] tabular-nums">
            {sheet.inventory.length} · {sheet.totalWeight} lb
          </span>
          <span
            title={`Attuned magic items (limit ${sheet.attunement.limit})`}
            className={`rounded-[2px] border px-1.5 py-0.5 font-folio-mono text-[10px] tabular-nums ${
              sheet.attunement.exceeded
                ? 'border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] font-semibold text-[var(--folio-accent)]'
                : 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink-muted)]'
            }`}
          >
            Attuned: {sheet.attunement.count} / {sheet.attunement.limit}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {hasStartingPackages && (
            <button
              type="button"
              onClick={() => setShowStartingGear((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-1 text-[11px] font-medium transition ${
                showStartingGear
                  ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                  : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink)] hover:border-[var(--folio-rule-strong)]'
              }`}
            >
              <Package className="h-3 w-3" />
              Add Starting Equipment
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowCustomModal(true)}
            className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 text-[11px] font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-rule-strong)]"
          >
            <Sparkles className="h-3 w-3" />
            Create Custom Item
          </button>
        </div>
      </div>

      {showStartingGear && hasStartingPackages && (
        <div className="space-y-2.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink-muted)]">
              Starting Equipment Packages
            </span>
            <span className="text-[10px] text-[var(--folio-ink-faint)]">
              Appends to inventory &amp; coins
            </span>
          </div>

          {classStartingPackages && classStartingPackages.length > 0 && activeClassPkg && (
            <div className="space-y-1.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[var(--folio-ink)]">
                  Class: {startingClassName ?? 'Starting Class'}
                </span>
                <div className="flex items-center gap-1.5">
                  <select
                    value={Math.min(selectedClassPkgIdx, classStartingPackages.length - 1)}
                    onChange={(e) => setSelectedClassPkgIdx(Number(e.target.value))}
                    className="folio-pencil-box rounded-[2px] px-2 py-0.5 text-[11px] text-[var(--folio-ink)] outline-none"
                  >
                    {classStartingPackages.map((pkg, idx) => (
                      <option key={pkg.id} value={idx}>
                        {pkg.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      onImportStartingEquipment(
                        activeClassPkg.items,
                        activeClassPkg.goldCp,
                        `${startingClassName ?? 'Class'} (${activeClassPkg.label})`
                      )
                    }
                    className="rounded-[2px] bg-[var(--folio-ink)] px-2 py-0.5 text-[11px] font-medium text-[var(--folio-paper)] transition hover:opacity-90"
                  >
                    Import
                  </button>
                </div>
              </div>
              <p className="text-[11px] leading-relaxed text-[var(--folio-ink-muted)]">
                {formatPackageSummary(activeClassPkg)}
              </p>
            </div>
          )}

          {backgroundStartingPackages && backgroundStartingPackages.length > 0 && activeBgPkg && (
            <div className="space-y-1.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[var(--folio-ink)]">
                  Background: {backgroundName ?? 'Background'}
                </span>
                <div className="flex items-center gap-1.5">
                  <select
                    value={Math.min(selectedBgPkgIdx, backgroundStartingPackages.length - 1)}
                    onChange={(e) => setSelectedBgPkgIdx(Number(e.target.value))}
                    className="folio-pencil-box rounded-[2px] px-2 py-0.5 text-[11px] text-[var(--folio-ink)] outline-none"
                  >
                    {backgroundStartingPackages.map((pkg, idx) => (
                      <option key={pkg.id} value={idx}>
                        {pkg.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      onImportStartingEquipment(
                        activeBgPkg.items,
                        activeBgPkg.goldCp,
                        `${backgroundName ?? 'Background'} (${activeBgPkg.label})`
                      )
                    }
                    className="rounded-[2px] bg-[var(--folio-ink)] px-2 py-0.5 text-[11px] font-medium text-[var(--folio-paper)] transition hover:opacity-90"
                  >
                    Import
                  </button>
                </div>
              </div>
              <p className="text-[11px] leading-relaxed text-[var(--folio-ink-muted)]">
                {formatPackageSummary(activeBgPkg)}
              </p>
            </div>
          )}
        </div>
      )}

      {sheet.attunement.exceeded && (
        <div className="flex items-start gap-2 rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-3 py-2 text-[11px] leading-relaxed text-[var(--folio-ink)]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--folio-accent)]" />
          <span>
            Attunement limit exceeded ({sheet.attunement.count} / {sheet.attunement.limit}). Standard
            5e rules allow at most {sheet.attunement.limit} attuned items at once (manual override
            active).
          </span>
        </div>
      )}

      {sheet.armorProficiencyWarning && (
        <div className="flex items-start gap-2 rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-3 py-2 text-[11px] leading-relaxed text-[var(--folio-ink)]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--folio-accent)]" />
          <span>{sheet.armorProficiencyWarning}</span>
        </div>
      )}

      {/* Currency Pouch */}
      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
        {CURRENCY_KEYS.map(({ key, label }) => (
          <div
            key={key}
            className="folio-pencil-box flex flex-col items-center rounded-[2px] px-1.5 py-1.5"
          >
            <label
              htmlFor={`currency-${key}`}
              className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink-muted)]"
            >
              {label}
            </label>
            <input
              id={`currency-${key}`}
              type="number"
              min={0}
              value={currency[key]}
              onChange={(e) =>
                onUpdateCurrency(key, Math.max(0, Math.floor(Number(e.target.value) || 0)))
              }
              className="mt-0.5 w-full bg-transparent text-center font-folio-mono text-xs text-[var(--folio-ink)] outline-none tabular-nums"
            />
          </div>
        ))}
      </div>

      {/* Owned Inventory Items */}
      {sheet.inventory.length > 0 && (
        <div className="divide-y divide-[var(--folio-rule)] rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)]">
          {sheet.inventory.map((entry) => {
            const canEquip =
              entry.category === 'armor' ||
              entry.category === 'shield' ||
              entry.category === 'weapon' ||
              entry.isCustom ||
              entry.isMagic;

            const itemMeta = itemMap.get(entry.itemId) ?? customMap.get(entry.itemId);
            const canBePactWeapon =
              sheet.hasPactOfTheBlade &&
              entry.equipped &&
              entry.category === 'weapon' &&
              itemMeta?.weaponRangeType !== 'ranged';
            const canBeBondedWeapon = sheet.hasWeaponBond && entry.category === 'weapon';
            const isAttuned = entry.attuned === true;

            return (
              <div
                key={entry.instanceId}
                title={entry.description}
                className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 sm:flex-nowrap"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-xs font-medium text-[var(--folio-ink)]">
                      {entry.name}
                    </span>
                    {entry.isMagic && entry.rarity && (
                      <span className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1 font-folio-mono text-[9px] capitalize text-[var(--folio-brass)]">
                        {entry.rarity}
                      </span>
                    )}
                    {entry.isPactWeapon && (
                      <span className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1 font-folio-mono text-[9px] font-medium text-[var(--folio-ink)]">
                        Pact
                      </span>
                    )}
                    {entry.isBondedWeapon && (
                      <span className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1 font-folio-mono text-[9px] font-medium text-[var(--folio-ink)]">
                        Bonded
                      </span>
                    )}
                    {entry.isCustom && (
                      <span className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1 font-folio-mono text-[9px] text-[var(--folio-ink-muted)]">
                        Custom
                      </span>
                    )}
                    {entry.proficient === true && (
                      <span className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1 font-folio-mono text-[9px] text-[var(--folio-ink-muted)]">
                        Prof
                      </span>
                    )}
                    {entry.proficient === false && (
                      <span className="rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-1 font-folio-mono text-[9px] font-medium text-[var(--folio-accent)]">
                        Non-Prof
                      </span>
                    )}
                    {entry.attunementWarning && (
                      <span
                        title={`${entry.attunementWarning} (prerequisite not met)`}
                        className="rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-1 font-folio-mono text-[9px] text-[var(--folio-accent)]"
                      >
                        Req
                      </span>
                    )}
                    {entry.equipped &&
                      itemMeta &&
                      'strengthReq' in itemMeta &&
                      itemMeta.strengthReq &&
                      sheet.abilities.str.total < itemMeta.strengthReq && (
                        <span
                          title={`Requires STR ${itemMeta.strengthReq} (−10 ft Speed)`}
                          className="rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-1 font-folio-mono text-[9px] text-[var(--folio-accent)]"
                        >
                          STR &lt; {itemMeta.strengthReq}
                        </span>
                      )}
                  </div>
                  <div className="truncate text-[10px] text-[var(--folio-ink-muted)]">
                    {entry.summary}
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  {canBePactWeapon && (
                    <button
                      type="button"
                      onClick={() => onTogglePactWeapon(entry.instanceId)}
                      title="Designate as Pact of the Blade weapon (grants proficiency & uses CHA if higher)"
                      className={`rounded-[2px] border px-1.5 py-0.5 text-[10px] font-medium transition ${
                        entry.isPactWeapon
                          ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                          : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                      }`}
                    >
                      Pact
                    </button>
                  )}
                  {canBeBondedWeapon && (
                    <button
                      type="button"
                      onClick={() => onToggleWeaponBond(entry.instanceId)}
                      title="Eldritch Knight Weapon Bond (up to 2 bonded weapons; cannot be disarmed & summon as Bonus Action)"
                      className={`rounded-[2px] border px-1.5 py-0.5 text-[10px] font-medium transition ${
                        entry.isBondedWeapon
                          ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                          : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                      }`}
                    >
                      Bond
                    </button>
                  )}
                  {entry.requiresAttunement && (
                    <button
                      type="button"
                      onClick={() => onToggleAttune(entry.instanceId)}
                      title={
                        entry.attunementWarning
                          ? `${entry.attunementWarning} — prerequisite not met`
                          : entry.attunementRequirement
                            ? `Requires attunement (${entry.attunementRequirement})`
                            : 'Toggle attunement'
                      }
                      className={`rounded-[2px] border px-1.5 py-0.5 text-[10px] font-medium transition ${
                        isAttuned
                          ? 'border-[var(--folio-brass)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)]'
                          : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                      }`}
                    >
                      {isAttuned ? 'Attuned' : 'Attune'}
                    </button>
                  )}

                  {canEquip && (
                    <button
                      type="button"
                      onClick={() => onToggleEquip(entry.instanceId, itemMap.get(entry.itemId))}
                      className={`rounded-[2px] border px-2 py-0.5 text-[10px] font-medium transition ${
                        entry.equipped
                          ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                          : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                      }`}
                    >
                      {entry.equipped ? 'Equipped' : 'Equip'}
                    </button>
                  )}

                  <div className="flex items-center rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[10px]">
                    <button
                      type="button"
                      onClick={() => onUpdateQuantity(entry.instanceId, -1)}
                      className="px-1.5 py-0.5 text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]"
                    >
                      −
                    </button>
                    <span className="min-w-[18px] text-center font-folio-mono text-[var(--folio-ink)] tabular-nums">
                      {entry.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => onUpdateQuantity(entry.instanceId, 1)}
                      className="px-1.5 py-0.5 text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]"
                    >
                      +
                    </button>
                  </div>

                  {entry.isCustom && customMap.get(entry.itemId) && (
                    <button
                      type="button"
                      onClick={() => {
                        const def = customMap.get(entry.itemId);
                        if (def) {
                          setEditingEntry({
                            instanceId: entry.instanceId,
                            def,
                            quantity: entry.quantity,
                          });
                        }
                      }}
                      title="Edit custom item"
                      className="rounded-[2px] p-0.5 text-[var(--folio-ink-muted)] hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onRemoveItem(entry.instanceId)}
                    title="Remove item"
                    className="rounded-[2px] p-0.5 text-[var(--folio-ink-faint)] hover:bg-[var(--folio-accent-soft)] hover:text-[var(--folio-accent)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Item Search Picker (Standard Gear + Magic Items Compendium) */}
      <div className="space-y-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-0.5 text-[10px]">
            {(
              [
                { id: 'standard', label: 'Standard Gear' },
                { id: 'magic', label: 'Magic Items' },
                { id: 'all', label: 'All' },
              ] as const
            ).map((src) => (
              <button
                key={src.id}
                type="button"
                onClick={() => {
                  setItemSourceFilter(src.id);
                  if (src.id === 'standard') setRarityFilter('all');
                }}
                className={`rounded-[2px] px-2 py-0.5 font-medium transition ${
                  itemSourceFilter === src.id
                    ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                    : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                }`}
              >
                {src.label}
              </button>
            ))}
          </div>

          {itemSourceFilter !== 'standard' && (
            <div className="flex flex-wrap items-center gap-2">
              {sheet.state.ruleset === '2024' && (
                <label className="flex cursor-pointer items-center gap-1 text-[10px] text-[var(--folio-ink-muted)]">
                  <input
                    type="checkbox"
                    checked={includeLegacyMagic}
                    onChange={(e) => setIncludeLegacyMagic(e.target.checked)}
                    className="h-3 w-3 accent-[var(--folio-ink)]"
                  />
                  Include Legacy/2014
                </label>
              )}
              <select
                aria-label="Filter by rarity"
                value={rarityFilter}
                onChange={(e) => setRarityFilter(e.target.value)}
                className="folio-pencil-box rounded-[2px] px-2 py-0.5 text-[10px] text-[var(--folio-ink)] outline-none"
              >
                <option value="all">All Rarities</option>
                <option value="common">Common</option>
                <option value="uncommon">Uncommon</option>
                <option value="rare">Rare</option>
                <option value="very rare">Very Rare</option>
                <option value="legendary">Legendary</option>
                <option value="artifact">Artifact</option>
              </select>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`rounded-[2px] border px-2 py-0.5 text-[10px] font-medium transition ${
                  category === cat.id
                    ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                    : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--folio-ink-muted)]">
            <input
              type="checkbox"
              checked={proficientOnly}
              onChange={(e) => setProficientOnly(e.target.checked)}
              className="h-3 w-3 accent-[var(--folio-ink)]"
            />
            Proficient only
          </label>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--folio-ink-faint)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              itemSourceFilter === 'magic'
                ? 'Search magic items (Cloak of Protection, Sun Blade, Wand...)'
                : 'Search armor, shields, weapons, gear...'
            }
            className="folio-pencil-box w-full rounded-[2px] py-1.5 pl-8 pr-2.5 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)]"
          />
        </div>

        <div className="max-h-44 divide-y divide-[var(--folio-rule)] overflow-y-auto pr-1">
          {filteredCatalog.length === 0 ? (
            <p className="py-2 text-center text-[11px] text-[var(--folio-ink-muted)]">
              No matching items.
            </p>
          ) : (
            filteredCatalog.map((item) => {
              const prof = isItemProficient(item);
              const metaParts: string[] = [];
              if (item.category === 'armor') {
                metaParts.push(`AC ${item.ac ?? 10}${item.magicBonus ? ` +${item.magicBonus}` : ''} · ${item.armorCategory}`);
              } else if (item.category === 'shield') {
                metaParts.push(`+${(item.ac ?? 2) + (item.magicBonus ?? 0)} AC`);
              } else if (item.category === 'weapon') {
                metaParts.push(
                  `${item.damage ?? '1'} ${item.damageType ?? ''}${item.magicBonus ? ` (+${item.magicBonus})` : ''}`.trim()
                );
              }
              if (item.acBonus) metaParts.push(`+${item.acBonus} AC`);
              if (item.savingThrowBonus) metaParts.push(`+${item.savingThrowBonus} Saves`);
              if (item.spellAttackBonus) metaParts.push(`+${item.spellAttackBonus} Spell Atk`);
              if (item.spellSaveDcBonus) metaParts.push(`+${item.spellSaveDcBonus} Spell DC`);
              if (item.isMagic && item.rarity) metaParts.push(item.rarity);
              if (item.requiresAttunement) metaParts.push('Attune');
              if (metaParts.length === 0) {
                metaParts.push(item.weight ? `${item.weight} lb` : 'Gear');
              }

              return (
                <div
                  key={item.id}
                  title={item.description}
                  className="flex items-center justify-between gap-2 py-1.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[var(--folio-ink)]">{item.name}</span>
                      <span className="font-folio-mono text-[10px] text-[var(--folio-ink-faint)]">
                        {item.source}
                      </span>
                      {prof === false && (
                        <span className="font-folio-mono text-[9px] text-[var(--folio-accent)]">
                          (Non-Prof)
                        </span>
                      )}
                    </div>
                    <div className="truncate text-[10px] text-[var(--folio-ink-muted)]">
                      {metaParts.join(' · ')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAddItem(item)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-rule-strong)] hover:bg-[var(--folio-ink)] hover:text-[var(--folio-paper)]"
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

      {showCustomModal && (
        <Suspense fallback={null}>
          <CustomItemModal
            onClose={() => setShowCustomModal(false)}
            onSave={onCreateCustomItem}
          />
        </Suspense>
      )}

      {editingEntry && (
        <Suspense fallback={null}>
          <CustomItemModal
            initialItem={editingEntry.def}
            initialQuantity={editingEntry.quantity}
            onClose={() => setEditingEntry(null)}
            onSave={(updatedDef, qty) => {
              onUpdateCustomItem(editingEntry.instanceId, updatedDef, qty);
              setEditingEntry(null);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
