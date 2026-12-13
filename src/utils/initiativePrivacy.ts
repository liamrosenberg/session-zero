import type {
  CampaignInitiativeSettings,
  InitiativeCombatant,
  InitiativeState,
  QualitativeHealthStatus,
} from '../types/campaign';

export type { QualitativeHealthStatus };

export interface ResolvedInitiativeSettings {
  showMonsterHealthStatus: boolean;
  showPartyExactHp: boolean;
}

export interface LiveCharacterVitals {
  currentHp: number;
  maxHp: number;
  tempHp: number;
  concentratingSpell?: string | null;
}

export interface LiveCompanionVitals {
  currentHp: number;
  maxHp: number;
  tempHp: number;
  visibleToPlayers: boolean;
}

export interface PlayerProjectedMonsterCombatant {
  id: string;
  name: string;
  initiative: number;
  isPc: false;
  conditions: string[];
  concentrating: boolean;
  healthStatus: QualitativeHealthStatus | null;
}

export interface PlayerProjectedPcCombatant {
  id: string;
  name: string;
  initiative: number;
  isPc: true;
  linkedCharacterId: string | null;
  conditions: string[];
  concentrating: boolean;
  healthStatus: QualitativeHealthStatus | null;
  currentHp?: number;
  maxHp?: number;
  tempHp?: number;
}

export type PlayerProjectedCombatant =
  | PlayerProjectedMonsterCombatant
  | PlayerProjectedPcCombatant;

export interface PlayerProjectedInitiativeState {
  round: number;
  visibleToPlayers: boolean;
  combatants: PlayerProjectedCombatant[];
  activeCombatantId: string | null;
  activeCombatantName: string | null;
  activeTurnIsHidden: boolean;
  onDeckCombatantId: string | null;
  onDeckCombatantName: string | null;
  isViewerTurn: boolean;
}

export function resolveInitiativeSettings(
  settings?: CampaignInitiativeSettings | null
): ResolvedInitiativeSettings {
  return {
    showMonsterHealthStatus: settings?.showMonsterHealthStatus !== false,
    showPartyExactHp: settings?.showPartyExactHp !== false,
  };
}

/**
 * Compute qualitative D&D 5e/2024 health band from current & max HP:
 * - `currentHp <= 0` -> `'Down'`
 * - `maxHp <= 0` -> `'Healthy'` (safe guard)
 * - `pct > 0.5` -> `'Healthy'`
 * - `pct > 0.25` -> `'Bloodied'` (matches 5e/2024 RAW <= 50% Bloodied threshold)
 * - `pct > 0` -> `'Critical'`
 */
export function getQualitativeHealthStatus(
  currentHp: number,
  maxHp: number
): QualitativeHealthStatus {
  if (!Number.isFinite(currentHp) || currentHp <= 0) {
    return 'Down';
  }
  if (!Number.isFinite(maxHp) || maxHp <= 0) {
    return 'Healthy';
  }
  const pct = currentHp / maxHp;
  if (pct > 0.5) return 'Healthy';
  if (pct > 0.25) return 'Bloodied';
  return 'Critical';
}

function isCombatantPc(c: InitiativeCombatant): boolean {
  if (c.companionId || c.type === 'companion') return false;
  if (c.isPc === false) return false;
  return c.isPc === true || Boolean(c.characterId) || c.type === 'pc';
}

function isCombatantHidden(
  c: InitiativeCombatant,
  liveCompanionsById?: Map<string, LiveCompanionVitals>
): boolean {
  if (c.hiddenFromPlayers === true) return true;
  if (c.companionId && liveCompanionsById) {
    const comp = liveCompanionsById.get(c.companionId);
    if (comp && comp.visibleToPlayers === false) return true;
  }
  return false;
}

/**
 * Pure fog-of-war & privacy projection for Player Initiative View.
 * Strictly omits exact monster HP, Max HP, Temp HP, AC, monsterId, monsterSource,
 * DM notes, hidden combatants, and DM concentration save prompts.
 */
