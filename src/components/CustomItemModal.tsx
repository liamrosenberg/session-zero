import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { ArmorCategory, ItemCategory } from '../types/compendium';
import type { CustomItemDefinition } from '../types/character';
import { generateCharacterId } from '../data/defaultCharacter';
import { WEAPON_MASTERY_DESCRIPTIONS } from '../engine/constants';

interface CustomItemModalProps {
  initialItem?: CustomItemDefinition;
  initialQuantity?: number;
  onClose: () => void;
  onSave: (item: CustomItemDefinition, quantity: number, equipImmediately: boolean) => void;
}

const WEAPON_PROPERTIES = [
  'Finesse',
  'Light',
  'Heavy',
  'Thrown',
  'Two-Handed',
  'Versatile',
  'Reach',
  'Ammunition',
];

const DAMAGE_TYPES = [
  'Slashing',
  'Piercing',
  'Bludgeoning',
  'Fire',
  'Cold',
  'Lightning',
  'Force',
  'Radiant',
  'Necrotic',
  'Psychic',
  'Acid',
  'Poison',
  'Thunder',
];

const MASTERIES = Object.keys(WEAPON_MASTERY_DESCRIPTIONS);

function initialDexCapMode(item?: CustomItemDefinition): 'auto' | 'uncapped' | '2' | '0' {
  if (!item || item.category !== 'armor' || item.maxDexBonus === undefined) return 'auto';
  if (item.maxDexBonus === null) return 'uncapped';
  if (item.maxDexBonus === 2) return '2';
  if (item.maxDexBonus === 0) return '0';
  return 'auto';
}

