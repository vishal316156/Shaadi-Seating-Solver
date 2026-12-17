# Shaadi Seating Solver

A winter wedding seating planner built for **Winter Hacks (AWS × WeMakeDevs)** that seats up to **400 guests across 50 round tables (8 seats each)**—handling **heater scarcity**, **wheelchair accessibility**, **family rivalries**, **plain-English live host rules**, and **minimal-disruption re-solving**.

## Architecture

```text
Browser (React + Vite on AWS Amplify) → Amazon API Gateway (HTTP API) → AWS Lambda (Parser + DSA Solver) → Amazon DynamoDB (Plan State)
```

*(Optional AI parsing via **Amazon Bedrock** when `USE_BEDROCK=true`, backed by a fast deterministic NLP pipeline so live commands work reliably without external API failures.)*

---

## Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend (View)** | React 19, Vite, Tailwind CSS v4, Lucide Icons | Interactive 50-table round-seat floorplan, guest search, table inspector, live host command bar |
| **API Layer** | Amazon API Gateway (HTTP API) | Public `GET /plan`, `POST /command`, `POST /heaters`, `POST /reset` endpoints |
| **Backend Compute** | AWS Lambda (Node.js 22+ ESM) | Runs NLP rule parser, priority constraint solver, and incremental diff engine |
| **Database (Model)** | Amazon DynamoDB (`@aws-sdk/lib-dynamodb`) | Persists guest list, constraints, and versioned seating plans (`in-memory` fallback locally) |
| **AI Parsing (Optional)** | Amazon Bedrock (`@aws-sdk/client-bedrock-runtime`) | Parses complex natural-language rules when enabled |
| **Hosting** | AWS Amplify | Hosts the React + Vite frontend |

---

## How the Algorithm Works

1. **Connected-Component Companion Grouping:** Rules like `"Keep all four sons together with their mom"` or `"Keep Suresh and Mukesh Uncle together with grandmother"` are grouped via BFS so companions stay on the same table and inherit Heated VIP + Wheelchair priority when accompanying an elderly/wheelchair guest.
2. **Priority Scarcity Triage (When Heaters Are Limited):**
   * **Tier 1 (`85–100`):** Wheelchair & Elderly (70+) guests (plus their grouped companions) get Heated VIP + Wide-Aisle tables first.
   * **Tier 2 (`75`):** Host live overrides.
   * **Tier 3–4 (`35–50`):** Families with infants and senior uncles/aunts.
   * **Tier 5 (`10`):** Young adults/friends (placed in Normal Indoor or Cold Entrance to preserve warm seats).
   * If heated tables drop (e.g., `12 → 2` tables), lower-priority warm requests gracefully overflow to **Normal Indoor** rather than **Cold Entrance**.
3. **1-Swap Repair & Minimal-Disruption Diff:** Existing valid seat assignments carry a `+65` move penalty during re-solves, preserving ~95%+ of seats when a late RSVP or new rule arrives.

---

## Project Structure (MVC)

```text
shaadi-seating-solver/
├── frontend/
│   └── src/
│       ├── models/         # Zone themes & quick demo scenarios
│       ├── api/            # API Gateway / local HTTP client
│       ├── controllers/    # useSeatingController state & actions
│       ├── components/     # HostCommandBar, StatusStrip, VenueFloorMap, TableInspector, DecisionSummary
│       └── pages/          # Dashboard view
└── backend/
    ├── models/             # venueModel.js (400-seat blueprint) & planModel.js (DynamoDB / local)
    ├── services/           # constraintParser.js (NLP rules) & seatingSolver.js (DSA solver)
    ├── controllers/        # seatingController.js
    ├── handlers/           # apiHandler.js (AWS Lambda) & localServer.js (dev server)
    └── tests/              # solverTest.js (10-scenario regression suite)
```

---

## Run Locally (For Teammates & Testing)

**1. Start Backend (`http://localhost:3001`):**
```bash
cd backend
npm run dev
```

**2. Run Backend Tests (10 Scenarios):**
```bash
cd backend
npm test
```

**3. Start Frontend (`http://localhost:5173`):**
```bash
cd frontend
npm install
npm run dev
```
*(To connect frontend to AWS instead of localhost, set `VITE_API_URL=<your-api-gateway-url>`.)*

---

## AI Tools Disclosure
* Built during Winter Hacks (Dec 17–20, 2026) with assistance from AI coding tools (Antigravity / ChatGPT) for scaffolding, UI styling, and test verification.
