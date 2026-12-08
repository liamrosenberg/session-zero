import { useMemo, useState } from 'react';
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
import { CustomItemModal } from './CustomItemModal';
import { filterAndRankBySearch } from '../utils/search';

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

const CURRENCY_KEYS: Array<{ key: keyof CurrencyPouch; label: string }> = [
  { key: 'pp', label: 'PP' },
  { key: 'gp', label: 'GP' },
  { key: 'ep', label: 'EP' },
  { key: 'sp', label: 'SP' },
  { key: 'cp', label: 'CP' },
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

  const lowerWeaponProfs = useMemo(
    () => sheet.proficiencies.weapons.map((w) => w.toLowerCase()),
    [sheet.proficiencies.weapons]
  );

  const isItemProficient = (item: CompendiumItem): boolean | null => {
    if (item.category === 'armor' && item.armorCategory) {
      return sheet.armorProficiencies[item.armorCategory];
    }
    if (item.category === 'shield') {
      return sheet.armorProficiencies.shield;
    }
    if (item.category === 'weapon') {
      const name = item.name.toLowerCase();
      return lowerWeaponProfs.some(
        (p) =>
          (item.weaponCategory === 'simple' && p.includes('simple')) ||
          (item.weaponCategory === 'martial' && p.includes('martial')) ||
          p.includes(name) ||
          name.includes(p.replace(/s$/, ''))
      );
    }
    return null;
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
    <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
            Inventory &amp; Equipment
          </h2>
          <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
            {sheet.inventory.length} · {sheet.totalWeight} lb
          </span>
          <span
            title={`Attuned magic items (limit ${sheet.attunement.limit})`}
            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
              sheet.attunement.exceeded
                ? 'border-zinc-400 bg-zinc-800 font-semibold text-zinc-50'
                : 'border-zinc-800 bg-zinc-950 text-zinc-400'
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
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                showStartingGear
                  ? 'border-zinc-500 bg-zinc-800 text-zinc-100'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600'
              }`}
            >
              <Package className="h-3 w-3" />
              Add Starting Equipment
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowCustomModal(true)}
            className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-zinc-600"
          >
            <Sparkles className="h-3 w-3" />
            Create Custom Item
          </button>
        </div>
      </div>

      {showStartingGear && hasStartingPackages && (
        <div className="mb-3 space-y-2.5 rounded-lg border border-zinc-800 bg-zinc-950/80 p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Starting Equipment Packages
            </span>
            <span className="text-[10px] text-zinc-500">Appends to inventory &amp; coins</span>
          </div>

          {classStartingPackages && classStartingPackages.length > 0 && activeClassPkg && (
            <div className="space-y-1.5 rounded-md border border-zinc-800/80 bg-zinc-900/40 p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-zinc-200">
                  Class: {startingClassName ?? 'Starting Class'}
                </span>
                <div className="flex items-center gap-1.5">
                  <select
                    value={Math.min(selectedClassPkgIdx, classStartingPackages.length - 1)}
                    onChange={(e) => setSelectedClassPkgIdx(Number(e.target.value))}
                    className="rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-[11px] text-zinc-100 outline-none"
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
                    className="rounded bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-950 transition hover:bg-white"
                  >
                    Import
                  </button>
                </div>
              </div>
              <p className="text-[11px] leading-relaxed text-zinc-400">
                {formatPackageSummary(activeClassPkg)}
              </p>
            </div>
          )}

          {backgroundStartingPackages && backgroundStartingPackages.length > 0 && activeBgPkg && (
            <div className="space-y-1.5 rounded-md border border-zinc-800/80 bg-zinc-900/40 p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-zinc-200">
                  Background: {backgroundName ?? 'Background'}
                </span>
                <div className="flex items-center gap-1.5">
                  <select
                    value={Math.min(selectedBgPkgIdx, backgroundStartingPackages.length - 1)}
                    onChange={(e) => setSelectedBgPkgIdx(Number(e.target.value))}
                    className="rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-[11px] text-zinc-100 outline-none"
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
                    className="rounded bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-950 transition hover:bg-white"
                  >
                    Import
                  </button>
                </div>
              </div>
              <p className="text-[11px] leading-relaxed text-zinc-400">
                {formatPackageSummary(activeBgPkg)}
              </p>
            </div>
          )}
        </div>
      )}

      {sheet.attunement.exceeded && (
        <div className="mb-3 flex items-start gap-2 rounded-md border border-zinc-500 bg-zinc-900 px-3 py-2 text-[11px] leading-relaxed text-zinc-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-200" />
          <span>
            Attunement limit exceeded ({sheet.attunement.count} / {sheet.attunement.limit}). Standard
            5e rules allow at most {sheet.attunement.limit} attuned items at once (manual override
            active).
          </span>
        </div>
      )}

      {sheet.armorProficiencyWarning && (
        <div className="mb-3 flex items-start gap-2 rounded-md border border-zinc-600 bg-zinc-900 px-3 py-2 text-[11px] leading-relaxed text-zinc-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-300" />
          <span>{sheet.armorProficiencyWarning}</span>
        </div>
      )}

      {/* Currency Pouch */}
      <div className="mb-3 grid grid-cols-5 gap-1.5">
        {CURRENCY_KEYS.map(({ key, label }) => (
          <div
            key={key}
            className="flex flex-col items-center rounded-md border border-zinc-800/80 bg-zinc-950/70 px-1.5 py-1.5"
          >
            <label
              htmlFor={`currency-${key}`}
              className="text-[9px] font-semibold uppercase tracking-wider text-zinc-500"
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
              className="mt-0.5 w-full bg-transparent text-center font-mono text-xs text-zinc-100 outline-none"
            />
          </div>
        ))}
      </div>

      {/* Owned Inventory Items */}
      {sheet.inventory.length > 0 && (
        <div className="mb-3.5 divide-y divide-zinc-800/60 rounded-lg border border-zinc-800/80 bg-zinc-950/60">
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
                className="flex items-center justify-between gap-2 px-2.5 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-xs font-medium text-zinc-100">
                      {entry.name}
                    </span>
                    {entry.isMagic && entry.rarity && (
                      <span className="rounded border border-zinc-700/80 bg-zinc-900/90 px-1 font-mono text-[9px] capitalize text-zinc-400">
                        {entry.rarity}
                      </span>
                    )}
                    {entry.isPactWeapon && (
                      <span className="rounded border border-zinc-500 bg-zinc-800 px-1 font-mono text-[9px] text-zinc-100">
                        Pact
                      </span>
                    )}
                    {entry.isBondedWeapon && (
                      <span className="rounded border border-zinc-500 bg-zinc-800 px-1 font-mono text-[9px] text-zinc-100">
                        Bonded
                      </span>
                    )}
                    {entry.isCustom && (
                      <span className="rounded border border-zinc-700 bg-zinc-900 px-1 font-mono text-[9px] text-zinc-300">
                        Custom
                      </span>
                    )}
                    {entry.proficient === true && (
                      <span className="rounded border border-zinc-800 bg-zinc-900 px-1 font-mono text-[9px] text-zinc-400">
                        Prof
                      </span>
                    )}
                    {entry.proficient === false && (
                      <span className="rounded border border-zinc-600 bg-zinc-800 px-1 font-mono text-[9px] font-medium text-zinc-100">
                        Non-Prof
                      </span>
                    )}
                    {entry.attunementWarning && (
                      <span
                        title={`${entry.attunementWarning} (prerequisite not met)`}
                        className="rounded border border-zinc-600 bg-zinc-900 px-1 font-mono text-[9px] text-zinc-200"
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
                          className="rounded border border-zinc-600 bg-zinc-900 px-1 font-mono text-[9px] text-zinc-200"
                        >
                          STR &lt; {itemMeta.strengthReq}
                        </span>
                      )}
                  </div>
                  <div className="truncate text-[10px] text-zinc-500">{entry.summary}</div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {canBePactWeapon && (
                    <button
                      type="button"
                      onClick={() => onTogglePactWeapon(entry.instanceId)}
                      title="Designate as Pact of the Blade weapon (grants proficiency & uses CHA if higher)"
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-medium transition ${
                        entry.isPactWeapon
                          ? 'border-zinc-300 bg-zinc-800 text-zinc-100'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-500 hover:border-zinc-600 hover:text-zinc-200'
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
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-medium transition ${
                        entry.isBondedWeapon
                          ? 'border-zinc-300 bg-zinc-800 text-zinc-100'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-500 hover:border-zinc-600 hover:text-zinc-200'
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
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-medium transition ${
                        isAttuned
                          ? 'border-zinc-400 bg-zinc-800 text-zinc-100'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-500 hover:text-zinc-300'
                      }`}
                    >
                      {isAttuned ? 'Attuned' : 'Attune'}
                    </button>
                  )}

                  {canEquip && (
                    <button
                      type="button"
                      onClick={() => onToggleEquip(entry.instanceId, itemMap.get(entry.itemId))}
                      className={`rounded border px-2 py-0.5 text-[10px] font-medium transition ${
                        entry.equipped
                          ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                      }`}
                    >
                      {entry.equipped ? 'Equipped' : 'Equip'}
                    </button>
                  )}

                  <div className="flex items-center rounded border border-zinc-800 bg-zinc-900 text-[10px]">
                    <button
                      type="button"
                      onClick={() => onUpdateQuantity(entry.instanceId, -1)}
                      className="px-1.5 py-0.5 text-zinc-400 hover:text-zinc-100"
                    >
                      −
                    </button>
                    <span className="min-w-[18px] text-center font-mono text-zinc-200">
                      {entry.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => onUpdateQuantity(entry.instanceId, 1)}
                      className="px-1.5 py-0.5 text-zinc-400 hover:text-zinc-100"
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
                      className="rounded p-0.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-100"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onRemoveItem(entry.instanceId)}
                    title="Remove item"
                    className="rounded p-0.5 text-zinc-600 hover:bg-zinc-800 hover:text-zinc-200"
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
      <div className="space-y-2 rounded-lg border border-zinc-800/80 bg-zinc-950/50 p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-md border border-zinc-800 bg-zinc-900 p-0.5 text-[10px]">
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
                className={`rounded px-2 py-0.5 font-medium transition ${
                  itemSourceFilter === src.id
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {src.label}
              </button>
            ))}
          </div>

          {itemSourceFilter !== 'standard' && (
            <div className="flex flex-wrap items-center gap-2">
              {sheet.state.ruleset === '2024' && (
                <label className="flex cursor-pointer items-center gap-1 text-[10px] text-zinc-400">
                  <input
                    type="checkbox"
                    checked={includeLegacyMagic}
                    onChange={(e) => setIncludeLegacyMagic(e.target.checked)}
                    className="h-3 w-3 accent-zinc-200"
                  />
                  Include Legacy/2014
                </label>
              )}
              <select
                aria-label="Filter by rarity"
                value={rarityFilter}
                onChange={(e) => setRarityFilter(e.target.value)}
                className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-200 outline-none focus:border-zinc-600"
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
                className={`rounded px-2 py-0.5 text-[10px] font-medium transition ${
                  category === cat.id
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-zinc-400">
            <input
              type="checkbox"
              checked={proficientOnly}
              onChange={(e) => setProficientOnly(e.target.checked)}
              className="h-3 w-3 accent-zinc-200"
            />
            Proficient only
          </label>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              itemSourceFilter === 'magic'
                ? 'Search magic items (Cloak of Protection, Sun Blade, Wand...)'
                : 'Search armor, shields, weapons, gear...'
            }
            className="w-full rounded-md border border-zinc-800 bg-zinc-900 py-1.5 pl-8 pr-2.5 text-xs text-zinc-100 outline-none focus:border-zinc-500"
          />
        </div>

        <div className="max-h-44 divide-y divide-zinc-800/50 overflow-y-auto pr-1">
          {filteredCatalog.length === 0 ? (
            <p className="py-2 text-center text-[11px] text-zinc-500">No matching items.</p>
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
                      <span className="truncate text-zinc-200">{item.name}</span>
                      <span className="text-[10px] text-zinc-600">{item.source}</span>
                      {prof === false && (
                        <span className="font-mono text-[9px] text-zinc-500">(Non-Prof)</span>
                      )}
                    </div>
                    <div className="truncate text-[10px] text-zinc-500">
                      {metaParts.join(' · ')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAddItem(item)}
                    className="inline-flex shrink-0 items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100"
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
        <CustomItemModal
          onClose={() => setShowCustomModal(false)}
          onSave={onCreateCustomItem}
        />
      )}

      {editingEntry && (
        <CustomItemModal
          initialItem={editingEntry.def}
          initialQuantity={editingEntry.quantity}
          onClose={() => setEditingEntry(null)}
          onSave={(updatedDef, qty) => {
            onUpdateCustomItem(editingEntry.instanceId, updatedDef, qty);
            setEditingEntry(null);
          }}
        />
      )}
    </div>
  );
}
