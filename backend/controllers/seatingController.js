// MVC Controller: orchestrates validation -> command parsing -> DSA solver -> DynamoDB/memory persistence
import { getPlan, savePlan } from "../models/planModel.js";
import { computePriorityScore, createInitialVenueData, SEATS_PER_TABLE, TOTAL_TABLES } from "../models/venueModel.js";
import { parseHostCommand } from "../services/constraintParser.js";
import { solveSeating } from "../services/seatingSolver.js";

const MAX_VENUE_SEATS = SEATS_PER_TABLE * TOTAL_TABLES;

function buildResponsePayload(plan, solved, parsed = null, workflow = null) {
  return {
    version: plan.version,
    config: plan.config,
    rules: plan.rules,
    history: plan.history,
    tables: solved.tables,
    metrics: solved.metrics,
    diff: solved.diff,
    parsed,
    workflow,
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
        action: "Initial 400-guest winter pandal solve",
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
      action: "Reset to initial 400-guest baseline",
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
    if (fillerIdx === -1) {
      fillerIdx = nextGuests.findIndex((g) => g.priorityScore <= 35 && !g.isLateRsvp);
    }
    if (fillerIdx !== -1) {
      nextGuests.splice(fillerIdx, 1);
    } else {
      return null;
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
  const affectedGuestIds = new Set();
  let blockedReason = "";

  for (const action of actions) {
    if (action.type === "SET_HEATED_TABLES") {
      nextConfig.heatedTableCount = Math.max(1, Math.min(38, Number(action.count) || 12));
      appliedLabels.push(`Heated tables set to ${nextConfig.heatedTableCount} (${nextConfig.heatedTableCount * 8} seats)`);
    } else if (action.type === "ADD_LATE_RSVP") {
      const count = Math.max(1, Math.min(20, Number(action.count) || 6));
      let wcLeft = Number(action.wheelchairCount) || 0;
      let elLeft = Number(action.elderlyCount) || 0;
      const family = action.family || "Kapoor";
      const existingNewOffset = nextGuests.filter((g) =>
        g.name.toLowerCase().startsWith(`${family.toLowerCase()} new guest `)
      ).length;

      let addedCount = 0;
      for (let i = 1; i <= count; i++) {
        if (nextGuests.length >= MAX_VENUE_SEATS) {
          let fillerIdx = nextGuests.findIndex((g) => g.priorityScore <= 10 && g.name.includes("Guest "));
          if (fillerIdx === -1) {
            fillerIdx = nextGuests.findIndex((g) => g.priorityScore <= 10 && !g.isLateRsvp);
          }
          if (fillerIdx === -1) {
            blockedReason = `Venue is at full capacity (${MAX_VENUE_SEATS} seats across ${TOTAL_TABLES} tables).`;
            break;
          }
          nextGuests.splice(fillerIdx, 1);
        }

        const needsWheelchair = wcLeft > 0;
        const ageGroup = elLeft > 0 || needsWheelchair ? "elderly" : i <= 2 ? "senior" : "adult";
        if (wcLeft > 0) wcLeft--;
        if (elLeft > 0) elLeft--;

        const id = nextNumericId(nextGuests, "G");
        const newGuest = {
          id,
          name: `${family} New Guest ${existingNewOffset + i}`,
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
        affectedGuestIds.add(id);
        addedCount++;
      }

      nextConfig.totalSeats = MAX_VENUE_SEATS;

      if (addedCount > 0) {
        nextRules.push({
          id: nextNumericId(nextRules, "R"),
          type: "MUST_TOGETHER",
          family,
          label: `Keep ${family} group together`,
          source: "host",
        });
      }
      if (addedCount > 0) appliedLabels.push(`Added +${addedCount} ${family} guest(s)`);
    } else if (action.type === "MUST_APART" || action.type === "MUST_APART_GROUP") {
      const allIds = [...(action.guestIds || [])];
      if (action.guestAId) allIds.push(action.guestAId);
      if (action.guestBId) allIds.push(action.guestBId);
      for (const spec of action.newGuests || []) {
        const created = addOrSwapNamedGuest(nextGuests, spec.name, spec);
        allIds.push(created.id);
      }
      const uniqueIds = [...new Set(allIds)];
      for (const id of uniqueIds) affectedGuestIds.add(id);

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
      const famKey = String(action.family || "").toLowerCase();
      const exists = nextRules.some(
        (r) => r.type === "MUST_TOGETHER" && String(r.family || "").toLowerCase() === famKey
      );
      if (!exists) {
        nextRules.push({
          id: nextNumericId(nextRules, "R"),
          type: "MUST_TOGETHER",
          family: action.family,
          label: action.label || `Keep ${action.family} together`,
          source: "host",
        });
      }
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
      for (const id of uniqueIds) affectedGuestIds.add(id);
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

      const groupKey = [...uniqueIds].sort().join(",");
      const exists = nextRules.some(
        (r) => r.type === "GROUP_TOGETHER" && [...(r.guestIds || [])].sort().join(",") === groupKey
      );
      if (!exists) {
        nextRules.push({
          id: nextNumericId(nextRules, "R"),
          type: "GROUP_TOGETHER",
          guestIds: uniqueIds,
          focusGuestId: uniqueIds[0],
          label: action.label || "Seat group together",
          source: "host",
        });
      }
      appliedLabels.push(action.label || "Seated group together");
    } else if (action.type === "PRIORITIZE_GUEST" || action.type === "PRIORITIZE_ENTITIES") {
      const targetIds = [...(action.guestIds || [])];
      if (action.guestId) targetIds.push(action.guestId);
      for (const spec of action.newGuests || []) {
        const created = addOrSwapNamedGuest(nextGuests, spec.name, spec);
        targetIds.push(created.id);
      }
      const uniqueTargets = new Set(targetIds);
      for (const id of uniqueTargets) affectedGuestIds.add(id);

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
        affectedGuestIds.add(g.id);
        const updated = { ...g, needsWarm: true, hostWarmOverride: true };
        updated.priorityScore = computePriorityScore(updated);
        return updated;
      });
      appliedLabels.push(action.label || `Prioritized ${action.family} family`);
    }
  }

  return { nextGuests, nextRules, nextConfig, appliedLabels, affectedGuestIds, blockedReason };
}

async function executeSolveStep(planId, plan, parsed) {
  const { nextGuests, nextRules, nextConfig, appliedLabels, affectedGuestIds, blockedReason } =
    applyActionsToPlan(plan, parsed.actions);

  if (appliedLabels.length === 0 && blockedReason) {
    const solved = solveSeating(plan);
    return {
      blocked: true,
      solved,
      parsedOut: { ...parsed, parserMode: "blocked", summary: blockedReason },
    };
  }

  const solved = solveSeating({
    guests: nextGuests,
    rules: nextRules,
    config: nextConfig,
    assignments: plan.assignments,
  });

  // Group every affected guest by their exact resulting table so the UI shows where everyone landed
  const tableMap = new Map(solved.tables.map((t) => [t.id, t]));
  const groupedByTable = new Map();
  for (const gId of affectedGuestIds) {
    const tableId = solved.assignments[gId];
    const guest = nextGuests.find((g) => g.id === gId);
    if (!tableId || !guest) continue;
    if (!groupedByTable.has(tableId)) groupedByTable.set(tableId, []);
    groupedByTable.get(tableId).push(guest.name);
  }

  const placements = [...groupedByTable.entries()].map(([tableId, names]) => ({
    tableId,
    zone: tableMap.get(tableId)?.zone || "standard",
    guests: names,
  }));

  // Pick the primary focus table (prefer GROUP_TOGETHER table if present, else first placement/move)
  let focusTableId = placements[0]?.tableId || null;
  const lastGroupAction = [...parsed.actions].reverse().find((a) => a.type === "GROUP_TOGETHER");
  if (lastGroupAction) {
    const targetRule = [...nextRules].reverse().find((r) => r.type === "GROUP_TOGETHER");
    const firstId = targetRule?.guestIds?.[0];
    if (firstId && solved.assignments[firstId]) {
      focusTableId = solved.assignments[firstId];
    }
  } else if (!focusTableId && solved.diff?.movedGuests?.length > 0) {
    focusTableId = solved.diff.movedGuests[0].to;
  } else if (!focusTableId && solved.diff?.newlySeated?.length > 0) {
    focusTableId = solved.diff.newlySeated[0].to;
  }

  // Move focusTableId first in placements so the main group appears first
  if (focusTableId && placements.length > 1) {
    placements.sort((a, b) => (a.tableId === focusTableId ? -1 : b.tableId === focusTableId ? 1 : 0));
  }

  const placementSummary = placements
    .map((p) => `${p.tableId}: ${p.guests.join(", ")}`)
    .join("  •  ");

  const parsedOut = {
    ...parsed,
    appliedLabels,
    focusTableId,
    placements,
    summary: blockedReason || placementSummary || appliedLabels.join(" • "),
  };

  const nextPlan = {
    config: nextConfig,
    guests: nextGuests,
    rules: nextRules,
    assignments: solved.assignments,
    lastDiff: solved.diff,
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

  await savePlan(planId, nextPlan);
  return { blocked: false, nextPlan, solved, parsedOut };
}

/**
 * Step Functions Task Dispatcher (ParseRule -> SolveSeating -> CheckConflicts -> Audit).
 */
export async function handleStepExecution(event) {
  const planId = event.planId || "default-shaadi";
  let plan = await getPlan(planId);
  if (!plan) {
    await getInitialOrSavedPlan(planId);
    plan = await getPlan(planId);
  }

  if (event.step === "parse") {
    const parsed = await parseHostCommand(event.commandText || "", plan.guests);
    return { parsed, hasActions: parsed.actions.length > 0 };
  }

  if (event.step === "solve") {
    const result = await executeSolveStep(planId, plan, event.parsed || { actions: [] });
    return {
      blocked: result.blocked,
      hardConflictCount: result.solved.metrics.hardConflictCount,
      version: result.nextPlan?.version || plan.version,
      parsedOut: result.parsedOut,
    };
  }

  if (event.step === "audit") {
    const auditStatus = event.auditStatus || "VERIFIED_CLEAN";
    if (plan.history?.[0]) {
      plan.history[0].auditStatus = auditStatus;
      await savePlan(planId, plan);
    }
    return {
      auditStatus,
      version: plan.version,
      hardConflictCount: event.solveResult?.hardConflictCount ?? 0,
      parsedOut: event.solveResult?.parsedOut || null,
    };
  }

  throw new Error(`Unknown Step Functions task step: ${event.step}`);
}

export async function handleHostCommand(planId = "default-shaadi", commandText = "") {
  let plan = await getPlan(planId);
  if (!plan) {
    await getInitialOrSavedPlan(planId);
    plan = await getPlan(planId);
  }
  if (process.env.STEP_FUNCTIONS_ARN) {
    try {
      const { SFNClient, StartSyncExecutionCommand } = await import("@aws-sdk/client-sfn");
      const sfnClient = new SFNClient({});
      const execRes = await sfnClient.send(
        new StartSyncExecutionCommand({
          stateMachineArn: process.env.STEP_FUNCTIONS_ARN,
          input: JSON.stringify({ planId, commandText }),
        })
      );

      if (execRes.status === "SUCCEEDED" && execRes.output) {
        const sfnOut = JSON.parse(execRes.output);
        const updatedPlan = (await getPlan(planId)) || plan;
        const solvedView = solveSeating(updatedPlan);
        if (updatedPlan.lastDiff) {
          solvedView.diff = updatedPlan.lastDiff;
          solvedView.metrics.movedCount = updatedPlan.lastDiff.movedGuests?.length || 0;
          solvedView.metrics.newlySeatedCount = updatedPlan.lastDiff.newlySeated?.length || 0;
        }
        return buildResponsePayload(
          updatedPlan,
          solvedView,
          sfnOut.parsedOut || sfnOut.parseResult?.parsed || null,
          {
            mode: "step-functions",
            auditStatus: sfnOut.auditStatus || "NO_OP",
            executionArn: execRes.executionArn,
          }
        );
      }
    } catch {
      // Seamless fallback to in-process pipeline if Step Functions permission/quota fails
    }
  }

  const parsed = await parseHostCommand(commandText, plan.guests);
  if (parsed.actions.length === 0) {
    const solved = solveSeating(plan);
    return buildResponsePayload(plan, solved, parsed, { mode: "pipeline", auditStatus: "NO_OP" });
  }

  const stepRes = await executeSolveStep(planId, plan, parsed);
  if (stepRes.blocked) {
    return buildResponsePayload(plan, stepRes.solved, stepRes.parsedOut, {
      mode: "pipeline",
      auditStatus: "BLOCKED",
    });
  }

  const auditStatus =
    stepRes.solved.metrics.hardConflictCount === 0 ? "VERIFIED_CLEAN" : "CONFLICT_FLAGGED";
  return buildResponsePayload(stepRes.nextPlan, stepRes.solved, stepRes.parsedOut, {
    mode: "pipeline",
    auditStatus,
  });
}

export async function handleUpdateHeatedCount(planId = "default-shaadi", heatedTableCount) {
  return handleHostCommand(planId, `Make only ${heatedTableCount} heated tables`);
}

export async function handleDeleteRule(planId = "default-shaadi", ruleId) {
  let plan = await getPlan(planId);
  if (!plan) {
    await getInitialOrSavedPlan(planId);
    plan = await getPlan(planId);
  }

  const targetRule = plan.rules.find((r) => r.id === ruleId);
  const nextRules = plan.rules.filter((r) => r.id !== ruleId);
  const solved = solveSeating({
    guests: plan.guests,
    rules: nextRules,
    config: plan.config,
    assignments: plan.assignments,
  });

  const nextPlan = {
    ...plan,
    rules: nextRules,
    assignments: solved.assignments,
    lastDiff: solved.diff,
    version: plan.version + 1,
    history: [
      {
        version: plan.version + 1,
        action: targetRule ? `Removed rule: ${targetRule.label}` : `Removed rule ${ruleId}`,
        movedCount: solved.metrics.movedCount,
        newlySeatedCount: solved.metrics.newlySeatedCount,
        heatedUsed: `${solved.metrics.heatedUsed}/${solved.metrics.heatedCapacity}`,
        conflicts: solved.metrics.hardConflictCount,
        timestamp: new Date().toISOString(),
      },
      ...plan.history,
    ].slice(0, 12),
  };

  await savePlan(planId, nextPlan);
  return buildResponsePayload(nextPlan, solved, {
    parserMode: "rule-edit",
    summary: targetRule ? `Deleted rule: ${targetRule.label}` : "Rule deleted",
  });
}

export async function handleClearRules(planId = "default-shaadi") {
  let plan = await getPlan(planId);
  if (!plan) {
    await getInitialOrSavedPlan(planId);
    plan = await getPlan(planId);
  }

  const freshBase = createInitialVenueData();
  const nextConfig = {
    ...freshBase.config,
    heatedTableCount: plan.config?.heatedTableCount ?? freshBase.config.heatedTableCount,
    totalSeats: MAX_VENUE_SEATS,
  };
  const solved = solveSeating({
    guests: freshBase.guests,
    rules: [],
    config: nextConfig,
    assignments: {},
  });

  const nextPlan = {
    ...plan,
    guests: freshBase.guests,
    config: nextConfig,
    rules: [],
    assignments: solved.assignments,
    lastDiff: solved.diff,
    version: plan.version + 1,
    history: [
      {
        version: plan.version + 1,
        action: "Cleared all rules",
        movedCount: solved.metrics.movedCount,
        newlySeatedCount: solved.metrics.newlySeatedCount,
        heatedUsed: `${solved.metrics.heatedUsed}/${solved.metrics.heatedCapacity}`,
        conflicts: solved.metrics.hardConflictCount,
        timestamp: new Date().toISOString(),
      },
      ...plan.history,
    ].slice(0, 12),
  };

  await savePlan(planId, nextPlan);
  return buildResponsePayload(nextPlan, solved, {
    parserMode: "rule-edit",
    summary: "Cleared all active rules and reset ad-hoc guests — ready for your new rule",
  });
}
