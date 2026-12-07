import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Search,
  Shield,
  Skull,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import type { CompendiumData, Ruleset } from '../types/compendium';
import type { MonsterIndexEntry, MonsterStatBlock } from '../types/monster';
import { STANDARD_CONDITIONS, WEAPON_MASTERY_DESCRIPTIONS } from '../engine/constants';
import { loadMonsterIndex, loadMonsterStatBlock } from '../data/monsters';
import { isSourceAllowed, normalizeAllowedSources } from '../data/sources';
import { MonsterStatBlockPanel } from './MonsterStatBlockPanel';

export type QuickSearchCategory =
  | 'all'
  | 'spells'
  | 'conditions'
  | 'masteries'
  | 'feats'
  | 'items'
  | 'monsters';

interface SearchEntry {
  id: string;
  category: Exclude<QuickSearchCategory, 'all'>;
  title: string;
  titleLower: string;
  subtitle: string;
  badges: string[];
  metaRows: Array<{ label: string; value: string }>;
  body: string;
  bodyLower: string;
  extraNoteTitle?: string;
  extraNoteBody?: string;
  edition?: Ruleset;
  source?: string;
  monsterId?: string;
  crLower?: string;
}

interface CompendiumSearchModalProps {
  open: boolean;
  onClose: () => void;
  compendium: CompendiumData;
  ruleset: Ruleset;
  allowedSources?: string[] | null;
}

const PAGE_SIZE = 40;

const CATEGORY_TABS: Array<{ id: QuickSearchCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'spells', label: 'Spells' },
  { id: 'conditions', label: 'Conditions' },
  { id: 'masteries', label: 'Masteries' },
  { id: 'feats', label: 'Feats' },
  { id: 'items', label: 'Items' },
  { id: 'monsters', label: 'Monsters' },
];

const SOURCES_2024_MONSTERS = new Set([
  'XMM',
  'XPHB',
  'XDMG',
  'FreeRules2024',
  'FRAiF',
  'FRHoF',
  'EFA',
  'ABH',
]);

const FEAT_CATEGORY_LABELS: Record<string, string> = {
  O: 'Origin Feat',
  G: 'General Feat',
  FS: 'Fighting Style',
  EB: 'Epic Boon',
};

function formatSpellLevelLabel(level: number): string {
  if (level === 0) return 'Cantrip';
  const suffix = level === 1 ? 'st' : level === 2 ? 'nd' : level === 3 ? 'rd' : 'th';
  return `${level}${suffix}-level`;
}

