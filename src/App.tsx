import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AbilityKey, CompendiumData, Ruleset } from './types/compendium';
import type {
  AsiChoiceValue,
  BackgroundAbilityBonusChoice,
  CharacterState,
} from './types/character';
import { computeCharacterSheet } from './engine';
import { loadCompendiumData } from './data/loader';
import { createDefaultCharacter } from './data/defaultCharacter';
import {
  deleteCharacter,
  getStorageMode,
  listCharacters,
  saveCharacter,
  type StorageBackendMode,
  type StoredCharacterRecord,
} from './persistence/storage';
import { TopBar } from './components/TopBar';
import { BuilderPane } from './components/BuilderPane';
import { SheetPane } from './components/SheetPane';

const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8] as const;

export default function App() {
  const [compendium, setCompendium] = useState<CompendiumData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [savedCharacters, setSavedCharacters] = useState<StoredCharacterRecord[]>([]);
  const [character, setCharacter] = useState<CharacterState | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [storageMode, setStorageMode] = useState<StorageBackendMode>(getStorageMode());
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const flashStatus = useCallback((msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  // Load split compendium JSON + saved characters on initial boot
  useEffect(() => {
    let cancelled = false;

    async function boot() {
      try {
        const data = await loadCompendiumData();
        if (cancelled) return;
        setCompendium(data);

        const res = await listCharacters();
        if (cancelled) return;
        setSavedCharacters(res.records);
        setStorageMode(res.backend);
        if (res.warning) flashStatus(res.warning);

        if (res.records.length > 0) {
          setCharacter(res.records[0].data);
        } else {
          setCharacter(createDefaultCharacter(data, '2024', 'Aelindra Vance'));
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Failed to load compendium data.');
        }
      }
    }

    boot();
    return () => {
      cancelled = true;
    };
  }, [flashStatus]);

  // Pure, reactive sheet calculation
  const sheet = useMemo(() => {
    if (!compendium || !character) return null;
    return computeCharacterSheet(character, compendium);
  }, [compendium, character]);

  const updateCharacter = useCallback((updater: (prev: CharacterState) => CharacterState) => {
    setCharacter((prev) => (prev ? updater(prev) : prev));
    setIsDirty(true);
  }, []);

  const handleChangeRuleset = useCallback(
    (nextRuleset: Ruleset) => {
      if (!compendium) return;
      updateCharacter((prev) => {
        if (prev.ruleset === nextRuleset) return prev;

        const prevClass = compendium.classes.find((c) => c.id === prev.classId);
        const nextClasses = compendium.classes.filter((c) => c.edition === nextRuleset);
        const matchedClass =
          nextClasses.find(
            (c) => prevClass && c.name.toLowerCase() === prevClass.name.toLowerCase()
          ) ?? nextClasses[0];

        const prevBg = compendium.backgrounds.find((b) => b.id === prev.backgroundId);
        const nextBgs = compendium.backgrounds.filter((b) => b.edition === nextRuleset);
        const matchedBg =
          nextBgs.find(
            (b) => prevBg && b.name.toLowerCase() === prevBg.name.toLowerCase()
          ) ??
          nextBgs[0] ??
          null;

        const bgAbilityBonus: BackgroundAbilityBonusChoice | undefined =
          nextRuleset === '2024' && matchedBg?.abilityOptions && matchedBg.abilityOptions.length >= 2
            ? {
                mode: '+2/+1',
                plusTwo: matchedBg.abilityOptions[0],
                plusOne: matchedBg.abilityOptions[1],
              }
            : undefined;

        return {
          ...prev,
          ruleset: nextRuleset,
          classId: matchedClass?.id ?? prev.classId,
          subclassId: null,
          backgroundId: matchedBg?.id ?? null,
          choices: {
            selections: {},
            asiChoices: {},
            backgroundAbilityBonus: bgAbilityBonus,
          },
        };
      });
    },
    [compendium, updateCharacter]
  );

  const handleChangeClass = useCallback(
    (classId: string) => {
      updateCharacter((prev) => ({
        ...prev,
        classId,
        subclassId: null,
        choices: {
          ...prev.choices,
          selections: {},
        },
      }));
    },
    [updateCharacter]
  );

  const handleChangeBackground = useCallback(
    (backgroundId: string | null) => {
      if (!compendium) return;
      const bg = backgroundId
        ? compendium.backgrounds.find((b) => b.id === backgroundId)
        : null;
      updateCharacter((prev) => ({
        ...prev,
        backgroundId,
        choices: {
          ...prev.choices,
          backgroundAbilityBonus:
            prev.ruleset === '2024' && bg?.abilityOptions && bg.abilityOptions.length >= 2
              ? {
                  mode: '+2/+1',
                  plusTwo: bg.abilityOptions[0],
                  plusOne: bg.abilityOptions[1],
                }
              : undefined,
        },
      }));
    },
    [compendium, updateCharacter]
  );

  const handleChangeAbility = useCallback(
    (ability: AbilityKey, value: number) => {
      updateCharacter((prev) => ({
        ...prev,
        baseAbilities: {
          ...prev.baseAbilities,
          [ability]: value,
        },
      }));
    },
    [updateCharacter]
  );

  const handleApplyStandardArray = useCallback(() => {
    if (!compendium || !character) return;
    const cls = compendium.classes.find((c) => c.id === character.classId);
    const priority: AbilityKey[] = [...(cls?.primaryAbilities ?? ['str'])];
    for (const fallback of ['con', 'dex', 'wis', 'cha', 'int', 'str'] as AbilityKey[]) {
      if (!priority.includes(fallback)) priority.push(fallback);
    }

    const assigned = {} as Record<AbilityKey, number>;
    priority.forEach((ab, idx) => {
      assigned[ab] = STANDARD_ARRAY[idx] ?? 10;
    });

    updateCharacter((prev) => ({
      ...prev,
      baseAbilities: assigned,
    }));
  }, [compendium, character, updateCharacter]);

  const handleToggleSelection = useCallback(
    (slotId: string, optionId: string, maxSelections: number) => {
      updateCharacter((prev) => {
        const existing = prev.choices.selections[slotId] ?? [];
        let next: string[];

        if (existing.includes(optionId)) {
          next = existing.filter((id) => id !== optionId);
        } else if (maxSelections === 1) {
          next = [optionId];
        } else if (existing.length < maxSelections) {
          next = [...existing, optionId];
        } else {
          next = existing;
        }

        return {
          ...prev,
          choices: {
            ...prev.choices,
            selections: {
              ...prev.choices.selections,
              [slotId]: next,
            },
          },
        };
      });
    },
    [updateCharacter]
  );

  const handleUpdateAsi = useCallback(
    (slotId: string, value: AsiChoiceValue) => {
      updateCharacter((prev) => ({
        ...prev,
        choices: {
          ...prev.choices,
          asiChoices: {
            ...prev.choices.asiChoices,
            [slotId]: value,
          },
        },
      }));
    },
    [updateCharacter]
  );

  const handleUpdateBackgroundAbility = useCallback(
    (value: BackgroundAbilityBonusChoice) => {
      updateCharacter((prev) => ({
        ...prev,
        choices: {
          ...prev.choices,
          backgroundAbilityBonus: value,
        },
      }));
    },
    [updateCharacter]
  );

  const handleSave = useCallback(async () => {
    if (!character) return;
    setIsBusy(true);
    try {
      const res = await saveCharacter(character);
      setStorageMode(res.backend);
      setSavedCharacters((prev) => [
        res.record,
        ...prev.filter((r) => r.id !== res.record.id),
      ]);
      setCharacter(res.record.data);
      setIsDirty(false);
      flashStatus(
        res.warning ??
          `Saved "${res.record.name}" to ${res.backend === 'supabase' ? 'Supabase' : 'Local Storage'}.`
      );
    } finally {
      setIsBusy(false);
    }
  }, [character, flashStatus]);

  const handleReload = useCallback(async () => {
    setIsBusy(true);
    try {
      const res = await listCharacters();
      setSavedCharacters(res.records);
      setStorageMode(res.backend);
      if (character) {
        const refreshed = res.records.find((r) => r.id === character.id);
        if (refreshed) {
          setCharacter(refreshed.data);
          setIsDirty(false);
        }
      }
      flashStatus(
        res.warning ??
          `Loaded ${res.records.length} character${res.records.length === 1 ? '' : 's'} from ${res.backend === 'supabase' ? 'Supabase' : 'Local Storage'}.`
      );
    } finally {
      setIsBusy(false);
    }
  }, [character, flashStatus]);

  const handleSelectCharacter = useCallback(
    (id: string) => {
      const found = savedCharacters.find((r) => r.id === id);
      if (found) {
        setCharacter(found.data);
        setIsDirty(false);
        flashStatus(`Loaded "${found.name}".`);
      }
    },
    [savedCharacters, flashStatus]
  );

  const handleCreateNew = useCallback(() => {
    if (!compendium) return;
    const next = createDefaultCharacter(
      compendium,
      character?.ruleset ?? '2024',
      `Adventurer ${savedCharacters.length + 1}`
    );
    setCharacter(next);
    setIsDirty(true);
  }, [compendium, character?.ruleset, savedCharacters.length]);

  const handleDelete = useCallback(async () => {
    if (!character || !compendium) return;
    setIsBusy(true);
    try {
      const res = await deleteCharacter(character.id);
      setStorageMode(res.backend);
      const remaining = savedCharacters.filter((r) => r.id !== character.id);
      setSavedCharacters(remaining);
      if (remaining.length > 0) {
        setCharacter(remaining[0].data);
        setIsDirty(false);
      } else {
        setCharacter(createDefaultCharacter(compendium, '2024', 'New Adventurer'));
        setIsDirty(false);
      }
      flashStatus(res.warning ?? `Deleted "${character.name}".`);
    } finally {
      setIsBusy(false);
    }
  }, [character, compendium, savedCharacters, flashStatus]);

  if (loadError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-950 p-6">
        <div className="max-w-md rounded-2xl border border-red-900/60 bg-stone-900 p-6 text-center">
          <h1 className="text-lg font-semibold text-red-300">Failed to Load Compendium</h1>
          <p className="mt-2 text-sm text-stone-300">{loadError}</p>
          <p className="mt-3 text-xs text-stone-400">
            Ensure <code>public/data/*.json</code> exists by running <code>npm run ingest</code>.
          </p>
        </div>
      </div>
    );
  }

  if (!compendium || !character || !sheet) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-950 text-sm text-stone-400">
        Loading Session Zero compendium...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-950 text-stone-100">
      <TopBar
        characters={savedCharacters}
        activeId={character.id}
        activeName={character.name}
        isDirty={isDirty}
        isBusy={isBusy}
        storageMode={storageMode}
        statusMessage={statusMessage}
        manifest={compendium.manifest}
        onSelectCharacter={handleSelectCharacter}
        onCreateNew={handleCreateNew}
        onSave={handleSave}
        onReload={handleReload}
        onDelete={handleDelete}
      />

      <main className="mx-auto grid max-w-[1680px] grid-cols-1 gap-5 px-4 py-5 lg:grid-cols-12">
        {/* Left Pane: Core Inputs + Dynamically Unlocked Choice Slots */}
        <div className="lg:col-span-5 xl:col-span-5">
          <BuilderPane
            state={character}
            sheet={sheet}
            compendium={compendium}
            onChangeRuleset={handleChangeRuleset}
            onPatchState={(patch) => updateCharacter((prev) => ({ ...prev, ...patch }))}
            onChangeClass={handleChangeClass}
            onChangeBackground={handleChangeBackground}
            onChangeAbility={handleChangeAbility}
            onApplyStandardArray={handleApplyStandardArray}
            onToggleSelection={handleToggleSelection}
            onUpdateAsi={handleUpdateAsi}
            onUpdateBackgroundAbility={handleUpdateBackgroundAbility}
          />
        </div>

        {/* Right Pane: Live-Updating Character Sheet */}
        <div className="lg:col-span-7 xl:col-span-7">
          <div className="lg:sticky lg:top-[76px] lg:max-h-[calc(100vh-92px)] lg:overflow-y-auto lg:pr-1">
            <SheetPane sheet={sheet} />
          </div>
        </div>
      </main>
    </div>
  );
}
