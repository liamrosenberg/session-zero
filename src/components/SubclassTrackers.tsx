import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Compass,
  Dices,
  Flame,
  FlaskConical,
  Moon,
  PawPrint,
  RotateCcw,
  Shield,
  Sparkles,
  Star,
  Swords,
  Zap,
} from 'lucide-react';
import type {
  AlchemistElixirEntry,
  CharacterSheet,
  PortentDieEntry,
  SubclassTrackerState,
} from '../types/character';
import { SKILLS, formatSigned } from '../engine/constants';
import {
  ALCHEMIST_ELIXIR_TABLE,
  ASCENDANT_DRAGON_ELEMENTS,
  BARBARIAN_WILD_MAGIC_TABLE,
  DIVINE_SOUL_AFFINITIES,
  DRAKE_ESSENCE_TYPES,
  GENIE_KINDS,
  GIANT_ELEMENT_TYPES,
  LAND_TERRAINS_2014,
  LAND_TERRAINS_2024,
  LUNAR_PHASES,
  MONK_ELEMENT_TYPES,
  NOBLE_GENIES_AURA_ELEMENTS,
  SCION_DREAD_ALLEGIANCES,
  SPIRITS_BARD_TALES_TABLE,
  TRANSMUTERS_STONE_MODES,
  VESTIGE_COMPANION_TYPES,
  VESTIGE_DOMAINS,
  type DivineSoulAffinityKey,
  type GenieKindKey,
  type LunarPhaseKey,
  type ScionAllegianceKey,
  type VestigeCompanionType,
  type VestigeDomainKey,
} from '../engine/subclassMechanics';

interface ArcaneWardHudStripProps {
  sheet: CharacterSheet;
  readOnly: boolean;
  onPatchSubclassTrackers?: (patch: Partial<SubclassTrackerState>) => void;
}

/**
 * Compact Wizard (School of Abjuration) Arcane Ward HP bar shown directly beside
 * the character's HP controls in Play Mode.
 */
export function ArcaneWardHudStrip({
  sheet,
  readOnly,
  onPatchSubclassTrackers,
}: ArcaneWardHudStripProps) {
  const ward = sheet.subclassMeta.arcaneWard;
  const [wardDelta, setWardDelta] = useState('4');
  if (!ward) return null;

  const delta = Math.max(0, Math.floor(Number(wardDelta) || 0));

  const setWardHp = (next: number) => {
    if (readOnly || !onPatchSubclassTrackers) return;
    onPatchSubclassTrackers({
      arcaneWardHp: Math.max(0, Math.min(ward.maxHp, Math.floor(next))),
    });
  };

  return (
    <div className="folio-pencil-box mt-2 flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <Shield className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
        <span className="text-[11px] font-semibold text-[var(--folio-ink)]">Arcane Ward</span>
        <span className="font-folio-mono rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2 py-0.5 text-xs font-semibold text-[var(--folio-ink)] tabular-nums">
          {ward.currentHp} / {ward.maxHp}
        </span>
        <span className="hidden text-[10px] italic text-[var(--folio-ink-muted)] sm:inline">
          (2 × Lv {ward.wizardLevel} + INT)
        </span>
      </div>

      {!readOnly && onPatchSubclassTrackers && (
        <div className="flex flex-wrap items-center gap-1.5 print:hidden">
          <input
            type="number"
            min={1}
            value={wardDelta}
            onChange={(e) => setWardDelta(e.target.value)}
            aria-label="Arcane Ward damage or recharge amount"
            className="font-folio-mono w-12 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1.5 py-0.5 text-center text-xs text-[var(--folio-ink)] outline-none focus:border-[var(--folio-rule-strong)]"
          />
          <button
            type="button"
            disabled={delta <= 0 || ward.currentHp <= 0}
            onClick={() => delta > 0 && setWardHp(ward.currentHp - delta)}
            className="rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-accent)] transition-opacity hover:opacity-85 disabled:opacity-40"
          >
            Damage
          </button>
          <button
            type="button"
            disabled={delta <= 0 || ward.currentHp >= ward.maxHp}
            onClick={() => delta > 0 && setWardHp(ward.currentHp + delta)}
            title="Recharge Arcane Ward (+2 × Abjuration spell level)"
            className="rounded-[2px] border border-[var(--folio-ink)] bg-[var(--folio-ink)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-paper)] transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            Recharge
          </button>
          <button
            type="button"
            disabled={ward.currentHp >= ward.maxHp}
            onClick={() => setWardHp(ward.maxHp)}
            title="Restore Arcane Ward to maximum HP"
            className="inline-flex items-center gap-0.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1.5 py-0.5 text-[10px] text-[var(--folio-ink-muted)] transition-colors hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)] disabled:opacity-40"
          >
            <RotateCcw className="h-2.5 w-2.5" />
            Max
          </button>
        </div>
      )}
    </div>
  );
}

interface SubclassCombatTrackersProps {
  sheet: CharacterSheet;
  readOnly: boolean;
  onPatchSubclassTrackers?: (patch: Partial<SubclassTrackerState>) => void;
  onApplyTempHp?: (tempHp: number, notice?: string) => void;
  onResetResource?: (resourceId: string, notice?: string) => void;
}

/**
 * Compact monochrome Play Mode trackers for subclass mechanics across
 * Barbarian, Cleric, Druid, Ranger, Sorcerer, and Wizard.
 */
