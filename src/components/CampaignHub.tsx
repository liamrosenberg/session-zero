import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Copy,
  KeyRound,
  Plus,
  Shield,
  Upload,
  Users,
  X,
} from 'lucide-react';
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
const CampaignImportModal = lazy(() =>
  import('./campaign/CampaignImportModal').then((m) => ({ default: m.CampaignImportModal }))
);

interface CampaignHubProps {
  campaigns: CampaignRecord[];
  allCharacters: StoredCharacterRecord[];
  currentUsername: string;
  isBusy: boolean;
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
  errorMessage,
  onDismissError,
  onCreateCampaign,
  onJoinCampaign,
  onImportCampaignBackup,
  onOpenCampaign,
}: CampaignHubProps) {
  const [newName, setNewName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pendingBackup, setPendingBackup] = useState<ParsedCampaignBackup | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const importFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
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
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-5">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-zinc-800/90 pb-4">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold tracking-tight text-zinc-50">Campaigns</h2>
          <p className="mt-1 text-xs text-zinc-400">
            Create a campaign as DM, join a table with a 6-character code, manage party rosters, and
            run live initiative.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900/70 px-2.5 py-1 text-xs font-medium text-zinc-200 transition hover:border-zinc-600 hover:text-white disabled:opacity-40 print:hidden"
              >
                <Upload className="h-3.5 w-3.5 text-zinc-400" />
                <span>Import Campaign</span>
              </button>
            </>
          )}
          <span className="rounded-md border border-zinc-800 bg-zinc-900/60 px-2.5 py-1 font-mono text-[11px] text-zinc-400">
            Signed in as <strong className="text-zinc-100">@{currentUsername}</strong>
          </span>
        </div>
      </div>

      {displayError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-lg border border-zinc-600 bg-zinc-900/90 px-3.5 py-2.5 text-xs text-zinc-100"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-zinc-300" />
            <span className="break-words">{displayError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setImportError(null);
              onDismissError?.();
            }}
            aria-label="Dismiss error"
            className="rounded p-0.5 text-zinc-400 transition hover:text-zinc-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Create & Join Action Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newName.trim() || isBusy) return;
            const ok = await onCreateCampaign(newName.trim());
            if (ok) setNewName('');
          }}
          className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4"
        >
          <div className="mb-2.5 flex items-center gap-2">
            <Shield className="h-3.5 w-3.5 text-zinc-400" />
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-400">
              Create Campaign (DM)
            </h3>
          </div>
          <p className="mb-3 text-xs text-zinc-500">
            Starts a new game with you (<span className="font-mono text-zinc-300">@{currentUsername}</span>) as
            Dungeon Master and generates a shareable Join Code.
          </p>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Curse of Strahd, Friday Night 5e..."
              className="flex-1 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100 outline-none focus:border-zinc-500"
            />
            <button
              type="submit"
              disabled={!newName.trim() || isBusy}
              className="inline-flex shrink-0 items-center gap-1 rounded-md bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-950 transition hover:bg-white disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              Create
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
          className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4"
        >
          <div className="mb-2.5 flex items-center gap-2">
            <KeyRound className="h-3.5 w-3.5 text-zinc-400" />
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-400">
              Join Campaign (Player)
            </h3>
          </div>
          <p className="mb-3 text-xs text-zinc-500">
            Enter a DM&apos;s 6-character Join Code to access the party roster and live initiative
            tracker.
          </p>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              maxLength={12}
              placeholder="e.g. K7M2P9"
              className="flex-1 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-xs uppercase tracking-widest text-zinc-100 outline-none focus:border-zinc-500"
            />
            <button
              type="submit"
              disabled={!joinCode.trim() || isBusy}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-100 transition hover:border-zinc-500 hover:bg-zinc-800 disabled:opacity-40"
            >
              Join
            </button>
          </div>
        </form>
      </div>

      {/* Campaign Directory */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
            Your Campaigns
          </h3>
          <span className="font-mono text-[11px] text-zinc-500">{campaigns.length} active</span>
        </div>

        {campaigns.length === 0 ? (
          <div className="rounded-lg border border-dashed border-zinc-800 bg-zinc-950/50 p-8 text-center">
            <Users className="mx-auto h-5 w-5 text-zinc-600" />
            <p className="mt-2 text-xs text-zinc-400">No campaigns yet.</p>
            <p className="mt-1 text-[11px] text-zinc-500">
              Create a campaign above as a DM or enter a Join Code from your DM to get started.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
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

              return (
                <div
                  key={camp.id}
                  className="flex flex-col justify-between gap-3 rounded-lg border border-zinc-800/90 bg-zinc-950/70 p-4 transition hover:border-zinc-700"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h4 className="truncate text-sm font-semibold text-zinc-100">
                          {camp.name}
                        </h4>
                        {isDm ? (
                          <span className="rounded border border-zinc-600 bg-zinc-800 px-1.5 py-0.2 font-mono text-[9px] font-medium uppercase text-zinc-100">
                            DM
                          </span>
                        ) : isEditor ? (
                          <span className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.2 font-mono text-[9px] font-medium uppercase text-zinc-300">
                            Editor
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-[11px] text-zinc-500">
                        DM: <span className="font-mono text-zinc-400">@{camp.dm_username}</span>
                        {editorCount > 0
                          ? ` · ${editorCount} editor${editorCount === 1 ? '' : 's'}`
                          : ''}{' '}
                        · {partyMemberCount} member{partyMemberCount === 1 ? '' : 's'} · {charCount}{' '}
                        character{charCount === 1 ? '' : 's'}
                        {combatCount > 0
                          ? ` · Combat Rd ${camp.initiative_state.round} (${combatCount})`
                          : ''}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopyCode(camp.id, camp.join_code)}
                      title="Copy campaign join code"
                      className="inline-flex shrink-0 items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 font-mono text-[10px] tracking-wider text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100"
                    >
                      {copiedId === camp.id ? (
                        <>
                          <Check className="h-3 w-3 text-zinc-100" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <span>{camp.join_code}</span>
                          <Copy className="h-3 w-3 text-zinc-500" />
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex items-center justify-end border-t border-zinc-800/70 pt-2.5">
                    <button
                      type="button"
                      onClick={() => onOpenCampaign(camp.id)}
                      className="inline-flex items-center gap-1.5 rounded-md bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-950 transition hover:bg-white"
                    >
                      Open Campaign
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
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
