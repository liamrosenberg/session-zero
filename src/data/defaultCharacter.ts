import type { CompendiumData, Ruleset } from '../types/compendium';
import type { CharacterState, InventoryItemEntry } from '../types/character';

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
  compendium: CompendiumData,
  ruleset: Ruleset = '2024',
  name = 'John Dungeon'
): CharacterState {
  const editionClasses = compendium.classes.filter((c) => c.edition === ruleset);
  const preferredClass =
    editionClasses.find((c) => c.name.toLowerCase() === 'fighter') ?? editionClasses[0];

  // Starter equipped gear from compendium.items if available
  const editionItems = compendium.items.filter((i) => i.edition === ruleset);
  const chainMail = editionItems.find((i) => i.name.toLowerCase() === 'chain mail');
  const longsword = editionItems.find((i) => i.name.toLowerCase() === 'longsword');
  const starterInventory: InventoryItemEntry[] = [];
  if (chainMail) {
    starterInventory.push({
      instanceId: generateCharacterId(),
      itemId: chainMail.id,
      quantity: 1,
      equipped: true,
    });
  }
  if (longsword) {
    starterInventory.push({
      instanceId: generateCharacterId(),
      itemId: longsword.id,
      quantity: 1,
      equipped: true,
    });
  }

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
    inventory: starterInventory,
    customItems: [],
    currency: { cp: 0, sp: 0, ep: 0, gp: 15, pp: 0 },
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
    companions: [],
  };
}
