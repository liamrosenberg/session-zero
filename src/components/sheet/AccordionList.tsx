import { memo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

export interface AccordionEntry {
  key: string;
  title: string;
  meta: string;
  description: string;
}

export const AccordionList = memo(function AccordionList({
  entries,
}: {
  entries: AccordionEntry[];
}) {
  const [openKeys, setOpenKeys] = useState<Set<string>>(new Set());

  const toggle = (key: string) => {
    setOpenKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const allOpen = entries.length > 0 && openKeys.size >= entries.length;
  const toggleAll = () => {
    if (allOpen) setOpenKeys(new Set());
    else setOpenKeys(new Set(entries.map((e) => e.key)));
  };

  return (
    <div>
      {entries.length > 1 && (
        <div className="mb-2 flex justify-end print:hidden">
          <button
            type="button"
            onClick={toggleAll}
            className="text-[10px] font-medium text-zinc-500 transition hover:text-zinc-200"
          >
            {allOpen ? 'Collapse all' : 'Expand all'}
          </button>
        </div>
      )}

      <div className="divide-y divide-zinc-800/70">
        {entries.map((entry) => {
          const isOpen = openKeys.has(entry.key);
          const hasDesc = Boolean(entry.description.trim());

          return (
            <div key={entry.key} className="print-avoid-break py-1.5 first:pt-0 last:pb-0">
              <button
                type="button"
                disabled={!hasDesc}
                onClick={() => hasDesc && toggle(entry.key)}
                className={`flex w-full items-center justify-between gap-2 py-1 text-left ${
                  hasDesc ? 'cursor-pointer hover:text-zinc-50' : 'cursor-default'
                }`}
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  {hasDesc ? (
                    isOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                    )
                  ) : (
                    <span className="w-3.5 shrink-0" />
                  )}
                  <span className="truncate text-xs font-medium text-zinc-100">{entry.title}</span>
                </div>
                <span className="shrink-0 font-mono text-[10px] text-zinc-500">{entry.meta}</span>
              </button>

              {isOpen && hasDesc && (
                <div className="pb-1.5 pl-5 pr-1 pt-1">
                  <p className="whitespace-pre-line text-xs leading-relaxed text-zinc-400">
                    {entry.description}
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
});
