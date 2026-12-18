import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Coins,
  Eye,
  EyeOff,
  FileText,
  Lock,
  Minus,
  Package,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CampaignHandout,
  CampaignRecapEntry,
  CampaignRecord,
  CampaignSharedData,
  PartyStashItem,
} from '../types/campaign';
import type { CharacterSheet, CurrencyPouch } from '../types/character';
import type { StoredCharacterRecord } from '../persistence/storage';
import { generateCharacterId } from '../data/defaultCharacter';
import { CURRENCY_KEYS } from '../engine/constants';
import { DmPartyOverviewStrip } from './DmPartyOverviewStrip';

type SharedSubSection = 'recaps' | 'handouts' | 'loot' | 'dm-screen';

interface CampaignSharedHubProps {
  campaign: CampaignRecord;
  currentUsername: string;
  canManage: boolean;
  rosterEntries?: Array<{ record: StoredCharacterRecord; sheet: CharacterSheet }>;
  rosterNames: string[];
  isSupabaseMode: boolean;
  isBusy: boolean;
  onOpenCharacter?: (characterId: string) => void;
  onSaveSharedData: (
    next: CampaignSharedData,
    changedKeys?: Array<keyof CampaignSharedData>
  ) => Promise<boolean>;
  onRefresh: () => void;
}

