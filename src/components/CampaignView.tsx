import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eye,
  LogOut,
  Pencil,
  Plus,
  Shield,
  Swords,
  Trash2,
  Upload,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { CampaignRecord, InitiativeState } from '../types/campaign';
import type { CompendiumData } from '../types/compendium';
import {
  canEditCharacter,
  canManageCharacterEditors,
  isEditingViaCharacterShare,
  isVisibleStandaloneCharacter,
  type StoredCharacterRecord,
} from '../persistence/storage';
import {
  canEditCampaign,
  isCampaignEditor,
  isPrimaryDm,
  normalizeEditorUsernames,
} from '../persistence/campaigns';
import { computeCharacterSheet, formatSigned } from '../engine';
import { CharacterEditorsPopover } from './CharacterEditorsPopover';
import { InitiativeTracker } from './InitiativeTracker';

export type CampaignSubTab = 'roster' | 'initiative' | 'sheet';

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
  activeSheetName?: string;
  onBackToHub: () => void;
  onRenameCampaign: (newName: string) => Promise<void>;
  onUpdateEditors: (editorUsernames: string[]) => Promise<boolean>;
  onDeleteCampaign: () => Promise<void>;
  onLeaveCampaign: () => void;
  onCreateCharacterInCampaign: () => void;
  onImportCharacterInCampaign: (file: File) => void;
  onExportCharacter: (record: StoredCharacterRecord) => void;
  onAssignStandaloneToCampaign: (characterId: string) => Promise<void>;
  onDetachCharacterToStandalone: (characterId: string) => Promise<void>;
  onUpdateCharacterEditors: (characterId: string, editorUsernames: string[]) => Promise<boolean>;
  onOpenCharacter: (characterId: string) => void;
  onUpdateInitiative: (next: InitiativeState) => void;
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
  activeSheetName,
  onBackToHub,
  onRenameCampaign,
  onUpdateEditors,
  onDeleteCampaign,
  onLeaveCampaign,
  onCreateCharacterInCampaign,
  onImportCharacterInCampaign,
  onExportCharacter,
  onAssignStandaloneToCampaign,
  onDetachCharacterToStandalone,
  onUpdateCharacterEditors,
  onOpenCharacter,
  onUpdateInitiative,
  onRefreshCampaign,
  sheetSlot,
}: CampaignViewProps) {
  const [copied, setCopied] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(campaign.name);
  const [assignCharId, setAssignCharId] = useState('');
  const [showPermissions, setShowPermissions] = useState(false);
  const [newEditorInput, setNewEditorInput] = useState('');
  const [editorHint, setEditorHint] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const primaryDm = isPrimaryDm(campaign, currentUsername);
  const editorRole = isCampaignEditor(campaign, currentUsername);
  const canManage = canEditCampaign(campaign, currentUsername);
  const editors = campaign.editor_usernames ?? [];

  const rosterEntries = useMemo(() => {
    return allCharacters
      .filter((rec) => rec.campaign_id === campaign.id)
      .map((record) => ({
        record,
        sheet: computeCharacterSheet(record.data, compendium),
      }));
  }, [allCharacters, campaign.id, compendium]);

  const promotableRosterPlayers = useMemo(() => {
    const dmLower = campaign.dm_username.trim().toLowerCase();
    const editorSet = new Set(editors.map((u) => u.trim().toLowerCase()));
    const seen = new Set<string>();
    const players: string[] = [];
    for (const { record } of rosterEntries) {
      const rawUser = (record.username ?? record.data.ownerUsername ?? '').trim();
      if (!rawUser) continue;
      const lower = rawUser.toLowerCase();
      if (lower === dmLower || editorSet.has(lower) || seen.has(lower)) continue;
      seen.add(lower);
      players.push(rawUser);
    }
    return players.sort((a, b) => a.localeCompare(b));
  }, [rosterEntries, campaign.dm_username, editors]);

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

  const rosterPlayerUsernames = useMemo(() => {
    const seen = new Set<string>();
    const players: string[] = [];
    for (const { record } of rosterEntries) {
      const u = (record.username ?? record.data.ownerUsername ?? '').trim();
      if (!u) continue;
      const lower = u.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      players.push(u);
    }
    return players;
  }, [rosterEntries]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(campaign.join_code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="mx-auto max-w-[1640px] space-y-4 px-5 py-5">
      {/* Campaign Header */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/35 px-4 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onBackToHub}
              className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Campaigns
            </button>

            {editingName ? (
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
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="rounded border border-zinc-600 bg-zinc-950 px-2.5 py-1 text-sm font-semibold text-zinc-100 outline-none"
                />
                <button
                  type="submit"
                  className="rounded bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-950"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftName(campaign.name);
                    setEditingName(false);
                  }}
                  className="rounded p-1 text-zinc-400 hover:text-zinc-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </form>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold tracking-tight text-zinc-50">
                  {campaign.name}
                </h2>
                {primaryDm ? (
                  <>
                    <span className="rounded border border-zinc-600 bg-zinc-800 px-1.5 py-0.2 font-mono text-[9px] font-semibold uppercase text-zinc-100">
                      DM
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftName(campaign.name);
                        setEditingName(true);
                      }}
                      title="Rename campaign"
                      className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-100"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                  </>
                ) : editorRole ? (
                  <span className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.2 font-mono text-[9px] font-semibold uppercase text-zinc-300">
                    Editor
                  </span>
                ) : null}
                <span className="text-xs text-zinc-500">
                  DM: <span className="font-mono text-zinc-400">@{campaign.dm_username}</span>
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyCode}
              title="Copy Join Code to share with players"
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1 font-mono text-xs tracking-wider text-zinc-200 transition hover:border-zinc-500"
            >
              <span className="text-[10px] uppercase tracking-normal text-zinc-500">Code</span>
              <span className="font-semibold text-zinc-100">{campaign.join_code}</span>
              {copied ? (
                <Check className="h-3.5 w-3.5 text-zinc-100" />
              ) : (
                <Copy className="h-3 w-3 text-zinc-500" />
              )}
            </button>

            {primaryDm ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditorHint(null);
                    setShowPermissions((prev) => !prev);
                  }}
                  aria-expanded={showPermissions}
                  title="Manage campaign editor permissions (Co-DMs)"
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                    showPermissions
                      ? 'border-zinc-500 bg-zinc-800 text-zinc-100'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600 hover:text-zinc-100'
                  }`}
                >
                  <Shield className="h-3.5 w-3.5" />
                  <span>Permissions</span>
                  {editors.length > 0 && (
                    <span className="rounded bg-zinc-800 px-1 font-mono text-[10px] text-zinc-200">
                      {editors.length}
                    </span>
                  )}
                  {showPermissions ? (
                    <ChevronUp className="h-3 w-3 text-zinc-400" />
                  ) : (
                    <ChevronDown className="h-3 w-3 text-zinc-400" />
                  )}
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onDeleteCampaign}
                  title="Delete campaign (characters will become Standalone, not deleted)"
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs font-medium text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-100 disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onLeaveCampaign}
                title="Leave campaign"
                className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs font-medium text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-100"
              >
                <LogOut className="h-3.5 w-3.5" />
                Leave
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Campaign Settings / Permissions Panel (Primary DM Only) */}
        {primaryDm && showPermissions && (
          <div className="mt-3 rounded-lg border border-zinc-800 bg-zinc-950/75 p-3.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-300">
                  Campaign Settings · Editors
                </h3>
                <p className="mt-0.5 text-[11px] text-zinc-500">
                  Editors (Co-DMs) can edit any character sheet in this campaign and control the
                  Initiative Tracker, but cannot delete the campaign or change permissions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPermissions(false)}
                aria-label="Close permissions panel"
                className="rounded p-1 text-zinc-500 transition hover:text-zinc-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
              {/* Grant Permission Input + Roster Quick-Add Chips */}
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
                    className="flex-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 font-mono text-xs text-zinc-100 outline-none focus:border-zinc-500"
                  />
                  <button
                    type="submit"
                    disabled={!newEditorInput.trim() || isBusy}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-950 transition hover:bg-white disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                </form>

                {editorHint && <p className="text-[11px] text-zinc-400">{editorHint}</p>}

                {promotableRosterPlayers.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] uppercase tracking-wider text-zinc-500">
                      Promote player:
                    </span>
                    {promotableRosterPlayers.map((playerName) => (
                      <button
                        key={playerName}
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleAddEditor(playerName)}
                        title={`Grant Editor permissions to @${playerName}`}
                        className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-[11px] text-zinc-300 transition hover:border-zinc-500 hover:text-zinc-100 disabled:opacity-40"
                      >
                        <Plus className="h-2.5 w-2.5 text-zinc-500" />@{playerName}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Current Editors List */}
              <div className="rounded-md border border-zinc-800/80 bg-zinc-900/40 p-2.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Current Editors ({editors.length})
                  </span>
                </div>
                {editors.length === 0 ? (
                  <p className="text-[11px] text-zinc-500">
                    No editors assigned. Only you (
                    <span className="font-mono text-zinc-400">@{campaign.dm_username}</span>) have
                    campaign-wide edit access.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {editors.map((editorName) => (
                      <span
                        key={editorName}
                        className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 font-mono text-[11px] text-zinc-200"
                      >
                        <span>@{editorName}</span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleRemoveEditor(editorName)}
                          title={`Remove Editor permissions from @${editorName}`}
                          aria-label={`Remove editor ${editorName}`}
                          className="rounded p-0.5 text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-40"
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
        )}

        {/* Sub-Navigation Tabs */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-zinc-800/70 pt-3">
          <button
            type="button"
            onClick={() => onChangeSubTab('roster')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              subTab === 'roster'
                ? 'bg-zinc-100 text-zinc-950'
                : 'border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Party Roster
            <span className="font-mono text-[10px] opacity-75">({rosterEntries.length})</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeSubTab('initiative')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              subTab === 'initiative'
                ? 'bg-zinc-100 text-zinc-950'
                : 'border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Swords className="h-3.5 w-3.5" />
            Initiative Tracker
            {campaign.initiative_state.combatants.length > 0 && (
              <span className="font-mono text-[10px] opacity-75">
                (Rd {campaign.initiative_state.round})
              </span>
            )}
          </button>

          {hasActiveSheet && (
            <button
              type="button"
              onClick={() => onChangeSubTab('sheet')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                subTab === 'sheet'
                  ? 'bg-zinc-100 text-zinc-950'
                  : 'border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-100'
              }`}
            >
              Sheet: {activeSheetName || 'Character'}
            </button>
          )}
        </div>
      </div>

      {/* Tab 1: Party Roster */}
      {subTab === 'roster' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onCreateCharacterInCampaign}
                className="inline-flex items-center gap-1.5 rounded-md bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-950 transition hover:bg-white"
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
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100 disabled:opacity-40"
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
                  className="rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200 outline-none focus:border-zinc-500"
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
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-zinc-100 disabled:opacity-40"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Move In
                </button>
              </div>
            )}
          </div>

          {rosterEntries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/20 p-10 text-center">
              <Users className="mx-auto h-5 w-5 text-zinc-600" />
              <p className="mt-2 text-xs text-zinc-400">No characters in this campaign yet.</p>
              <p className="mt-1 text-[11px] text-zinc-500">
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
                    className="flex flex-col justify-between gap-3 rounded-xl border border-zinc-800/90 bg-zinc-900/35 p-4 transition hover:border-zinc-700"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h4 className="truncate text-sm font-semibold text-zinc-50">
                              {record.name}
                            </h4>
                            <span className="rounded border border-zinc-800 bg-zinc-950 px-1 font-mono text-[9px] text-zinc-500">
                              {sheet.state.ruleset}
                            </span>
                            {sharedWithMe && (
                              <span
                                title="Shared with you — you can edit this character sheet"
                                className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.2 font-mono text-[9px] font-medium uppercase text-zinc-300"
                              >
                                Shared
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-zinc-400">
                            {sheet.species?.name ? `${sheet.species.name} · ` : ''}
                            <span className="text-zinc-200">{sheet.classSummaryLabel}</span>
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {ownerIsEditor && (
                            <span className="rounded border border-zinc-700 bg-zinc-900 px-1 font-mono text-[9px] uppercase text-zinc-400">
                              Editor
                            </span>
                          )}
                          <span className="font-mono text-[10px] text-zinc-500">@{owner}</span>
                        </div>
                      </div>

                      {/* At-a-glance combat stats */}
                      <div className="mt-3 grid grid-cols-4 gap-px overflow-hidden rounded-lg border border-zinc-800/90 bg-zinc-800/80 text-center">
                        <div className="bg-zinc-950 px-2 py-1.5">
                          <div className="text-[9px] uppercase text-zinc-500">HP</div>
                          <div className="font-mono text-xs font-semibold text-zinc-100 tabular-nums">
                            {sheet.currentHp}/{sheet.maxHp}
                            {sheet.tempHp > 0 ? `+${sheet.tempHp}` : ''}
                          </div>
                        </div>
                        <div className="bg-zinc-950 px-2 py-1.5">
                          <div className="text-[9px] uppercase text-zinc-500">AC</div>
                          <div className="font-mono text-xs font-semibold text-zinc-100 tabular-nums">
                            {sheet.armorClass}
                          </div>
                        </div>
                        <div className="bg-zinc-950 px-2 py-1.5">
                          <div className="text-[9px] uppercase text-zinc-500">Init</div>
                          <div className="font-mono text-xs font-semibold text-zinc-100 tabular-nums">
                            {formatSigned(sheet.initiative)}
                          </div>
                        </div>
                        <div className="bg-zinc-950 px-2 py-1.5">
                          <div className="text-[9px] uppercase text-zinc-500">PP</div>
                          <div className="font-mono text-xs font-semibold text-zinc-100 tabular-nums">
                            {sheet.passivePerception}
                          </div>
                        </div>
                      </div>

                      {/* Active Conditions & Concentration */}
                      {(sheet.state.conditions.length > 0 || sheet.state.concentratingSpell) && (
                        <div className="mt-2.5 flex flex-wrap gap-1">
                          {sheet.state.concentratingSpell && (
                            <span className="rounded border border-zinc-500 bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-100">
                              Conc: {sheet.state.concentratingSpell}
                            </span>
                          )}
                          {sheet.state.conditions.map((cond) => (
                            <span
                              key={cond}
                              className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] text-zinc-300"
                            >
                              {cond}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-zinc-800/70 pt-2.5">
                      <button
                        type="button"
                        onClick={() => onOpenCharacter(record.id)}
                        className="inline-flex items-center gap-1.5 rounded-md bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-950 transition hover:bg-white"
                      >
                        {canEdit ? (
                          <>
                            <Pencil className="h-3 w-3" />
                            Open &amp; Edit
                          </>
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
                          className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-[10px] font-medium text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-100"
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
                              onUpdateEditors={(nextEditors) =>
                                onUpdateCharacterEditors(record.id, nextEditors)
                              }
                            />
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => onDetachCharacterToStandalone(record.id)}
                              title="Move character back to Standalone Characters"
                              className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-[10px] font-medium text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-200"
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
        </div>
      )}

      {/* Tab 2: Live Initiative Tracker */}
      {subTab === 'initiative' && (
        <InitiativeTracker
          campaign={campaign}
          rosterEntries={rosterEntries}
          canEdit={canManage}
          isSupabaseMode={isSupabaseMode}
          isSyncing={isBusy}
          onUpdateInitiative={onUpdateInitiative}
          onRefresh={onRefreshCampaign}
        />
      )}

      {/* Tab 3: Opened Campaign Character Sheet */}
      {subTab === 'sheet' && sheetSlot}
    </div>
  );
}
