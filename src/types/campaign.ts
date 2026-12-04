export interface InitiativeCombatant {
  id: string;
  name: string;
  initiative: number;
  /** Optional modifier used for rolling and tie-breaking */
  initModifier?: number;
  type: 'pc' | 'monster';
  characterId?: string;
  maxHp?: number;
  currentHp?: number;
  ac?: number;
  conditions?: string[];
  notes?: string;
}

export interface InitiativeState {
  round: number;
  activeIndex: number;
  combatants: InitiativeCombatant[];
}

export interface CampaignRecord {
  id: string;
  name: string;
  join_code: string;
  dm_username: string;
  editor_usernames: string[];
  member_usernames: string[];
  initiative_state: InitiativeState;
  created_at: string;
  updated_at: string;
}
