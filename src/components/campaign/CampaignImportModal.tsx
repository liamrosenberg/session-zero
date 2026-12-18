import { useEffect, useState } from 'react';
import { AlertCircle, Upload, X } from 'lucide-react';
import type { ParsedCampaignBackup } from '../../persistence/campaignBackup';

interface CampaignImportModalProps {
  backup: ParsedCampaignBackup;
  isBusy: boolean;
  errorMessage?: string | null;
  onCancel: () => void;
  onConfirmImport: (options: {
    campaignName: string;
    includeCharacters: boolean;
  }) => Promise<boolean>;
}

export function CampaignImportModal({
  backup,
  isBusy,
  errorMessage,
  onCancel,
  onConfirmImport,
}: CampaignImportModalProps) {
  const [campaignName, setCampaignName] = useState(backup.campaignName);
  const [includeCharacters, setIncludeCharacters] = useState(backup.characters.length > 0);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isBusy) onCancel();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isBusy, onCancel]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = campaignName.trim();
    if (!clean) {
      setLocalError('Please enter a campaign name before importing.');
      return;
    }
    setLocalError(null);
    await onConfirmImport({
      campaignName: clean,
      includeCharacters: backup.characters.length > 0 && includeCharacters,
    });
  };

  const displayError = localError || errorMessage || null;
  const { summary } = backup;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--folio-backdrop)] p-2 sm:p-4 print:hidden"
      onClick={() => {
        if (!isBusy) onCancel();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="campaign-import-modal-title"
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-[2px] border border-[var(--folio-rule-strong)] bg-[var(--folio-paper-elevated)] text-[var(--folio-ink)] shadow-xl sm:max-w-lg"
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-2 border-b-[1.5px] border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h3
              id="campaign-import-modal-title"
              className="font-folio-display text-base font-semibold text-[var(--folio-ink)]"
            >
              Import Campaign Backup
            </h3>
            <p className="mt-0.5 text-[11px] italic text-[var(--folio-ink-muted)]">
              Creates a brand-new campaign owned by you with fresh IDs and a new join code.
            </p>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            aria-label="Close import campaign modal"
            className="rounded-[2px] p-1 text-[var(--folio-ink-muted)] transition-colors hover:bg-[var(--folio-paper-inset)] hover:text-[var(--folio-ink)] disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          {displayError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[2px] border border-[var(--folio-accent)] bg-[var(--folio-accent-soft)] px-3 py-2 text-xs text-[var(--folio-ink)]"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--folio-accent)]" />
              <span className="break-words">{displayError}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="import-campaign-name"
              className="font-folio-mono mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink-muted)]"
            >
              Campaign Name
            </label>
            <input
              id="import-campaign-name"
              type="text"
              value={campaignName}
              onChange={(e) => setCampaignName(e.target.value)}
              placeholder="Enter campaign name..."
              className="w-full rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper)] px-3 py-2 text-xs text-[var(--folio-ink)] placeholder:text-[var(--folio-ink-faint)] outline-none transition-colors focus:border-[var(--folio-rule-strong)]"
            />
          </div>

          <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] p-3">
            <div className="font-folio-mono mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink-muted)]">
              Detected Backup Contents
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
              <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] px-2.5 py-1.5">
                <div className="font-folio-mono text-sm font-semibold text-[var(--folio-ink)]">
                  {summary.encounterPresetCount}
                </div>
                <div className="text-[10px] text-[var(--folio-ink-muted)]">Encounter Presets</div>
              </div>
              <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] px-2.5 py-1.5">
                <div className="font-folio-mono text-sm font-semibold text-[var(--folio-ink)]">
                  {summary.sharedNoteCount}
                </div>
                <div className="text-[10px] text-[var(--folio-ink-muted)]">Shared Notes</div>
              </div>
              <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] px-2.5 py-1.5">
                <div className="font-folio-mono text-sm font-semibold text-[var(--folio-ink)]">
                  {summary.lootCount}
                </div>
                <div className="text-[10px] text-[var(--folio-ink-muted)]">Loot Items</div>
              </div>
              <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] px-2.5 py-1.5">
                <div className="font-folio-mono text-sm font-semibold text-[var(--folio-ink)]">
                  {summary.companionCount}
                </div>
                <div className="text-[10px] text-[var(--folio-ink-muted)]">Companions</div>
              </div>
              <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] px-2.5 py-1.5">
                <div className="font-folio-mono text-sm font-semibold text-[var(--folio-ink)]">
                  {summary.initiativeCombatantCount}
                </div>
                <div className="text-[10px] text-[var(--folio-ink-muted)]">Initiative Rows</div>
              </div>
              <div className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] px-2.5 py-1.5">
                <div className="font-folio-mono text-sm font-semibold text-[var(--folio-ink)]">
                  {summary.characterCount}
                </div>
                <div className="text-[10px] text-[var(--folio-ink-muted)]">Bundled Characters</div>
              </div>
            </div>
          </div>

          {summary.characterCount > 0 && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-inset)] px-3 py-2.5 text-xs text-[var(--folio-ink)] transition-colors hover:border-[var(--folio-rule-strong)]">
              <input
                type="checkbox"
                checked={includeCharacters}
                onChange={(e) => setIncludeCharacters(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 accent-[var(--folio-ink)]"
              />
              <div>
                <div className="font-medium text-[var(--folio-ink)]">
                  Import bundled characters ({summary.characterCount})
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--folio-ink-muted)]">
                  Creates fresh character copies linked to this campaign and remaps Initiative
                  Tracker links automatically.
                </p>
              </div>
            </label>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-[var(--folio-rule)] bg-[var(--folio-paper)] px-4 py-3 sm:px-5">
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            className="rounded-[2px] border border-[var(--folio-rule)] bg-[var(--folio-paper-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--folio-ink-muted)] transition-colors hover:border-[var(--folio-rule-strong)] hover:text-[var(--folio-ink)] disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isBusy || !campaignName.trim()}
            className="inline-flex items-center gap-1.5 rounded-[2px] bg-[var(--folio-ink)] px-3.5 py-1.5 text-xs font-medium text-[var(--folio-paper)] transition-colors hover:bg-[var(--folio-accent)] disabled:opacity-40"
          >
            <Upload className="h-3.5 w-3.5" />
            {isBusy ? 'Importing…' : 'Import Campaign'}
          </button>
        </div>
      </form>
    </div>
  );
}
