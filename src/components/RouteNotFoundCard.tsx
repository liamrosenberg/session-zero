import { useState } from 'react';
import { ArrowLeft, Cloud, RefreshCw, User } from 'lucide-react';
import { FolioSectionRule } from './ui/FolioPrimitives';

export interface RouteNotFoundTarget {
  kind: 'character' | 'campaign' | 'page';
  id?: string;
  pathname: string;
}

interface RouteNotFoundCardProps {
  target: RouteNotFoundTarget;
  currentUsername: string;
  isSupabaseConfigured: boolean;
  isBusy?: boolean;
  onReturnHome: () => void;
  onSyncWithUsername?: (username: string) => Promise<void>;
}

export function RouteNotFoundCard({
  target,
  currentUsername,
  isSupabaseConfigured,
  isBusy = false,
  onReturnHome,
  onSyncWithUsername,
}: RouteNotFoundCardProps) {
  const [showSyncForm, setShowSyncForm] = useState(false);
  const [draftUser, setDraftUser] = useState(currentUsername);

  const eyebrow =
    target.kind === 'character'
      ? '404 · Character Record Missing'
      : target.kind === 'campaign'
        ? '404 · Campaign Record Missing'
        : '404 · Route Not Found';

  const heading =
    target.kind === 'character'
      ? 'Character Not Found'
      : target.kind === 'campaign'
        ? 'Campaign Not Found'
        : 'Page Not Found';

  const description =
    target.kind === 'character'
      ? "This character isn't on this device yet—it may live in another browser, belong to a different player username, or require syncing from the cloud."
      : target.kind === 'campaign'
        ? "This campaign isn't on this device yet—you may need an invite link or Join Code from your DM, a different player username, or cloud sync."
        : 'No character sheet, campaign, or invite route matches the requested address.';

  return (
    <main className="mx-auto max-w-2xl px-3 py-8 sm:px-5 sm:py-12">
      <div className="folio-page space-y-5 px-5 py-6 sm:px-8 sm:py-8">
        <div className="space-y-2">
          <div className="font-folio-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--folio-accent)]">
            {eyebrow}
          </div>
          <h2 className="font-folio-display text-2xl font-semibold tracking-tight text-[var(--folio-ink)] sm:text-[28px]">
            {heading}
          </h2>
          <div className="folio-rule-double pt-1" aria-hidden="true" />
        </div>

        <p className="text-sm leading-relaxed text-[var(--folio-ink-muted)]">{description}</p>

        <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-3 py-2 font-folio-mono text-xs text-[var(--folio-ink-muted)] break-all">
          {target.pathname}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onReturnHome}
            className="inline-flex h-9 items-center gap-1.5 rounded-[2px] bg-[var(--folio-ink)] px-3.5 text-xs font-medium text-[var(--folio-paper)] transition-colors hover:bg-[var(--folio-accent)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Return Home</span>
          </button>

          {isSupabaseConfigured && onSyncWithUsername && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                setDraftUser(currentUsername);
                setShowSyncForm((prev) => !prev);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] px-3.5 text-xs font-medium text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-paper-inset)] disabled:opacity-50"
            >
              <Cloud className="h-3.5 w-3.5" />
              <span>Sign In to Sync</span>
            </button>
          )}
        </div>

        {isSupabaseConfigured && onSyncWithUsername && showSyncForm && (
          <div className="space-y-2.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-4">
            <FolioSectionRule as="h3" title="Sync Account" />
            <p className="text-xs leading-relaxed text-[var(--folio-ink-muted)]">
              Enter your player or DM username to reload synced characters and campaigns from
              Supabase.
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!draftUser.trim() || isBusy) return;
                await onSyncWithUsername(draftUser.trim());
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <div className="relative flex min-w-0 flex-1 items-center">
                <User className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--folio-ink-faint)]" />
                <input
                  type="text"
                  value={draftUser}
                  onChange={(e) => setDraftUser(e.target.value)}
                  aria-label="Username to sync"
                  placeholder="Enter username"
                  className="font-folio-mono h-8 w-full min-w-[160px] rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] pl-8 pr-2.5 text-xs text-[var(--folio-ink)] outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={!draftUser.trim() || isBusy}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[2px] bg-[var(--folio-ink)] px-3 text-xs font-medium text-[var(--folio-paper)] transition-colors hover:bg-[var(--folio-accent)] disabled:opacity-40"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                <span>Sync</span>
              </button>
            </form>
          </div>
        )}
      </div>
    </main>
  );
}
