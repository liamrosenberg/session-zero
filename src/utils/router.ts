export const PLAY_MODE_TABS = [
  'all',
  'combat',
  'spellcasting',
  'inventory',
  'notes',
  'features',
] as const;

export type PlayModeTab = (typeof PLAY_MODE_TABS)[number];

export function normalizePlayModeTab(tab?: string | null): PlayModeTab {
  if (!tab) return 'all';
  const lower = tab.trim().toLowerCase();
  return (PLAY_MODE_TABS as readonly string[]).includes(lower)
    ? (lower as PlayModeTab)
    : 'all';
}

export type CampaignRouteSection = 'party' | 'initiative' | 'hub';

export type AppRoute =
  | { view: 'home' }
  | { view: 'character'; characterId: string; mode: 'play'; tab?: string }
  | { view: 'character'; characterId: string; mode: 'edit' }
  | { view: 'campaign'; campaignId: string; section: CampaignRouteSection }
  | {
      view: 'campaign-character';
      campaignId: string;
      characterId: string;
      mode: 'play';
      tab?: string;
    }
  | {
      view: 'campaign-character';
      campaignId: string;
      characterId: string;
      mode: 'edit';
    }
  | { view: 'join'; code: string }
  | { view: 'not-found'; pathname: string };

const AUTH_OR_SHARE_QUERY_KEYS = [
  'code',
  'error',
  'error_code',
  'error_description',
  'token_hash',
  'share',
] as const;

