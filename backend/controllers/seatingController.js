// MVC Controller: orchestrates validation -> command parsing -> DSA solver -> DynamoDB/memory persistence
import { getPlan, savePlan } from "../models/planModel.js";
import { computePriorityScore, createInitialVenueData, SEATS_PER_TABLE, TOTAL_TABLES } from "../models/venueModel.js";
import { parseHostCommand } from "../services/constraintParser.js";
import { solveSeating } from "../services/seatingSolver.js";

const MAX_VENUE_SEATS = SEATS_PER_TABLE * TOTAL_TABLES;

function buildResponsePayload(plan, solved, parsed = null) {
  return {
    version: plan.version,
    config: plan.config,
    rules: plan.rules,
    history: plan.history,
    tables: solved.tables,
    metrics: solved.metrics,
    diff: solved.diff,
    parsed,
  };
}

export async function getInitialOrSavedPlan(planId = "default-shaadi") {
  let plan = await getPlan(planId);
  if (!plan) {
    plan = createInitialVenueData();
    const solved = solveSeating(plan);
    plan.assignments = solved.assignments;
    plan.history = [
      {
        version: 1,
        action: "Initial 392-guest winter pandal solve",
        movedCount: 0,
        heatedUsed: `${solved.metrics.heatedUsed}/${solved.metrics.heatedCapacity}`,
        conflicts: solved.metrics.hardConflictCount,
        timestamp: new Date().toISOString(),
      },
    ];
    await savePlan(planId, plan);
    return buildResponsePayload(plan, solved);
  }

  const solved = solveSeating(plan);
  return buildResponsePayload(plan, solved);
}

export async function handleResetPlan(planId = "default-shaadi") {
  const plan = createInitialVenueData();
  const solved = solveSeating(plan);
  plan.assignments = solved.assignments;
  plan.history = [
    {
      version: 1,
      action: "Reset to initial 392-guest baseline",
      movedCount: 0,
      heatedUsed: `${solved.metrics.heatedUsed}/${solved.metrics.heatedCapacity}`,
      conflicts: solved.metrics.hardConflictCount,
      timestamp: new Date().toISOString(),
    },
  ];
  await savePlan(planId, plan);
  return buildResponsePayload(plan, solved);
}

function nextNumericId(items, prefix) {
  const maxNum = items.reduce((max, item) => {
    const num = parseInt(String(item.id || "").replace(/\D/g, ""), 10) || 0;
    return Math.max(max, num);
  }, 0);
  return `${prefix}${String(maxNum + 1).padStart(prefix === "G" ? 3 : 1, "0")}`;
}

function addOrSwapNamedGuest(nextGuests, name, props = {}) {
  const existing = nextGuests.find((g) => g.name.toLowerCase() === String(name).toLowerCase());
  if (existing) return existing;

  // Keep total guests <= 400 by replacing a generic Tier-5 filler guest if hall is already full
  if (nextGuests.length >= MAX_VENUE_SEATS) {
    let fillerIdx = nextGuests.findIndex((g) => g.priorityScore <= 10 && g.name.includes("Guest "));
    if (fillerIdx === -1) {
      fillerIdx = nextGuests.findIndex((g) => g.priorityScore <= 10 && !g.isLateRsvp);
    }
    if (fillerIdx !== -1) {
      nextGuests.splice(fillerIdx, 1);
    }
  }

  const id = nextNumericId(nextGuests, "G");
  const guest = {
    id,
    name,
    family: props.family || "Bride Family",
    ageGroup: props.ageGroup || "adult",
    needsWheelchair: Boolean(props.needsWheelchair),
    needsWarm: Boolean(props.needsWarm),
    hostWarmOverride: Boolean(props.hostWarmOverride),
    side: props.side || "Bride",
    isLateRsvp: true,
  };
  guest.priorityScore = computePriorityScore(guest);
  nextGuests.push(guest);
  return guest;
}

