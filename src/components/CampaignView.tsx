import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Eye,
  LogOut,
  Pencil,
  Plus,
  Swords,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { CampaignRecord, InitiativeState } from '../types/campaign';
import type { CompendiumData } from '../types/compendium';
import type { StoredCharacterRecord } from '../persistence/storage';
import { computeCharacterSheet, formatSigned } from '../engine';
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
  onDeleteCampaign: () => Promise<void>;
  onLeaveCampaign: () => void;
  onCreateCharacterInCampaign: () => void;
  onAssignStandaloneToCampaign: (characterId: string) => Promise<void>;
  onDetachCharacterToStandalone: (characterId: string) => Promise<void>;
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
  onDeleteCampaign,
  onLeaveCampaign,
  onCreateCharacterInCampaign,
  onAssignStandaloneToCampaign,
  onDetachCharacterToStandalone,
  onOpenCharacter,
  onUpdateInitiative,
  onRefreshCampaign,
  sheetSlot,
}: CampaignViewProps) {
  const [copied, setCopied] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(campaign.name);
  const [assignCharId, setAssignCharId] = useState('');

  const isDm = campaign.dm_username.toLowerCase() === currentUsername.trim().toLowerCase();

  const rosterEntries = useMemo(() => {
    return allCharacters
      .filter((rec) => rec.campaign_id === campaign.id)
      .map((record) => ({
        record,
        sheet: computeCharacterSheet(record.data, compendium),
      }));
  }, [allCharacters, campaign.id, compendium]);

  const standaloneCharacters = useMemo(
    () => allCharacters.filter((rec) => !rec.campaign_id),
    [allCharacters]
  );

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
                {isDm && (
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
                )}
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

            {isDm ? (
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
            <button
              type="button"
              onClick={onCreateCharacterInCampaign}
              className="inline-flex items-center gap-1.5 rounded-md bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-950 transition hover:bg-white"
            >
              <Plus className="h-3.5 w-3.5" />
              New Character in Campaign
            </button>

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
                const isOwner =
                  !record.username ||
                  owner.toLowerCase() === currentUsername.trim().toLowerCase();
                const canEdit = isDm || isOwner;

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
                          </div>
                          <p className="mt-0.5 text-[11px] text-zinc-400">
                            {sheet.species?.name ? `${sheet.species.name} · ` : ''}
                            <span className="text-zinc-200">{sheet.classSummaryLabel}</span>
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-[10px] text-zinc-500">
                          @{owner}
                        </span>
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

                      {canEdit && (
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
                      )}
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
          isDm={isDm}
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
