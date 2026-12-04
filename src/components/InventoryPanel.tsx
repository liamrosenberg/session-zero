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

interface InventoryPanelProps {
  sheet: CharacterSheet;
  items: CompendiumItem[];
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
  customItems,
  currency,
  onAddItem,
  onCreateCustomItem,
  onUpdateCustomItem,
  onToggleEquip,
  onToggleAttune,
  onTogglePactWeapon,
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

  const itemMap = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const customMap = useMemo(() => new Map(customItems.map((c) => [c.id, c])), [customItems]);

  const isItemProficient = (item: CompendiumItem): boolean | null => {
    if (item.category === 'armor' && item.armorCategory) {
      return sheet.armorProficiencies[item.armorCategory];
    }
    if (item.category === 'shield') {
      return sheet.armorProficiencies.shield;
    }
    if (item.category === 'weapon') {
      const lowerProfs = sheet.proficiencies.weapons.map((w) => w.toLowerCase());
      const name = item.name.toLowerCase();
      return lowerProfs.some(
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
    const q = search.trim().toLowerCase();
    return items
      .filter((item) => {
        if (category !== 'all' && item.category !== category) return false;
        if (proficientOnly) {
          const prof = isItemProficient(item);
          if (prof === false) return false;
        }
        if (q && !item.name.toLowerCase().includes(q)) return false;
        return true;
      })
      .slice(0, 40);
  }, [
    items,
    category,
    proficientOnly,
    search,
    sheet.armorProficiencies,
    sheet.proficiencies.weapons,
  ]);

  return (
    <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
            Inventory &amp; Equipment
          </h2>
          <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
            {sheet.inventory.length} · {sheet.totalWeight} lb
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
              entry.isCustom;

            const itemMeta = itemMap.get(entry.itemId) ?? customMap.get(entry.itemId);
            const canBePactWeapon =
              sheet.hasPactOfTheBlade &&
              entry.equipped &&
              entry.category === 'weapon' &&
              itemMeta?.weaponRangeType !== 'ranged';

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
                    {entry.isPactWeapon && (
                      <span className="rounded border border-zinc-500 bg-zinc-800 px-1 font-mono text-[9px] text-zinc-100">
                        Pact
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
                  {entry.requiresAttunement && (
                    <button
                      type="button"
                      onClick={() => onToggleAttune(entry.instanceId)}
                      title="Toggle attunement"
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-medium transition ${
                        entry.attuned !== false
                          ? 'border-zinc-500 bg-zinc-800 text-zinc-100'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-500 hover:text-zinc-300'
                      }`}
                    >
                      {entry.attuned !== false ? 'Attuned' : 'Attune'}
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

      {/* Add Item Search Picker */}
      <div className="space-y-2 rounded-lg border border-zinc-800/80 bg-zinc-950/50 p-2.5">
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
            placeholder="Search armor, shields, weapons, gear..."
            className="w-full rounded-md border border-zinc-800 bg-zinc-900 py-1.5 pl-8 pr-2.5 text-xs text-zinc-100 outline-none focus:border-zinc-500"
          />
        </div>

        <div className="max-h-40 divide-y divide-zinc-800/50 overflow-y-auto pr-1">
          {filteredCatalog.length === 0 ? (
            <p className="py-2 text-center text-[11px] text-zinc-500">No matching items.</p>
          ) : (
            filteredCatalog.map((item) => {
              const prof = isItemProficient(item);
              const meta =
                item.category === 'armor'
                  ? `AC ${item.ac ?? 10} · ${item.armorCategory}`
                  : item.category === 'shield'
                    ? `+${item.ac ?? 2} AC`
                    : item.category === 'weapon'
                      ? `${item.damage ?? '1'} ${item.damageType ?? ''}`
                      : item.weight
                        ? `${item.weight} lb`
                        : 'Gear';

              return (
                <div
                  key={item.id}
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
                    <div className="text-[10px] text-zinc-500">{meta}</div>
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
