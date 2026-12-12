import type { CompendiumData } from '../types/compendium';
import type { CharacterSheet, CharacterState } from '../types/character';
import { computeCharacterSheetCore } from './calculatorCore';
import { buildChoiceSlots } from './choiceSlots';

export { computeCharacterSheetCore } from './calculatorCore';

export interface ComputeCharacterSheetOptions {
  /**
   * When `false`, skips `buildChoiceSlots` (returning `choiceSlots: []` while preserving
   * identical stats, attacks, spells, and resources). Defaults to `true` for full
   * backward compatibility with tests and Edit Mode callers.
   */
  includeChoiceSlots?: boolean;
}

export function computeCharacterSheet(
  state: CharacterState,
  compendium: CompendiumData,
  options?: ComputeCharacterSheetOptions
): CharacterSheet {
  const includeChoiceSlots = options?.includeChoiceSlots ?? true;
  return computeCharacterSheetCore(
    state,
    compendium,
    includeChoiceSlots ? { buildSlots: buildChoiceSlots } : undefined
  );
}
