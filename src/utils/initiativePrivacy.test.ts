import { describe, expect, it } from 'vitest';
import type { InitiativeState } from '../types/campaign';
import {
  getQualitativeHealthStatus,
  projectPlayerInitiativeState,
} from './initiativePrivacy';

describe('initiativePrivacy — qualitative health bands & fog-of-war projection', () => {
  it('computes exact qualitative health status across all boundary values', () => {
    expect(getQualitativeHealthStatus(100, 100)).toBe('Healthy');
    expect(getQualitativeHealthStatus(51, 100)).toBe('Healthy');
    expect(getQualitativeHealthStatus(50, 100)).toBe('Bloodied');
    expect(getQualitativeHealthStatus(26, 100)).toBe('Bloodied');
    expect(getQualitativeHealthStatus(25, 100)).toBe('Critical');
    expect(getQualitativeHealthStatus(1, 100)).toBe('Critical');
    expect(getQualitativeHealthStatus(0, 100)).toBe('Down');
    expect(getQualitativeHealthStatus(-5, 100)).toBe('Down');
    expect(getQualitativeHealthStatus(1, 1)).toBe('Healthy');
    expect(getQualitativeHealthStatus(0, 0)).toBe('Down');
    expect(getQualitativeHealthStatus(5, 0)).toBe('Healthy');
  });

  it('redacts hidden foes, exact monster HP/AC/notes/monsterId, masks hidden active turn, and skips hidden foes for onDeck', () => {
    const state: InitiativeState = {
      round: 3,
      activeIndex: 1, // Active turn is Hidden Ambush Assassin
      visibleToPlayers: true,
      combatants: [
        {
          id: 'pc-1',
          name: 'Lyra',
          initiative: 18,
          type: 'pc',
          isPc: true,
          characterId: 'char-lyra',
          currentHp: 22,
          maxHp: 30,
          tempHp: 4,
          ac: 16,
          conditions: [],
          concentrating: true,
        },
        {
          id: 'm-hidden',
          name: 'Shadow Assassin',
          initiative: 16,
          type: 'monster',
          isPc: false,
          monsterId: 'Assassin|MM',
          currentHp: 78,
          maxHp: 78,
          ac: 15,
          notes: 'Drops from rafters on round 3',
          conditions: ['Invisible'],
          hiddenFromPlayers: true,
        },
        {
          id: 'm-vis',
          name: 'Owlbear',
          initiative: 12,
          type: 'monster',
          isPc: false,
          monsterId: 'Owlbear|MM',
          currentHp: 28,
          maxHp: 59,
          tempHp: 5,
          ac: 13,
          notes: 'Secret: guards cubs',
          conditions: ['Prone'],
          concentrating: true,
        },
        {
          id: 'pc-2',
          name: 'Bram',
          initiative: 9,
          type: 'pc',
          isPc: true,
          characterId: 'char-bram',
          currentHp: 10,
          maxHp: 40,
          tempHp: 0,
          ac: 18,
          conditions: [],
        },
      ],
    };

    const projected = projectPlayerInitiativeState(
      state,
      { showMonsterHealthStatus: true, showPartyExactHp: false },
      ['char-lyra']
    );

    expect(projected.round).toBe(3);
    expect(projected.visibleToPlayers).toBe(true);

    // Hidden combatant removed and active hidden turn masked (never leaking "Shadow Assassin")
    expect(projected.combatants.map((c) => c.id)).toEqual(['pc-1', 'm-vis', 'pc-2']);
    expect(projected.activeTurnIsHidden).toBe(true);
    expect(projected.activeCombatantId).toBeNull();
    expect(projected.activeCombatantName).toBeNull();
    expect(projected.isViewerTurn).toBe(false);

    // On-deck points to the next visible combatant after hidden idx 1 -> Owlbear
    expect(projected.onDeckCombatantId).toBe('m-vis');
    expect(projected.onDeckCombatantName).toBe('Owlbear');

    // Monster strictly exposes ONLY whitelisted safe keys — zero HP/AC/notes/monsterId leakage
    const owlbear = projected.combatants[1];
    expect(owlbear).toEqual({
      id: 'm-vis',
      name: 'Owlbear',
      initiative: 12,
      isPc: false,
      conditions: ['Prone'],
      concentrating: true,
      healthStatus: 'Bloodied',
    });
    expect('currentHp' in owlbear).toBe(false);
    expect('maxHp' in owlbear).toBe(false);
    expect('tempHp' in owlbear).toBe(false);
    expect('ac' in owlbear).toBe(false);
    expect('notes' in owlbear).toBe(false);
    expect('monsterId' in owlbear).toBe(false);
    expect('hiddenFromPlayers' in owlbear).toBe(false);

    // Viewer's own PC retains exact HP even when showPartyExactHp is false; ally PC omits exact HP
    const lyra = projected.combatants[0];
    expect(lyra.isPc).toBe(true);
    if (lyra.isPc) {
      expect(lyra.currentHp).toBe(22);
      expect(lyra.maxHp).toBe(30);
      expect(lyra.tempHp).toBe(4);
      expect(lyra.healthStatus).toBe('Healthy');
    }

    const bram = projected.combatants[2];
    expect(bram.isPc).toBe(true);
    if (bram.isPc) {
      expect(bram.currentHp).toBeUndefined();
      expect(bram.maxHp).toBeUndefined();
      expect(bram.healthStatus).toBe('Critical');
    }

    // showMonsterHealthStatus: false sets monster healthStatus to null
    const noMonsterHealth = projectPlayerInitiativeState(
      { ...state, activeIndex: 0 },
      { showMonsterHealthStatus: false, showPartyExactHp: true },
      ['char-lyra']
    );
    expect(noMonsterHealth.isViewerTurn).toBe(true);
    expect(noMonsterHealth.activeCombatantId).toBe('pc-1');
    // Skips hidden idx 1 -> onDeck is idx 2 (Owlbear)
    expect(noMonsterHealth.onDeckCombatantId).toBe('m-vis');
    expect(noMonsterHealth.combatants[1].healthStatus).toBeNull();
    // With showPartyExactHp: true, ally Bram includes exact HP
    const bramVisible = noMonsterHealth.combatants[2];
    expect(bramVisible.isPc && bramVisible.currentHp).toBe(10);
  });
});
