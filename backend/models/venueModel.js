// Venue layout (50 tables x 8 seats = 400 seats) and realistic seeded winter wedding guests

export const SEATS_PER_TABLE = 8;
export const TOTAL_TABLES = 50;

// Wide-aisle tables accessible for wheelchairs (spread across Heated & Standard zones)
const WHEELCHAIR_TABLE_NUMS = new Set([1, 2, 5, 6, 13, 14, 17, 18, 25, 26]);

/**
 * Build the winter pandal floor blueprint (50 base tables x 8 = 400 seats, plus dynamic reserve tables T51+ if needed).
 * @param {number} heatedTableCount - How many front tables have radiant heaters (default 12 = 96 seats).
 * @param {number} totalTables - Total tables to provision (minimum 50).
 */
export function createTables(heatedTableCount = 12, totalTables = TOTAL_TABLES) {
  const clampedHeated = Math.max(1, Math.min(38, Number(heatedTableCount) || 12));
  const tableCount = Math.max(TOTAL_TABLES, Number(totalTables) || TOTAL_TABLES);
  const tables = [];

  for (let i = 1; i <= tableCount; i++) {
    const id = `T${String(i).padStart(2, "0")}`;
    let zone = "standard";
    if (i <= clampedHeated) zone = "heated";
    else if (i >= 39 && i <= 50) zone = "drafty";

    tables.push({
      id,
      number: i,
      row: Math.ceil(i / 10),
      col: ((i - 1) % 10) + 1,
      capacity: SEATS_PER_TABLE,
      zone, // "heated" | "standard" | "drafty"
      wheelchairAccessible: WHEELCHAIR_TABLE_NUMS.has(i),
      isReserveTable: i > TOTAL_TABLES,
      guests: [],
    });
  }
  return tables;
}

/**
 * Deterministic priority score so scarcity trade-offs are 100% explainable.
 * Tier 1 (90-100): Wheelchair / Elderly 70+
 * Tier 2 (75):     Host live-command warm override
 * Tier 3 (50):     Family with infants/young kids
 * Tier 4 (35):     Senior relatives (uncles/aunts 55-69)
 * Tier 5 (10):     Young adults / friends / colleagues
 */
export function computePriorityScore(guest) {
  let score = 10;
  if (guest.needsWheelchair && guest.ageGroup === "elderly") score = 100;
  else if (guest.needsWheelchair) score = 92;
  else if (guest.ageGroup === "elderly") score = 85;
  else if (guest.hostWarmOverride) score = 75;
  else if (guest.ageGroup === "infant_family") score = 50;
  else if (guest.ageGroup === "senior") score = 35;

  if (guest.needsWarm && score < 35) score = 35;
  return score;
}

export function getPriorityLabel(score) {
  if (score >= 85) return "Tier 1 · Elderly / Wheelchair";
  if (score >= 70) return "Tier 2 · Host VIP Priority";
  if (score >= 50) return "Tier 3 · Infant Family";
  if (score >= 30) return "Tier 4 · Senior Relative";
  return "Tier 5 · General Guest";
}

/**
 * Seed 392 realistic guests (leaving 8 reserve seats out of 400 for Late RSVP demos).
 */
