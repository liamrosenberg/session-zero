export interface CompactCastingTime {
  short: string;
  hasTrigger: boolean;
}

/**
 * Formats a spell's raw casting time for compact single-line display in collapsed rows.
 * Long conditional trigger clauses (e.g., 2024 Smite bonus-action triggers or Reaction triggers)
 * collapse to their concise base timing with a trailing `*` (`1 bonus*`, `1 reaction*`), while the
 * full raw text remains accessible via hover title and the expanded spell details panel.
 */
export function formatCompactCastingTime(raw: string): CompactCastingTime {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { short: '', hasTrigger: false };
  }

  const inlineTriggerMatch = trimmed.match(
    /^(1\s+(?:bonus(?:\s+action)?|reaction|action))\s+(?:which|when|that|if|taken)\b/i
  );
  if (inlineTriggerMatch) {
    return { short: `${inlineTriggerMatch[1].trim()}*`, hasTrigger: true };
  }

  const commaIdx = trimmed.indexOf(',');
  if (commaIdx !== -1) {
    const base = trimmed.slice(0, commaIdx).trim();
    const rest = trimmed.slice(commaIdx + 1).trim();
    if (base && rest) {
      return { short: `${base}*`, hasTrigger: true };
    }
  }

  const semicolonIdx = trimmed.indexOf(';');
  if (semicolonIdx !== -1) {
    const base = trimmed.slice(0, semicolonIdx).trim();
    const rest = trimmed.slice(semicolonIdx + 1).trim();
    if (base && rest) {
      return { short: `${base}*`, hasTrigger: true };
    }
  }

  return { short: trimmed, hasTrigger: false };
}