export function projectPlayerInitiativeState(
  initiativeState: InitiativeState,
  settings?: CampaignInitiativeSettings | null,
  viewerCharacterIds?: Iterable<string> | null,
  options?: {
    liveVitalsByCharId?: Map<string, LiveCharacterVitals>;
    liveCompanionsById?: Map<string, LiveCompanionVitals>;
  }
): PlayerProjectedInitiativeState {
  const resolved = resolveInitiativeSettings(settings);
  const visibleToPlayers = initiativeState.visibleToPlayers !== false;
  const round = Math.max(1, Math.floor(initiativeState.round || 1));

  if (!visibleToPlayers) {
    return {
      round,
      visibleToPlayers: false,
      combatants: [],
      activeCombatantId: null,
      activeCombatantName: null,
      activeTurnIsHidden: false,
      onDeckCombatantId: null,
      onDeckCombatantName: null,
      isViewerTurn: false,
    };
  }

  const viewerIdSet = viewerCharacterIds ? new Set(viewerCharacterIds) : new Set<string>();
  const rawCombatants = Array.isArray(initiativeState.combatants)
    ? initiativeState.combatants
    : [];
  const rawCount = rawCombatants.length;
  const safeActiveIndex =
    rawCount > 0 ? Math.max(0, Math.min(rawCount - 1, Math.floor(initiativeState.activeIndex || 0))) : -1;

  const activeRaw = safeActiveIndex >= 0 ? rawCombatants[safeActiveIndex] : null;
  const activeTurnIsHidden = Boolean(
    activeRaw && isCombatantHidden(activeRaw, options?.liveCompanionsById)
  );

  const projected: PlayerProjectedCombatant[] = [];
  const projectedById = new Map<string, PlayerProjectedCombatant>();

  for (const raw of rawCombatants) {
    if (isCombatantHidden(raw, options?.liveCompanionsById)) continue;

    const pc = isCombatantPc(raw);
    const conditions = Array.isArray(raw.conditions)
      ? raw.conditions.filter((cond) => typeof cond === 'string' && cond.trim().length > 0)
      : [];

    if (pc) {
      const linkedCharacterId =
        typeof raw.characterId === 'string' && raw.characterId.trim()
          ? raw.characterId.trim()
          : null;
      const livePc = linkedCharacterId ? options?.liveVitalsByCharId?.get(linkedCharacterId) : undefined;
      const currentHp = livePc ? livePc.currentHp : raw.currentHp;
      const maxHp = livePc ? livePc.maxHp : raw.maxHp;
      const tempHp = livePc ? livePc.tempHp : raw.tempHp ?? 0;
      const isViewerOwned = Boolean(linkedCharacterId && viewerIdSet.has(linkedCharacterId));
      const includeExactHp = resolved.showPartyExactHp || isViewerOwned;
      const concentrating = Boolean(livePc?.concentratingSpell || raw.concentrating);

      let healthStatus: QualitativeHealthStatus | null = null;
      if (typeof currentHp === 'number' && typeof maxHp === 'number') {
        healthStatus = getQualitativeHealthStatus(currentHp, maxHp);
      } else if (raw.healthStatus) {
        healthStatus = raw.healthStatus;
      }

      const pcEntry: PlayerProjectedPcCombatant = {
        id: raw.id,
        name: raw.name,
        initiative: raw.initiative,
        isPc: true,
        linkedCharacterId,
        conditions,
        concentrating,
        healthStatus,
        ...(includeExactHp && typeof currentHp === 'number' && typeof maxHp === 'number'
          ? {
              currentHp,
              maxHp,
              tempHp: typeof tempHp === 'number' && tempHp > 0 ? tempHp : 0,
            }
          : {}),
      };
      projected.push(pcEntry);
      projectedById.set(pcEntry.id, pcEntry);
    } else {
      const liveComp = raw.companionId
        ? options?.liveCompanionsById?.get(raw.companionId)
        : undefined;
      const effCurrentHp = liveComp ? liveComp.currentHp : raw.currentHp;
      const effMaxHp = liveComp ? liveComp.maxHp : raw.maxHp;

      let healthStatus: QualitativeHealthStatus | null = null;
      if (resolved.showMonsterHealthStatus) {
        if (typeof effCurrentHp === 'number' && typeof effMaxHp === 'number') {
          healthStatus = getQualitativeHealthStatus(effCurrentHp, effMaxHp);
        } else if (raw.healthStatus) {
          healthStatus = raw.healthStatus;
        }
      }

      // Strictly whitelist ONLY safe monster/NPC fields — zero HP/AC/notes/monsterId leakage
      const monsterEntry: PlayerProjectedMonsterCombatant = {
        id: raw.id,
        name: raw.name,
        initiative: raw.initiative,
        isPc: false,
        conditions,
        concentrating: Boolean(raw.concentrating),
        healthStatus,
      };
      projected.push(monsterEntry);
      projectedById.set(monsterEntry.id, monsterEntry);
    }
  }

  const activeProjected =
    !activeTurnIsHidden && activeRaw ? projectedById.get(activeRaw.id) ?? null : null;
  const activeCombatantId = activeProjected ? activeProjected.id : null;
  const activeCombatantName = activeProjected ? activeProjected.name : null;

  // Find next non-hidden combatant in turn order, wrapping around cleanly
  let onDeckCombatant: PlayerProjectedCombatant | null = null;
  if (rawCount > 0 && projected.length > 0 && safeActiveIndex >= 0) {
    for (let offset = 1; offset < rawCount; offset++) {
      const candidateRaw = rawCombatants[(safeActiveIndex + offset) % rawCount];
      if (isCombatantHidden(candidateRaw, options?.liveCompanionsById)) continue;
      if (activeCombatantId && candidateRaw.id === activeCombatantId) continue;
      const found = projectedById.get(candidateRaw.id);
      if (found) {
        onDeckCombatant = found;
        break;
      }
    }
  }

  const isViewerTurn = Boolean(
    activeProjected &&
      activeProjected.isPc &&
      activeProjected.linkedCharacterId &&
      viewerIdSet.has(activeProjected.linkedCharacterId)
  );

  return {
    round,
    visibleToPlayers: true,
    combatants: projected,
    activeCombatantId,
    activeCombatantName,
    activeTurnIsHidden,
    onDeckCombatantId: onDeckCombatant ? onDeckCombatant.id : null,
    onDeckCombatantName: onDeckCombatant ? onDeckCombatant.name : null,
    isViewerTurn,
  };
}
