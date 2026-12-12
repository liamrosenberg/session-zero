/**
 * Shared username list sanitizer used across character normalization,
 * character editor permissions, and campaign editor/member lists.
 * Trims whitespace, strips leading `@`, deduplicates case-insensitively,
 * and optionally excludes a specific owner/DM username.
 */
export function normalizeUsernameList(
  raw: unknown,
  excludeUsername?: string | null
): string[] {
  if (!Array.isArray(raw)) return [];
  const excludedLower = excludeUsername?.trim().toLowerCase() ?? '';
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const cleaned = entry.trim().replace(/^@+/, '');
    if (!cleaned) continue;
    const lower = cleaned.toLowerCase();
    if (excludedLower && lower === excludedLower) continue;
    if (seen.has(lower)) continue;
    seen.add(lower);
    result.push(cleaned);
  }
  return result;
}
