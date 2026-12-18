import { Suspense, lazy, memo, useEffect, useMemo, useState } from 'react';
import { BookOpen, ChevronDown, ChevronRight, Dices, Pencil, Plus, X } from 'lucide-react';
import type {
  BrutalStrikeRiderId,
  CharacterCompanion,
  CharacterSheet,
  CustomResourceEntry,
  SubclassTrackerState,
  WildShapeKnownForm,
} from '../../types/character';
import type { MonsterStatBlock } from '../../types/monster';
import { ABILITY_SHORT, formatSigned } from '../../engine/constants';
import { CharacterCompanionsPanel } from '../CharacterCompanionsPanel';
import { FolioPencilSlot, FolioSectionRule } from '../ui/FolioPrimitives';
import { ActionListRow, type UnifiedCombatActionItem } from './ActionListRow';
import { ActiveMechanicsCard } from './ActiveMechanicsCard';

const MonsterStatBlockPanel = lazy(() =>
  import('../MonsterStatBlockPanel').then((m) => ({ default: m.MonsterStatBlockPanel }))
);
const SubclassCombatTrackers = lazy(() =>
  import('../SubclassTrackers').then((m) => ({ default: m.SubclassCombatTrackers }))
);

interface SheetCombatSectionProps {
  sheet: CharacterSheet;
  isPlayMode: boolean;
  readOnly: boolean;
  hasSubclassCombatMeta: boolean;
  campaignAllowedSources: string[] | null;
  activeWildShapeForm: WildShapeKnownForm | null;
  activeWildShapeAc: { ac: number; raisedByMoon: boolean } | null;
  activeWildShapeBlock: MonsterStatBlock | null;
  activeWildShapeLoading: boolean;
  activeWildShapeError: string | null;
  onToggleBuff: (buffId: string) => void;
  onSetResourceExpended: (resourceId: string, expended: number) => void;
  onAddCustomResource: (res: Omit<CustomResourceEntry, 'id'>) => void;
  onUpdateCustomResource: (
    id: string,
    patch: Partial<Omit<CustomResourceEntry, 'id'>>
  ) => void;
  onDeleteCustomResource: (id: string) => void;
  onPatchSubclassTrackers?: (patch: Partial<SubclassTrackerState>) => void;
  onApplyTempHpWithNotice?: (tempHp: number, notice?: string) => void;
  onResetResourceWithNotice?: (resourceId: string, notice?: string) => void;
  onUsePersistentRage?: () => void;
  onIncrementRelentlessRageDc?: () => void;
  onResetRelentlessRageDc?: () => void;
  onRevertWildShape?: () => void;
  onUpdateCompanions?: (
    updater: (prev: CharacterCompanion[]) => CharacterCompanion[]
  ) => void;
  onExpendWildShape?: () => void;
  onUpdateWildShapeForms?: (nextForms: WildShapeKnownForm[]) => void;
  onTransformWildShape?: (
    form: WildShapeKnownForm,
    options: { expendUse: boolean; applyTempHp: boolean }
  ) => void;
  onSendCompanionToInitiative?: (
    comp: CharacterCompanion,
    computed: { ac: number; maxHp: number; monsterId?: string }
  ) => void;
}

