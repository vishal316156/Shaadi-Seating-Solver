// Frontend API layer: uses localhost:3001 in local Vite dev, and live AWS API Gateway in production builds
const DEFAULT_API = import.meta.env.DEV
  ? "http://localhost:3001"
  : "https://zeqyofj9v3.execute-api.ap-southeast-2.amazonaws.com";

const API_BASE = (import.meta.env.VITE_API_URL || DEFAULT_API).replace(/\/$/, "");

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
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
