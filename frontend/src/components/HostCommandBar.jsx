import { Flame, Send, Sparkles } from "lucide-react";
import { DEMO_PROMPTS } from "../models/seatingModel";

const HEATER_PRESETS = [2, 6, 12, 18];

export function HostCommandBar({
  commandInput,
  setCommandInput,
  onRunCommand,
  heatedTableCount,
  onUpdateHeaters,
  busy,
  lastFeedback,
}) {
  const handleSubmit = (e) => {
    e.preventDefault();
    onRunCommand(commandInput);
  };

  return (
    <div className="rounded-2xl border border-[#C8BFB0] bg-gradient-to-br from-[#FBF9F5] to-[#F4EFE6] p-4 shadow-sm">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <form onSubmit={handleSubmit} className="flex flex-1 gap-2.5">
          <div className="relative flex-1">
            <Sparkles className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#2E4D8D]" />
            <input
              type="text"
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              placeholder='Type rule in English or Hinglish: "Keep Suresh and Mukesh Uncle with grandmother" or "Dadi aur kids ko ek saath baithao"'
              className="w-full rounded-xl border-2 border-[#94A6C4] bg-white py-2.5 pr-4 pl-10 text-sm font-medium text-slate-900 shadow-xs placeholder:text-slate-500 focus:border-[#2E4D8D] focus:ring-2 focus:ring-[#2E4D8D]/20 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={busy || !commandInput.trim()}
            className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-[#2E4D8D] to-[#3B64B4] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:from-[#253F75] hover:to-[#32569D] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Send className="h-4 w-4" />
            {busy ? "Solving..." : "Solve"}
          </button>
        </form>

        <div className="flex items-center gap-2 rounded-xl border border-[#D6CEC0] bg-[#EFEAE0] p-1">
          <span className="inline-flex items-center gap-1.5 pl-2.5 text-xs font-semibold text-slate-700">
            <Flame className="h-4 w-4 text-amber-600" /> Heaters
          </span>
          <div className="flex gap-1">
            {HEATER_PRESETS.map((count) => (
              <button
                key={count}
                type="button"
                disabled={busy}
                onClick={() => onUpdateHeaters(count)}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  heatedTableCount === count
                    ? "bg-gradient-to-r from-[#2E4D8D] to-[#3B64B4] text-white shadow-xs"
                    : "text-slate-700 hover:bg-[#FAF7F2] hover:text-slate-900"
                }`}
              >
                {count}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-slate-500">Quick Demos:</span>
        {DEMO_PROMPTS.map((item) => (
          <button
            key={item.label}
            type="button"
            disabled={busy}
            onClick={() => onRunCommand(item.command)}
            className="cursor-pointer rounded-lg border border-[#D5CCBD] bg-[#FAF7F2] px-3 py-1.5 text-xs font-semibold text-slate-800 transition hover:border-[#2E4D8D] hover:bg-[#EDF1F8] hover:text-[#2E4D8D] active:scale-[0.99]"
          >
            {item.label}
          </button>
        ))}

        {lastFeedback && (
          <span className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-[#C6D2EA] bg-[#EAF0FA] px-3 py-1 text-xs font-semibold text-[#1F3A70]">
            {lastFeedback.parserMode === "bedrock" && (
              <span className="rounded bg-[#2E4D8D] px-1.5 py-0.5 text-[10px] font-bold text-white">
                Bedrock
              </span>
            )}
            <span>{lastFeedback.summary}</span>
          </span>
        )}
      </div>
    </div>
  );
}
