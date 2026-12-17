// Frontend API layer: communicates with AWS API Gateway or local Node backend
const API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:3001").replace(/\/$/, "");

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
};
