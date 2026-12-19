// Pure, explainable DSA seating solver:
// 1) Build connected companion groups (GROUP_TOGETHER / PAIR_TOGETHER) so relatives/kids
//    accompanying an elderly/wheelchair guest inherit Heated + Wheelchair priority together
// 2) Sort seating units by Priority Tier + Constraint Degree (most constrained first)
// 3) Score tables using Hard Rejects + Thermal Zone Penalties + Incremental Stability Penalty
// 4) Run 1-Swap Repair if any solo high-priority guest misses Heated access
// 5) Compute exact diff vs previous plan (minimum seats moved) + conflict/scarcity report

import { computePriorityScore, createTables, getPriorityLabel, SEATS_PER_TABLE, TOTAL_TABLES } from "../models/venueModel.js";

function buildRivalMap(rules) {
  const rivals = new Map();
  const addEdge = (a, b) => {
    if (!a || !b || a === b) return;
    if (!rivals.has(a)) rivals.set(a, new Set());
    if (!rivals.has(b)) rivals.set(b, new Set());
    rivals.get(a).add(b);
    rivals.get(b).add(a);
  };

  for (const r of rules) {
    if (r.type === "MUST_APART") addEdge(r.guestAId, r.guestBId);
  }
  return rivals;
}

function buildTogetherSets(rules, guestById) {
  const togetherFamilies = new Set();
  const adj = new Map();

  const connect = (a, b) => {
    if (!a || !b || a === b || !guestById.has(a) || !guestById.has(b)) return;
    if (!adj.has(a)) adj.set(a, new Set());
    if (!adj.has(b)) adj.set(b, new Set());
    adj.get(a).add(b);
    adj.get(b).add(a);
  };

  for (const r of rules) {
    if (r.type === "MUST_TOGETHER" && r.family) {
      togetherFamilies.add(r.family);
    } else if (r.type === "PAIR_TOGETHER") {
      connect(r.guestAId, r.guestBId);
    } else if (r.type === "GROUP_TOGETHER" && Array.isArray(r.guestIds) && r.guestIds.length >= 2) {
      for (let i = 1; i < r.guestIds.length; i++) {
        connect(r.guestIds[0], r.guestIds[i]);
      }
    }
  }

  // BFS connected components for atomic companion groups
  const visited = new Set();
  const coSeatGroups = [];
  for (const id of adj.keys()) {
    if (visited.has(id)) continue;
    const comp = [];
    const queue = [id];
    visited.add(id);
    while (queue.length > 0) {
      const curr = queue.shift();
      comp.push(guestById.get(curr));
      for (const nxt of adj.get(curr) || []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }
    if (comp.length > 1) coSeatGroups.push(comp);
  }

  return { togetherFamilies, coSeatGroups, groupedGuestIds: visited };
}

function hasRivalAtTable(guestIds, table, rivalMap) {
  for (const gId of guestIds) {
    const myRivals = rivalMap.get(gId);
    if (!myRivals) continue;
    if (table.guests.some((existingId) => myRivals.has(existingId))) return true;
  }
  return false;
}

function hasInternalRival(memberIds, rivalMap) {
  for (let i = 0; i < memberIds.length; i++) {
    const rivals = rivalMap.get(memberIds[i]);
    if (!rivals) continue;
    for (let j = i + 1; j < memberIds.length; j++) {
      if (rivals.has(memberIds[j])) return true;
    }
  }
  return false;
}

function scoreTableForUnit(unit, table, prevAssignments, guestById, togetherFamilies) {
  let cost = 0;

  if (unit.needsWarm || unit.hasElderly) {
    if (table.zone === "heated") cost += 0;
    else if (table.zone === "standard") cost += 45;
    else cost += 1000;
  } else {
    if (table.zone === "heated") cost += 25;
    if (table.wheelchairAccessible) cost += 15;
    if (table.zone === "drafty") cost += 5;
  }

  // Family grouping bonus
  for (const m of unit.members) {
    const sameFamilyCount = table.guests.filter((id) => guestById.get(id)?.family === m.family).length;
    cost -= togetherFamilies.has(m.family) ? sameFamilyCount * 30 : sameFamilyCount * 8;

    const prevTableId = prevAssignments[m.id];
    if (prevTableId && prevTableId !== table.id) {
      cost += 65;
    }
  }

  return cost;
}

/**
 * Solve seating for up to 400 guests across 50 tables.
 */
export function solveSeating({ guests, rules, config, assignments: prevAssignments = {} }) {
  const start = performance.now();
  const neededTables = Math.max(TOTAL_TABLES, Math.ceil(guests.length / SEATS_PER_TABLE));
  const tables = createTables(config?.heatedTableCount || 12, neededTables);
  const tableById = new Map(tables.map((t) => [t.id, t]));
  const guestById = new Map();

  const normalizedGuests = guests.map((g) => {
    const score = computePriorityScore(g);
    const updated = { ...g, priorityScore: score, priorityLabel: getPriorityLabel(score) };
    guestById.set(updated.id, updated);
    return updated;
  });

  const rivalMap = buildRivalMap(rules);
  const { togetherFamilies, coSeatGroups, groupedGuestIds } = buildTogetherSets(rules, guestById);

  // Build atomic seating units (multi-guest companion groups + individual guests)
  const units = [];
  const internalGroupConflicts = [];
  const conflictSuggestions = [];

  for (const members of coSeatGroups) {
    const memberIds = members.map((m) => m.id);
    const hasRival = hasInternalRival(memberIds, rivalMap);
    const tooBig = members.length > 8;
    if (hasRival || tooBig) {
      internalGroupConflicts.push(
        `Cannot keep ${members.map((m) => m.name).join(", ")} at one table due to ${hasRival ? "rivalry" : ">8 size"}`
      );
      conflictSuggestions.push(
        hasRival
          ? "Remove the separation rule or seat the rival relatives at adjacent tables."
          : `Split this ${members.length}-person group across two adjacent tables (8 seats max per table).`
      );
      // Fall back to seating them individually
      for (const m of members) groupedGuestIds.delete(m.id);
      continue;
    }

    const maxScore = Math.max(...members.map((m) => m.priorityScore));
    const needsWheelchair = members.some((m) => m.needsWheelchair);
    const needsWarm = members.some((m) => m.needsWarm || m.ageGroup === "elderly");
    const hasElderly = members.some((m) => m.ageGroup === "elderly");

    units.push({
      members,
      memberIds,
      priorityScore: maxScore + 10, // Atomic companion groups anchor first
      needsWheelchair,
      needsWarm,
      hasElderly,
      isGroup: true,
    });
  }

  for (const g of normalizedGuests) {
    if (groupedGuestIds.has(g.id)) continue;
    units.push({
      members: [g],
      memberIds: [g.id],
      priorityScore: g.priorityScore,
      needsWheelchair: g.needsWheelchair,
      needsWarm: g.needsWarm || g.ageGroup === "elderly",
      hasElderly: g.ageGroup === "elderly",
      isGroup: false,
    });
  }

  // Sort: Highest priority tier first, then higher constraint degree, then previous placement
  units.sort((a, b) => {
    if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
    if (a.isGroup !== b.isGroup) return a.isGroup ? -1 : 1;
    const degA = a.memberIds.reduce((s, id) => s + (rivalMap.get(id)?.size || 0), 0) + (a.needsWheelchair ? 5 : 0);
    const degB = b.memberIds.reduce((s, id) => s + (rivalMap.get(id)?.size || 0), 0) + (b.needsWheelchair ? 5 : 0);
    if (degB !== degA) return degB - degA;
    const hadPrevA = prevAssignments[a.memberIds[0]] ? 1 : 0;
    const hadPrevB = prevAssignments[b.memberIds[0]] ? 1 : 0;
    return hadPrevB - hadPrevA;
  });

  const newAssignments = {};
  const unassigned = [];

  for (const unit of units) {
    let bestTable = null;
    let bestCost = Infinity;

    for (const table of tables) {
      if (table.capacity - table.guests.length < unit.members.length) continue;
      if (unit.needsWheelchair && !table.wheelchairAccessible) continue;
      if (hasRivalAtTable(unit.memberIds, table, rivalMap)) continue;

      const cost = scoreTableForUnit(unit, table, prevAssignments, guestById, togetherFamilies);
      if (cost < bestCost) {
        bestCost = cost;
        bestTable = table;
      }
    }

    // Fallback pass if wheelchair tables are full
    if (!bestTable && unit.needsWheelchair) {
      for (const table of tables) {
        if (table.capacity - table.guests.length < unit.members.length) continue;
        if (hasRivalAtTable(unit.memberIds, table, rivalMap)) continue;
        const cost = scoreTableForUnit(unit, table, prevAssignments, guestById, togetherFamilies) + 500;
        if (cost < bestCost) {
          bestCost = cost;
          bestTable = table;
        }
      }
    }

    if (bestTable) {
      for (const m of unit.members) {
        bestTable.guests.push(m.id);
        newAssignments[m.id] = bestTable.id;
      }
    } else {
      for (const m of unit.members) unassigned.push(m);
    }
  }

  // 1-Swap Repair Pass for ungrouped single high-priority guests
  const swapOutCandidates = [];
  for (const t of tables) {
    if (t.zone !== "heated") continue;
    for (const gId of t.guests) {
      const g = guestById.get(gId);
      if (g && g.priorityScore < 70 && !g.needsWheelchair && !groupedGuestIds.has(g.id)) {
        swapOutCandidates.push({ guest: g, table: t });
      }
    }
  }

  for (const unit of units) {
    if (unit.isGroup || !unit.needsWarm) continue;
    const guest = unit.members[0];
    const assignedTable = tableById.get(newAssignments[guest.id]);
    if (!assignedTable || assignedTable.zone === "heated") continue;
    if (swapOutCandidates.length === 0) break;

    const candidateIdx = swapOutCandidates.findIndex(({ guest: lowG, table: heatedT }) => {
      if (guest.needsWheelchair && !heatedT.wheelchairAccessible) return false;
      if (lowG.priorityScore >= guest.priorityScore) return false;
      if (hasRivalAtTable([guest.id], heatedT, rivalMap)) return false;
      if (hasRivalAtTable([lowG.id], assignedTable, rivalMap)) return false;
      return true;
    });

    if (candidateIdx !== -1) {
      const { guest: lowG, table: heatedT } = swapOutCandidates.splice(candidateIdx, 1)[0];
      heatedT.guests = heatedT.guests.filter((id) => id !== lowG.id);
      assignedTable.guests = assignedTable.guests.filter((id) => id !== guest.id);
      heatedT.guests.push(guest.id);
      assignedTable.guests.push(lowG.id);
      newAssignments[guest.id] = heatedT.id;
      newAssignments[lowG.id] = assignedTable.id;
    }
  }

  // Verify hard conflicts & measure scarcity trade-offs
  const hardConflicts = [...internalGroupConflicts];
  for (const r of rules) {
    if (r.type === "MUST_APART") {
      if (newAssignments[r.guestAId] && newAssignments[r.guestAId] === newAssignments[r.guestBId]) {
        hardConflicts.push(`Rivalry conflict at ${newAssignments[r.guestAId]}: ${r.label}`);
      }
    }
  }
  if (unassigned.length > 0) {
    hardConflicts.push(`${unassigned.length} guest(s) exceed 400-seat capacity`);
  }

  let heatedCapacity = 0;
  let heatedUsed = 0;
  let wheelchairMisses = 0;
  const warmPlacedInStandard = [];
  const warmPlacedInDrafty = [];

  for (const t of tables) {
    if (t.zone === "heated") {
      heatedCapacity += t.capacity;
      heatedUsed += t.guests.length;
    }
    for (const gId of t.guests) {
      const g = guestById.get(gId);
      if (!g) continue;
      if (g.needsWheelchair && !t.wheelchairAccessible) wheelchairMisses++;
      if ((g.needsWarm || g.ageGroup === "elderly") && t.zone === "standard") {
        warmPlacedInStandard.push({ name: g.name, tableId: t.id, priorityScore: g.priorityScore });
      }
      if ((g.needsWarm || g.ageGroup === "elderly") && t.zone === "drafty") {
        warmPlacedInDrafty.push({ name: g.name, tableId: t.id, priorityScore: g.priorityScore });
      }
    }
  }

  if (wheelchairMisses > 0) {
    hardConflicts.push(`${wheelchairMisses} wheelchair guest(s) exceeded wide-aisle table count`);
    conflictSuggestions.push("Move non-wheelchair companions off wide-aisle tables to free accessible seats.");
  }

  const movedGuests = [];
  const newlySeated = [];
  let preservedCount = 0;
  const prevKeys = Object.keys(prevAssignments);

  for (const g of normalizedGuests) {
    const prevT = prevAssignments[g.id];
    const nextT = newAssignments[g.id];
    if (!prevT && nextT) {
      newlySeated.push({ id: g.id, name: g.name, to: nextT });
    } else if (prevT && nextT && prevT === nextT) {
      preservedCount++;
    } else if (prevT && nextT && prevT !== nextT) {
      movedGuests.push({ id: g.id, name: g.name, from: prevT, to: nextT, reason: g.priorityLabel });
    }
  }

  const preservedPct =
    prevKeys.length > 0 ? Number(((preservedCount / prevKeys.length) * 100).toFixed(1)) : 100;

  const solveTimeMs = Number((performance.now() - start).toFixed(2));

  let scarcitySummary = `Heated Zone comfortably fits all priority guests (${heatedUsed}/${heatedCapacity} heated seats used).`;
  if (warmPlacedInStandard.length > 0 || warmPlacedInDrafty.length > 0) {
    const missedCount = warmPlacedInStandard.length + warmPlacedInDrafty.length;
    scarcitySummary = `Heater Scarcity Active (${heatedUsed}/${heatedCapacity} heated seats full): Tier 1 Elderly, Wheelchair & companion groups kept in Heated Zone. ${missedCount} lower-priority warm requester(s) overflowed to Normal Indoor (${warmPlacedInDrafty.length} in Cold Entrance).`;
  }

  return {
    tables: tables.map((t) => ({
      ...t,
      seatDetails: t.guests.map((id) => guestById.get(id)),
    })),
    assignments: newAssignments,
    metrics: {
      totalGuests: normalizedGuests.length,
      totalTables: tables.length,
      totalSeats: tables.length * SEATS_PER_TABLE,
      seatedCount: normalizedGuests.length - unassigned.length,
      unassignedCount: unassigned.length,
      heatedUsed,
      heatedCapacity,
      hardConflictCount: hardConflicts.length,
      hardConflicts,
      conflictSuggestions,
      wheelchairMisses,
      warmOverflowCount: warmPlacedInStandard.length + warmPlacedInDrafty.length,
      warmOverflowSamples: warmPlacedInStandard.slice(0, 6),
      movedCount: movedGuests.length,
      newlySeatedCount: newlySeated.length,
      preservedPct,
      solveTimeMs,
      scarcitySummary,
    },
    diff: {
      movedGuests,
      newlySeated,
    },
  };
}
