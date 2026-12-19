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
  assert.equal(planData.metrics.seatedCount, 392);

  // 4. Impossible constraint test: force Rajesh Uncle & Suresh Uncle together despite R1 rivalry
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

  console.log("ALL 8 API HANDLER CONTRACT TESTS PASSED");
}

runApiTests().catch((err) => {
  console.error("API TEST FAILED:", err);
  process.exit(1);
});