function applyActionsToPlan(plan, actions) {
  let nextGuests = [...plan.guests];
  let nextRules = [...plan.rules];
  const nextConfig = { ...plan.config };
  const appliedLabels = [];
  let blockedReason = "";

  for (const action of actions) {
    if (action.type === "SET_HEATED_TABLES") {
      nextConfig.heatedTableCount = Math.max(1, Math.min(38, Number(action.count) || 12));
      appliedLabels.push(`Heated tables set to ${nextConfig.heatedTableCount} (${nextConfig.heatedTableCount * 8} seats)`);
    } else if (action.type === "ADD_LATE_RSVP") {
      const requested = Math.max(1, Math.min(20, Number(action.count) || 6));
      const openSeats = MAX_VENUE_SEATS - nextGuests.length;
      if (openSeats <= 0) {
        blockedReason = "Hall already at 400/400 capacity — click Reset v1 before adding another Late RSVP.";
        continue;
      }

      const count = Math.min(requested, openSeats);
      let wcLeft = Number(action.wheelchairCount) || 0;
      let elLeft = Number(action.elderlyCount) || 0;
      const family = action.family || "Kapoor";

      for (let i = 1; i <= count; i++) {
        const needsWheelchair = wcLeft > 0;
        const ageGroup = elLeft > 0 || needsWheelchair ? "elderly" : i <= 2 ? "senior" : "adult";
        if (wcLeft > 0) wcLeft--;
        if (elLeft > 0) elLeft--;

        const id = nextNumericId(nextGuests, "G");
        const newGuest = {
          id,
          name: `${family} Late RSVP ${i}`,
          family,
          ageGroup,
          needsWheelchair,
          needsWarm: ageGroup !== "adult",
          hostWarmOverride: ageGroup !== "adult",
          side: "Bride",
          isLateRsvp: true,
        };
        newGuest.priorityScore = computePriorityScore(newGuest);
        nextGuests.push(newGuest);
      }

      nextRules.push({
        id: nextNumericId(nextRules, "R"),
        type: "MUST_TOGETHER",
        family,
        label: `Late RSVP: Keep ${family} group together`,
        source: "host",
      });
      appliedLabels.push(`Added +${count} ${family} late RSVP guest(s)`);
    } else if (action.type === "MUST_APART" || action.type === "MUST_APART_GROUP") {
      const allIds = [...(action.guestIds || [])];
      if (action.guestAId) allIds.push(action.guestAId);
      if (action.guestBId) allIds.push(action.guestBId);
      for (const spec of action.newGuests || []) {
        const created = addOrSwapNamedGuest(nextGuests, spec.name, spec);
        allIds.push(created.id);
      }
      const uniqueIds = [...new Set(allIds)];

      for (let i = 0; i < uniqueIds.length; i++) {
        for (let j = i + 1; j < uniqueIds.length; j++) {
          const idA = uniqueIds[i];
          const idB = uniqueIds[j];
          const exists = nextRules.some(
            (r) =>
              r.type === "MUST_APART" &&
              ((r.guestAId === idA && r.guestBId === idB) ||
                (r.guestAId === idB && r.guestBId === idA))
          );
          if (!exists) {
            const nameA = nextGuests.find((g) => g.id === idA)?.name || idA;
            const nameB = nextGuests.find((g) => g.id === idB)?.name || idB;
            nextRules.push({
              id: nextNumericId(nextRules, "R"),
              type: "MUST_APART",
              guestAId: idA,
              guestBId: idB,
              label: `Keep ${nameA} and ${nameB} apart`,
              source: "host",
            });
          }
        }
      }
      appliedLabels.push(action.label || "Added separation rule");
    } else if (action.type === "MUST_TOGETHER") {
      nextRules.push({
        id: nextNumericId(nextRules, "R"),
        type: "MUST_TOGETHER",
        family: action.family,
        label: action.label || `Keep ${action.family} together`,
        source: "host",
      });
      appliedLabels.push(action.label || `Group ${action.family}`);
    } else if (action.type === "GROUP_TOGETHER" || action.type === "PAIR_TOGETHER") {
      const allIds = [...(action.guestIds || [])];
      if (action.guestAId) allIds.push(action.guestAId);
      if (action.guestBId) allIds.push(action.guestBId);

      // Auto-create any newly parsed named/expanded guests (e.g. "Son 1..4", "Mom", "Mukesh Uncle")
      const newSpecs = [
        ...(action.newGuests || []),
        ...(action.newGuestNames || []).map((name) => ({ name })),
      ];
      for (const spec of newSpecs) {
        const created = addOrSwapNamedGuest(nextGuests, spec.name, spec);
        allIds.push(created.id);
      }

      const uniqueIds = [...new Set(allIds)];
      const hasVipAnchor =
        Boolean(action.forceWarm) ||
        Boolean(action.forceWheelchair) ||
        uniqueIds.some((id) => {
          const g = nextGuests.find((x) => x.id === id);
          return g && (g.ageGroup === "elderly" || g.needsWheelchair);
        });

      // Companions seated with Grandmother/Elderly or explicit heater/wheelchair command inherit VIP priority
      if (hasVipAnchor) {
        nextGuests = nextGuests.map((g) => {
          if (!uniqueIds.includes(g.id)) return g;
          const updated = {
            ...g,
            needsWarm: true,
            needsWheelchair: action.forceWheelchair ? true : g.needsWheelchair,
            hostWarmOverride: true,
          };
          updated.priorityScore = computePriorityScore(updated);
          return updated;
        });
      }

      nextRules.push({
        id: nextNumericId(nextRules, "R"),
        type: "GROUP_TOGETHER",
        guestIds: uniqueIds,
        focusGuestId: uniqueIds[0],
        label: action.label || "Seat group together",
        source: "host",
      });
      appliedLabels.push(action.label || "Seated group together");
    } else if (action.type === "PRIORITIZE_GUEST" || action.type === "PRIORITIZE_ENTITIES") {
      const targetIds = [...(action.guestIds || [])];
      if (action.guestId) targetIds.push(action.guestId);
      for (const spec of action.newGuests || []) {
        const created = addOrSwapNamedGuest(nextGuests, spec.name, spec);
        targetIds.push(created.id);
      }
      const uniqueTargets = new Set(targetIds);

      nextGuests = nextGuests.map((g) => {
        if (!uniqueTargets.has(g.id)) return g;
        const updated = {
          ...g,
          needsWarm: action.needsWarm ?? true,
          needsWheelchair: action.needsWheelchair ? true : g.needsWheelchair,
          hostWarmOverride: true,
        };
        updated.priorityScore = computePriorityScore(updated);
        return updated;
      });
      appliedLabels.push(action.label || "Host guest priority updated");
    } else if (action.type === "PRIORITIZE_FAMILY") {
      nextGuests = nextGuests.map((g) => {
        if (g.family.toLowerCase() !== String(action.family).toLowerCase()) return g;
        const updated = { ...g, needsWarm: true, hostWarmOverride: true };
        updated.priorityScore = computePriorityScore(updated);
        return updated;
      });
      appliedLabels.push(action.label || `Prioritized ${action.family} family`);
    }
  }

  return { nextGuests, nextRules, nextConfig, appliedLabels, blockedReason };
}

