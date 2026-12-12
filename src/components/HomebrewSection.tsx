import { memo, useState } from 'react';
import { ChevronDown, ChevronRight, Pencil, Plus, Sparkles, Trash2, Wrench, X } from 'lucide-react';
import type {
  CharacterHomebrew,
  HomebrewActionType,
  HomebrewFeature,
  HomebrewOverrides,
  HomebrewSpell,
} from '../types/character';
import { generateCharacterId } from '../data/defaultCharacter';

interface HomebrewSectionProps {
  homebrew?: CharacterHomebrew;
  onChangeHomebrew: (next: CharacterHomebrew | undefined) => void;
}

type HomebrewTab = 'overrides' | 'features' | 'spells';

const ACTION_TYPE_LABELS: Record<HomebrewActionType, string> = {
  passive: 'Passive',
  action: 'Action',
  bonus: 'Bonus Action',
  reaction: 'Reaction',
};

const NUMERIC_OVERRIDE_FIELDS: Array<{
  key: keyof Pick<
    HomebrewOverrides,
    | 'acOverride'
    | 'acBonus'
    | 'maxHpBonus'
    | 'speedBonus'
    | 'initiativeBonus'
    | 'allSavesBonus'
    | 'spellAttackBonus'
    | 'spellSaveDcBonus'
  >;
  label: string;
  placeholder: string;
  min: number;
  max: number;
  hint?: string;
}> = [
  { key: 'acOverride', label: 'AC Override', placeholder: 'e.g. 18', min: 1, max: 40, hint: 'Replaces computed AC' },
  { key: 'acBonus', label: 'AC Bonus', placeholder: 'e.g. +2', min: -30, max: 30 },
  { key: 'maxHpBonus', label: 'Max HP Bonus', placeholder: 'e.g. +10', min: -500, max: 500 },
  { key: 'speedBonus', label: 'Speed Bonus (ft)', placeholder: 'e.g. +10', min: -60, max: 120 },
  { key: 'initiativeBonus', label: 'Initiative Bonus', placeholder: 'e.g. +2', min: -30, max: 30 },
  { key: 'allSavesBonus', label: 'All Saves Bonus', placeholder: 'e.g. +1', min: -30, max: 30 },
  { key: 'spellAttackBonus', label: 'Spell Attack Bonus', placeholder: 'e.g. +1', min: -30, max: 30 },
  { key: 'spellSaveDcBonus', label: 'Spell Save DC Bonus', placeholder: 'e.g. +1', min: -30, max: 30 },
];

const TAG_OVERRIDE_FIELDS: Array<{
  key: keyof Pick<
    HomebrewOverrides,
    'customResistances' | 'customImmunities' | 'customLanguages' | 'customProficiencies'
  >;
  label: string;
  placeholder: string;
}> = [
  { key: 'customResistances', label: 'Custom Resistances', placeholder: 'e.g. Fire, Psychic...' },
  { key: 'customImmunities', label: 'Custom Immunities', placeholder: 'e.g. Poison, Cold...' },
  { key: 'customLanguages', label: 'Custom Languages', placeholder: 'e.g. Telepathy, Deep Speech...' },
  { key: 'customProficiencies', label: 'Custom Proficiencies', placeholder: 'e.g. Airships, Firearms...' },
];

