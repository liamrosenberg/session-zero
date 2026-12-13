import { useState } from 'react';
import {
  AlertTriangle,
  Backpack,
  ChevronDown,
  ChevronRight,
  Coins,
  FlaskConical,
  KeyRound,
  Minus,
  Plus,
  Shield,
  Sparkles,
  Star,
} from 'lucide-react';
import type { CharacterSheet, ComputedInventoryItem, CurrencyPouch } from '../types/character';
import { CURRENCY_KEYS } from '../engine/constants';

interface PlayModeInventoryTabProps {
  sheet: CharacterSheet;
  readOnly?: boolean;
  onUpdateCurrency?: (key: keyof CurrencyPouch, value: number) => void;
  onToggleEquip?: (instanceId: string) => void;
  onToggleAttune?: (instanceId: string) => void;
  onToggleQuestItem?: (instanceId: string) => void;
  onUpdateItemQuantity?: (instanceId: string, delta: number) => void;
  onQuickAddQuestItem?: (name: string, note: string) => void;
}

const CONSUMABLE_PATTERN =
  /\b(potion|scroll|elixir|oil|poison|antitoxin|ration|torch|arrow|bolt|bullet|dart|needle|vial|flask|acid|alchemist|holy water|caltrop|ball bearing|healer|chalk|candle|tinderbox|incense|bomb|dust|salve|ointment|philter|feather token|bead of|ammunition)\b/i;

export function isLikelyConsumable(item: ComputedInventoryItem): boolean {
  if (item.category === 'armor' || item.category === 'shield') return false;
  const text = `${item.name} ${item.summary}`;
  return CONSUMABLE_PATTERN.test(text);
}

