import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Share2, X } from 'lucide-react';
import { normalizeCharacterEditors } from '../persistence/storage';

interface CharacterEditorsPopoverProps {
  characterName: string;
  ownerUsername: string | null;
  editors: string[];
  suggestedPlayers?: string[];
  isBusy?: boolean;
  align?: 'left' | 'right';
  compact?: boolean;
  onUpdateEditors: (nextEditors: string[]) => Promise<boolean>;
}

export function CharacterEditorsPopover({
  characterName,
  ownerUsername,
  editors,
  suggestedPlayers = [],
  isBusy = false,
  align = 'right',
  compact = false,
  onUpdateEditors,
}: CharacterEditorsPopoverProps) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [hint, setHint] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const promotablePlayers = useMemo(() => {
    const ownerLower = ownerUsername?.trim().toLowerCase() ?? '';
    const editorSet = new Set(editors.map((u) => u.trim().toLowerCase()));
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of suggestedPlayers) {
      const cleaned = raw.trim().replace(/^@+/, '').trim();
      if (!cleaned) continue;
      const lower = cleaned.toLowerCase();
      if (ownerLower && lower === ownerLower) continue;
      if (editorSet.has(lower) || seen.has(lower)) continue;
      seen.add(lower);
      out.push(cleaned);
    }
    return out.sort((a, b) => a.localeCompare(b));
  }, [suggestedPlayers, ownerUsername, editors]);

  const handleAdd = async (rawUsername: string) => {
    setHint(null);
    const cleaned = rawUsername.trim().replace(/^@+/, '').trim();
    if (!cleaned) return;
    if (ownerUsername && cleaned.toLowerCase() === ownerUsername.trim().toLowerCase()) {
      setHint(`@${cleaned} already owns this character.`);
      return;
    }
    if (editors.some((u) => u.trim().toLowerCase() === cleaned.toLowerCase())) {
      setHint(`@${cleaned} already has edit access.`);
      return;
    }
    const next = normalizeCharacterEditors([...editors, cleaned], ownerUsername);
    const ok = await onUpdateEditors(next);
    if (ok) {
      setInput('');
    }
  };

  const handleRemove = async (target: string) => {
    setHint(null);
    const targetLower = target.trim().toLowerCase();
    const next = editors.filter((u) => u.trim().toLowerCase() !== targetLower);
    await onUpdateEditors(next);
  };

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => {
          setHint(null);
          setOpen((v) => !v);
        }}
        aria-expanded={open}
        title={`Manage edit permissions for ${characterName}`}
        className={`inline-flex items-center gap-1 rounded-md border font-medium transition ${
          compact ? 'px-2 py-1 text-[10px]' : 'px-2.5 py-1.5 text-[11px]'
        } ${
          open
            ? 'border-zinc-500 bg-zinc-800 text-zinc-100'
            : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600 hover:text-zinc-100'
        }`}
      >
        <Share2 className={compact ? 'h-3 w-3' : 'h-3 w-3'} />
        <span>Share</span>
        {editors.length > 0 && (
          <span className="rounded bg-zinc-800 px-1 font-mono text-[9px] text-zinc-200">
            {editors.length}
          </span>
        )}
      </button>

      {open && (
        <div
          className={`absolute top-full z-40 mt-1.5 w-[min(18rem,calc(100vw-2rem))] rounded-xl border border-zinc-700 bg-zinc-950 p-3.5 text-left shadow-2xl ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h4 className="truncate text-xs font-semibold text-zinc-100">
                Share · {characterName || 'Character'}
              </h4>
              <p className="mt-0.5 text-[10px] text-zinc-500">
                Grant edit access to this character sheet only.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close share popover"
              className="rounded p-0.5 text-zinc-500 transition hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!input.trim() || isBusy) return;
              await handleAdd(input);
            }}
            className="mt-2.5 flex items-center gap-1.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (hint) setHint(null);
              }}
              placeholder="Username..."
              aria-label={`Add editor username for ${characterName}`}
              className="min-w-0 flex-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 font-mono text-[11px] text-zinc-100 outline-none focus:border-zinc-500"
            />
            <button
              type="submit"
              disabled={!input.trim() || isBusy}
              className="inline-flex shrink-0 items-center gap-1 rounded-md bg-zinc-100 px-2.5 py-1 text-[11px] font-medium text-zinc-950 transition hover:bg-white disabled:opacity-40"
            >
              <Plus className="h-3 w-3" />
              Add
            </button>
          </form>

          {hint && <p className="mt-1.5 text-[10px] text-zinc-400">{hint}</p>}

          {promotablePlayers.length > 0 && (
            <div className="mt-2.5 border-t border-zinc-800/80 pt-2">
              <div className="mb-1.5 text-[9px] font-semibold uppercase tracking-wider text-zinc-500">
                Campaign Roster
              </div>
              <div className="flex flex-wrap gap-1">
                {promotablePlayers.map((playerName) => (
                  <button
                    key={playerName}
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleAdd(playerName)}
                    title={`Grant edit access to @${playerName}`}
                    className="inline-flex items-center gap-0.5 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300 transition hover:border-zinc-500 hover:text-zinc-100 disabled:opacity-40"
                  >
                    <Plus className="h-2.5 w-2.5 text-zinc-500" />@{playerName}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-2.5 border-t border-zinc-800/80 pt-2">
            <div className="mb-1.5 text-[9px] font-semibold uppercase tracking-wider text-zinc-500">
              Sheet Editors ({editors.length})
            </div>
            {editors.length === 0 ? (
              <p className="text-[10px] text-zinc-500">
                Not shared with any individual editors yet.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {editors.map((editorName) => (
                  <span
                    key={editorName}
                    className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-200"
                  >
                    <span>@{editorName}</span>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleRemove(editorName)}
                      title={`Remove @${editorName} from ${characterName}`}
                      aria-label={`Remove ${editorName} from ${characterName}`}
                      className="rounded p-0.5 text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-40"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