function buildSearchIndex(compendium: CompendiumData, ruleset: Ruleset): SearchEntry[] {
  const entries: SearchEntry[] = [];

  // 1. Conditions (active ruleset wording first, noting differences when applicable)
  for (const cond of STANDARD_CONDITIONS) {
    const primaryBody =
      ruleset === '2024' && cond.summary2024 ? cond.summary2024 : cond.summary;
    const altBody =
      cond.summary2024 && cond.summary2024 !== cond.summary
        ? ruleset === '2024'
          ? cond.summary
          : cond.summary2024
        : undefined;
    entries.push({
      id: `cond-${cond.name.toLowerCase()}`,
      category: 'conditions',
      title: cond.name,
      titleLower: cond.name.toLowerCase(),
      subtitle: `Condition · ${ruleset}`,
      badges: ['Condition', ruleset],
      metaRows: [],
      body: primaryBody,
      bodyLower: `${primaryBody} ${altBody ?? ''}`.toLowerCase(),
      extraNoteTitle: altBody
        ? ruleset === '2024'
          ? '2014 Rules Wording'
          : '2024 Rules Wording'
        : undefined,
      extraNoteBody: altBody,
      edition: ruleset,
    });
  }

  // 2. Weapon Masteries
  for (const [name, desc] of Object.entries(WEAPON_MASTERY_DESCRIPTIONS)) {
    entries.push({
      id: `mastery-${name.toLowerCase()}`,
      category: 'masteries',
      title: name,
      titleLower: name.toLowerCase(),
      subtitle: 'Weapon Mastery · 2024',
      badges: ['Mastery', '2024'],
      metaRows: [],
      body: desc,
      bodyLower: desc.toLowerCase(),
      edition: '2024',
    });
  }

  // 3. Spells
  for (const sp of compendium.spells) {
    const badges: string[] = [
      sp.level === 0 ? 'Cantrip' : `Lv ${sp.level}`,
      sp.school,
      sp.edition,
    ];
    if (sp.concentration) badges.push('Conc.');
    if (sp.ritual) badges.push('Ritual');
    const metaRows: Array<{ label: string; value: string }> = [
      { label: 'Level & School', value: `${formatSpellLevelLabel(sp.level)} ${sp.school}` },
      { label: 'Casting Time', value: sp.castingTime },
      { label: 'Range', value: sp.range },
      { label: 'Components', value: sp.components },
      { label: 'Duration', value: sp.duration },
    ];
    if (sp.classes.length > 0) {
      metaRows.push({
        label: 'Classes',
        value: sp.classes.map((c) => c.charAt(0).toUpperCase() + c.slice(1)).join(', '),
      });
    }
    entries.push({
      id: `spell-${sp.id}`,
      category: 'spells',
      title: sp.name,
      titleLower: sp.name.toLowerCase(),
      subtitle: `${formatSpellLevelLabel(sp.level)} ${sp.school} · ${sp.source}`,
      badges,
      metaRows,
      body: sp.description,
      bodyLower: `${sp.description} ${sp.atHigherLevels ?? ''}`.toLowerCase(),
      extraNoteTitle: sp.atHigherLevels ? 'At Higher Levels' : undefined,
      extraNoteBody: sp.atHigherLevels,
      edition: sp.edition,
      source: sp.source,
    });
  }

  // 4. Feats
  for (const feat of compendium.feats) {
    const catLabel =
      (feat.category && FEAT_CATEGORY_LABELS[feat.category]) ||
      (feat.category?.startsWith('FS') ? 'Fighting Style' : 'Feat');
    const badges = [catLabel, feat.edition, feat.source];
    const metaRows: Array<{ label: string; value: string }> = [
      { label: 'Category', value: catLabel },
      { label: 'Source', value: `${feat.source} (${feat.edition})` },
    ];
    if (feat.prerequisite) {
      metaRows.push({ label: 'Prerequisite', value: feat.prerequisite });
    }
    entries.push({
      id: `feat-${feat.id}`,
      category: 'feats',
      title: feat.name,
      titleLower: feat.name.toLowerCase(),
      subtitle: `${catLabel} · ${feat.source}`,
      badges,
      metaRows,
      body: feat.description,
      bodyLower: `${feat.prerequisite ?? ''} ${feat.description}`.toLowerCase(),
      edition: feat.edition,
      source: feat.source,
    });
  }

  // 5. Items & Magic Items
  for (const item of compendium.items) {
    const badges: string[] = [];
    if (item.isMagic && item.rarity) badges.push(item.rarity);
    else badges.push(item.category.charAt(0).toUpperCase() + item.category.slice(1));
    if (item.requiresAttunement) badges.push('Attunement');
    badges.push(item.edition);

    const metaRows: Array<{ label: string; value: string }> = [
      {
        label: 'Type',
        value: item.isMagic
          ? `Magic ${item.category}${item.rarity ? ` (${item.rarity})` : ''}`
          : item.category.charAt(0).toUpperCase() + item.category.slice(1),
      },
      { label: 'Source', value: `${item.source} (${item.edition})` },
    ];
    if (item.requiresAttunement) {
      metaRows.push({ label: 'Attunement', value: 'Required' });
    }
    if (item.ac !== undefined) {
      const dexNote =
        item.maxDexBonus === 0
          ? ' (No DEX)'
          : item.maxDexBonus !== undefined
            ? ` (+ DEX max ${item.maxDexBonus})`
            : ' (+ DEX)';
      metaRows.push({
        label: 'Armor Class',
        value: `${item.ac}${item.category === 'shield' ? ' bonus' : dexNote}`,
      });
    }
    if (item.damage) {
      metaRows.push({
        label: 'Damage',
        value: `${item.damage}${item.damageType ? ` ${item.damageType}` : ''}${
          item.versatileDamage ? ` (Versatile ${item.versatileDamage})` : ''
        }`,
      });
    }
    if (item.properties && item.properties.length > 0) {
      metaRows.push({ label: 'Properties', value: item.properties.join(', ') });
    }
    if (item.mastery) {
      metaRows.push({ label: 'Mastery', value: item.mastery });
    }
    if (item.weight) {
      metaRows.push({ label: 'Weight', value: `${item.weight} lb` });
    }

    const bodyText =
      item.description?.trim() ||
      (metaRows.length > 0
        ? metaRows.map((r) => `${r.label}: ${r.value}`).join(' · ')
        : 'Standard adventuring equipment.');

    entries.push({
      id: `item-${item.id}`,
      category: 'items',
      title: item.name,
      titleLower: item.name.toLowerCase(),
      subtitle: `${item.isMagic && item.rarity ? item.rarity : item.category} · ${item.source}`,
      badges,
      metaRows,
      body: bodyText,
      bodyLower: `${item.rarity ?? ''} ${item.category} ${bodyText}`.toLowerCase(),
      edition: item.edition,
      source: item.source,
    });
  }

  return entries;
}

