// Frontend API layer: uses localhost:3001 in local Vite dev, and live AWS API Gateway in production builds
const DEFAULT_API = import.meta.env.DEV
  ? "http://localhost:3001"
  : "https://zeqyofj9v3.execute-api.ap-southeast-2.amazonaws.com";

const API_BASE = (import.meta.env.VITE_API_URL || DEFAULT_API).replace(/\/$/, "");

// Keep a unique planId per browser tab session:
// - New visit / new tab starts fresh (400/400 seats, 0 active rules)
// - Refreshing the same tab preserves the active rules being tested
function getSessionPlanId() {
  const key = "shaadi-session-plan-id";
  try {
    let id = window.sessionStorage.getItem(key);
    if (!id) {
      id = `shaadi-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      window.sessionStorage.setItem(key, id);
    }
    return id;
  } catch {
    return "default-shaadi";
  }
}

async function request(path, options = {}) {
  const sep = path.includes("?") ? "&" : "?";
  const url = `${API_BASE}${path}${sep}planId=${encodeURIComponent(getSessionPlanId())}`;
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const seatingApi = {
  apiBase: API_BASE,
  isAwsEndpoint: API_BASE.includes("amazonaws.com"),
  getPlan: () => request("/plan"),
  sendCommand: (command) =>
    request("/command", {
      method: "POST",
      body: JSON.stringify({ command }),
    }),
  setHeatedTables: (heatedTableCount) =>
    request("/heaters", {
      method: "POST",
      body: JSON.stringify({ heatedTableCount }),
    }),
  resetPlan: () =>
    request("/reset", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  deleteRule: (ruleId) =>
    request("/rules/delete", {
      method: "POST",
      body: JSON.stringify({ ruleId }),
    }),
  clearRules: () =>
    request("/rules/clear", {
      method: "POST",
      body: JSON.stringify({}),
    }),
};
