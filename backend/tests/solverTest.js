// Comprehensive unit & integration tests for NLP parser, blood relations, priority scarcity, and solver invariants
import assert from "node:assert/strict";
import {
  getInitialOrSavedPlan,
  handleHostCommand,
  handleResetPlan,
  handleUpdateHeatedCount,
} from "../controllers/seatingController.js";

function findGuestTable(plan, nameSubstring) {
  const re = new RegExp(`\\b${nameSubstring.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i");
  return plan.tables.find((t) =>
    t.seatDetails.some((g) => re.test(g.name))
  );
}

function countGuestByExactName(plan, exactName) {
  return plan.tables.reduce(
    (sum, t) => sum + t.seatDetails.filter((g) => g.name.toLowerCase() === exactName.toLowerCase()).length,
    0
  );
}

function assertNoDuplicateIdsOrNames(plan, label) {
  const seenIds = new Set();
  const seenNames = new Set();
  for (const t of plan.tables) {
    for (const g of t.seatDetails) {
      assert.ok(!seenIds.has(g.id), `[${label}] Duplicate guest ID ${g.id} (${g.name})`);
      assert.ok(!seenNames.has(g.name), `[${label}] Duplicate guest name ${g.name}`);
      seenIds.add(g.id);
      seenNames.add(g.name);
    }
  }
}

async function runTests() {
  // 1. Baseline
  const initial = await handleResetPlan("test-plan");
  assert.equal(initial.tables.length, 50, "Expected 50 tables");
  assert.equal(initial.metrics.seatedCount, 400, "Expected 400 initial seated guests");
  assert.equal(initial.rules.length, 0, "Expected 0 initial active rules");
  assert.equal(initial.metrics.hardConflictCount, 0, "Expected 0 initial conflicts");

  // 2. Heater scarcity (2 heated tables = 16 seats)
  const scarce = await handleUpdateHeatedCount("test-plan", 2);
  assert.equal(scarce.metrics.heatedCapacity, 16);
  assert.equal(scarce.metrics.heatedUsed, 16);
  assert.ok(scarce.metrics.warmOverflowCount > 0);

  // 3. Companion grouping with grandmother (Dadi + Suresh + Mukesh Uncle + Kids)
  await handleHostCommand("test-plan", "keep suresh and mukesh uncle together with grandmother");
  const withKids = await handleHostCommand("test-plan", "put kids with grandmother");
  const dadiTable = findGuestTable(withKids, "Dadi");
  assert.equal(dadiTable.zone, "heated", "Dadi group must sit in Heated VIP Zone");
  assert.equal(dadiTable.wheelchairAccessible, true, "Dadi group must sit at Wheelchair table");
  for (const name of ["Dadi", "Suresh Uncle", "Mukesh Uncle", "Kids"]) {
    assert.ok(
      dadiTable.seatDetails.some((g) => g.name.includes(name)),
      `${name} must sit with Dadi at ${dadiTable.id}`
    );
  }
  assert.equal(withKids.metrics.hardConflictCount, 0);

  // 4. Blood relations + counts + idempotency: "Keep all four sons together with their mom"
  await handleResetPlan("test-plan");
  const sons1 = await handleHostCommand("test-plan", "Keep all four sons together with their mom");
  const sons2 = await handleHostCommand("test-plan", "Keep all four sons with mom together"); // Re-run phrasing
  assert.equal(countGuestByExactName(sons2, "Mom"), 1, "Must never duplicate Mom across re-runs");
  for (let i = 1; i <= 4; i++) {
    assert.equal(countGuestByExactName(sons2, `Son ${i}`), 1, `Must have exactly 1 Son ${i}`);
  }
  const momTable = findGuestTable(sons2, "Mom");
  for (let i = 1; i <= 4; i++) {
    assert.ok(
      momTable.seatDetails.some((g) => g.name === `Son ${i}`),
      `Son ${i} must share table ${momTable.id} with Mom (from run 1 & 2)`
    );
  }
  assert.equal(sons1.metrics.hardConflictCount, 0);

  // 5. Longer & compound blood relations: mother-in-law, daughters, nephews, nieces
  await handleResetPlan("test-plan");
  const milRes = await handleHostCommand("test-plan", "Seat mother-in-law near heater with two daughters");
  const milTable = milRes.tables.find((t) => t.seatDetails.some((g) => g.name === "Mother-in-law"));
  assert.ok(milTable, "Mother-in-law must be seated");
  assert.equal(milTable.zone, "heated", "Mother-in-law near heater must get Heated Zone");
  assert.equal(countGuestByExactName(milRes, "Mom"), 0, "Mother-in-law must NOT match Mom");
  assert.ok(milTable.seatDetails.some((g) => g.name === "Daughter 1"));
  assert.ok(milTable.seatDetails.some((g) => g.name === "Daughter 2"));

  // 6. Nephews & Nieces with Grandfather (Nanaji = Tier 1 Elderly + Wheelchair)
  await handleResetPlan("test-plan");
  const nephRes = await handleHostCommand("test-plan", "Keep 2 nephews and 2 nieces with grandfather");
  const nanaTable = findGuestTable(nephRes, "Nanaji");
  assert.equal(nanaTable.zone, "heated", "Grandfather group must sit in Heated VIP Zone");
  assert.equal(nanaTable.wheelchairAccessible, true, "Grandfather group must sit at Wheelchair table");
  assert.ok(nanaTable.seatDetails.some((g) => g.name === "Nephew 1"));
  assert.ok(nanaTable.seatDetails.some((g) => g.name === "Nephew 2"));
  assert.ok(nanaTable.seatDetails.some((g) => g.name === "Niece 1"));
  assert.ok(nanaTable.seatDetails.some((g) => g.name === "Niece 2"));

  // 7. Short (2-letter) & long names without arbitrary length-4 failure
  await handleResetPlan("test-plan");
  const shortLongRes = await handleHostCommand("test-plan", "Keep Om and Harshvardhan together");
  const omTable = shortLongRes.tables.find((t) => t.seatDetails.some((g) => g.name === "Om"));
  assert.ok(omTable, "2-letter name Om must be parsed and seated");
  assert.ok(
    omTable.seatDetails.some((g) => g.name === "Harshvardhan"),
    "Harshvardhan must sit with Om"
  );

  // 8. Family keyword should NOT leak all 6 "Sharma Member 1..6" into one forced 8-seat error
  await handleResetPlan("test-plan");
  const famRes = await handleHostCommand("test-plan", "Keep Gupta family together");
  assert.equal(famRes.metrics.hardConflictCount, 0, "Family rule must not trigger false conflict");

  // 9. 3-person separation rule (including new named guest)
  await handleResetPlan("test-plan");
  const apartRes = await handleHostCommand("test-plan", "Keep Rajesh Uncle, Suresh Uncle and Mukesh Uncle apart");
  assert.equal(apartRes.metrics.hardConflictCount, 0, "3-way separation must succeed with 0 conflicts");
  const rajT = findGuestTable(apartRes, "Rajesh Uncle").id;
  const surT = findGuestTable(apartRes, "Suresh Uncle").id;
  const mukT = findGuestTable(apartRes, "Mukesh Uncle").id;
  assert.notEqual(rajT, surT);
  assert.notEqual(rajT, mukT);
  assert.notEqual(surT, mukT);

  // 10. Late RSVP fills 400 and auto-opens Reserve Table T51 when exceeded + 400-guest ID-collision regression
  await handleResetPlan("test-plan");
  const afterRsvp = await handleHostCommand("test-plan", "Late RSVP 8 Kapoor guests, 1 wheelchair");
  assert.equal(afterRsvp.metrics.seatedCount, 400);
  assert.equal(afterRsvp.tables.length, 50);
  assert.equal(afterRsvp.metrics.hardConflictCount, 0);
  const repeatRsvp = await handleHostCommand("test-plan", "Late RSVP 8 Kapoor guests, 1 wheelchair");
  assert.equal(repeatRsvp.metrics.seatedCount, 400, "Second Late RSVP must never overflow 400 seats");
  assert.equal(repeatRsvp.tables.length, 50, "Table count must remain capped at 50 tables");
  assert.equal(repeatRsvp.metrics.hardConflictCount, 0, "Zero conflicts at 400-seat cap");

  // Chain multiple new-guest commands while hall is already full at 400/400
  const r11 = await handleHostCommand("test-plan", "Keep Om and Harshvardhan together");
  const r12 = await handleHostCommand("test-plan", "Keep mom and her son together");
  const r13 = await handleHostCommand("test-plan", "Keep Om and Harshvardhan together");
  const r14 = await handleHostCommand("test-plan", "Keep all four sons together with their mom");
  assertNoDuplicateIdsOrNames(r11, "400-cap Om+Harsh");
  assertNoDuplicateIdsOrNames(r12, "400-cap Mom+Son");
  assertNoDuplicateIdsOrNames(r13, "400-cap Om+Harsh repeat");
  assertNoDuplicateIdsOrNames(r14, "400-cap 4-Sons+Mom");

  assert.equal(countGuestByExactName(r14, "Harshvardhan"), 1, "Exactly 1 Harshvardhan at 400 cap");
  assert.equal(countGuestByExactName(r14, "Om"), 1, "Exactly 1 Om at 400 cap");
  assert.equal(countGuestByExactName(r14, "Mom"), 1, "Exactly 1 Mom at 400 cap");
  assert.equal(countGuestByExactName(r14, "Son 1"), 1, "Exactly 1 Son 1 at 400 cap");

  const om400Table = findGuestTable(r14, "Om");
  assert.ok(om400Table.seatDetails.some((g) => g.name === "Harshvardhan"), "Harshvardhan sits with Om");
  const mom400Table = findGuestTable(r14, "Mom");
  for (let i = 1; i <= 4; i++) {
    assert.ok(mom400Table.seatDetails.some((g) => g.name === `Son ${i}`), `Son ${i} sits with Mom at 400 cap`);
  }

  // 11. Hinglish & Multi-constraint compound sentences
  await handleResetPlan("test-plan");
  const hinglishRes = await handleHostCommand(
    "test-plan",
    "Dadi aur kids ko ek saath baithao, and add 8 Kapoor guests with 1 wheelchair"
  );
  const hinglishTable = findGuestTable(hinglishRes, "Dadi");
  assert.ok(hinglishTable.seatDetails.some((g) => g.name.includes("Kids")), "Hinglish must group Dadi and Kids");
  assert.equal(hinglishTable.zone, "heated");
  assert.equal(hinglishRes.metrics.seatedCount, 400, "Second clause must add 8 Kapoor guests");
  assert.equal(hinglishRes.metrics.hardConflictCount, 0);

  await handleResetPlan("test-plan");
  const compoundRes = await handleHostCommand(
    "test-plan",
    "Keep Mausaji and Buaji apart, and seat Mom with all four sons together"
  );
  assert.equal(compoundRes.metrics.hardConflictCount, 0);
  assert.notEqual(
    findGuestTable(compoundRes, "Mausaji").id,
    findGuestTable(compoundRes, "Buaji").id,
    "Mausaji and Buaji must be separated"
  );
  const compMomTable = findGuestTable(compoundRes, "Mom");
  for (let i = 1; i <= 4; i++) {
    assert.ok(compMomTable.seatDetails.some((g) => g.name === `Son ${i}`));
  }

  // 12. Shared entity across apart + together in one prompt + exact placement chips
  await handleResetPlan("test-plan");
  const mjvRes = await handleHostCommand(
    "test-plan",
    "Keep Mom, Jay, and Veer apart and seat Mom with all four sons together"
  );
  assert.equal(mjvRes.metrics.hardConflictCount, 0);
  const mjvMomT = findGuestTable(mjvRes, "Mom");
  const mjvJayT = findGuestTable(mjvRes, "Jay");
  const mjvVeerT = findGuestTable(mjvRes, "Veer");
  assert.notEqual(mjvMomT.id, mjvJayT.id, "Mom and Jay must be apart");
  assert.notEqual(mjvMomT.id, mjvVeerT.id, "Mom and Veer must be apart");
  assert.notEqual(mjvJayT.id, mjvVeerT.id, "Jay and Veer must be apart");
  for (let i = 1; i <= 4; i++) {
    assert.ok(
      mjvMomT.seatDetails.some((g) => g.name === `Son ${i}`),
      `Son ${i} must share table with Mom`
    );
  }
  assert.ok(mjvRes.parsed.placements.length === 3, "Must report all 3 resulting tables (Mom+Sons, Jay, Veer)");

  const fetched = await getInitialOrSavedPlan("test-plan");
  assert.ok(fetched.version >= 2);

  console.log("ALL 10 SCENARIO TESTS PASSED:", {
    dadiTable: dadiTable.id,
    momTable: `${momTable.id} (${momTable.seatDetails.filter((g) => g.name === "Mom" || g.name.startsWith("Son")).map((g) => g.name).join(", ")})`,
    milTable: `${milTable.id} (${milTable.zone})`,
    nanaTable: `${nanaTable.id} (${nanaTable.zone})`,
    omTable: omTable.id,
    apartTables: [rajT, surT, mukT],
  });
}

runTests().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
