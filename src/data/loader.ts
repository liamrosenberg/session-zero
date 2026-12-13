import type {
  CompendiumBackground,
  CompendiumClass,
  CompendiumData,
  CompendiumFeat,
  CompendiumItem,
  CompendiumManifest,
  CompendiumOptionalFeature,
  CompendiumRace,
  CompendiumSpell,
} from '../types/compendium';
import { registerManifestSourceLabels } from './sources';

export type CompendiumLoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface CompendiumLoadSnapshot {
  status: CompendiumLoadStatus;
  data: CompendiumData | null;
  error: string | null;
}

let cachedCompendium: CompendiumData | null = null;
let inFlightLoad: Promise<CompendiumData> | null = null;
let loadStatus: CompendiumLoadStatus = 'idle';
let lastLoadError: string | null = null;
const loadListeners = new Set<() => void>();

function notifyCompendiumLoadListeners(): void {
  for (const listener of loadListeners) {
    try {
      listener();
    } catch {
      // ignore subscriber errors
    }
  }
}

export function getCompendiumSnapshot(): CompendiumLoadSnapshot {
  return {
    status: loadStatus,
    data: cachedCompendium,
    error: lastLoadError,
  };
}

export function subscribeToCompendiumLoad(listener: () => void): () => void {
  loadListeners.add(listener);
  return () => {
    loadListeners.delete(listener);
  };
}

/** Test-only helper to clear singleton loader cache/state between Vitest cases. */
export function resetCompendiumLoaderForTests(): void {
  cachedCompendium = null;
  inFlightLoad = null;
  loadStatus = 'idle';
  lastLoadError = null;
  loadListeners.clear();
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load ${url} (HTTP ${res.status})`);
  }
  return res.json() as Promise<T>;
}

/**
 * Fetch an optional JSON asset that may legitimately be absent (HTTP 404).
 * Transient network or 5xx errors still reject so a failed load is never
 * permanently cached with missing data.
 */
async function fetchOptionalJson<T>(url: string, fallback: T): Promise<T> {
  const res = await fetch(url);
  if (res.status === 404) {
    return fallback;
  }
  if (!res.ok) {
    throw new Error(`Failed to load ${url} (HTTP ${res.status})`);
  }
  return res.json() as Promise<T>;
}

/** Load the split static JSON files from `public/data/` in parallel (deduplicated singleton with clean retry on failure) */
export async function loadCompendiumData(): Promise<CompendiumData> {
  if (cachedCompendium) return cachedCompendium;
  if (inFlightLoad) return inFlightLoad;

  loadStatus = 'loading';
  lastLoadError = null;
  notifyCompendiumLoadListeners();

  const base = import.meta.env.BASE_URL ?? '/';
  const prefix = `${base.endsWith('/') ? base : `${base}/`}data`;

  const loadPromise = Promise.all([
    fetchJson<CompendiumManifest>(`${prefix}/manifest.json`),
    fetchJson<CompendiumClass[]>(`${prefix}/classes.json`),
    fetchJson<CompendiumRace[]>(`${prefix}/races.json`),
    fetchJson<CompendiumBackground[]>(`${prefix}/backgrounds.json`),
    fetchJson<CompendiumFeat[]>(`${prefix}/feats.json`),
    fetchJson<CompendiumSpell[]>(`${prefix}/spells.json`),
    fetchJson<CompendiumOptionalFeature[]>(`${prefix}/optionalfeatures.json`),
    fetchJson<CompendiumItem[]>(`${prefix}/items.json`),
    fetchOptionalJson<CompendiumItem[]>(`${prefix}/magic-items.json`, []),
  ]).then(
    ([
      manifest,
      classes,
      races,
      backgrounds,
      feats,
      spells,
      optionalFeatures,
      items,
      magicItems,
    ]) => {
      registerManifestSourceLabels(manifest.sourceLabels);
      const data: CompendiumData = {
        manifest,
        classes,
        races,
        backgrounds,
        feats,
        spells,
        optionalFeatures,
        items: [...items, ...magicItems],
      };
      cachedCompendium = data;
      loadStatus = 'ready';
      lastLoadError = null;
      if (inFlightLoad === loadPromise) {
        inFlightLoad = null;
      }
      notifyCompendiumLoadListeners();
      return data;
    },
    (err: unknown) => {
      // Clear failed promise immediately so subsequent Retry calls perform a fresh fetch
      if (inFlightLoad === loadPromise) {
        inFlightLoad = null;
      }
      loadStatus = 'error';
      lastLoadError =
        err instanceof Error ? err.message : 'Failed to load compendium data.';
      notifyCompendiumLoadListeners();
      throw err;
    }
  );

  inFlightLoad = loadPromise;
  return loadPromise;
}