export function CampaignSharedHub({
  campaign,
  currentUsername,
  canManage,
  rosterEntries = [],
  rosterNames,
  isSupabaseMode,
  isBusy,
  onOpenCharacter,
  onSaveSharedData,
  onRefresh,
}: CampaignSharedHubProps) {
  const shared = campaign.shared_data;
  const [section, setSection] = useState<SharedSubSection>('recaps');

  // If permissions drop while viewing DM Screen, switch back to recaps immediately
  useEffect(() => {
    if (!canManage && section === 'dm-screen') {
      setSection('recaps');
    }
  }, [canManage, section]);

  // --- Recaps State ---
  const [showRecapForm, setShowRecapForm] = useState(false);
  const [editingRecapId, setEditingRecapId] = useState<string | null>(null);
  const [recapTitle, setRecapTitle] = useState('');
  const [recapDate, setRecapDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [recapBody, setRecapBody] = useState('');

  // --- Handouts State ---
  const [showHandoutForm, setShowHandoutForm] = useState(false);
  const [editingHandoutId, setEditingHandoutId] = useState<string | null>(null);
  const [handoutTitle, setHandoutTitle] = useState('');
  const [handoutBody, setHandoutBody] = useState('');
  const [handoutImageUrl, setHandoutImageUrl] = useState('');
  const [handoutVisible, setHandoutVisible] = useState(false);

  // --- Party Loot State ---
  const [currencyStep, setCurrencyStep] = useState('10');
  const [currencyDrafts, setCurrencyDrafts] = useState<
    Partial<Record<keyof CurrencyPouch, string>>
  >({});
  const [stashName, setStashName] = useState('');
  const [stashQty, setStashQty] = useState('1');
  const [stashNotes, setStashNotes] = useState('');
  const [stashClaimedBy, setStashClaimedBy] = useState('');
  const [editingStashId, setEditingStashId] = useState<string | null>(null);
  const [editStashClaim, setEditStashClaim] = useState('');
  const [editStashNotes, setEditStashNotes] = useState('');

  // --- DM Screen Private Notes State ---
  const [dmDraft, setDmDraft] = useState(shared.dmNotes);
  const [dmSaveState, setDmSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const dmAutoSaveTimer = useRef<number | null>(null);
  const dmDirtyRef = useRef(false);
  const dmDraftRef = useRef(shared.dmNotes);
  const activeCampaignIdRef = useRef(campaign.id);
  activeCampaignIdRef.current = campaign.id;
  // Updated in a post-commit effect so [campaign.id] cleanup always flushes to the PREVIOUS campaign
  const dmContextRef = useRef({
    shared,
    canManage,
    save: onSaveSharedData,
  });

  // Flush unsaved DM notes to the outgoing campaign on campaign switch or unmount
  useEffect(() => {
    dmDirtyRef.current = false;
    dmDraftRef.current = shared.dmNotes;
    setDmDraft(shared.dmNotes);
    setDmSaveState('idle');

    return () => {
      if (dmAutoSaveTimer.current !== null) {
        window.clearTimeout(dmAutoSaveTimer.current);
        dmAutoSaveTimer.current = null;
      }
      if (dmDirtyRef.current && dmContextRef.current.canManage) {
        dmDirtyRef.current = false;
        void dmContextRef.current.save(
          { ...dmContextRef.current.shared, dmNotes: dmDraftRef.current },
          ['dmNotes']
        );
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaign.id]);

  // Keep dmContextRef synced after commit (runs after [campaign.id] cleanup)
  useEffect(() => {
    dmContextRef.current = { shared, canManage, save: onSaveSharedData };
  }, [shared, canManage, onSaveSharedData]);

  // Sync DM draft from external Realtime updates only when not locally dirty
  useEffect(() => {
    if (!dmDirtyRef.current) {
      dmDraftRef.current = shared.dmNotes;
      setDmDraft(shared.dmNotes);
    }
  }, [shared.dmNotes]);

  // Cancel pending DM note saves if permissions drop
  useEffect(() => {
    if (!canManage) {
      if (dmAutoSaveTimer.current !== null) {
        window.clearTimeout(dmAutoSaveTimer.current);
        dmAutoSaveTimer.current = null;
      }
      dmDirtyRef.current = false;
      setDmSaveState('idle');
    }
  }, [canManage]);

  const visibleHandouts = canManage
    ? shared.handouts
    : shared.handouts.filter((h) => h.visibleToPlayers);

  // --- Recap Handlers ---
  const openNewRecap = () => {
    setEditingRecapId(null);
    setRecapTitle(`Session ${shared.recaps.length + 1}`);
    setRecapDate(new Date().toISOString().slice(0, 10));
    setRecapBody('');
    setShowRecapForm(true);
  };

  const openEditRecap = (entry: CampaignRecapEntry) => {
    setEditingRecapId(entry.id);
    setRecapTitle(entry.title);
    setRecapDate(entry.date);
    setRecapBody(entry.body);
    setShowRecapForm(true);
  };

  const handleSaveRecap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recapTitle.trim()) return;
    const now = new Date().toISOString();
    let nextRecaps: CampaignRecapEntry[];
    if (editingRecapId) {
      nextRecaps = shared.recaps.map((r) =>
        r.id === editingRecapId
          ? {
              ...r,
              title: recapTitle.trim(),
              date: recapDate.trim() || r.date,
              body: recapBody,
              updatedAt: now,
            }
          : r
      );
    } else {
      const created: CampaignRecapEntry = {
        id: generateCharacterId(),
        title: recapTitle.trim(),
        date: recapDate.trim() || now.slice(0, 10),
        body: recapBody,
        author: currentUsername,
        updatedAt: now,
      };
      nextRecaps = [created, ...shared.recaps];
    }
    const ok = await onSaveSharedData({ ...shared, recaps: nextRecaps }, ['recaps']);
    if (ok) {
      setShowRecapForm(false);
      setEditingRecapId(null);
    }
  };

  const handleDeleteRecap = async (id: string) => {
    if (!window.confirm('Delete this session recap?')) return;
    await onSaveSharedData(
      {
        ...shared,
        recaps: shared.recaps.filter((r) => r.id !== id),
      },
      ['recaps']
    );
  };

  // --- Handout Handlers ---
  const openNewHandout = () => {
    setEditingHandoutId(null);
    setHandoutTitle('');
    setHandoutBody('');
    setHandoutImageUrl('');
    setHandoutVisible(false);
    setShowHandoutForm(true);
  };

  const openEditHandout = (h: CampaignHandout) => {
    setEditingHandoutId(h.id);
    setHandoutTitle(h.title);
    setHandoutBody(h.body);
    setHandoutImageUrl(h.imageUrl ?? '');
    setHandoutVisible(h.visibleToPlayers);
    setShowHandoutForm(true);
  };

  const handleSaveHandout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !handoutTitle.trim()) return;
    const now = new Date().toISOString();
    const cleanImg = handoutImageUrl.trim() || undefined;
    let nextHandouts: CampaignHandout[];
    if (editingHandoutId) {
      nextHandouts = shared.handouts.map((h) =>
        h.id === editingHandoutId
          ? {
              ...h,
              title: handoutTitle.trim(),
              body: handoutBody,
              imageUrl: cleanImg,
              visibleToPlayers: handoutVisible,
              updatedAt: now,
            }
          : h
      );
    } else {
      const created: CampaignHandout = {
        id: generateCharacterId(),
        title: handoutTitle.trim(),
        body: handoutBody,
        imageUrl: cleanImg,
        visibleToPlayers: handoutVisible,
        updatedAt: now,
      };
      nextHandouts = [created, ...shared.handouts];
    }
    const ok = await onSaveSharedData({ ...shared, handouts: nextHandouts }, ['handouts']);
    if (ok) {
      setShowHandoutForm(false);
      setEditingHandoutId(null);
    }
  };

  const handleToggleHandoutVisibility = async (h: CampaignHandout) => {
    if (!canManage) return;
    const nextHandouts = shared.handouts.map((item) =>
      item.id === h.id
        ? {
            ...item,
            visibleToPlayers: !item.visibleToPlayers,
            updatedAt: new Date().toISOString(),
          }
        : item
    );
    await onSaveSharedData({ ...shared, handouts: nextHandouts }, ['handouts']);
  };

  const handleDeleteHandout = async (id: string) => {
    if (!canManage || !window.confirm('Delete this handout?')) return;
    await onSaveSharedData(
      {
        ...shared,
        handouts: shared.handouts.filter((h) => h.id !== id),
      },
      ['handouts']
    );
  };

  // --- Party Loot & Treasury Handlers ---
  const parsedStep = Math.max(1, Math.floor(Number(currencyStep) || 1));

  const handleAdjustCurrency = async (key: keyof CurrencyPouch, delta: number) => {
    const nextVal = Math.max(0, (shared.partyCurrency[key] ?? 0) + delta);
    await onSaveSharedData(
      {
        ...shared,
        partyCurrency: { ...shared.partyCurrency, [key]: nextVal },
      },
      ['partyCurrency']
    );
  };

  const handleSetCurrency = async (key: keyof CurrencyPouch, value: number) => {
    const nextVal = Math.max(0, Math.floor(value) || 0);
    if (nextVal === (shared.partyCurrency[key] ?? 0)) return;
    await onSaveSharedData(
      {
        ...shared,
        partyCurrency: { ...shared.partyCurrency, [key]: nextVal },
      },
      ['partyCurrency']
    );
  };

  const commitCurrencyDraft = (key: keyof CurrencyPouch) => {
    const raw = currencyDrafts[key];
    setCurrencyDrafts((prev) => {
      if (!(key in prev)) return prev;
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
    if (raw === undefined) return;
    const trimmed = raw.trim();
    if (trimmed === '') return;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return;
    void handleSetCurrency(key, Math.max(0, Math.floor(parsed)));
  };

  const handleAddStashItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stashName.trim()) return;
    const item: PartyStashItem = {
      id: generateCharacterId(),
      name: stashName.trim(),
      quantity: Math.max(1, Math.floor(Number(stashQty) || 1)),
      notes: stashNotes.trim() || undefined,
      claimedBy: stashClaimedBy.trim() || undefined,
    };
    const ok = await onSaveSharedData(
      {
        ...shared,
        partyStash: [item, ...shared.partyStash],
      },
      ['partyStash']
    );
    if (ok) {
      setStashName('');
      setStashQty('1');
      setStashNotes('');
      setStashClaimedBy('');
    }
  };

  const handleUpdateStashQty = async (id: string, delta: number) => {
    const next = shared.partyStash
      .map((item) =>
        item.id === id ? { ...item, quantity: item.quantity + delta } : item
      )
      .filter((item) => item.quantity > 0);
    await onSaveSharedData({ ...shared, partyStash: next }, ['partyStash']);
  };

  const handleSaveStashEdit = async (id: string) => {
    const next = shared.partyStash.map((item) =>
      item.id === id
        ? {
            ...item,
            claimedBy: editStashClaim.trim() || undefined,
            notes: editStashNotes.trim() || undefined,
          }
        : item
    );
    const ok = await onSaveSharedData({ ...shared, partyStash: next }, ['partyStash']);
    if (ok) setEditingStashId(null);
  };

  const handleRemoveStashItem = async (id: string) => {
    await onSaveSharedData(
      {
        ...shared,
        partyStash: shared.partyStash.filter((i) => i.id !== id),
      },
      ['partyStash']
    );
  };

  // --- DM Screen Private Notes Auto-Save ---
  const handleChangeDmNotes = (val: string) => {
    if (!canManage) return;
    dmDirtyRef.current = true;
    dmDraftRef.current = val;
    setDmDraft(val);
    setDmSaveState('saving');
    if (dmAutoSaveTimer.current !== null) {
      window.clearTimeout(dmAutoSaveTimer.current);
    }
    const scheduledCampaignId = campaign.id;
    dmAutoSaveTimer.current = window.setTimeout(async () => {
      dmAutoSaveTimer.current = null;
      if (!dmContextRef.current.canManage || activeCampaignIdRef.current !== scheduledCampaignId) {
        return;
      }
      const ok = await dmContextRef.current.save(
        { ...dmContextRef.current.shared, dmNotes: val },
        ['dmNotes']
      );
      if (activeCampaignIdRef.current !== scheduledCampaignId) return;
      if (ok) {
        if (dmDraftRef.current === val) {
          dmDirtyRef.current = false;
          setDmSaveState('saved');
        }
      } else {
        setDmSaveState('idle');
      }
    }, 1000);
  };

  const handleSaveDmNotesNow = async () => {
    if (!canManage) return;
    if (dmAutoSaveTimer.current !== null) {
      window.clearTimeout(dmAutoSaveTimer.current);
      dmAutoSaveTimer.current = null;
    }
    const draftToSave = dmDraftRef.current;
    setDmSaveState('saving');
    const ok = await onSaveSharedData(
      { ...dmContextRef.current.shared, dmNotes: draftToSave },
      ['dmNotes']
    );
    if (ok) {
      if (dmDraftRef.current === draftToSave) {
        dmDirtyRef.current = false;
        setDmSaveState('saved');
      }
    } else {
      setDmSaveState('idle');
    }
  };

  const sortedRecaps = [...shared.recaps].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div className="space-y-4">
      {/* Sub-Section Switcher & Live Sync Bar */}
      <div className="folio-page flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] px-4 py-3">
        <nav className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSection('recaps')}
            className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 text-xs font-medium transition ${
              section === 'recaps'
                ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>Session Recaps</span>
            <span className="font-folio-mono text-[10px] opacity-75 tabular-nums">
              ({shared.recaps.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSection('handouts')}
            className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 text-xs font-medium transition ${
              section === 'handouts'
                ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Handouts</span>
            <span className="font-folio-mono text-[10px] opacity-75 tabular-nums">
              ({visibleHandouts.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSection('loot')}
            className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 text-xs font-medium transition ${
              section === 'loot'
                ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
            }`}
          >
            <Coins className="h-3.5 w-3.5" />
            <span>Party Loot</span>
            <span className="font-folio-mono text-[10px] opacity-75 tabular-nums">
              ({shared.partyStash.length})
            </span>
          </button>

          {canManage && (
            <button
              type="button"
              onClick={() => setSection('dm-screen')}
              className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 text-xs font-medium transition ${
                section === 'dm-screen'
                  ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)]'
                  : 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] text-[var(--folio-ink)] hover:border-[var(--folio-ink)]'
              }`}
            >
              <Lock className="h-3 w-3" />
              <span>DM Screen</span>
            </button>
          )}
        </nav>

        <div className="flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-2 py-1 text-[10px] font-medium text-[var(--folio-ink-muted)]">
            <Radio
              className={`h-3 w-3 ${isSupabaseMode ? 'text-[var(--folio-ink)]' : 'text-[var(--folio-ink-faint)]'}`}
            />
            {isSupabaseMode ? 'Live' : 'Local'}
          </span>
          <button
            type="button"
            disabled={isBusy}
            onClick={onRefresh}
            title="Refresh shared campaign data"
            className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 text-[11px] font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-rule-strong)]"
          >
            <RefreshCw className={`h-3 w-3 ${isBusy ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Section 1: Session Recaps */}
      {section === 'recaps' && (
        <div className="space-y-4">
          <div className="folio-page flex items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] px-4 py-3">
            <div>
              <h3 className="font-folio-display text-sm font-semibold tracking-tight text-[var(--folio-ink)]">
                Session Recaps
              </h3>
              <p className="text-[11px] text-[var(--folio-ink-muted)]">
                Chronological campaign log — both players and DMs can add or update session notes.
              </p>
            </div>
            <button
              type="button"
              onClick={openNewRecap}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-[2px] bg-[var(--folio-ink)] px-3 py-1.5 text-xs font-medium text-[var(--folio-paper)] transition hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Recap
            </button>
          </div>

          {showRecapForm && (
            <form
              onSubmit={handleSaveRecap}
              className="folio-page space-y-3 rounded-[2px] border border-[var(--folio-rule-strong)] p-4"
            >
              <div className="flex items-center justify-between border-b border-[var(--folio-rule)] pb-2">
                <h4 className="font-folio-display text-sm font-semibold text-[var(--folio-ink)]">
                  {editingRecapId ? 'Edit Session Recap' : 'New Session Recap'}
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setShowRecapForm(false);
                    setEditingRecapId(null);
                  }}
                  className="text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                <input
                  type="text"
                  value={recapTitle}
                  onChange={(e) => setRecapTitle(e.target.value)}
                  placeholder="Session title..."
                  className="folio-pencil-box rounded-[2px] px-3 py-1.5 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)] sm:col-span-3"
                />
                <input
                  type="date"
                  value={recapDate}
                  onChange={(e) => setRecapDate(e.target.value)}
                  className="folio-pencil-box rounded-[2px] px-2.5 py-1.5 font-folio-mono text-xs text-[var(--folio-ink)] outline-none"
                />
              </div>
              <textarea
                rows={5}
                value={recapBody}
                onChange={(e) => setRecapBody(e.target.value)}
                placeholder="What happened this session? Key discoveries, decisions, cliffhangers..."
                className="folio-pencil-box w-full resize-y rounded-[2px] p-3 text-xs leading-relaxed text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowRecapForm(false);
                    setEditingRecapId(null);
                  }}
                  className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3 py-1.5 text-xs text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!recapTitle.trim() || isBusy}
                  className="inline-flex items-center gap-1 rounded-[2px] bg-[var(--folio-ink)] px-3 py-1.5 text-xs font-medium text-[var(--folio-paper)] hover:opacity-90 disabled:opacity-40"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save Recap
                </button>
              </div>
            </form>
          )}

          {sortedRecaps.length === 0 ? (
            <div className="rounded-[2px] border border-dashed border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] p-10 text-center">
              <BookOpen className="mx-auto h-5 w-5 text-[var(--folio-ink-faint)]" />
              <p className="mt-2 text-xs text-[var(--folio-ink-muted)]">
                No session recaps logged yet.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {sortedRecaps.map((entry) => (
                <article
                  key={entry.id}
                  className="folio-page rounded-[2px] border border-[var(--folio-rule)] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--folio-rule)] pb-2">
                    <div>
                      <h4 className="font-folio-display text-base font-semibold text-[var(--folio-ink)]">
                        {entry.title}
                      </h4>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                        <span>{entry.date}</span>
                        {entry.author && <span>· by @{entry.author}</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditRecap(entry)}
                        title="Edit recap"
                        className="rounded-[2px] p-1 text-[var(--folio-ink-muted)] transition hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {(canManage ||
                        entry.author?.toLowerCase() === currentUsername.trim().toLowerCase()) && (
                        <button
                          type="button"
                          onClick={() => handleDeleteRecap(entry.id)}
                          title="Delete recap"
                          className="rounded-[2px] p-1 text-[var(--folio-ink-faint)] transition hover:bg-[var(--folio-accent-soft)] hover:text-[var(--folio-accent)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="mt-2.5 whitespace-pre-line text-xs leading-relaxed text-[var(--folio-ink)]">
                    {entry.body || (
                      <span className="italic text-[var(--folio-ink-faint)]">
                        No recap details yet.
                      </span>
                    )}
                  </p>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Section 2: Handouts */}
      {section === 'handouts' && (
        <div className="space-y-4">
          <div className="folio-page flex items-center justify-between gap-2 rounded-[2px] border border-[var(--folio-rule)] px-4 py-3">
            <div>
              <h3 className="font-folio-display text-sm font-semibold tracking-tight text-[var(--folio-ink)]">
                Campaign Handouts
              </h3>
              <p className="text-[11px] text-[var(--folio-ink-muted)]">
                {canManage
                  ? 'Draft clues, letters, or lore privately and toggle visibility live when players discover them.'
                  : 'Clues, letters, maps, and lore revealed by your Dungeon Master.'}
              </p>
            </div>
            {canManage && (
              <button
                type="button"
                onClick={openNewHandout}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-[2px] bg-[var(--folio-ink)] px-3 py-1.5 text-xs font-medium text-[var(--folio-paper)] transition hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" />
                New Handout
              </button>
            )}
          </div>

          {canManage && showHandoutForm && (
            <form
              onSubmit={handleSaveHandout}
              className="folio-page space-y-3 rounded-[2px] border border-[var(--folio-rule-strong)] p-4"
            >
              <div className="flex items-center justify-between border-b border-[var(--folio-rule)] pb-2">
                <h4 className="font-folio-display text-sm font-semibold text-[var(--folio-ink)]">
                  {editingHandoutId ? 'Edit Handout' : 'Create Handout'}
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setShowHandoutForm(false);
                    setEditingHandoutId(null);
                  }}
                  className="text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <input
                type="text"
                value={handoutTitle}
                onChange={(e) => setHandoutTitle(e.target.value)}
                placeholder="Handout title (e.g. Torn Diary Page, Map of Barovia)..."
                className="folio-pencil-box w-full rounded-[2px] px-3 py-1.5 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)]"
              />
              <textarea
                rows={4}
                value={handoutBody}
                onChange={(e) => setHandoutBody(e.target.value)}
                placeholder="Handout text, inscription, clue, or description..."
                className="folio-pencil-box w-full resize-y rounded-[2px] p-3 text-xs leading-relaxed text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)]"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  type="url"
                  value={handoutImageUrl}
                  onChange={(e) => setHandoutImageUrl(e.target.value)}
                  placeholder="Optional image URL (https://...)"
                  className="folio-pencil-box min-w-[220px] flex-1 rounded-[2px] px-3 py-1.5 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)]"
                />
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--folio-ink)]">
                  <input
                    type="checkbox"
                    checked={handoutVisible}
                    onChange={(e) => setHandoutVisible(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[var(--folio-ink)]"
                  />
                  <span>Visible to Players</span>
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowHandoutForm(false);
                    setEditingHandoutId(null);
                  }}
                  className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3 py-1.5 text-xs text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!handoutTitle.trim() || isBusy}
                  className="inline-flex items-center gap-1 rounded-[2px] bg-[var(--folio-ink)] px-3 py-1.5 text-xs font-medium text-[var(--folio-paper)] hover:opacity-90 disabled:opacity-40"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save Handout
                </button>
              </div>
            </form>
          )}

          {visibleHandouts.length === 0 ? (
            <div className="rounded-[2px] border border-dashed border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] p-10 text-center">
              <FileText className="mx-auto h-5 w-5 text-[var(--folio-ink-faint)]" />
              <p className="mt-2 text-xs text-[var(--folio-ink-muted)]">
                {canManage ? 'No handouts created yet.' : 'No handouts revealed by the DM yet.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {visibleHandouts.map((h) => (
                <div
                  key={h.id}
                  className={`flex flex-col justify-between gap-3 rounded-[2px] border p-4 ${
                    h.visibleToPlayers
                      ? 'folio-page border-[var(--folio-rule)]'
                      : 'border-dashed border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h4 className="font-folio-display text-base font-semibold text-[var(--folio-ink)]">
                            {h.title}
                          </h4>
                          {canManage && (
                            <span
                              className={`rounded-[2px] border px-1.5 py-0.5 font-folio-mono text-[9px] uppercase ${
                                h.visibleToPlayers
                                  ? 'border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] text-[var(--folio-ink)]'
                                  : 'border-dashed border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] italic text-[var(--folio-ink-muted)]'
                              }`}
                            >
                              {h.visibleToPlayers ? 'Visible' : 'DM Draft'}
                            </span>
                          )}
                        </div>
                      </div>

                      {canManage && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleHandoutVisibility(h)}
                            title={
                              h.visibleToPlayers
                                ? 'Hide from players'
                                : 'Reveal to players'
                            }
                            className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[10px] font-medium transition ${
                              h.visibleToPlayers
                                ? 'border-[var(--folio-ink)] bg-[var(--folio-ink)] text-[var(--folio-paper)] hover:opacity-90'
                                : 'border-[var(--folio-rule)] bg-[var(--folio-paper)] text-[var(--folio-ink-muted)] hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)]'
                            }`}
                          >
                            {h.visibleToPlayers ? (
                              <>
                                <Eye className="h-3 w-3" />
                                Revealed
                              </>
                            ) : (
                              <>
                                <EyeOff className="h-3 w-3" />
                                Hidden
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditHandout(h)}
                            title="Edit handout"
                            className="rounded-[2px] p-1 text-[var(--folio-ink-muted)] hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteHandout(h.id)}
                            title="Delete handout"
                            className="rounded-[2px] p-1 text-[var(--folio-ink-faint)] hover:bg-[var(--folio-accent-soft)] hover:text-[var(--folio-accent)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    {h.imageUrl && /^https?:\/\//i.test(h.imageUrl) && (
                      <div className="mt-3 overflow-hidden rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)]">
                        <img
                          src={h.imageUrl}
                          alt={h.title}
                          className="max-h-56 w-full object-contain"
                          loading="lazy"
                        />
                      </div>
                    )}

                    {h.body && (
                      <p className="mt-2.5 whitespace-pre-line text-xs leading-relaxed text-[var(--folio-ink)]">
                        {h.body}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Section 3: Party Loot & Treasury */}
      {section === 'loot' && (
        <div className="space-y-4">
          {/* Shared Party Currency */}
          <div className="folio-page rounded-[2px] border border-[var(--folio-rule)] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink)]">
                <Coins className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
                Party Treasury
              </h3>
              <label className="flex items-center gap-1.5 text-[11px] text-[var(--folio-ink-muted)]">
                <span>Quick Step</span>
                <input
                  type="number"
                  min={1}
                  value={currencyStep}
                  onChange={(e) => setCurrencyStep(e.target.value)}
                  className="folio-pencil-box w-16 rounded-[2px] px-2 py-0.5 text-center font-folio-mono text-xs text-[var(--folio-ink)] outline-none tabular-nums"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {CURRENCY_KEYS.map(({ key, label }) => {
                const val = shared.partyCurrency[key] ?? 0;
                return (
                  <div
                    key={key}
                    className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-2.5 text-center"
                  >
                    <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink-muted)]">
                      {label}
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={key in currencyDrafts ? currencyDrafts[key] ?? '' : String(val)}
                      aria-label={`Party ${label}`}
                      onFocus={() =>
                        setCurrencyDrafts((prev) => ({ ...prev, [key]: String(val) }))
                      }
                      onChange={(e) =>
                        setCurrencyDrafts((prev) => ({ ...prev, [key]: e.target.value }))
                      }
                      onBlur={() => commitCurrencyDraft(key)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          commitCurrencyDraft(key);
                          e.currentTarget.blur();
                        } else if (e.key === 'Escape') {
                          setCurrencyDrafts((prev) => {
                            const copy = { ...prev };
                            delete copy[key];
                            return copy;
                          });
                          e.currentTarget.blur();
                        }
                      }}
                      className="mt-1 w-full rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1.5 py-1 text-center font-folio-mono text-sm font-semibold text-[var(--folio-ink)] tabular-nums outline-none focus:border-[var(--folio-rule-strong)]"
                    />
                    <div className="mt-1.5 flex items-center justify-center gap-1">
                      <button
                        type="button"
                        disabled={isBusy || val <= 0}
                        onClick={() => handleAdjustCurrency(key, -parsedStep)}
                        className="flex-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] py-0.5 font-folio-mono text-[10px] text-[var(--folio-ink)] transition hover:border-[var(--folio-rule-strong)] disabled:opacity-35"
                      >
                        −{parsedStep}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleAdjustCurrency(key, parsedStep)}
                        className="flex-1 rounded-[2px] bg-[var(--folio-ink)] py-0.5 font-folio-mono text-[10px] font-medium text-[var(--folio-paper)] transition hover:opacity-90 disabled:opacity-40"
                      >
                        +{parsedStep}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Shared Party Stash */}
          <div className="folio-page rounded-[2px] border border-[var(--folio-rule)] p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink)]">
                <Package className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
                Party Stash ({shared.partyStash.length})
              </h3>
            </div>

            {/* Add Stash Item Form */}
            <form
              onSubmit={handleAddStashItem}
              className="mb-4 grid grid-cols-1 gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-3 sm:grid-cols-12"
            >
              <input
                type="text"
                value={stashName}
                onChange={(e) => setStashName(e.target.value)}
                placeholder="Item name (e.g. Bag of Holding, Ruby Gem)..."
                className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2.5 py-1.5 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)] focus:border-[var(--folio-rule-strong)] sm:col-span-4"
              />
              <input
                type="number"
                min={1}
                value={stashQty}
                onChange={(e) => setStashQty(e.target.value)}
                aria-label="Quantity"
                className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1.5 text-center font-folio-mono text-xs text-[var(--folio-ink)] outline-none focus:border-[var(--folio-rule-strong)] tabular-nums sm:col-span-1"
              />
              <input
                type="text"
                value={stashNotes}
                onChange={(e) => setStashNotes(e.target.value)}
                placeholder="Notes (value, properties...)"
                className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2.5 py-1.5 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)] focus:border-[var(--folio-rule-strong)] sm:col-span-3"
              />
              <input
                type="text"
                list="campaign-stash-claimants"
                value={stashClaimedBy}
                onChange={(e) => setStashClaimedBy(e.target.value)}
                placeholder="Claimed by (optional)"
                className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2.5 py-1.5 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)] focus:border-[var(--folio-rule-strong)] sm:col-span-2"
              />
              <datalist id="campaign-stash-claimants">
                {rosterNames.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
              <button
                type="submit"
                disabled={!stashName.trim() || isBusy}
                className="inline-flex items-center justify-center gap-1 rounded-[2px] bg-[var(--folio-ink)] px-3 py-1.5 text-xs font-medium text-[var(--folio-paper)] transition hover:opacity-90 disabled:opacity-40 sm:col-span-2"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </form>

            {shared.partyStash.length === 0 ? (
              <p className="py-4 text-center text-xs text-[var(--folio-ink-muted)]">
                Party stash is empty. Add loot, magic items, or shared supplies above.
              </p>
            ) : (
              <div className="divide-y divide-[var(--folio-rule)]">
                {shared.partyStash.map((item) => {
                  const isEditing = editingStashId === item.id;
                  return (
                    <div key={item.id} className="py-2.5 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium text-[var(--folio-ink)]">{item.name}</span>
                            <span className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-1 font-folio-mono text-[10px] text-[var(--folio-ink-muted)] tabular-nums">
                              ×{item.quantity}
                            </span>
                            {item.claimedBy ? (
                              <span className="rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] px-1.5 py-0.5 text-[10px] text-[var(--folio-ink)]">
                                Claimed by {item.claimedBy}
                              </span>
                            ) : (
                              <span className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1.5 py-0.5 text-[10px] text-[var(--folio-ink-muted)]">
                                Unclaimed
                              </span>
                            )}
                          </div>
                          {item.notes && (
                            <p className="mt-0.5 text-[11px] text-[var(--folio-ink-muted)]">
                              {item.notes}
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <div className="flex items-center rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)]">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleUpdateStashQty(item.id, -1)}
                              className="px-1.5 py-0.5 text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]"
                              title="Decrease quantity"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="border-x border-[var(--folio-rule)] px-1.5 font-folio-mono text-[10px] text-[var(--folio-ink)] tabular-nums">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleUpdateStashQty(item.id, 1)}
                              className="px-1.5 py-0.5 text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]"
                              title="Increase quantity"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setEditingStashId(isEditing ? null : item.id);
                              setEditStashClaim(item.claimedBy ?? '');
                              setEditStashNotes(item.notes ?? '');
                            }}
                            title="Edit notes or claim"
                            className="rounded-[2px] p-1 text-[var(--folio-ink-muted)] hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRemoveStashItem(item.id)}
                            title="Remove from stash"
                            className="rounded-[2px] p-1 text-[var(--folio-ink-faint)] hover:bg-[var(--folio-accent-soft)] hover:text-[var(--folio-accent)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {isEditing && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-2">
                          <input
                            type="text"
                            list="campaign-stash-claimants"
                            value={editStashClaim}
                            onChange={(e) => setEditStashClaim(e.target.value)}
                            placeholder="Claimed by..."
                            className="w-40 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)] focus:border-[var(--folio-rule-strong)]"
                          />
                          <input
                            type="text"
                            value={editStashNotes}
                            onChange={(e) => setEditStashNotes(e.target.value)}
                            placeholder="Notes..."
                            className="min-w-[160px] flex-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)] focus:border-[var(--folio-rule-strong)]"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveStashEdit(item.id)}
                            className="rounded-[2px] bg-[var(--folio-ink)] px-2.5 py-1 text-xs font-medium text-[var(--folio-paper)] hover:opacity-90"
                          >
                            Save
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Section 4: Private DM Screen (Strictly DM / Co-DM Only) */}
      {section === 'dm-screen' && canManage && (
        <div className="space-y-4">
          <DmPartyOverviewStrip
            rosterEntries={rosterEntries}
            companions={campaign.shared_data.companions ?? []}
            onOpenCharacter={onOpenCharacter}
            title="Live Party Overview"
          />

          <div className="folio-page rounded-[2px] border border-[var(--folio-rule-strong)] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--folio-rule)] pb-2.5">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-[var(--folio-ink-muted)]" />
                <div>
                  <h3 className="font-folio-display text-sm font-semibold tracking-tight text-[var(--folio-ink)]">
                    DM Screen · Private Notes
                  </h3>
                  <p className="text-[11px] text-[var(--folio-ink-muted)]">
                    Visible strictly to the Campaign DM and Co-DMs. Completely hidden from regular
                    players.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-2 py-1 font-folio-mono text-[10px] text-[var(--folio-ink-muted)]">
                  {dmSaveState === 'saving' ? (
                    'Saving...'
                  ) : dmSaveState === 'saved' ? (
                    <>
                      <Check className="h-3 w-3 text-[var(--folio-ink)]" />
                      <span className="text-[var(--folio-ink)]">Saved</span>
                    </>
                  ) : (
                    'Auto-saves'
                  )}
                </span>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleSaveDmNotesNow}
                  className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2.5 py-1 text-xs font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-ink)] disabled:opacity-40"
                >
                  <Save className="h-3 w-3" />
                  Save
                </button>
              </div>
            </div>

            <textarea
              rows={14}
              value={dmDraft}
              onChange={(e) => handleChangeDmNotes(e.target.value)}
              placeholder="Secret plot twists, upcoming encounter plans, NPC motivations, trap DCs, treasure tables..."
              className="folio-pencil-box w-full resize-y rounded-[2px] p-3.5 font-folio-mono text-xs leading-relaxed text-[var(--folio-ink)] placeholder:text-[var(--folio-ink-faint)] outline-none"
            />
          </div>
        </div>
      )}
    </div>
  );
}
