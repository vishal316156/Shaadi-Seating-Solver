import { AlertTriangle, CheckCircle2, Cpu } from "lucide-react";

export function DecisionSummary({ metrics, rules }) {
  if (!metrics) return null;

  return (
    <div className="rounded-2xl border border-[#D8D0C3] bg-[#FBF9F5] p-3 shadow-sm">
      <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-800">
        <Cpu className="h-3.5 w-3.5 text-[#2E4D8D]" />
        <span>Solver Decisions</span>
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
        <div className="mb-1.5 text-[11px] font-bold text-slate-800">
          Active Rules ({rules.length})
        </div>
        <div className="max-h-32 space-y-1 overflow-y-auto pr-1">
          {rules.map((r) => (
            <div key={r.id} className="flex items-start gap-1.5 text-[11px] text-slate-700">
              <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-[#2E4D8D]" />
              <span>{r.label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