function buildMonsterSearchEntries(monsters: MonsterIndexEntry[]): SearchEntry[] {
  return monsters.map((m) => {
    const edition: Ruleset = SOURCES_2024_MONSTERS.has(m.source) ? '2024' : '2014';
    return {
      id: `monster-${m.id}`,
      category: 'monsters',
      title: m.name,
      titleLower: m.name.toLowerCase(),
      subtitle: `${m.size} ${m.type} · AC ${m.ac} · HP ${m.hp}`,
      badges: [`CR ${m.cr} · ${m.source}`, m.size, m.type],
      metaRows: [],
      body: `${m.size} ${m.type} · CR ${m.cr} · AC ${m.ac} · HP ${m.hp}`,
      bodyLower: `${m.type} ${m.size} cr ${m.cr} ${m.cr} ${m.source}`.toLowerCase(),
      edition,
      source: m.source,
      monsterId: m.id,
      crLower: m.cr.toLowerCase(),
    };
  });
}

function scoreMatch(entry: SearchEntry, queryLower: string, activeRuleset: Ruleset): number {
  const editionBoost = entry.edition === activeRuleset ? 12 : 0;
  if (!queryLower) {
    // Default ordering when query is empty: Conditions & Masteries first, then active-edition items
    const catWeight =
      entry.category === 'conditions'
        ? 500
        : entry.category === 'masteries'
          ? 450
          : entry.category === 'spells'
            ? 300
            : entry.category === 'feats'
              ? 200
              : entry.category === 'items'
                ? 150
                : 100;
    return catWeight + editionBoost;
  }

  const t = entry.titleLower;
  if (t === queryLower) return 1000 + editionBoost;
  if (t.startsWith(queryLower)) return 800 + editionBoost;
  const wordIdx = t.indexOf(` ${queryLower}`);
  if (wordIdx !== -1) return 650 + editionBoost;
  if (t.includes(queryLower)) return 500 + editionBoost;

  // Direct monster CR / source match (e.g. "cr 1/4", "1/4", "xmm")
  if (entry.category === 'monsters') {
    const crQuery = queryLower.startsWith('cr ') ? queryLower.slice(3).trim() : queryLower;
    if (entry.crLower && (entry.crLower === crQuery || `cr ${entry.crLower}` === queryLower)) {
      return 480 + editionBoost;
    }
    if (entry.source && entry.source.toLowerCase() === queryLower) {
      return 380 + editionBoost;
    }
  }

  // Multi-token AND match across title + body
  const tokens = queryLower.split(/\s+/).filter(Boolean);
  if (tokens.length > 1) {
    const allInTitle = tokens.every((tok) => t.includes(tok));
    if (allInTitle) return 420 + editionBoost;
    const allInEither = tokens.every((tok) => t.includes(tok) || entry.bodyLower.includes(tok));
    if (allInEither) return 220 + editionBoost;
    return -1;
  }

  if (entry.bodyLower.includes(queryLower)) return 200 + editionBoost;
  return -1;
}

