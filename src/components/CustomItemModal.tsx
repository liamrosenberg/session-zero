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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--folio-backdrop)] p-2 backdrop-blur-xs sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="custom-item-modal-title"
        className="flex max-h-[90dvh] w-full max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] text-[var(--folio-ink)] shadow-2xl sm:max-w-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between px-4 py-3 sm:px-5">
          <div>
            <h3
              id="custom-item-modal-title"
              className="font-folio-display text-base font-semibold tracking-tight text-[var(--folio-ink)]"
            >
              {isEditing ? 'Edit Custom Item' : 'Create Custom Item'}
            </h3>
            <p className="text-[11px] text-[var(--folio-ink-muted)]">
              Magical gear, homebrew weapons, or protective items
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close custom item dialog"
            className="rounded-[2px] p-1 text-[var(--folio-ink-muted)] hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="folio-rule-double shrink-0" aria-hidden="true" />

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col text-xs">
          <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-4 sm:p-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-7">
                <label className="mb-1 block text-[11px] font-medium text-[var(--folio-ink-muted)]">
                  Item Name
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., +1 Longsword, Ring of Protection"
                  className="folio-pencil-box w-full rounded-[2px] px-2.5 py-1.5 text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)]"
                />
              </div>

              <div className="sm:col-span-5">
                <label className="mb-1 block text-[11px] font-medium text-[var(--folio-ink-muted)]">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => {
                    const next = e.target.value as ItemCategory;
                    setCategory(next);
                    if (next === 'shield') setBaseAcInput('2');
                    else if (next === 'armor') setBaseAcInput('14');
                  }}
                  className="folio-pencil-box w-full rounded-[2px] px-2.5 py-1.5 text-[var(--folio-ink)] outline-none"
                >
                  <option value="weapon">Weapon</option>
                  <option value="armor">Armor</option>
                  <option value="shield">Shield</option>
                  <option value="gear">Wondrous / Gear</option>
                </select>
              </div>
            </div>

            {category === 'armor' && (
              <div className="grid grid-cols-2 gap-2.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-3 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                    Armor Type
                  </label>
                  <select
                    value={armorCategory}
                    onChange={(e) => {
                      const next = e.target.value as ArmorCategory;
                      setArmorCategory(next);
                      if (next === 'light') setBaseAcInput('12');
                      else if (next === 'medium') setBaseAcInput('14');
                      else if (next === 'heavy') setBaseAcInput('18');
                    }}
                    className="w-full rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 text-[var(--folio-ink)] outline-none"
                  >
                    <option value="light">Light</option>
                    <option value="medium">Medium</option>
                    <option value="heavy">Heavy</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                    Base AC
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={baseAcInput}
                    onChange={(e) => setBaseAcInput(e.target.value)}
                    className="w-full rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 font-folio-mono text-[var(--folio-ink)] outline-none tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                    Magic Bonus
                  </label>
                  <select
                    value={magicBonus}
                    onChange={(e) => setMagicBonus(Number(e.target.value))}
                    className="w-full rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 font-folio-mono text-[var(--folio-ink)] outline-none tabular-nums"
                  >
                    <option value={0}>+0</option>
                    <option value={1}>+1</option>
                    <option value={2}>+2</option>
                    <option value={3}>+3</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                    DEX Cap
                  </label>
                  <select
                    value={dexCapMode}
                    onChange={(e) =>
                      setDexCapMode(e.target.value as 'auto' | 'uncapped' | '2' | '0')
                    }
                    className="w-full rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 text-[var(--folio-ink)] outline-none"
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
              <div className="grid grid-cols-2 gap-2.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-3">
                <div>
                  <label className="mb-1 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                    Base Shield AC
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={baseAcInput}
                    onChange={(e) => setBaseAcInput(e.target.value)}
                    className="w-full rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 font-folio-mono text-[var(--folio-ink)] outline-none tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                    Magic Bonus
                  </label>
                  <select
                    value={magicBonus}
                    onChange={(e) => setMagicBonus(Number(e.target.value))}
                    className="w-full rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 font-folio-mono text-[var(--folio-ink)] outline-none tabular-nums"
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
              <div className="space-y-2.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-3">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                      Damage
                    </label>
                    <input
                      type="text"
                      value={damage}
                      onChange={(e) => setDamage(e.target.value)}
                      placeholder="1d8"
                      className="w-full rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 font-folio-mono text-[var(--folio-ink)] outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                      Type
                    </label>
                    <select
                      value={damageType}
                      onChange={(e) => setDamageType(e.target.value)}
                      className="w-full rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 text-[var(--folio-ink)] outline-none"
                    >
                      {DAMAGE_TYPES.map((dt) => (
                        <option key={dt} value={dt}>
                          {dt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                      Magic Bonus
                    </label>
                    <select
                      value={magicBonus}
                      onChange={(e) => setMagicBonus(Number(e.target.value))}
                      className="w-full rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 font-folio-mono text-[var(--folio-ink)] outline-none tabular-nums"
                    >
                      <option value={0}>+0</option>
                      <option value={1}>+1</option>
                      <option value={2}>+2</option>
                      <option value={3}>+3</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                      Range (ft)
                    </label>
                    <input
                      type="text"
                      value={range}
                      onChange={(e) => setRange(e.target.value)}
                      placeholder="e.g. 20/60"
                      className="w-full rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 font-folio-mono text-[var(--folio-ink)] outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                      Proficiency
                    </label>
                    <select
                      value={weaponCategory}
                      onChange={(e) => setWeaponCategory(e.target.value as 'simple' | 'martial')}
                      className="w-full rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 text-[var(--folio-ink)] outline-none"
                    >
                      <option value="simple">Simple</option>
                      <option value="martial">Martial</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                      Attack Type
                    </label>
                    <select
                      value={weaponRangeType}
                      onChange={(e) => setWeaponRangeType(e.target.value as 'melee' | 'ranged')}
                      className="w-full rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 text-[var(--folio-ink)] outline-none"
                    >
                      <option value="melee">Melee</option>
                      <option value="ranged">Ranged</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                      Mastery (2024)
                    </label>
                    <select
                      value={mastery}
                      onChange={(e) => setMastery(e.target.value)}
                      className="w-full rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 text-[var(--folio-ink)] outline-none"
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
                  <span className="mb-1.5 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                    Properties
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {WEAPON_PROPERTIES.map((prop) => {
                      const active = properties.includes(prop);
                      return (
                        <button
                          key={prop}
                          type="button"
                          onClick={() => toggleProperty(prop)}
                          className={`rounded-[2px] border px-2 py-0.5 text-[11px] transition ${
                            active
                              ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                              : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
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

            <div className="grid grid-cols-3 gap-2.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-3">
              <div>
                <label className="mb-1 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                  Flat AC Bonus
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={acBonusInput}
                  onChange={(e) => setAcBonusInput(e.target.value)}
                  className="w-full rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 font-folio-mono text-[var(--folio-ink)] outline-none tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                  All Saves Bonus
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={savingThrowBonusInput}
                  onChange={(e) => setSavingThrowBonusInput(e.target.value)}
                  className="w-full rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 font-folio-mono text-[var(--folio-ink)] outline-none tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                  Quantity
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={quantityInput}
                  onChange={(e) => setQuantityInput(e.target.value)}
                  className="w-full rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 font-folio-mono text-[var(--folio-ink)] outline-none tabular-nums"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <label className="flex cursor-pointer items-center gap-1.5 text-[var(--folio-ink)]">
                <input
                  type="checkbox"
                  checked={requiresAttunement}
                  onChange={(e) => setRequiresAttunement(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[var(--folio-ink)]"
                />
                Requires Attunement
              </label>
              {!isEditing && (
                <label className="flex cursor-pointer items-center gap-1.5 text-[var(--folio-ink)]">
                  <input
                    type="checkbox"
                    checked={equipNow}
                    onChange={(e) => setEquipNow(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[var(--folio-ink)]"
                  />
                  Equip immediately
                </label>
              )}
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[var(--folio-ink-muted)]">
                Description / Notes
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional rules text or flavor notes..."
                className="folio-pencil-box w-full rounded-[2px] px-2.5 py-1.5 text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)]"
              />
            </div>
          </div>

          <div className="flex shrink-0 justify-end gap-2 border-t border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-4 py-3 sm:px-5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3 py-1.5 font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-rule-strong)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-[2px] bg-[var(--folio-ink)] px-3.5 py-1.5 font-medium text-[var(--folio-paper)] transition hover:opacity-90"
            >
              {isEditing ? 'Save Changes' : 'Add Item'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