export function SubclassCombatTrackers({
  sheet,
  readOnly,
  onPatchSubclassTrackers,
  onApplyTempHp,
  onResetResource,
}: SubclassCombatTrackersProps) {
  const meta = sheet.subclassMeta;
  const [collapsedCompanions, setCollapsedCompanions] = useState<Record<string, boolean>>({});
  const [companionDeltas, setCompanionDeltas] = useState<Record<string, string>>({});
  const [beastDelta, setBeastDelta] = useState('5');
  const [beastMaxDraft, setBeastMaxDraft] = useState<string | null>(null);

  const activeCompanions =
    meta.companions && meta.companions.length > 0
      ? meta.companions
      : meta.companion
        ? [meta.companion]
        : [];

  const isRaging = sheet.availableBuffs.some((b) => b.id === 'rage' && b.active);

  const hasAnyWidget = Boolean(
    meta.alchemist ||
      meta.armorer ||
      meta.artillerist ||
      meta.cartographer ||
      meta.hasWildHeartBear ||
      meta.zealot ||
      meta.giant ||
      meta.barbarianWildMagic ||
      meta.worldTree ||
      meta.ancestralGuardian ||
      meta.beastBarbarian ||
      meta.stormHerald ||
      meta.battlerager ||
      meta.eloquenceBard ||
      meta.glamourBard ||
      meta.valorBard ||
      meta.swordsBard ||
      meta.creationBard ||
      meta.spiritsBard ||
      meta.moonBard ||
      meta.forgeDomain ||
      meta.graveDomain ||
      meta.knowledgeDomain?.hasVisionsOfThePast ||
      meta.natureDomain?.hasDampenElements ||
      meta.orderDomain ||
      meta.deathDomain ||
      meta.twilightSanctuary ||
      meta.landDruid ||
      meta.sporesDruid ||
      meta.seaDruid ||
      meta.shepherdDruid ||
      meta.banneret ||
      meta.nobleGenies ||
      meta.elementsMonk2024 ||
      meta.ascendantDragonMonk ||
      meta.drunkenMaster ||
      meta.longDeathMonk ||
      meta.swarmkeeper ||
      meta.winterWalker ||
      meta.hollowWarden ||
      meta.thiefRogue ||
      meta.scoutRogue ||
      meta.phantomRogue ||
      meta.mastermindRogue ||
      meta.scionRogue ||
      meta.divineSoul ||
      meta.lunarSorcery ||
      meta.stormSorcery ||
      meta.spellfireSorcery ||
      meta.hexblade ||
      meta.fiendWarlock ||
      meta.celestialWarlock ||
      meta.genieWarlock ||
      meta.gooWarlock ||
      meta.undeadWarlock ||
      meta.undyingWarlock ||
      meta.pyromancerSorcery ||
      meta.vestigeWarlock ||
      meta.evocationWizard ||
      meta.scribesWizard ||
      meta.necromancyWizard ||
      meta.illusionWizard ||
      meta.enchantmentWizard ||
      meta.transmutationWizard?.hasStone ||
      meta.graviturgyWizard ||
      meta.moonDruid ||
      meta.starsDruid ||
      activeCompanions.length > 0 ||
      meta.sorcererWildMagic ||
      meta.portent ||
      meta.arcaneDeflection
  );

  if (!hasAnyWidget) return null;

  const patch = (next: Partial<SubclassTrackerState>) => {
    if (readOnly || !onPatchSubclassTrackers) return;
    onPatchSubclassTrackers(next);
  };

  return (
    <div className="space-y-3">
      {/* Artificer: Alchemist Experimental Elixir Tracker */}
      {meta.alchemist && (
        <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <FlaskConical className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Experimental Elixirs
              </span>
              <span className="font-mono text-[10px] text-[var(--folio-ink-muted)]">
                {meta.alchemist.freeElixirCount} free/LR
              </span>
              {meta.alchemist.alchemicalSavantBonus && (
                <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--folio-ink)]">
                  Alchemical Savant +{meta.alchemist.alchemicalSavantBonus}
                </span>
              )}
            </div>

            {!readOnly && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const rolled: AlchemistElixirEntry[] = Array.from(
                      { length: meta.alchemist!.freeElixirCount },
                      (_, i) => ({
                        id: `elx-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
                        roll: Math.floor(Math.random() * 6) + 1,
                        used: false,
                      })
                    );
                    patch({ alchemistElixirs: rolled });
                  }}
                  className="inline-flex items-center gap-1 rounded bg-[var(--folio-ink)] px-2 py-0.5 text-[10px] font-semibold text-[var(--folio-paper)] transition hover:opacity-90"
                >
                  <Dices className="h-3 w-3" />
                  Roll {meta.alchemist.freeElixirCount} Free (d6)
                </button>
                <select
                  aria-label="Brew Experimental Elixir"
                  value=""
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const next: AlchemistElixirEntry = {
                      id: `elx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                      roll: Number(e.target.value),
                      used: false,
                    };
                    patch({ alchemistElixirs: [...meta.alchemist!.elixirs, next] });
                  }}
                  className="rounded border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 text-[10px] text-[var(--folio-ink-muted)] outline-none focus:border-[var(--folio-rule-strong)]"
                >
                  <option value="">+ Brew (1 Slot)</option>
                  {ALCHEMIST_ELIXIR_TABLE.map((el) => (
                    <option key={el.roll} value={el.roll}>
                      {el.roll}. {el.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {meta.alchemist.elixirs.length === 0 ? (
            <p className="mt-2 text-[11px] text-[var(--folio-ink-muted)]">
              No elixirs brewed yet. Roll your free Long Rest elixirs or brew specific effects using
              a spell slot.
            </p>
          ) : (
            <div className="mt-2 space-y-1.5">
              {meta.alchemist.elixirs.map((item) => {
                const def =
                  ALCHEMIST_ELIXIR_TABLE.find((t) => t.roll === item.roll) ??
                  ALCHEMIST_ELIXIR_TABLE[0];
                return (
                  <div
                    key={item.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 ${
                      item.used
                        ? 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink-muted)] line-through opacity-60'
                        : 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-[10px] text-[var(--folio-ink-muted)]">#{def.roll} </span>
                      <span className="font-medium text-[var(--folio-ink)]">{def.name}:</span>{' '}
                      <span className="text-[11px] text-[var(--folio-ink-muted)]">{def.effect}</span>
                    </div>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() =>
                          patch({
                            alchemistElixirs: meta.alchemist!.elixirs.map((e) =>
                              e.id === item.id ? { ...e, used: !e.used } : e
                            ),
                          })
                        }
                        className={`shrink-0 rounded border px-2 py-0.5 text-[10px] font-medium transition ${
                          item.used
                            ? 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink-muted)]'
                            : 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)] hover:opacity-90'
                        }`}
                      >
                        {item.used ? 'Used' : 'Drink'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Artificer: Armorer Model Toggle (Guardian vs Infiltrator) */}
      {meta.armorer && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Shield className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Armor Model
            </span>
            <div className="inline-flex rounded-md border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-0.5 text-[10px]">
              {(
                [
                  { id: 'guardian', label: 'Guardian' },
                  { id: 'infiltrator', label: 'Infiltrator' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={readOnly}
                  onClick={() => patch({ armorerModel: m.id })}
                  className={`rounded px-2 py-0.5 font-medium transition ${
                    meta.armorer!.model === m.id
                      ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                      : readOnly
                        ? 'cursor-default text-[var(--folio-ink-faint)]'
                        : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <span className="text-[10px] text-[var(--folio-ink-muted)]">
              {meta.armorer.model === 'guardian'
                ? 'Thunder Gauntlets · Defensive Field'
                : 'Lightning Launcher · +5 ft Speed · Dampening Field'}
            </span>
          </div>

          {meta.armorer.model === 'guardian' && !readOnly && onApplyTempHp && (
            <button
              type="button"
              onClick={() => {
                const amt = meta.armorer!.defensiveFieldTempHp;
                const nextTemp = Math.max(sheet.tempHp, amt);
                onApplyTempHp(
                  nextTemp,
                  `Defensive Field: applied ${amt} Temp HP (Temp HP now ${nextTemp}).`
                );
              }}
              className="rounded bg-[var(--folio-ink)] px-2.5 py-1 text-[10px] font-semibold text-[var(--folio-paper)] transition hover:opacity-90"
            >
              Defensive Field (+{meta.armorer.defensiveFieldTempHp} Temp HP)
            </button>
          )}
        </div>
      )}

      {/* Artificer: Cartographer (EFA) */}
      {meta.cartographer && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Compass className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Adventurer&apos;s Atlas
            </span>
            <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--folio-ink)]">
              Up to {meta.cartographer.atlasHolders} Map Holders
            </span>
            {meta.cartographer.guidedPrecisionBonus && (
              <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--folio-ink)]">
                Guided Precision +{meta.cartographer.guidedPrecisionBonus} dmg
              </span>
            )}
          </div>
          <span className="text-[10px] text-[var(--folio-ink-muted)]">
            Illuminated Cartography (free Faerie Fire) in Resources
          </span>
        </div>
      )}

      {/* Barbarian: Wild Heart / Totem Warrior (Bear) */}
      {meta.hasWildHeartBear && (
        <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                {meta.wildHeartIs2024 ? 'Wild Heart — Bear' : 'Totem Spirit — Bear'}
              </span>
              <span className="font-mono text-[10px] text-[var(--folio-ink-muted)]">
                {isRaging && meta.bearAspectActive
                  ? meta.wildHeartIs2024
                    ? 'Active: Resistance to all damage except Force, Necrotic, Psychic, & Radiant'
                    : 'Active: Resistance to all damage except Psychic'
                  : meta.wildHeartIs2024
                    ? 'While Raging: resist all damage except Force, Necrotic, Psychic, & Radiant'
                    : 'While Raging: resist all damage except Psychic'}
              </span>
            </div>

            {readOnly ? (
              <span
                className={`rounded border px-2 py-0.5 text-[10px] font-medium ${
                  meta.bearAspectActive
                    ? 'border-[var(--folio-ink)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)]'
                    : 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink-muted)]'
                }`}
              >
                {meta.bearAspectActive ? 'Bear Selected' : 'Bear Off'}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => patch({ barbarianBearAspect: !meta.bearAspectActive })}
                className={`rounded border px-2 py-0.5 text-[10px] font-medium transition ${
                  meta.bearAspectActive
                    ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                    : 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                }`}
              >
                {meta.bearAspectActive ? 'Bear Aspect Active' : 'Enable Bear Aspect'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Barbarian: Zealot Damage Type & Path of the Giant Stature/Element */}
      {(meta.zealot || meta.giant) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          {meta.zealot && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Divine Fury
              </span>
              <span className="font-mono text-[11px] text-[var(--folio-ink)]">
                +{meta.zealot.bonusDice} + {meta.zealot.flatBonus} {meta.zealot.damageType}
              </span>
              <span className="text-[10px] text-[var(--folio-ink-muted)]">(1st hit/turn while Raging)</span>
              {!readOnly && (
                <div className="inline-flex rounded border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-0.5 text-[10px]">
                  {(['Radiant', 'Necrotic'] as const).map((dt) => (
                    <button
                      key={dt}
                      type="button"
                      onClick={() => patch({ zealotDamageType: dt })}
                      className={`rounded px-1.5 py-0.5 transition ${
                        meta.zealot!.damageType === dt
                          ? 'bg-[var(--folio-ink)] font-medium text-[var(--folio-paper)]'
                          : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                      }`}
                    >
                      {dt}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {meta.giant && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Giant&apos;s Havoc
              </span>
              <span
                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                  isRaging
                    ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] font-semibold text-[var(--folio-paper)]'
                    : 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink-muted)]'
                }`}
              >
                {meta.giant.rageSize} · +{meta.giant.rageReachBonus} ft Reach
              </span>
              {meta.giant.hasElementalCleaver && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="font-mono text-[10px] text-[var(--folio-ink-muted)]">
                    Cleaver (+{meta.giant.cleaverDice} · Thrown 20/60):
                  </span>
                  {readOnly ? (
                    <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 text-[10px] text-[var(--folio-ink)]">
                      {meta.giant.elementType}
                    </span>
                  ) : (
                    <select
                      aria-label="Elemental Cleaver damage type"
                      value={meta.giant.elementType}
                      onChange={(e) =>
                        patch({
                          giantElementType: e.target.value as typeof meta.giant.elementType,
                        })
                      }
                      className="rounded border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 text-[10px] text-[var(--folio-ink)] outline-none focus:border-[var(--folio-rule-strong)]"
                    >
                      {GIANT_ELEMENT_TYPES.map((el) => (
                        <option key={el} value={el}>
                          {el}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Barbarian: Path of Wild Magic Surge d8 Roller */}
      {meta.barbarianWildMagic && (
        <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Wild Magic Surge (d8)
              </span>
              {!isRaging && (
                <span className="text-[10px] text-[var(--folio-ink-muted)]">(Toggle Rage on to activate)</span>
              )}
            </div>

            {!readOnly && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const rolled = Math.floor(Math.random() * 8) + 1;
                    patch({ wildMagicSurgeRoll: rolled });
                  }}
                  className="inline-flex items-center gap-1 rounded bg-[var(--folio-ink)] px-2 py-0.5 text-[10px] font-semibold text-[var(--folio-paper)] transition hover:opacity-90"
                >
                  <Dices className="h-3 w-3" />
                  Roll d8
                </button>
                <select
                  aria-label="Select Wild Magic Surge effect"
                  value={meta.barbarianWildMagic.activeRoll ?? ''}
                  onChange={(e) =>
                    patch({
                      wildMagicSurgeRoll: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  className="rounded border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 text-[10px] text-[var(--folio-ink)] outline-none focus:border-[var(--folio-rule-strong)]"
                >
                  <option value="">None</option>
                  {BARBARIAN_WILD_MAGIC_TABLE.map((entry) => (
                    <option key={entry.roll} value={entry.roll}>
                      {entry.roll}. {entry.title}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {meta.barbarianWildMagic.activeRoll && (
            <div
              className={`mt-2 rounded-md border px-2.5 py-2 text-[11px] ${
                isRaging
                  ? 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)]'
                  : 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink-muted)]'
              }`}
            >
              {(() => {
                const entry = BARBARIAN_WILD_MAGIC_TABLE.find(
                  (e) => e.roll === meta.barbarianWildMagic!.activeRoll
                );
                if (!entry) return null;
                return (
                  <>
                    <span className="font-mono font-semibold text-[var(--folio-ink)]">
                      #{entry.roll} {entry.title}:
                    </span>{' '}
                    <span>{entry.summary}</span>
                  </>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* Barbarian: Path of the World Tree (2024) Vitality of the Tree */}
      {meta.worldTree && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Vitality of the Tree
            </span>
            <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--folio-ink)]">
              Self: {meta.worldTree.selfTempHp} Temp HP
            </span>
            <span className="rounded border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--folio-ink-muted)]">
              Ally (10 ft): {meta.worldTree.allyTempHpDice} Temp HP
            </span>
          </div>

          {!readOnly && onApplyTempHp && (
            <button
              type="button"
              onClick={() => {
                const amt = meta.worldTree!.selfTempHp;
                const nextTemp = Math.max(sheet.tempHp, amt);
                onApplyTempHp(
                  nextTemp,
                  `Vitality of the Tree: applied ${amt} Temp HP (Temp HP now ${nextTemp}).`
                );
              }}
              className="rounded bg-[var(--folio-ink)] px-2.5 py-1 text-[10px] font-semibold text-[var(--folio-paper)] transition hover:opacity-90"
            >
              Apply {meta.worldTree.selfTempHp} Self Temp HP
            </button>
          )}
        </div>
      )}

      {/* Barbarian: Ancestral Guardian Protectors & Spirit Shield */}
      {meta.ancestralGuardian && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Shield className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Ancestral Guardian
            </span>
            <span className="text-[11px] text-[var(--folio-ink-muted)]">
              1st hit while Raging imposes Disadv. vs allies &amp; grants resistance
            </span>
          </div>
          {meta.ancestralGuardian.spiritShieldDice && (
            <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--folio-ink)]">
              Spirit Shield (Reaction): −{meta.ancestralGuardian.spiritShieldDice} dmg
            </span>
          )}
        </div>
      )}

      {/* Barbarian: Path of the Beast Natural Weapon Selector */}
      {meta.beastBarbarian && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <PawPrint className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Form of the Beast
            </span>
            <span className="text-[10px] text-[var(--folio-ink-muted)]">
              {isRaging ? 'Injected into Attacks & Actions' : 'Toggle Rage on to manifest weapon'}
            </span>
          </div>
          <div className="inline-flex rounded-md border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-0.5 text-[10px]">
            {(
              [
                { id: 'bite', label: `Bite (1d8 · +${meta.beastBarbarian.pb} HP)` },
                { id: 'claws', label: 'Claws (1d6 · +1 Atk)' },
                { id: 'tail', label: 'Tail (1d8 Reach · +1d8 AC)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={readOnly}
                onClick={() => patch({ beastFormWeapon: opt.id })}
                className={`rounded px-2 py-0.5 font-medium transition ${
                  meta.beastBarbarian!.weapon === opt.id
                    ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                    : readOnly
                      ? 'cursor-default text-[var(--folio-ink-faint)]'
                      : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Barbarian: Path of the Storm Herald Aura Selector */}
      {meta.stormHerald && (
        <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Zap className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Storm Aura (10 ft)
              </span>
              <div className="inline-flex rounded-md border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-0.5 text-[10px]">
                {(['desert', 'sea', 'tundra'] as const).map((env) => (
                  <button
                    key={env}
                    type="button"
                    disabled={readOnly}
                    onClick={() => patch({ stormHeraldAura: env })}
                    className={`rounded px-2 py-0.5 font-medium capitalize transition ${
                      meta.stormHerald!.aura === env
                        ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                        : readOnly
                          ? 'cursor-default text-[var(--folio-ink-faint)]'
                          : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                    }`}
                  >
                    {env}
                  </button>
                ))}
              </div>
            </div>

            {meta.stormHerald.aura === 'tundra' && !readOnly && onApplyTempHp && (
              <button
                type="button"
                onClick={() => {
                  const amt = meta.stormHerald!.tundraTempHp;
                  const nextTemp = Math.max(sheet.tempHp, amt);
                  onApplyTempHp(
                    nextTemp,
                    `Storm Aura (Tundra): applied ${amt} Temp HP (Temp HP now ${nextTemp}).`
                  );
                }}
                className="rounded bg-[var(--folio-ink)] px-2 py-0.5 text-[10px] font-semibold text-[var(--folio-paper)] hover:opacity-90"
              >
                Apply {meta.stormHerald.tundraTempHp} Temp HP
              </button>
            )}
          </div>
          <p className="mt-1.5 text-[11px] text-[var(--folio-ink-muted)]">
            {meta.stormHerald.aura === 'desert' &&
              `Desert (BA while Raging): All other creatures within 10 ft take ${meta.stormHerald.desertDamage} Fire damage.`}
            {meta.stormHerald.aura === 'sea' &&
              `Sea (BA while Raging): 1 target within 10 ft takes ${meta.stormHerald.seaDice} Lightning damage (DEX save DC ${meta.stormHerald.saveDc}, half on success).`}
            {meta.stormHerald.aura === 'tundra' &&
              `Tundra (BA while Raging): Each creature of your choice within 10 ft gains ${meta.stormHerald.tundraTempHp} Temp HP.`}
          </p>
        </div>
      )}

      {/* Barbarian: Path of the Battlerager Reckless Abandon Temp HP */}
      {meta.battlerager?.recklessAbandonTempHp && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <Shield className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Reckless Abandon
            </span>
            <span className="text-[11px] text-[var(--folio-ink-muted)]">
              Gain {meta.battlerager.recklessAbandonTempHp} Temp HP (CON mod) when using Reckless
              Attack while Raging
            </span>
          </div>
          {!readOnly && onApplyTempHp && (
            <button
              type="button"
              onClick={() => {
                const amt = meta.battlerager!.recklessAbandonTempHp!;
                const nextTemp = Math.max(sheet.tempHp, amt);
                onApplyTempHp(
                  nextTemp,
                  `Reckless Abandon: applied ${amt} Temp HP (Temp HP now ${nextTemp}).`
                );
              }}
              className="rounded bg-[var(--folio-ink)] px-2 py-0.5 text-[10px] font-semibold text-[var(--folio-paper)] hover:opacity-90"
            >
              Apply +{meta.battlerager.recklessAbandonTempHp} Temp HP
            </button>
          )}
        </div>
      )}

      {/* Bard Subclass Combat Strip (Eloquence, Glamour, Valor, Swords, Creation, Moon) */}
      {(meta.eloquenceBard ||
        meta.glamourBard ||
        meta.valorBard ||
        meta.swordsBard ||
        meta.creationBard ||
        meta.moonBard) && (
        <div className="space-y-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          {meta.eloquenceBard && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                  Unsettling Words
                </span>
                <span className="text-[11px] text-[var(--folio-ink-muted)]">
                  Bonus Action (1 BI): subtract{' '}
                  <strong className="font-mono text-[var(--folio-ink)]">
                    {meta.eloquenceBard.biDieLabel}
                  </strong>{' '}
                  from one creature&apos;s next saving throw (60 ft)
                </span>
              </div>
              <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--folio-ink-muted)]">
                Silver Tongue: Min 10 Pers./Decep.
              </span>
            </div>
          )}

          {meta.glamourBard && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                  Mantle of Inspiration
                </span>
                <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--folio-ink)]">
                  {meta.glamourBard.label}
                </span>
                <span className="text-[10px] text-[var(--folio-ink-muted)]">
                  BA (1 BI): allies gain Temp HP &amp; Reaction move without OAs
                </span>
              </div>
              {!readOnly && onApplyTempHp && (
                <button
                  type="button"
                  onClick={() => {
                    const g = meta.glamourBard!;
                    const amt = g.is2024
                      ? (Math.floor(Math.random() * g.biDieFaces) + 1) * 2
                      : g.flatTempHp;
                    const nextTemp = Math.max(sheet.tempHp, amt);
                    onApplyTempHp(
                      nextTemp,
                      `Mantle of Inspiration: applied ${amt} Temp HP (Temp HP now ${nextTemp}).`
                    );
                  }}
                  className="inline-flex items-center gap-1 rounded bg-[var(--folio-ink)] px-2.5 py-1 text-[10px] font-semibold text-[var(--folio-paper)] hover:opacity-90"
                >
                  <Dices className="h-3 w-3" />
                  Apply Temp HP
                </button>
              )}
            </div>
          )}

          {meta.valorBard && (
            <div className="flex flex-wrap items-center gap-2">
              <Shield className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Combat Inspiration
              </span>
              <span className="text-[11px] text-[var(--folio-ink-muted)]">
                Inspired allies can add{' '}
                <strong className="font-mono text-[var(--folio-ink)]">{meta.valorBard.biDieLabel}</strong> to
                weapon damage or as a Reaction to AC against one attack.
              </span>
            </div>
          )}

          {meta.swordsBard && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Swords className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                  Blade Flourishes
                </span>
                <span className="font-mono text-[10px] text-[var(--folio-ink-muted)]">
                  ({meta.swordsBard.biDieLabel}
                  {meta.swordsBard.hasMastersFlourish ? ' or free d6' : ''})
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[10px]">
                <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 text-[var(--folio-ink)]">
                  Defensive (+AC)
                </span>
                <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 text-[var(--folio-ink)]">
                  Slashing (5 ft cleave)
                </span>
                <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 text-[var(--folio-ink)]">
                  Mobile (Push 5+roll ft)
                </span>
              </div>
            </div>
          )}

          {meta.creationBard && (
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Mote of Potential
              </span>
              <span className="text-[11px] text-[var(--folio-ink-muted)]">
                Check: roll BI ({meta.creationBard.biDieLabel}) twice · Attack: 5 ft Thunder burst ·
                Save: BI + CHA Temp HP
              </span>
            </div>
          )}

          {meta.moonBard && (
            <div className="flex flex-wrap items-center gap-2">
              <Moon className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Moon&apos;s Inspiration
              </span>
              <span className="text-[11px] text-[var(--folio-ink-muted)]">
                Inspired Eclipse (BA give BI: Invisible + 30 ft teleport) · Lunar Vitality (heal
                with {meta.moonBard.biDieLabel})
                {meta.moonBard.hasBlessingOfMoonlight ? ' · Moonbeam prepared' : ''}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Bard: College of Spirits Tales from Beyond Roller */}
      {meta.spiritsBard && (
        <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Tales from Beyond ({meta.spiritsBard.biDieLabel})
              </span>
            </div>

            {!readOnly && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const rolled =
                      Math.floor(Math.random() * meta.spiritsBard!.biDieFaces) + 1;
                    patch({ spiritsActiveTaleRoll: rolled });
                  }}
                  className="inline-flex items-center gap-1 rounded bg-[var(--folio-ink)] px-2 py-0.5 text-[10px] font-semibold text-[var(--folio-paper)] transition hover:opacity-90"
                >
                  <Dices className="h-3 w-3" />
                  Roll d{meta.spiritsBard.biDieFaces}
                </button>
                <select
                  aria-label="Select Spirit Tale"
                  value={meta.spiritsBard.activeTaleRoll ?? ''}
                  onChange={(e) =>
                    patch({
                      spiritsActiveTaleRoll: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  className="rounded border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 text-[10px] text-[var(--folio-ink)] outline-none focus:border-[var(--folio-rule-strong)]"
                >
                  <option value="">None</option>
                  {SPIRITS_BARD_TALES_TABLE.slice(0, meta.spiritsBard.biDieFaces).map((t) => (
                    <option key={t.roll} value={t.roll}>
                      {t.roll}. {t.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {meta.spiritsBard.activeTaleRoll && (
            <div className="mt-2 rounded-md border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2.5 py-2 text-[11px] text-[var(--folio-ink)]">
              {(() => {
                const tale = SPIRITS_BARD_TALES_TABLE.find(
                  (t) => t.roll === meta.spiritsBard!.activeTaleRoll
                );
                if (!tale) return null;
                return (
                  <>
                    <span className="font-mono font-semibold text-[var(--folio-ink)]">
                      #{tale.roll} {tale.name}:
                    </span>{' '}
                    <span className="text-[var(--folio-ink-muted)]">{tale.effect}</span>
                  </>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* Cleric: Forge Domain Blessing of the Forge */}
      {meta.forgeDomain && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Shield className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Blessing of the Forge
            </span>
            <div className="inline-flex rounded-md border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-0.5 text-[10px]">
              {(
                [
                  { id: 'none', label: 'Off' },
                  { id: 'armor', label: '+1 AC' },
                  { id: 'weapon', label: '+1 Weapon' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={readOnly}
                  onClick={() => patch({ forgeBlessingMode: m.id })}
                  className={`rounded px-2 py-0.5 font-medium transition ${
                    meta.forgeDomain!.blessingMode === m.id
                      ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                      : readOnly
                        ? 'cursor-default text-[var(--folio-ink-faint)]'
                        : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
          {meta.forgeDomain.hasSoulOfTheForge && (
            <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--folio-ink)]">
              Soul of the Forge: +1 Heavy AC · Fire Res.
            </span>
          )}
        </div>
      )}

      {/* Cleric: Grave / Knowledge / Nature / Order / Death Compact Reminders */}
      {(meta.graveDomain ||
        meta.knowledgeDomain?.hasVisionsOfThePast ||
        meta.natureDomain?.hasDampenElements ||
        meta.orderDomain ||
        meta.deathDomain) && (
        <div className="space-y-1.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          {meta.graveDomain && (
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Circle of Mortality
              </span>
              <span className="text-[11px] text-[var(--folio-ink-muted)]">
                Healing spells restore max possible dice to creatures at 0 HP · Spare the Dying as
                Bonus Action (30 ft)
              </span>
            </div>
          )}
          {meta.knowledgeDomain?.hasVisionsOfThePast && (
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Visions of the Past
              </span>
              <span className="text-[11px] text-[var(--folio-ink-muted)]">
                1/Short Rest: Object Reading or Area Reading (meditate 1 min)
              </span>
            </div>
          )}
          {meta.natureDomain?.hasDampenElements && (
            <div className="flex flex-wrap items-center gap-2">
              <Shield className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Dampen Elements
              </span>
              <span className="text-[11px] text-[var(--folio-ink-muted)]">
                Reaction (30 ft): grant Resistance to Acid, Cold, Fire, Lightning, or Thunder damage
              </span>
            </div>
          )}
          {meta.orderDomain && (
            <div className="flex flex-wrap items-center gap-2">
              <Swords className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Voice of Authority
              </span>
              <span className="text-[11px] text-[var(--folio-ink-muted)]">
                Casting a leveled spell targeting an ally lets 1 ally use their Reaction to make 1
                weapon attack
              </span>
            </div>
          )}
          {meta.deathDomain && (
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Reaper &amp; Touch of Death
              </span>
              <span className="text-[11px] text-[var(--folio-ink-muted)]">
                Necromancy cantrips target 2 creatures within 5 ft · Channel Divinity: +
                {meta.deathDomain.touchOfDeathBonus} Necrotic on melee hit
              </span>
            </div>
          )}
        </div>
      )}

      {/* Cleric: Twilight Sanctuary Temp HP Apply Bar */}
      {meta.twilightSanctuary && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Moon className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Twilight Sanctuary
            </span>
            <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--folio-ink)]">
              {meta.twilightSanctuary.formula} Temp HP
            </span>
            <span className="text-[10px] text-[var(--folio-ink-muted)]">
              End of turn (30 ft sphere) · or end Charmed/Frightened
            </span>
          </div>

          {!readOnly && onApplyTempHp && (
            <button
              type="button"
              onClick={() => {
                const roll = Math.floor(Math.random() * 6) + 1;
                const total = roll + meta.twilightSanctuary!.clericLevel;
                const nextTemp = Math.max(sheet.tempHp, total);
                onApplyTempHp(
                  nextTemp,
                  `Twilight Sanctuary: rolled ${roll} + ${meta.twilightSanctuary!.clericLevel} = ${total} Temp HP (Temp HP now ${nextTemp}).`
                );
              }}
              className="inline-flex items-center gap-1 rounded bg-[var(--folio-ink)] px-2.5 py-1 text-[10px] font-semibold text-[var(--folio-paper)] transition hover:opacity-90"
            >
              <Dices className="h-3 w-3" />
              Roll &amp; Apply Temp HP
            </button>
          )}
        </div>
      )}

      {/* Druid: Circle of the Land Terrain Switcher & Natural Recovery */}
      {meta.landDruid && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Compass className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Circle of the Land
            </span>
            {readOnly ? (
              <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2 py-0.5 font-mono text-[10px] capitalize text-[var(--folio-ink)]">
                {meta.landDruid.terrain}
              </span>
            ) : (
              <select
                aria-label="Circle of the Land Terrain"
                value={meta.landDruid.terrain}
                onChange={(e) => patch({ landDruidTerrain: e.target.value })}
                className="rounded border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-2 py-0.5 text-[11px] capitalize text-[var(--folio-ink)] outline-none focus:border-[var(--folio-rule-strong)]"
              >
                {(meta.landDruid.ruleset === '2024'
                  ? LAND_TERRAINS_2024
                  : LAND_TERRAINS_2014
                ).map((t) => (
                  <option key={t} value={t} className="capitalize">
                    {t.charAt(0).toUpperCase() + t.slice(1)}
                  </option>
                ))}
              </select>
            )}
            <span className="text-[10px] text-[var(--folio-ink-muted)]">
              {meta.landDruid.ruleset === '2024' ? 'Switchable on Long Rest' : 'Circle Spells'}
              {meta.landDruid.naturalRecoveryMaxLevels > 0
                ? ` · Natural Recovery: up to ${meta.landDruid.naturalRecoveryMaxLevels} slot lv`
                : ''}
            </span>
          </div>
        </div>
      )}

      {/* Druid: Circle of Spores Symbiotic Entity & Halo of Spores */}
      {meta.sporesDruid && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Symbiotic Entity
            </span>
            <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--folio-ink)]">
              Halo of Spores: {meta.sporesDruid.haloDice} Necrotic (Reaction)
            </span>
            <span className="text-[10px] text-[var(--folio-ink-muted)]">
              {meta.sporesDruid.symbioticActive
                ? 'Active: +1d6 Necrotic on melee hits & Halo doubled'
                : 'Toggle Symbiotic Entity buff for +1d6 melee & 2× Halo'}
            </span>
          </div>

          {!readOnly && onApplyTempHp && (
            <button
              type="button"
              onClick={() => {
                const amt = meta.sporesDruid!.symbioticTempHp;
                const nextTemp = Math.max(sheet.tempHp, amt);
                onApplyTempHp(
                  nextTemp,
                  `Symbiotic Entity: applied ${amt} Temp HP (Temp HP now ${nextTemp}).`
                );
              }}
              className="rounded bg-[var(--folio-ink)] px-2.5 py-1 text-[10px] font-semibold text-[var(--folio-paper)] hover:opacity-90"
            >
              Apply {meta.sporesDruid.symbioticTempHp} Temp HP (4 × Lv)
            </button>
          )}
        </div>
      )}

      {/* Druid: Circle of the Sea Wrath of the Sea */}
      {meta.seaDruid && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Zap className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Wrath of the Sea
            </span>
            <span
              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                meta.seaDruid.wrathActive
                  ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] font-semibold text-[var(--folio-paper)]'
                  : 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)]'
              }`}
            >
              {meta.seaDruid.wrathDice} Cold · Push 15 ft (CON DC {meta.seaDruid.saveDc})
            </span>
            <span className="text-[10px] text-[var(--folio-ink-muted)]">
              {meta.seaDruid.emanationFeet} ft Emanation (Bonus Action)
              {meta.seaDruid.hasStormborn
                ? ' · Stormborn: Fly speed & Cold/Lightning/Thunder Res. while active'
                : ''}
            </span>
          </div>
        </div>
      )}

      {/* Druid: Circle of the Shepherd Spirit Totem */}
      {meta.shepherdDruid && (
        <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <PawPrint className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Spirit Totem (1/SR)
              </span>
              <div className="inline-flex rounded-md border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-0.5 text-[10px]">
                {(['bear', 'hawk', 'unicorn'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    disabled={readOnly}
                    onClick={() => patch({ shepherdTotem: t })}
                    className={`rounded px-2 py-0.5 font-medium capitalize transition ${
                      meta.shepherdDruid!.totem === t
                        ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                        : readOnly
                          ? 'cursor-default text-[var(--folio-ink-faint)]'
                          : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {meta.shepherdDruid.totem === 'bear' && !readOnly && onApplyTempHp && (
              <button
                type="button"
                onClick={() => {
                  const amt = meta.shepherdDruid!.bearTempHp;
                  const nextTemp = Math.max(sheet.tempHp, amt);
                  onApplyTempHp(
                    nextTemp,
                    `Bear Spirit Totem: applied ${amt} Temp HP (Temp HP now ${nextTemp}).`
                  );
                }}
                className="rounded bg-[var(--folio-ink)] px-2 py-0.5 text-[10px] font-semibold text-[var(--folio-paper)] hover:opacity-90"
              >
                Apply {meta.shepherdDruid.bearTempHp} Temp HP
              </button>
            )}
          </div>
          <p className="mt-1.5 text-[11px] text-[var(--folio-ink-muted)]">
            {meta.shepherdDruid.totem === 'bear' &&
              `Bear Spirit (30 ft): Allies gain ${meta.shepherdDruid.bearTempHp} Temp HP (5 + Druid Lv) and Advantage on STR checks & saves.`}
            {meta.shepherdDruid.totem === 'hawk' &&
              'Hawk Spirit (30 ft): Reaction to grant Advantage on an attack roll; allies gain Advantage on Perception checks.'}
            {meta.shepherdDruid.totem === 'unicorn' &&
              `Unicorn Spirit (30 ft): Whenever you cast a healing spell with a slot, allies in aura regain +${meta.shepherdDruid.unicornHeal} HP.`}
          </p>
        </div>
      )}

      {/* Fighter: Banneret / Purple Dragon Knight */}
      {meta.banneret && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Shield className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Banneret / Purple Dragon Knight
            </span>
            <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--folio-ink)]">
              Rallying Cry: +{meta.banneret.rallyingCryHeal} HP to 3 allies (Second Wind)
            </span>
            {meta.banneret.inspiringSurgeAllies > 0 && (
              <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--folio-ink)]">
                Inspiring Surge: {meta.banneret.inspiringSurgeAllies} all
                {meta.banneret.inspiringSurgeAllies === 1 ? 'y' : 'ies'} Reaction atk (Action Surge)
              </span>
            )}
          </div>
        </div>
      )}

      {/* Paladin: Oath of the Noble Genies (FRHoF) Aura of Elemental Shielding & Elemental Rebuke */}
      {meta.nobleGenies && (meta.nobleGenies.hasAura || meta.nobleGenies.hasElementalRebuke) && (
        <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3.5 text-xs">
          {meta.nobleGenies.hasAura && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Shield className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                  Aura of Elemental Shielding
                </span>
                <span className="text-[10px] text-[var(--folio-ink-muted)]">
                  (Resistance for you &amp; allies; switch at start of turn)
                </span>
              </div>
              <div className="inline-flex flex-wrap rounded-md border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-0.5 text-[10px]">
                {NOBLE_GENIES_AURA_ELEMENTS.map((el) => (
                  <button
                    key={el}
                    type="button"
                    disabled={readOnly}
                    onClick={() => patch({ nobleGeniesAuraElement: el })}
                    className={`rounded px-2 py-0.5 font-medium transition ${
                      meta.nobleGenies!.auraElement === el
                        ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                        : readOnly
                          ? 'cursor-default text-[var(--folio-ink-faint)]'
                          : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                    }`}
                  >
                    {el}
                  </button>
                ))}
              </div>
            </div>
          )}

          {meta.nobleGenies.hasElementalRebuke && (
            <p className="mt-1.5 text-[11px] text-[var(--folio-ink-muted)]">
              <strong className="font-medium text-[var(--folio-ink)]">Elemental Rebuke (Reaction):</strong>{' '}
              Halve attack damage &amp; force DEX save or deal 2d10{' '}
              {formatSigned(meta.nobleGenies.rebukeChaMod)} elemental damage.
            </p>
          )}
        </div>
      )}

      {/* Monk Subclass Trackers (Elements 2024, Ascendant Dragon, Drunken Master, Long Death) */}
      {meta.elementsMonk2024 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Zap className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Elemental Attunement
            </span>
            <span className="text-[10px] text-[var(--folio-ink-muted)]">
              {meta.elementsMonk2024.attuned
                ? '+10 ft Reach · Push/Pull 10 ft active on Unarmed Strikes'
                : 'Toggle Elemental Attunement buff to activate'}
            </span>
          </div>
          <div className="inline-flex flex-wrap rounded-md border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-0.5 text-[10px]">
            {MONK_ELEMENT_TYPES.map((el) => (
              <button
                key={el}
                type="button"
                disabled={readOnly}
                onClick={() => patch({ monkElementType: el })}
                className={`rounded px-2 py-0.5 font-medium transition ${
                  meta.elementsMonk2024!.element === el
                    ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                    : readOnly
                      ? 'cursor-default text-[var(--folio-ink-faint)]'
                      : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                }`}
              >
                {el}
              </button>
            ))}
          </div>
        </div>
      )}

      {meta.ascendantDragonMonk && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Flame className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Draconic Strike &amp; Breath
            </span>
            <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--folio-ink)]">
              Breath: {meta.ascendantDragonMonk.breathDice} (DEX DC {meta.ascendantDragonMonk.saveDc})
            </span>
          </div>
          <div className="inline-flex flex-wrap rounded-md border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-0.5 text-[10px]">
            {(['Bludgeoning', ...ASCENDANT_DRAGON_ELEMENTS] as const).map((el) => (
              <button
                key={el}
                type="button"
                disabled={readOnly}
                onClick={() => patch({ ascendantDragonElement: el })}
                className={`rounded px-2 py-0.5 font-medium transition ${
                  meta.ascendantDragonMonk!.element === el
                    ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                    : readOnly
                      ? 'cursor-default text-[var(--folio-ink-faint)]'
                      : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                }`}
              >
                {el === 'Bludgeoning' ? 'Base' : el}
              </button>
            ))}
          </div>
        </div>
      )}

      {meta.drunkenMaster && (
        <div className="flex flex-wrap items-center gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
            Drunken Technique
          </span>
          <span className="text-[11px] text-[var(--folio-ink-muted)]">
            Whenever you use Flurry of Blows, you gain the benefit of Disengage and +10 ft walking
            speed until end of turn.
          </span>
        </div>
      )}

      {meta.longDeathMonk && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Shield className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Touch of Death
            </span>
            <span className="text-[11px] text-[var(--folio-ink-muted)]">
              When you reduce a creature within 5 ft to 0 HP, gain{' '}
              <strong className="font-mono text-[var(--folio-ink)]">
                {meta.longDeathMonk.touchOfDeathTempHp} Temp HP
              </strong>{' '}
              (WIS + Monk Lv).
            </span>
          </div>
          {!readOnly && onApplyTempHp && (
            <button
              type="button"
              onClick={() => {
                const amt = meta.longDeathMonk!.touchOfDeathTempHp;
                const nextTemp = Math.max(sheet.tempHp, amt);
                onApplyTempHp(
                  nextTemp,
                  `Touch of Death: applied ${amt} Temp HP (Temp HP now ${nextTemp}).`
                );
              }}
              className="rounded bg-[var(--folio-ink)] px-2.5 py-1 text-[10px] font-semibold text-[var(--folio-paper)] hover:opacity-90"
            >
              Apply {meta.longDeathMonk.touchOfDeathTempHp} Temp HP
            </button>
          )}
        </div>
      )}

      {/* Ranger Subclass Trackers (Swarmkeeper, Winter Walker, Hollow Warden) */}
      {meta.swarmkeeper && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Gathered Swarm
            </span>
            <span className="text-[10px] text-[var(--folio-ink-muted)]">
              (STR DC {meta.swarmkeeper.saveDc} · once/turn on hit)
            </span>
          </div>
          <div className="inline-flex rounded-md border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-0.5 text-[10px]">
            {(
              [
                { id: 'damage', label: `+${meta.swarmkeeper.damageDice ?? '1d6'} Piercing` },
                { id: 'push', label: 'Push 15 ft' },
                { id: 'move', label: 'Move 5 ft' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={readOnly}
                onClick={() => patch({ swarmkeeperMode: opt.id })}
                className={`rounded px-2 py-0.5 font-medium transition ${
                  meta.swarmkeeper!.mode === opt.id
                    ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                    : readOnly
                      ? 'cursor-default text-[var(--folio-ink-faint)]'
                      : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {meta.winterWalker && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Winter Walker
            </span>
            <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--folio-ink)]">
              Polar Strikes +{meta.winterWalker.polarDice} Cold
            </span>
            <span className="text-[10px] text-[var(--folio-ink-muted)]">
              Hunter&apos;s Rime: {meta.winterWalker.huntersRimeFormula} Temp HP on Hunter&apos;s
              Mark
            </span>
          </div>
          {!readOnly && onApplyTempHp && (
            <button
              type="button"
              onClick={() => {
                const roll = Math.floor(Math.random() * 10) + 1;
                const total = roll + meta.winterWalker!.rangerLevel;
                const nextTemp = Math.max(sheet.tempHp, total);
                onApplyTempHp(
                  nextTemp,
                  `Hunter's Rime: rolled ${roll} + ${meta.winterWalker!.rangerLevel} = ${total} Temp HP (Temp HP now ${nextTemp}).`
                );
              }}
              className="inline-flex items-center gap-1 rounded bg-[var(--folio-ink)] px-2.5 py-1 text-[10px] font-semibold text-[var(--folio-paper)] hover:opacity-90"
            >
              <Dices className="h-3 w-3" />
              Roll {meta.winterWalker.huntersRimeFormula} Temp HP
            </button>
          )}
        </div>
      )}

      {meta.hollowWarden && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Shield className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Hollow Warden
            </span>
            <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--folio-ink)]">
              Wrath of the Wild: +{meta.hollowWarden.acBonus} AC · 10 ft Frighten Aura
            </span>
            {meta.hollowWarden.hasHungeringMight && (
              <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--folio-ink)]">
                Hungering Might: +{meta.hollowWarden.wisMod} CON Saves · Bloodied 1d10+
                {meta.hollowWarden.wisMod} heal
              </span>
            )}
          </div>
        </div>
      )}

      {/* Rogue Subclass Trackers (Thief, Scout, Phantom, Mastermind, Scion of the Three) */}
      {(meta.thiefRogue || meta.scoutRogue || meta.mastermindRogue) && (
        <div className="space-y-1.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          {meta.thiefRogue && (
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Fast Hands &amp; Second-Story Work
              </span>
              <span className="text-[11px] text-[var(--folio-ink-muted)]">
                Cunning Action: Sleight of Hand / Use an Object · Climb Speed = Walk · +
                {meta.thiefRogue.jumpBonusFt} ft running jump
              </span>
            </div>
          )}
          {meta.scoutRogue && (
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Skirmisher
              </span>
              <span className="text-[11px] text-[var(--folio-ink-muted)]">
                Reaction: move up to half your speed without provoking Opportunity Attacks when an
                enemy ends its turn within 5 ft
              </span>
            </div>
          )}
          {meta.mastermindRogue && (
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Master of Tactics
              </span>
              <span className="text-[11px] text-[var(--folio-ink-muted)]">
                Use the Help action as a Bonus Action to aid an ally attacking a target within 30 ft
              </span>
            </div>
          )}
        </div>
      )}

      {meta.phantomRogue && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Whispers of the Dead
            </span>
            {readOnly ? (
              <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2 py-0.5 font-mono text-[10px] capitalize text-[var(--folio-ink)]">
                {SKILLS.find((s) => s.key === meta.phantomRogue!.floatingProficiency)?.label ??
                  meta.phantomRogue.floatingProficiency}
              </span>
            ) : (
              <select
                aria-label="Whispers of the Dead floating proficiency"
                value={meta.phantomRogue.floatingProficiency}
                onChange={(e) => patch({ phantomWhisperProficiency: e.target.value })}
                className="rounded border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-2 py-0.5 text-[11px] text-[var(--folio-ink)] outline-none focus:border-[var(--folio-rule-strong)]"
              >
                <optgroup label="Skills">
                  {SKILLS.map((sk) => (
                    <option key={sk.key} value={sk.key}>
                      {sk.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Tools">
                  {[
                    "Alchemist's Supplies",
                    "Calligrapher's Supplies",
                    'Disguise Kit',
                    'Forgery Kit',
                    'Herbalism Kit',
                    "Navigator's Tools",
                    "Poisoner's Kit",
                    "Smith's Tools",
                    "Thieves' Tools",
                    "Tinker's Tools",
                  ].map((tool) => (
                    <option key={tool} value={tool}>
                      {tool}
                    </option>
                  ))}
                </optgroup>
              </select>
            )}
          </div>
          <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2 py-0.5 font-mono text-[10px] text-[var(--folio-ink)]">
            Wails from the Grave: {meta.phantomRogue.wailsDice} Necrotic
          </span>
        </div>
      )}

      {meta.scionRogue && (
        <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Dread Allegiance (Dead Three)
              </span>
              <span className="text-[10px] text-[var(--folio-ink-muted)]">
                {meta.scionRogue.resistance} Resistance · {meta.scionRogue.cantrip}
              </span>
            </div>
            <div className="inline-flex rounded-md border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-0.5 text-[10px]">
              {(Object.keys(SCION_DREAD_ALLEGIANCES) as ScionAllegianceKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  disabled={readOnly}
                  onClick={() => patch({ scionAllegiance: key })}
                  className={`rounded px-2 py-0.5 font-medium transition ${
                    meta.scionRogue!.allegiance === key
                      ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                      : readOnly
                        ? 'cursor-default text-[var(--folio-ink-faint)]'
                        : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                  }`}
                >
                  {SCION_DREAD_ALLEGIANCES[key].label}
                </button>
              ))}
            </div>
          </div>
          {(meta.scionRogue.hasStrikeFear || meta.scionRogue.hasMurderousIntent) && (
            <div className="mt-1.5 flex flex-wrap gap-1.5 text-[10px] text-[var(--folio-ink-muted)]">
              {meta.scionRogue.hasStrikeFear && (
                <span className="rounded border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5">
                  Strike Fear (1d6 Cunning Strike: Frightened)
                </span>
              )}
              {meta.scionRogue.hasMurderousIntent && (
                <span className="rounded border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5">
                  Murderous Intent (Sneak Attack 1s &amp; 2s count as 3)
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Druid: Circle of the Moon Wild Shape (Combat) Tracker */}
      {meta.moonDruid && (
        <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <PawPrint className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Wild Shape (Combat)
              </span>
              <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--folio-ink)]">
                Max CR {meta.moonDruid.maxCr}
              </span>
              {meta.moonDruid.is2024 && (
                <span className="rounded border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--folio-ink-muted)]">
                  Circle Forms AC {meta.moonDruid.circleFormsAc} (13 + WIS)
                </span>
              )}
            </div>

            {meta.moonDruid.is2024 && !readOnly && onApplyTempHp && (
              <button
                type="button"
                onClick={() => {
                  const granted = meta.moonDruid!.moonlightTempHp;
                  const nextTemp = Math.max(sheet.tempHp, granted);
                  onApplyTempHp(
                    nextTemp,
                    `Circle of the Moon Wild Shape: applied ${granted} Moonlight Temp HP (Temp HP now ${nextTemp}).`
                  );
                }}
                className="inline-flex items-center gap-1 rounded bg-[var(--folio-ink)] px-2.5 py-1 text-[10px] font-semibold text-[var(--folio-paper)] transition hover:opacity-90"
              >
                Apply {meta.moonDruid.moonlightTempHp} Temp HP (3 × Lv)
              </button>
            )}
          </div>

          {!meta.moonDruid.is2024 && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--folio-rule)] pt-2">
              <div className="flex flex-wrap items-center gap-2">
                {readOnly ? (
                  <span className="font-medium text-[var(--folio-ink)]">{meta.moonDruid.beastFormName}</span>
                ) : (
                  <input
                    type="text"
                    value={meta.moonDruid.beastFormName}
                    onChange={(e) => patch({ moonBeastFormName: e.target.value })}
                    aria-label="Beast Form Name"
                    className="w-32 rounded border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-2 py-0.5 text-xs text-[var(--folio-ink)] outline-none focus:border-[var(--folio-rule-strong)]"
                  />
                )}
                <span className="text-[11px] text-[var(--folio-ink-muted)]">Beast HP:</span>
                <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--folio-ink)] tabular-nums">
                  {meta.moonDruid.beastHpCurrent} / {meta.moonDruid.beastHpMax}
                </span>
                {!readOnly && (
                  <label className="flex items-center gap-1 text-[10px] text-[var(--folio-ink-muted)]">
                    <span>Max</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label="Beast Max HP"
                      value={beastMaxDraft !== null ? beastMaxDraft : String(meta.moonDruid.beastHpMax)}
                      onFocus={() => setBeastMaxDraft(String(meta.moonDruid!.beastHpMax))}
                      onChange={(e) => setBeastMaxDraft(e.target.value)}
                      onBlur={() => {
                        const raw = beastMaxDraft;
                        setBeastMaxDraft(null);
                        if (raw === null) return;
                        const trimmed = raw.trim();
                        if (trimmed === '') return;
                        const parsed = Number(trimmed);
                        if (!Number.isFinite(parsed)) return;
                        const nextMax = Math.max(1, Math.floor(parsed));
                        patch({
                          moonBeastHpMax: nextMax,
                          moonBeastHpCurrent: Math.min(meta.moonDruid!.beastHpCurrent, nextMax),
                        });
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.currentTarget.blur();
                        } else if (e.key === 'Escape') {
                          setBeastMaxDraft(null);
                          e.currentTarget.blur();
                        }
                      }}
                      className="w-12 rounded border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1 py-0.5 text-center font-mono text-[11px] text-[var(--folio-ink)] outline-none focus:border-[var(--folio-rule-strong)]"
                    />
                  </label>
                )}
              </div>

              {!readOnly && (() => {
                const parsedBeastDelta = Math.max(0, Math.floor(Number(beastDelta) || 0));
                return (
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={1}
                    value={beastDelta}
                    onChange={(e) => setBeastDelta(e.target.value)}
                    aria-label="Beast HP delta"
                    className="w-12 rounded border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1 py-0.5 text-center font-mono text-xs text-[var(--folio-ink)] outline-none"
                  />
                  <button
                    type="button"
                    disabled={parsedBeastDelta <= 0 || meta.moonDruid.beastHpCurrent <= 0}
                    onClick={() => {
                      if (parsedBeastDelta <= 0) return;
                      patch({
                        moonBeastHpCurrent: Math.max(
                          0,
                          meta.moonDruid!.beastHpCurrent - parsedBeastDelta
                        ),
                      });
                    }}
                    className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2 py-0.5 text-[10px] text-[var(--folio-ink)] hover:border-[var(--folio-rule-strong)] disabled:opacity-40"
                  >
                    Dmg
                  </button>
                  <button
                    type="button"
                    disabled={
                      parsedBeastDelta <= 0 ||
                      meta.moonDruid.beastHpCurrent >= meta.moonDruid.beastHpMax
                    }
                    onClick={() => {
                      if (parsedBeastDelta <= 0) return;
                      patch({
                        moonBeastHpCurrent: Math.min(
                          meta.moonDruid!.beastHpMax,
                          meta.moonDruid!.beastHpCurrent + parsedBeastDelta
                        ),
                      });
                    }}
                    className="rounded bg-[var(--folio-ink)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-paper)] hover:opacity-90 disabled:opacity-40"
                  >
                    Heal
                  </button>
                  <button
                    type="button"
                    disabled={meta.moonDruid.beastHpCurrent >= meta.moonDruid.beastHpMax}
                    onClick={() => patch({ moonBeastHpCurrent: meta.moonDruid!.beastHpMax })}
                    className="rounded border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 text-[10px] text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)] disabled:opacity-40"
                  >
                    Full
                  </button>
                </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* Druid: Circle of Stars — Starry Form Toggle */}
      {meta.starsDruid && (
        <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Star className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Starry Form
              </span>
              <span className="font-mono text-[10px] text-[var(--folio-ink-muted)]">
                (1 Wild Shape · 10 min)
              </span>
            </div>

            <div className="inline-flex rounded-md border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-0.5 text-[10px]">
              {(
                [
                  { id: null, label: 'Off' },
                  { id: 'archer', label: 'Archer' },
                  { id: 'chalice', label: 'Chalice' },
                  { id: 'dragon', label: 'Dragon' },
                ] as const
              ).map((opt) => {
                const active = meta.starsDruid!.activeForm === opt.id;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    disabled={readOnly}
                    onClick={() => patch({ starryForm: opt.id })}
                    className={`rounded px-2 py-0.5 font-medium transition ${
                      active
                        ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                        : readOnly
                          ? 'cursor-default text-[var(--folio-ink-faint)]'
                          : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {meta.starsDruid.activeForm && (
            <p className="mt-2 rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2.5 py-1.5 text-[11px] text-[var(--folio-ink-muted)]">
              {meta.starsDruid.activeForm === 'archer' &&
                `Archer: Bonus Action ranged spell attack (60 ft) dealing ${meta.starsDruid.dieLabel} ${formatSigned(meta.starsDruid.wisMod)} Radiant damage (added to Attacks & Actions).`}
              {meta.starsDruid.activeForm === 'chalice' &&
                `Chalice: Whenever you cast a healing spell with a slot, restore an extra ${meta.starsDruid.dieLabel} ${formatSigned(meta.starsDruid.wisMod)} HP to yourself or a creature within 30 ft.`}
              {meta.starsDruid.activeForm === 'dragon' &&
                'Dragon: Treat any d20 roll of 9 or lower as a 10 on Concentration saving throws, INT checks, and WIS checks.'}
            </p>
          )}
        </div>
      )}

      {/* Companion Statblock Cards (supports multiple companions on multiclass characters) */}
      {activeCompanions.map((comp) => {
        const isOpen = !collapsedCompanions[comp.id];
        const deltaStr = companionDeltas[comp.id] ?? '5';
        const setCompHp = (nextHp: number | null) => {
          patch({
            companionHpById: {
              ...(sheet.state.subclassTrackers?.companionHpById ?? {}),
              [comp.id]: nextHp,
            },
          });
        };
        return (
          <div
            key={comp.id}
            className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3.5 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  setCollapsedCompanions((prev) => ({ ...prev, [comp.id]: !prev[comp.id] }))
                }
                className="flex items-center gap-1.5 text-left"
              >
                {isOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
                )}
                {comp.kind === 'wildfire-spirit' ? (
                  <Flame className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
                ) : (
                  <PawPrint className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
                )}
                <span className="font-semibold text-[var(--folio-ink)]">{comp.name}</span>
                <span className="text-[10px] text-[var(--folio-ink-muted)]">· {comp.subtitle}</span>
              </button>

              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
                <span className="rounded border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 text-[var(--folio-ink-muted)]">
                  AC {comp.ac}
                </span>
                {comp.kind === 'manifest-mind' ? (
                  <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2 py-0.5 font-semibold text-[var(--folio-ink)]">
                    Intangible
                  </span>
                ) : (
                  <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2 py-0.5 font-semibold text-[var(--folio-ink)]">
                    HP {comp.currentHp} / {comp.maxHp}
                  </span>
                )}
              </div>
            </div>

            {isOpen && (
              <div className="mt-2.5 space-y-2 border-t border-[var(--folio-rule)] pt-2.5">
                {/* Variant Selector for Beast Master (Land/Sky/Sea) */}
                {!readOnly && comp.variantKind === 'beast-master' && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] text-[var(--folio-ink-muted)]">Primal Form:</span>
                    {(['land', 'sky', 'sea'] as const).map((form) => (
                      <button
                        key={form}
                        type="button"
                        onClick={() =>
                          patch({
                            beastMasterForm: form,
                            companionHp: null,
                            companionHpById: {
                              ...(sheet.state.subclassTrackers?.companionHpById ?? {}),
                              [`primal-companion-${form}`]: null,
                            },
                          })
                        }
                        className={`rounded border px-2 py-0.5 text-[10px] capitalize transition ${
                          comp.activeVariant === form
                            ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] font-medium text-[var(--folio-paper)]'
                            : 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                        }`}
                      >
                        {form}
                      </button>
                    ))}
                  </div>
                )}

                {!readOnly && comp.variantKind === 'artillerist-cannon' && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] text-[var(--folio-ink-muted)]">Cannon Mode:</span>
                      {(
                        [
                          { id: 'flamethrower', label: 'Flamethrower' },
                          { id: 'force-ballista', label: 'Force Ballista' },
                          { id: 'protector', label: 'Protector' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => patch({ artilleristCannonMode: m.id })}
                          className={`rounded border px-2 py-0.5 text-[10px] transition ${
                            comp.activeVariant === m.id
                              ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] font-medium text-[var(--folio-paper)]'
                              : 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    {comp.tempHpAction && onApplyTempHp && (
                      <button
                        type="button"
                        onClick={() => {
                          const action = comp.tempHpAction!;
                          const count = action.dieCount ?? 1;
                          const rolls = Array.from(
                            { length: count },
                            () => Math.floor(Math.random() * action.dieFaces) + 1
                          );
                          const rollSum = rolls.reduce((s, r) => s + r, 0);
                          const total = rollSum + action.flatBonus;
                          const nextTemp = Math.max(sheet.tempHp, total);
                          const rollExpr = count > 1 ? `(${rolls.join('+')})` : String(rollSum);
                          onApplyTempHp(
                            nextTemp,
                            `Protector Cannon: rolled ${rollExpr} + ${action.flatBonus} = ${total} Temp HP (Temp HP now ${nextTemp}).`
                          );
                        }}
                        className="inline-flex items-center gap-1 rounded bg-[var(--folio-ink)] px-2 py-0.5 text-[10px] font-semibold text-[var(--folio-paper)] hover:opacity-90"
                      >
                        <Dices className="h-3 w-3" />
                        Roll {comp.tempHpAction.label}
                      </button>
                    )}
                  </div>
                )}

                {!readOnly && comp.variantKind === 'drakewarden' && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] text-[var(--folio-ink-muted)]">Draconic Essence:</span>
                    {DRAKE_ESSENCE_TYPES.map((ess) => (
                      <button
                        key={ess}
                        type="button"
                        onClick={() => patch({ drakeEssence: ess })}
                        className={`rounded border px-2 py-0.5 text-[10px] transition ${
                          comp.activeVariant === ess
                            ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] font-medium text-[var(--folio-paper)]'
                            : 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                        }`}
                      >
                        {ess}
                      </button>
                    ))}
                  </div>
                )}

                {!readOnly && comp.variantKind === 'vestige-type' && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] text-[var(--folio-ink-muted)]">Vestige Form:</span>
                    {(Object.keys(VESTIGE_COMPANION_TYPES) as VestigeCompanionType[]).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => patch({ vestigeType: t })}
                        className={`rounded border px-2 py-0.5 text-[10px] transition ${
                          comp.activeVariant === t
                            ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] font-medium text-[var(--folio-paper)]'
                            : 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                        }`}
                      >
                        {VESTIGE_COMPANION_TYPES[t].label} ({VESTIGE_COMPANION_TYPES[t].damageType})
                      </button>
                    ))}
                  </div>
                )}

                {/* Statblock Row */}
                <div className="grid grid-cols-1 gap-2 rounded-lg border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-2.5 sm:grid-cols-2">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-[var(--folio-ink-muted)]">Speed</div>
                    <div className="font-mono text-[11px] text-[var(--folio-ink)]">{comp.speed}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-[var(--folio-ink-muted)]">
                      {comp.attackName}
                    </div>
                    <div className="font-mono text-[11px] text-[var(--folio-ink)]">
                      {formatSigned(comp.attackBonus)} to hit · {comp.attackDamage}
                    </div>
                  </div>
                  {comp.specialTitle && (
                    <div className="sm:col-span-2 border-t border-[var(--folio-rule)] pt-1.5 text-[11px] text-[var(--folio-ink-muted)]">
                      <strong className="font-medium text-[var(--folio-ink)]">{comp.specialTitle}:</strong>{' '}
                      {comp.specialSummary}
                    </div>
                  )}
                </div>

                {/* Inline Companion HP Tracker */}
                {!readOnly && comp.kind !== 'manifest-mind' && (() => {
                  const parsedCompDelta = Math.max(0, Math.floor(Number(deltaStr) || 0));
                  return (
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    <input
                      type="number"
                      min={1}
                      value={deltaStr}
                      onChange={(e) =>
                        setCompanionDeltas((prev) => ({ ...prev, [comp.id]: e.target.value }))
                      }
                      aria-label={`${comp.name} HP amount`}
                      className="w-12 rounded border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 text-center font-mono text-xs text-[var(--folio-ink)] outline-none focus:border-[var(--folio-rule-strong)]"
                    />
                    <button
                      type="button"
                      disabled={parsedCompDelta <= 0 || comp.currentHp <= 0}
                      onClick={() => {
                        if (parsedCompDelta <= 0) return;
                        setCompHp(Math.max(0, comp.currentHp - parsedCompDelta));
                      }}
                      className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink)] hover:border-[var(--folio-rule-strong)] disabled:opacity-40"
                    >
                      Damage
                    </button>
                    <button
                      type="button"
                      disabled={parsedCompDelta <= 0 || comp.currentHp >= comp.maxHp}
                      onClick={() => {
                        if (parsedCompDelta <= 0) return;
                        setCompHp(Math.min(comp.maxHp, comp.currentHp + parsedCompDelta));
                      }}
                      className="rounded bg-[var(--folio-ink)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-paper)] hover:opacity-90 disabled:opacity-40"
                    >
                      Heal
                    </button>
                    <button
                      type="button"
                      disabled={comp.currentHp >= comp.maxHp}
                      onClick={() => setCompHp(comp.maxHp)}
                      className="inline-flex items-center gap-0.5 rounded border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 text-[10px] text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)] disabled:opacity-40"
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      Full
                    </button>
                  </div>
                  );
                })()}
              </div>
            )}
          </div>
        );
      })}

      {/* Sorcerer: Wild Magic Tides of Chaos Quick Surge Reset */}
      {meta.sorcererWildMagic && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Tides of Chaos
            </span>
            <span
              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                meta.sorcererWildMagic.tidesOfChaosExpended
                  ? 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink-muted)]'
                  : 'border-[var(--folio-ink)] bg-[var(--folio-ink)] font-semibold text-[var(--folio-paper)]'
              }`}
            >
              {meta.sorcererWildMagic.tidesOfChaosExpended ? 'Expended' : 'Available'}
            </span>
            <span className="text-[10px] text-[var(--folio-ink-muted)]">
              Gain Adv. on 1 d20 test · recharges on Wild Magic Surge or Long Rest
            </span>
          </div>

          {!readOnly &&
            meta.sorcererWildMagic.tidesOfChaosExpended &&
            onResetResource && (
              <button
                type="button"
                onClick={() =>
                  onResetResource(
                    'sorcerer-tides-of-chaos',
                    'Wild Magic Surge triggered — Tides of Chaos recharged!'
                  )
                }
                className="inline-flex items-center gap-1 rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-ink)] hover:text-[var(--folio-ink)]"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                Reset on Surge
              </button>
            )}
        </div>
      )}

      {/* Wizard: School of Divination Portent Dice Tracker */}
      {meta.portent && (
        <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Dices className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Portent Dice ({meta.portent.slotCount})
              </span>
              <span className="text-[10px] text-[var(--folio-ink-muted)]">
                Replace any visible d20 roll before the roll · Resets on Long Rest
              </span>
            </div>

            {!readOnly && (
              <button
                type="button"
                onClick={() => {
                  const rolled: PortentDieEntry[] = Array.from(
                    { length: meta.portent!.slotCount },
                    () => ({
                      roll: Math.floor(Math.random() * 20) + 1,
                      used: false,
                    })
                  );
                  patch({ portentDice: rolled });
                }}
                className="inline-flex items-center gap-1 rounded bg-[var(--folio-ink)] px-2.5 py-1 text-[10px] font-semibold text-[var(--folio-paper)] transition hover:opacity-90"
              >
                <Dices className="h-3 w-3" />
                Roll Portent
              </button>
            )}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {meta.portent.dice.map((die, idx) => (
              <div
                key={`portent-${idx}`}
                className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 ${
                  die.used
                    ? 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] opacity-55'
                    : 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)]'
                }`}
              >
                <span className="text-[10px] uppercase text-[var(--folio-ink-muted)]">Die {idx + 1}</span>
                {readOnly ? (
                  <span
                    className={`min-w-[24px] text-center font-mono text-sm font-semibold tabular-nums ${
                      die.used ? 'text-[var(--folio-ink-muted)] line-through' : 'text-[var(--folio-ink)]'
                    }`}
                  >
                    {die.roll ?? '—'}
                  </span>
                ) : (
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={die.roll ?? ''}
                    placeholder="—"
                    aria-label={`Portent die ${idx + 1}`}
                    onChange={(e) => {
                      const val = e.target.value
                        ? Math.max(1, Math.min(20, Math.floor(Number(e.target.value))))
                        : null;
                      const next = meta.portent!.dice.map((d, i) =>
                        i === idx ? { ...d, roll: val } : d
                      );
                      patch({ portentDice: next });
                    }}
                    className={`w-11 rounded border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1 py-0.5 text-center font-mono text-sm font-semibold tabular-nums outline-none focus:border-[var(--folio-rule-strong)] ${
                      die.used ? 'text-[var(--folio-ink-muted)] line-through' : 'text-[var(--folio-ink)]'
                    }`}
                  />
                )}

                {readOnly ? (
                  die.used ? (
                    <span className="font-mono text-[9px] uppercase text-[var(--folio-ink-muted)]">Used</span>
                  ) : null
                ) : (
                  <button
                    type="button"
                    disabled={die.roll === null}
                    onClick={() => {
                      const next = meta.portent!.dice.map((d, i) =>
                        i === idx ? { ...d, used: !d.used } : d
                      );
                      patch({ portentDice: next });
                    }}
                    className={`rounded border px-2 py-0.5 text-[10px] font-medium transition disabled:opacity-35 ${
                      die.used
                        ? 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)]'
                        : 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)] hover:opacity-90'
                    }`}
                  >
                    {die.used ? 'Used' : 'Use'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Wizard: War Magic Arcane Deflection Reaction Badge */}
      {meta.arcaneDeflection && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Shield className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Arcane Deflection
            </span>
            <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--folio-ink)]">
              Reaction: +2 AC / +4 Save
            </span>
            <span className="text-[10px] text-[var(--folio-ink-muted)]">
              Cantrips only until end of next turn
            </span>
          </div>
        </div>
      )}

      {/* Sorcerer Subclass Trackers (Divine Soul, Lunar Sorcery, Storm, Spellfire) */}
      {meta.divineSoul && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Divine Magic Affinity
            </span>
            <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--folio-ink)]">
              {meta.divineSoul.bonusSpellName}
            </span>
          </div>
          <div className="inline-flex flex-wrap rounded-md border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-0.5 text-[10px]">
            {(Object.keys(DIVINE_SOUL_AFFINITIES) as DivineSoulAffinityKey[]).map((key) => (
              <button
                key={key}
                type="button"
                disabled={readOnly}
                onClick={() => patch({ divineSoulAffinity: key })}
                className={`rounded px-2 py-0.5 font-medium transition ${
                  meta.divineSoul!.affinity === key
                    ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                    : readOnly
                      ? 'cursor-default text-[var(--folio-ink-faint)]'
                      : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                }`}
              >
                {DIVINE_SOUL_AFFINITIES[key].label}
              </button>
            ))}
          </div>
        </div>
      )}

      {meta.lunarSorcery && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Moon className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Lunar Phase
            </span>
            <span className="text-[10px] text-[var(--folio-ink-muted)]">
              {meta.lunarSorcery.schools} · Free 1st-lv phase cast
            </span>
          </div>
          <div className="inline-flex flex-wrap rounded-md border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-0.5 text-[10px]">
            {(Object.keys(LUNAR_PHASES) as LunarPhaseKey[]).map((key) => (
              <button
                key={key}
                type="button"
                disabled={readOnly}
                onClick={() => patch({ lunarPhase: key })}
                className={`rounded px-2 py-0.5 font-medium transition ${
                  meta.lunarSorcery!.phase === key
                    ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                    : readOnly
                      ? 'cursor-default text-[var(--folio-ink-faint)]'
                      : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                }`}
              >
                {LUNAR_PHASES[key].label}
              </button>
            ))}
          </div>
        </div>
      )}

      {meta.stormSorcery && (
        <div className="flex flex-wrap items-center gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <Zap className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
            Tempestuous Magic
          </span>
          <span className="text-[11px] text-[var(--folio-ink-muted)]">
            BA before or after a leveled spell: fly 10 ft without provoking Opportunity Attacks.
            {meta.stormSorcery.hasHeartOfTheStorm
              ? ` Heart of the Storm: +${meta.stormSorcery.heartDamage} Lightning/Thunder AoE (10 ft) on Lightning/Thunder spell.`
              : ''}
          </span>
        </div>
      )}

      {meta.spellfireSorcery && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Flame className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Spellfire Burst
            </span>
            <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--folio-ink)]">
              Radiant Fire: {meta.spellfireSorcery.radiantFireDice} Fire/Radiant
            </span>
            {meta.spellfireSorcery.hasAbsorbSpells && (
              <span className="rounded border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 text-[10px] text-[var(--folio-ink-muted)]">
                Absorb Spells (Counterspell → +1d4 SP)
              </span>
            )}
          </div>
          {!readOnly && onApplyTempHp && (
            <button
              type="button"
              onClick={() => {
                const roll = Math.floor(Math.random() * 4) + 1;
                const total = roll + meta.spellfireSorcery!.bolsteringFlatBonus;
                const nextTemp = Math.max(sheet.tempHp, total);
                onApplyTempHp(
                  nextTemp,
                  `Bolstering Flames: rolled ${roll} + ${meta.spellfireSorcery!.bolsteringFlatBonus} = ${total} Temp HP (Temp HP now ${nextTemp}).`
                );
              }}
              className="inline-flex items-center gap-1 rounded bg-[var(--folio-ink)] px-2.5 py-1 text-[10px] font-semibold text-[var(--folio-paper)] hover:opacity-90"
            >
              <Dices className="h-3 w-3" />
              Bolstering {meta.spellfireSorcery.bolsteringFormula} Temp HP
            </button>
          )}
        </div>
      )}

      {/* Warlock Subclass Trackers (Hexblade, Fiend, Celestial, Genie, GOO, Undead, Undying) */}
      {meta.hexblade && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Swords className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Hexblade&apos;s Curse
            </span>
            <span className="text-[11px] text-[var(--folio-ink-muted)]">
              {meta.hexblade.curseActive
                ? `Active: Crit 19–20, +PB damage · Regain ${meta.hexblade.curseHealOnKill} HP when cursed target dies.`
                : `Toggle Hexblade's Curse buff to apply Crit 19–20 & +PB dmg · Heal ${meta.hexblade.curseHealOnKill} HP on kill.`}
            </span>
          </div>
        </div>
      )}

      {meta.fiendWarlock && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Flame className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Dark One&apos;s Blessing
            </span>
            <span className="text-[11px] text-[var(--folio-ink-muted)]">
              When a hostile creature drops to 0 HP, gain{' '}
              <strong className="font-mono text-[var(--folio-ink)]">
                {meta.fiendWarlock.darkOnesBlessingTempHp} Temp HP
              </strong>{' '}
              (CHA + Warlock Lv).
            </span>
          </div>
          {!readOnly && onApplyTempHp && (
            <button
              type="button"
              onClick={() => {
                const amt = meta.fiendWarlock!.darkOnesBlessingTempHp;
                const nextTemp = Math.max(sheet.tempHp, amt);
                onApplyTempHp(
                  nextTemp,
                  `Dark One's Blessing: applied ${amt} Temp HP (Temp HP now ${nextTemp}).`
                );
              }}
              className="rounded bg-[var(--folio-ink)] px-2.5 py-1 text-[10px] font-semibold text-[var(--folio-paper)] hover:opacity-90"
            >
              Apply {meta.fiendWarlock.darkOnesBlessingTempHp} Temp HP
            </button>
          )}
        </div>
      )}

      {meta.celestialWarlock && meta.celestialWarlock.radiantSoulBonus && (
        <div className="flex flex-wrap items-center gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
            Radiant Soul
          </span>
          <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--folio-ink)]">
            +{meta.celestialWarlock.radiantSoulBonus} Radiant / Fire Spell Damage
          </span>
          <span className="text-[11px] text-[var(--folio-ink-muted)]">
            Applied automatically on Radiant &amp; Fire spells in Spellcasting.
          </span>
        </div>
      )}

      {meta.genieWarlock && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Genie Patron
            </span>
            <span className="rounded border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--folio-ink)]">
              Wrath +{meta.genieWarlock.wrathBonus} {meta.genieWarlock.damageType}
            </span>
          </div>
          <div className="inline-flex flex-wrap rounded-md border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-0.5 text-[10px]">
            {(Object.keys(GENIE_KINDS) as GenieKindKey[]).map((key) => (
              <button
                key={key}
                type="button"
                disabled={readOnly}
                onClick={() => patch({ genieKind: key })}
                className={`rounded px-2 py-0.5 font-medium transition ${
                  meta.genieWarlock!.kind === key
                    ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                    : readOnly
                      ? 'cursor-default text-[var(--folio-ink-faint)]'
                      : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                }`}
              >
                {GENIE_KINDS[key].label}
              </button>
            ))}
          </div>
        </div>
      )}

      {meta.gooWarlock && (
        <div className="flex flex-wrap items-center gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
            Awakened Mind
          </span>
          <span className="text-[11px] text-[var(--folio-ink-muted)]">
            Telepathy 30 ft.
            {meta.gooWarlock.is2024
              ? ' Psychic Spells: convert Warlock spell damage to Psychic & cast Enchantment/Illusion without V/S components.'
              : ' Communicate telepathically with any creature you can see within 30 ft.'}
          </span>
        </div>
      )}

      {meta.undeadWarlock && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Shield className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Form of Dread
            </span>
            <span className="text-[11px] text-[var(--folio-ink-muted)]">
              {meta.undeadWarlock.formActive
                ? 'Active: Immune to Frightened · 1/turn Frighten on hit (WIS save).'
                : 'Toggle Form of Dread buff when transforming · Frighten 1/turn + Frightened immunity.'}
            </span>
          </div>
          {!readOnly && onApplyTempHp && (
            <button
              type="button"
              onClick={() => {
                const roll = Math.floor(Math.random() * 10) + 1;
                const total = roll + meta.undeadWarlock!.warlockLevel;
                const nextTemp = Math.max(sheet.tempHp, total);
                onApplyTempHp(
                  nextTemp,
                  `Form of Dread: rolled ${roll} + ${meta.undeadWarlock!.warlockLevel} = ${total} Temp HP (Temp HP now ${nextTemp}).`
                );
              }}
              className="inline-flex items-center gap-1 rounded bg-[var(--folio-ink)] px-2.5 py-1 text-[10px] font-semibold text-[var(--folio-paper)] hover:opacity-90"
            >
              <Dices className="h-3 w-3" />
              Roll {meta.undeadWarlock.tempHpFormula} Temp HP
            </button>
          )}
        </div>
      )}

      {meta.undyingWarlock && (
        <div className="flex flex-wrap items-center gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <Shield className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
            Among the Dead
          </span>
          <span className="text-[11px] text-[var(--folio-ink-muted)]">
            Advantage on saves vs Disease · Undead must succeed on a WIS save to target you with an
            attack or harmful spell.
          </span>
        </div>
      )}

      {meta.pyromancerSorcery && (
        <div className="flex flex-wrap items-center gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <Flame className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
            Pyromancer
          </span>
          <span className="text-[11px] text-[var(--folio-ink-muted)]">
            Heart of Fire: +{meta.pyromancerSorcery.heartOfFireDamage} Fire AoE (10 ft) on leveled
            Fire spell
            {meta.pyromancerSorcery.hasFireInTheVeins
              ? ' · Spells ignore Fire Resistance'
              : ''}
            {meta.pyromancerSorcery.pyromancersFuryDamage
              ? ` · Pyromancer's Fury (Reaction: ${meta.pyromancerSorcery.pyromancersFuryDamage} Fire on melee hit)`
              : ''}
            {meta.pyromancerSorcery.hasFierySoul
              ? ' · Fiery Soul (Fire Immunity & treat enemy Fire Immunity as Resistance)'
              : ''}
          </span>
        </div>
      )}

      {meta.vestigeWarlock && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Vestige Domain
            </span>
            <span className="text-[10px] text-[var(--folio-ink-muted)]">
              {meta.vestigeWarlock.hasVestigePower
                ? `${meta.vestigeWarlock.damageType} Resistance within 30 ft of Vestige`
                : 'Domain spells always prepared'}
            </span>
          </div>
          <div className="inline-flex flex-wrap rounded-md border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-0.5 text-[10px]">
            {(Object.keys(VESTIGE_DOMAINS) as VestigeDomainKey[]).map((key) => (
              <button
                key={key}
                type="button"
                disabled={readOnly}
                onClick={() => patch({ vestigeDomain: key })}
                className={`rounded px-2 py-0.5 font-medium transition ${
                  meta.vestigeWarlock!.domain === key
                    ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                    : readOnly
                      ? 'cursor-default text-[var(--folio-ink-faint)]'
                      : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                }`}
              >
                {VESTIGE_DOMAINS[key].label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Wizard Subclass Trackers (Evocation, Scribes, Necromancy, Illusion, Enchantment, Transmutation, Graviturgy) */}
      {(meta.evocationWizard ||
        meta.scribesWizard ||
        meta.necromancyWizard ||
        meta.illusionWizard ||
        meta.enchantmentWizard) && (
        <div className="space-y-1.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          {meta.evocationWizard && (
            <div className="flex flex-wrap items-center gap-2">
              <Flame className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Evocation
              </span>
              <span className="text-[11px] text-[var(--folio-ink-muted)]">
                {[
                  meta.evocationWizard.hasSculptSpells
                    ? 'Sculpt Spells (protect 1 + spell lv allies)'
                    : null,
                  meta.evocationWizard.hasPotentCantrip
                    ? 'Potent Cantrip (half dmg on successful save)'
                    : null,
                  meta.evocationWizard.empoweredIntBonus
                    ? `Empowered Evocation (+${meta.evocationWizard.empoweredIntBonus} INT dmg)`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </div>
          )}
          {meta.scribesWizard && (
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Awakened Spellbook
              </span>
              <span className="text-[11px] text-[var(--folio-ink-muted)]">
                Swap a leveled Wizard spell&apos;s damage type to any damage type in another
                spellbook spell of the same level.
              </span>
            </div>
          )}
          {meta.necromancyWizard && (
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Necromancy
              </span>
              <span className="text-[11px] text-[var(--folio-ink-muted)]">
                Grim Harvest (heal 2× spell lv on kill; 3× for Necromancy)
                {meta.necromancyWizard.hasUndeadThralls
                  ? ` · Undead Thralls (+${meta.necromancyWizard.wizardLevel} HP & +${meta.necromancyWizard.pb} dmg)`
                  : ''}
              </span>
            </div>
          )}
          {meta.illusionWizard && (
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Illusion
              </span>
              <span className="text-[11px] text-[var(--folio-ink-muted)]">
                {meta.illusionWizard.is2024
                  ? 'Improved Illusions (no Verbal components & +60 ft range · BA Minor Illusion)'
                  : 'Improved Minor Illusion (both sound & image)'}
                {meta.illusionWizard.hasMalleable
                  ? ' · Malleable Illusions (Action: reshape ongoing illusion)'
                  : ''}
                {meta.illusionWizard.hasPhantasmalCreatures
                  ? ' · Phantasmal Creatures (free Summon Beast / Fey)'
                  : ''}
              </span>
            </div>
          )}
          {meta.enchantmentWizard && (
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Enchantment
              </span>
              <span className="text-[11px] text-[var(--folio-ink-muted)]">
                {meta.enchantmentWizard.is2024
                  ? 'Hypnotic Presence (Action, 10 ft: WIS save or Charmed & Incapacitated)'
                  : 'Hypnotic Gaze (Action, 5 ft: WIS save or Charmed & Incapacitated)'}
                {meta.enchantmentWizard.hasSplitEnchantment
                  ? ' · Split Enchantment (target 2nd creature)'
                  : ''}
                {meta.enchantmentWizard.hasInstinctiveCharm
                  ? ' · Instinctive Charm (Reaction, 30 ft: WIS save or redirect attack)'
                  : ''}
              </span>
            </div>
          )}
        </div>
      )}

      {meta.transmutationWizard?.hasStone && (
        <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                Transmuter&apos;s Stone
              </span>
              <span className="text-[10px] text-[var(--folio-ink-muted)]">
                Active effect wired into Speed, Saves, Senses &amp; Defenses
              </span>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            {TRANSMUTERS_STONE_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={readOnly}
                onClick={() => patch({ transmutersStone: m.id })}
                className={`rounded border px-2 py-0.5 text-[10px] font-medium transition ${
                  meta.transmutationWizard!.stoneMode === m.id
                    ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                    : readOnly
                      ? 'cursor-default border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink-faint)]'
                      : 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {meta.graviturgyWizard && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
              Adjust Density
            </span>
            <span className="text-[10px] text-[var(--folio-ink-muted)]">
              {meta.graviturgyWizard.adjustActive
                ? meta.graviturgyWizard.mode === 'halve'
                  ? 'Active: +10 ft Speed · Disadv. STR'
                  : 'Active: −10 ft Speed · Adv. STR'
                : 'Toggle Adjust Density buff to apply'}
              {meta.graviturgyWizard.hasGravityWell ? ' · Gravity Well (5 ft move on spell hit)' : ''}
            </span>
          </div>
          <div className="inline-flex rounded-md border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-0.5 text-[10px]">
            {(
              [
                { id: 'halve', label: 'Halve (+10 ft)' },
                { id: 'double', label: 'Double (Adv STR)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={readOnly}
                onClick={() => patch({ adjustDensityMode: opt.id })}
                className={`rounded px-2 py-0.5 font-medium transition ${
                  meta.graviturgyWizard!.mode === opt.id
                    ? 'bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                    : readOnly
                      ? 'cursor-default text-[var(--folio-ink-faint)]'
                      : 'text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
