import { AlertCircle, AlertTriangle, CheckCircle2, GitCompareArrows, Search } from "lucide-react";

function getVerdict(metrics) {
  if (metrics.hardConflictCount > 0) {
    return {
      level: "RED",
      label: `RED · ACTION NEEDED (${metrics.hardConflictCount} conflict${metrics.hardConflictCount > 1 ? "s" : ""})`,
      cls: "border-rose-300 bg-rose-100/85 text-rose-950",
      Icon: AlertCircle,
      iconCls: "text-rose-700",
    };
  }
  if (metrics.warmOverflowCount > 0) {
    return {
      level: "AMBER",
      label: `AMBER · HEATER OVERFLOW (${metrics.warmOverflowCount} in Indoor)`,
      cls: "border-amber-300 bg-amber-100/85 text-amber-950",
      Icon: AlertTriangle,
      iconCls: "text-amber-700",
    };
  }
  return {
    level: "GREEN",
    label: "GREEN · SEATING READY (0 conflicts)",
    cls: "border-emerald-300 bg-emerald-100/80 text-emerald-950",
    Icon: CheckCircle2,
    iconCls: "text-emerald-700",
  };
}

export function StatusStrip({
  metrics,
  version,
  searchQuery,
  setSearchQuery,
  searchMatches,
  onSelectTable,
}) {
  if (!metrics) return null;

  const verdict = getVerdict(metrics);
  const VerdictIcon = verdict.Icon;

  return (
    <div className="space-y-2 rounded-2xl border border-[#D8D0C3] bg-gradient-to-r from-[#FBF9F5] via-[#F7F4ED] to-[#F3F5F8] px-4 py-3 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
      {/* Visible Seat Legend */}
      <div className="flex flex-wrap items-center gap-4 text-sm font-semibold text-slate-800">
        <span className="inline-flex items-center gap-2">
          <span className="h-4 w-4 rounded-full border border-blue-900 bg-[#1D4ED8]" />
          Elderly / VIP
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-4 w-4 rounded-full border border-amber-900 bg-[#D97706]" />
          Senior / Kids
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-4 w-4 rounded-full border border-slate-900 bg-[#475569]" />
          Adult
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-4 w-4 rounded-full border-2 border-slate-400 bg-white" />
          Open
        </span>
      </div>

      {/* Absolute Verdict + Preserved + Search */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm font-bold ${verdict.cls}`}
        >
          <VerdictIcon className={`h-4 w-4 shrink-0 ${verdict.iconCls}`} />
          <span>{verdict.label}</span>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#C6D2EA] bg-[#EAF0FA] px-3 py-1.5 text-sm font-semibold text-[#1F3A70]">
          <GitCompareArrows className="h-4 w-4 text-[#2E4D8D]" />
          <span>Preserved:</span>
          <strong className="text-base font-bold">{metrics.preservedPct}%</strong>
          {metrics.movedCount > 0 && (
            <span className="text-xs font-semibold">({metrics.movedCount} moved)</span>
          )}
        </div>

        <div className="relative w-48 sm:w-56">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Find Dadi, Suresh, T01..."
            className="w-full rounded-xl border border-[#CFC6B8] bg-white py-1.5 pr-3 pl-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2E4D8D] focus:outline-none"
          />
        </div>

        <span className="text-xs font-semibold text-slate-500">
          {metrics.seatedCount}/400 · v{version}
        </span>
      </div>
      </div>

      {searchQuery.trim().length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[#E6DFD3] pt-2 text-xs">
          <span className="font-semibold text-slate-600">Matches:</span>
          {searchMatches?.length > 0 ? (
            searchMatches.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => onSelectTable(m.tableId)}
                className="cursor-pointer rounded-lg border border-[#C6D2EA] bg-[#EAF0FA] px-2.5 py-0.5 font-semibold text-[#1F3A70] transition hover:border-[#2E4D8D] hover:bg-[#dce6f7]"
              >
                {m.label} → {m.tableId}
              </button>
            ))
          ) : (
            <span className="text-slate-500">No guest or table found</span>
          )}
        </div>
      )}
    </div>
  );
}
