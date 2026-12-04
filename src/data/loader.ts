import type {
  CompendiumBackground,
  CompendiumClass,
  CompendiumData,
  CompendiumFeat,
  CompendiumManifest,
  CompendiumOptionalFeature,
  CompendiumSpell,
} from '../types/compendium';

let cachedCompendium: CompendiumData | null = null;

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load ${url} (HTTP ${res.status})`);
  }
  return res.json() as Promise<T>;
}

/** Load the split static JSON files from `public/data/` in parallel */
export async function loadCompendiumData(): Promise<CompendiumData> {
  if (cachedCompendium) return cachedCompendium;

  const base = import.meta.env.BASE_URL ?? '/';
  const prefix = `${base.endsWith('/') ? base : `${base}/`}data`;

  const [manifest, classes, backgrounds, feats, spells, optionalFeatures] = await Promise.all([
    fetchJson<CompendiumManifest>(`${prefix}/manifest.json`),
    fetchJson<CompendiumClass[]>(`${prefix}/classes.json`),
    fetchJson<CompendiumBackground[]>(`${prefix}/backgrounds.json`),
    fetchJson<CompendiumFeat[]>(`${prefix}/feats.json`),
    fetchJson<CompendiumSpell[]>(`${prefix}/spells.json`),
    fetchJson<CompendiumOptionalFeature[]>(`${prefix}/optionalfeatures.json`),
  ]);

  cachedCompendium = {
    manifest,
    classes,
    backgrounds,
    feats,
    spells,
    optionalFeatures,
  };

  return cachedCompendium;
}
