import { Accessibility, ArrowRight, Flame } from "lucide-react";

const ZONE_LABELS = {
  heated: { text: "Heated VIP", cls: "bg-amber-100 text-amber-900 border-amber-300" },
  standard: { text: "Indoor", cls: "bg-[#EAE4DA] text-slate-800 border-[#CFC6B8]" },
  drafty: { text: "Cold Door", cls: "bg-sky-100 text-sky-900 border-sky-300" },
};

export function TableInspector({ table, movedGuestIds, movedGuests }) {
  if (!table) return null;

  const zoneBadge = ZONE_LABELS[table.zone];
  const moveLookup = new Map((movedGuests || []).map((m) => [m.id, m]));

  return (
    <div className="rounded-2xl border border-[#D8D0C3] bg-[#FBF9F5] p-2.5 shadow-sm">
      <div className="flex items-center justify-between border-b border-[#E6DFD3] pb-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Table {table.id}</h3>
          <p className="text-[10px] font-medium text-slate-600">
            {table.guests.length}/8{table.wheelchairAccessible ? " · Wheelchair" : ""}
          </p>
        </div>
        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${zoneBadge.cls}`}>
          {zoneBadge.text}
        </span>
      </div>

      <div className="mt-2 space-y-1">
        {table.seatDetails.map((guest, idx) => {
          const wasMoved = movedGuestIds.has(guest.id);
          const moveInfo = moveLookup.get(guest.id);

          return (
            <div
              key={guest.id}
              className={`flex items-center justify-between rounded-lg border px-2 py-1 text-[11px] ${
                wasMoved
                  ? "border-emerald-300 bg-emerald-50/80"
                  : "border-[#E6DFD3] bg-[#F4EFE6]/70"
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1 font-semibold text-slate-900">
                  <span className="text-[10px] text-slate-400">#{idx + 1}</span>
                  <span className="truncate">{guest.name}</span>
                  {guest.needsWheelchair && (
                    <Accessibility className="h-3 w-3 shrink-0 text-[#1D4ED8]" />
                  )}
                  {guest.needsWarm && (
                    <Flame className="h-3 w-3 shrink-0 text-amber-600" />
                  )}
                </div>
                <div className="truncate text-[10px] text-slate-500">
                  {guest.family} · {guest.priorityLabel?.replace(/^Tier \d+ · /, "")}
                </div>
              </div>

              {moveInfo && (
                <span className="ml-1 inline-flex shrink-0 items-center gap-0.5 rounded bg-emerald-200/70 px-1 py-0.5 text-[9px] font-bold text-emerald-900">
                  {moveInfo.from} <ArrowRight className="h-2.5 w-2.5" /> {moveInfo.to}
                </span>
              )}
            </div>
          );
        })}

        {table.guests.length < table.capacity && (
          <div className="rounded-lg border border-dashed border-[#CFC6B8] py-1.5 text-center text-[11px] font-medium text-slate-500">
            {table.capacity - table.guests.length} open seat(s)
          </div>
        )}
      </div>
    </div>
  );
}
