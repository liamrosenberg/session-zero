import { useCallback, useEffect, useRef, useState } from 'react';
import type { MonsterStatBlock } from '../types/monster';
import { loadMonsterStatBlock } from '../data/monsters';

export interface StatBlockTarget {
  /** Unique UI target key (e.g. combatant ID, companion ID, or monsterId) */
  key: string;
  /** Monster index ID passed to `loadMonsterStatBlock` */
  monsterId: string;
  /** Optional display name (e.g. custom companion name) */
  name?: string;
}

export interface OpenStatBlockOptions {
  /** If true and `target.key` is already open, closes the stat block instead */
  toggle?: boolean;
  /** Optional debounce delay in ms (useful for keyboard/hover preview lists) */
  debounceMs?: number;
}

export interface UseLazyMonsterStatBlockResult<T extends StatBlockTarget> {
  activeTarget: T | null;
  activeMonsterId: string | null;
  statBlock: MonsterStatBlock | null;
  loading: boolean;
  loadingMonsterId: string | null;
  error: string | null;
  openStatBlock: (target: T, options?: OpenStatBlockOptions) => void;
  closeStatBlock: () => void;
  updateActiveTarget: (updater: (prev: T | null) => T | null) => void;
  getCachedStatBlock: (monsterId: string) => MonsterStatBlock | null | undefined;
}

/**
 * Race-condition-safe lazy loader + in-memory cache for full monster stat blocks.
 * Discards stale async responses from rapid clicks via a monotonic sequence counter
 * and reuses already-loaded blocks immediately without re-fetching.
 */
export function useLazyMonsterStatBlock<T extends StatBlockTarget = StatBlockTarget>(): UseLazyMonsterStatBlockResult<T> {
  const [activeTarget, setActiveTarget] = useState<T | null>(null);
  const [cache, setCache] = useState<Record<string, MonsterStatBlock | null>>({});
  const [loadingMonsterId, setLoadingMonsterId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeTargetRef = useRef<T | null>(null);
  activeTargetRef.current = activeTarget;
  const cacheRef = useRef<Record<string, MonsterStatBlock | null>>(cache);
  cacheRef.current = cache;
  const seqRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  const clearPendingTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const closeStatBlock = useCallback(() => {
    clearPendingTimer();
    seqRef.current += 1;
    setActiveTarget(null);
    setLoadingMonsterId(null);
    setError(null);
  }, []);

  const fetchMonsterNow = useCallback((monsterId: string) => {
    clearPendingTimer();
    if (monsterId in cacheRef.current) {
      setLoadingMonsterId(null);
      setError(null);
      return;
    }
    const seq = seqRef.current + 1;
    seqRef.current = seq;
    setLoadingMonsterId(monsterId);
    setError(null);

    void loadMonsterStatBlock(monsterId)
      .then((block) => {
        if (!mountedRef.current || seqRef.current !== seq) return;
        setCache((prev) => {
          const next = { ...prev, [monsterId]: block };
          cacheRef.current = next;
          return next;
        });
      })
      .catch((err) => {
        if (!mountedRef.current || seqRef.current !== seq) return;
        setError(err instanceof Error ? err.message : 'Failed to load stat block.');
      })
      .finally(() => {
        if (mountedRef.current && seqRef.current === seq) {
          setLoadingMonsterId(null);
        }
      });
  }, []);

  const openStatBlock = useCallback(
    (target: T, options?: OpenStatBlockOptions) => {
      if (options?.toggle && activeTargetRef.current?.key === target.key) {
        closeStatBlock();
        return;
      }
      clearPendingTimer();
      setActiveTarget(target);
      setError(null);

      if (target.monsterId in cacheRef.current) {
        setLoadingMonsterId(null);
        return;
      }

      const delay = options?.debounceMs ?? 0;
      if (delay > 0) {
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          fetchMonsterNow(target.monsterId);
        }, delay);
      } else {
        fetchMonsterNow(target.monsterId);
      }
    },
    [closeStatBlock, fetchMonsterNow]
  );

  const updateActiveTarget = useCallback((updater: (prev: T | null) => T | null) => {
    setActiveTarget(updater);
  }, []);

  const getCachedStatBlock = useCallback(
    (monsterId: string) => cache[monsterId],
    [cache]
  );

  const activeMonsterId = activeTarget?.monsterId ?? null;
  const statBlock = activeMonsterId ? cache[activeMonsterId] ?? null : null;
  const loading = Boolean(activeMonsterId && loadingMonsterId === activeMonsterId);

  return {
    activeTarget,
    activeMonsterId,
    statBlock,
    loading,
    loadingMonsterId,
    error,
    openStatBlock,
    closeStatBlock,
    updateActiveTarget,
    getCachedStatBlock,
  };
}
