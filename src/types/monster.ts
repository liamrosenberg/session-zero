export interface MonsterIndexEntry {
  /** Unique identifier in "Name|SOURCE" format (e.g. "Goblin|MM", "Aboleth|XMM") */
  id: string;
  name: string;
  source: string;
  edition?: '2014' | '2024';
  cr: string;
  type: string;
  size: string;
  ac: number;
  hp: number;
  hpFormula?: string;
  dexMod: number;
  /** Formatted speed string (e.g. "40 ft., climb 30 ft.") when available */
  speed?: string;
  /** True when the creature has a flying speed (used for Druid Wild Shape Lv < 8 filtering) */
  hasFlySpeed?: boolean;
}

export interface MonsterEntryBlock {
  name: string;
  text: string;
}

export interface MonsterSpellcastingBlock {
  name: string;
  header?: string;
  will?: string[];
  daily?: Record<string, string[]>;
  rest?: Record<string, string[]>;
  slots?: Array<{ level: number; slots?: number; spells: string[] }>;
  footer?: string;
}

export interface MonsterStatBlock extends MonsterIndexEntry {
  acNote?: string;
  alignment?: string;
  passivePerception?: number;
  abilities: {
    str: number;
    dex: number;
    con: number;
    int: number;
    wis: number;
    cha: number;
  };
  saves: Record<string, string>;
  skills: Record<string, string>;
  speed: string;
  resistances: string[];
  immunities: string[];
  vulnerabilities: string[];
  conditionImmunities: string[];
  senses: string[];
  languages: string[];
  traits: MonsterEntryBlock[];
  actions: MonsterEntryBlock[];
  bonusActions: MonsterEntryBlock[];
  reactions: MonsterEntryBlock[];
  legendaryHeader?: string;
  legendaryActions: MonsterEntryBlock[];
  mythicHeader?: string;
  mythicActions?: MonsterEntryBlock[];
  lairActionsHeader?: string;
  lairActions?: string[];
  spellcasting: MonsterSpellcastingBlock[];
}
