import { useEffect, useRef, useState } from 'react';

const BOARD_WIDTH = 18;
const DRUM_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 ';
const PHRASES = [
  'LOADING COMPENDIUM',
  'PREPARING RULESET ',
  'INDEXING SPELLS   ',
] as const;

interface TileState {
  prev: string;
  current: string;
  flipKey: number;
}

function padPhrase(phrase: string): string {
  const clean = phrase.toUpperCase().slice(0, BOARD_WIDTH);
  const padTotal = Math.max(0, BOARD_WIDTH - clean.length);
  const leftPad = Math.floor(padTotal / 2);
  const rightPad = padTotal - leftPad;
  return `${' '.repeat(leftPad)}${clean}${' '.repeat(rightPad)}`;
}

function createStaticTiles(phrase: string): TileState[] {
  const chars = padPhrase(phrase).split('');
  return chars.map((ch) => ({ prev: ch, current: ch, flipKey: 0 }));
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function randomIntermediateChar(excludeA: string, excludeB: string): string {
  for (let tries = 0; tries < 6; tries++) {
    const ch = DRUM_CHARS[Math.floor(Math.random() * (DRUM_CHARS.length - 1))];
    if (ch !== excludeA && ch !== excludeB) return ch;
  }
  return 'A';
}

export function SplitFlapLoader() {
  const reducedMotion = prefersReducedMotion();
  const [tiles, setTiles] = useState<TileState[]>(() =>
    reducedMotion
      ? createStaticTiles(PHRASES[0])
      : Array.from({ length: BOARD_WIDTH }, () => ({ prev: ' ', current: ' ', flipKey: 0 }))
  );
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    if (reducedMotion) {
      setTiles(createStaticTiles(PHRASES[0]));
      return;
    }

    let cancelled = false;
    let phraseIdx = 0;

    const clearAllTimers = () => {
      for (const id of timersRef.current) {
        window.clearTimeout(id);
      }
      timersRef.current = [];
    };

    const flipTile = (idx: number, nextChar: string) => {
      if (cancelled) return;
      setTiles((prevTiles) =>
        prevTiles.map((t, i) => {
          if (i !== idx || t.current === nextChar) return t;
          return { prev: t.current, current: nextChar, flipKey: t.flipKey + 1 };
        })
      );
    };

    const schedulePhrase = (targetPhrase: string, isInitial: boolean) => {
      const targetChars = padPhrase(targetPhrase).split('');
      const stepsPerTile = isInitial ? 2 : 1;
      const stepDurationMs = 95;
      const staggerMs = 24;

      targetChars.forEach((targetChar, idx) => {
        const baseDelay = idx * staggerMs;
        let lastPlanned = isInitial ? ' ' : '';

        for (let step = 0; step < stepsPerTile; step++) {
          const midChar = randomIntermediateChar(targetChar, lastPlanned);
          lastPlanned = midChar;
          const tId = window.setTimeout(() => {
            flipTile(idx, midChar);
          }, baseDelay + step * stepDurationMs);
          timersRef.current.push(tId);
        }

        const settleId = window.setTimeout(() => {
          flipTile(idx, targetChar);
        }, baseDelay + stepsPerTile * stepDurationMs);
        timersRef.current.push(settleId);
      });

      // Cycle to the next short phrase if loading takes longer than ~1.6s
      const totalSettleMs = BOARD_WIDTH * staggerMs + stepsPerTile * stepDurationMs + 1350;
      const nextPhraseTimer = window.setTimeout(() => {
        if (cancelled) return;
        phraseIdx = (phraseIdx + 1) % PHRASES.length;
        schedulePhrase(PHRASES[phraseIdx], false);
      }, totalSettleMs);
      timersRef.current.push(nextPhraseTimer);
    };

    schedulePhrase(PHRASES[0], true);

    return () => {
      cancelled = true;
      clearAllTimers();
    };
  }, [reducedMotion]);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading compendium"
      className="flex min-h-screen flex-col items-center justify-center bg-[var(--folio-desk)] px-4 text-[var(--folio-ink)]"
    >
      <div className="flex flex-col items-center gap-4">
        {/* Minimalist Wordmark */}
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] font-folio-mono text-xs font-semibold tracking-tight text-[var(--folio-ink)]">
            S0
          </div>
          <span className="font-folio-display text-sm font-semibold tracking-tight text-[var(--folio-ink)]">
            Session Zero
          </span>
        </div>

        {/* Mechanical Split-Flap Board */}
        <div className="folio-page rounded-[2px] border border-[var(--folio-rule-strong)] p-2.5 shadow-2xl sm:p-3.5">
          <div
            aria-hidden="true"
            className="flex flex-wrap items-center justify-center gap-1 sm:flex-nowrap sm:gap-1.5"
          >
            {tiles.map((tile, idx) => (
              <div
                key={`flap-${idx}`}
                className="split-flap-tile h-8 w-5 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] font-folio-mono text-xs font-semibold text-[var(--folio-ink)] shadow-inner sm:h-10 sm:w-7 sm:text-sm"
              >
                {/* Static Top Half (Target / Current Char) */}
                <div className="split-flap-half split-flap-top">
                  <span className="split-flap-glyph">{tile.current}</span>
                </div>

                {/* Static Bottom Half (Holds previous char while bottom flap unfolds current over it) */}
                <div className="split-flap-half split-flap-bottom">
                  <span className="split-flap-glyph">
                    {!reducedMotion && tile.flipKey > 0 && tile.prev !== tile.current
                      ? tile.prev
                      : tile.current}
                  </span>
                </div>

                {/* Animated 3D Flaps (keyed on flipKey so each step plays crisp rotateX motion) */}
                {!reducedMotion && tile.flipKey > 0 && tile.prev !== tile.current && (
                  <div key={tile.flipKey} className="pointer-events-none absolute inset-0">
                    <div className="split-flap-half split-flap-top split-flap-anim-top">
                      <span className="split-flap-glyph">{tile.prev}</span>
                    </div>
                    <div className="split-flap-half split-flap-bottom split-flap-anim-bottom">
                      <span className="split-flap-glyph">{tile.current}</span>
                    </div>
                  </div>
                )}

                {/* Horizontal Center Split Seam + Hinge Notches */}
                <div className="pointer-events-none absolute inset-x-0 top-1/2 z-10 h-px -translate-y-1/2 bg-[var(--folio-rule)]" />
                <div className="pointer-events-none absolute left-0 top-1/2 z-10 h-1 w-0.5 -translate-y-1/2 bg-[var(--folio-rule-strong)]" />
                <div className="pointer-events-none absolute right-0 top-1/2 z-10 h-1 w-0.5 -translate-y-1/2 bg-[var(--folio-rule-strong)]" />
              </div>
            ))}
          </div>
        </div>

        <span className="font-folio-mono text-[10px] uppercase tracking-[0.2em] text-[var(--folio-ink-muted)]">
          5e Rules Engine · Compendium
        </span>
      </div>
    </div>
  );
}
