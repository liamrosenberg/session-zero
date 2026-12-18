import { Suspense, lazy, useCallback, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  PawPrint,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { CharacterSheet, WildShapeKnownForm } from '../types/character';
import type { MonsterIndexEntry } from '../types/monster';
import {
  computeWildShapeEffectiveAc,
  isMonsterEligibleForWildShape,
} from '../rules/companions';
import { useMonsterIndex } from '../hooks/useMonsterIndex';
import { useLazyMonsterStatBlock } from '../hooks/useLazyMonsterStatBlock';
import { MonsterSearchPicker } from './shared/MonsterSearchPicker';
import { FolioSectionRule } from './ui/FolioPrimitives';

const MonsterStatBlockPanel = lazy(() =>
  import('./MonsterStatBlockPanel').then((m) => ({ default: m.MonsterStatBlockPanel }))
);

interface WildShapeKnownFormsSectionProps {
  sheet: CharacterSheet;
  readOnly?: boolean;
  /** When true (Play Mode), renders Transform / Revert controls */
  showTransformControls?: boolean;
  campaignAllowedSources?: string[] | null;
  onUpdateWildShapeForms?: (nextForms: WildShapeKnownForm[]) => void;
  onTransformWildShape?: (
    form: WildShapeKnownForm,
    options: { expendUse: boolean; applyTempHp: boolean }
  ) => void;
  onRevertWildShape?: () => void;
}

export function WildShapeKnownFormsSection({
  sheet,
  readOnly = false,
  showTransformControls = false,
  campaignAllowedSources = null,
  onUpdateWildShapeForms,
  onTransformWildShape,
  onRevertWildShape,
}: WildShapeKnownFormsSectionProps) {
  const limits = sheet.wildShapeLimits2024;
  const knownForms = sheet.state.wildShapeKnownForms ?? [];
  const activeFormId = sheet.state.activeWildShapeFormId ?? null;
  const wildShapeRes = sheet.resources.find((r) => r.id === 'druid-wild-shape') ?? null;

  const [pickerOpen, setPickerOpen] = useState(false);
  const [swappingMonsterId, setSwappingMonsterId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [showAllSources, setShowAllSources] = useState(false);
  const [expendUseOnTransform, setExpendUseOnTransform] = useState(true);
  const [applyTempHpOnTransform, setApplyTempHpOnTransform] = useState(true);

  const statLoader = useLazyMonsterStatBlock();

  const knownIdSet = useMemo(
    () => new Set(knownForms.map((f) => f.monsterId)),
    [knownForms]
  );

  const wildShapeFilter = useCallback(
    (m: MonsterIndexEntry) =>
      isMonsterEligibleForWildShape(m, limits) &&
      (!knownIdSet.has(m.id) || m.id === swappingMonsterId),
    [limits, knownIdSet, swappingMonsterId]
  );

  const getBeastSecondary = useCallback(
    (m: MonsterIndexEntry) => `${m.size} ${m.source} cr ${m.cr} ${m.speed ?? ''}`,
    []
  );

  const {
    filteredMonsters: eligibleBeasts,
    loading: monsterLoading,
    error: monsterError,
    allowedSourceSet,
  } = useMonsterIndex({
    enabled: pickerOpen && limits.unlocked,
    allowedSources: campaignAllowedSources,
    ignoreSourceFilter: showAllSources,
    search: query,
    customFilter: wildShapeFilter,
    limit: 30,
    getSecondary: getBeastSecondary,
  });

  if (!limits.unlocked) return null;
  if (readOnly && knownForms.length === 0) return null;

  const canAddMore = knownForms.length < limits.maxKnownForms;

  const handlePickBeast = (m: MonsterIndexEntry) => {
    if (readOnly || !onUpdateWildShapeForms) return;
    const entry: WildShapeKnownForm = {
      monsterId: m.id,
      name: m.name,
      source: m.source,
      cr: m.cr,
      size: m.size,
      speed: m.speed,
      ac: m.ac,
    };

    if (swappingMonsterId) {
      const next = knownForms.map((f) => (f.monsterId === swappingMonsterId ? entry : f));
      onUpdateWildShapeForms(next);
      setSwappingMonsterId(null);
      setPickerOpen(false);
      setQuery('');
      return;
    }

    if (knownForms.length >= limits.maxKnownForms) return;
    if (knownForms.some((f) => f.monsterId === m.id)) return;
    onUpdateWildShapeForms([...knownForms, entry]);
    if (knownForms.length + 1 >= limits.maxKnownForms) {
      setPickerOpen(false);
    }
    setQuery('');
  };

  const handleRemoveForm = (monsterId: string) => {
    if (readOnly || !onUpdateWildShapeForms) return;
    if (activeFormId === monsterId) {
      onRevertWildShape?.();
    }
    if (statLoader.activeTarget?.key === monsterId) {
      statLoader.closeStatBlock();
    }
    onUpdateWildShapeForms(knownForms.filter((f) => f.monsterId !== monsterId));
  };

  const handleToggleStatBlock = (monsterId: string, name: string) => {
    statLoader.openStatBlock({ key: monsterId, monsterId, name }, { toggle: true });
  };

  return (
    <section className="space-y-2.5">
      <FolioSectionRule
        as="h3"
        title={
          <span className="inline-flex items-center gap-1.5">
            <PawPrint className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            Wild Shape Known Forms
          </span>
        }
        subtitle={`Known Forms: ${knownForms.length} / ${limits.maxKnownForms} · Max CR ${limits.maxCrLabel} · ${
          limits.allowFlySpeed ? 'Fly Speed Allowed' : 'No Fly Speed'
        }${
          limits.isCircleOfTheMoon
            ? ` · Moon: AC ≥ ${limits.moonAcFloor} · +${limits.tempHp} Temp HP`
            : ''
        }`}
        rightSlot={
          !readOnly && onUpdateWildShapeForms ? (
            <button
              type="button"
              disabled={!pickerOpen && !canAddMore}
              onClick={() => {
                setSwappingMonsterId(null);
                setPickerOpen((v) => !v);
              }}
              title={
                !canAddMore
                  ? `At max Known Forms (${limits.maxKnownForms}). Use Swap on an existing form to replace it.`
                  : 'Add a Beast to your Wild Shape Known Forms'
              }
              className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-paper-inset)] disabled:cursor-not-allowed disabled:opacity-40 print:hidden"
            >
              <Plus className="h-3 w-3" />
              {pickerOpen ? 'Close Picker' : 'Add Beast Form'}
            </button>
          ) : undefined
        }
      />

      {/* Play Mode Transform Options */}
      {showTransformControls && !readOnly && knownForms.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 text-[10px] text-[var(--folio-ink-muted)] print:hidden">
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={expendUseOnTransform}
              onChange={(e) => setExpendUseOnTransform(e.target.checked)}
              className="h-3 w-3 accent-[var(--folio-ink)]"
            />
            <span>
              Expend 1 Wild Shape on Transform
              {wildShapeRes ? ` (${wildShapeRes.remaining}/${wildShapeRes.max} left)` : ''}
            </span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={applyTempHpOnTransform}
              onChange={(e) => setApplyTempHpOnTransform(e.target.checked)}
              className="h-3 w-3 accent-[var(--folio-ink)]"
            />
            <span>Apply +{limits.tempHp} Temp HP</span>
          </label>
          <span className="font-folio-mono ml-auto text-[10px] text-[var(--folio-ink-faint)]">
            Duration: {limits.durationHours} hr · Swap 1 form/Long Rest
          </span>
        </div>
      )}

      {/* Searchable Eligible Beast Picker */}
      {!readOnly && pickerOpen && (
        <div className="space-y-2 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] p-3 print:hidden">
          <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--folio-ink)]">
            <span>
              {swappingMonsterId
                ? `Swap "${knownForms.find((f) => f.monsterId === swappingMonsterId)?.name ?? 'Form'}" with an eligible Beast (CR ≤ ${limits.maxCrLabel}${limits.allowFlySpeed ? '' : ', no Fly'})`
                : `Select a Beast form (CR ≤ ${limits.maxCrLabel}${limits.allowFlySpeed ? '' : ', no Fly'})`}
            </span>
            <button
              type="button"
              onClick={() => {
                setPickerOpen(false);
                setSwappingMonsterId(null);
              }}
              aria-label="Close Beast picker"
              className="rounded-[2px] p-0.5 text-[var(--folio-ink-faint)] hover:text-[var(--folio-ink)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <MonsterSearchPicker
            monsters={eligibleBeasts}
            loading={monsterLoading}
            error={monsterError}
            query={query}
            onQueryChange={setQuery}
            placeholder="Search eligible Beasts (e.g. Wolf, Spider, Dire Wolf, Brown Bear)..."
            hasSourceFilter={Boolean(allowedSourceSet)}
            showAllSources={showAllSources}
            onToggleShowAllSources={() => setShowAllSources((v) => !v)}
            onSelectMonster={handlePickBeast}
            listMaxHeightClass="max-h-48"
            emptyLabel={`No matching eligible Beasts (CR ≤ ${limits.maxCrLabel}${limits.allowFlySpeed ? '' : ', no Fly speed'}).`}
            renderRowPrimary={(m) => (
              <span className="min-w-0 truncate">
                <strong className="font-medium text-[var(--folio-ink)]">{m.name}</strong>{' '}
                <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                  ({m.source} · CR {m.cr} · {m.size})
                </span>
                {m.speed && (
                  <span className="ml-1.5 text-[10px] italic text-[var(--folio-ink-muted)]">
                    {m.speed}
                  </span>
                )}
              </span>
            )}
            renderRowMetrics={(m) => (
              <span className="font-folio-mono shrink-0 text-[10px] text-[var(--folio-ink-muted)]">
                AC {computeWildShapeEffectiveAc(m.ac, limits)} · HP {m.hp}
              </span>
            )}
          />
        </div>
      )}

      {/* Known Forms List */}
      {knownForms.length === 0 ? (
        <p className="text-xs italic text-[var(--folio-ink-muted)]">
          No Known Forms selected yet. Add up to {limits.maxKnownForms} eligible Beast forms (CR ≤{' '}
          {limits.maxCrLabel}
          {limits.allowFlySpeed ? '' : ', no Fly speed'}).
        </p>
      ) : (
        <div className="divide-y divide-[var(--folio-rule)]">
          {knownForms.map((form) => {
            const isActive = activeFormId === form.monsterId;
            const isStatOpen = statLoader.activeTarget?.key === form.monsterId;
            const effectiveAc =
              form.ac !== undefined ? computeWildShapeEffectiveAc(form.ac, limits) : null;

            return (
              <div
                key={form.monsterId}
                className={`py-2.5 first:pt-0 last:pb-0 transition-colors ${
                  isActive
                    ? 'border-l-2 border-[var(--folio-accent)] bg-[var(--folio-paper-inset)] px-2.5'
                    : ''
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-semibold text-[var(--folio-ink)]">
                        {form.name}
                      </span>
                      <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                        CR {form.cr} · {form.source}
                        {form.size ? ` · ${form.size}` : ''}
                        {effectiveAc !== null ? ` · AC ${effectiveAc}` : ''}
                      </span>
                      {isActive && (
                        <span className="font-folio-mono rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-1.5 text-[9px] font-semibold uppercase text-[var(--folio-accent)]">
                          Active Form
                        </span>
                      )}
                    </div>
                    {form.speed && (
                      <div className="mt-0.5 text-[10px] italic text-[var(--folio-ink-muted)]">
                        Speed: {form.speed}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1 print:hidden">
                    <button
                      type="button"
                      onClick={() => handleToggleStatBlock(form.monsterId, form.name)}
                      className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                        isStatOpen
                          ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                          : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                      }`}
                    >
                      <BookOpen className="h-3 w-3" />
                      Stat Block
                    </button>

                    {showTransformControls && !readOnly && onTransformWildShape && onRevertWildShape && (
                      isActive ? (
                        <button
                          type="button"
                          onClick={onRevertWildShape}
                          className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-accent)] transition-opacity hover:opacity-85"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Revert
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            onTransformWildShape(form, {
                              expendUse: expendUseOnTransform,
                              applyTempHp: applyTempHpOnTransform,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-ink)] bg-[var(--folio-ink)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-paper)] transition-opacity hover:opacity-90"
                        >
                          <Sparkles className="h-3 w-3" />
                          Transform
                        </button>
                      )
                    )}

                    {!readOnly && onUpdateWildShapeForms && (
                      <>
                        <button
                          type="button"
                          title="Swap this Known Form (1/Long Rest)"
                          onClick={() => {
                            setSwappingMonsterId(form.monsterId);
                            setPickerOpen(true);
                          }}
                          className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1.5 py-0.5 text-[10px] text-[var(--folio-ink-muted)] transition-colors hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
                        >
                          <ArrowLeftRight className="h-3 w-3" />
                          Swap
                        </button>
                        <button
                          type="button"
                          title="Remove Known Form"
                          aria-label={`Remove ${form.name}`}
                          onClick={() => handleRemoveForm(form.monsterId)}
                          className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-1 text-[var(--folio-ink-faint)] transition-colors hover:border-[var(--folio-accent)] hover:text-[var(--folio-accent)]"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {isStatOpen && (
                  <div className="mt-2.5">
                    <Suspense
                      fallback={
                        <div className="py-4 text-center text-xs text-[var(--folio-ink-muted)]">
                          Loading stat block...
                        </div>
                      }
                    >
                      <MonsterStatBlockPanel
                        combatantName={form.name}
                        monsterId={form.monsterId}
                        statBlock={statLoader.getCachedStatBlock(form.monsterId) ?? null}
                        isLoading={statLoader.loading && statLoader.activeMonsterId === form.monsterId}
                        error={statLoader.error}
                        onClose={statLoader.closeStatBlock}
                        showDmBadge={false}
                      />
                    </Suspense>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
