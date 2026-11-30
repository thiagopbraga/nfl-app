import { ExternalLink, Tv } from "lucide-react";
import type { BroadcastOption } from "../types/nfl";

interface BroadcastBadgesProps {
  broadcasts: BroadcastOption[];
  detailed?: boolean;
}

export function BroadcastBadges({ broadcasts, detailed = false }: BroadcastBadgesProps) {
  if (!broadcasts.length) return null;

  if (detailed) {
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        {broadcasts.map((item) => (
          <a
            key={item.id}
            href={item.url || "#"}
            target="_blank"
            rel="noreferrer"
            className="group flex items-start justify-between gap-3 rounded-xl border border-slate-700/70 bg-slate-900/70 p-3.5 transition hover:border-[var(--team-accent)] hover:bg-slate-800/80"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Tv className="h-4 w-4 text-[var(--team-accent)]" />
                <span className="font-semibold text-white">{item.name}</span>
              </div>
              {item.note && <p className="text-xs text-slate-400">{item.note}</p>}
            </div>
            {item.url && (
              <ExternalLink className="h-4 w-4 shrink-0 text-slate-500 transition group-hover:text-white" />
            )}
          </a>
        ))}
      </div>
    );
  }

  return (
    <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5">
      {broadcasts.map((item) => (
        <span
          key={item.id}
          title={item.note || item.name}
          className="inline-flex max-w-full items-center gap-1 rounded-md border border-slate-700/80 bg-slate-800/80 px-2 py-0.5 text-[11px] font-medium text-slate-200"
        >
          <Tv className="h-3 w-3 shrink-0 text-[var(--team-accent)]" />
          <span className="truncate">{item.name}</span>
        </span>
      ))}
    </div>
  );
}
