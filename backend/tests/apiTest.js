// HTTP Lambda handler contract tests (routes, CORS, validation, impossible-rule suggestions)
import assert from "node:assert/strict";
import { handler } from "../handlers/apiHandler.js";

function makeEvent(method, rawPath, bodyObj = null, planId = "api-test-plan") {
  return {
    rawPath,
    queryStringParameters: { planId },
    requestContext: { http: { method } },
    body: bodyObj !== null ? (typeof bodyObj === "string" ? bodyObj : JSON.stringify(bodyObj)) : undefined,
  };
}

async function runApiTests() {
  // 1. CORS Preflight
  const cors = await handler(makeEvent("OPTIONS", "/command"));
  assert.equal(cors.statusCode, 204);
  assert.equal(cors.headers["Access-Control-Allow-Origin"], "*");

  // 2. Health check
  const health = await handler(makeEvent("GET", "/health"));
  assert.equal(health.statusCode, 200);
  assert.deepEqual(JSON.parse(health.body), { ok: true, service: "shaadi-seating-solver" });

  // 3. Initial GET /plan
  const planRes = await handler(makeEvent("GET", "/plan"));
  assert.equal(planRes.statusCode, 200);
  const planData = JSON.parse(planRes.body);
  assert.equal(planData.tables.length, 50);
  assert.equal(planData.metrics.seatedCount, 400);
  assert.equal(planData.rules.length, 0);

  // 4. Impossible constraint test: add rivalry first, then force Rajesh Uncle & Suresh Uncle together
  await handler(
    makeEvent("POST", "/command", { command: "Keep Rajesh Uncle and Suresh Uncle apart" })
  );
  const conflictRes = await handler(
    makeEvent("POST", "/command", { command: "Keep Rajesh Uncle and Suresh Uncle together" })
  );
  assert.equal(conflictRes.statusCode, 200);
  const conflictData = JSON.parse(conflictRes.body);
  assert.ok(conflictData.metrics.hardConflictCount >= 1, "Contradictory rule must report conflict");
  assert.ok(
    conflictData.metrics.conflictSuggestions.length >= 1,
    "Contradictory rule must return actionable suggestion"
  );

  // 5. Heater count endpoint
  const heatRes = await handler(makeEvent("POST", "/heaters", { heatedTableCount: 4 }));
  assert.equal(heatRes.statusCode, 200);
  assert.equal(JSON.parse(heatRes.body).metrics.heatedCapacity, 32);

  // 6. Malformed JSON returns 400 (not 500)
  const badJson = await handler(makeEvent("POST", "/command", "{bad json"));
  assert.equal(badJson.statusCode, 400);

  // 7. Unknown route returns 404
  const notFound = await handler(makeEvent("GET", "/unknown"));
  assert.equal(notFound.statusCode, 404);

  // 8. Reset endpoint restores v1 cleanly
  const resetRes = await handler(makeEvent("POST", "/reset", {}));
  assert.equal(resetRes.statusCode, 200);
  const resetData = JSON.parse(resetRes.body);
  assert.equal(resetData.version, 1);
  assert.equal(resetData.metrics.hardConflictCount, 0);

  // 9. Step Functions workflow dispatch tests (ParseRule -> SolveSeating -> CheckConflicts -> Audit)
  const pClean = await handler({
    step: "parse",
    planId: "sfn-test-plan",
    commandText: "Keep all four sons together with their mom",
  });
  assert.equal(pClean.hasActions, true);
  const sClean = await handler({ step: "solve", planId: "sfn-test-plan", parsed: pClean.parsed });
  assert.equal(sClean.hardConflictCount, 0);
  const aClean = await handler({
    step: "audit",
    planId: "sfn-test-plan",
    auditStatus: "VERIFIED_CLEAN",
    solveResult: sClean,
  });
  assert.equal(aClean.auditStatus, "VERIFIED_CLEAN");

  // Conflict branch via Step Functions dispatch (add rivalry first since plans start with 0 rules)
  const pApart = await handler({
    step: "parse",
    planId: "sfn-test-plan",
    commandText: "Keep Rajesh Uncle and Suresh Uncle apart",
  });
  await handler({ step: "solve", planId: "sfn-test-plan", parsed: pApart.parsed });
  const pConflict = await handler({
    step: "parse",
    planId: "sfn-test-plan",
    commandText: "Keep Rajesh Uncle and Suresh Uncle together",
  });
  const sConflict = await handler({ step: "solve", planId: "sfn-test-plan", parsed: pConflict.parsed });
  assert.ok(sConflict.hardConflictCount >= 1);
  const aConflict = await handler({
    step: "audit",
    planId: "sfn-test-plan",
    auditStatus: "CONFLICT_FLAGGED",
    solveResult: sConflict,
  });
  assert.equal(aConflict.auditStatus, "CONFLICT_FLAGGED");

  // 10. Rule delete, clear, and duplicate-rule prevention
  const cleared = await handler(makeEvent("POST", "/rules/clear", {}, "rules-test-plan"));
  assert.equal(cleared.statusCode, 200);
  assert.equal(JSON.parse(cleared.body).rules.length, 0, "Clear rules must leave 0 active rules");

  await handler(
    makeEvent("POST", "/command", { command: "Keep all four sons together with their mom" }, "rules-test-plan")
  );
  const dupRun = await handler(
    makeEvent("POST", "/command", { command: "Keep all four sons with mom together" }, "rules-test-plan")
  );
  const dupData = JSON.parse(dupRun.body);
  assert.equal(dupData.rules.length, 1, "Re-running same group rule must stay at 1 active rule");

  const ruleIdToDelete = dupData.rules[0].id;
  const delRes = await handler(
    makeEvent("POST", "/rules/delete", { ruleId: ruleIdToDelete }, "rules-test-plan")
  );
  assert.equal(delRes.statusCode, 200);
  assert.equal(JSON.parse(delRes.body).rules.length, 0, "Deleting the rule must remove it cleanly");

  console.log("ALL 12 API, STEP FUNCTIONS & RULE-MANAGEMENT TESTS PASSED");
}

runApiTests().catch((err) => {
  console.error("API TEST FAILED:", err);
  process.exit(1);
});