export function CustomItemModal({
  initialItem,
  initialQuantity = 1,
  onClose,
  onSave,
}: CustomItemModalProps) {
  const isEditing = Boolean(initialItem);

  const [name, setName] = useState(initialItem?.name ?? '');
  const [category, setCategory] = useState<ItemCategory>(initialItem?.category ?? 'weapon');
  const [quantityInput, setQuantityInput] = useState(String(Math.max(1, initialQuantity)));
  const [requiresAttunement, setRequiresAttunement] = useState(
    Boolean(initialItem?.requiresAttunement)
  );
  const [equipNow, setEquipNow] = useState(!isEditing);
  const [description, setDescription] = useState(initialItem?.description ?? '');

  // Armor / Shield fields
  const [armorCategory, setArmorCategory] = useState<ArmorCategory>(
    initialItem?.armorCategory && initialItem.armorCategory !== 'shield'
      ? initialItem.armorCategory
      : 'medium'
  );
  const [baseAcInput, setBaseAcInput] = useState(
    String(initialItem?.baseAc ?? (initialItem?.category === 'shield' ? 2 : 14))
  );
  const [dexCapMode, setDexCapMode] = useState<'auto' | 'uncapped' | '2' | '0'>(
    initialDexCapMode(initialItem)
  );
  const [magicBonus, setMagicBonus] = useState(initialItem?.magicBonus ?? (isEditing ? 0 : 1));

  // Weapon fields
  const [weaponCategory, setWeaponCategory] = useState<'simple' | 'martial'>(
    initialItem?.weaponCategory ?? 'martial'
  );
  const [weaponRangeType, setWeaponRangeType] = useState<'melee' | 'ranged'>(
    initialItem?.weaponRangeType ?? 'melee'
  );
  const [damage, setDamage] = useState(initialItem?.damage ?? '1d8');
  const [damageType, setDamageType] = useState(initialItem?.damageType ?? 'Slashing');
  const [range, setRange] = useState(initialItem?.range ?? '');
  const [properties, setProperties] = useState<string[]>(initialItem?.properties ?? []);
  const [mastery, setMastery] = useState<string>(initialItem?.mastery ?? '');

  // General flat bonuses
  const [acBonusInput, setAcBonusInput] = useState(String(initialItem?.acBonus ?? 0));
  const [savingThrowBonusInput, setSavingThrowBonusInput] = useState(
    String(initialItem?.savingThrowBonus ?? 0)
  );

  // U10: Escape key dismisses modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const toggleProperty = (prop: string) => {
    setProperties((prev) =>
      prev.includes(prop) ? prev.filter((p) => p !== prop) : [...prev, prop]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;

    let resolvedMaxDex: number | null | undefined;
    if (category === 'armor') {
      if (dexCapMode === 'uncapped') resolvedMaxDex = null;
      else if (dexCapMode === '2') resolvedMaxDex = 2;
      else if (dexCapMode === '0') resolvedMaxDex = 0;
      else resolvedMaxDex = armorCategory === 'heavy' ? 0 : armorCategory === 'medium' ? 2 : null;
    }

    const parsedBaseAc = Number(baseAcInput.trim());
    const baseAc = Number.isFinite(parsedBaseAc)
      ? Math.max(1, Math.min(30, Math.floor(parsedBaseAc)))
      : category === 'shield'
        ? 2
        : 10;
    const parsedAcBonus = Number(acBonusInput.trim());
    const acBonus = Number.isFinite(parsedAcBonus)
      ? Math.max(-10, Math.min(20, Math.floor(parsedAcBonus)))
      : 0;
    const parsedSaveBonus = Number(savingThrowBonusInput.trim());
    const savingThrowBonus = Number.isFinite(parsedSaveBonus)
      ? Math.max(-10, Math.min(20, Math.floor(parsedSaveBonus)))
      : 0;
    const parsedQty = Number(quantityInput.trim());
    const quantity = Number.isFinite(parsedQty) ? Math.max(1, Math.min(999, Math.floor(parsedQty))) : 1;

    const def: CustomItemDefinition = {
      id: initialItem?.id ?? `custom-${generateCharacterId()}`,
      name: trimmed,
      category,
      armorCategory:
        category === 'armor' ? armorCategory : category === 'shield' ? 'shield' : undefined,
      baseAc: category === 'armor' || category === 'shield' ? baseAc : undefined,
      maxDexBonus: category === 'armor' ? resolvedMaxDex : undefined,
      magicBonus: category !== 'gear' && magicBonus !== 0 ? magicBonus : undefined,
      damage: category === 'weapon' ? damage.trim() || '1d8' : undefined,
      damageType: category === 'weapon' ? damageType : undefined,
      weaponCategory: category === 'weapon' ? weaponCategory : undefined,
      weaponRangeType: category === 'weapon' ? weaponRangeType : undefined,
      properties: category === 'weapon' && properties.length > 0 ? properties : undefined,
      mastery: category === 'weapon' && mastery ? mastery : undefined,
      range: category === 'weapon' && range.trim() ? range.trim() : undefined,
      acBonus: acBonus !== 0 ? acBonus : undefined,
      savingThrowBonus: savingThrowBonus !== 0 ? savingThrowBonus : undefined,
      requiresAttunement,
      weight: initialItem?.weight,
      description: description.trim() || undefined,
    };

    onSave(def, Math.max(1, quantity), equipNow);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 backdrop-blur-xs sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="custom-item-modal-title"
        className="max-h-[90dvh] w-full max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-950 p-4 shadow-2xl sm:max-w-lg sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between border-b border-zinc-800 pb-3">
          <div>
            <h3 id="custom-item-modal-title" className="text-sm font-semibold text-zinc-100">
              {isEditing ? 'Edit Custom Item' : 'Create Custom Item'}
            </h3>
            <p className="text-[11px] text-zinc-500">
              Magical gear, homebrew weapons, or protective items
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close custom item dialog"
            className="rounded p-1 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-7">
              <label className="mb-1 block text-[11px] text-zinc-400">Item Name</label>
              <input
                type="text"
                required
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., +1 Longsword, Ring of Protection"
                className="w-full rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-zinc-100 outline-none focus:border-zinc-500"
              />
            </div>

            <div className="sm:col-span-5">
              <label className="mb-1 block text-[11px] text-zinc-400">Category</label>
              <select
                value={category}
                onChange={(e) => {
                  const next = e.target.value as ItemCategory;
                  setCategory(next);
                  if (next === 'shield') setBaseAcInput('2');
                  else if (next === 'armor') setBaseAcInput('14');
                }}
                className="w-full rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-zinc-100 outline-none focus:border-zinc-500"
              >
                <option value="weapon">Weapon</option>
                <option value="armor">Armor</option>
                <option value="shield">Shield</option>
                <option value="gear">Wondrous / Gear</option>
              </select>
            </div>
          </div>

          {category === 'armor' && (
            <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-zinc-800/80 bg-zinc-900/40 p-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-[10px] uppercase text-zinc-500">Armor Type</label>
                <select
                  value={armorCategory}
                  onChange={(e) => {
                    const next = e.target.value as ArmorCategory;
                    setArmorCategory(next);
                    if (next === 'light') setBaseAcInput('12');
                    else if (next === 'medium') setBaseAcInput('14');
                    else if (next === 'heavy') setBaseAcInput('18');
                  }}
                  className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-zinc-100"
                >
                  <option value="light">Light</option>
                  <option value="medium">Medium</option>
                  <option value="heavy">Heavy</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10px] uppercase text-zinc-500">Base AC</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={baseAcInput}
                  onChange={(e) => setBaseAcInput(e.target.value)}
                  className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-zinc-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] uppercase text-zinc-500">Magic Bonus</label>
                <select
                  value={magicBonus}
                  onChange={(e) => setMagicBonus(Number(e.target.value))}
                  className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-zinc-100"
                >
                  <option value={0}>+0</option>
                  <option value={1}>+1</option>
                  <option value={2}>+2</option>
                  <option value={3}>+3</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10px] uppercase text-zinc-500">DEX Cap</label>
                <select
                  value={dexCapMode}
                  onChange={(e) =>
                    setDexCapMode(e.target.value as 'auto' | 'uncapped' | '2' | '0')
                  }
                  className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-zinc-100"
                >
                  <option value="auto">Default</option>
                  <option value="uncapped">Full DEX</option>
                  <option value="2">Max +2</option>
                  <option value="0">No DEX</option>
                </select>
              </div>
            </div>
          )}

          {category === 'shield' && (
            <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-zinc-800/80 bg-zinc-900/40 p-3">
              <div>
                <label className="mb-1 block text-[10px] uppercase text-zinc-500">Base Shield AC</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={baseAcInput}
                  onChange={(e) => setBaseAcInput(e.target.value)}
                  className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-zinc-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] uppercase text-zinc-500">Magic Bonus</label>
                <select
                  value={magicBonus}
                  onChange={(e) => setMagicBonus(Number(e.target.value))}
                  className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-zinc-100"
                >
                  <option value={0}>+0</option>
                  <option value={1}>+1</option>
                  <option value={2}>+2</option>
                  <option value={3}>+3</option>
                </select>
              </div>
            </div>
          )}

          {category === 'weapon' && (
            <div className="space-y-2.5 rounded-lg border border-zinc-800/80 bg-zinc-900/40 p-3">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[10px] uppercase text-zinc-500">Damage</label>
                  <input
                    type="text"
                    value={damage}
                    onChange={(e) => setDamage(e.target.value)}
                    placeholder="1d8"
                    className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] uppercase text-zinc-500">Type</label>
                  <select
                    value={damageType}
                    onChange={(e) => setDamageType(e.target.value)}
                    className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-zinc-100"
                  >
                    {DAMAGE_TYPES.map((dt) => (
                      <option key={dt} value={dt}>
                        {dt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] uppercase text-zinc-500">Magic Bonus</label>
                  <select
                    value={magicBonus}
                    onChange={(e) => setMagicBonus(Number(e.target.value))}
                    className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-zinc-100"
                  >
                    <option value={0}>+0</option>
                    <option value={1}>+1</option>
                    <option value={2}>+2</option>
                    <option value={3}>+3</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] uppercase text-zinc-500">Range (ft)</label>
                  <input
                    type="text"
                    value={range}
                    onChange={(e) => setRange(e.target.value)}
                    placeholder="e.g. 20/60"
                    className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-zinc-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="mb-1 block text-[10px] uppercase text-zinc-500">Proficiency</label>
                  <select
                    value={weaponCategory}
                    onChange={(e) => setWeaponCategory(e.target.value as 'simple' | 'martial')}
                    className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-zinc-100"
                  >
                    <option value="simple">Simple</option>
                    <option value="martial">Martial</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] uppercase text-zinc-500">Attack Type</label>
                  <select
                    value={weaponRangeType}
                    onChange={(e) => setWeaponRangeType(e.target.value as 'melee' | 'ranged')}
                    className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-zinc-100"
                  >
                    <option value="melee">Melee</option>
                    <option value="ranged">Ranged</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] uppercase text-zinc-500">
                    Mastery (2024)
                  </label>
                  <select
                    value={mastery}
                    onChange={(e) => setMastery(e.target.value)}
                    className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-zinc-100"
                  >
                    <option value="">None</option>
                    {MASTERIES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-[10px] uppercase text-zinc-500">Properties</span>
                <div className="flex flex-wrap gap-1.5">
                  {WEAPON_PROPERTIES.map((prop) => {
                    const active = properties.includes(prop);
                    return (
                      <button
                        key={prop}
                        type="button"
                        onClick={() => toggleProperty(prop)}
                        className={`rounded border px-2 py-0.5 text-[11px] transition ${
                          active
                            ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                            : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-600'
                        }`}
                      >
                        {prop}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2.5 rounded-lg border border-zinc-800/80 bg-zinc-900/40 p-3">
            <div>
              <label className="mb-1 block text-[10px] uppercase text-zinc-500">Flat AC Bonus</label>
              <input
                type="text"
                inputMode="numeric"
                value={acBonusInput}
                onChange={(e) => setAcBonusInput(e.target.value)}
                className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-zinc-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] uppercase text-zinc-500">All Saves Bonus</label>
              <input
                type="text"
                inputMode="numeric"
                value={savingThrowBonusInput}
                onChange={(e) => setSavingThrowBonusInput(e.target.value)}
                className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-zinc-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] uppercase text-zinc-500">Quantity</label>
              <input
                type="text"
                inputMode="numeric"
                value={quantityInput}
                onChange={(e) => setQuantityInput(e.target.value)}
                className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-zinc-100"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="flex cursor-pointer items-center gap-1.5 text-zinc-300">
              <input
                type="checkbox"
                checked={requiresAttunement}
                onChange={(e) => setRequiresAttunement(e.target.checked)}
                className="h-3.5 w-3.5 accent-zinc-200"
              />
              Requires Attunement
            </label>
            {!isEditing && (
              <label className="flex cursor-pointer items-center gap-1.5 text-zinc-300">
                <input
                  type="checkbox"
                  checked={equipNow}
                  onChange={(e) => setEquipNow(e.target.checked)}
                  className="h-3.5 w-3.5 accent-zinc-200"
                />
                Equip immediately
              </label>
            )}
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">Description / Notes</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional rules text or flavor notes..."
              className="w-full rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-zinc-100 outline-none focus:border-zinc-500"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-zinc-800 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1.5 font-medium text-zinc-300 hover:border-zinc-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-md bg-zinc-100 px-3.5 py-1.5 font-medium text-zinc-950 hover:bg-white"
            >
              {isEditing ? 'Save Changes' : 'Add Item'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
