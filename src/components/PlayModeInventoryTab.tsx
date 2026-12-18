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
import { FolioSectionRule } from './ui/FolioPrimitives';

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
              className="mt-0.5 shrink-0 text-[var(--folio-ink-faint)] hover:text-[var(--folio-ink)] print:hidden"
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
                className={`truncate text-left font-medium text-[var(--folio-ink)] ${
                  hasDesc ? 'cursor-pointer hover:underline' : 'cursor-default'
                }`}
              >
                {item.name}
              </button>
              {item.quantity > 1 && (
                <span className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1 text-[10px] text-[var(--folio-ink)] tabular-nums">
                  ×{item.quantity}
                </span>
              )}
              {item.isQuestItem && (
                <span className="font-folio-mono rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-1 text-[9px] uppercase text-[var(--folio-accent)]">
                  Key Item
                </span>
              )}
              {item.isMagic && (
                <span className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1 text-[9px] capitalize text-[var(--folio-ink-muted)]">
                  {item.rarity && item.rarity !== 'none' ? item.rarity : 'Magic'}
                </span>
              )}
              {item.attuned && (
                <span className="font-folio-mono rounded-[2px] border border-[var(--folio-ink)] bg-[var(--folio-ink)] px-1 text-[9px] font-semibold uppercase text-[var(--folio-paper)]">
                  Attuned
                </span>
              )}
              {item.attunementWarning && (
                <span
                  title={`${item.attunementWarning} (prerequisite not met)`}
                  className="font-folio-mono rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-1 text-[9px] text-[var(--folio-accent)]"
                >
                  Req
                </span>
              )}
              {item.proficient === false && (
                <span className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] px-1 text-[9px] text-[var(--folio-ink-muted)]">
                  Non-Prof
                </span>
              )}
            </div>
            {(item.summary || item.weight > 0) && (
              <div className="mt-0.5 text-[10px] italic text-[var(--folio-ink-muted)]">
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
              className={`inline-flex h-6 w-6 items-center justify-center rounded-[2px] border transition-colors ${
                item.isQuestItem
                  ? 'border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] text-[var(--folio-accent)]'
                  : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-faint)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
              }`}
            >
              <Star className={`h-3 w-3 ${item.isQuestItem ? 'fill-current' : ''}`} />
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
              className={`rounded-[2px] border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                item.attuned
                  ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                  : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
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
                className={`rounded-[2px] border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                  item.equipped
                    ? 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)]'
                    : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                }`}
              >
                {item.equipped ? 'Equipped' : 'Equip'}
              </button>
            )}

          {!readOnly && onUpdateItemQuantity && (
            <div className="flex items-center overflow-hidden rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)]">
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
                className="inline-flex h-6 items-center gap-0.5 px-1.5 text-[10px] text-[var(--folio-ink-muted)] transition-colors hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]"
              >
                <Minus className="h-2.5 w-2.5" />
                {showUseButton && <span>Use</span>}
              </button>
              <span className="font-folio-mono border-x border-[var(--folio-rule)] px-1.5 text-[10px] text-[var(--folio-ink)] tabular-nums">
                {item.quantity}
              </span>
              <button
                type="button"
                onClick={() => onUpdateItemQuantity(item.instanceId, 1)}
                title="Increase quantity"
                className="inline-flex h-6 items-center px-1.5 text-[var(--folio-ink-muted)] transition-colors hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]"
              >
                <Plus className="h-2.5 w-2.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {expanded && hasDesc && (
        <p className="mt-1.5 whitespace-pre-line border-l-2 border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2.5 py-2 text-[11px] leading-relaxed text-[var(--folio-ink-muted)]">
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
    <div className="space-y-5">
      {/* Currency, Attunement & Weight Summary Bar */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="space-y-2.5 lg:col-span-7">
          <FolioSectionRule
            as="h3"
            title={
              <span className="inline-flex items-center gap-1.5">
                <Coins className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
                Currency
              </span>
            }
            rightSlot={
              <span className="font-folio-mono text-[11px] text-[var(--folio-ink-muted)] tabular-nums">
                Total Weight:{' '}
                <strong className="font-semibold text-[var(--folio-ink)]">
                  {sheet.totalWeight} lb
                </strong>
              </span>
            }
          />

          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {CURRENCY_KEYS.map(({ key, label }) => {
              const val = sheet.state.currency[key] ?? 0;
              return (
                <div key={key} className="folio-pencil-box px-2 py-2 text-center">
                  <div className="font-folio-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                    {label}
                  </div>
                  {readOnly || !onUpdateCurrency ? (
                    <div className="font-folio-mono mt-1 text-sm font-semibold text-[var(--folio-ink)] tabular-nums">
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
                      className="font-folio-mono mt-1 w-full border-b border-[var(--folio-rule)] bg-transparent px-1 py-0.5 text-center text-sm font-semibold text-[var(--folio-ink)] tabular-nums outline-none focus:border-[var(--folio-rule-strong)]"
                    />
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Attunement Tracker */}
        <section className="space-y-2.5 lg:col-span-5">
          <FolioSectionRule
            as="h3"
            title={
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
                Attunement
              </span>
            }
            rightSlot={
              <span
                className={`font-folio-mono text-xs font-semibold tabular-nums ${
                  sheet.attunement.exceeded
                    ? 'text-[var(--folio-accent)]'
                    : 'text-[var(--folio-ink)]'
                }`}
              >
                {sheet.attunement.count} / {sheet.attunement.limit}
              </span>
            }
          />

          <div className="flex items-center gap-1.5">
            {Array.from({ length: Math.max(sheet.attunement.limit, sheet.attunement.count) }).map(
              (_, i) => {
                const filled = i < sheet.attunement.count;
                const over = i >= sheet.attunement.limit;
                return (
                  <div
                    key={i}
                    className={`h-2 flex-1 rounded-[1px] border transition-colors ${
                      over
                        ? 'print-pip-filled border-[var(--folio-accent)] bg-[var(--folio-accent)]'
                        : filled
                          ? 'print-pip-filled border-[var(--folio-ink)] bg-[var(--folio-ink)]'
                          : 'print-pip-empty border-[var(--folio-rule-strong)] bg-[var(--folio-paper)]'
                    }`}
                  />
                );
              }
            )}
          </div>

          {sheet.attunement.exceeded && (
            <p className="flex items-center gap-1.5 text-[11px] text-[var(--folio-accent)]">
              <AlertTriangle className="h-3 w-3 shrink-0" />
              Exceeds maximum attunement slots ({sheet.attunement.limit}).
            </p>
          )}

          <div className="flex flex-wrap gap-1.5">
            {sheet.inventory.filter((i) => i.attuned).length === 0 ? (
              <span className="text-[11px] italic text-[var(--folio-ink-muted)]">
                No attuned magic items.
              </span>
            ) : (
              sheet.inventory
                .filter((i) => i.attuned)
                .map((item) => (
                  <span
                    key={`att-${item.instanceId}`}
                    className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink)]"
                  >
                    {item.name}
                  </span>
                ))
            )}
          </div>
        </section>
      </div>

      {/* Quest / Key Items Section */}
      <section className={`space-y-2.5 ${questItems.length === 0 ? 'print:hidden' : ''}`}>
        <FolioSectionRule
          as="h3"
          title={
            <span className="inline-flex items-center gap-1.5">
              <KeyRound className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              Quest &amp; Key Items
            </span>
          }
          subtitle={`(${questItems.length})`}
          rightSlot={
            !readOnly && onQuickAddQuestItem ? (
              <button
                type="button"
                onClick={() => setShowAddQuest((v) => !v)}
                className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-paper-inset)] print:hidden"
              >
                <Plus className="h-3 w-3" />
                Add Key Item
              </button>
            ) : undefined
          }
        />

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
            className="flex flex-wrap items-center gap-2 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] p-2.5 text-xs print:hidden"
          >
            <input
              type="text"
              value={questName}
              onChange={(e) => setQuestName(e.target.value)}
              placeholder="Key item name (e.g. Obsidian Signet, Letter from Strahd)..."
              className="folio-pencil-box min-w-0 flex-1 px-2 py-1 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)] sm:min-w-[180px]"
            />
            <input
              type="text"
              value={questNote}
              onChange={(e) => setQuestNote(e.target.value)}
              placeholder="Optional note / clue..."
              className="folio-pencil-box min-w-0 flex-1 px-2 py-1 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)] sm:min-w-[160px]"
            />
            <button
              type="submit"
              disabled={!questName.trim()}
              className="rounded-[2px] border border-[var(--folio-ink)] bg-[var(--folio-ink)] px-2.5 py-1 text-[11px] font-medium text-[var(--folio-paper)] transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              Add
            </button>
          </form>
        )}

        {questItems.length === 0 ? (
          <p className="text-xs italic text-[var(--folio-ink-muted)]">
            {readOnly ? (
              'No quest or key items tagged.'
            ) : (
              <>
                No quest or key items tagged yet. Click the star icon on any item below or use{' '}
                <strong className="font-medium not-italic text-[var(--folio-ink)]">
                  + Add Key Item
                </strong>
                .
              </>
            )}
          </p>
        ) : (
          <div className="divide-y divide-[var(--folio-rule)]">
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
      </section>

      {/* Equipped Gear + Consumables Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Equipped Gear */}
        <section className="space-y-2.5">
          <FolioSectionRule
            as="h3"
            title={
              <span className="inline-flex items-center gap-1.5">
                <Shield className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
                Equipped Gear
              </span>
            }
            rightSlot={
              <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                {equippedGear.length}
              </span>
            }
          />

          {equippedGear.length === 0 ? (
            <p className="text-xs italic text-[var(--folio-ink-muted)]">
              {readOnly
                ? 'No equipped gear.'
                : 'No equipped gear. Switch to Edit Mode to add armor, weapons, or magic items.'}
            </p>
          ) : (
            <div className="divide-y divide-[var(--folio-rule)]">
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
        </section>

        {/* Consumables */}
        <section className="space-y-2.5">
          <FolioSectionRule
            as="h3"
            title={
              <span className="inline-flex items-center gap-1.5">
                <FlaskConical className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
                Consumables &amp; Ammo
              </span>
            }
            rightSlot={
              <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                {consumables.length}
              </span>
            }
          />

          {consumables.length === 0 ? (
            <p className="text-xs italic text-[var(--folio-ink-muted)]">
              Potions, scrolls, ammunition, torches, and rations appear here for quick tracking.
            </p>
          ) : (
            <div className="divide-y divide-[var(--folio-rule)]">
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
        </section>
      </div>

      {/* Other Carried Gear / Backpack */}
      {otherGear.length > 0 && (
        <section className="space-y-2.5">
          <FolioSectionRule
            as="h3"
            title={
              <span className="inline-flex items-center gap-1.5">
                <Backpack className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
                Backpack &amp; Other Gear
              </span>
            }
            rightSlot={
              <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                {otherGear.length}
              </span>
            }
          />
          <div className="divide-y divide-[var(--folio-rule)]">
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
        </section>
      )}
    </div>
  );
}