function getCategoryIcon(category: SearchEntry['category']) {
  switch (category) {
    case 'spells':
      return <Sparkles className="h-3.5 w-3.5 text-zinc-400" />;
    case 'conditions':
      return <Shield className="h-3.5 w-3.5 text-zinc-400" />;
    case 'masteries':
      return <Swords className="h-3.5 w-3.5 text-zinc-400" />;
    case 'monsters':
      return <Skull className="h-3.5 w-3.5 text-zinc-400" />;
    default:
      return <BookOpen className="h-3.5 w-3.5 text-zinc-400" />;
  }
}

export function CompendiumSearchModal({
  open,
  onClose,
  compendium,
  ruleset,
  allowedSources = null,
}: CompendiumSearchModalProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<QuickSearchCategory>('all');
  const [page, setPage] = useState(1);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [showAllSources, setShowAllSources] = useState(false);

  // Lazy-loaded monster index & selected monster full stat block
  const [monsterIndex, setMonsterIndex] = useState<MonsterIndexEntry[] | null>(null);
  const [monsterIndexLoading, setMonsterIndexLoading] = useState(false);
  const [loadedMonsterBlocks, setLoadedMonsterBlocks] = useState<
    Record<string, MonsterStatBlock | null>
  >({});
  const [statBlockLoadingId, setStatBlockLoadingId] = useState<string | null>(null);
  const [statBlockError, setStatBlockError] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const resultsListRef = useRef<HTMLDivElement>(null);
  const activeItemRef = useRef<HTMLButtonElement>(null);
  const statBlockSeqRef = useRef(0);
  const statBlockTimerRef = useRef<number | null>(null);

  const effectiveSourceSet = useMemo(() => {
    const normalized = normalizeAllowedSources(allowedSources);
    if (!normalized) return null;
    const set = new Set(normalized.map((s) => s.toUpperCase()));
    // Automatically include core Monster Manuals when core PHB is enabled
    if (set.has('XPHB')) set.add('XMM');
    if (set.has('PHB')) set.add('MM');
    return set;
  }, [allowedSources]);

  // Lazy-load monsters-index.json when modal opens (cached after first fetch)
  useEffect(() => {
    if (!open || monsterIndex !== null) return;
    let cancelled = false;
    setMonsterIndexLoading(true);
    void loadMonsterIndex()
      .then((list) => {
        if (!cancelled) setMonsterIndex(list);
      })
      .catch((err) => {
        console.warn('[Session Zero] Failed to lazy-load monster index for Quick-Search:', err);
      })
      .finally(() => {
        if (!cancelled) setMonsterIndexLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, monsterIndex]);

  const baseSearchIndex = useMemo(
    () => buildSearchIndex(compendium, ruleset),
    [compendium, ruleset]
  );

  const monsterSearchEntries = useMemo(
    () => (monsterIndex ? buildMonsterSearchEntries(monsterIndex) : []),
    [monsterIndex]
  );

  const searchIndex = useMemo(
    () => [...baseSearchIndex, ...monsterSearchEntries],
    [baseSearchIndex, monsterSearchEntries]
  );

  const filteredResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    const enforceSources = Boolean(effectiveSourceSet && !showAllSources);
    const scored: Array<{ entry: SearchEntry; score: number }> = [];
    for (const entry of searchIndex) {
      if (category !== 'all' && entry.category !== category) continue;
      if (
        enforceSources &&
        effectiveSourceSet &&
        entry.source &&
        !isSourceAllowed(entry.source, effectiveSourceSet)
      ) {
        continue;
      }
      const score = scoreMatch(entry, q, ruleset);
      if (score >= 0) {
        scored.push({ entry, score });
      }
    }
    scored.sort(
      (a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title)
    );
    return scored.map((s) => s.entry);
  }, [searchIndex, query, category, ruleset, effectiveSourceSet, showAllSources]);

  const totalPages = Math.max(1, Math.ceil(filteredResults.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * PAGE_SIZE;

  const pageResults = useMemo(
    () => filteredResults.slice(pageStart, pageStart + PAGE_SIZE),
    [filteredResults, pageStart]
  );

  const activeEntry =
    pageResults[Math.min(selectedIndex, Math.max(0, pageResults.length - 1))] ?? null;

  const goToPage = useCallback(
    (nextPage: number) => {
      const clamped = Math.max(1, Math.min(totalPages, nextPage));
      setPage(clamped);
      setSelectedIndex(0);
      if (resultsListRef.current) {
        resultsListRef.current.scrollTop = 0;
      }
    },
    [totalPages]
  );

  const fetchMonsterStatBlockNow = useCallback(
    (monsterId: string) => {
      if (statBlockTimerRef.current !== null) {
        window.clearTimeout(statBlockTimerRef.current);
        statBlockTimerRef.current = null;
      }
      if (monsterId in loadedMonsterBlocks) {
        setStatBlockLoadingId(null);
        setStatBlockError(null);
        return;
      }
      const seq = statBlockSeqRef.current + 1;
      statBlockSeqRef.current = seq;
      setStatBlockLoadingId(monsterId);
      setStatBlockError(null);
      void loadMonsterStatBlock(monsterId)
        .then((block) => {
          if (statBlockSeqRef.current !== seq) return;
          setLoadedMonsterBlocks((prev) => ({ ...prev, [monsterId]: block }));
        })
        .catch((err) => {
          if (statBlockSeqRef.current !== seq) return;
          setStatBlockError(
            err instanceof Error ? err.message : 'Failed to load monster stat block.'
          );
        })
        .finally(() => {
          if (statBlockSeqRef.current === seq) {
            setStatBlockLoadingId(null);
          }
        });
    },
    [loadedMonsterBlocks]
  );

  // Auto-load selected monster stat block with a light debounce so hovering rapidly doesn't spam chunks
  useEffect(() => {
    if (statBlockTimerRef.current !== null) {
      window.clearTimeout(statBlockTimerRef.current);
      statBlockTimerRef.current = null;
    }
    if (!open || !activeEntry?.monsterId) return;
    const targetId = activeEntry.monsterId;
    if (targetId in loadedMonsterBlocks) {
      setStatBlockLoadingId(null);
      setStatBlockError(null);
      return;
    }
    statBlockTimerRef.current = window.setTimeout(() => {
      statBlockTimerRef.current = null;
      fetchMonsterStatBlockNow(targetId);
    }, 110);
    return () => {
      if (statBlockTimerRef.current !== null) {
        window.clearTimeout(statBlockTimerRef.current);
        statBlockTimerRef.current = null;
      }
    };
  }, [open, activeEntry?.monsterId, loadedMonsterBlocks, fetchMonsterStatBlockNow]);

  useEffect(() => {
    if (!open) return;
    setPage(1);
    setSelectedIndex(0);
    if (resultsListRef.current) {
      resultsListRef.current.scrollTop = 0;
    }
    const raf = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    setPage(1);
    setSelectedIndex(0);
    if (resultsListRef.current) {
      resultsListRef.current.scrollTop = 0;
    }
  }, [query, category, showAllSources, allowedSources]);

  useEffect(() => {
    if (!open) return;
    activeItemRef.current?.scrollIntoView({ block: 'nearest' });
  }, [open, selectedIndex, safePage]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          pageResults.length > 0 ? Math.min(pageResults.length - 1, prev + 1) : 0
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => Math.max(0, prev - 1));
      } else if (e.key === 'Enter' && pageResults.length > 0) {
        e.preventDefault();
        const current = pageResults[Math.min(selectedIndex, pageResults.length - 1)];
        if (current?.monsterId) {
          fetchMonsterStatBlockNow(current.monsterId);
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose, pageResults, selectedIndex, fetchMonsterStatBlockNow]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 p-4 pt-[7vh] backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Compendium & Rules Quick-Search"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[82vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-zinc-700 bg-zinc-950 shadow-2xl"
      >
        {/* Top Search Input + Escape Hint */}
        <div className="flex items-center gap-2.5 border-b border-zinc-800/90 px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-zinc-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search spells, monsters, conditions, weapon masteries, feats, items..."
            aria-label="Search compendium"
            className="min-w-0 flex-1 bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Clear search query"
              className="rounded p-1 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <kbd className="hidden rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500 sm:inline">
            ESC
          </kbd>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick-search"
            className="rounded p-1 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200 sm:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Category Filter Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 bg-zinc-900/35 px-4 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORY_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                  category === tab.id
                    ? 'border-zinc-200 bg-zinc-100 text-zinc-950'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {effectiveSourceSet && (
              <button
                type="button"
                onClick={() => setShowAllSources((v) => !v)}
                title={
                  showAllSources
                    ? 'Showing all sourcebooks — click to filter by active campaign sources'
                    : 'Filtered to active campaign sources — click to search all sourcebooks'
                }
                className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium transition ${
                  showAllSources
                    ? 'border-zinc-500 bg-zinc-800 text-zinc-100'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                }`}
              >
                {showAllSources ? 'All Sources' : 'Campaign Sources'}
              </button>
            )}
            <span className="font-mono text-[10px] text-zinc-500">
              {filteredResults.length} match{filteredResults.length === 1 ? '' : 'es'} · {ruleset}{' '}
              priority
              {monsterIndexLoading && category === 'monsters' ? ' · Loading bestiary…' : ''}
            </span>
          </div>
        </div>

        {/* Split Results List & Full Rules Detail Pane */}
        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-zinc-800/80 overflow-hidden md:grid-cols-12 md:divide-x md:divide-y-0">
          {/* Results List + Compact Pagination Footer */}
          <div className="flex max-h-[38vh] min-h-0 flex-col md:col-span-5 md:max-h-none">
            <div ref={resultsListRef} className="min-h-0 flex-1 overflow-y-auto">
              {pageResults.length === 0 ? (
                <div className="px-4 py-10 text-center text-xs text-zinc-500">
                  {category === 'monsters' && monsterIndexLoading
                    ? 'Loading 5etools bestiary index...'
                    : `No matching compendium entries for “${query}”.`}
                </div>
              ) : (
                <div className="divide-y divide-zinc-800/50">
                  {pageResults.map((entry, idx) => {
                    const isActive = idx === selectedIndex;
                    return (
                      <button
                        key={entry.id}
                        ref={isActive ? activeItemRef : undefined}
                        type="button"
                        onClick={() => {
                          setSelectedIndex(idx);
                          if (entry.monsterId) {
                            fetchMonsterStatBlockNow(entry.monsterId);
                          }
                        }}
                        onMouseEnter={() => setSelectedIndex(idx)}
                        className={`flex w-full items-start justify-between gap-2 px-3.5 py-2.5 text-left transition ${
                          isActive ? 'bg-zinc-900 text-zinc-50' : 'text-zinc-300 hover:bg-zinc-900/50'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-semibold">{entry.title}</span>
                          </div>
                          <div className="mt-0.5 truncate text-[10px] text-zinc-500">
                            {entry.subtitle}
                          </div>
                        </div>
                        <span className="shrink-0 rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 font-mono text-[9px] uppercase text-zinc-400">
                          {entry.badges[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Compact Monochrome Pagination Footer */}
            {filteredResults.length > 0 && (
              <div className="flex shrink-0 items-center justify-between gap-2 border-t border-zinc-800/80 bg-zinc-900/40 px-3 py-1.5 font-mono text-[10px] text-zinc-400">
                <span className="tabular-nums text-zinc-500">
                  {pageStart + 1}–{Math.min(filteredResults.length, pageStart + pageResults.length)}{' '}
                  of {filteredResults.length}
                </span>
                {totalPages > 1 && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => goToPage(safePage - 1)}
                      aria-label="Previous page"
                      className="inline-flex items-center gap-0.5 rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[10px] text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100 disabled:cursor-default disabled:opacity-35"
                    >
                      <ChevronLeft className="h-3 w-3" />
                      Prev
                    </button>
                    <span className="px-1 text-[10px] tabular-nums text-zinc-400">
                      Page {safePage} / {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => goToPage(safePage + 1)}
                      aria-label="Next page"
                      className="inline-flex items-center gap-0.5 rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[10px] text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100 disabled:cursor-default disabled:opacity-35"
                    >
                      Next
                      <ChevronRight className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Detail Pane */}
          <div className="min-h-0 flex-1 overflow-y-auto bg-zinc-950/80 p-4 md:col-span-7">
            {activeEntry?.monsterId ? (
              <MonsterStatBlockPanel
                embedded
                showDmBadge={false}
                combatantName={activeEntry.title}
                monsterId={activeEntry.monsterId}
                statBlock={loadedMonsterBlocks[activeEntry.monsterId] ?? null}
                isLoading={
                  statBlockLoadingId === activeEntry.monsterId ||
                  (!(activeEntry.monsterId in loadedMonsterBlocks) && !statBlockError)
                }
                error={statBlockError}
              />
            ) : activeEntry ? (
              <div className="space-y-3">
                <div className="border-b border-zinc-800/80 pb-3">
                  <div className="flex items-center gap-2">
                    {getCategoryIcon(activeEntry.category)}
                    <h3 className="text-base font-semibold tracking-tight text-zinc-50">
                      {activeEntry.title}
                    </h3>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {activeEntry.badges.map((b, i) => (
                      <span
                        key={`${b}-${i}`}
                        className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300"
                      >
                        {b}
                      </span>
                    ))}
                  </div>
                </div>

                {activeEntry.metaRows.length > 0 && (
                  <dl className="grid grid-cols-1 gap-1.5 rounded-lg border border-zinc-800/80 bg-zinc-900/35 p-3 text-xs sm:grid-cols-2">
                    {activeEntry.metaRows.map((row) => (
                      <div key={row.label}>
                        <dt className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                          {row.label}
                        </dt>
                        <dd className="text-zinc-200">{row.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}

                <div className="whitespace-pre-line text-xs leading-relaxed text-zinc-300">
                  {activeEntry.body}
                </div>

                {activeEntry.extraNoteBody && (
                  <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
                    <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      {activeEntry.extraNoteTitle ?? 'Additional Rules'}
                    </div>
                    <p className="whitespace-pre-line text-xs leading-relaxed text-zinc-300">
                      {activeEntry.extraNoteBody}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex h-full items-center justify-center py-12 text-xs text-zinc-500">
                Select an entry to view its full rules text.
              </div>
            )}
          </div>
        </div>

        {/* Footer Keyboard Hints */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 bg-zinc-900/35 px-4 py-2 text-[10px] text-zinc-500">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="rounded border border-zinc-800 bg-zinc-950 px-1 font-mono text-zinc-400">
                ↑
              </kbd>{' '}
              <kbd className="rounded border border-zinc-800 bg-zinc-950 px-1 font-mono text-zinc-400">
                ↓
              </kbd>{' '}
              Navigate
            </span>
            <span>
              <kbd className="rounded border border-zinc-800 bg-zinc-950 px-1 font-mono text-zinc-400">
                Esc
              </kbd>{' '}
              Close
            </span>
          </div>
          <span className="font-mono">Compendium index · Lazy bestiary chunks</span>
        </div>
      </div>
    </div>
  );
}
