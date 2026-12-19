import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, Check, Copy, Link2, Plus, Upload, X } from 'lucide-react';
import type { CampaignRecord } from '../types/campaign';
import type { StoredCharacterRecord } from '../persistence/storage';
import {
  MAX_CAMPAIGN_BACKUP_BYTES,
  parseCampaignBackupJson,
  type ParsedCampaignBackup,
} from '../persistence/campaignBackup';
import {
  canEditCampaign,
  collectCampaignMembers,
  isCampaignEditor,
  isPrimaryDm,
} from '../persistence/campaigns';
import { buildAbsoluteUrl, buildPath, isPlainLeftClick } from '../utils/router';
import { FolioSectionRule } from './ui/FolioPrimitives';

const CampaignImportModal = lazy(() =>
  import('./campaign/CampaignImportModal').then((m) => ({ default: m.CampaignImportModal }))
);

interface CampaignHubProps {
  campaigns: CampaignRecord[];
  allCharacters: StoredCharacterRecord[];
  currentUsername: string;
  isBusy: boolean;
  initialJoinCode?: string | null;
  onClearInitialJoinCode?: () => void;
  errorMessage?: string | null;
  onDismissError?: () => void;
  onCreateCampaign: (name: string) => Promise<boolean>;
  onJoinCampaign: (joinCode: string) => Promise<boolean>;
  onImportCampaignBackup?: (
    backup: ParsedCampaignBackup,
    options: { campaignName: string; includeCharacters: boolean }
  ) => Promise<boolean>;
  onOpenCampaign: (campaignId: string) => void;
}