export function createInitialVenueData() {
  const guests = [];
  let seq = 1;

  const addGuest = (props) => {
    const id = `G${String(seq++).padStart(3, "0")}`;
    const guest = {
      id,
      name: props.name,
      family: props.family || "General",
      ageGroup: props.ageGroup || "adult", // "elderly" | "senior" | "infant_family" | "adult"
      needsWheelchair: Boolean(props.needsWheelchair),
      needsWarm: Boolean(props.needsWarm),
      hostWarmOverride: Boolean(props.hostWarmOverride),
      side: props.side || "Bride",
    };
    guest.priorityScore = computePriorityScore(guest);
    guests.push(guest);
    return guest;
  };

  // Key named guests for live demo & natural-language commands
  const dadi = addGuest({ name: "Dadi (Kamla Devi)", family: "Bride Family", ageGroup: "elderly", needsWheelchair: true, needsWarm: true, side: "Bride" });
  const dadaji = addGuest({ name: "Dadaji (Mohan Lal)", family: "Bride Family", ageGroup: "elderly", needsWarm: true, side: "Bride" });
  const nanaji = addGuest({ name: "Nanaji (Harish Sharma)", family: "Sharma", ageGroup: "elderly", needsWheelchair: true, needsWarm: true, side: "Bride" });
  const naniji = addGuest({ name: "Naniji (Savitri Sharma)", family: "Sharma", ageGroup: "elderly", needsWarm: true, side: "Bride" });
  const rajesh = addGuest({ name: "Rajesh Uncle", family: "Verma", ageGroup: "senior", needsWarm: true, side: "Groom" });
  const suresh = addGuest({ name: "Suresh Uncle", family: "Verma", ageGroup: "senior", needsWarm: true, side: "Groom" });
  const mausaji = addGuest({ name: "Mausaji (Ramesh)", family: "Gupta", ageGroup: "senior", needsWarm: true, side: "Bride" });
  const buaji = addGuest({ name: "Buaji (Sunita)", family: "Bansal", ageGroup: "elderly", needsWarm: true, side: "Groom" });
  const kids = addGuest({ name: "Kids (Rohan & Ananya)", family: "Bride Family", ageGroup: "infant_family", needsWarm: true, side: "Bride" });

  // Named families so "Keep Sharma family together" works cleanly
  for (let i = 1; i <= 6; i++) {
    addGuest({ name: `Sharma Member ${i}`, family: "Sharma", ageGroup: i <= 2 ? "senior" : "adult", needsWarm: i <= 2, side: "Bride" });
  }
  for (let i = 1; i <= 6; i++) {
    addGuest({ name: `Verma Member ${i}`, family: "Verma", ageGroup: i <= 2 ? "senior" : "adult", needsWarm: i <= 2, side: "Groom" });
  }

  // Remaining guests up to 392 total
  const families = ["Gupta", "Mehta", "Joshi", "Patel", "Singh", "Agarwal", "Malhotra", "Tiwari", "College Friends", "Office Team"];
  while (guests.length < 392) {
    const idx = guests.length + 1;
    const family = families[idx % families.length];
    const isFriends = family === "College Friends" || family === "Office Team";

    let ageGroup = "adult";
    let needsWheelchair = false;
    let needsWarm = false;

    if (!isFriends) {
      if (idx % 17 === 0) {
        ageGroup = "elderly";
        needsWarm = true;
        if (idx % 34 === 0) needsWheelchair = true;
      } else if (idx % 8 === 0) {
        ageGroup = "senior";
        needsWarm = true;
      } else if (idx % 11 === 0) {
        ageGroup = "infant_family";
        needsWarm = true;
      }
    }

    addGuest({
      name: `${family.split(" ")[0]} Guest ${idx}`,
      family,
      ageGroup,
      needsWheelchair,
      needsWarm,
      side: idx % 2 === 0 ? "Bride" : "Groom",
    });
  }

  // Initial rules matching the prompt ("keep those two uncles at separate tables")
  const rules = [
    {
      id: "R1",
      type: "MUST_APART",
      guestAId: rajesh.id,
      guestBId: suresh.id,
      label: `Keep ${rajesh.name} and ${suresh.name} at separate tables`,
      source: "initial",
    },
    {
      id: "R2",
      type: "MUST_TOGETHER",
      family: "Sharma",
      label: "Keep Sharma family elders & members together",
      source: "initial",
    },
  ];

  // Suppress unused variable warnings while keeping clear references
  void dadi;
  void dadaji;
  void nanaji;
  void naniji;
  void mausaji;
  void buaji;
  void kids;

  return {
    config: {
      heatedTableCount: 12, // 12 x 8 = 96 heated seats out of 400
      totalSeats: TOTAL_TABLES * SEATS_PER_TABLE,
    },
    guests,
    rules,
    assignments: {}, // guestId -> tableId
    version: 1,
    history: [],
  };
}
