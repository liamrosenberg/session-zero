import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Link2, Share2, Ticket, X } from 'lucide-react';
import { buildAbsoluteUrl } from '../utils/router';

interface CampaignSharePopoverProps {
  campaignName: string;
  joinCode: string;
  /** Optional canonical URL for Copy Direct Link; defaults to window.location.href */
  directLinkUrl?: string;
  /** Brief sublabel for Copy Direct Link */
  directLinkSublabel?: string;
  /** Optional trigger class override */
  triggerClassName?: string;
}

type CopiedKind = 'invite' | 'code' | 'direct' | null;

export function CampaignSharePopover({
  campaignName,
  joinCode,
  directLinkUrl,
  directLinkSublabel = 'Current view URL for this campaign',
  triggerClassName,
}: CampaignSharePopoverProps) {
  const [open, setOpen] = useState(false);
  const [copiedKind, setCopiedKind] = useState<CopiedKind>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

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

  const copyText = async (kind: Exclude<CopiedKind, null>, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKind(kind);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        setCopiedKind((prev) => (prev === kind ? null : prev));
      }, 2000);
    } catch {
      // Clipboard unavailable; ignore gracefully
    }
  };

  return (
    <div ref={containerRef} className="relative inline-flex items-center print:hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        title={`Share ${campaignName} invite link, join code, or direct URL`}
        className={
          triggerClassName
            ? `${triggerClassName} ${
                open
                  ? 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)]'
                  : ''
              }`
            : `inline-flex h-8 items-center gap-1.5 rounded-[2px] border px-2.5 text-xs font-medium transition-colors ${
                open
                  ? 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)]'
                  : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink)] hover:border-[var(--folio-rule-strong)] hover:bg-[var(--folio-paper-inset)]'
              }`
        }
      >
        <Share2 className="h-3.5 w-3.5 shrink-0" />
        <span>Share</span>
      </button>

      {open && (
        <div
          role="menu"
          aria-label={`Share ${campaignName}`}
          className="absolute left-0 top-full z-40 mt-1.5 w-[min(17.5rem,calc(100vw-1.5rem))] rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] p-2.5 text-left text-[var(--folio-ink)] shadow-sm sm:left-auto sm:right-0"
        >
          <div className="mb-2 flex items-start justify-between gap-2 border-b border-[var(--folio-rule)] pb-2">
            <div className="min-w-0">
              <div className="font-folio-display truncate text-sm font-semibold text-[var(--folio-ink)]">
                Share · {campaignName}
              </div>
              <div className="mt-0.5 text-[10px] italic text-[var(--folio-ink-muted)]">
                Invite players or share this view.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close share menu"
              className="rounded-[2px] p-0.5 text-[var(--folio-ink-muted)] transition-colors hover:text-[var(--folio-ink)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-1">
            <button
              type="button"
              role="menuitem"
              onClick={() =>
                void copyText('invite', buildAbsoluteUrl({ view: 'join', code: joinCode }))
              }
              className="flex w-full items-center justify-between gap-2 rounded-[2px] border border-transparent px-2 py-1.5 text-left transition-colors hover:border-[var(--folio-rule)] hover:bg-[var(--folio-paper-inset)]"
            >
              <div className="flex min-w-0 items-start gap-2">
                {copiedKind === 'invite' ? (
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--folio-accent)]" />
                ) : (
                  <Link2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--folio-ink-muted)]" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[var(--folio-ink)]">
                    Copy Invite Link
                  </div>
                  <div className="font-folio-mono truncate text-[10px] text-[var(--folio-ink-muted)]">
                    /join/{joinCode}
                  </div>
                </div>
              </div>
              {copiedKind === 'invite' && (
                <span className="font-folio-mono shrink-0 text-[10px] font-semibold text-[var(--folio-accent)]">
                  Copied
                </span>
              )}
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => void copyText('code', joinCode)}
              className="flex w-full items-center justify-between gap-2 rounded-[2px] border border-transparent px-2 py-1.5 text-left transition-colors hover:border-[var(--folio-rule)] hover:bg-[var(--folio-paper-inset)]"
            >
              <div className="flex min-w-0 items-start gap-2">
                {copiedKind === 'code' ? (
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--folio-accent)]" />
                ) : (
                  <Ticket className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--folio-ink-muted)]" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[var(--folio-ink)]">Copy Join Code</div>
                  <div className="font-folio-mono text-[10px] tracking-wider text-[var(--folio-ink-muted)]">
                    {joinCode}
                  </div>
                </div>
              </div>
              {copiedKind === 'code' && (
                <span className="font-folio-mono shrink-0 text-[10px] font-semibold text-[var(--folio-accent)]">
                  Copied
                </span>
              )}
            </button>

            <div className="my-1 border-t border-[var(--folio-rule)]" />

            <button
              type="button"
              role="menuitem"
              onClick={() => void copyText('direct', directLinkUrl ?? window.location.href)}
              className="flex w-full items-center justify-between gap-2 rounded-[2px] border border-transparent px-2 py-1.5 text-left transition-colors hover:border-[var(--folio-rule)] hover:bg-[var(--folio-paper-inset)]"
            >
              <div className="flex min-w-0 items-start gap-2">
                {copiedKind === 'direct' ? (
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--folio-accent)]" />
                ) : (
                  <Copy className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--folio-ink-muted)]" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[var(--folio-ink)]">
                    Copy Direct Link
                  </div>
                  <div className="text-[10px] text-[var(--folio-ink-muted)]">
                    {directLinkSublabel}
                  </div>
                </div>
              </div>
              {copiedKind === 'direct' && (
                <span className="font-folio-mono shrink-0 text-[10px] font-semibold text-[var(--folio-accent)]">
                  Copied
                </span>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
