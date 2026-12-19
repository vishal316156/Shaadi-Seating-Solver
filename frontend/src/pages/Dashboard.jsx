import { Download, RotateCcw, Sparkles } from "lucide-react";
import { seatingApi } from "../api/seatingApi";
import { DecisionSummary } from "../components/DecisionSummary";
import { HostCommandBar } from "../components/HostCommandBar";
import { StatusStrip } from "../components/StatusStrip";
import { TableInspector } from "../components/TableInspector";
import { VenueFloorMap } from "../components/VenueFloorMap";
import { useSeatingController } from "../controllers/useSeatingController";

export function Dashboard() {
  const {
    plan,
    loading,
    busy,
    error,
    commandInput,
    setCommandInput,
    selectedTable,
    selectedTableId,
    setSelectedTableId,
    searchQuery,
    setSearchQuery,
    lastFeedback,
    movedTableIds,
    movedGuestIds,
    matchingTableIds,
    searchMatches,
    runCommand,
    updateHeaterCount,
    resetAll,
    deleteRule,
    clearAllRules,
    exportCsv,
    reload,
  } = useSeatingController();

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#EAE4DA] via-[#E6E2DC] to-[#DFE5EE] text-slate-900">
      <header className="border-b border-[#D8D0C3] bg-[#F7F4ED]/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-1.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-[#2E4D8D] to-[#3B64B4] text-white shadow-sm">
              <Sparkles className="h-3.5 w-3.5" />
            </div>
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h1 className="text-sm font-bold tracking-tight text-slate-900 sm:text-base">
                Shaadi Seating Solver
              </h1>
              <span className="text-xs font-semibold text-slate-500">
                {plan ? `${plan.metrics.seatedCount} guests · ${plan.tables.length} tables` : "400 guests · 50 tables"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!plan || busy}
              onClick={exportCsv}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[#C6D2EA] bg-[#EAF0FA] px-3 py-1 text-xs font-semibold text-[#1F3A70] shadow-xs transition hover:border-[#2E4D8D] hover:bg-[#dce6f7] disabled:opacity-50"
            >
              <Download className="h-3 w-3" /> Export CSV
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={resetAll}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[#CFC6B8] bg-[#FBF9F5] px-3 py-1 text-xs font-semibold text-slate-800 shadow-xs transition hover:border-[#2E4D8D] hover:bg-[#EDF1F8] hover:text-[#2E4D8D] disabled:opacity-50"
            >
              <RotateCcw className="h-3 w-3" /> Reset v1
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-3.5 px-4 py-3.5 sm:px-6">
        {error && (
          <div className="flex items-center justify-between rounded-xl border border-rose-300 bg-rose-100 px-4 py-2.5 text-xs font-medium text-rose-900">
            <span>
              Backend unreachable ({seatingApi.apiBase}): {error}. Start with{" "}
              <code className="rounded bg-rose-200 px-1.5 py-0.5">npm run dev</code> in{" "}
              <code className="rounded bg-rose-200 px-1.5 py-0.5">backend/</code>.
            </span>
            <button
              type="button"
              onClick={reload}
              className="ml-4 cursor-pointer rounded-lg bg-rose-700 px-3 py-1 font-semibold text-white hover:bg-rose-600"
            >
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl border border-[#D8D0C3] bg-[#FBF9F5] p-10 text-center text-sm font-medium text-slate-600">
            Solving 400-guest seating plan...
          </div>
        ) : (
          plan && (
            <>
              <HostCommandBar
                commandInput={commandInput}
                setCommandInput={setCommandInput}
                onRunCommand={runCommand}
                heatedTableCount={plan.config?.heatedTableCount}
                onUpdateHeaters={updateHeaterCount}
                busy={busy}
                lastFeedback={lastFeedback}
                onSelectTable={setSelectedTableId}
              />

              <StatusStrip
                metrics={plan.metrics}
                version={plan.version}
                searchQuery={searchQuery}
                setSearchQuery={setSearchQuery}
                searchMatches={searchMatches}
                onSelectTable={setSelectedTableId}
              />

              <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_272px]">
                <div className="min-w-0">
                  <VenueFloorMap
                    tables={plan.tables}
                    selectedTableId={selectedTableId}
                    onSelectTable={setSelectedTableId}
                    movedTableIds={movedTableIds}
                    matchingTableIds={matchingTableIds}
                    searchQuery={searchQuery}
                  />
                </div>

                <aside className="space-y-3 lg:sticky lg:top-4">
                  <TableInspector
                    table={selectedTable}
                    movedGuestIds={movedGuestIds}
                    movedGuests={plan.diff?.movedGuests}
                  />
                  <DecisionSummary
                    metrics={plan.metrics}
                    rules={plan.rules}
                    diff={plan.diff}
                    onSelectTable={setSelectedTableId}
                    onDeleteRule={deleteRule}
                    onClearRules={clearAllRules}
                    busy={busy}
                  />
                </aside>
              </div>
            </>
          )
        )}
      </main>
    </div>
  );
}
