import { memo, useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  Pencil,
  Play,
  Plus,
  Replace,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import type { EncounterPreset, EncounterPresetCombatant } from '../../types/campaign';

interface DraftPresetRow {
  name: string;
  count: string;
  initMod: string;
  maxHp: string;
  ac: string;
  notes: string;
}

function createBlankPresetRow(): DraftPresetRow {
  return { name: '', count: '1', initMod: '0', maxHp: '', ac: '', notes: '' };
}

interface EncounterPresetsDrawerProps {
  encounterPresets: EncounterPreset[];
  hasMonstersInTracker: boolean;
  presetBusy: boolean;
  focusSaveCurrentTrigger?: number;
  onSaveCurrentMonsters: (presetName: string) => Promise<boolean>;
  onCreateCustomPreset: (
    name: string,
    notes: string | undefined,
    combatants: EncounterPresetCombatant[]
  ) => Promise<boolean>;
  onLoadPreset: (preset: EncounterPreset, mode: 'append' | 'replace-monsters') => void;
  onRenamePreset: (presetId: string, nextName: string) => Promise<boolean>;
  onDuplicatePreset: (preset: EncounterPreset) => Promise<boolean>;
  onDeletePreset: (presetId: string) => Promise<void>;
  onClose: () => void;
}

export const EncounterPresetsDrawer = memo(function EncounterPresetsDrawer({
  encounterPresets,
  hasMonstersInTracker,
  presetBusy,
  focusSaveCurrentTrigger,
  onSaveCurrentMonsters,
  onCreateCustomPreset,
  onLoadPreset,
  onRenamePreset,
  onDuplicatePreset,
  onDeletePreset,
  onClose,
}: EncounterPresetsDrawerProps) {
  const [saveCurrentPresetName, setSaveCurrentPresetName] = useState('');
  const [showCreatePresetForm, setShowCreatePresetForm] = useState(false);
  const [createPresetName, setCreatePresetName] = useState('');
  const [createPresetNotes, setCreatePresetNotes] = useState('');
  const [createPresetRows, setCreatePresetRows] = useState<DraftPresetRow[]>([
    createBlankPresetRow(),
  ]);
  const [renamingPresetId, setRenamingPresetId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const saveCurrentInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusSaveCurrentTrigger && focusSaveCurrentTrigger > 0) {
      saveCurrentInputRef.current?.focus();
    }
  }, [focusSaveCurrentTrigger]);

  const handleSaveCurrent = async () => {
    const clean = saveCurrentPresetName.trim();
    if (!clean) return;
    const ok = await onSaveCurrentMonsters(clean);
    if (ok) setSaveCurrentPresetName('');
  };

  const handleCreateCustom = async () => {
    const name = createPresetName.trim();
    const validCombatants: EncounterPresetCombatant[] = createPresetRows
      .filter((r) => r.name.trim().length > 0)
      .map((r) => ({
        name: r.name.trim(),
        count: Math.max(1, Math.min(20, Math.floor(Number(r.count) || 1))),
        initiativeBonus:
          r.initMod.trim() !== '' && Number.isFinite(Number(r.initMod))
            ? Math.trunc(Number(r.initMod))
            : 0,
        maxHp:
          r.maxHp.trim() !== '' && Number.isFinite(Number(r.maxHp))
            ? Math.max(1, Math.floor(Number(r.maxHp)))
            : undefined,
        ac:
          r.ac.trim() !== '' && Number.isFinite(Number(r.ac))
            ? Math.max(0, Math.floor(Number(r.ac)))
            : undefined,
        notes: r.notes.trim() || undefined,
      }));
    if (!name || validCombatants.length === 0) return;

    const ok = await onCreateCustomPreset(
      name,
      createPresetNotes.trim() || undefined,
      validCombatants
    );
    if (ok) {
      setCreatePresetName('');
      setCreatePresetNotes('');
      setCreatePresetRows([createBlankPresetRow()]);
      setShowCreatePresetForm(false);
    }
  };

  const startRename = (preset: EncounterPreset) => {
    setRenamingPresetId(preset.id);
    setRenameDraft(preset.name);
  };

  const commitRename = async (presetId: string) => {
    const clean = renameDraft.trim();
    if (!clean) {
      setRenamingPresetId(null);
      return;
    }
    const ok = await onRenamePreset(presetId, clean);
    if (ok) setRenamingPresetId(null);
  };

  return (
    <div className="folio-page space-y-3 rounded-[2px] border border-[var(--folio-rule-strong)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--folio-rule)] pb-2.5">
        <div>
          <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink)]">
            <Bookmark className="h-3.5 w-3.5 text-[var(--folio-ink-muted)]" />
            Encounter Presets (DM Only)
          </h3>
          <p className="mt-0.5 text-[11px] text-[var(--folio-ink-muted)]">
            Save reusable monster groups and load them via Append or Replace Monsters (keeps party PCs intact).
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowCreatePresetForm((v) => !v)}
            className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2.5 py-1 text-[11px] font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-ink)]"
          >
            <Plus className="h-3 w-3" />
            {showCreatePresetForm ? 'Cancel New' : 'New Preset'}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close encounter presets"
            className="rounded-[2px] p-1 text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Save Current Monsters as Preset */}
      {hasMonstersInTracker && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSaveCurrent();
          }}
          className="flex flex-wrap items-center gap-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-3 py-2"
        >
          <span className="text-[11px] text-[var(--folio-ink-muted)]">Save current monsters:</span>
          <input
            ref={saveCurrentInputRef}
            type="text"
            aria-label="Preset name for current encounter"
            value={saveCurrentPresetName}
            onChange={(e) => setSaveCurrentPresetName(e.target.value)}
            placeholder='e.g. "Road Ambush"'
            className="min-w-0 flex-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2.5 py-1 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)] focus:border-[var(--folio-rule-strong)] sm:min-w-[160px]"
          />
          <button
            type="submit"
            disabled={!saveCurrentPresetName.trim() || presetBusy}
            className="inline-flex items-center gap-1 rounded-[2px] bg-[var(--folio-ink)] px-2.5 py-1 text-[11px] font-medium text-[var(--folio-paper)] transition hover:opacity-90 disabled:opacity-40"
          >
            <Save className="h-3 w-3" />
            Save Preset
          </button>
        </form>
      )}

      {/* Create Custom Preset Form */}
      {showCreatePresetForm && (
        <div className="space-y-2.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={createPresetName}
              onChange={(e) => setCreatePresetName(e.target.value)}
              placeholder="Preset name (e.g. Bandit Camp)"
              className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2.5 py-1.5 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)] focus:border-[var(--folio-rule-strong)]"
            />
            <input
              type="text"
              value={createPresetNotes}
              onChange={(e) => setCreatePresetNotes(e.target.value)}
              placeholder="Optional DM notes..."
              className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2.5 py-1.5 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)] focus:border-[var(--folio-rule-strong)]"
            />
          </div>

          <div className="space-y-1.5">
            {createPresetRows.map((row, idx) => (
              <div key={idx} className="grid grid-cols-12 items-center gap-1.5">
                <input
                  type="text"
                  value={row.name}
                  onChange={(e) =>
                    setCreatePresetRows((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r))
                    )
                  }
                  placeholder="Monster name"
                  className="col-span-4 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-2 py-1 text-xs text-[var(--folio-ink)] outline-none placeholder:text-[var(--folio-ink-faint)] focus:border-[var(--folio-rule-strong)]"
                />
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={row.count}
                  onChange={(e) =>
                    setCreatePresetRows((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, count: e.target.value } : r))
                    )
                  }
                  title="Count"
                  placeholder="Qty"
                  className="col-span-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1.5 py-1 text-center font-folio-mono text-xs text-[var(--folio-ink)] outline-none focus:border-[var(--folio-rule-strong)] tabular-nums"
                />
                <input
                  type="number"
                  value={row.initMod}
                  onChange={(e) =>
                    setCreatePresetRows((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, initMod: e.target.value } : r))
                    )
                  }
                  title="Initiative Bonus"
                  placeholder="Init"
                  className="col-span-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1.5 py-1 text-center font-folio-mono text-xs text-[var(--folio-ink)] outline-none focus:border-[var(--folio-rule-strong)] tabular-nums"
                />
                <input
                  type="number"
                  min={1}
                  value={row.maxHp}
                  onChange={(e) =>
                    setCreatePresetRows((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, maxHp: e.target.value } : r))
                    )
                  }
                  title="Max HP"
                  placeholder="HP"
                  className="col-span-2 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1.5 py-1 text-center font-folio-mono text-xs text-[var(--folio-ink)] outline-none focus:border-[var(--folio-rule-strong)] tabular-nums"
                />
                <input
                  type="number"
                  min={0}
                  value={row.ac}
                  onChange={(e) =>
                    setCreatePresetRows((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, ac: e.target.value } : r))
                    )
                  }
                  title="AC"
                  placeholder="AC"
                  className="col-span-1 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-1 py-1 text-center font-folio-mono text-xs text-[var(--folio-ink)] outline-none focus:border-[var(--folio-rule-strong)] tabular-nums"
                />
                <button
                  type="button"
                  disabled={createPresetRows.length <= 1}
                  onClick={() =>
                    setCreatePresetRows((prev) => prev.filter((_, i) => i !== idx))
                  }
                  aria-label="Remove monster row"
                  className="col-span-1 flex justify-center rounded-[2px] p-1 text-[var(--folio-ink-faint)] hover:text-[var(--folio-accent)] disabled:opacity-30"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() =>
                setCreatePresetRows((prev) => [...prev, createBlankPresetRow()])
              }
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]"
            >
              <Plus className="h-3 w-3" />
              Add monster group
            </button>
            <button
              type="button"
              disabled={
                !createPresetName.trim() ||
                !createPresetRows.some((r) => r.name.trim().length > 0) ||
                presetBusy
              }
              onClick={() => void handleCreateCustom()}
              className="inline-flex items-center gap-1 rounded-[2px] bg-[var(--folio-ink)] px-3 py-1 text-xs font-medium text-[var(--folio-paper)] transition hover:opacity-90 disabled:opacity-40"
            >
              <Save className="h-3 w-3" />
              Save Preset
            </button>
          </div>
        </div>
      )}

      {/* Saved Presets List */}
      {encounterPresets.length === 0 ? (
        <p className="rounded-[2px] border border-dashed border-[var(--folio-rule-strong)] bg-[var(--folio-paper-inset)] py-5 text-center text-xs text-[var(--folio-ink-muted)]">
          No encounter presets saved yet. Add monsters to Initiative and save them, or create a
          preset above.
        </p>
      ) : (
        <div className="divide-y divide-[var(--folio-rule)] rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)]">
          {encounterPresets.map((preset) => {
            const isRenaming = renamingPresetId === preset.id;
            return (
              <div
                key={preset.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  {isRenaming ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void commitRename(preset.id);
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        autoFocus
                        aria-label={`Rename preset ${preset.name}`}
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setRenamingPresetId(null);
                        }}
                        className="folio-pencil-box w-48 rounded-[2px] px-2 py-0.5 text-xs text-[var(--folio-ink)] outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!renameDraft.trim() || presetBusy}
                        aria-label="Save preset name"
                        className="rounded-[2px] bg-[var(--folio-ink)] p-1 text-[var(--folio-paper)] hover:opacity-90 disabled:opacity-40"
                      >
                        <Check className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingPresetId(null)}
                        aria-label="Cancel preset rename"
                        className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-1 text-[var(--folio-ink-muted)] hover:text-[var(--folio-ink)]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </form>
                  ) : (
                    <div className="text-xs font-semibold text-[var(--folio-ink)]">
                      {preset.name}
                    </div>
                  )}
                  <div className="mt-0.5 text-[11px] text-[var(--folio-ink-muted)]">
                    {preset.combatants
                      .map(
                        (m) =>
                          `${m.count}× ${m.name}${
                            m.maxHp !== undefined ? ` (${m.maxHp} HP` : ''
                          }${
                            m.maxHp !== undefined && m.ac !== undefined
                              ? `, AC ${m.ac})`
                              : m.maxHp !== undefined
                                ? ')'
                                : m.ac !== undefined
                                  ? ` (AC ${m.ac})`
                                  : ''
                          }`
                      )
                      .join(' · ')}
                  </div>
                  {preset.notes && (
                    <div className="mt-0.5 text-[10px] text-[var(--folio-ink-faint)]">
                      {preset.notes}
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onLoadPreset(preset, 'append')}
                    title="Append preset monsters to active Initiative (keeps all existing combatants)"
                    className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2 py-1 text-[11px] font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-ink)] hover:bg-[var(--folio-paper-inset)]"
                  >
                    <Play className="h-3 w-3" />
                    Append
                  </button>
                  <button
                    type="button"
                    onClick={() => onLoadPreset(preset, 'replace-monsters')}
                    title="Clear existing monsters/NPCs while keeping party PCs and companions intact, then load this preset"
                    className="inline-flex items-center gap-1 rounded-[2px] bg-[var(--folio-ink)] px-2.5 py-1 text-[11px] font-medium text-[var(--folio-paper)] transition hover:opacity-90"
                  >
                    <Replace className="h-3 w-3" />
                    Replace Monsters
                  </button>
                  <button
                    type="button"
                    disabled={presetBusy}
                    onClick={() => startRename(preset)}
                    title={`Rename preset "${preset.name}"`}
                    aria-label={`Rename preset ${preset.name}`}
                    className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-1 text-[var(--folio-ink-muted)] transition hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)] disabled:opacity-40"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={presetBusy}
                    onClick={() => void onDuplicatePreset(preset)}
                    title={`Duplicate preset "${preset.name}"`}
                    aria-label={`Duplicate preset ${preset.name}`}
                    className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-1 text-[var(--folio-ink-muted)] transition hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)] disabled:opacity-40"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={presetBusy}
                    onClick={() => void onDeletePreset(preset.id)}
                    title={`Delete preset "${preset.name}"`}
                    aria-label={`Delete preset ${preset.name}`}
                    className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] p-1 text-[var(--folio-ink-faint)] transition hover:border-[var(--folio-accent)] hover:text-[var(--folio-accent)] disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});
