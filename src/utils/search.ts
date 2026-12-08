/**
 * Shared search normalization and relevance ranking utilities.
 *
 * Strips apostrophes/smart quotes (`Tasha's` -> `tashas`, `Devil's Sight` -> `devils sight`),
 * folds hyphens and punctuation to spaces (`Yuan-ti` -> `yuan ti`, `Will-o'-Wisp` -> `will o wisp`,
 * `Two-Weapon Fighting` -> `two weapon fighting`), supports multi-token AND queries and compact
 * fallback (`yuanti` -> `yuan ti`), and ranks exact > prefix > word-boundary > substring > token
 * matches BEFORE any result slicing.
 */

export function normalizeSearchText(text: string): string {
  if (!text) return '';
  return text
    .toLowerCase()
    .replace(/['’‘`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function compactSearchText(normalized: string): string {
  return normalized.replace(/\s+/g, '');
}

export function scoreNormalizedMatch(
  normTitle: string,
  normQuery: string,
  queryTokens: string[],
  normSecondary?: string
): number {
  if (!normQuery) return 0;

  if (normTitle === normQuery) return 1000;
  if (normTitle.startsWith(normQuery)) return 850;
  if (normTitle.includes(` ${normQuery}`)) return 700;
  if (normTitle.includes(normQuery)) return 550;

  const compactQuery = compactSearchText(normQuery);
  if (compactQuery.length >= 3) {
    const compactTitle = compactSearchText(normTitle);
    if (compactTitle === compactQuery) return 960;
    if (compactTitle.startsWith(compactQuery)) return 820;
    if (compactTitle.includes(compactQuery)) return 520;
  }

  if (queryTokens.length > 1) {
    const allInTitle = queryTokens.every((tok) => normTitle.includes(tok));
    if (allInTitle) {
      return normTitle.startsWith(queryTokens[0]) ? 480 : 440;
    }
    if (normSecondary) {
      const allInEither = queryTokens.every(
        (tok) => normTitle.includes(tok) || normSecondary.includes(tok)
      );
      if (allInEither) return 240;
    }
    return -1;
  }

  if (normSecondary && normSecondary.includes(normQuery)) {
    return 200;
  }

  return -1;
}

export function scoreSearchMatch(
  title: string,
  query: string,
  secondary?: string
): number {
  const normQuery = normalizeSearchText(query);
  if (!normQuery) return 0;
  const tokens = normQuery.split(' ').filter(Boolean);
  const normTitle = normalizeSearchText(title);
  const normSecondary = secondary ? normalizeSearchText(secondary) : undefined;
  return scoreNormalizedMatch(normTitle, normQuery, tokens, normSecondary);
}

export function matchesSearchQuery(
  title: string,
  query: string,
  secondary?: string
): boolean {
  const normQuery = normalizeSearchText(query);
  if (!normQuery) return true;
  return scoreSearchMatch(title, query, secondary) >= 0;
}

export interface RankSearchOptions<T> {
  getSecondary?: (item: T) => string | undefined;
  /** Optional extra score for domain-specific matches (e.g. exact CR "1/4" or source code "XMM").
   *  Return > 0 to allow matching even when title/secondary didn't match, or 0 for no extra score. */
  getDomainScore?: (item: T, rawQueryLower: string, normQuery: string) => number;
  /** Optional small tie-break boost (e.g. active edition boost) applied only to matched items */
  getBoost?: (item: T) => number;
  limit?: number;
}

export function filterAndRankBySearch<T>(
  items: T[],
  query: string,
  getTitle: (item: T) => string,
  options?: RankSearchOptions<T>
): T[] {
  const rawLower = query.trim().toLowerCase();
  const normQuery = normalizeSearchText(query);
  if (!rawLower && !normQuery) {
    return options?.limit !== undefined ? items.slice(0, options.limit) : items;
  }

  const tokens = normQuery ? normQuery.split(' ').filter(Boolean) : [];
  const scored: Array<{ item: T; score: number; title: string }> = [];

  for (const item of items) {
    const title = getTitle(item);
    const normTitle = normalizeSearchText(title);
    const secondary = options?.getSecondary ? options.getSecondary(item) : undefined;
    const normSecondary = secondary ? normalizeSearchText(secondary) : undefined;

    let score = normQuery
      ? scoreNormalizedMatch(normTitle, normQuery, tokens, normSecondary)
      : -1;

    if (options?.getDomainScore) {
      const domainScore = options.getDomainScore(item, rawLower, normQuery);
      if (domainScore > score) {
        score = domainScore;
      }
    }

    if (score < 0) continue;
    const boost = options?.getBoost ? options.getBoost(item) : 0;
    scored.push({ item, score: score + boost, title });
  }

  scored.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  const result = scored.map((s) => s.item);
  return options?.limit !== undefined ? result.slice(0, options.limit) : result;
}