export function CampaignHub({
  campaigns,
  allCharacters,
  currentUsername,
  isBusy,
  initialJoinCode = null,
  onClearInitialJoinCode,
  errorMessage,
  onDismissError,
  onCreateCampaign,
  onJoinCampaign,
  onImportCampaignBackup,
  onOpenCampaign,
}: CampaignHubProps) {
  const [newName, setNewName] = useState('');
  const [joinCode, setJoinCode] = useState(() => initialJoinCode?.trim().toUpperCase() ?? '');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);
  const [pendingBackup, setPendingBackup] = useState<ParsedCampaignBackup | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const copyInviteTimerRef = useRef<number | null>(null);
  const importFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialJoinCode) {
      setJoinCode(initialJoinCode.trim().toUpperCase());
    }
  }, [initialJoinCode]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
      if (copyInviteTimerRef.current !== null) {
        window.clearTimeout(copyInviteTimerRef.current);
        copyInviteTimerRef.current = null;
      }
    };
  }, []);

  const handleCopyCode = async (id: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(id);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2000);
    } catch {
      // Fallback ignored gracefully
    }
  };

  const handleCopyInviteLink = async (id: string, code: string) => {
    try {
      await navigator.clipboard.writeText(buildAbsoluteUrl({ view: 'join', code }));
      setCopiedInviteId(id);
      if (copyInviteTimerRef.current !== null) {
        window.clearTimeout(copyInviteTimerRef.current);
      }
      copyInviteTimerRef.current = window.setTimeout(() => {
        copyInviteTimerRef.current = null;
        setCopiedInviteId((prev) => (prev === id ? null : prev));
      }, 2000);
    } catch {
      // Fallback ignored gracefully
    }
  };

  const handleSelectBackupFile = async (file: File) => {
    setImportError(null);
    if (file.size > MAX_CAMPAIGN_BACKUP_BYTES) {
      setImportError('Import failed: backup file exceeds the 10 MB size limit.');
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      setImportError('Import failed: could not read the selected file.');
      return;
    }
    const parsed = parseCampaignBackupJson(text);
    if ('error' in parsed) {
      setImportError(parsed.error);
      return;
    }
    setPendingBackup(parsed.backup);
  };

  const displayError = importError || errorMessage || null;

  return (
    <div className="mx-auto max-w-5xl sm:px-5 sm:py-6">
      <div className="folio-page space-y-6 px-4 py-5 sm:px-8 sm:py-7">
        {/* Folio Masthead */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="font-folio-mono text-[10px] font-medium uppercase tracking-[0.16em] text-[var(--folio-ink-faint)]">
                Tabletop Campaign Ledger
              </div>
              <h2 className="font-folio-display mt-0.5 text-2xl font-semibold tracking-tight text-[var(--folio-ink)] sm:text-[28px]">
                Campaigns
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[var(--folio-ink-muted)]">
                Create a campaign as Dungeon Master, join a table with a 6-character code, manage
                party rosters, and run live initiative.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {onImportCampaignBackup && (
                <>
                  <input
                    ref={importFileRef}
                    type="file"
                    accept=".json,application/json"
                    aria-label="Import campaign backup JSON file"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) void handleSelectBackupFile(f);
                    }}
                  />
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => importFileRef.current?.click()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] px-2.5 text-xs font-medium text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-ink)] hover:text-[var(--folio-paper)] disabled:opacity-40 print:hidden"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Import Campaign</span>
                  </button>
                </>
              )}
              <span className="font-folio-mono text-[11px] text-[var(--folio-ink-muted)]">
                Signed in as{' '}
                <strong className="font-semibold text-[var(--folio-ink)]">@{currentUsername}</strong>
              </span>
            </div>
          </div>
          <div className="folio-rule-double" />
        </div>

        {initialJoinCode && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-3.5 py-2.5 text-xs text-[var(--folio-ink)]"
          >
            <div>
              <span className="font-folio-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-accent)]">
                Campaign Invite ·{' '}
              </span>
              Join code{' '}
              <span className="font-folio-mono font-semibold text-[var(--folio-ink)]">
                {initialJoinCode}
              </span>{' '}
              is pre-filled below. Switch{' '}
              <span className="font-folio-mono">@{currentUsername}</span> in the top bar if needed,
              then click <strong>Join</strong>.
            </div>
            {onClearInitialJoinCode && (
              <button
                type="button"
                onClick={onClearInitialJoinCode}
                aria-label="Dismiss invite banner"
                className="rounded-[2px] p-0.5 text-[var(--folio-ink-muted)] transition-colors hover:text-[var(--folio-ink)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {displayError && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-3.5 py-2.5 text-xs text-[var(--folio-ink)]"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--folio-accent)]" />
              <span className="break-words">{displayError}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setImportError(null);
                onDismissError?.();
              }}
              aria-label="Dismiss error"
              className="rounded-[2px] p-0.5 text-[var(--folio-ink-muted)] transition-colors hover:text-[var(--folio-ink)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Create & Join Two-Column Ledger Strip */}
        <div className="grid grid-cols-1 divide-y divide-[var(--folio-rule)] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] md:grid-cols-2 md:divide-x md:divide-y-0 rounded-[2px]">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newName.trim() || isBusy) return;
              const ok = await onCreateCampaign(newName.trim());
              if (ok) setNewName('');
            }}
            className="space-y-2.5 p-4"
          >
            <FolioSectionRule as="h3" title="Create Campaign (DM)" />
            <p className="text-xs leading-relaxed text-[var(--folio-ink-muted)]">
              Starts a new table with{' '}
              <span className="font-folio-mono text-[var(--folio-ink)]">@{currentUsername}</span> as
              Dungeon Master and generates a shareable Join Code.
            </p>
            <div className="flex items-center gap-2 pt-0.5">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Curse of Strahd, Friday Night 5e..."
                className="min-w-0 flex-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] px-2.5 py-1.5 text-xs text-[var(--folio-ink)] placeholder:text-[var(--folio-ink-faint)] outline-none transition-colors focus:border-[var(--folio-rule-strong)]"
              />
              <button
                type="submit"
                disabled={!newName.trim() || isBusy}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-[2px] bg-[var(--folio-ink)] px-3 text-xs font-medium text-[var(--folio-paper)] transition-colors hover:bg-[var(--folio-accent)] disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create</span>
              </button>
            </div>
          </form>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!joinCode.trim() || isBusy) return;
              const ok = await onJoinCampaign(joinCode.trim());
              if (ok) setJoinCode('');
            }}
            className="space-y-2.5 p-4"
          >
            <FolioSectionRule as="h3" title="Join Campaign (Player)" />
            <p className="text-xs leading-relaxed text-[var(--folio-ink-muted)]">
              Enter a Dungeon Master&apos;s 6-character Join Code to access the party roster and
              live initiative tracker.
            </p>
            <div className="flex items-center gap-2 pt-0.5">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                maxLength={12}
                placeholder="e.g. K7M2P9"
                className="font-folio-mono min-w-0 flex-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] px-2.5 py-1.5 text-xs uppercase tracking-widest text-[var(--folio-ink)] placeholder:text-[var(--folio-ink-faint)] outline-none transition-colors focus:border-[var(--folio-rule-strong)]"
              />
              <button
                type="submit"
                disabled={!joinCode.trim() || isBusy}
                className="inline-flex h-8 shrink-0 items-center rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] px-3.5 text-xs font-medium text-[var(--folio-ink)] transition-colors hover:bg-[var(--folio-ink)] hover:text-[var(--folio-paper)] disabled:opacity-40"
              >
                Join
              </button>
            </div>
          </form>
        </div>

        {/* Campaign Index Ledger */}
        <section className="space-y-3">
          <FolioSectionRule
            as="h3"
            variant="double"
            title="Your Campaigns"
            rightSlot={
              <span className="font-folio-mono text-[11px] text-[var(--folio-ink-muted)]">
                {campaigns.length} active
              </span>
            }
          />

          {campaigns.length === 0 ? (
            <div className="border border-dashed border-[var(--folio-rule)] bg-[var(--folio-paper-inset)]/60 px-6 py-10 text-center rounded-[2px]">
              <p className="font-folio-display text-base font-medium text-[var(--folio-ink)]">
                No campaigns recorded yet.
              </p>
              <p className="mt-1 text-xs italic text-[var(--folio-ink-muted)]">
                Create a campaign above as a DM or enter a Join Code from your DM to begin.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--folio-rule)] border-b border-[var(--folio-rule)]">
              {campaigns.map((camp) => {
                const isDm = isPrimaryDm(camp, currentUsername);
                const isEditor = isCampaignEditor(camp, currentUsername);
                const campaignCharacters = allCharacters.filter((c) => c.campaign_id === camp.id);
                const charCount = campaignCharacters.length;
                const partyMemberCount = collectCampaignMembers(camp, campaignCharacters).length;
                const canManageCamp = canEditCampaign(camp, currentUsername);
                const combatCount =
                  !canManageCamp && camp.initiative_state.visibleToPlayers === false
                    ? 0
                    : camp.initiative_state.combatants.length;
                const editorCount = camp.editor_usernames?.length ?? 0;
                const roleLabel = isDm ? 'DM' : isEditor ? 'Co-DM' : 'Player';

                return (
                  <div
                    key={camp.id}
                    className="flex flex-col justify-between gap-3 py-3.5 transition-colors hover:bg-[var(--folio-paper-inset)]/55 sm:flex-row sm:items-center sm:px-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <h4 className="font-folio-display truncate text-lg font-semibold leading-snug text-[var(--folio-ink)]">
                          <a
                            href={buildPath({
                              view: 'campaign',
                              campaignId: camp.id,
                              section: 'party',
                            })}
                            onClick={(e) => {
                              if (isPlainLeftClick(e)) {
                                e.preventDefault();
                                onOpenCampaign(camp.id);
                              }
                            }}
                            className="hover:underline"
                          >
                            {camp.name}
                          </a>
                        </h4>
                        <span
                          className={`font-folio-mono text-[10px] font-semibold uppercase tracking-[0.1em] ${
                            isDm
                              ? 'text-[var(--folio-accent)]'
                              : isEditor
                                ? 'text-[var(--folio-brass)]'
                                : 'text-[var(--folio-ink-faint)]'
                          }`}
                        >
                          {roleLabel}
                        </span>
                      </div>

                      <p className="mt-0.5 text-xs text-[var(--folio-ink-muted)]">
                        <span>
                          DM{' '}
                          <span className="font-folio-mono text-[11px] text-[var(--folio-ink)]">
                            @{camp.dm_username}
                          </span>
                        </span>
                        {editorCount > 0 && (
                          <span>
                            {' '}
                            · {editorCount} editor{editorCount === 1 ? '' : 's'}
                          </span>
                        )}
                        <span>
                          {' '}
                          · {partyMemberCount} member{partyMemberCount === 1 ? '' : 's'} ·{' '}
                          {charCount} character{charCount === 1 ? '' : 's'}
                        </span>
                        {combatCount > 0 && (
                          <span className="font-medium text-[var(--folio-accent)]">
                            {' '}
                            · Combat Rd {camp.initiative_state.round} ({combatCount})
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyCode(camp.id, camp.join_code)}
                        title="Copy campaign join code"
                        className="font-folio-mono inline-flex h-8 items-center gap-1.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-2.5 text-[11px] tracking-wider text-[var(--folio-ink)] transition-colors hover:border-[var(--folio-rule-strong)] hover:bg-[var(--folio-paper-elevated)]"
                      >
                        {copiedId === camp.id ? (
                          <>
                            <Check className="h-3 w-3 text-[var(--folio-accent)]" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <span>{camp.join_code}</span>
                            <Copy className="h-3 w-3 text-[var(--folio-ink-faint)]" />
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleCopyInviteLink(camp.id, camp.join_code)}
                        title="Copy clickable invite link (/join/...)"
                        className="inline-flex h-8 items-center gap-1.5 rounded-[2px] border border-transparent px-2 text-xs font-medium text-[var(--folio-ink-muted)] transition-colors hover:border-[var(--folio-rule)] hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)] print:hidden"
                      >
                        {copiedInviteId === camp.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[var(--folio-accent)]" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Link2 className="h-3.5 w-3.5" />
                            <span>Copy Invite Link</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey) {
                            window.open(
                              buildPath({
                                view: 'campaign',
                                campaignId: camp.id,
                                section: 'party',
                              }),
                              '_blank',
                              'noopener'
                            );
                            return;
                          }
                          onOpenCampaign(camp.id);
                        }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-[2px] bg-[var(--folio-ink)] px-3 text-xs font-medium text-[var(--folio-paper)] transition-colors hover:bg-[var(--folio-accent)]"
                      >
                        <span>Open Campaign</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {pendingBackup && onImportCampaignBackup && (
        <Suspense fallback={null}>
          <CampaignImportModal
            backup={pendingBackup}
            isBusy={isBusy}
            errorMessage={errorMessage}
            onCancel={() => setPendingBackup(null)}
            onConfirmImport={async (opts) => {
              const ok = await onImportCampaignBackup(pendingBackup, opts);
              if (ok) {
                setPendingBackup(null);
              }
              return ok;
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
