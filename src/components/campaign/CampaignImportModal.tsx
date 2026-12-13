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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 backdrop-blur-[2px] sm:p-4 print:hidden"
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
        className="flex max-h-[90dvh] w-full max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-xl border border-zinc-700 bg-zinc-950 shadow-2xl sm:max-w-lg"
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-2 border-b border-zinc-800/90 px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Upload className="h-4 w-4 shrink-0 text-zinc-200" />
              <h3
                id="campaign-import-modal-title"
                className="text-sm font-semibold text-zinc-100"
              >
                Import Campaign Backup
              </h3>
            </div>
            <p className="mt-0.5 text-[11px] text-zinc-500">
              Creates a brand-new campaign owned by you with fresh IDs and a new join code.
            </p>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            aria-label="Close import campaign modal"
            className="rounded p-1 text-zinc-500 transition hover:bg-zinc-900 hover:text-zinc-200 disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          {displayError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-zinc-600 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-300" />
              <span className="break-words">{displayError}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="import-campaign-name"
              className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wider text-zinc-400"
            >
              Campaign Name
            </label>
            <input
              id="import-campaign-name"
              type="text"
              value={campaignName}
              onChange={(e) => setCampaignName(e.target.value)}
              placeholder="Enter campaign name..."
              className="w-full rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 outline-none focus:border-zinc-500"
            />
          </div>

          <div className="rounded-lg border border-zinc-800/90 bg-zinc-900/40 p-3">
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Detected Backup Contents
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
              <div className="rounded border border-zinc-800/80 bg-zinc-950/70 px-2.5 py-1.5">
                <div className="font-mono text-sm font-semibold text-zinc-100 tabular-nums">
                  {summary.encounterPresetCount}
                </div>
                <div className="text-[10px] text-zinc-500">Encounter Presets</div>
              </div>
              <div className="rounded border border-zinc-800/80 bg-zinc-950/70 px-2.5 py-1.5">
                <div className="font-mono text-sm font-semibold text-zinc-100 tabular-nums">
                  {summary.sharedNoteCount}
                </div>
                <div className="text-[10px] text-zinc-500">Shared Notes</div>
              </div>
              <div className="rounded border border-zinc-800/80 bg-zinc-950/70 px-2.5 py-1.5">
                <div className="font-mono text-sm font-semibold text-zinc-100 tabular-nums">
                  {summary.lootCount}
                </div>
                <div className="text-[10px] text-zinc-500">Loot Items</div>
              </div>
              <div className="rounded border border-zinc-800/80 bg-zinc-950/70 px-2.5 py-1.5">
                <div className="font-mono text-sm font-semibold text-zinc-100 tabular-nums">
                  {summary.companionCount}
                </div>
                <div className="text-[10px] text-zinc-500">Companions</div>
              </div>
              <div className="rounded border border-zinc-800/80 bg-zinc-950/70 px-2.5 py-1.5">
                <div className="font-mono text-sm font-semibold text-zinc-100 tabular-nums">
                  {summary.initiativeCombatantCount}
                </div>
                <div className="text-[10px] text-zinc-500">Initiative Rows</div>
              </div>
              <div className="rounded border border-zinc-800/80 bg-zinc-950/70 px-2.5 py-1.5">
                <div className="font-mono text-sm font-semibold text-zinc-100 tabular-nums">
                  {summary.characterCount}
                </div>
                <div className="text-[10px] text-zinc-500">Bundled Characters</div>
              </div>
            </div>
          </div>

          {summary.characterCount > 0 && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-zinc-800 bg-zinc-900/40 px-3 py-2.5 text-xs text-zinc-200 transition hover:border-zinc-700">
              <input
                type="checkbox"
                checked={includeCharacters}
                onChange={(e) => setIncludeCharacters(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 accent-zinc-100"
              />
              <div>
                <div className="font-medium text-zinc-100">
                  Import bundled characters ({summary.characterCount})
                </div>
                <p className="mt-0.5 text-[11px] text-zinc-500">
                  Creates fresh character copies linked to this campaign and remaps Initiative
                  Tracker links automatically.
                </p>
              </div>
            </label>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-zinc-800/90 bg-zinc-950 px-4 py-3 sm:px-5">
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100 disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isBusy || !campaignName.trim()}
            className="inline-flex items-center gap-1.5 rounded-md bg-zinc-100 px-3.5 py-1.5 text-xs font-medium text-zinc-950 transition hover:bg-white disabled:opacity-40"
          >
            <Upload className="h-3.5 w-3.5" />
            {isBusy ? 'Importing…' : 'Import Campaign'}
          </button>
        </div>
      </form>
    </div>
  );
}
