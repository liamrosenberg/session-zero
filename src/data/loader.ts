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

  const [
    manifest,
    classes,
    races,
    backgrounds,
    feats,
    spells,
    optionalFeatures,
    items,
    magicItems,
  ] = await Promise.all([
    fetchJson<CompendiumManifest>(`${prefix}/manifest.json`),
    fetchJson<CompendiumClass[]>(`${prefix}/classes.json`),
    fetchJson<CompendiumRace[]>(`${prefix}/races.json`),
    fetchJson<CompendiumBackground[]>(`${prefix}/backgrounds.json`),
    fetchJson<CompendiumFeat[]>(`${prefix}/feats.json`),
    fetchJson<CompendiumSpell[]>(`${prefix}/spells.json`),
    fetchJson<CompendiumOptionalFeature[]>(`${prefix}/optionalfeatures.json`),
    fetchJson<CompendiumItem[]>(`${prefix}/items.json`),
    fetchJson<CompendiumItem[]>(`${prefix}/magic-items.json`).catch(() => [] as CompendiumItem[]),
  ]);

  cachedCompendium = {
    manifest,
    classes,
    races,
    backgrounds,
    feats,
    spells,
    optionalFeatures,
    items: [...items, ...magicItems],
  };

  return cachedCompendium;
}
