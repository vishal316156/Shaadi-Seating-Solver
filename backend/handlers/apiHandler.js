// Thin AWS Lambda entry point (API Gateway HTTP API v2)
import {
  getInitialOrSavedPlan,
  handleClearRules,
  handleDeleteRule,
  handleHostCommand,
  handleResetPlan,
  handleStepExecution,
  handleUpdateHeatedCount,
} from "../controllers/seatingController.js";

const CORS_HEADERS = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function json(statusCode, body) {
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(body),
  };
}

export const handler = async (event) => {
  // Direct invocation from AWS Step Functions (ParseRule / SolveSeating / Audit)
  if (event?.step) {
    return handleStepExecution(event);
  }

  const method = event.requestContext?.http?.method || event.httpMethod || "GET";
  const path = event.rawPath || event.path || "/";

  if (method === "OPTIONS") {
    return { statusCode: 204, headers: CORS_HEADERS, body: "" };
  }

  try {
    const planId = event.queryStringParameters?.planId || "default-shaadi";
    let body = {};
    if (event.body) {
      try {
        body = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
      } catch {
        return json(400, { error: "Invalid JSON request body" });
      }
    }

    if (method === "GET" && path.endsWith("/plan")) {
      return json(200, await getInitialOrSavedPlan(planId));
    }
    if (method === "POST" && path.endsWith("/command")) {
      return json(200, await handleHostCommand(planId, body.command || ""));
    }
    if (method === "POST" && path.endsWith("/heaters")) {
      return json(200, await handleUpdateHeatedCount(planId, body.heatedTableCount));
    }
    if (method === "POST" && path.endsWith("/rules/delete")) {
      if (!body.ruleId) return json(400, { error: "ruleId is required" });
      return json(200, await handleDeleteRule(planId, body.ruleId));
    }
    if (method === "POST" && path.endsWith("/rules/clear")) {
      return json(200, await handleClearRules(planId));
    }
    if (method === "POST" && path.endsWith("/reset")) {
      return json(200, await handleResetPlan(planId));
    }
    if (method === "GET" && path.endsWith("/health")) {
      return json(200, { ok: true, service: "shaadi-seating-solver" });
    }

    return json(404, { error: `Route not found: ${method} ${path}` });
  } catch (err) {
    return json(500, { error: err.message || "Internal server error" });
  }
};