function compactHomebrew(hb: CharacterHomebrew): CharacterHomebrew | undefined {
  const ov = hb.overrides;
  const cleanedOv: HomebrewOverrides = {};
  if (ov) {
    if (typeof ov.acOverride === 'number' && Number.isFinite(ov.acOverride)) {
      cleanedOv.acOverride = Math.max(1, Math.min(40, Math.floor(ov.acOverride)));
    }
    if (typeof ov.acBonus === 'number' && Number.isFinite(ov.acBonus) && ov.acBonus !== 0) {
      cleanedOv.acBonus = Math.max(-30, Math.min(30, Math.floor(ov.acBonus)));
    }
    if (typeof ov.maxHpBonus === 'number' && Number.isFinite(ov.maxHpBonus) && ov.maxHpBonus !== 0) {
      cleanedOv.maxHpBonus = Math.max(-500, Math.min(500, Math.floor(ov.maxHpBonus)));
    }
    if (typeof ov.speedBonus === 'number' && Number.isFinite(ov.speedBonus) && ov.speedBonus !== 0) {
      cleanedOv.speedBonus = Math.max(-60, Math.min(120, Math.floor(ov.speedBonus)));
    }
    if (
      typeof ov.initiativeBonus === 'number' &&
      Number.isFinite(ov.initiativeBonus) &&
      ov.initiativeBonus !== 0
    ) {
      cleanedOv.initiativeBonus = Math.max(-30, Math.min(30, Math.floor(ov.initiativeBonus)));
    }
    if (
      typeof ov.allSavesBonus === 'number' &&
      Number.isFinite(ov.allSavesBonus) &&
      ov.allSavesBonus !== 0
    ) {
      cleanedOv.allSavesBonus = Math.max(-30, Math.min(30, Math.floor(ov.allSavesBonus)));
    }
    if (
      typeof ov.spellAttackBonus === 'number' &&
      Number.isFinite(ov.spellAttackBonus) &&
      ov.spellAttackBonus !== 0
    ) {
      cleanedOv.spellAttackBonus = Math.max(-30, Math.min(30, Math.floor(ov.spellAttackBonus)));
    }
    if (
      typeof ov.spellSaveDcBonus === 'number' &&
      Number.isFinite(ov.spellSaveDcBonus) &&
      ov.spellSaveDcBonus !== 0
    ) {
      cleanedOv.spellSaveDcBonus = Math.max(-30, Math.min(30, Math.floor(ov.spellSaveDcBonus)));
    }
    if (ov.customResistances && ov.customResistances.length > 0) {
      cleanedOv.customResistances = ov.customResistances;
    }
    if (ov.customImmunities && ov.customImmunities.length > 0) {
      cleanedOv.customImmunities = ov.customImmunities;
    }
    if (ov.customLanguages && ov.customLanguages.length > 0) {
      cleanedOv.customLanguages = ov.customLanguages;
    }
    if (ov.customProficiencies && ov.customProficiencies.length > 0) {
      cleanedOv.customProficiencies = ov.customProficiencies;
    }
  }
  const hasOverrides = Object.keys(cleanedOv).length > 0;
  const features = hb.customFeatures && hb.customFeatures.length > 0 ? hb.customFeatures : undefined;
  const spells = hb.customSpells && hb.customSpells.length > 0 ? hb.customSpells : undefined;
  if (!hasOverrides && !features && !spells) return undefined;
  return {
    ...(hasOverrides ? { overrides: cleanedOv } : {}),
    ...(features ? { customFeatures: features } : {}),
    ...(spells ? { customSpells: spells } : {}),
  };
}

