import type { CompendiumData, Ruleset } from '../types/compendium';
import type { CharacterState } from '../types/character';

export function generateCharacterId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // RFC 4122 v4 fallback for environments without crypto.randomUUID
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function createDefaultCharacter(
  compendium: CompendiumData,
  ruleset: Ruleset = '2024',
  name = 'New Adventurer'
): CharacterState {
  const editionClasses = compendium.classes.filter((c) => c.edition === ruleset);
  const preferredClass =
    editionClasses.find((c) => c.name.toLowerCase() === 'fighter') ?? editionClasses[0];

  const editionBackgrounds = compendium.backgrounds.filter((b) => b.edition === ruleset);
  const preferredBg =
    editionBackgrounds.find((b) => b.name.toLowerCase() === 'soldier') ?? editionBackgrounds[0] ?? null;

  return {
    id: generateCharacterId(),
    name,
    ruleset,
    level: 1,
    classId: preferredClass?.id ?? 'fighter-xphb',
    subclassId: null,
    backgroundId: preferredBg?.id ?? null,
    baseAbilities: {
      str: 15,
      dex: 14,
      con: 14,
      int: 10,
      wis: 12,
      cha: 8,
    },
    armorId: 'chain-mail',
    hasShield: false,
    hpMethod: 'average',
    notes: '',
    choices: {
      selections: {},
      asiChoices: {},
      backgroundAbilityBonus:
        ruleset === '2024' && preferredBg?.abilityOptions && preferredBg.abilityOptions.length >= 2
          ? {
              mode: '+2/+1',
              plusTwo: preferredBg.abilityOptions[0],
              plusOne: preferredBg.abilityOptions[1],
            }
          : undefined,
    },
  };
}
