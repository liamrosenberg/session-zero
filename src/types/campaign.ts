import type { CurrencyPouch } from './character';

export type QualitativeHealthStatus = 'Healthy' | 'Bloodied' | 'Critical' | 'Down';

export interface CampaignInitiativeSettings {
  /** Whether players see Healthy / Bloodied / Critical / Down pills on monsters/NPCs (default true) */
  showMonsterHealthStatus?: boolean;
  /** Whether players see exact numeric HP for other party PCs (default true; own PC always shows exact HP) */
  showPartyExactHp?: boolean;
}

export interface InitiativeCombatantTag {
  id: string;
  label: string;
  roundsRemaining: number | null;
}

export interface InitiativeCombatant {
  id: string;
  name: string;
  initiative: number;
  /** Optional modifier used for rolling and tie-breaking */
  initModifier?: number;
  type: 'pc' | 'companion' | 'monster';
  /** Explicit PC flag (`true` for PCs, `false` for companions & monsters) */
  isPc?: boolean;
  characterId?: string;
  /** Optional link to CampaignCompanion.id in campaigns.shared_data.companions for live vitals sync */
  companionId?: string;
  /** Optional 5etools monster reference ("Name|SOURCE") for DM-only lazy stat block lookup */
  monsterId?: string;
  maxHp?: number;
  currentHp?: number;
  tempHp?: number;
  ac?: number;
  conditions?: string[];
  /** DM-tracked concentration toggle for NPCs / monsters / manual tracker rows */
  concentrating?: boolean;
  /** DM fog-of-war toggle: when true, combatant is completely hidden from non-DM players */
  hiddenFromPlayers?: boolean;
  /** Pre-computed qualitative health band (used when exact HP is stripped for non-DM players) */
  healthStatus?: QualitativeHealthStatus;
  /** Custom condition / buff / concentration tags with optional round countdown timers */
  tags?: InitiativeCombatantTag[];
  notes?: string;
}

export interface InitiativeState {
  round: number;
  activeIndex: number;
  combatants: InitiativeCombatant[];
  /** Whether regular players can view the initiative tracker (defaults to true when omitted) */
  visibleToPlayers?: boolean;
}

export interface CampaignRecapEntry {
  id: string;
  title: string;
  date: string;
  body: string;
  author?: string;
  updatedAt: string;
}

export interface CampaignHandout {
  id: string;
  title: string;
  body: string;
  imageUrl?: string;
  visibleToPlayers: boolean;
  updatedAt: string;
}

export interface PartyStashItem {
  id: string;
  name: string;
  quantity: number;
  notes?: string;
  claimedBy?: string;
}

export interface EncounterPresetCombatant {
  name: string;
  /** Optional 5etools monster reference ("Name|SOURCE") */
  monsterId?: string;
  initiativeBonus?: number;
  maxHp?: number;
  ac?: number;
  notes?: string;
  count: number;
}

export interface EncounterPreset {
  id: string;
  name: string;
  notes?: string;
  combatants: EncounterPresetCombatant[];
}

export interface CampaignCompanion {
  id: string;
  name: string;
  /** Optional 5etools monster reference ("Name|SOURCE") for lazy stat block lookup */
  monsterId?: string;
  customNotes?: string;
  currentHp: number;
  maxHp: number;
  tempHp: number;
  ac: number;
  visibleToPlayers: boolean;
  /** Optional DM toggle allowing players to view this companion's linked 5etools stat block */
  statBlockVisibleToPlayers?: boolean;
}

export interface CampaignSharedData {
  recaps: CampaignRecapEntry[];
  handouts: CampaignHandout[];
  partyCurrency: CurrencyPouch;
  partyStash: PartyStashItem[];
  /** Private DM/Co-DM notes (hidden from regular players in the UI) */
  dmNotes: string;
  /** Reusable encounter presets (strictly visible/editable by DM / Co-DM only) */
  encounterPresets?: EncounterPreset[];
  /** Allied NPCs & party companions managed by the DM/Co-DM */
  companions?: CampaignCompanion[];
  /** DM fog-of-war & Player View settings for the Initiative Tracker */
  initiativeSettings?: CampaignInitiativeSettings;
}

export interface CampaignRecord {
  id: string;
  name: string;
  join_code: string;
  dm_username: string;
  editor_usernames: string[];
  member_usernames: string[];
  /** Null = all sourcebooks allowed; array = restricted to listed source codes */
  allowed_sources: string[] | null;
  shared_data: CampaignSharedData;
  initiative_state: InitiativeState;
  created_at: string;
  updated_at: string;
}
