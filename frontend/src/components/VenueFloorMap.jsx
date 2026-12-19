import { Accessibility, Flame, Wind } from "lucide-react";
import { DRAFTY_SECTION, INDOOR_SECTION } from "../models/seatingModel";

const SEAT_ANGLES = Array.from({ length: 8 }, (_, idx) => (idx * 2 * Math.PI) / 8 - Math.PI / 2);

function RoundTableGraphic({ table }) {
  const isHeated = table.zone === "heated";
  const isDrafty = table.zone === "drafty";
  const centerFill = isHeated ? "#FDE8C4" : isDrafty ? "#DCEBF7" : "#EFECE6";
  const centerStroke = isHeated ? "#C27803" : isDrafty ? "#0369A1" : "#78716C";

  return (
    <svg viewBox="0 0 80 80" className="mx-auto h-15 w-15 select-none" aria-hidden="true">
      {SEAT_ANGLES.map((angle, idx) => {
        const cx = 40 + 29 * Math.cos(angle);
        const cy = 40 + 29 * Math.sin(angle);
        const guest = table.seatDetails[idx];

        let fill = "#FFFFFF";
        let stroke = "#94A3B8";
        if (guest) {
          if (guest.priorityScore >= 70) {
            fill = "#1D4ED8";
            stroke = "#1E3A8A";
          } else if (guest.priorityScore >= 35) {
            fill = "#D97706";
            stroke = "#92400E";
          } else {
            fill = "#475569";
            stroke = "#1E293B";
          }
        }

        return (
          <circle
            key={idx}
            cx={cx}
            cy={cy}
            r="5.3"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.3"
          />
        );
      })}

      <circle
        cx="40"
        cy="40"
        r="18"
        fill={centerFill}
        stroke={centerStroke}
        strokeWidth="1.6"
      />
      <text
        x="40"
        y="39"
        textAnchor="middle"
        className="fill-slate-900 text-[10px] font-bold"
      >
        {table.id}
      </text>
      <text
        x="40"
        y="49"
        textAnchor="middle"
        className="fill-slate-600 text-[8px] font-semibold"
      >
        {table.guests.length}/8
      </text>
    </svg>
  );
}

function TableTile({ table, isSelected, isMoved, isMatch, dimmed, onSelect }) {
  const isHeated = table.zone === "heated";
  const isDrafty = table.zone === "drafty";
  const hasElderly = table.seatDetails.some((g) => g.ageGroup === "elderly" || g.needsWheelchair);

  const cardStyle = isHeated
    ? "border-[#DFB975] bg-gradient-to-b from-[#FFF8EA] to-[#FCEFD5] hover:border-[#C27803]"
    : isDrafty
      ? "border-[#BCD1E4] bg-[#F7FAFD]/90 hover:border-sky-600"
      : hasElderly || table.wheelchairAccessible
        ? "border-[#B8C7E0] bg-[#F6F8FC] hover:border-[#2E4D8D]"
        : "border-[#DCD5C9] bg-[#FBF9F5]/90 hover:border-[#2E4D8D]";

  return (
    <button
      type="button"
      onClick={() => onSelect(table.id)}
      className={`relative cursor-pointer rounded-xl border p-1.5 transition-all duration-150 hover:shadow-md ${cardStyle} ${
        isSelected ? "ring-2 ring-[#2E4D8D] shadow-md" : ""
      } ${isMoved ? "ring-2 ring-emerald-600" : ""} ${
        isMatch ? "ring-2 ring-blue-600" : ""
      } ${dimmed ? "opacity-25" : ""}`}
    >
      <RoundTableGraphic table={table} />

      <div className="mt-0.5 flex items-center justify-center gap-1 text-[10px] font-semibold text-slate-600">
        {isHeated && <Flame className="h-3 w-3 text-amber-600" title="Heated Table" />}
        {table.wheelchairAccessible && (
          <Accessibility className="h-3 w-3 text-[#1D4ED8]" title="Wheelchair Aisle" />
        )}
        {isMoved ? (
          <span className="text-emerald-700">Moved</span>
        ) : (
          <span>{isHeated ? "Heated" : table.wheelchairAccessible ? "Aisle" : "8 seats"}</span>
        )}
      </div>
    </button>
  );
}

export function VenueFloorMap({
  tables,
  selectedTableId,
  onSelectTable,
  movedTableIds,
  matchingTableIds,
  searchQuery,
}) {
  if (!tables) return null;

  const hasSearch = searchQuery.trim().length > 0;

  // Merge Heated + Normal Indoor: Heated first -> Elderly/Wheelchair indoor -> Remaining Indoor
  const indoorTables = tables
    .filter((t) => t.zone !== "drafty")
    .sort((a, b) => {
      const rank = (t) => {
        if (t.zone === "heated") return 0;
        const hasElderly = t.seatDetails.some((g) => g.ageGroup === "elderly" || g.needsWheelchair);
        if (hasElderly || t.wheelchairAccessible) return 1;
        return 2;
      };
      const rA = rank(a);
      const rB = rank(b);
      if (rA !== rB) return rA - rB;
      return a.number - b.number;
    });

  const draftyTables = tables.filter((t) => t.zone === "drafty");
  const heatedCount = indoorTables.filter((t) => t.zone === "heated").length;
  const normalCount = indoorTables.length - heatedCount;
  const indoorSeats = indoorTables.length * 8;

  return (
    <div className="space-y-4">
      {/* Unified Indoor Hall */}
      <section className={`rounded-2xl border p-3.5 shadow-sm ${INDOOR_SECTION.sectionClass}`}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-amber-600" />
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-800">
              {INDOOR_SECTION.title}
            </h2>
          </div>

          <div className="flex items-center gap-2 text-xs font-bold">
            <span className="rounded-full border border-amber-300 bg-amber-100/80 px-2.5 py-0.5 text-amber-950">
              {heatedCount} Heated + {normalCount} Normal = {indoorTables.length} Tables ({indoorSeats} seats)
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 md:grid-cols-8 xl:grid-cols-9">
          {indoorTables.map((table) => (
            <TableTile
              key={table.id}
              table={table}
              isSelected={table.id === selectedTableId}
              isMoved={movedTableIds.has(table.id)}
              isMatch={matchingTableIds.has(table.id)}
              dimmed={hasSearch && !matchingTableIds.has(table.id)}
              onSelect={onSelectTable}
            />
          ))}
        </div>
      </section>

      {/* Cold Entrance Zone */}
      <section className={`rounded-2xl border p-3.5 shadow-sm ${DRAFTY_SECTION.sectionClass}`}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wind className="h-4 w-4 text-sky-700" />
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-800">
              {DRAFTY_SECTION.title}
            </h2>
          </div>

          <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${DRAFTY_SECTION.badgeClass}`}>
            {draftyTables.length} Tables · {draftyTables.reduce((s, t) => s + t.guests.length, 0)}/
            {draftyTables.length * 8}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 md:grid-cols-8 xl:grid-cols-9">
          {draftyTables.map((table) => (
            <TableTile
              key={table.id}
              table={table}
              isSelected={table.id === selectedTableId}
              isMoved={movedTableIds.has(table.id)}
              isMatch={matchingTableIds.has(table.id)}
              dimmed={hasSearch && !matchingTableIds.has(table.id)}
              onSelect={onSelectTable}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
