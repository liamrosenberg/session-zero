import type { CompendiumData, Ruleset } from '../types/compendium';
import type { CharacterState } from '../types/character';

export function generateCharacterId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function createDefaultCharacter(
  compendium?: CompendiumData | null,
  ruleset: Ruleset = '2024',
  name = 'John Dungeon'
): CharacterState {
  const editionClasses = (compendium?.classes ?? []).filter((c) => c.edition === ruleset);
  const preferredClass =
    editionClasses.find((c) => c.name.toLowerCase() === 'fighter') ?? editionClasses[0];

  return {
    id: generateCharacterId(),
    name,
    ruleset,
    speciesId: null,
    speciesSubOptionId: null,
    classes: [
      {
        classId: preferredClass?.id ?? (ruleset === '2024' ? 'fighter-xphb' : 'fighter-phb'),
        subclassId: null,
        level: 1,
      },
    ],
    backgroundId: null,
    baseAbilities: {
      str: 15,
      dex: 14,
      con: 14,
      int: 10,
      wis: 12,
      cha: 8,
    },
    armorId: 'none',
    hasShield: false,
    inventory: [],
    customItems: [],
    currency: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 },
    hpMethod: 'average',
    hpRolls: [],
    customBaseHp: null,
    currentHp: null,
    tempHp: 0,
    deathSaves: { successes: 0, failures: 0 },
    conditions: [],
    exhaustion: 0,
    heroicInspiration: false,
    activeBuffs: [],
    concentratingSpell: null,
    expendedSpellSlots: {},
    expendedPactSlots: 0,
    expendedMysticArcanum: {},
    expendedResources: {},
    expendedHitDice: {},
    wizardSpellbook: [],
    copiedSpells: [],
    customResources: [],
    notes: '',
    rpNotes: {
      sessionScratchpad: '',
      npcsAndFactions: '',
      activeQuests: '',
      personalityTraits: '',
      ideals: '',
      bonds: '',
      flaws: '',
      appearance: '',
    },
    choices: {
      selections: {},
      asiChoices: {},
      backgroundAbilityBonus: undefined,
    },
    customLanguages: [],
    wildShapeKnownForms: [],
    activeWildShapeFormId: null,
    relentlessRageDc: 10,
    companions: [],
  };
}