export async function handleHostCommand(planId = "default-shaadi", commandText = "") {
  let plan = await getPlan(planId);
  if (!plan) {
    await getInitialOrSavedPlan(planId);
    plan = await getPlan(planId);
  }

  const parsed = await parseHostCommand(commandText, plan.guests);
  if (parsed.actions.length === 0) {
    const solved = solveSeating(plan);
    return buildResponsePayload(plan, solved, parsed);
  }

  const { nextGuests, nextRules, nextConfig, appliedLabels, blockedReason } = applyActionsToPlan(
    plan,
    parsed.actions
  );

  if (appliedLabels.length === 0 && blockedReason) {
    const solved = solveSeating(plan);
    return buildResponsePayload(plan, solved, {
      ...parsed,
      parserMode: "blocked",
      summary: blockedReason,
    });
  }

  const solved = solveSeating({
    guests: nextGuests,
    rules: nextRules,
    config: nextConfig,
    assignments: plan.assignments,
  });

  const nextPlan = {
    config: nextConfig,
    guests: nextGuests,
    rules: nextRules,
    assignments: solved.assignments,
    version: plan.version + 1,
    history: [
      {
        version: plan.version + 1,
        action: appliedLabels.join(" • "),
        movedCount: solved.metrics.movedCount,
        newlySeatedCount: solved.metrics.newlySeatedCount,
        heatedUsed: `${solved.metrics.heatedUsed}/${solved.metrics.heatedCapacity}`,
        conflicts: solved.metrics.hardConflictCount,
        timestamp: new Date().toISOString(),
      },
      ...plan.history,
    ].slice(0, 12),
  };

  // Find focus table so the frontend automatically inspects the newly updated table
  let focusTableId = null;
  let focusDetail = "";
  const lastGroupAction = [...parsed.actions].reverse().find((a) => a.type === "GROUP_TOGETHER");
  if (lastGroupAction) {
    const targetRule = [...nextRules].reverse().find((r) => r.type === "GROUP_TOGETHER");
    const firstId = targetRule?.guestIds?.[0];
    if (firstId && solved.assignments[firstId]) {
      focusTableId = solved.assignments[firstId];
      const names = (targetRule.guestIds || [])
        .map((id) => nextGuests.find((g) => g.id === id)?.name)
        .filter(Boolean)
        .join(", ");
      focusDetail = `Seated at ${focusTableId}: ${names}`;
    }
  } else if (solved.diff?.movedGuests?.length > 0) {
    focusTableId = solved.diff.movedGuests[0].to;
  } else if (solved.diff?.newlySeated?.length > 0) {
    focusTableId = solved.diff.newlySeated[0].to;
  }

  await savePlan(planId, nextPlan);
  return buildResponsePayload(nextPlan, solved, {
    ...parsed,
    appliedLabels,
    focusTableId,
    summary: blockedReason || focusDetail || appliedLabels.join(" • "),
  });
}

export async function handleUpdateHeatedCount(planId = "default-shaadi", heatedTableCount) {
  return handleHostCommand(planId, `Make only ${heatedTableCount} heated tables`);
}
