import type { MonsterIndexEntry, MonsterStatBlock } from '../types/monster';

let monsterIndexCache: MonsterIndexEntry[] | null = null;
let monsterIndexPromise: Promise<MonsterIndexEntry[]> | null = null;

const sourceChunkCache = new Map<string, Record<string, MonsterStatBlock>>();
const sourceChunkPromises = new Map<string, Promise<Record<string, MonsterStatBlock>>>();

function getDataBaseUrl(): string {
  const base = (import.meta.env.BASE_URL || '/').trim();
  return base.endsWith('/') ? base : `${base}/`;
}

/** Parse the source code from a "Name|SOURCE" monster ID */
export function parseMonsterSource(monsterId: string): string | null {
  const idx = monsterId.lastIndexOf('|');
  if (idx < 0 || idx === monsterId.length - 1) return null;
  const raw = monsterId.slice(idx + 1).trim();
  if (!raw) return null;
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_');
}

/** Lazy-load and cache `public/data/monsters-index.json` on first use (never fetched on app boot) */
export async function loadMonsterIndex(): Promise<MonsterIndexEntry[]> {
  if (monsterIndexCache) return monsterIndexCache;
  if (monsterIndexPromise) return monsterIndexPromise;

  const url = `${getDataBaseUrl()}data/monsters-index.json`;
  monsterIndexPromise = fetch(url)
    .then(async (res) => {
      if (!res.ok) {
        throw new Error(`Failed to load monster index (${res.status} ${res.statusText}).`);
      }
      const data = (await res.json()) as MonsterIndexEntry[];
      const list = Array.isArray(data) ? data : [];
      monsterIndexCache = list;
      return list;
    })
    .catch((err) => {
      monsterIndexPromise = null;
      throw err;
    });

  return monsterIndexPromise;
}

/** Lazy-load and cache `public/data/monsters/${source}.json` and return the full stat block */
export async function loadMonsterStatBlock(monsterId: string): Promise<MonsterStatBlock | null> {
  const sourceKey = parseMonsterSource(monsterId);
  if (!sourceKey) return null;

  const cachedChunk = sourceChunkCache.get(sourceKey);
  if (cachedChunk) {
    return cachedChunk[monsterId] ?? null;
  }

  let promise = sourceChunkPromises.get(sourceKey);
  if (!promise) {
    const url = `${getDataBaseUrl()}data/monsters/${encodeURIComponent(sourceKey)}.json`;
    promise = fetch(url)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(
            `Failed to load monster source "${sourceKey}" (${res.status} ${res.statusText}).`
          );
        }
        const chunk = (await res.json()) as Record<string, MonsterStatBlock>;
        const safeChunk = chunk && typeof chunk === 'object' ? chunk : {};
        sourceChunkCache.set(sourceKey, safeChunk);
        return safeChunk;
      })
      .catch((err) => {
        sourceChunkPromises.delete(sourceKey);
        throw err;
      });
    sourceChunkPromises.set(sourceKey, promise);
  }

  const chunk = await promise;
  return chunk[monsterId] ?? null;
}

/** Roll a standard 5e HP dice formula such as "2d6", "20d10 + 40", or "4d8 - 4" (clamped >= 1 HP) */
export function rollMonsterHpFormula(formula: string | undefined, fallbackAverage: number): number {
  if (!formula || !formula.trim()) return Math.max(1, Math.floor(fallbackAverage));
  const cleaned = formula.replace(/\s+/g, '');
  const match = cleaned.match(/^(\d+)d(\d+)([+-]\d+)?$/i);
  if (!match) return Math.max(1, Math.floor(fallbackAverage));

  const count = Math.min(200, Math.max(1, Number(match[1]) || 1));
  const sides = Math.min(1000, Math.max(2, Number(match[2]) || 6));
  const bonus = match[3] ? Number(match[3]) || 0 : 0;

  let total = bonus;
  for (let i = 0; i < count; i++) {
    total += Math.floor(Math.random() * sides) + 1;
  }
  return Math.max(1, total);
}

/** Convert CR strings ("0", "1/8", "1/4", "1/2", "1".."30") into sortable numeric values */
export function parseCrNumeric(cr: string): number {
  const trimmed = cr.trim();
  if (!trimmed || trimmed === '—' || trimmed === '-') return -1;
  if (trimmed.includes('/')) {
    const [num, den] = trimmed.split('/').map(Number);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) return num / den;
    return -1;
  }
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : -1;
}