export const SheetCombatSection = memo(function SheetCombatSection({
  sheet,
  isPlayMode,
  readOnly,
  hasSubclassCombatMeta,
  campaignAllowedSources,
  activeWildShapeForm,
  activeWildShapeAc,
  activeWildShapeBlock,
  activeWildShapeLoading,
  activeWildShapeError,
  onToggleBuff,
  onSetResourceExpended,
  onAddCustomResource,
  onUpdateCustomResource,
  onDeleteCustomResource,
  onPatchSubclassTrackers,
  onApplyTempHpWithNotice,
  onResetResourceWithNotice,
  onUsePersistentRage,
  onIncrementRelentlessRageDc,
  onResetRelentlessRageDc,
  onRevertWildShape,
  onUpdateCompanions,
  onExpendWildShape,
  onUpdateWildShapeForms,
  onTransformWildShape,
  onSendCompanionToInitiative,
}: SheetCombatSectionProps) {
  const [expandedMasteries, setExpandedMasteries] = useState<Set<string>>(new Set());
  const [showAddResource, setShowAddResource] = useState(false);
  const [newResName, setNewResName] = useState('');
  const [newResMax, setNewResMax] = useState('3');
  const [newResRecharge, setNewResRecharge] = useState<'short' | 'long' | 'none'>('long');
  const [editingCustomResId, setEditingCustomResId] = useState<string | null>(null);
  const [editResName, setEditResName] = useState('');
  const [editResMax, setEditResMax] = useState('3');
  const [editResRecharge, setEditResRecharge] = useState<'short' | 'long' | 'none'>('long');
  const [wildShapeCombatStatOpen, setWildShapeCombatStatOpen] = useState(false);

  const activeWildShapeId = activeWildShapeForm?.monsterId ?? null;
  useEffect(() => {
    if (!activeWildShapeId) {
      setWildShapeCombatStatOpen(false);
    }
  }, [activeWildShapeId]);

  const resourceById = useMemo(() => {
    const map = new Map<string, (typeof sheet.resources)[number]>();
    for (const r of sheet.resources) map.set(r.id, r);
    return map;
  }, [sheet.resources]);

  const unifiedActions = useMemo<
    Array<{ item: UnifiedCombatActionItem; resourceId?: string }>
  >(() => {
    const list: Array<{ item: UnifiedCombatActionItem; resourceId?: string }> = [];
    for (const sa of sheet.speciesActions) {
      list.push({
        item: {
          id: sa.id,
          name: sa.name,
          originBadge: 'Species',
          actionType: sa.actionType,
          abilityUsed: sa.abilityUsed,
          rangeOrArea: sa.rangeOrArea,
          summary: sa.summary,
          usesLabel: sa.usesLabel,
          attackBonus: sa.attackBonus,
          saveDc: sa.saveDc,
          saveAbility: sa.saveAbility,
          damageOrEffect: sa.damageOrEffect,
        },
        resourceId: sa.resourceId,
      });
    }
    for (const ca of sheet.classActions) {
      list.push({
        item: {
          id: ca.id,
          name: ca.name,
          originBadge: 'Class',
          actionType: ca.actionType,
          rangeOrArea: ca.rangeOrArea,
          summary: ca.summary,
          usesLabel: ca.usesLabel,
        },
        resourceId: ca.resourceId,
      });
    }
    for (const ha of sheet.customActions) {
      list.push({
        item: {
          id: ha.id,
          name: ha.name,
          originBadge: 'Custom',
          actionType: ha.actionType,
          rangeOrArea: ha.rangeOrArea,
          summary: ha.summary,
          usesLabel: ha.usesLabel,
        },
        resourceId: ha.resourceId,
      });
    }
    return list;
  }, [sheet.speciesActions, sheet.classActions, sheet.customActions]);

  const toggleMasteryNote = (instanceId: string) => {
    setExpandedMasteries((prev) => {
      const next = new Set(prev);
      if (next.has(instanceId)) next.delete(instanceId);
      else next.add(instanceId);
      return next;
    });
  };

  return (
    <>
      {/* Subclass Combat Trackers (Wild Heart, Zealot, Giant, Wild Magic, Twilight, Moon, Stars, Companions, Portent, War Magic) */}
      {hasSubclassCombatMeta && (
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
      <section className="space-y-2.5">
        <FolioSectionRule
          as="h3"
          title="Resources"
          rightSlot={
            !readOnly ? (
              <button
                type="button"
                onClick={() => setShowAddResource((v) => !v)}
                className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-paper-inset)] print:hidden"
              >
                <Plus className="h-3 w-3" />
                Add Resource
              </button>
            ) : undefined
          }
        />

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
            className="flex flex-wrap items-center gap-2 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] p-2.5 text-xs print:hidden"
          >
            <input
              type="text"
              value={newResName}
              onChange={(e) => setNewResName(e.target.value)}
              placeholder="Resource name (e.g. Wand Charges)"
              className="folio-pencil-box min-w-0 flex-1 px-2 py-1 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)] sm:min-w-[160px]"
            />
            <label className="flex items-center gap-1 text-[11px] text-[var(--folio-ink-muted)]">
              <span>Max</span>
              <input
                type="number"
                min={1}
                max={999}
                value={newResMax}
                onChange={(e) => setNewResMax(e.target.value)}
                className="folio-pencil-box font-folio-mono w-14 px-1.5 py-1 text-center text-xs text-[var(--folio-ink)] outline-none"
              />
            </label>
            <select
              value={newResRecharge}
              onChange={(e) =>
                setNewResRecharge(e.target.value as 'short' | 'long' | 'none')
              }
              className="folio-pencil-box px-2 py-1 text-xs text-[var(--folio-ink)] outline-none"
            >
              <option value="short">Short Rest</option>
              <option value="long">Long Rest</option>
              <option value="none">Manual Only</option>
            </select>
            <button
              type="submit"
              className="rounded-[2px] border border-[var(--folio-ink)] bg-[var(--folio-ink)] px-2.5 py-1 text-[11px] font-medium text-[var(--folio-paper)] transition-opacity hover:opacity-90"
            >
              Add
            </button>
          </form>
        )}

        {sheet.resources.length === 0 && sheet.state.customResources.length === 0 ? (
          <p className="text-xs italic text-[var(--folio-ink-muted)]">
            {readOnly
              ? 'No active class or custom resources.'
              : 'No active class or custom resources yet. Use “+ Add Resource” to track item charges or homebrew pools.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-x-5 gap-y-1 sm:grid-cols-2">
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
                  className="print-avoid-break flex flex-wrap items-center justify-between gap-2 border-b border-[var(--folio-rule)] py-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-1.5">
                      <span className="truncate text-xs font-medium text-[var(--folio-ink)]">
                        {res.name}
                      </span>
                      {res.note && (
                        <span className="font-folio-mono truncate text-[10px] text-[var(--folio-ink-muted)]">
                          {res.note}
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] italic text-[var(--folio-ink-muted)]">
                      {res.sourceLabel} · {rechargeLabel}
                    </div>
                  </div>

                  {res.unlimited ? (
                    <span className="font-folio-mono text-sm font-semibold text-[var(--folio-ink)]">
                      ∞
                    </span>
                  ) : res.useCounter ? (
                    readOnly ? (
                      <span className="folio-pencil-box font-folio-mono shrink-0 px-2 py-0.5 text-xs text-[var(--folio-ink)] tabular-nums">
                        {res.remaining}
                        <span className="text-[10px] text-[var(--folio-ink-muted)]">/{res.max}</span>
                      </span>
                    ) : (
                      <div className="folio-pencil-box flex shrink-0 items-center gap-1 px-1 py-0.5 text-xs">
                        <button
                          type="button"
                          disabled={res.remaining <= 0}
                          onClick={() => onSetResourceExpended(res.id, res.expended + 1)}
                          className="px-1 text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)] disabled:opacity-30 print:hidden"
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
                          className="font-folio-mono w-10 bg-transparent text-center text-xs text-[var(--folio-ink)] outline-none"
                        />
                        <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                          /{res.max}
                        </span>
                        <button
                          type="button"
                          disabled={res.remaining >= res.max}
                          onClick={() => onSetResourceExpended(res.id, Math.max(0, res.expended - 1))}
                          className="px-1 text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)] disabled:opacity-30 print:hidden"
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
                          const rageRes = resourceById.get('barbarian-rage');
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
                              className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-paper-inset)] disabled:cursor-not-allowed disabled:opacity-40 print:hidden"
                            >
                              Restore All Rages
                            </button>
                          );
                        })()}
                      <div className="flex shrink-0 items-center gap-1">
                        {Array.from({ length: res.max }).map((_, i) => {
                          const isExpended = i < res.expended;
                          return (
                            <FolioPencilSlot
                              key={i}
                              checked={isExpended}
                              disabled={readOnly}
                              size="sm"
                              variant="slash"
                              onToggle={() =>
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
                    className="flex flex-wrap items-center gap-1.5 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] px-2.5 py-2 text-xs"
                  >
                    <input
                      type="text"
                      value={editResName}
                      onChange={(e) => setEditResName(e.target.value)}
                      className="folio-pencil-box min-w-[100px] flex-1 px-1.5 py-0.5 text-xs text-[var(--folio-ink)] outline-none"
                    />
                    <input
                      type="number"
                      min={1}
                      max={999}
                      value={editResMax}
                      onChange={(e) => setEditResMax(e.target.value)}
                      className="folio-pencil-box font-folio-mono w-12 px-1 py-0.5 text-center text-xs text-[var(--folio-ink)]"
                    />
                    <select
                      value={editResRecharge}
                      onChange={(e) =>
                        setEditResRecharge(e.target.value as 'short' | 'long' | 'none')
                      }
                      className="folio-pencil-box px-1.5 py-0.5 text-[10px] text-[var(--folio-ink)]"
                    >
                      <option value="short">SR</option>
                      <option value="long">LR</option>
                      <option value="none">Manual</option>
                    </select>
                    <button
                      type="submit"
                      className="rounded-[2px] border border-[var(--folio-ink)] bg-[var(--folio-ink)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-paper)]"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingCustomResId(null)}
                      className="text-[var(--folio-ink-faint)] hover:text-[var(--folio-ink)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </form>
                );
              }

              return (
                <div
                  key={cres.id}
                  className="print-avoid-break flex items-center justify-between gap-2 border-b border-[var(--folio-rule)] py-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-1.5">
                      <span className="truncate text-xs font-medium text-[var(--folio-ink)]">
                        {cres.name}
                      </span>
                      <span className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1 text-[9px] text-[var(--folio-ink-muted)]">
                        Custom
                      </span>
                    </div>
                    <div className="text-[10px] italic text-[var(--folio-ink-muted)]">
                      {rechargeLabel}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {cres.max > 10 ? (
                      readOnly ? (
                        <span className="folio-pencil-box font-folio-mono px-2 py-0.5 text-xs text-[var(--folio-ink)] tabular-nums">
                          {cres.current}
                          <span className="text-[10px] text-[var(--folio-ink-muted)]">
                            /{cres.max}
                          </span>
                        </span>
                      ) : (
                        <div className="folio-pencil-box flex items-center gap-1 px-1 py-0.5 text-xs">
                          <button
                            type="button"
                            disabled={cres.current <= 0}
                            onClick={() =>
                              onUpdateCustomResource(cres.id, {
                                current: Math.max(0, cres.current - 1),
                              })
                            }
                            className="px-1 text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)] disabled:opacity-30 print:hidden"
                          >
                            −
                          </button>
                          <span className="font-folio-mono min-w-[24px] text-center text-xs text-[var(--folio-ink)] tabular-nums">
                            {cres.current}
                          </span>
                          <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                            /{cres.max}
                          </span>
                          <button
                            type="button"
                            disabled={cres.current >= cres.max}
                            onClick={() =>
                              onUpdateCustomResource(cres.id, {
                                current: Math.min(cres.max, cres.current + 1),
                              })
                            }
                            className="px-1 text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)] disabled:opacity-30 print:hidden"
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
                            <FolioPencilSlot
                              key={i}
                              checked={isExpended}
                              disabled={readOnly}
                              size="sm"
                              variant="slash"
                              onToggle={() => {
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
                          className="rounded-[2px] p-0.5 text-[var(--folio-ink-faint)] hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)] print:hidden"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteCustomResource(cres.id)}
                          title="Delete custom resource"
                          className="rounded-[2px] p-0.5 text-[var(--folio-ink-faint)] hover:bg-[var(--folio-accent-soft)] hover:text-[var(--folio-accent)] print:hidden"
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
      </section>

      {/* Attacks & Actions + Active Combat Buffs Strip */}
      <section className="space-y-2.5">
        <FolioSectionRule
          as="h3"
          title="Attacks & Actions"
          rightSlot={(() => {
            if (readOnly) {
              const activeBuffs = sheet.availableBuffs.filter((b) => b.active);
              if (activeBuffs.length === 0) return null;
              return (
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeBuffs.map((buff) => (
                    <span
                      key={buff.id}
                      title={buff.summary}
                      className="rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-accent)]"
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
              <div className="flex flex-wrap items-center gap-1.5 print:hidden">
                {visibleBuffs.map((buff) => (
                  <button
                    key={buff.id}
                    type="button"
                    title={buff.summary}
                    onClick={() => onToggleBuff(buff.id)}
                    className={`rounded-[2px] border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                      buff.active
                        ? 'border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] text-[var(--folio-accent)]'
                        : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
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
                    className="font-folio-mono inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-paper-inset)]"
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
                    className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1.5 py-0.5 text-[10px] text-[var(--folio-ink-muted)] outline-none hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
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
        />

        {/* 2024 Druid Active Wild Shape Compact Strip inside Attacks & Actions */}
        {isPlayMode && activeWildShapeForm && activeWildShapeAc && (
          <div className="border-l-2 border-[var(--folio-accent)] bg-[var(--folio-paper-inset)] px-3 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-folio-mono rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-1.5 text-[9px] font-semibold uppercase text-[var(--folio-accent)]">
                  Wild Shape
                </span>
                <span className="font-folio-display font-semibold text-[var(--folio-ink)]">
                  {activeWildShapeBlock?.name ?? activeWildShapeForm.name}
                </span>
                <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                  AC {activeWildShapeAc.ac}
                  {activeWildShapeAc.raisedByMoon ? ' (13+WIS)' : ''} ·{' '}
                  {activeWildShapeBlock?.speed ?? activeWildShapeForm.speed ?? '—'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 print:hidden">
                <button
                  type="button"
                  onClick={() => setWildShapeCombatStatOpen((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-paper-elevated)]"
                >
                  <BookOpen className="h-2.5 w-2.5" />
                  {wildShapeCombatStatOpen ? 'Hide Beast Actions' : 'Beast Actions'}
                </button>
                {!readOnly && onRevertWildShape && (
                  <button
                    type="button"
                    onClick={onRevertWildShape}
                    className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink-muted)] transition-colors hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
                  >
                    Revert
                  </button>
                )}
              </div>
            </div>
            {wildShapeCombatStatOpen && (
              <div className="mt-2">
                <Suspense
                  fallback={
                    <div className="py-4 text-center text-xs text-[var(--folio-ink-muted)]">
                      Loading stat block...
                    </div>
                  }
                >
                  <MonsterStatBlockPanel
                    embedded
                    showDmBadge={false}
                    combatantName={activeWildShapeBlock?.name ?? activeWildShapeForm.name}
                    monsterId={activeWildShapeForm.monsterId}
                    statBlock={activeWildShapeBlock}
                    isLoading={activeWildShapeLoading}
                    error={activeWildShapeError}
                  />
                </Suspense>
              </div>
            )}
          </div>
        )}

        {sheet.availableBuffs.some((b) => b.id === 'reckless-attack' && b.active) &&
          !sheet.brutalStrikeMeta?.active && (
            <p className="border-l-2 border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-2.5 py-1.5 text-[11px] text-[var(--folio-ink)]">
              <strong className="font-semibold text-[var(--folio-accent)]">
                Reckless Attack Active:
              </strong>{' '}
              STR melee attacks have Advantage; attack rolls against you have Advantage until your
              next turn.
            </p>
          )}

        {/* #16: 2024 Barbarian Lv 11 Relentless Rage Callout (shown while Rage is active) */}
        {sheet.relentlessRageMeta?.unlocked && sheet.relentlessRageMeta.rageActive && (
          <div className="border-l-2 border-[var(--folio-accent)] bg-[var(--folio-paper-inset)] px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-folio-mono rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-1.5 text-[9px] font-semibold uppercase text-[var(--folio-accent)]">
                  Relentless Rage
                </span>
                <span className="font-folio-mono text-[11px] font-semibold text-[var(--folio-ink)] tabular-nums">
                  CON Save DC {sheet.relentlessRageMeta.dc}
                </span>
                <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                  (CON {formatSigned(sheet.relentlessRageMeta.conSaveBonus)})
                </span>
                <span className="text-[11px] text-[var(--folio-ink)]">
                  → Drop to{' '}
                  <strong className="font-folio-mono font-semibold">
                    {sheet.relentlessRageMeta.recoveryHp} HP
                  </strong>{' '}
                  <span className="text-[10px] text-[var(--folio-ink-muted)]">
                    {sheet.relentlessRageMeta.is2024 === false
                      ? '(2014)'
                      : `(2×Lv ${sheet.relentlessRageMeta.barbarianLevel})`}
                  </span>
                </span>
              </div>

              {!readOnly && onIncrementRelentlessRageDc && (
                <div className="flex items-center gap-1.5 print:hidden">
                  <button
                    type="button"
                    onClick={onIncrementRelentlessRageDc}
                    title="Triggered Relentless Rage: increase CON Save DC by +5 (resets to DC 10 on Short or Long Rest)"
                    className="font-folio-mono rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-paper-elevated)]"
                  >
                    +5 DC
                  </button>
                  {sheet.relentlessRageMeta.dc > 10 && onResetRelentlessRageDc && (
                    <button
                      type="button"
                      onClick={onResetRelentlessRageDc}
                      title="Reset Relentless Rage DC back to 10"
                      className="font-folio-mono rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-0.5 text-[10px] text-[var(--folio-ink-muted)] transition-colors hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
                    >
                      Reset (DC 10)
                    </button>
                  )}
                </div>
              )}
            </div>
            {sheet.relentlessRageMeta.hasPersistentRage && (
              <p className="mt-1 text-[10px] italic text-[var(--folio-ink-muted)]">
                Persistent Rage: lasts 10 minutes without round-to-round upkeep (ends early only if
                Unconscious or wearing Heavy armor).
              </p>
            )}
          </div>
        )}

        {/* #15: 2024 Barbarian Reckless Attack & Brutal Strike Combat Bar */}
        {sheet.brutalStrikeMeta && (
          <div
            className={`rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-2.5 ${
              !sheet.brutalStrikeMeta.active ? 'print:hidden' : ''
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() => !readOnly && onToggleBuff('reckless-attack')}
                  title="Gain Advantage on STR melee attacks; enemies have Advantage against you"
                  className={`rounded-[2px] border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                    sheet.availableBuffs.some((b) => b.id === 'reckless-attack' && b.active)
                      ? 'border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] text-[var(--folio-accent)]'
                      : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                  } ${readOnly ? 'cursor-default opacity-70' : ''}`}
                >
                  Reckless
                </button>
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() => !readOnly && onToggleBuff('brutal-strike')}
                  title={`Forgo Reckless Advantage on a STR attack to deal +${sheet.brutalStrikeMeta.bonusDie} bonus damage and apply a Brutal Strike effect (1/turn)`}
                  className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                    sheet.brutalStrikeMeta.active
                      ? 'border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] text-[var(--folio-accent)]'
                      : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink)] hover:border-[var(--folio-rule-strong)]'
                  } ${readOnly ? 'cursor-default opacity-70' : ''}`}
                >
                  <span>Brutal Strike (+{sheet.brutalStrikeMeta.bonusDie})</span>
                  <span className="font-folio-mono text-[8px] opacity-75">1/turn</span>
                </button>
              </div>
              <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                {sheet.brutalStrikeMeta.active
                  ? `Forgo Adv on STR attack · Pick ${sheet.brutalStrikeMeta.maxRiders === 2 ? 'up to 2' : '1'} effect`
                  : 'Barbarian Lv 9+'}
              </span>
            </div>

            {sheet.brutalStrikeMeta.active && (
              <div className="mt-2 space-y-1.5 border-t border-[var(--folio-rule)] pt-2">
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
                        className={`rounded-[2px] border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                          selected
                            ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                            : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                        } ${readOnly ? 'cursor-default opacity-70' : ''}`}
                      >
                        {rider.label}
                      </button>
                    );
                  })}
                </div>
                {sheet.brutalStrikeMeta.selectedRiders.length > 0 && (
                  <div className="space-y-0.5 text-[11px] text-[var(--folio-ink-muted)]">
                    {sheet.brutalStrikeMeta.selectedRiders.map((rid) => {
                      const def = sheet.brutalStrikeMeta!.availableRiders.find((r) => r.id === rid);
                      if (!def) return null;
                      return (
                        <p key={`brutal-desc-${rid}`}>
                          <strong className="font-medium text-[var(--folio-ink)]">
                            {def.label}:
                          </strong>{' '}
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
          <div className="flex flex-wrap gap-x-4 gap-y-1 border-y border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-2.5 py-1.5 text-[10px]">
            {sheet.onHitBonuses.map((ohb) => (
              <span
                key={ohb.id}
                title={`${ohb.label}: ${ohb.damage} ${ohb.damageTypes} (${ohb.frequency} on ${ohb.appliesTo})`}
                className="inline-flex items-baseline gap-1 text-[var(--folio-ink)]"
              >
                <strong className="font-semibold">{ohb.label}:</strong>
                <span className="font-folio-mono">
                  {ohb.damage} {ohb.damageTypes}
                </span>
                <span className="font-folio-mono text-[9px] text-[var(--folio-ink-muted)]">
                  ({ohb.frequency})
                </span>
              </span>
            ))}
            {sheet.cantripBonuses.map((cb) => (
              <span
                key={cb.id}
                title={`${cb.label}: +${cb.damageBonus} WIS mod to ${cb.className} cantrip damage${cb.extraNote ? ` · ${cb.extraNote}` : ''}`}
                className="inline-flex items-baseline gap-1 text-[var(--folio-ink)]"
              >
                <strong className="font-semibold">{cb.label}:</strong>
                <span className="font-folio-mono">
                  +{cb.damageBonus} {cb.className} Cantrips
                </span>
                {cb.extraNote && (
                  <span className="font-folio-mono text-[9px] text-[var(--folio-ink-muted)]">
                    · {cb.extraNote}
                  </span>
                )}
              </span>
            ))}
          </div>
        )}

        {sheet.attacks.length === 0 && unifiedActions.length === 0 ? (
          <p className="text-xs italic text-[var(--folio-ink-muted)]">
            Equip a weapon in Inventory to display attack bonuses and damage here.
          </p>
        ) : (
          <div className="divide-y divide-[var(--folio-rule)]">
            {sheet.attacks.map((atk) => {
              const masteryOpen = expandedMasteries.has(atk.instanceId);
              const metaItems = [
                atk.isPactWeapon ? 'Pact' : null,
                atk.isBondedWeapon ? 'Bonded' : null,
                atk.isSpellAttack ? 'Spell' : null,
                atk.isUnarmedStrike ? 'Unarmed' : null,
                !atk.proficient ? 'Non-Prof' : null,
                ...atk.properties,
                atk.range
                  ? /ft|feet|self|touch|mile|sight/i.test(atk.range)
                    ? `Range ${atk.range}`
                    : `Range ${atk.range} ft`
                  : null,
              ].filter(Boolean) as string[];

              return (
                <div
                  key={atk.instanceId}
                  className="print-avoid-break py-2 first:pt-0 last:pb-0 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[var(--folio-ink)]">{atk.name}</span>
                        {atk.advantage && (
                          <span
                            title={
                              atk.advantageReason
                                ? `Advantage (${atk.advantageReason})`
                                : 'Advantage'
                            }
                            className="font-folio-mono rounded-[2px] border border-[var(--folio-ink)] bg-[var(--folio-ink)] px-1 text-[9px] font-medium text-[var(--folio-paper)]"
                          >
                            Adv
                          </span>
                        )}
                        {!atk.advantage && atk.forgoAdvantageNote && (
                          <span
                            title="Brutal Strike: forgo Reckless Advantage on this Strength attack for bonus damage & rider"
                            className="font-folio-mono rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-1 text-[9px] font-medium text-[var(--folio-accent)]"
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
                            className="font-folio-mono rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-1 text-[9px] font-medium text-[var(--folio-accent)]"
                          >
                            Disadv
                          </span>
                        )}
                        <span className="font-folio-mono text-[10px] uppercase text-[var(--folio-ink-faint)]">
                          {ABILITY_SHORT[atk.abilityUsed]}
                        </span>
                        {atk.masteryName && (
                          <button
                            type="button"
                            onClick={() => toggleMasteryNote(atk.instanceId)}
                            className="font-folio-mono inline-flex items-center gap-0.5 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 text-[10px] font-medium text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-paper-elevated)]"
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
                      {metaItems.length > 0 && (
                        <div className="text-[10px] italic text-[var(--folio-ink-muted)]">
                          {metaItems.join(' · ')}
                        </div>
                      )}
                      {atk.notes && atk.notes.length > 0 && (
                        <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                          {atk.notes.map((n, idx) => (
                            <span
                              key={`${atk.instanceId}-note-${idx}`}
                              className="font-folio-mono text-[9px] text-[var(--folio-ink-muted)]"
                            >
                              · {n}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="font-folio-mono flex items-center gap-4 tabular-nums">
                      <div className="text-right">
                        <div className="text-[9px] uppercase tracking-[0.06em] text-[var(--folio-ink-faint)]">
                          To Hit
                        </div>
                        <div className="font-semibold text-[var(--folio-ink)]">
                          {formatSigned(atk.attackBonus)}
                          {atk.bonusDieNote && (
                            <span
                              title="Bless"
                              className="ml-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1 text-[9px] font-normal text-[var(--folio-ink)]"
                            >
                              {atk.bonusDieNote}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[9px] uppercase tracking-[0.06em] text-[var(--folio-ink-faint)]">
                          Damage
                        </div>
                        <div className="text-[var(--folio-ink)]">
                          {atk.damage}{' '}
                          <span className="text-[var(--folio-ink-muted)]">{atk.damageType}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {masteryOpen && atk.masteryDescription && (
                    <p className="mt-1.5 border-l-2 border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2.5 py-1.5 text-[11px] leading-relaxed text-[var(--folio-ink-muted)]">
                      <strong className="font-semibold text-[var(--folio-ink)]">
                        Mastery ({atk.masteryName}):
                      </strong>{' '}
                      {atk.masteryDescription}
                    </p>
                  )}
                </div>
              );
            })}

            {unifiedActions.map(({ item, resourceId }) => (
              <ActionListRow
                key={item.id}
                action={item}
                linkedResource={resourceId ? resourceById.get(resourceId) ?? null : null}
                readOnly={readOnly}
                onSetResourceExpended={onSetResourceExpended}
              />
            ))}
          </div>
        )}
      </section>

      {/* Play Mode Combat Tab: Active Mechanics */}
      {isPlayMode && <ActiveMechanicsCard mechanics={sheet.activeMechanics} layout="grid" />}

      {/* Play Mode Combat & All Tabs: Companions & Familiars */}
      {isPlayMode && (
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
    </>
  );
});
