import { useEffect, useMemo, useState } from 'react';
import type { MonsterIndexEntry } from '../types/monster';
import { loadMonsterIndex } from '../data/monsters';
import { buildBestiarySourceSet, isSourceAllowed } from '../data/sources';
import { filterAndRankBySearch } from '../utils/search';

function parseCrValue(cr: string): number {
  const trimmed = cr.trim();
  if (trimmed === '1/8') return 0.125;
  if (trimmed === '1/4') return 0.25;
  if (trimmed === '1/2') return 0.5;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : Number.POSITIVE_INFINITY;
}

export interface UseMonsterIndexOptions {
  /** Only fetches monsters-index.json and runs filtering/ranking when enabled is true */
  enabled: boolean;
  /** Campaign or user allowed source codes (null/undefined = all sources) */
  allowedSources?: string[] | null;
  /** When true, bypasses allowedSources filtering ("All Sources" toggle) */
  ignoreSourceFilter?: boolean;
  /** Search query string */
  search?: string;
  /** Optional creature type filter (case-insensitive substring match) */
  typeFilter?: string | string[];
  /** Optional maximum Challenge Rating (numeric, e.g. 0, 0.25, 0.5, 1) */
  maxCr?: number;
  /** When explicitly false, excludes creatures with a Fly speed */
  allowFlySpeed?: boolean;
  /** Optional extra domain filter predicate (e.g. Wild Shape or Wild Companion rules) */
  customFilter?: (entry: MonsterIndexEntry) => boolean;
  /** Maximum number of ranked results to return */
  limit?: number;
  /** Custom secondary search text extractor (defaults to type + size + source) */
  getSecondary?: (entry: MonsterIndexEntry) => string;
  /** Whether to boost direct CR / source code queries (default true) */
  useDomainScore?: boolean;
}

export interface UseMonsterIndexResult {
  monsters: MonsterIndexEntry[] | null;
  filteredMonsters: MonsterIndexEntry[];
  loading: boolean;
  error: string | null;
  allowedSourceSet: Set<string> | null;
}

const DEFAULT_SECONDARY = (m: MonsterIndexEntry) => `${m.type} ${m.size} ${m.source}`;

const MONSTER_DOMAIN_SCORE = (m: MonsterIndexEntry, rawLower: string): number => {
  const crQuery = rawLower.startsWith('cr ') ? rawLower.slice(3).trim() : rawLower;
  if (m.cr.toLowerCase() === crQuery || `cr ${m.cr.toLowerCase()}` === rawLower) return 480;
  if (m.source.toLowerCase() === rawLower) return 380;
  return -1;
};

/**
 * Shared lazy loader + source/type/CR/search filter for `monsters-index.json`.
 * Preserves closed-picker gating: skips loading, filtering, and sorting when `enabled` is false.
 */
export function useMonsterIndex({
  enabled,
  allowedSources = null,
  ignoreSourceFilter = false,
  search = '',
  typeFilter,
  maxCr,
  allowFlySpeed,
  customFilter,
  limit,
  getSecondary = DEFAULT_SECONDARY,
  useDomainScore = true,
}: UseMonsterIndexOptions): UseMonsterIndexResult {
  const [monsters, setMonsters] = useState<MonsterIndexEntry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || monsters !== null) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    void loadMonsterIndex()
      .then((list) => {
        if (!cancelled) setMonsters(list);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load monster index.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, monsters]);

  const allowedSourceSet = useMemo(
    () => buildBestiarySourceSet(allowedSources),
    [allowedSources]
  );

  const normalizedTypeFilters = useMemo(() => {
    if (!typeFilter) return null;
    const arr = Array.isArray(typeFilter) ? typeFilter : [typeFilter];
    const clean = arr.map((t) => t.trim().toLowerCase()).filter(Boolean);
    return clean.length > 0 ? clean : null;
  }, [typeFilter]);

  const filteredMonsters = useMemo(() => {
    if (!enabled || !monsters || limit === 0) return [];
    const enforceSources = Boolean(allowedSourceSet && !ignoreSourceFilter);

    const pool = monsters.filter((m) => {
      if (enforceSources && allowedSourceSet && !isSourceAllowed(m.source, allowedSourceSet)) {
        return false;
      }
      if (normalizedTypeFilters) {
        const typeLower = m.type.toLowerCase();
        if (!normalizedTypeFilters.some((tf) => typeLower.includes(tf))) return false;
      }
      if (maxCr !== undefined && parseCrValue(m.cr) > maxCr) {
        return false;
      }
      if (allowFlySpeed === false && /\bfly\b/i.test(m.speed ?? '')) {
        return false;
      }
      if (customFilter && !customFilter(m)) {
        return false;
      }
      return true;
    });

    return filterAndRankBySearch(pool, search, (m) => m.name, {
      getSecondary,
      getDomainScore: useDomainScore ? MONSTER_DOMAIN_SCORE : undefined,
      limit,
    });
  }, [
    enabled,
    monsters,
    allowedSourceSet,
    ignoreSourceFilter,
    normalizedTypeFilters,
    maxCr,
    allowFlySpeed,
    customFilter,
    search,
    getSecondary,
    useDomainScore,
    limit,
  ]);

  return {
    monsters,
    filteredMonsters,
    loading,
    error,
    allowedSourceSet,
  };
}