function InventoryItemRow({
  item,
  readOnly,
  showUseButton,
  onToggleEquip,
  onToggleAttune,
  onToggleQuestItem,
  onUpdateItemQuantity,
}: {
  item: ComputedInventoryItem;
  readOnly: boolean;
  showUseButton?: boolean;
  onToggleEquip?: (instanceId: string) => void;
  onToggleAttune?: (instanceId: string) => void;
  onToggleQuestItem?: (instanceId: string) => void;
  onUpdateItemQuantity?: (instanceId: string, delta: number) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const hasDesc = Boolean(item.description?.trim());

  return (
    <div className="print-avoid-break py-2 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex min-w-0 flex-1 items-start gap-1.5">
          {hasDesc ? (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="mt-0.5 shrink-0 text-zinc-500 hover:text-zinc-200"
              aria-label={`Toggle details for ${item.name}`}
            >
              {expanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </button>
          ) : (
            <span className="w-3.5 shrink-0" />
          )}

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => hasDesc && setExpanded((v) => !v)}
                className={`truncate text-left font-medium text-zinc-100 ${
                  hasDesc ? 'cursor-pointer hover:text-white' : 'cursor-default'
                }`}
              >
                {item.name}
              </button>
              {item.quantity > 1 && (
                <span className="rounded border border-zinc-800 bg-zinc-900 px-1 font-mono text-[10px] text-zinc-300 tabular-nums">
                  ×{item.quantity}
                </span>
              )}
              {item.isQuestItem && (
                <span className="rounded border border-zinc-500 bg-zinc-800 px-1 font-mono text-[9px] uppercase text-zinc-100">
                  Key Item
                </span>
              )}
              {item.isMagic && (
                <span className="rounded border border-zinc-700 bg-zinc-900 px-1 font-mono text-[9px] capitalize text-zinc-300">
                  {item.rarity && item.rarity !== 'none' ? item.rarity : 'Magic'}
                </span>
              )}
              {item.attuned && (
                <span className="rounded border border-zinc-300 bg-zinc-100 px-1 font-mono text-[9px] font-semibold uppercase text-zinc-950">
                  Attuned
                </span>
              )}
              {item.attunementWarning && (
                <span
                  title={`${item.attunementWarning} (prerequisite not met)`}
                  className="rounded border border-zinc-600 bg-zinc-900 px-1 font-mono text-[9px] text-zinc-200"
                >
                  Req
                </span>
              )}
              {item.proficient === false && (
                <span className="rounded border border-zinc-700 px-1 font-mono text-[9px] text-zinc-400">
                  Non-Prof
                </span>
              )}
            </div>
            {(item.summary || item.weight > 0) && (
              <div className="mt-0.5 text-[10px] text-zinc-500">
                {[item.summary, item.weight > 0 ? `${item.weight} lb` : null]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            )}
          </div>
        </div>

        {/* Interactive Controls */}
        <div className="flex shrink-0 items-center gap-1.5 print:hidden">
          {!readOnly && onToggleQuestItem && (
            <button
              type="button"
              onClick={() => onToggleQuestItem(item.instanceId)}
              title={item.isQuestItem ? 'Remove Quest / Key Item tag' : 'Tag as Quest / Key Item'}
              className={`inline-flex h-6 w-6 items-center justify-center rounded border transition ${
                item.isQuestItem
                  ? 'border-zinc-400 bg-zinc-800 text-zinc-100'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-600 hover:border-zinc-600 hover:text-zinc-200'
              }`}
            >
              <Star className={`h-3 w-3 ${item.isQuestItem ? 'fill-zinc-100' : ''}`} />
            </button>
          )}

          {!readOnly && item.requiresAttunement && onToggleAttune && (
            <button
              type="button"
              onClick={() => onToggleAttune(item.instanceId)}
              title={
                item.attunementWarning
                  ? `${item.attunementWarning} — prerequisite not met`
                  : item.attunementRequirement
                    ? `${item.attuned ? 'Unattune item' : 'Attune to item'} (${item.attunementRequirement})`
                    : item.attuned
                      ? 'Unattune item'
                      : 'Attune to item'
              }
              className={`rounded border px-1.5 py-0.5 text-[10px] font-medium transition ${
                item.attuned
                  ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
              }`}
            >
              {item.attuned ? 'Attuned' : 'Attune'}
            </button>
          )}

          {!readOnly &&
            (item.category === 'armor' ||
              item.category === 'shield' ||
              item.category === 'weapon' ||
              item.isMagic ||
              item.isCustom) &&
            onToggleEquip && (
              <button
                type="button"
                onClick={() => onToggleEquip(item.instanceId)}
                className={`rounded border px-1.5 py-0.5 text-[10px] font-medium transition ${
                  item.equipped
                    ? 'border-zinc-400 bg-zinc-800 text-zinc-100'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                }`}
              >
                {item.equipped ? 'Equipped' : 'Equip'}
              </button>
            )}

          {!readOnly && onUpdateItemQuantity && (
            <div className="flex items-center rounded border border-zinc-800 bg-zinc-950">
              <button
                type="button"
                onClick={() => {
                  if (
                    item.quantity <= 1 &&
                    (item.equipped || item.isQuestItem) &&
                    !window.confirm(
                      `Remove ${item.equipped ? 'equipped ' : ''}${item.isQuestItem ? 'Key Item ' : ''}"${item.name}" from inventory?`
                    )
                  ) {
                    return;
                  }
                  onUpdateItemQuantity(item.instanceId, -1);
                }}
                title={showUseButton ? 'Use 1 (decrease quantity)' : 'Decrease quantity'}
                className="inline-flex h-6 items-center gap-0.5 px-1.5 text-[10px] text-zinc-400 transition hover:text-zinc-100"
              >
                <Minus className="h-2.5 w-2.5" />
                {showUseButton && <span>Use</span>}
              </button>
              <span className="border-x border-zinc-800 px-1.5 font-mono text-[10px] text-zinc-300 tabular-nums">
                {item.quantity}
              </span>
              <button
                type="button"
                onClick={() => onUpdateItemQuantity(item.instanceId, 1)}
                title="Increase quantity"
                className="inline-flex h-6 items-center px-1.5 text-zinc-400 transition hover:text-zinc-100"
              >
                <Plus className="h-2.5 w-2.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {expanded && hasDesc && (
        <p className="mt-1.5 whitespace-pre-line rounded-md border border-zinc-800/80 bg-zinc-950/70 p-2.5 text-[11px] leading-relaxed text-zinc-400">
          {item.description}
        </p>
      )}
    </div>
  );
}

export function PlayModeInventoryTab({
  sheet,
  readOnly = false,
  onUpdateCurrency,
  onToggleEquip,
  onToggleAttune,
  onToggleQuestItem,
  onUpdateItemQuantity,
  onQuickAddQuestItem,
}: PlayModeInventoryTabProps) {
  const [showAddQuest, setShowAddQuest] = useState(false);
  const [questName, setQuestName] = useState('');
  const [questNote, setQuestNote] = useState('');

  const questItems = sheet.inventory.filter((i) => i.isQuestItem);
  const equippedGear = sheet.inventory.filter((i) => i.equipped);
  const consumables = sheet.inventory.filter((i) => !i.equipped && isLikelyConsumable(i));
  const otherGear = sheet.inventory.filter(
    (i) => !i.equipped && !isLikelyConsumable(i) && !i.isQuestItem
  );

  return (
    <div className="space-y-4">
      {/* Currency, Attunement & Weight Summary Bar */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4 lg:col-span-7">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              <Coins className="h-3.5 w-3.5 text-zinc-400" />
              Currency
            </h3>
            <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
              Total Weight: <strong className="text-zinc-200">{sheet.totalWeight} lb</strong>
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {CURRENCY_KEYS.map(({ key, label }) => {
              const val = sheet.state.currency[key] ?? 0;
              return (
                <div
                  key={key}
                  className="rounded-lg border border-zinc-800/80 bg-zinc-950/80 p-2 text-center"
                >
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    {label}
                  </div>
                  {readOnly || !onUpdateCurrency ? (
                    <div className="mt-1 font-mono text-sm font-semibold text-zinc-100 tabular-nums">
                      {val}
                    </div>
                  ) : (
                    <input
                      type="number"
                      min={0}
                      value={val}
                      aria-label={label}
                      onChange={(e) =>
                        onUpdateCurrency(key, Math.max(0, Math.floor(Number(e.target.value) || 0)))
                      }
                      className="mt-1 w-full rounded border border-zinc-800 bg-zinc-900 px-1 py-0.5 text-center font-mono text-sm font-semibold text-zinc-100 tabular-nums outline-none focus:border-zinc-500"
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Attunement Tracker */}
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4 lg:col-span-5">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              <Sparkles className="h-3.5 w-3.5 text-zinc-400" />
              Attunement
            </h3>
            <span
              className={`font-mono text-xs font-semibold tabular-nums ${
                sheet.attunement.exceeded ? 'text-zinc-100' : 'text-zinc-300'
              }`}
            >
              {sheet.attunement.count} / {sheet.attunement.limit}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {Array.from({ length: Math.max(sheet.attunement.limit, sheet.attunement.count) }).map(
              (_, i) => {
                const filled = i < sheet.attunement.count;
                const over = i >= sheet.attunement.limit;
                return (
                  <div
                    key={i}
                      className={`h-2 flex-1 rounded-full border transition ${
                        over
                          ? 'print-pip-filled border-zinc-200 bg-zinc-300'
                          : filled
                            ? 'print-pip-filled border-zinc-200 bg-zinc-100'
                            : 'print-pip-empty border-zinc-800 bg-zinc-950'
                      }`}
                  />
                );
              }
            )}
          </div>

          {sheet.attunement.exceeded && (
            <p className="mt-2 flex items-center gap-1.5 text-[11px] text-zinc-300">
              <AlertTriangle className="h-3 w-3 shrink-0" />
              Exceeds maximum attunement slots ({sheet.attunement.limit}).
            </p>
          )}

          <div className="mt-2.5 flex flex-wrap gap-1">
            {sheet.inventory.filter((i) => i.attuned).length === 0 ? (
              <span className="text-[11px] text-zinc-500">No attuned magic items.</span>
            ) : (
              sheet.inventory
                .filter((i) => i.attuned)
                .map((item) => (
                  <span
                    key={`att-${item.instanceId}`}
                    className="rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-[10px] text-zinc-200"
                  >
                    {item.name}
                  </span>
                ))
            )}
          </div>
        </div>
      </div>

      {/* Quest / Key Items Section */}
      <div
        className={`rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4 ${
          questItems.length === 0 ? 'print:hidden' : ''
        }`}
      >
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-400">
            <KeyRound className="h-3.5 w-3.5 text-zinc-400" />
            Quest &amp; Key Items
            <span className="font-mono text-[10px] text-zinc-500">({questItems.length})</span>
          </h3>

          {!readOnly && onQuickAddQuestItem && (
            <button
              type="button"
              onClick={() => setShowAddQuest((v) => !v)}
              className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[10px] font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100 print:hidden"
            >
              <Plus className="h-3 w-3" />
              Add Key Item
            </button>
          )}
        </div>

        {!readOnly && showAddQuest && onQuickAddQuestItem && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!questName.trim()) return;
              onQuickAddQuestItem(questName.trim(), questNote.trim());
              setQuestName('');
              setQuestNote('');
              setShowAddQuest(false);
            }}
            className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/80 p-2.5 text-xs print:hidden"
          >
            <input
              type="text"
              value={questName}
              onChange={(e) => setQuestName(e.target.value)}
              placeholder="Key item name (e.g. Obsidian Signet, Letter from Strahd)..."
              className="min-w-0 flex-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-zinc-500 sm:min-w-[180px]"
            />
            <input
              type="text"
              value={questNote}
              onChange={(e) => setQuestNote(e.target.value)}
              placeholder="Optional note / clue..."
              className="min-w-0 flex-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-zinc-500 sm:min-w-[160px]"
            />
            <button
              type="submit"
              disabled={!questName.trim()}
              className="rounded bg-zinc-100 px-2.5 py-1 text-[11px] font-medium text-zinc-950 hover:bg-white disabled:opacity-40"
            >
              Add
            </button>
          </form>
        )}

        {questItems.length === 0 ? (
          <p className="text-xs text-zinc-500">
            {readOnly ? (
              'No quest or key items tagged.'
            ) : (
              <>
                No quest or key items tagged yet. Click the star icon on any item below or use{' '}
                <strong className="font-medium text-zinc-300">+ Add Key Item</strong>.
              </>
            )}
          </p>
        ) : (
          <div className="divide-y divide-zinc-800/60">
            {questItems.map((item) => (
              <InventoryItemRow
                key={`quest-${item.instanceId}`}
                item={item}
                readOnly={readOnly}
                onToggleEquip={onToggleEquip}
                onToggleAttune={onToggleAttune}
                onToggleQuestItem={onToggleQuestItem}
                onUpdateItemQuantity={onUpdateItemQuantity}
              />
            ))}
          </div>
        )}
      </div>

      {/* Equipped Gear + Consumables Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Equipped Gear */}
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              <Shield className="h-3.5 w-3.5 text-zinc-400" />
              Equipped Gear
            </h3>
            <span className="font-mono text-[10px] text-zinc-500">{equippedGear.length}</span>
          </div>

          {equippedGear.length === 0 ? (
            <p className="text-xs text-zinc-500">
              {readOnly
                ? 'No equipped gear.'
                : 'No equipped gear. Switch to Edit Mode to add armor, weapons, or magic items.'}
            </p>
          ) : (
            <div className="divide-y divide-zinc-800/60">
              {equippedGear.map((item) => (
                <InventoryItemRow
                  key={`eq-${item.instanceId}`}
                  item={item}
                  readOnly={readOnly}
                  onToggleEquip={onToggleEquip}
                  onToggleAttune={onToggleAttune}
                  onToggleQuestItem={onToggleQuestItem}
                  onUpdateItemQuantity={onUpdateItemQuantity}
                />
              ))}
            </div>
          )}
        </div>

        {/* Consumables */}
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              <FlaskConical className="h-3.5 w-3.5 text-zinc-400" />
              Consumables &amp; Ammo
            </h3>
            <span className="font-mono text-[10px] text-zinc-500">{consumables.length}</span>
          </div>

          {consumables.length === 0 ? (
            <p className="text-xs text-zinc-500">
              Potions, scrolls, ammunition, torches, and rations appear here for quick tracking.
            </p>
          ) : (
            <div className="divide-y divide-zinc-800/60">
              {consumables.map((item) => (
                <InventoryItemRow
                  key={`cons-${item.instanceId}`}
                  item={item}
                  readOnly={readOnly}
                  showUseButton
                  onToggleEquip={onToggleEquip}
                  onToggleAttune={onToggleAttune}
                  onToggleQuestItem={onToggleQuestItem}
                  onUpdateItemQuantity={onUpdateItemQuantity}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Other Carried Gear / Backpack */}
      {otherGear.length > 0 && (
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              <Backpack className="h-3.5 w-3.5 text-zinc-400" />
              Backpack &amp; Other Gear
            </h3>
            <span className="font-mono text-[10px] text-zinc-500">{otherGear.length}</span>
          </div>
          <div className="divide-y divide-zinc-800/60">
            {otherGear.map((item) => (
              <InventoryItemRow
                key={`pack-${item.instanceId}`}
                item={item}
                readOnly={readOnly}
                onToggleEquip={onToggleEquip}
                onToggleAttune={onToggleAttune}
                onToggleQuestItem={onToggleQuestItem}
                onUpdateItemQuantity={onUpdateItemQuantity}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
