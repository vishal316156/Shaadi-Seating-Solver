// Frontend Model: merged Indoor Hall + Cold Entrance styling and demo triggers

export const INDOOR_SECTION = {
  title: "Indoor Hall (Heated VIP First → Elderly & Wheelchair → Normal)",
  sectionClass: "border-[#D5CEC2] bg-gradient-to-br from-[#F8F5EE] to-[#EDE8DF]",
};

export const DRAFTY_SECTION = {
  title: "Cold Entrance Zone",
  sectionClass: "border-[#B2CAE0] bg-gradient-to-br from-[#E5EEF6] to-[#D8E6F3]",
  badgeClass: "bg-sky-200/70 text-sky-950 border-sky-300",
};

export const DEMO_PROMPTS = [
  {
    label: "Keep Mausaji and Buaji apart, and seat Mom with all four sons together",
    command: "Keep Mausaji and Buaji apart, and seat Mom with all four sons together",
  },
  {
    label: "Seat Suresh and Mukesh Uncle with grandmother near a heated wheelchair table",
    command: "Seat Suresh and Mukesh Uncle with grandmother near a heated wheelchair table",
  },
  {
    label: "Dadi aur kids ko ek saath baithao, and add 8 Kapoor guests with 1 wheelchair",
    command: "Dadi aur kids ko ek saath baithao, and add 8 Kapoor guests with 1 wheelchair",
  },
];

function csvCell(val) {
  const s = String(val ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildSeatingCsv(plan) {
  if (!plan?.tables) return "";
  const rows = [["Table", "Zone", "Wheelchair_Aisle", "Seat_No", "Guest_Name", "Family", "Priority_Tier"]];
  for (const t of plan.tables) {
    t.seatDetails.forEach((g, idx) => {
      rows.push([
        t.id,
        t.zone,
        t.wheelchairAccessible ? "Yes" : "No",
        idx + 1,
        g.name,
        g.family,
        g.priorityLabel,
      ]);
    });
  }
  return rows.map((r) => r.map(csvCell).join(",")).join("\n");
}
