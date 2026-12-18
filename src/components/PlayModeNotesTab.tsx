import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Check, Compass, ScrollText, Users } from 'lucide-react';
import type { CharacterRpNotes } from '../types/character';
import { FolioSectionRule } from './ui/FolioPrimitives';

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

  const sectionClass = embedded
    ? 'rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3 text-[var(--folio-ink)]'
    : 'space-y-2';

  const textareaClass =
    'folio-pencil-box w-full resize-y p-3 text-xs leading-relaxed text-[var(--folio-ink)] placeholder:text-[var(--folio-ink-faint)] outline-none transition-colors focus:border-[var(--folio-rule-strong)] read-only:cursor-default read-only:opacity-85 print:hidden';

  const statusBadge = (
    <span className="font-folio-mono inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-2 py-0.5 text-[10px] text-[var(--folio-ink-muted)]">
      {readOnly ? (
        'Read-only'
      ) : hasPendingDraft || autoSaveStatus === 'saving' ? (
        'Auto-saving...'
      ) : autoSaveStatus === 'saved' ? (
        <>
          <Check className="h-3 w-3 text-[var(--folio-ink)]" />
          <span className="text-[var(--folio-ink)]">Auto-saved</span>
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
      className={`${embedded ? 'space-y-3' : 'space-y-5'} ${
        !hasAnyNotesContent ? 'print:hidden' : ''
      }`}
    >
      {/* Header & Auto-Save Indicator */}
      {embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <p className="text-[11px] italic text-[var(--folio-ink-muted)]">
            Track personality, appearance, backstory, quests, and session notes.
          </p>
          {statusBadge}
        </div>
      ) : (
        <FolioSectionRule
          as="h3"
          title={
            <span className="inline-flex items-center gap-1.5">
              <ScrollText className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
              Notes &amp; Roleplay
            </span>
          }
          subtitle="Session events, NPCs, quests, and character details"
          rightSlot={<div className="print:hidden">{statusBadge}</div>}
        />
      )}

      {/* Session Scratchpad */}
      <div className={`${sectionClass} ${!draft.sessionScratchpad.trim() ? 'print:hidden' : ''}`}>
        <label
          htmlFor="rp-session-scratchpad"
          className="font-folio-mono mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]"
        >
          <ScrollText className="h-3.5 w-3.5 text-[var(--folio-ink-faint)]" />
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
          className={textareaClass}
        />
        {draft.sessionScratchpad.trim() && (
          <div className="hidden whitespace-pre-wrap text-xs leading-snug text-[var(--folio-ink)] print:block">
            {draft.sessionScratchpad}
          </div>
        )}
      </div>

      {/* Active Quests & NPCs / Factions */}
      <div
        className={`${
          embedded ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-1 gap-5 lg:grid-cols-2'
        } ${!draft.activeQuests.trim() && !draft.npcsAndFactions.trim() ? 'print:hidden' : ''}`}
      >
        <div className={`${sectionClass} ${!draft.activeQuests.trim() ? 'print:hidden' : ''}`}>
          <label
            htmlFor="rp-active-quests"
            className="font-folio-mono mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]"
          >
            <Compass className="h-3.5 w-3.5 text-[var(--folio-ink-faint)]" />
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
            className={textareaClass}
          />
          {draft.activeQuests.trim() && (
            <div className="hidden whitespace-pre-wrap text-xs leading-snug text-[var(--folio-ink)] print:block">
              {draft.activeQuests}
            </div>
          )}
        </div>

        <div className={`${sectionClass} ${!draft.npcsAndFactions.trim() ? 'print:hidden' : ''}`}>
          <label
            htmlFor="rp-npcs-factions"
            className="font-folio-mono mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]"
          >
            <Users className="h-3.5 w-3.5 text-[var(--folio-ink-faint)]" />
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
            className={textareaClass}
          />
          {draft.npcsAndFactions.trim() && (
            <div className="hidden whitespace-pre-wrap text-xs leading-snug text-[var(--folio-ink)] print:block">
              {draft.npcsAndFactions}
            </div>
          )}
        </div>
      </div>

      {/* Character Bio */}
      <div className={`${sectionClass} ${!hasBioContent ? 'print:hidden' : ''}`}>
        <div className="font-folio-mono mb-2.5 flex items-center gap-1.5 border-b border-[var(--folio-rule)] pb-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
          <BookOpen className="h-3.5 w-3.5 text-[var(--folio-ink-faint)]" />
          Character Bio
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className={!draft.personalityTraits.trim() ? 'print:hidden' : ''}>
            <label
              htmlFor="rp-personality"
              className="font-folio-mono mb-1 block text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]"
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
              className={textareaClass}
            />
            {draft.personalityTraits.trim() && (
              <div className="hidden whitespace-pre-wrap text-xs leading-snug text-[var(--folio-ink)] print:block">
                {draft.personalityTraits}
              </div>
            )}
          </div>

          <div className={!draft.ideals.trim() ? 'print:hidden' : ''}>
            <label
              htmlFor="rp-ideals"
              className="font-folio-mono mb-1 block text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]"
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
              className={textareaClass}
            />
            {draft.ideals.trim() && (
              <div className="hidden whitespace-pre-wrap text-xs leading-snug text-[var(--folio-ink)] print:block">
                {draft.ideals}
              </div>
            )}
          </div>

          <div className={!draft.bonds.trim() ? 'print:hidden' : ''}>
            <label
              htmlFor="rp-bonds"
              className="font-folio-mono mb-1 block text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]"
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
              className={textareaClass}
            />
            {draft.bonds.trim() && (
              <div className="hidden whitespace-pre-wrap text-xs leading-snug text-[var(--folio-ink)] print:block">
                {draft.bonds}
              </div>
            )}
          </div>

          <div className={!draft.flaws.trim() ? 'print:hidden' : ''}>
            <label
              htmlFor="rp-flaws"
              className="font-folio-mono mb-1 block text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]"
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
              className={textareaClass}
            />
            {draft.flaws.trim() && (
              <div className="hidden whitespace-pre-wrap text-xs leading-snug text-[var(--folio-ink)] print:block">
                {draft.flaws}
              </div>
            )}
          </div>

          <div className={`md:col-span-2 ${!draft.appearance.trim() ? 'print:hidden' : ''}`}>
            <label
              htmlFor="rp-appearance"
              className="font-folio-mono mb-1 block text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]"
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
              className={textareaClass}
            />
            {draft.appearance.trim() && (
              <div className="hidden whitespace-pre-wrap text-xs leading-snug text-[var(--folio-ink)] print:block">
                {draft.appearance}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
