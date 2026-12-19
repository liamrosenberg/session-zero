import { describe, expect, it } from 'vitest';
import {
  buildAbsoluteUrl,
  buildPath,
  hasPreservedAuthOrShareParams,
  isPlainLeftClick,
  parseRoute,
  type AppRoute,
} from './router';

describe('src/utils/router.ts', () => {
  it('parses and builds root home route', () => {
    expect(parseRoute('/')).toEqual({ view: 'home' });
    expect(parseRoute('')).toEqual({ view: 'home' });
    expect(buildPath({ view: 'home' })).toBe('/');
  });

  it('round-trips standalone character play, edit, and ?tab= routes', () => {
    const playRoute: AppRoute = { view: 'character', characterId: 'char-123', mode: 'play' };
    expect(buildPath(playRoute)).toBe('/character/char-123');
    expect(parseRoute('/character/char-123')).toEqual(playRoute);

    const playWithTab: AppRoute = {
      view: 'character',
      characterId: 'char-123',
      mode: 'play',
      tab: 'spellcasting',
    };
    expect(buildPath(playWithTab)).toBe('/character/char-123?tab=spellcasting');
    expect(parseRoute('/character/char-123', '?tab=spellcasting')).toEqual(playWithTab);

    // Default "all" tab omits query string for cleaner canonical URLs
    expect(
      buildPath({ view: 'character', characterId: 'char-123', mode: 'play', tab: 'all' })
    ).toBe('/character/char-123');

    const editRoute: AppRoute = { view: 'character', characterId: 'char-123', mode: 'edit' };
    expect(buildPath(editRoute)).toBe('/character/char-123/edit');
    expect(parseRoute('/character/char-123/edit')).toEqual(editRoute);
    // Edit route ignores ?tab=
    expect(parseRoute('/character/char-123/edit', '?tab=combat')).toEqual(editRoute);
  });

  it('round-trips campaign party, initiative, hub, and nested campaign-character routes', () => {
    const party: AppRoute = { view: 'campaign', campaignId: 'camp-1', section: 'party' };
    expect(buildPath(party)).toBe('/campaign/camp-1');
    expect(parseRoute('/campaign/camp-1')).toEqual(party);

    const initiative: AppRoute = { view: 'campaign', campaignId: 'camp-1', section: 'initiative' };
    expect(buildPath(initiative)).toBe('/campaign/camp-1/initiative');
    expect(parseRoute('/campaign/camp-1/initiative')).toEqual(initiative);

    const hub: AppRoute = { view: 'campaign', campaignId: 'camp-1', section: 'hub' };
    expect(buildPath(hub)).toBe('/campaign/camp-1/hub');
    expect(parseRoute('/campaign/camp-1/hub')).toEqual(hub);

    const nestedPlay: AppRoute = {
      view: 'campaign-character',
      campaignId: 'camp-1',
      characterId: 'hero-9',
      mode: 'play',
      tab: 'inventory',
    };
    expect(buildPath(nestedPlay)).toBe('/campaign/camp-1/character/hero-9?tab=inventory');
    expect(parseRoute('/campaign/camp-1/character/hero-9', '?tab=inventory')).toEqual(nestedPlay);

    const nestedEdit: AppRoute = {
      view: 'campaign-character',
      campaignId: 'camp-1',
      characterId: 'hero-9',
      mode: 'edit',
    };
    expect(buildPath(nestedEdit)).toBe('/campaign/camp-1/character/hero-9/edit');
    expect(parseRoute('/campaign/camp-1/character/hero-9/edit')).toEqual(nestedEdit);
  });

  it('ignores trailing slashes across all routes', () => {
    expect(parseRoute('/character/char-1/')).toEqual({
      view: 'character',
      characterId: 'char-1',
      mode: 'play',
    });
    expect(parseRoute('/character/char-1/edit///')).toEqual({
      view: 'character',
      characterId: 'char-1',
      mode: 'edit',
    });
    expect(parseRoute('/campaign/camp-1/initiative/')).toEqual({
      view: 'campaign',
      campaignId: 'camp-1',
      section: 'initiative',
    });
    expect(parseRoute('/campaign/camp-1/character/hero-2/')).toEqual({
      view: 'campaign-character',
      campaignId: 'camp-1',
      characterId: 'hero-2',
      mode: 'play',
    });
    expect(parseRoute('/join/K7M2P9/')).toEqual({ view: 'join', code: 'K7M2P9' });
  });

  it('safely encodes and decodes special characters in IDs and join codes', () => {
    const route: AppRoute = {
      view: 'campaign-character',
      campaignId: 'camp/alpha 1',
      characterId: 'hero#42?x',
      mode: 'play',
      tab: 'notes',
    };
    const path = buildPath(route);
    expect(path).toBe('/campaign/camp%2Falpha%201/character/hero%2342%3Fx?tab=notes');
    const [pathname, query] = path.split('?');
    expect(parseRoute(pathname, `?${query}`)).toEqual(route);

    const joinRoute: AppRoute = { view: 'join', code: 'AB-12 34' };
    expect(buildPath(joinRoute)).toBe('/join/AB-12%2034');
    expect(parseRoute('/join/AB-12%2034')).toEqual(joinRoute);
    expect(buildAbsoluteUrl(joinRoute, 'https://sessionzero.app')).toBe(
      'https://sessionzero.app/join/AB-12%2034'
    );
  });

  it('returns not-found for unknown paths and malformed percent-encoding', () => {
    expect(parseRoute('/unknown/page')).toEqual({
      view: 'not-found',
      pathname: '/unknown/page',
    });
    expect(parseRoute('/character')).toEqual({
      view: 'not-found',
      pathname: '/character',
    });
    expect(parseRoute('/character/id/invalid')).toEqual({
      view: 'not-found',
      pathname: '/character/id/invalid',
    });
    expect(parseRoute('/campaign/c1/unknown')).toEqual({
      view: 'not-found',
      pathname: '/campaign/c1/unknown',
    });
    expect(parseRoute('/join')).toEqual({
      view: 'not-found',
      pathname: '/join',
    });
    expect(parseRoute('/character/%E0%A4%A')).toEqual({
      view: 'not-found',
      pathname: '/character/%E0%A4%A',
    });
  });

  it('detects Supabase auth callback and legacy ?share= query/hash params', () => {
    expect(hasPreservedAuthOrShareParams('?code=abc123', '')).toBe(true);
    expect(hasPreservedAuthOrShareParams('?share=xyz', '')).toBe(true);
    expect(hasPreservedAuthOrShareParams('', '#access_token=tok&token_type=bearer')).toBe(true);
    expect(hasPreservedAuthOrShareParams('', '#error=access_denied')).toBe(true);
    expect(hasPreservedAuthOrShareParams('?tab=spellcasting', '')).toBe(false);
    expect(hasPreservedAuthOrShareParams('', '')).toBe(false);
  });

  it('identifies plain left-clicks vs modifier/middle-clicks for multi-tab anchor links', () => {
    expect(
      isPlainLeftClick({ button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false })
    ).toBe(true);
    expect(
      isPlainLeftClick({ button: 1, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false })
    ).toBe(false);
    expect(
      isPlainLeftClick({ button: 0, metaKey: true, ctrlKey: false, shiftKey: false, altKey: false })
    ).toBe(false);
    expect(
      isPlainLeftClick({ button: 0, metaKey: false, ctrlKey: true, shiftKey: false, altKey: false })
    ).toBe(false);
  });
});
