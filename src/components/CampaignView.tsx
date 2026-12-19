import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eye,
  Filter,
  Link2,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Settings,
  Swords,
  Trash2,
  Upload,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  CampaignRecord,
  CampaignSharedData,
  InitiativeState,
} from '../types/campaign';
import type { CompendiumData } from '../types/compendium';
import type { CharacterSheet, CharacterState } from '../types/character';
import {
  downloadCampaignBackupJson,
  MAX_CAMPAIGN_BACKUP_BYTES,
  parseCampaignBackupJson,
  type ParsedCampaignBackup,
} from '../persistence/campaignBackup';
import {
  collectAvailableSources,
  getCoreSourcesForRuleset,
  getEditionSources,
  getSourceLabel,
} from '../data/sources';
import {
  canEditCharacter,
  canManageCharacterEditors,
  isCharacterOwner,
  isEditingViaCharacterShare,
  isVisibleStandaloneCharacter,
  type StoredCharacterRecord,
} from '../persistence/storage';
import {
  canEditCampaign,
  collectCampaignMembers,
  isCampaignEditor,
  isPrimaryDm,
  normalizeEditorUsernames,
} from '../persistence/campaigns';
import { computeCharacterSheetCore } from '../engine/calculatorCore';
import { formatSigned } from '../engine/constants';
import type { CharacterVitalsAction } from '../engine/vitals';
import {
  projectPlayerInitiativeState,
  type LiveCharacterVitals,
  type LiveCompanionVitals,
} from '../utils/initiativePrivacy';
import { buildAbsoluteUrl, buildPath, isPlainLeftClick } from '../utils/router';
import { CharacterEditorsPopover } from './CharacterEditorsPopover';
import { CampaignCompanionsSection } from './CampaignCompanionsSection';

const InitiativeTracker = lazy(() =>
  import('./InitiativeTracker').then((m) => ({ default: m.InitiativeTracker }))
);
const PlayerInitiativeView = lazy(() =>
  import('./campaign/PlayerInitiativeView').then((m) => ({ default: m.PlayerInitiativeView }))
);
const CampaignSharedHub = lazy(() =>
  import('./CampaignSharedHub').then((m) => ({ default: m.CampaignSharedHub }))
);

const rosterSheetCache = new WeakMap<
  CompendiumData,
  WeakMap<CharacterState, CharacterSheet>
>();

function getCachedRosterSheet(
  state: CharacterState,
  compendium: CompendiumData
): CharacterSheet {
  let byState = rosterSheetCache.get(compendium);
  if (!byState) {
    byState = new WeakMap<CharacterState, CharacterSheet>();
    rosterSheetCache.set(compendium, byState);
  }
  const cached = byState.get(state);
  if (cached) return cached;
  const computed = computeCharacterSheetCore(state, compendium);
  byState.set(state, computed);
  return computed;
}

export type CampaignSubTab = 'roster' | 'initiative' | 'shared' | 'sheet';

interface CampaignViewProps {
  campaign: CampaignRecord;
  subTab: CampaignSubTab;
  onChangeSubTab: (tab: CampaignSubTab) => void;
  allCharacters: StoredCharacterRecord[];
  compendium: CompendiumData;
  currentUsername: string;
  isSupabaseMode: boolean;
  isBusy: boolean;
  hasActiveSheet: boolean;
  activeSheetId?: string | null;
  activeSheetName?: string;
  onBackToHub: () => void;
  onRenameCampaign: (newName: string) => Promise<void>;
  onUpdateEditors: (editorUsernames: string[]) => Promise<boolean>;
  onUpdateAllowedSources: (allowedSources: string[] | null) => Promise<boolean>;
  onSaveSharedData: (
    next: CampaignSharedData,
    changedKeys?: Array<keyof CampaignSharedData>
  ) => Promise<boolean>;
  onRemoveMember: (username: string, detachCharacters: boolean) => Promise<boolean>;
  onRegenerateJoinCode: () => Promise<boolean>;
  onRestoreCampaignBackup?: (backup: ParsedCampaignBackup) => Promise<boolean>;
  onDeleteCampaign: () => Promise<void>;
  onLeaveCampaign: () => void;
  onCreateCharacterInCampaign: () => void;
  onImportCharacterInCampaign: (file: File) => void;
  onExportCharacter: (record: StoredCharacterRecord) => void;
  onAssignStandaloneToCampaign: (characterId: string) => Promise<void>;
  onDetachCharacterToStandalone: (characterId: string) => Promise<void>;
  onUpdateCharacterEditors: (characterId: string, editorUsernames: string[]) => Promise<boolean>;
  onRequestCharacterTransfer?: (characterId: string, toUsername: string) => Promise<boolean>;
  onCancelCharacterTransfer?: (characterId: string) => Promise<boolean>;
  onOpenCharacter: (characterId: string) => void;
  onUpdateInitiative: (next: InitiativeState) => void;
  onUpdateLinkedCharacterVitals?: (
    characterId: string,
    action: CharacterVitalsAction
  ) => Promise<void>;
  onRefreshCampaign: () => void;
  sheetSlot?: React.ReactNode;
}