export const HomebrewSection = memo(function HomebrewSection({
  homebrew,
  onChangeHomebrew,
}: HomebrewSectionProps) {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<HomebrewTab>('overrides');
  const [tagDrafts, setTagDrafts] = useState<Record<string, string>>({});

  // Custom Feature form state
  const [featureFormOpen, setFeatureFormOpen] = useState(false);
  const [editingFeatureId, setEditingFeatureId] = useState<string | null>(null);
  const [featName, setFeatName] = useState('');
  const [featSource, setFeatSource] = useState('');
  const [featActionType, setFeatActionType] = useState<HomebrewActionType>('passive');
  const [featMaxUses, setFeatMaxUses] = useState('');
  const [featRecharge, setFeatRecharge] = useState<'short' | 'long'>('long');
  const [featDesc, setFeatDesc] = useState('');

  // Custom Spell form state
  const [spellFormOpen, setSpellFormOpen] = useState(false);
  const [editingSpellId, setEditingSpellId] = useState<string | null>(null);
  const [spellName, setSpellName] = useState('');
  const [spellLevel, setSpellLevel] = useState('1');
  const [spellSchool, setSpellSchool] = useState('');
  const [spellCastTime, setSpellCastTime] = useState('1 Action');
  const [spellRange, setSpellRange] = useState('60 feet');
  const [spellComponents, setSpellComponents] = useState('V, S');
  const [spellDuration, setSpellDuration] = useState('Instantaneous');
  const [spellConc, setSpellConc] = useState(false);
  const [spellRitual, setSpellRitual] = useState(false);
  const [spellAlwaysPrep, setSpellAlwaysPrep] = useState(true);
  const [spellDamage, setSpellDamage] = useState('');
  const [spellDesc, setSpellDesc] = useState('');

  const overrides = homebrew?.overrides ?? {};
  const customFeatures = homebrew?.customFeatures ?? [];
  const customSpells = homebrew?.customSpells ?? [];

  const activeOverrideCount =
    NUMERIC_OVERRIDE_FIELDS.filter(
      (f) => overrides[f.key] !== undefined && overrides[f.key] !== null
    ).length +
    TAG_OVERRIDE_FIELDS.reduce((sum, f) => sum + (overrides[f.key]?.length ?? 0), 0);

  const totalActiveCount = activeOverrideCount + customFeatures.length + customSpells.length;

  const updateOverrides = (patch: Partial<HomebrewOverrides>) => {
    const nextOverrides: HomebrewOverrides = { ...overrides, ...patch };
    onChangeHomebrew(compactHomebrew({ ...homebrew, overrides: nextOverrides }));
  };

  const handleAddTag = (
    key: 'customResistances' | 'customImmunities' | 'customLanguages' | 'customProficiencies'
  ) => {
    const raw = (tagDrafts[key] ?? '').trim();
    if (!raw) return;
    const existing = overrides[key] ?? [];
    if (existing.some((t) => t.toLowerCase() === raw.toLowerCase())) {
      setTagDrafts((prev) => ({ ...prev, [key]: '' }));
      return;
    }
    updateOverrides({ [key]: [...existing, raw.slice(0, 60)] });
    setTagDrafts((prev) => ({ ...prev, [key]: '' }));
  };

  const handleRemoveTag = (
    key: 'customResistances' | 'customImmunities' | 'customLanguages' | 'customProficiencies',
    tag: string
  ) => {
    const existing = overrides[key] ?? [];
    updateOverrides({ [key]: existing.filter((t) => t !== tag) });
  };

  const resetFeatureForm = () => {
    setEditingFeatureId(null);
    setFeatName('');
    setFeatSource('');
    setFeatActionType('passive');
    setFeatMaxUses('');
    setFeatRecharge('long');
    setFeatDesc('');
    setFeatureFormOpen(false);
  };

  const startEditFeature = (f: HomebrewFeature) => {
    setEditingFeatureId(f.id);
    setFeatName(f.name);
    setFeatSource(f.sourceLabel ?? '');
    setFeatActionType(f.actionType ?? 'passive');
    setFeatMaxUses(f.maxUses ? String(f.maxUses) : '');
    setFeatRecharge(f.recharge ?? 'long');
    setFeatDesc(f.description);
    setFeatureFormOpen(true);
  };

  const handleSaveFeature = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = featName.trim();
    if (!cleanName) return;
    const parsedMax = featMaxUses.trim() !== '' ? Math.floor(Number(featMaxUses)) : NaN;
    const validMax = Number.isFinite(parsedMax) && parsedMax >= 1 ? Math.min(99, parsedMax) : undefined;
    const entry: HomebrewFeature = {
      id: editingFeatureId ?? generateCharacterId(),
      name: cleanName.slice(0, 120),
      ...(featSource.trim() ? { sourceLabel: featSource.trim().slice(0, 60) } : {}),
      description: featDesc.trim().slice(0, 4000),
      actionType: featActionType,
      ...(validMax !== undefined ? { maxUses: validMax, recharge: featRecharge } : {}),
    };
    const nextList = editingFeatureId
      ? customFeatures.map((f) => (f.id === editingFeatureId ? entry : f))
      : [...customFeatures, entry];
    onChangeHomebrew(compactHomebrew({ ...homebrew, customFeatures: nextList }));
    resetFeatureForm();
  };

  const handleDeleteFeature = (id: string) => {
    if (editingFeatureId === id) resetFeatureForm();
    onChangeHomebrew(
      compactHomebrew({
        ...homebrew,
        customFeatures: customFeatures.filter((f) => f.id !== id),
      })
    );
  };

  const resetSpellForm = () => {
    setEditingSpellId(null);
    setSpellName('');
    setSpellLevel('1');
    setSpellSchool('');
    setSpellCastTime('1 Action');
    setSpellRange('60 feet');
    setSpellComponents('V, S');
    setSpellDuration('Instantaneous');
    setSpellConc(false);
    setSpellRitual(false);
    setSpellAlwaysPrep(true);
    setSpellDamage('');
    setSpellDesc('');
    setSpellFormOpen(false);
  };

  const startEditSpell = (s: HomebrewSpell) => {
    setEditingSpellId(s.id);
    setSpellName(s.name);
    setSpellLevel(String(s.level));
    setSpellSchool(s.school ?? '');
    setSpellCastTime(s.castingTime);
    setSpellRange(s.range);
    setSpellComponents(s.components);
    setSpellDuration(s.duration);
    setSpellConc(Boolean(s.concentration));
    setSpellRitual(Boolean(s.ritual));
    setSpellAlwaysPrep(Boolean(s.alwaysPrepared));
    setSpellDamage(s.damageOrEffect ?? '');
    setSpellDesc(s.description);
    setSpellFormOpen(true);
  };

  const handleSaveSpell = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = spellName.trim();
    if (!cleanName) return;
    const lv = Math.max(0, Math.min(9, Math.floor(Number(spellLevel) || 0)));
    const entry: HomebrewSpell = {
      id: editingSpellId ?? generateCharacterId(),
      name: cleanName.slice(0, 120),
      level: lv,
      ...(spellSchool.trim() ? { school: spellSchool.trim().slice(0, 40) } : {}),
      castingTime: spellCastTime.trim() || '1 Action',
      range: spellRange.trim() || 'Self',
      components: spellComponents.trim() || 'V, S',
      duration: spellDuration.trim() || 'Instantaneous',
      ...(spellConc ? { concentration: true } : {}),
      ...(spellRitual ? { ritual: true } : {}),
      description: spellDesc.trim().slice(0, 4000),
      ...(spellAlwaysPrep ? { alwaysPrepared: true } : {}),
      ...(spellDamage.trim() ? { damageOrEffect: spellDamage.trim().slice(0, 120) } : {}),
    };
    const nextList = editingSpellId
      ? customSpells.map((s) => (s.id === editingSpellId ? entry : s))
      : [...customSpells, entry];
    onChangeHomebrew(compactHomebrew({ ...homebrew, customSpells: nextList }));
    resetSpellForm();
  };

  const handleDeleteSpell = (id: string) => {
    if (editingSpellId === id) resetSpellForm();
    onChangeHomebrew(
      compactHomebrew({
        ...homebrew,
        customSpells: customSpells.filter((s) => s.id !== id),
      })
    );
  };

  return (
    <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Wrench className="h-3.5 w-3.5 text-zinc-400" />
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-400">
            Custom &amp; Homebrew
          </h2>
          {totalActiveCount > 0 && (
            <span className="rounded border border-zinc-600 bg-zinc-800 px-1.5 py-0.2 font-mono text-[9px] font-medium text-zinc-100 tabular-nums">
              {totalActiveCount} active
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 text-[10px] text-zinc-500">
          <span className="hidden sm:inline">Overrides, Features &amp; Spells</span>
          {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </div>
      </button>

      {open && (
        <div className="mt-3 space-y-3 border-t border-zinc-800/80 pt-3">
          {/* Sub-Tab Selector */}
          <div className="inline-flex flex-wrap rounded-md border border-zinc-800 bg-zinc-950 p-0.5 text-[11px]">
            {(
              [
                { id: 'overrides', label: 'Overrides', count: activeOverrideCount },
                { id: 'features', label: 'Features & Actions', count: customFeatures.length },
                { id: 'spells', label: 'Custom Spells', count: customSpells.length },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-medium transition ${
                  activeTab === tab.id
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count > 0 && (
                  <span
                    className={`font-mono text-[9px] tabular-nums ${
                      activeTab === tab.id ? 'text-zinc-700' : 'text-zinc-500'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Tab 1: Stat Overrides & Bonuses */}
          {activeTab === 'overrides' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {NUMERIC_OVERRIDE_FIELDS.map((field) => {
                  const val = overrides[field.key];
                  const hasVal = val !== undefined && val !== null;
                  return (
                    <div
                      key={field.key}
                      className="rounded-lg border border-zinc-800/80 bg-zinc-950/70 p-2"
                    >
                      <div className="mb-1 flex items-center justify-between gap-1">
                        <label
                          htmlFor={`hb-${field.key}`}
                          title={field.hint}
                          className="truncate text-[10px] font-medium text-zinc-400"
                        >
                          {field.label}
                        </label>
                        {hasVal && (
                          <button
                            type="button"
                            onClick={() => updateOverrides({ [field.key]: undefined })}
                            aria-label={`Clear ${field.label}`}
                            title={`Clear ${field.label}`}
                            className="text-zinc-500 hover:text-zinc-100"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                      <input
                        id={`hb-${field.key}`}
                        aria-label={field.label}
                        type="number"
                        min={field.min}
                        max={field.max}
                        value={hasVal ? String(val) : ''}
                        placeholder={field.placeholder}
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          if (raw === '') {
                            updateOverrides({ [field.key]: undefined });
                            return;
                          }
                          const parsed = Number(raw);
                          if (!Number.isFinite(parsed)) return;
                          const clamped = Math.max(
                            field.min,
                            Math.min(field.max, Math.floor(parsed))
                          );
                          updateOverrides({ [field.key]: clamped });
                        }}
                        className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 font-mono text-xs text-zinc-100 outline-none focus:border-zinc-500"
                      />
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {TAG_OVERRIDE_FIELDS.map((field) => {
                  const tags = overrides[field.key] ?? [];
                  return (
                    <div
                      key={field.key}
                      className="rounded-lg border border-zinc-800/80 bg-zinc-950/70 p-2.5"
                    >
                      <label
                        htmlFor={`hb-tag-${field.key}`}
                        className="mb-1.5 block text-[10px] font-medium text-zinc-400"
                      >
                        {field.label}
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          id={`hb-tag-${field.key}`}
                          aria-label={field.label}
                          type="text"
                          value={tagDrafts[field.key] ?? ''}
                          onChange={(e) =>
                            setTagDrafts((prev) => ({ ...prev, [field.key]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddTag(field.key);
                            }
                          }}
                          placeholder={field.placeholder}
                          className="min-w-0 flex-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                        />
                        <button
                          type="button"
                          onClick={() => handleAddTag(field.key)}
                          aria-label={`Add ${field.label}`}
                          className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10px] font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                      {tags.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {tags.map((tag) => (
                            <span
                              key={`${field.key}-${tag}`}
                              className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] text-zinc-200"
                            >
                              <span>{tag}</span>
                              <button
                                type="button"
                                onClick={() => handleRemoveTag(field.key, tag)}
                                aria-label={`Remove ${tag}`}
                                className="text-zinc-500 hover:text-zinc-100"
                              >
                                <X className="h-2.5 w-2.5" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tab 2: Custom Features & Actions */}
          {activeTab === 'features' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] text-zinc-500">
                  Active actions appear in Attacks &amp; Actions; limited uses create Short/Long Rest
                  resource pips.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    if (featureFormOpen) resetFeatureForm();
                    else setFeatureFormOpen(true);
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white"
                >
                  <Plus className="h-3 w-3" />
                  {featureFormOpen ? 'Cancel' : 'Add Feature'}
                </button>
              </div>

              {featureFormOpen && (
                <form
                  onSubmit={handleSaveFeature}
                  className="space-y-2 rounded-lg border border-zinc-700/80 bg-zinc-950/90 p-3 text-xs"
                >
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[10px] text-zinc-500">Feature Name</label>
                      <input
                        type="text"
                        required
                        aria-label="Feature Name"
                        value={featName}
                        onChange={(e) => setFeatName(e.target.value)}
                        placeholder="e.g. Fey Step Boon, Arcane Surge"
                        className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] text-zinc-500">
                        Source Tag (optional)
                      </label>
                      <input
                        type="text"
                        aria-label="Feature Source Tag"
                        value={featSource}
                        onChange={(e) => setFeatSource(e.target.value)}
                        placeholder="Custom"
                        className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[10px] text-zinc-500">Action Economy</label>
                      <select
                        aria-label="Action Economy"
                        value={featActionType}
                        onChange={(e) => setFeatActionType(e.target.value as HomebrewActionType)}
                        className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                      >
                        <option value="passive">Passive</option>
                        <option value="action">Action</option>
                        <option value="bonus">Bonus Action</option>
                        <option value="reaction">Reaction</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] text-zinc-500">
                        Max Uses (optional)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        aria-label="Feature Max Uses"
                        value={featMaxUses}
                        onChange={(e) => setFeatMaxUses(e.target.value)}
                        placeholder="Unlimited"
                        className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 font-mono text-xs text-zinc-100 outline-none focus:border-zinc-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] text-zinc-500">Recharge</label>
                      <select
                        aria-label="Feature Recharge"
                        disabled={!featMaxUses.trim()}
                        value={featRecharge}
                        onChange={(e) => setFeatRecharge(e.target.value as 'short' | 'long')}
                        className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-zinc-500 disabled:opacity-45"
                      >
                        <option value="short">Short Rest</option>
                        <option value="long">Long Rest</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[10px] text-zinc-500">Description</label>
                    <textarea
                      rows={2}
                      aria-label="Feature Description"
                      value={featDesc}
                      onChange={(e) => setFeatDesc(e.target.value)}
                      placeholder="Describe the effect, trigger, or mechanics..."
                      className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                    />
                  </div>

                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={resetFeatureForm}
                      className="rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-400 hover:text-zinc-200"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="rounded bg-zinc-100 px-3 py-1 text-[11px] font-medium text-zinc-950 hover:bg-white"
                    >
                      {editingFeatureId ? 'Save Feature' : 'Create Feature'}
                    </button>
                  </div>
                </form>
              )}

              {customFeatures.length === 0 ? (
                <p className="text-xs text-zinc-500">No custom features or actions added yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {customFeatures.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-start justify-between gap-2 rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-zinc-100">{f.name}</span>
                          <span className="rounded border border-zinc-700 bg-zinc-900 px-1 font-mono text-[9px] text-zinc-300">
                            {f.sourceLabel || 'Custom'}
                          </span>
                          <span className="rounded border border-zinc-800 bg-zinc-950 px-1 font-mono text-[9px] text-zinc-400">
                            {ACTION_TYPE_LABELS[f.actionType ?? 'passive']}
                          </span>
                          {f.maxUses && f.maxUses > 0 && (
                            <span className="rounded border border-zinc-800 bg-zinc-950 px-1 font-mono text-[9px] text-zinc-400">
                              {f.maxUses}/{f.recharge === 'short' ? 'SR' : 'LR'}
                            </span>
                          )}
                        </div>
                        {f.description && (
                          <p className="mt-0.5 line-clamp-2 text-[11px] text-zinc-400">
                            {f.description}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEditFeature(f)}
                          aria-label={`Edit ${f.name}`}
                          className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-100"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteFeature(f.id)}
                          aria-label={`Delete ${f.name}`}
                          className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-100"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Custom Spells */}
          {activeTab === 'spells' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] text-zinc-500">
                  Custom spells appear in Spellcasting even on non-caster classes.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    if (spellFormOpen) resetSpellForm();
                    else setSpellFormOpen(true);
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white"
                >
                  <Sparkles className="h-3 w-3" />
                  {spellFormOpen ? 'Cancel' : 'Add Custom Spell'}
                </button>
              </div>

              {spellFormOpen && (
                <form
                  onSubmit={handleSaveSpell}
                  className="space-y-2 rounded-lg border border-zinc-700/80 bg-zinc-950/90 p-3 text-xs"
                >
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                    <div className="sm:col-span-5">
                      <label className="mb-1 block text-[10px] text-zinc-500">Spell Name</label>
                      <input
                        type="text"
                        required
                        aria-label="Spell Name"
                        value={spellName}
                        onChange={(e) => setSpellName(e.target.value)}
                        placeholder="e.g. Astral Lance"
                        className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="mb-1 block text-[10px] text-zinc-500">Level</label>
                      <select
                        aria-label="Spell Level"
                        value={spellLevel}
                        onChange={(e) => setSpellLevel(e.target.value)}
                        className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                      >
                        <option value="0">Cantrip (0)</option>
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((lv) => (
                          <option key={lv} value={String(lv)}>
                            Level {lv}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-4">
                      <label className="mb-1 block text-[10px] text-zinc-500">
                        School (optional)
                      </label>
                      <input
                        type="text"
                        aria-label="Spell School"
                        value={spellSchool}
                        onChange={(e) => setSpellSchool(e.target.value)}
                        placeholder="e.g. Evocation"
                        className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div>
                      <label className="mb-1 block text-[10px] text-zinc-500">Casting Time</label>
                      <input
                        type="text"
                        aria-label="Casting Time"
                        value={spellCastTime}
                        onChange={(e) => setSpellCastTime(e.target.value)}
                        className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] text-zinc-500">Range</label>
                      <input
                        type="text"
                        aria-label="Spell Range"
                        value={spellRange}
                        onChange={(e) => setSpellRange(e.target.value)}
                        className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] text-zinc-500">Components</label>
                      <input
                        type="text"
                        aria-label="Spell Components"
                        value={spellComponents}
                        onChange={(e) => setSpellComponents(e.target.value)}
                        className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] text-zinc-500">Duration</label>
                      <input
                        type="text"
                        aria-label="Spell Duration"
                        value={spellDuration}
                        onChange={(e) => setSpellDuration(e.target.value)}
                        className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-300">
                    <label className="inline-flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={spellConc}
                        onChange={(e) => setSpellConc(e.target.checked)}
                        className="h-3 w-3 accent-zinc-200"
                      />
                      <span>Concentration</span>
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={spellRitual}
                        onChange={(e) => setSpellRitual(e.target.checked)}
                        className="h-3 w-3 accent-zinc-200"
                      />
                      <span>Ritual</span>
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={spellAlwaysPrep}
                        onChange={(e) => setSpellAlwaysPrep(e.target.checked)}
                        className="h-3 w-3 accent-zinc-200"
                      />
                      <span>Always Prepared</span>
                    </label>
                  </div>

                  <div>
                    <label className="mb-1 block text-[10px] text-zinc-500">
                      Damage / Effect Summary (optional)
                    </label>
                    <input
                      type="text"
                      aria-label="Spell Damage or Effect"
                      value={spellDamage}
                      onChange={(e) => setSpellDamage(e.target.value)}
                      placeholder="e.g. 3d8 Radiant · DEX Save"
                      className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[10px] text-zinc-500">Description</label>
                    <textarea
                      rows={2}
                      aria-label="Spell Description"
                      value={spellDesc}
                      onChange={(e) => setSpellDesc(e.target.value)}
                      placeholder="Describe the spell's rules and scaling..."
                      className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                    />
                  </div>

                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={resetSpellForm}
                      className="rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-400 hover:text-zinc-200"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="rounded bg-zinc-100 px-3 py-1 text-[11px] font-medium text-zinc-950 hover:bg-white"
                    >
                      {editingSpellId ? 'Save Spell' : 'Create Spell'}
                    </button>
                  </div>
                </form>
              )}

              {customSpells.length === 0 ? (
                <p className="text-xs text-zinc-500">No custom spells added yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {customSpells.map((sp) => (
                    <div
                      key={sp.id}
                      className="flex items-start justify-between gap-2 rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[10px] text-zinc-500">
                            {sp.level === 0 ? 'Cantrip' : `L${sp.level}`}
                          </span>
                          <span className="font-medium text-zinc-100">{sp.name}</span>
                          {sp.school && (
                            <span className="text-[10px] text-zinc-500">{sp.school}</span>
                          )}
                          {sp.concentration && (
                            <span className="rounded border border-zinc-700 bg-zinc-900 px-1 font-mono text-[9px] text-zinc-300">
                              C
                            </span>
                          )}
                          {sp.ritual && (
                            <span className="rounded border border-zinc-800 bg-zinc-950 px-1 font-mono text-[9px] text-zinc-400">
                              R
                            </span>
                          )}
                          {sp.alwaysPrepared && (
                            <span className="rounded border border-zinc-800 bg-zinc-950 px-1 font-mono text-[9px] text-zinc-400">
                              Always Prep
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[10px] text-zinc-500">
                          {sp.castingTime} · {sp.range} · {sp.duration}
                          {sp.damageOrEffect ? ` · ${sp.damageOrEffect}` : ''}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEditSpell(sp)}
                          aria-label={`Edit ${sp.name}`}
                          className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-100"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSpell(sp.id)}
                          aria-label={`Delete ${sp.name}`}
                          className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-100"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
});
