import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRightLeft, Check, Link2, Plus, Share2, X } from 'lucide-react';
import type { PendingCharacterTransfer } from '../types/character';
import { normalizeCharacterEditors } from '../persistence/storage';

interface CharacterEditorsPopoverProps {
  characterName: string;
  ownerUsername: string | null;
  editors: string[];
  suggestedPlayers?: string[];
  isBusy?: boolean;
  align?: 'left' | 'right';
  compact?: boolean;
  /** Optional shared button box-sizing class override for aligned header bars */
  triggerClassName?: string;
  /** Optional icon sizing class override */
  iconClassName?: string;
  /** Whether the user can add/remove shared editors */
  canManageEditors?: boolean;
  /** Optional canonical URL to copy; defaults to window.location.href */
  directLinkUrl?: string;
  /** Strictly true ONLY when the active user owns this character */
  isOwner?: boolean;
  pendingTransfer?: PendingCharacterTransfer | null;
  onUpdateEditors?: (nextEditors: string[]) => Promise<boolean>;
  onRequestTransfer?: (toUsername: string) => Promise<boolean>;
  onCancelTransfer?: () => Promise<boolean>;
}

export function CharacterEditorsPopover({
  characterName,
  ownerUsername,
  editors,
  suggestedPlayers = [],
  isBusy = false,
  align = 'right',
  compact = false,
  triggerClassName,
  iconClassName,
  canManageEditors = true,
  directLinkUrl,
  isOwner = false,
  pendingTransfer = null,
  onUpdateEditors,
  onRequestTransfer,
  onCancelTransfer,
}: CharacterEditorsPopoverProps) {
  const [open, setOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [input, setInput] = useState('');
  const [hint, setHint] = useState<string | null>(null);
  const [transferInput, setTransferInput] = useState('');
  const [transferHint, setTransferHint] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  const handleCopyDirectLink = async () => {
    try {
      await navigator.clipboard.writeText(directLinkUrl ?? window.location.href);
      setLinkCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setLinkCopied(false);
      }, 2000);
    } catch {
      // Clipboard unavailable; ignore gracefully
    }
  };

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

  const ownerLower = (ownerUsername ?? '').trim().toLowerCase();
  const editorSet = useMemo(
    () => new Set(editors.map((u) => u.trim().toLowerCase())),
    [editors]
  );

  const promotablePlayers = useMemo(
    () =>
      suggestedPlayers.filter((u) => {
        const lower = u.trim().toLowerCase();
        return lower && lower !== ownerLower && !editorSet.has(lower);
      }),
    [suggestedPlayers, ownerLower, editorSet]
  );

  const transferablePlayers = useMemo(
    () =>
      suggestedPlayers.filter((u) => {
        const lower = u.trim().toLowerCase();
        return lower && lower !== ownerLower;
      }),
    [suggestedPlayers, ownerLower]
  );

  const handleRequestTransferSubmit = async (raw: string) => {
    if (!onRequestTransfer) return;
    const cleaned = raw.trim().replace(/^@+/, '').trim();
    if (!cleaned) return;
    if (ownerLower && cleaned.toLowerCase() === ownerLower) {
      setTransferHint('You already own this character.');
      return;
    }
    setTransferHint(null);
    const ok = await onRequestTransfer(cleaned);
    if (ok) {
      setTransferInput('');
    }
  };

  const handleAdd = async (raw: string) => {
    if (!onUpdateEditors) return;
    const cleaned = raw.trim().replace(/^@+/, '').trim();
    if (!cleaned) return;
    const lower = cleaned.toLowerCase();
    if (ownerLower && lower === ownerLower) {
      setHint(`@${ownerUsername} already owns this character.`);
      return;
    }
    if (editorSet.has(lower)) {
      setHint(`@${cleaned} already has edit access.`);
      return;
    }
    setHint(null);
    const next = normalizeCharacterEditors([...editors, cleaned], ownerUsername);
    const ok = await onUpdateEditors(next);
    if (ok) {
      setInput('');
    }
  };

  const handleRemove = async (target: string) => {
    if (!onUpdateEditors) return;
    setHint(null);
    const targetLower = target.trim().toLowerCase();
    const next = editors.filter((u) => u.trim().toLowerCase() !== targetLower);
    await onUpdateEditors(next);
  };

  const showEditorControls = Boolean(canManageEditors && onUpdateEditors);

  return (
    <div ref={containerRef} className="relative inline-flex items-center print:hidden">
      <button
        type="button"
        onClick={() => {
          setHint(null);
          setTransferHint(null);
          setOpen((v) => !v);
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={
          showEditorControls
            ? `Share link or manage edit permissions for ${characterName}`
            : `Share link for ${characterName}`
        }
        className={`${
          triggerClassName
            ? triggerClassName
            : `inline-flex items-center gap-1 rounded-[2px] border font-medium transition-colors ${
                compact ? 'px-2 py-1 text-[10px]' : 'px-2.5 py-1.5 text-[11px]'
              }`
        } ${
          open
            ? 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)]'
            : triggerClassName
              ? ''
              : 'border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
        }`}
      >
        <Share2 className={iconClassName ?? 'h-3 w-3 shrink-0'} />
        <span>Share</span>
        {showEditorControls && editors.length > 0 && (
          <span className="font-folio-mono text-[10px] text-[var(--folio-ink)]">
            ({editors.length})
          </span>
        )}
        {showEditorControls && isOwner && pendingTransfer && (
          <span
            title={`Pending transfer to @${pendingTransfer.toUsername}`}
            className="h-1.5 w-1.5 rounded-full bg-[var(--folio-accent)]"
          />
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={`Share ${characterName || 'Character'}`}
          className={`absolute top-full z-40 mt-1.5 w-[min(18rem,calc(100vw-1.5rem))] rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] p-3.5 text-left text-[var(--folio-ink)] shadow-xl ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="flex items-start justify-between gap-2 border-b border-[var(--folio-rule)] pb-2">
            <div className="min-w-0">
              <h4 className="font-folio-display truncate text-sm font-semibold text-[var(--folio-ink)]">
                Share · {characterName || 'Character'}
              </h4>
              <p className="mt-0.5 text-[10px] italic text-[var(--folio-ink-muted)]">
                {showEditorControls
                  ? 'Copy a direct link or grant edit access to this sheet.'
                  : 'Copy a direct link to open or bookmark this sheet.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close share popover"
              className="rounded-[2px] p-0.5 text-[var(--folio-ink-muted)] transition-colors hover:text-[var(--folio-ink)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Direct Link Section */}
          <div className={showEditorControls ? 'mt-2.5 border-b border-[var(--folio-rule)] pb-2.5' : 'mt-2.5'}>
            <button
              type="button"
              onClick={() => void handleCopyDirectLink()}
              className="flex w-full items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2.5 py-2 text-left transition-colors hover:border-[var(--folio-rule-strong)] hover:bg-[var(--folio-paper-inset)]"
            >
              <div className="flex min-w-0 items-start gap-2">
                {linkCopied ? (
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--folio-accent)]" />
                ) : (
                  <Link2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--folio-ink-muted)]" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[var(--folio-ink)]">
                    Copy Direct Link
                  </div>
                  <div className="text-[10px] text-[var(--folio-ink-muted)]">
                    Canonical URL for this character sheet
                  </div>
                </div>
              </div>
              {linkCopied && (
                <span className="font-folio-mono shrink-0 text-[10px] font-semibold text-[var(--folio-accent)]">
                  Copied
                </span>
              )}
            </button>
          </div>

          {showEditorControls && (
            <>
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
              className="font-folio-mono min-w-0 flex-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 text-[11px] text-[var(--folio-ink)] placeholder:text-[var(--folio-ink-faint)] outline-none focus:border-[var(--folio-rule-strong)]"
            />
            <button
              type="submit"
              disabled={!input.trim() || isBusy}
              className="inline-flex shrink-0 items-center gap-1 rounded-[2px] bg-[var(--folio-ink)] px-2.5 py-1 text-[11px] font-medium text-[var(--folio-paper)] transition-colors hover:bg-[var(--folio-accent)] disabled:opacity-40"
            >
              <Plus className="h-3 w-3" />
              Add
            </button>
          </form>

          {hint && <p className="mt-1.5 text-[10px] text-[var(--folio-accent)]">{hint}</p>}

          {promotablePlayers.length > 0 && (
            <div className="mt-2.5 border-t border-[var(--folio-rule)] pt-2">
              <div className="font-folio-mono mb-1.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink-faint)]">
                Quick Add Campaign Player
              </div>
              <div className="flex flex-wrap gap-1">
                {promotablePlayers.map((u) => (
                  <button
                    key={`quick-share-${u}`}
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleAdd(u)}
                    className="font-folio-mono inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 text-[10px] text-[var(--folio-ink)] transition-colors hover:border-[var(--folio-rule-strong)] disabled:opacity-40"
                  >
                    <Plus className="h-2.5 w-2.5" />@{u}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-2.5 border-t border-[var(--folio-rule)] pt-2">
            <div className="mb-1.5 flex items-center justify-between text-[10px] text-[var(--folio-ink-muted)]">
              <span className="font-folio-mono uppercase tracking-[0.1em]">Shared Editors</span>
              <span className="font-folio-mono">{editors.length}</span>
            </div>

            {editors.length === 0 ? (
              <p className="text-[11px] italic text-[var(--folio-ink-muted)]">
                Only {ownerUsername ? `@${ownerUsername}` : 'the owner'} (and campaign DMs) can edit
                this sheet.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {editors.map((u) => (
                  <span
                    key={`char-ed-${u}`}
                    className="font-folio-mono inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-2 py-0.5 text-[10px] text-[var(--folio-ink)]"
                  >
                    <span>@{u}</span>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRemove(u)}
                      aria-label={`Remove editor @${u}`}
                      className="text-[var(--folio-ink-muted)] transition-colors hover:text-[var(--folio-accent)] disabled:opacity-40"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Transfer Ownership (Owner-only) */}
          {isOwner && onRequestTransfer && (
            <div className="mt-3 border-t border-[var(--folio-rule)] pt-2.5">
              <div className="mb-1 flex items-center gap-1.5">
                <ArrowRightLeft className="h-3 w-3 text-[var(--folio-ink-muted)]" />
                <span className="font-folio-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink)]">
                  Transfer Ownership
                </span>
              </div>
              <p className="text-[10px] italic text-[var(--folio-ink-muted)]">
                Recipient must accept before ownership changes.
              </p>

              {pendingTransfer ? (
                <div className="mt-2 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] p-2 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[var(--folio-ink)]">
                      Pending →{' '}
                      <strong className="font-folio-mono">@{pendingTransfer.toUsername}</strong>
                    </span>
                    {onCancelTransfer && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void onCancelTransfer()}
                        className="shrink-0 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-ink-muted)] transition-colors hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)] disabled:opacity-40"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!transferInput.trim() || isBusy) return;
                      await handleRequestTransferSubmit(transferInput);
                    }}
                    className="mt-2 flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      value={transferInput}
                      onChange={(e) => {
                        setTransferInput(e.target.value);
                        if (transferHint) setTransferHint(null);
                      }}
                      placeholder="New owner username..."
                      aria-label={`Transfer ${characterName} ownership to username`}
                      className="font-folio-mono min-w-0 flex-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 text-[11px] text-[var(--folio-ink)] placeholder:text-[var(--folio-ink-faint)] outline-none focus:border-[var(--folio-rule-strong)]"
                    />
                    <button
                      type="submit"
                      disabled={!transferInput.trim() || isBusy}
                      className="inline-flex shrink-0 items-center gap-1 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2 py-1 text-[11px] font-medium text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-ink)] hover:text-[var(--folio-paper)] disabled:opacity-40"
                    >
                      Send
                    </button>
                  </form>

                  {transferHint && (
                    <p className="mt-1 text-[10px] text-[var(--folio-accent)]">{transferHint}</p>
                  )}

                  {transferablePlayers.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {transferablePlayers.map((u) => (
                        <button
                          key={`quick-xfer-${u}`}
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleRequestTransferSubmit(u)}
                          className="font-folio-mono inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 text-[10px] text-[var(--folio-ink)] transition-colors hover:border-[var(--folio-rule-strong)] disabled:opacity-40"
                        >
                          <ArrowRightLeft className="h-2.5 w-2.5" />@{u}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