export function CampaignView({
  campaign,
  subTab,
  onChangeSubTab,
  allCharacters,
  compendium,
  currentUsername,
  isSupabaseMode,
  isBusy,
  hasActiveSheet,
  activeSheetId = null,
  activeSheetName,
  onBackToHub,
  onRenameCampaign,
  onUpdateEditors,
  onUpdateAllowedSources,
  onSaveSharedData,
  onRemoveMember,
  onRegenerateJoinCode,
  onRestoreCampaignBackup,
  onDeleteCampaign,
  onLeaveCampaign,
  onCreateCharacterInCampaign,
  onImportCharacterInCampaign,
  onExportCharacter,
  onAssignStandaloneToCampaign,
  onDetachCharacterToStandalone,
  onUpdateCharacterEditors,
  onRequestCharacterTransfer,
  onCancelCharacterTransfer,
  onOpenCharacter,
  onUpdateInitiative,
  onUpdateLinkedCharacterVitals,
  onRefreshCampaign,
  sheetSlot,
}: CampaignViewProps) {
  const [copied, setCopied] = useState(false);
  const [inviteLinkCopied, setInviteLinkCopied] = useState(false);
  const [pageLinkCopied, setPageLinkCopied] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(campaign.name);
  const [assignCharId, setAssignCharId] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [newEditorInput, setNewEditorInput] = useState('');
  const [editorHint, setEditorHint] = useState<string | null>(null);
  const [sourcesSaveStatus, setSourcesSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>(
    'idle'
  );
  const [sourcesHint, setSourcesHint] = useState<string | null>(null);
  const sourcesSaveSeqRef = useRef(0);
  const sourcesSavedTimerRef = useRef<number | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const restoreBackupInputRef = useRef<HTMLInputElement>(null);
  const [exportIncludeCharacters, setExportIncludeCharacters] = useState(true);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [pendingRestoreBackup, setPendingRestoreBackup] = useState<ParsedCampaignBackup | null>(
    null
  );

  const primaryDm = isPrimaryDm(campaign, currentUsername);
  const editorRole = isCampaignEditor(campaign, currentUsername);
  const canManage = canEditCampaign(campaign, currentUsername);
  const editors = campaign.editor_usernames ?? [];

  const availableSources = useMemo(() => collectAvailableSources(compendium), [compendium]);
  const allowedSources = campaign.allowed_sources;

  const sourcesEqual = (a: string[] | null, b: string[] | null): boolean => {
    if (a === null && b === null) return true;
    if (a === null || b === null) return false;
    if (a.length !== b.length) return false;
    const setA = new Set(a.map((s) => s.toUpperCase()));
    return b.every((s) => setA.has(s.toUpperCase()));
  };

  const all2024Sources = useMemo(
    () => getEditionSources(availableSources, '2024', compendium.manifest?.sources2024),
    [availableSources, compendium.manifest?.sources2024]
  );
  const all2014Sources = useMemo(
    () => getEditionSources(availableSources, '2014', compendium.manifest?.sources2024),
    [availableSources, compendium.manifest?.sources2024]
  );

  const is2024CoreActive = useMemo(
    () => sourcesEqual(allowedSources, getCoreSourcesForRuleset('2024')),
    [allowedSources]
  );
  const is2014CoreActive = useMemo(
    () => sourcesEqual(allowedSources, getCoreSourcesForRuleset('2014')),
    [allowedSources]
  );
  const isAll2024Active = useMemo(
    () => all2024Sources.length > 0 && sourcesEqual(allowedSources, all2024Sources),
    [allowedSources, all2024Sources]
  );
  const isAll2014Active = useMemo(
    () => all2014Sources.length > 0 && sourcesEqual(allowedSources, all2014Sources),
    [allowedSources, all2014Sources]
  );

  // Reset transient sourcebook status when switching campaigns
  useEffect(() => {
    setSourcesSaveStatus('idle');
    setSourcesHint(null);
    if (sourcesSavedTimerRef.current !== null) {
      window.clearTimeout(sourcesSavedTimerRef.current);
      sourcesSavedTimerRef.current = null;
    }
  }, [campaign.id]);

  useEffect(() => {
    return () => {
      if (sourcesSavedTimerRef.current !== null) {
        window.clearTimeout(sourcesSavedTimerRef.current);
      }
    };
  }, []);

  // U6: Immediately exit inline rename if permissions drop (e.g. switching @Username)
  useEffect(() => {
    if (!primaryDm && editingName) {
      setEditingName(false);
      setDraftName(campaign.name);
    }
  }, [primaryDm, editingName, campaign.name]);

  const commitAllowedSources = async (nextSources: string[] | null) => {
    if (!canManage) return;
    setSourcesHint(null);
    if (sourcesEqual(allowedSources, nextSources)) return;

    const seq = sourcesSaveSeqRef.current + 1;
    sourcesSaveSeqRef.current = seq;
    if (sourcesSavedTimerRef.current !== null) {
      window.clearTimeout(sourcesSavedTimerRef.current);
      sourcesSavedTimerRef.current = null;
    }
    setSourcesSaveStatus('saving');

    const ok = await onUpdateAllowedSources(nextSources);
    if (sourcesSaveSeqRef.current !== seq) return;

    if (ok) {
      setSourcesSaveStatus('saved');
      sourcesSavedTimerRef.current = window.setTimeout(() => {
        sourcesSavedTimerRef.current = null;
        setSourcesSaveStatus((cur) => (cur === 'saved' ? 'idle' : cur));
      }, 2400);
    } else {
      setSourcesSaveStatus('error');
    }
  };

  const toggleAllowedSource = (code: string) => {
    const upper = code.toUpperCase();
    const base = allowedSources === null ? [...availableSources] : [...allowedSources];
    const exists = base.some((s) => s.toUpperCase() === upper);
    const next = exists ? base.filter((s) => s.toUpperCase() !== upper) : [...base, code];
    if (next.length === 0) {
      setSourcesHint('At least 1 sourcebook must remain selected, or click Allow All.');
      return;
    }
    void commitAllowedSources(next.length >= availableSources.length ? null : next);
  };

  const rosterEntries = useMemo(() => {
    return allCharacters
      .filter((rec) => rec.campaign_id === campaign.id)
      .map((record) => ({
        record,
        sheet: getCachedRosterSheet(record.data, compendium),
      }));
  }, [allCharacters, campaign.id, compendium]);

  const campaignCharacters = useMemo(
    () => rosterEntries.map((entry) => entry.record),
    [rosterEntries]
  );

  // Player-safe initiative projection (strictly redacts monster HP, AC, stat blocks, notes, and hidden foes)
  const viewerCharacterIds = useMemo(() => {
    const ids = new Set<string>();
    const lowerUser = currentUsername.trim().toLowerCase();
    for (const { record } of rosterEntries) {
      const owner = (record.username ?? record.data.ownerUsername ?? '').trim().toLowerCase();
      if (
        (lowerUser && owner === lowerUser) ||
        canEditCharacter(record, campaign, currentUsername)
      ) {
        ids.add(record.id);
      }
    }
    return ids;
  }, [rosterEntries, campaign, currentUsername]);

  const playerProjectedInitiative = useMemo(() => {
    if (canManage) return null;
    const liveVitalsByCharId = new Map<string, LiveCharacterVitals>();
    for (const { record, sheet } of rosterEntries) {
      liveVitalsByCharId.set(record.id, {
        currentHp: sheet.currentHp,
        maxHp: sheet.maxHp,
        tempHp: sheet.tempHp,
        concentratingSpell: sheet.state.concentratingSpell,
      });
    }
    const liveCompanionsById = new Map<string, LiveCompanionVitals>();
    for (const comp of campaign.shared_data.companions ?? []) {
      liveCompanionsById.set(comp.id, {
        currentHp: comp.currentHp,
        maxHp: comp.maxHp,
        tempHp: comp.tempHp,
        visibleToPlayers: comp.visibleToPlayers,
      });
    }
    return projectPlayerInitiativeState(
      campaign.initiative_state,
      campaign.shared_data.initiativeSettings,
      viewerCharacterIds,
      { liveVitalsByCharId, liveCompanionsById }
    );
  }, [
    canManage,
    campaign.initiative_state,
    campaign.shared_data.initiativeSettings,
    campaign.shared_data.companions,
    rosterEntries,
    viewerCharacterIds,
  ]);

  // All campaign members (excluding primary DM) from member_usernames, editor_usernames,
  // character owners, AND character.editor_usernames (players shared onto campaign characters)
  const campaignMembersList = useMemo(
    () =>
      collectCampaignMembers(
        campaign,
        rosterEntries.map((e) => e.record)
      ),
    [campaign, rosterEntries]
  );

  const rosterClaimantNames = useMemo(() => {
    const names = new Set<string>();
    for (const { record } of rosterEntries) {
      if (record.name.trim()) names.add(record.name.trim());
    }
    for (const m of campaignMembersList) names.add(`@${m.username}`);
    names.add(`@${campaign.dm_username}`);
    return [...names];
  }, [rosterEntries, campaignMembersList, campaign.dm_username]);

  const handleKickMember = async (member: {
    username: string;
    characterCount: number;
    sharedCharacterCount: number;
  }) => {
    let detachCharacters = false;
    if (member.characterCount > 0) {
      const confirmKick = window.confirm(
        `Remove @${member.username} from "${campaign.name}"? This revokes their campaign membership and editor access.`
      );
      if (!confirmKick) return;
      detachCharacters = window.confirm(
        `@${member.username} has ${member.characterCount} character${member.characterCount === 1 ? '' : 's'} in this campaign. Click OK to move their character(s) to Standalone, or Cancel to keep them on the roster.`
      );
    } else if (member.sharedCharacterCount > 0) {
      if (
        !window.confirm(
          `Remove @${member.username} from "${campaign.name}"? This revokes their campaign membership and access to ${member.sharedCharacterCount} shared character${member.sharedCharacterCount === 1 ? '' : 's'}.`
        )
      ) {
        return;
      }
    } else {
      if (!window.confirm(`Remove @${member.username} from "${campaign.name}"?`)) {
        return;
      }
    }
    await onRemoveMember(member.username, detachCharacters);
  };

  const promotableRosterPlayers = useMemo(
    () => campaignMembersList.filter((m) => !m.isEditor).map((m) => m.username),
    [campaignMembersList]
  );

  const handleAddEditor = async (rawUsername: string) => {
    setEditorHint(null);
    const cleaned = rawUsername.trim().replace(/^@+/, '').trim();
    if (!cleaned) return;
    if (cleaned.toLowerCase() === campaign.dm_username.trim().toLowerCase()) {
      setEditorHint(`@${cleaned} is already the primary DM.`);
      return;
    }
    if (editors.some((u) => u.toLowerCase() === cleaned.toLowerCase())) {
      setEditorHint(`@${cleaned} already has Editor permissions.`);
      return;
    }
    const next = normalizeEditorUsernames([...editors, cleaned], campaign.dm_username);
    const ok = await onUpdateEditors(next);
    if (ok) {
      setNewEditorInput('');
    }
  };

  const handleRemoveEditor = async (targetUsername: string) => {
    setEditorHint(null);
    const targetLower = targetUsername.trim().toLowerCase();
    const next = editors.filter((u) => u.trim().toLowerCase() !== targetLower);
    await onUpdateEditors(next);
  };

  const standaloneCharacters = useMemo(
    () =>
      allCharacters.filter(
        (rec) =>
          isVisibleStandaloneCharacter(rec, currentUsername) &&
          canManageCharacterEditors(rec, null, currentUsername)
      ),
    [allCharacters, currentUsername]
  );

  const rosterPlayerUsernames = useMemo(
    () => campaignMembersList.map((m) => m.username),
    [campaignMembersList]
  );

  const copyTimerRef = useRef<number | null>(null);
  const inviteLinkTimerRef = useRef<number | null>(null);
  const pageLinkTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
      if (inviteLinkTimerRef.current !== null) {
        window.clearTimeout(inviteLinkTimerRef.current);
        inviteLinkTimerRef.current = null;
      }
      if (pageLinkTimerRef.current !== null) {
        window.clearTimeout(pageLinkTimerRef.current);
        pageLinkTimerRef.current = null;
      }
    };
  }, []);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(campaign.join_code);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopied(false);
      }, 2000);
    } catch {
      // ignore
    }
  };

  const handleCopyInviteLink = async () => {
    try {
      await navigator.clipboard.writeText(
        buildAbsoluteUrl({ view: 'join', code: campaign.join_code })
      );
      setInviteLinkCopied(true);
      if (inviteLinkTimerRef.current !== null) {
        window.clearTimeout(inviteLinkTimerRef.current);
      }
      inviteLinkTimerRef.current = window.setTimeout(() => {
        inviteLinkTimerRef.current = null;
        setInviteLinkCopied(false);
      }, 2000);
    } catch {
      // ignore
    }
  };

  const handleCopyCampaignLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setPageLinkCopied(true);
      if (pageLinkTimerRef.current !== null) {
        window.clearTimeout(pageLinkTimerRef.current);
      }
      pageLinkTimerRef.current = window.setTimeout(() => {
        pageLinkTimerRef.current = null;
        setPageLinkCopied(false);
      }, 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="print-campaign-shell mx-auto max-w-[1640px] space-y-4 px-3 py-4 sm:px-5 sm:py-5 print:p-0">
      {/* Campaign Header */}
      <div
        className={`folio-page rounded-[2px] border border-[var(--folio-rule)] px-3 py-3 sm:px-5 sm:py-4 ${
          subTab === 'sheet' ? 'print:hidden' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={onBackToHub}
              className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2.5 py-1 text-xs font-medium text-[var(--folio-ink-muted)] transition hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Campaigns
            </button>

            {editingName && primaryDm ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (draftName.trim()) {
                    await onRenameCampaign(draftName.trim());
                  }
                  setEditingName(false);
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="text"
                  autoFocus
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setDraftName(campaign.name);
                      setEditingName(false);
                    }
                  }}
                  className="folio-pencil-box rounded-[2px] px-2.5 py-1 text-sm font-semibold text-[var(--folio-ink)] outline-none"
                />
                <button
                  type="submit"
                  className="rounded-[2px] bg-[var(--folio-ink)] px-2.5 py-1 text-xs font-medium text-[var(--folio-paper)] transition hover:opacity-90"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftName(campaign.name);
                    setEditingName(false);
                  }}
                  className="rounded-[2px] p-1 text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </form>
            ) : (
              <div className="flex min-w-0 flex-wrap items-baseline gap-2">
                <h2 className="font-folio-display min-w-0 truncate text-xl font-semibold tracking-tight text-[var(--folio-ink)]">
                  {campaign.name}
                </h2>
                {primaryDm ? (
                  <>
                    <span className="rounded-[2px] border border-[var(--folio-ink)] bg-[var(--folio-ink)] px-1.5 py-0.5 font-folio-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-paper)]">
                      DM
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftName(campaign.name);
                        setEditingName(true);
                      }}
                      title="Rename campaign"
                      className="rounded-[2px] p-1 text-[var(--folio-ink-muted)] hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                  </>
                ) : editorRole ? (
                  <span className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-folio-mono text-[9px] font-semibold uppercase tracking-[0.08em] text-[var(--folio-ink)]">
                    Editor
                  </span>
                ) : null}
                <span className="text-xs text-[var(--folio-ink-muted)]">
                  · DM:{' '}
                  <span className="font-folio-mono text-[var(--folio-ink)]">
                    @{campaign.dm_username}
                  </span>
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={() => void handleCopyCampaignLink()}
              title="Copy direct link to this campaign view"
              className="inline-flex h-7 items-center gap-1 rounded-[2px] border border-transparent px-2 text-xs font-medium text-[var(--folio-ink-muted)] transition-colors hover:border-[var(--folio-rule)] hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]"
            >
              {pageLinkCopied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[var(--folio-accent)]" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5" />
                  <span>Copy Link</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleCopyInviteLink()}
              title="Copy clickable invite link (/join/...)"
              className="inline-flex h-7 items-center gap-1 rounded-[2px] border border-transparent px-2 text-xs font-medium text-[var(--folio-ink-muted)] transition-colors hover:border-[var(--folio-rule)] hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]"
            >
              {inviteLinkCopied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[var(--folio-accent)]" />
                  <span>Invite Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span>Copy Invite Link</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleCopyCode}
              title="Copy Join Code to share with players"
              className="inline-flex items-center gap-1.5 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2.5 py-1 font-folio-mono text-xs tracking-wider text-[var(--folio-ink)] transition hover:border-[var(--folio-ink)]"
            >
              <span className="text-[10px] uppercase tracking-normal text-[var(--folio-ink-muted)]">
                Code
              </span>
              <span className="font-semibold text-[var(--folio-ink)]">{campaign.join_code}</span>
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[var(--folio-ink)]" />
              ) : (
                <Copy className="h-3 w-3 text-[var(--folio-ink-muted)]" />
              )}
            </button>

            {canManage && (
              <button
                type="button"
                onClick={() => {
                  setEditorHint(null);
                  setShowSettings((prev) => !prev);
                }}
                aria-expanded={showSettings}
                title="Campaign Settings (Sourcebooks, Editors, Members, Join Code)"
                className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 text-xs font-medium transition ${
                  showSettings
                    ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                    : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink)] hover:border-[var(--folio-rule-strong)]'
                }`}
              >
                <Settings className="h-3.5 w-3.5" />
                <span>Settings</span>
                {campaign.allowed_sources !== null && (
                  <span
                    title={`Restricted to ${campaign.allowed_sources.length} sourcebooks`}
                    className={`rounded-[2px] px-1 font-folio-mono text-[10px] ${
                      showSettings
                        ? 'bg-[var(--folio-paper)]/20 text-[var(--folio-paper)]'
                        : 'border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink-muted)]'
                    }`}
                  >
                    {campaign.allowed_sources.length} src
                  </span>
                )}
                {showSettings ? (
                  <ChevronUp className="h-3 w-3 opacity-80" />
                ) : (
                  <ChevronDown className="h-3 w-3 text-[var(--folio-ink-muted)]" />
                )}
              </button>
            )}

            {primaryDm ? (
              <button
                type="button"
                disabled={isBusy}
                onClick={onDeleteCampaign}
                title="Delete campaign (characters will become Standalone, not deleted)"
                className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2.5 py-1 text-xs font-medium text-[var(--folio-ink-muted)] transition hover:border-[var(--folio-accent)] hover:text-[var(--folio-accent)] disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            ) : (
              <button
                type="button"
                disabled={isBusy}
                onClick={onLeaveCampaign}
                title="Leave campaign"
                className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2.5 py-1 text-xs font-medium text-[var(--folio-ink-muted)] transition hover:border-[var(--folio-accent)] hover:text-[var(--folio-accent)] disabled:opacity-40"
              >
                <LogOut className="h-3.5 w-3.5" />
                Leave
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Campaign Settings Panel (DM & Co-DM: Sourcebooks; Primary DM: Editors, Members, Join Code) */}
        {canManage && showSettings && (
          <div className="mt-3.5 space-y-4 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-4">
            <div>
              <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5">
                <div>
                  <h3 className="font-folio-display text-sm font-semibold tracking-tight text-[var(--folio-ink)]">
                    Campaign Settings
                  </h3>
                  <p className="mt-0.5 text-[11px] text-[var(--folio-ink-muted)]">
                    {primaryDm
                      ? 'Configure allowed sourcebooks, Co-DM editors, members, and invite join code.'
                      : 'Configure allowed sourcebooks for characters in this campaign.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSettings(false)}
                  aria-label="Close campaign settings"
                  className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 text-[10px] font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-rule-strong)]"
                >
                  Done
                  <X className="h-3 w-3" />
                </button>
              </div>
              <div className="folio-rule-double" aria-hidden="true" />
            </div>

            {/* 1. Allowed Sourcebooks (Primary DM & Co-DM) */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Filter className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
                  <h4 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink)]">
                    Allowed Sourcebooks
                  </h4>
                  <span className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1.5 py-0.5 font-folio-mono text-[10px] text-[var(--folio-ink-muted)] tabular-nums">
                    {allowedSources === null
                      ? 'All Allowed'
                      : `${allowedSources.length} of ${availableSources.length} allowed`}
                  </span>
                  {sourcesSaveStatus === 'saving' && (
                    <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                      Saving…
                    </span>
                  )}
                  {sourcesSaveStatus === 'saved' && (
                    <span className="inline-flex items-center gap-0.5 font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                      <Check className="h-2.5 w-2.5 text-[var(--folio-ink)]" />
                      Saved
                    </span>
                  )}
                  {sourcesSaveStatus === 'error' && (
                    <span className="font-folio-mono text-[10px] text-[var(--folio-accent)]">
                      Save failed
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void commitAllowedSources(null)}
                    className={`rounded-[2px] border px-2 py-0.5 text-[10px] font-medium transition ${
                      allowedSources === null
                        ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                        : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                    }`}
                  >
                    Allow All
                  </button>
                  <button
                    type="button"
                    onClick={() => void commitAllowedSources(getCoreSourcesForRuleset('2024'))}
                    className={`rounded-[2px] border px-2 py-0.5 text-[10px] font-medium transition ${
                      is2024CoreActive
                        ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                        : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                    }`}
                  >
                    2024 Core
                  </button>
                  <button
                    type="button"
                    onClick={() => void commitAllowedSources(getCoreSourcesForRuleset('2014'))}
                    className={`rounded-[2px] border px-2 py-0.5 text-[10px] font-medium transition ${
                      is2014CoreActive
                        ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                        : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                    }`}
                  >
                    2014 Core
                  </button>
                  <button
                    type="button"
                    onClick={() => void commitAllowedSources(all2024Sources)}
                    className={`rounded-[2px] border px-2 py-0.5 text-[10px] font-medium transition ${
                      isAll2024Active
                        ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                        : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                    }`}
                  >
                    All 2024
                  </button>
                  <button
                    type="button"
                    onClick={() => void commitAllowedSources(all2014Sources)}
                    className={`rounded-[2px] border px-2 py-0.5 text-[10px] font-medium transition ${
                      isAll2014Active
                        ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                        : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                    }`}
                  >
                    All 2014
                  </button>
                </div>
              </div>

              {sourcesHint && (
                <p className="text-[10px] text-[var(--folio-ink-muted)]">{sourcesHint}</p>
              )}

              <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-2.5">
                {availableSources.map((code) => {
                  const active =
                    allowedSources === null ||
                    allowedSources.some((s) => s.toUpperCase() === code.toUpperCase());
                  return (
                    <button
                      key={`camp-src-${code}`}
                      type="button"
                      onClick={() => toggleAllowedSource(code)}
                      title={getSourceLabel(code)}
                      className={`rounded-[2px] border px-2 py-0.5 font-folio-mono text-[10px] font-medium transition ${
                        active
                          ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                          : 'border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink-faint)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                      }`}
                    >
                      {code}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Primary DM Only Sections: Editors, Members, Regenerate Join Code */}
            {primaryDm && (
              <>
                {/* 2. Editors (Co-DMs) */}
                <div className="border-t border-[var(--folio-rule)] pt-3.5">
                  <div className="mb-2">
                    <h4 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink)]">
                      Editors (Co-DMs)
                    </h4>
                    <p className="text-[11px] text-[var(--folio-ink-muted)]">
                      Co-DMs can edit all campaign sheets, run Initiative, manage handouts/DM Screen,
                      and configure sourcebooks, but cannot delete the campaign or kick members.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                    <div className="space-y-2.5">
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!newEditorInput.trim() || isBusy) return;
                          await handleAddEditor(newEditorInput);
                        }}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="text"
                          value={newEditorInput}
                          onChange={(e) => {
                            setNewEditorInput(e.target.value);
                            if (editorHint) setEditorHint(null);
                          }}
                          placeholder="Grant edit access to username..."
                          aria-label="Add editor username"
                          className="folio-pencil-box flex-1 rounded-[2px] px-2.5 py-1.5 font-folio-mono text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)]"
                        />
                        <button
                          type="submit"
                          disabled={!newEditorInput.trim() || isBusy}
                          className="inline-flex shrink-0 items-center gap-1 rounded-[2px] bg-[var(--folio-ink)] px-3 py-1.5 text-xs font-medium text-[var(--folio-paper)] transition hover:opacity-90 disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add
                        </button>
                      </form>

                      {editorHint && (
                        <p className="text-[11px] text-[var(--folio-ink-muted)]">{editorHint}</p>
                      )}

                      {promotableRosterPlayers.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] uppercase tracking-[0.08em] text-[var(--folio-ink-muted)]">
                            Promote player:
                          </span>
                          {promotableRosterPlayers.map((playerName) => (
                            <button
                              key={playerName}
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleAddEditor(playerName)}
                              title={`Grant Editor permissions to @${playerName}`}
                              className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-0.5 font-folio-mono text-[11px] text-[var(--folio-ink)] transition hover:border-[var(--folio-rule-strong)] disabled:opacity-40"
                            >
                              <Plus className="h-2.5 w-2.5 text-[var(--folio-ink-muted)]" />@
                              {playerName}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-2.5">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                          Current Editors ({editors.length})
                        </span>
                      </div>
                      {editors.length === 0 ? (
                        <p className="text-[11px] text-[var(--folio-ink-muted)]">
                          No editors assigned. Only you (
                          <span className="font-folio-mono text-[var(--folio-ink)]">
                            @{campaign.dm_username}
                          </span>
                          ) have campaign-wide edit access.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {editors.map((editorName) => (
                            <span
                              key={editorName}
                              className="inline-flex items-center gap-1.5 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2 py-1 font-folio-mono text-[11px] text-[var(--folio-ink)]"
                            >
                              <span>@{editorName}</span>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleRemoveEditor(editorName)}
                                title={`Remove Editor permissions from @${editorName}`}
                                aria-label={`Remove editor ${editorName}`}
                                className="rounded-[2px] p-0.5 text-[var(--folio-ink-muted)] transition hover:bg-[var(--folio-paper)] hover:text-[var(--folio-ink)] disabled:opacity-40"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* 3. Members List & Regenerate Join Code */}
                <div className="grid grid-cols-1 gap-3 border-t border-[var(--folio-rule)] pt-3.5 lg:grid-cols-12">
                  {/* Members List */}
                  <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3 lg:col-span-8">
                    <div className="mb-2 flex items-center justify-between">
                      <h4 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                        Members ({campaignMembersList.length})
                      </h4>
                      <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                        DM: @{campaign.dm_username}
                      </span>
                    </div>

                    {campaignMembersList.length === 0 ? (
                      <p className="text-[11px] text-[var(--folio-ink-muted)]">
                        No players have joined yet. Share your Join Code to invite players.
                      </p>
                    ) : (
                      <div className="divide-y divide-[var(--folio-rule)]">
                        {campaignMembersList.map((member) => (
                          <div
                            key={member.username}
                            className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-xs first:pt-0 last:pb-0"
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-folio-mono text-[var(--folio-ink)]">
                                @{member.username}
                              </span>
                              {member.isEditor && (
                                <span className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1 font-folio-mono text-[9px] uppercase text-[var(--folio-ink)]">
                                  Editor
                                </span>
                              )}
                              {member.characterCount > 0 && (
                                <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                                  · {member.characterCount} character
                                  {member.characterCount === 1 ? '' : 's'}
                                </span>
                              )}
                              {member.sharedCharacterCount > 0 && (
                                <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                                  · {member.sharedCharacterCount} shared
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleKickMember(member)}
                              className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--folio-accent)] transition hover:border-[var(--folio-accent)] hover:bg-[var(--folio-accent-soft)] disabled:opacity-40"
                            >
                              <UserMinus className="h-3 w-3" />
                              Remove
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Regenerate Join Code */}
                  <div className="flex flex-col justify-between rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3 lg:col-span-4">
                    <div>
                      <h4 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                        Invite Join Code
                      </h4>
                      <p className="mt-1 text-[11px] text-[var(--folio-ink-muted)]">
                        Regenerate the invite code to immediately invalidate the old code.
                      </p>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2.5 py-1 font-folio-mono text-xs font-semibold tracking-widest text-[var(--folio-ink)]">
                        {campaign.join_code}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCopyInviteLink()}
                          className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 text-xs font-medium text-[var(--folio-ink-muted)] transition hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
                        >
                          {inviteLinkCopied ? (
                            <>
                              <Check className="h-3 w-3 text-[var(--folio-accent)]" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Link2 className="h-3 w-3" />
                              Copy Link
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            if (
                              !window.confirm(
                                `Regenerate the Join Code for "${campaign.name}"? The current code (${campaign.join_code}) will immediately stop working.`
                              )
                            ) {
                              return;
                            }
                            await onRegenerateJoinCode();
                          }}
                          className="inline-flex items-center gap-1.5 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2.5 py-1 text-xs font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-ink)] disabled:opacity-40"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Regenerate
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 4. Campaign Backup & Restore (DM Only) */}
                <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-3 print:hidden">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                        Backup &amp; Restore
                      </h4>
                      <p className="mt-0.5 text-[11px] text-[var(--folio-ink-muted)]">
                        Export a portable JSON backup of encounter presets, shared notes, loot,
                        companions, initiative, and optional party character snapshots.
                      </p>
                    </div>
                    {backupNotice && (
                      <span className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-2 py-0.5 font-folio-mono text-[10px] text-[var(--folio-ink)]">
                        {backupNotice}
                      </span>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] text-[var(--folio-ink)]">
                      <input
                        type="checkbox"
                        checked={exportIncludeCharacters}
                        onChange={(e) => setExportIncludeCharacters(e.target.checked)}
                        className="h-3.5 w-3.5 accent-[var(--folio-ink)]"
                      />
                      <span>
                        Include party character snapshots ({campaignCharacters.length})
                      </span>
                    </label>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          const { filename } = downloadCampaignBackupJson(
                            campaign,
                            campaignCharacters,
                            { includeCharacters: exportIncludeCharacters }
                          );
                          setBackupNotice(`Exported ${filename}`);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-[2px] bg-[var(--folio-ink)] px-2.5 py-1 text-xs font-medium text-[var(--folio-paper)] transition hover:opacity-90 disabled:opacity-40"
                      >
                        <Download className="h-3 w-3" />
                        Export Campaign JSON
                      </button>

                      {onRestoreCampaignBackup && (
                        <>
                          <input
                            ref={restoreBackupInputRef}
                            type="file"
                            accept=".json,application/json"
                            aria-label="Restore shared data from campaign backup JSON"
                            className="hidden"
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              e.target.value = '';
                              if (!f) return;
                              setBackupNotice(null);
                              if (f.size > MAX_CAMPAIGN_BACKUP_BYTES) {
                                setBackupNotice('Restore failed: file exceeds 10 MB limit.');
                                return;
                              }
                              try {
                                const text = await f.text();
                                const parsed = parseCampaignBackupJson(text);
                                if ('error' in parsed) {
                                  setBackupNotice(parsed.error);
                                  return;
                                }
                                setPendingRestoreBackup(parsed.backup);
                              } catch {
                                setBackupNotice('Restore failed: could not read file.');
                              }
                            }}
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => restoreBackupInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2.5 py-1 text-xs font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-ink)] disabled:opacity-40"
                          >
                            <Upload className="h-3 w-3" />
                            Restore Shared Data
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {pendingRestoreBackup && onRestoreCampaignBackup && (
                    <div className="mt-3 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] p-3 text-xs">
                      <div className="font-medium text-[var(--folio-ink)]">
                        Confirm Restore from &ldquo;{pendingRestoreBackup.campaignName}&rdquo;
                      </div>
                      <p className="mt-1 text-[11px] text-[var(--folio-ink-muted)]">
                        Replaces this campaign&apos;s shared data and initiative state with{' '}
                        <strong className="text-[var(--folio-ink)]">
                          {pendingRestoreBackup.summary.encounterPresetCount} preset
                          {pendingRestoreBackup.summary.encounterPresetCount === 1 ? '' : 's'}
                        </strong>
                        ,{' '}
                        <strong className="text-[var(--folio-ink)]">
                          {pendingRestoreBackup.summary.sharedNoteCount} note
                          {pendingRestoreBackup.summary.sharedNoteCount === 1 ? '' : 's'}
                        </strong>
                        ,{' '}
                        <strong className="text-[var(--folio-ink)]">
                          {pendingRestoreBackup.summary.lootCount} loot item
                          {pendingRestoreBackup.summary.lootCount === 1 ? '' : 's'}
                        </strong>
                        ,{' '}
                        <strong className="text-[var(--folio-ink)]">
                          {pendingRestoreBackup.summary.companionCount} companion
                          {pendingRestoreBackup.summary.companionCount === 1 ? '' : 's'}
                        </strong>
                        , and{' '}
                        <strong className="text-[var(--folio-ink)]">
                          {pendingRestoreBackup.summary.initiativeCombatantCount} initiative row
                          {pendingRestoreBackup.summary.initiativeCombatantCount === 1 ? '' : 's'}
                        </strong>
                        . Existing player membership and character ownership will not be changed.
                      </p>
                      <div className="mt-2.5 flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setPendingRestoreBackup(null)}
                          className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2.5 py-1 text-[11px] font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-rule-strong)] disabled:opacity-40"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            const ok = await onRestoreCampaignBackup(pendingRestoreBackup);
                            if (ok) {
                              setPendingRestoreBackup(null);
                              setBackupNotice('Shared data restored');
                            }
                          }}
                          className="rounded-[2px] bg-[var(--folio-ink)] px-2.5 py-1 text-[11px] font-medium text-[var(--folio-paper)] transition hover:opacity-90 disabled:opacity-40"
                        >
                          Confirm Restore
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* Sub-Navigation Tabs */}
        <div className="no-scrollbar mt-3 flex items-center gap-1.5 overflow-x-auto border-t border-[var(--folio-rule)] pt-3 sm:flex-wrap sm:overflow-visible">
          <button
            type="button"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey) {
                window.open(
                  buildPath({ view: 'campaign', campaignId: campaign.id, section: 'party' }),
                  '_blank',
                  'noopener'
                );
                return;
              }
              onChangeSubTab('roster');
            }}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-[2px] border px-3 py-1.5 text-xs font-medium transition ${
              subTab === 'roster'
                ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Party Roster
            <span className="font-folio-mono text-[10px] opacity-75 tabular-nums">
              ({rosterEntries.length})
            </span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey) {
                window.open(
                  buildPath({ view: 'campaign', campaignId: campaign.id, section: 'initiative' }),
                  '_blank',
                  'noopener'
                );
                return;
              }
              onChangeSubTab('initiative');
            }}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-[2px] border px-3 py-1.5 text-xs font-medium transition ${
              subTab === 'initiative'
                ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
            }`}
          >
            <Swords className="h-3.5 w-3.5" />
            Initiative Tracker
            {!canManage && campaign.initiative_state.visibleToPlayers === false ? (
              <span className="font-folio-mono text-[10px] opacity-60">(Hidden)</span>
            ) : (!canManage
                ? (playerProjectedInitiative?.combatants.length ?? 0) > 0
                : campaign.initiative_state.combatants.length > 0) ? (
              <span className="font-folio-mono text-[10px] opacity-75 tabular-nums">
                (Rd {campaign.initiative_state.round})
              </span>
            ) : null}
          </button>

          <button
            type="button"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey) {
                window.open(
                  buildPath({ view: 'campaign', campaignId: campaign.id, section: 'hub' }),
                  '_blank',
                  'noopener'
                );
                return;
              }
              onChangeSubTab('shared');
            }}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-[2px] border px-3 py-1.5 text-xs font-medium transition ${
              subTab === 'shared'
                ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            Shared Hub
          </button>

          {hasActiveSheet && (
            <button
              type="button"
              onClick={(e) => {
                if ((e.metaKey || e.ctrlKey) && activeSheetId) {
                  window.open(
                    buildPath({
                      view: 'campaign-character',
                      campaignId: campaign.id,
                      characterId: activeSheetId,
                      mode: 'play',
                    }),
                    '_blank',
                    'noopener'
                  );
                  return;
                }
                onChangeSubTab('sheet');
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-[2px] border px-3 py-1.5 text-xs font-medium transition ${
                subTab === 'sheet'
                  ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                  : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
              }`}
            >
              <span className="max-w-[160px] truncate">Sheet: {activeSheetName || 'Character'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Tab 1: Party Roster */}
      {subTab === 'roster' && (
        <div className="space-y-4">
          <div className="folio-page flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-[var(--folio-rule)] p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onCreateCharacterInCampaign}
                className="inline-flex items-center gap-1.5 rounded-[2px] bg-[var(--folio-ink)] px-3 py-1.5 text-xs font-medium text-[var(--folio-paper)] transition hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" />
                New Character in Campaign
              </button>

              <input
                ref={importInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) onImportCharacterInCampaign(file);
                }}
              />
              <button
                type="button"
                disabled={isBusy}
                onClick={() => importInputRef.current?.click()}
                title="Import a character JSON file directly into this campaign"
                className="inline-flex items-center gap-1.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3 py-1.5 text-xs font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-rule-strong)] disabled:opacity-40"
              >
                <Upload className="h-3.5 w-3.5" />
                Import JSON
              </button>
            </div>

            {standaloneCharacters.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  aria-label="Assign standalone character to campaign"
                  value={assignCharId}
                  onChange={(e) => setAssignCharId(e.target.value)}
                  className="folio-pencil-box rounded-[2px] px-2.5 py-1.5 text-xs text-[var(--folio-ink)] outline-none"
                >
                  <option value="">Assign standalone character...</option>
                  {standaloneCharacters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.data.ruleset})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!assignCharId || isBusy}
                  onClick={async () => {
                    if (!assignCharId) return;
                    await onAssignStandaloneToCampaign(assignCharId);
                    setAssignCharId('');
                  }}
                  className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2.5 py-1.5 text-xs font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-ink)] disabled:opacity-40"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Move In
                </button>
              </div>
            )}
          </div>

          {rosterEntries.length === 0 ? (
            <div className="rounded-[2px] border border-dashed border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] p-10 text-center">
              <Users className="mx-auto h-5 w-5 text-[var(--folio-ink-faint)]" />
              <p className="mt-2 text-xs text-[var(--folio-ink)]">
                No characters in this campaign yet.
              </p>
              <p className="mt-1 text-[11px] text-[var(--folio-ink-muted)]">
                Create a new character directly in this campaign or assign an existing standalone
                character above.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {rosterEntries.map(({ record, sheet }) => {
                const owner = record.username ?? record.data.ownerUsername ?? 'Unknown';
                const canEdit = canEditCharacter(record, campaign, currentUsername);
                const canManageChar = canManageCharacterEditors(record, campaign, currentUsername);
                const sharedWithMe = isEditingViaCharacterShare(record, campaign, currentUsername);
                const ownerIsEditor = isCampaignEditor(campaign, owner);

                return (
                  <div
                    key={record.id}
                    className="folio-page flex flex-col justify-between gap-3 rounded-[2px] border border-[var(--folio-rule)] p-4 transition hover:border-[var(--folio-rule-strong)]"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h4 className="font-folio-display truncate text-base font-semibold text-[var(--folio-ink)]">
                              <a
                                href={buildPath({
                                  view: 'campaign-character',
                                  campaignId: campaign.id,
                                  characterId: record.id,
                                  mode: 'play',
                                })}
                                onClick={(e) => {
                                  if (isPlainLeftClick(e)) {
                                    e.preventDefault();
                                    onOpenCharacter(record.id);
                                  }
                                }}
                                className="hover:underline"
                              >
                                {record.name}
                              </a>
                            </h4>
                            <span className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1 font-folio-mono text-[9px] text-[var(--folio-ink-muted)]">
                              {sheet.state.ruleset}
                            </span>
                            {sharedWithMe && (
                              <span
                                title="Shared with you — you can edit this character sheet"
                                className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 font-folio-mono text-[9px] font-medium uppercase text-[var(--folio-ink)]"
                              >
                                Shared
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-[var(--folio-ink-muted)]">
                            {sheet.species?.name ? `${sheet.species.name} · ` : ''}
                            <span className="text-[var(--folio-ink)]">{sheet.classSummaryLabel}</span>
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {ownerIsEditor && (
                            <span className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1 font-folio-mono text-[9px] uppercase text-[var(--folio-ink-muted)]">
                              Editor
                            </span>
                          )}
                          <span className="font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                            @{owner}
                          </span>
                        </div>
                      </div>

                      {/* At-a-glance combat stats */}
                      <div className="mt-3 grid grid-cols-2 divide-x divide-y divide-[var(--folio-rule)] overflow-hidden rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] text-center sm:grid-cols-4 sm:divide-y-0">
                        <div className="px-2 py-1.5">
                          <div className="text-[9px] uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                            HP
                          </div>
                          <div className="font-folio-mono text-xs font-semibold text-[var(--folio-ink)] tabular-nums">
                            {sheet.currentHp}/{sheet.maxHp}
                            {sheet.tempHp > 0 ? `+${sheet.tempHp}` : ''}
                          </div>
                        </div>
                        <div className="px-2 py-1.5">
                          <div className="text-[9px] uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                            AC
                          </div>
                          <div className="font-folio-mono text-xs font-semibold text-[var(--folio-ink)] tabular-nums">
                            {sheet.armorClass}
                          </div>
                        </div>
                        <div className="px-2 py-1.5">
                          <div className="text-[9px] uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                            Init
                          </div>
                          <div className="font-folio-mono text-xs font-semibold text-[var(--folio-ink)] tabular-nums">
                            {formatSigned(sheet.initiative)}
                          </div>
                        </div>
                        <div className="px-2 py-1.5">
                          <div className="text-[9px] uppercase tracking-[0.1em] text-[var(--folio-ink-muted)]">
                            PP
                          </div>
                          <div className="font-folio-mono text-xs font-semibold text-[var(--folio-ink)] tabular-nums">
                            {sheet.passivePerception}
                          </div>
                        </div>
                      </div>

                      {/* Active Conditions & Concentration */}
                      {(sheet.state.conditions.length > 0 || sheet.state.concentratingSpell) && (
                        <div className="mt-2.5 flex flex-wrap gap-1">
                          {sheet.state.concentratingSpell && (
                            <span className="rounded-[2px] border border-[var(--folio-brass)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--folio-ink)]">
                              Conc: {sheet.state.concentratingSpell}
                            </span>
                          )}
                          {sheet.state.conditions.map((cond) => (
                            <span
                              key={cond}
                              className="rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-1.5 py-0.5 text-[10px] text-[var(--folio-accent)]"
                            >
                              {cond}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-[var(--folio-rule)] pt-2.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey) {
                            window.open(
                              buildPath({
                                view: 'campaign-character',
                                campaignId: campaign.id,
                                characterId: record.id,
                                mode: 'play',
                              }),
                              '_blank',
                              'noopener'
                            );
                            return;
                          }
                          onOpenCharacter(record.id);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-[2px] bg-[var(--folio-ink)] px-2.5 py-1 text-xs font-medium text-[var(--folio-paper)] transition hover:opacity-90"
                      >
                        {canEdit ? (
                          'Open'
                        ) : (
                          <>
                            <Eye className="h-3 w-3" />
                            View Sheet
                          </>
                        )}
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onExportCharacter(record)}
                          title={`Export ${record.name} as JSON`}
                          className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 text-[10px] font-medium text-[var(--folio-ink-muted)] transition hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
                        >
                          <Download className="h-3 w-3" />
                          Export
                        </button>
                        {canManageChar && (
                          <>
                            <CharacterEditorsPopover
                              characterName={record.name}
                              ownerUsername={record.username ?? record.data.ownerUsername ?? null}
                              editors={record.editor_usernames ?? []}
                              suggestedPlayers={rosterPlayerUsernames}
                              isBusy={isBusy}
                              align="right"
                              compact
                              isOwner={isCharacterOwner(record, currentUsername)}
                              pendingTransfer={record.data.pendingTransfer ?? null}
                              onUpdateEditors={(nextEditors) =>
                                onUpdateCharacterEditors(record.id, nextEditors)
                              }
                              onRequestTransfer={
                                onRequestCharacterTransfer
                                  ? (toUsername) =>
                                      onRequestCharacterTransfer(record.id, toUsername)
                                  : undefined
                              }
                              onCancelTransfer={
                                onCancelCharacterTransfer
                                  ? () => onCancelCharacterTransfer(record.id)
                                  : undefined
                              }
                            />
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => onDetachCharacterToStandalone(record.id)}
                              title="Move character back to Standalone Characters"
                              className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 text-[10px] font-medium text-[var(--folio-ink-muted)] transition hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
                            >
                              <UserMinus className="h-3 w-3" />
                              Standalone
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Companions & Allied NPCs Section */}
          <CampaignCompanionsSection
            campaign={campaign}
            canManage={canManage}
            isBusy={isBusy}
            onSaveSharedData={onSaveSharedData}
            onUpdateInitiative={onUpdateInitiative}
          />
        </div>
      )}

      {/* Tab 2: Live Initiative Tracker (DM gets full tracker; Players strictly get PlayerInitiativeView) */}
      {subTab === 'initiative' && (
        <Suspense
          fallback={
            <div className="folio-page rounded-[2px] border border-[var(--folio-rule)] p-8 text-center text-xs text-[var(--folio-ink-muted)]">
              Loading initiative tracker...
            </div>
          }
        >
          {canManage ? (
            <InitiativeTracker
              campaign={campaign}
              rosterEntries={rosterEntries}
              currentUsername={currentUsername}
              canEdit={canManage}
              isSupabaseMode={isSupabaseMode}
              isSyncing={isBusy}
              onUpdateInitiative={onUpdateInitiative}
              onUpdateLinkedCharacterVitals={onUpdateLinkedCharacterVitals}
              onSaveSharedData={onSaveSharedData}
              onOpenCharacter={onOpenCharacter}
              onRefresh={onRefreshCampaign}
            />
          ) : (
            playerProjectedInitiative && (
              <PlayerInitiativeView
                projected={playerProjectedInitiative}
                viewerCharacterIds={viewerCharacterIds}
                isSupabaseMode={isSupabaseMode}
                isSyncing={isBusy}
                onRefresh={onRefreshCampaign}
              />
            )
          )}
        </Suspense>
      )}

      {/* Tab 3: Shared Hub (Recaps, Handouts, Party Loot & DM Screen) */}
      {subTab === 'shared' && (
        <Suspense
          fallback={
            <div className="folio-page rounded-[2px] border border-[var(--folio-rule)] p-8 text-center text-xs text-[var(--folio-ink-muted)]">
              Loading shared campaign hub...
            </div>
          }
        >
          <CampaignSharedHub
            campaign={campaign}
            currentUsername={currentUsername}
            canManage={canManage}
            rosterEntries={rosterEntries}
            rosterNames={rosterClaimantNames}
            isSupabaseMode={isSupabaseMode}
            isBusy={isBusy}
            onOpenCharacter={onOpenCharacter}
            onSaveSharedData={onSaveSharedData}
            onRefresh={onRefreshCampaign}
          />
        </Suspense>
      )}

      {/* Tab 4: Opened Campaign Character Sheet */}
      {subTab === 'sheet' && sheetSlot}
    </div>
  );
}
