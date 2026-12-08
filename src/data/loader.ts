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

let cachedCompendium: CompendiumData | null = null;
let inFlightLoad: Promise<CompendiumData> | null = null;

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

/** Load the split static JSON files from `public/data/` in parallel */
export async function loadCompendiumData(): Promise<CompendiumData> {
  if (cachedCompendium) return cachedCompendium;
  if (inFlightLoad) return inFlightLoad;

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
      return data;
    }
  );

  inFlightLoad = loadPromise;
  loadPromise.finally(() => {
    if (inFlightLoad === loadPromise) {
      inFlightLoad = null;
    }
  });

  return loadPromise;
}
