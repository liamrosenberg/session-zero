import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Search, Shield, Sparkles, Swords, X } from 'lucide-react';
import type { CompendiumData, Ruleset } from '../types/compendium';
import { STANDARD_CONDITIONS, WEAPON_MASTERY_DESCRIPTIONS } from '../engine/constants';

export type QuickSearchCategory =
  | 'all'
  | 'spells'
  | 'conditions'
  | 'masteries'
  | 'feats'
  | 'items';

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
}

interface CompendiumSearchModalProps {
  open: boolean;
  onClose: () => void;
  compendium: CompendiumData;
  ruleset: Ruleset;
}

const MAX_VISIBLE_RESULTS = 40;

const CATEGORY_TABS: Array<{ id: QuickSearchCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'spells', label: 'Spells' },
  { id: 'conditions', label: 'Conditions' },
  { id: 'masteries', label: 'Masteries' },
  { id: 'feats', label: 'Feats' },
  { id: 'items', label: 'Items' },
];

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
    });
  }

  return entries;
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
              : 100;
    return catWeight + editionBoost;
  }

  const t = entry.titleLower;
  if (t === queryLower) return 1000 + editionBoost;
  if (t.startsWith(queryLower)) return 800 + editionBoost;
  const wordIdx = t.indexOf(` ${queryLower}`);
  if (wordIdx !== -1) return 650 + editionBoost;
  if (t.includes(queryLower)) return 500 + editionBoost;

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
    default:
      return <BookOpen className="h-3.5 w-3.5 text-zinc-400" />;
  }
}

export function CompendiumSearchModal({
  open,
  onClose,
  compendium,
  ruleset,
}: CompendiumSearchModalProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<QuickSearchCategory>('all');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const activeItemRef = useRef<HTMLButtonElement>(null);

  const searchIndex = useMemo(
    () => buildSearchIndex(compendium, ruleset),
    [compendium, ruleset]
  );

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const scored: Array<{ entry: SearchEntry; score: number }> = [];
    for (const entry of searchIndex) {
      if (category !== 'all' && entry.category !== category) continue;
      const score = scoreMatch(entry, q, ruleset);
      if (score >= 0) {
        scored.push({ entry, score });
      }
    }
    scored.sort(
      (a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title)
    );
    return scored.slice(0, MAX_VISIBLE_RESULTS).map((s) => s.entry);
  }, [searchIndex, query, category, ruleset]);

  useEffect(() => {
    if (!open) return;
    setSelectedIndex(0);
    const raf = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, category]);

  useEffect(() => {
    if (!open) return;
    activeItemRef.current?.scrollIntoView({ block: 'nearest' });
  }, [open, selectedIndex]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (results.length > 0 ? Math.min(results.length - 1, prev + 1) : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => Math.max(0, prev - 1));
      } else if (e.key === 'Enter' && results.length > 0) {
        // Keep selection locked onto highlighted item without leaving the modal
        e.preventDefault();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose, results.length]);

  if (!open) return null;

  const activeEntry = results[Math.min(selectedIndex, Math.max(0, results.length - 1))] ?? null;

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
            placeholder="Search spells, conditions, weapon masteries, feats, magic items..."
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
          <span className="font-mono text-[10px] text-zinc-500">
            {results.length}
            {results.length === MAX_VISIBLE_RESULTS ? '+' : ''} shown · {ruleset} priority
          </span>
        </div>

        {/* Split Results List & Full Rules Detail Pane */}
        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-zinc-800/80 overflow-hidden md:grid-cols-12 md:divide-x md:divide-y-0">
          {/* Results List */}
          <div className="max-h-[34vh] overflow-y-auto md:col-span-5 md:max-h-none">
            {results.length === 0 ? (
              <div className="px-4 py-10 text-center text-xs text-zinc-500">
                No matching compendium entries for &ldquo;{query}&rdquo;.
              </div>
            ) : (
              <div className="divide-y divide-zinc-800/50">
                {results.map((entry, idx) => {
                  const isActive = idx === selectedIndex;
                  return (
                    <button
                      key={entry.id}
                      ref={isActive ? activeItemRef : undefined}
                      type="button"
                      onClick={() => setSelectedIndex(idx)}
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

          {/* Detail Pane */}
          <div className="min-h-0 flex-1 overflow-y-auto bg-zinc-950/80 p-4 md:col-span-7">
            {activeEntry ? (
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
          <span className="font-mono">Offline compendium index · 0 network calls</span>
        </div>
      </div>
    </div>
  );
}
