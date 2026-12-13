import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Check, Compass, ScrollText, Users } from 'lucide-react';
import type { CharacterRpNotes } from '../types/character';

interface PlayModeNotesTabProps {
  characterId?: string;
  rpNotes: CharacterRpNotes;
  readOnly?: boolean;
  autoSaveStatus?: 'idle' | 'saving' | 'saved';
  onUpdateRpNotes?: (patch: Partial<CharacterRpNotes>) => void;
  /** Compact embedded mode for nesting inside a collapsible card (e.g. Edit Mode BuilderPane) */
  embedded?: boolean;
}

const NOTES_DEBOUNCE_MS = 300;

export function PlayModeNotesTab({
  characterId,
  rpNotes,
  readOnly = false,
  autoSaveStatus = 'idle',
  onUpdateRpNotes,
  embedded = false,
}: PlayModeNotesTabProps) {
  const [draft, setDraft] = useState<CharacterRpNotes>(rpNotes);
  const [hasPendingDraft, setHasPendingDraft] = useState(false);

  const pendingPatchRef = useRef<Partial<CharacterRpNotes>>({});
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onUpdateRef = useRef(onUpdateRpNotes);
  onUpdateRef.current = onUpdateRpNotes;
  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly;
  const prevCharIdRef = useRef(characterId);

  const flushPending = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const patch = pendingPatchRef.current;
    if (Object.keys(patch).length === 0) return;
    pendingPatchRef.current = {};
    setHasPendingDraft(false);
    if (!readOnlyRef.current && onUpdateRef.current) {
      onUpdateRef.current(patch);
    }
  }, []);

  // Reset local draft immediately when switching characters; merge external updates
  // (e.g. realtime sync or reset) for fields not currently being edited locally.
  useEffect(() => {
    if (prevCharIdRef.current !== characterId) {
      prevCharIdRef.current = characterId;
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      pendingPatchRef.current = {};
      setHasPendingDraft(false);
      setDraft(rpNotes);
      return;
    }

    const pending = pendingPatchRef.current;
    setDraft((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const key of Object.keys(rpNotes) as Array<keyof CharacterRpNotes>) {
        if (!(key in pending) && prev[key] !== rpNotes[key]) {
          next[key] = rpNotes[key];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [characterId, rpNotes]);

  // Flush any buffered keystrokes on unmount (e.g. switching Play Mode tabs)
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const patch = pendingPatchRef.current;
      if (Object.keys(patch).length > 0 && !readOnlyRef.current && onUpdateRef.current) {
        pendingPatchRef.current = {};
        onUpdateRef.current(patch);
      }
    };
  }, []);

  const handleChange = (key: keyof CharacterRpNotes, value: string) => {
    if (readOnly || !onUpdateRpNotes) return;
    setDraft((prev) => ({ ...prev, [key]: value }));
    pendingPatchRef.current[key] = value;
    setHasPendingDraft(true);
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      flushPending();
    }, NOTES_DEBOUNCE_MS);
  };

  const cardClass = embedded
    ? 'rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-3'
    : 'rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4';

  const statusBadge = (
    <span className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 font-mono text-[10px] text-zinc-400">
      {readOnly ? (
        'Read-only'
      ) : hasPendingDraft || autoSaveStatus === 'saving' ? (
        'Auto-saving...'
      ) : autoSaveStatus === 'saved' ? (
        <>
          <Check className="h-3 w-3 text-zinc-200" />
          <span className="text-zinc-200">Auto-saved</span>
        </>
      ) : (
        'Auto-saves as you type'
      )}
    </span>
  );

  const hasBioContent = Boolean(
    draft.personalityTraits.trim() ||
      draft.ideals.trim() ||
      draft.bonds.trim() ||
      draft.flaws.trim() ||
      draft.appearance.trim()
  );
  const hasAnyNotesContent = Boolean(
    draft.sessionScratchpad.trim() ||
      draft.activeQuests.trim() ||
      draft.npcsAndFactions.trim() ||
      hasBioContent
  );

  return (
    <div
      className={`${embedded ? 'space-y-3' : 'space-y-4'} ${
        !hasAnyNotesContent ? 'print:hidden' : ''
      }`}
    >
      {/* Header & Auto-Save Indicator */}
      {embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <p className="text-[11px] text-zinc-500">
            Track personality, appearance, backstory, quests, and session notes.
          </p>
          {statusBadge}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800/90 bg-zinc-900/35 px-4 py-3 print:hidden">
          <div className="flex items-center gap-2">
            <ScrollText className="h-4 w-4 text-zinc-400" />
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-zinc-200">
                Notes &amp; Roleplay
              </h3>
              <p className="text-[11px] text-zinc-500">
                Track session events, NPCs, quests, and character roleplay details.
              </p>
            </div>
          </div>

          {statusBadge}
        </div>
      )}

      {/* Session Scratchpad */}
      <div className={`${cardClass} ${!draft.sessionScratchpad.trim() ? 'print:hidden' : ''}`}>
        <label
          htmlFor="rp-session-scratchpad"
          className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-400"
        >
          <ScrollText className="h-3.5 w-3.5 text-zinc-500" />
          Session Scratchpad
        </label>
        <textarea
          id="rp-session-scratchpad"
          rows={embedded ? 4 : 5}
          readOnly={readOnly}
          value={draft.sessionScratchpad}
          onChange={(e) => handleChange('sessionScratchpad', e.target.value)}
          onBlur={flushPending}
          placeholder={
            readOnly
              ? 'No session notes recorded.'
              : 'Jot down clues, loot splits, tavern rumors, and session recaps...'
          }
          className="w-full resize-y rounded-lg border border-zinc-800 bg-zinc-950/80 p-3 text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-600 outline-none transition focus:border-zinc-500 read-only:cursor-default read-only:opacity-85 print:hidden"
        />
        {draft.sessionScratchpad.trim() && (
          <div className="hidden whitespace-pre-wrap text-xs leading-snug text-zinc-100 print:block">
            {draft.sessionScratchpad}
          </div>
        )}
      </div>

      {/* Active Quests & NPCs / Factions */}
      <div
        className={`${
          embedded ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-1 gap-4 lg:grid-cols-2'
        } ${!draft.activeQuests.trim() && !draft.npcsAndFactions.trim() ? 'print:hidden' : ''}`}
      >
        <div className={`${cardClass} ${!draft.activeQuests.trim() ? 'print:hidden' : ''}`}>
          <label
            htmlFor="rp-active-quests"
            className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-400"
          >
            <Compass className="h-3.5 w-3.5 text-zinc-500" />
            Active Quests
          </label>
          <textarea
            id="rp-active-quests"
            rows={embedded ? 3 : 5}
            readOnly={readOnly}
            value={draft.activeQuests}
            onChange={(e) => handleChange('activeQuests', e.target.value)}
            onBlur={flushPending}
            placeholder={
              readOnly
                ? 'No active quests recorded.'
                : 'Current objectives, mysteries, leads, and promised rewards...'
            }
            className="w-full resize-y rounded-lg border border-zinc-800 bg-zinc-950/80 p-3 text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-600 outline-none transition focus:border-zinc-500 read-only:cursor-default read-only:opacity-85 print:hidden"
          />
          {draft.activeQuests.trim() && (
            <div className="hidden whitespace-pre-wrap text-xs leading-snug text-zinc-100 print:block">
              {draft.activeQuests}
            </div>
          )}
        </div>

        <div className={`${cardClass} ${!draft.npcsAndFactions.trim() ? 'print:hidden' : ''}`}>
          <label
            htmlFor="rp-npcs-factions"
            className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-400"
          >
            <Users className="h-3.5 w-3.5 text-zinc-500" />
            NPCs &amp; Factions
          </label>
          <textarea
            id="rp-npcs-factions"
            rows={embedded ? 3 : 5}
            readOnly={readOnly}
            value={draft.npcsAndFactions}
            onChange={(e) => handleChange('npcsAndFactions', e.target.value)}
            onBlur={flushPending}
            placeholder={
              readOnly
                ? 'No NPCs or factions recorded.'
                : 'Allies, patrons, rivals, merchants, guild standings...'
            }
            className="w-full resize-y rounded-lg border border-zinc-800 bg-zinc-950/80 p-3 text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-600 outline-none transition focus:border-zinc-500 read-only:cursor-default read-only:opacity-85 print:hidden"
          />
          {draft.npcsAndFactions.trim() && (
            <div className="hidden whitespace-pre-wrap text-xs leading-snug text-zinc-100 print:block">
              {draft.npcsAndFactions}
            </div>
          )}
        </div>
      </div>

      {/* Character Bio */}
      <div className={`${cardClass} ${!hasBioContent ? 'print:hidden' : ''}`}>
        <div className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-400">
          <BookOpen className="h-3.5 w-3.5 text-zinc-500" />
          Character Bio
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className={!draft.personalityTraits.trim() ? 'print:hidden' : ''}>
            <label
              htmlFor="rp-personality"
              className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-zinc-500"
            >
              Personality Traits
            </label>
            <textarea
              id="rp-personality"
              rows={3}
              readOnly={readOnly}
              value={draft.personalityTraits}
              onChange={(e) => handleChange('personalityTraits', e.target.value)}
              onBlur={flushPending}
              placeholder={readOnly ? '—' : 'Mannerisms, quirks, outlook...'}
              className="w-full resize-y rounded-lg border border-zinc-800 bg-zinc-950/80 p-2.5 text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-600 outline-none transition focus:border-zinc-500 read-only:cursor-default read-only:opacity-85 print:hidden"
            />
            {draft.personalityTraits.trim() && (
              <div className="hidden whitespace-pre-wrap text-xs leading-snug text-zinc-100 print:block">
                {draft.personalityTraits}
              </div>
            )}
          </div>

          <div className={!draft.ideals.trim() ? 'print:hidden' : ''}>
            <label
              htmlFor="rp-ideals"
              className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-zinc-500"
            >
              Ideals
            </label>
            <textarea
              id="rp-ideals"
              rows={3}
              readOnly={readOnly}
              value={draft.ideals}
              onChange={(e) => handleChange('ideals', e.target.value)}
              onBlur={flushPending}
              placeholder={readOnly ? '—' : 'Core principles, beliefs, ambitions...'}
              className="w-full resize-y rounded-lg border border-zinc-800 bg-zinc-950/80 p-2.5 text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-600 outline-none transition focus:border-zinc-500 read-only:cursor-default read-only:opacity-85 print:hidden"
            />
            {draft.ideals.trim() && (
              <div className="hidden whitespace-pre-wrap text-xs leading-snug text-zinc-100 print:block">
                {draft.ideals}
              </div>
            )}
          </div>

          <div className={!draft.bonds.trim() ? 'print:hidden' : ''}>
            <label
              htmlFor="rp-bonds"
              className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-zinc-500"
            >
              Bonds
            </label>
            <textarea
              id="rp-bonds"
              rows={3}
              readOnly={readOnly}
              value={draft.bonds}
              onChange={(e) => handleChange('bonds', e.target.value)}
              onBlur={flushPending}
              placeholder={
                readOnly ? '—' : 'People, places, oaths, or relics that tie you to the world...'
              }
              className="w-full resize-y rounded-lg border border-zinc-800 bg-zinc-950/80 p-2.5 text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-600 outline-none transition focus:border-zinc-500 read-only:cursor-default read-only:opacity-85 print:hidden"
            />
            {draft.bonds.trim() && (
              <div className="hidden whitespace-pre-wrap text-xs leading-snug text-zinc-100 print:block">
                {draft.bonds}
              </div>
            )}
          </div>

          <div className={!draft.flaws.trim() ? 'print:hidden' : ''}>
            <label
              htmlFor="rp-flaws"
              className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-zinc-500"
            >
              Flaws
            </label>
            <textarea
              id="rp-flaws"
              rows={3}
              readOnly={readOnly}
              value={draft.flaws}
              onChange={(e) => handleChange('flaws', e.target.value)}
              onBlur={flushPending}
              placeholder={readOnly ? '—' : 'Weaknesses, secrets, vices, or fears...'}
              className="w-full resize-y rounded-lg border border-zinc-800 bg-zinc-950/80 p-2.5 text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-600 outline-none transition focus:border-zinc-500 read-only:cursor-default read-only:opacity-85 print:hidden"
            />
            {draft.flaws.trim() && (
              <div className="hidden whitespace-pre-wrap text-xs leading-snug text-zinc-100 print:block">
                {draft.flaws}
              </div>
            )}
          </div>

          <div className={`md:col-span-2 ${!draft.appearance.trim() ? 'print:hidden' : ''}`}>
            <label
              htmlFor="rp-appearance"
              className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-zinc-500"
            >
              Appearance
            </label>
            <textarea
              id="rp-appearance"
              rows={3}
              readOnly={readOnly}
              value={draft.appearance}
              onChange={(e) => handleChange('appearance', e.target.value)}
              onBlur={flushPending}
              placeholder={
                readOnly ? '—' : 'Age, height, build, distinctive scars, attire, voice...'
              }
              className="w-full resize-y rounded-lg border border-zinc-800 bg-zinc-950/80 p-2.5 text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-600 outline-none transition focus:border-zinc-500 read-only:cursor-default read-only:opacity-85 print:hidden"
            />
            {draft.appearance.trim() && (
              <div className="hidden whitespace-pre-wrap text-xs leading-snug text-zinc-100 print:block">
                {draft.appearance}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