const AUTH_HASH_PATTERN = /(?:^|[#&])(access_token|refresh_token|error|error_description)=/i;

function safeDecodeSegment(segment: string): string | null {
  try {
    const decoded = decodeURIComponent(segment);
    return decoded.length > 0 ? decoded : null;
  } catch {
    return null;
  }
}

function normalizeTabParam(search: string): string | undefined {
  if (!search) return undefined;
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  const raw = params.get('tab')?.trim();
  return raw ? raw : undefined;
}

/**
 * Returns true if the current URL carries Supabase auth callback parameters
 * (`?code=...`, `#access_token=...`, `#error=...`) or legacy `?share=...` links
 * that must not be stripped automatically during initial boot.
 */
export function hasPreservedAuthOrShareParams(search: string, hash = ''): boolean {
  if (hash && AUTH_HASH_PATTERN.test(hash)) {
    return true;
  }
  if (!search) return false;
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  return AUTH_OR_SHARE_QUERY_KEYS.some((key) => params.has(key));
}

/** Parse a pathname + optional query string into a typed AppRoute. */
export function parseRoute(pathname: string, search = ''): AppRoute {
  const rawPath = pathname || '/';
  const normalized = rawPath.length > 1 ? rawPath.replace(/\/+$/, '') : rawPath;

  if (normalized === '' || normalized === '/') {
    return { view: 'home' };
  }

  const segments = normalized.split('/').filter(Boolean);
  const tab = normalizeTabParam(search);

  // /character/:characterId[/edit]
  if (segments[0] === 'character') {
    if (segments.length === 2) {
      const characterId = safeDecodeSegment(segments[1]);
      if (!characterId) return { view: 'not-found', pathname: rawPath };
      return tab
        ? { view: 'character', characterId, mode: 'play', tab }
        : { view: 'character', characterId, mode: 'play' };
    }
    if (segments.length === 3 && segments[2] === 'edit') {
      const characterId = safeDecodeSegment(segments[1]);
      if (!characterId) return { view: 'not-found', pathname: rawPath };
      return { view: 'character', characterId, mode: 'edit' };
    }
    return { view: 'not-found', pathname: rawPath };
  }

  // /campaign/:campaignId[/initiative | /hub | /character/:characterId[/edit]]
  if (segments[0] === 'campaign') {
    if (segments.length < 2) {
      return { view: 'not-found', pathname: rawPath };
    }
    const campaignId = safeDecodeSegment(segments[1]);
    if (!campaignId) return { view: 'not-found', pathname: rawPath };

    if (segments.length === 2) {
      return { view: 'campaign', campaignId, section: 'party' };
    }
    if (segments.length === 3) {
      if (segments[2] === 'initiative') {
        return { view: 'campaign', campaignId, section: 'initiative' };
      }
      if (segments[2] === 'hub') {
        return { view: 'campaign', campaignId, section: 'hub' };
      }
      return { view: 'not-found', pathname: rawPath };
    }
    if (segments[2] === 'character') {
      if (segments.length === 4) {
        const characterId = safeDecodeSegment(segments[3]);
        if (!characterId) return { view: 'not-found', pathname: rawPath };
        return tab
          ? { view: 'campaign-character', campaignId, characterId, mode: 'play', tab }
          : { view: 'campaign-character', campaignId, characterId, mode: 'play' };
      }
      if (segments.length === 5 && segments[4] === 'edit') {
        const characterId = safeDecodeSegment(segments[3]);
        if (!characterId) return { view: 'not-found', pathname: rawPath };
        return { view: 'campaign-character', campaignId, characterId, mode: 'edit' };
      }
    }
    return { view: 'not-found', pathname: rawPath };
  }

  // /join/:code
  if (segments[0] === 'join' && segments.length === 2) {
    const code = safeDecodeSegment(segments[1])?.trim();
    if (!code) return { view: 'not-found', pathname: rawPath };
    return { view: 'join', code };
  }

  return { view: 'not-found', pathname: rawPath };
}

/** Serialize an AppRoute into a canonical root-relative URL path (+ optional ?tab= query). */
export function buildPath(route: AppRoute): string {
  switch (route.view) {
    case 'home':
      return '/';
    case 'character': {
      const id = encodeURIComponent(route.characterId);
      if (route.mode === 'edit') {
        return `/character/${id}/edit`;
      }
      const tab = route.tab?.trim();
      return tab && tab !== 'all'
        ? `/character/${id}?tab=${encodeURIComponent(tab)}`
        : `/character/${id}`;
    }
    case 'campaign': {
      const id = encodeURIComponent(route.campaignId);
      if (route.section === 'initiative') return `/campaign/${id}/initiative`;
      if (route.section === 'hub') return `/campaign/${id}/hub`;
      return `/campaign/${id}`;
    }
    case 'campaign-character': {
      const campId = encodeURIComponent(route.campaignId);
      const charId = encodeURIComponent(route.characterId);
      if (route.mode === 'edit') {
        return `/campaign/${campId}/character/${charId}/edit`;
      }
      const tab = route.tab?.trim();
      return tab && tab !== 'all'
        ? `/campaign/${campId}/character/${charId}?tab=${encodeURIComponent(tab)}`
        : `/campaign/${campId}/character/${charId}`;
    }
    case 'join':
      return `/join/${encodeURIComponent(route.code.trim())}`;
    case 'not-found':
      return route.pathname || '/';
  }
}

/** Build a full shareable URL for a given route using the browser origin (or explicit origin). */
export function buildAbsoluteUrl(route: AppRoute, origin?: string): string {
  const path = buildPath(route);
  const resolvedOrigin =
    origin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  return `${resolvedOrigin}${path}`;
}

export interface NavigateOptions {
  replace?: boolean;
  /** When true, avoids clobbering active Supabase auth/OAuth or ?share= parameters. */
  preserveAuthParams?: boolean;
}

/**
 * Update browser history via pushState/replaceState without full page reload.
 * Returns true if history was updated, false if skipped or unchanged.
 */
export function navigateTo(route: AppRoute, options: NavigateOptions = {}): boolean {
  if (typeof window === 'undefined' || !window.history) return false;
  const { replace = false, preserveAuthParams = replace } = options;

  if (
    preserveAuthParams &&
    hasPreservedAuthOrShareParams(window.location.search, window.location.hash)
  ) {
    return false;
  }

  const nextUrl = buildPath(route);
  const currentUrl = `${window.location.pathname}${window.location.search}`;
  if (currentUrl === nextUrl) {
    return false;
  }

  if (replace) {
    window.history.replaceState(null, '', nextUrl);
  } else {
    window.history.pushState(null, '', nextUrl);
  }
  return true;
}

/**
 * Returns true for plain unmodified primary-button clicks on an anchor element.
 * Modifier clicks (Ctrl/Cmd/Shift/Alt) or middle-clicks return false so the browser
 * handles opening the link in a new tab natively.
 */
export function isPlainLeftClick(event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): boolean {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}
