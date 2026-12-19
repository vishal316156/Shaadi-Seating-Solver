import { AlertTriangle, ArrowRight, CheckCircle2, Cpu, X } from "lucide-react";

export function DecisionSummary({
  metrics,
  rules,
  diff,
  workflow,
  onSelectTable,
  onDeleteRule,
  onClearRules,
  busy,
}) {
  if (!metrics) return null;

  const movedGuests = diff?.movedGuests || [];

  return (
    <div className="rounded-2xl border border-[#D8D0C3] bg-[#FBF9F5] p-3 shadow-sm">
      <div className="flex items-center justify-between gap-2 text-xs font-bold uppercase tracking-wide text-slate-800">
        <span className="inline-flex items-center gap-1.5">
          <Cpu className="h-3.5 w-3.5 text-[#2E4D8D]" />
          <span>Solver Decisions</span>
        </span>
        {workflow?.mode === "step-functions" && (
          <span className="rounded-md border border-[#C6D2EA] bg-[#EAF0FA] px-1.5 py-0.5 text-[9px] font-bold text-[#1F3A70]">
            Step Functions
          </span>
        )}
      </div>

      <p
        className={`mt-2 rounded-xl border p-2.5 text-[11px] leading-relaxed font-medium ${
          metrics.warmOverflowCount > 0
            ? "border-amber-300 bg-amber-100/65 text-amber-950"
            : "border-emerald-300 bg-emerald-100/60 text-emerald-950"
        }`}
      >
        {metrics.scarcitySummary}
      </p>

      {metrics.hardConflicts?.length > 0 && (
        <div className="mt-2 rounded-xl border border-rose-300 bg-rose-100/75 p-2.5 text-[11px] font-medium text-rose-900">
          <div className="mb-1 flex items-center gap-1 font-bold">
            <AlertTriangle className="h-3.5 w-3.5" /> Conflicts
          </div>
          {metrics.hardConflicts.map((c, i) => (
            <div key={i}>• {c}</div>
          ))}
          {metrics.conflictSuggestions?.length > 0 && (
            <div className="mt-1.5 border-t border-rose-200 pt-1.5 text-rose-950">
              {metrics.conflictSuggestions.map((s, i) => (
                <div key={i}>Fix: {s}</div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="mt-2.5 border-t border-[#E6DFD3] pt-2.5">
        <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold text-slate-800">
          <span>Active Rules ({rules.length})</span>
          {rules.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={onClearRules}
              className="cursor-pointer text-[10px] font-semibold text-rose-700 hover:underline disabled:opacity-50"
            >
              Clear all
            </button>
          )}
        </div>
        {rules.length === 0 ? (
          <p className="text-[11px] text-slate-500">No active rules. Add one above.</p>
        ) : (
          <div className="max-h-32 space-y-1 overflow-y-auto pr-1">
            {rules.map((r) => (
              <div
                key={r.id}
                className="flex items-start justify-between gap-1.5 rounded-lg bg-[#F4EFE6]/60 px-2 py-1 text-[11px] text-slate-700"
              >
                <div className="flex items-start gap-1.5">
                  <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-[#2E4D8D]" />
                  <span>{r.label}</span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onDeleteRule(r.id)}
                  title={`Remove ${r.label}`}
                  className="mt-0.5 shrink-0 cursor-pointer rounded p-0.5 text-slate-400 transition hover:bg-rose-100 hover:text-rose-700 disabled:opacity-50"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {movedGuests.length > 0 && (
        <div className="mt-2.5 border-t border-[#E6DFD3] pt-2.5">
          <div className="mb-1.5 text-[11px] font-bold text-emerald-900">
            Last Re-Solve Diff ({movedGuests.length} moved)
          </div>
          <div className="max-h-28 space-y-1 overflow-y-auto pr-1">
            {movedGuests.slice(0, 8).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectTable(m.to)}
                className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/70 px-2 py-1 text-left text-[11px] text-emerald-950 transition hover:border-emerald-400"
              >
                <span className="truncate font-medium">{m.name}</span>
                <span className="ml-2 inline-flex shrink-0 items-center gap-0.5 font-bold">
                  {m.from} <ArrowRight className="h-2.5 w-2.5" /> {m.to}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
