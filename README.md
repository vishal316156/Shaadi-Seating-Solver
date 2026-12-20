# Shaadi Seating Solver

A serverless winter wedding seating optimizer built for **Winter Hacks (AWS × WeMakeDevs)** that seats **400 guests across 50 round tables (8 seats each, zero overflow)**—handling **heater scarcity**, **wheelchair accessibility**, **family rivalries**, **plain-English / Hinglish live host rules**, and **minimal-disruption re-solving**.

* **Live Demo:** https://shaadi-seating-solver.amplify.app/
* **Demo Video:** https://youtu.be/NAm0lkAAd40
* **Source Code:** https://github.com/vishal316156/Shaadi-Seating-Solver

---

## Architecture

```text
Browser (React + Vite on AWS Amplify) → Amazon API Gateway (HTTP API) → AWS Step Functions (ParseRule → HasActions → SolveSeating → CheckConflicts → Audit) → Amazon Bedrock + AWS Lambda (DSA Solver) → Amazon DynamoDB
```

* Each browser tab uses a session-scoped `planId` (`sessionStorage`): **new visits start fresh at `400/400` seats with `0` active rules**, while **refreshing the same tab preserves active rules**.
* **Amazon Bedrock** parses plain-English and Hinglish instructions when `USE_BEDROCK=true`, backed by a fast deterministic fallback parser inside Lambda so live rules work reliably even if the LLM call is disabled or unavailable.

---

## Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend (View)** | React 19, Vite, Tailwind CSS v4, Lucide Icons | Interactive 50-table floorplan, top command bar with clickable table badges, status strip, table inspector, active rules panel, CSV export |
| **API Layer** | Amazon API Gateway (HTTP API) | `GET /plan`, `POST /command`, `POST /heaters`, `POST /rules/delete`, `POST /rules/clear`, `POST /reset` |
| **Orchestration** | AWS Step Functions | Executes `ParseRule → HasActions → SolveSeating → CheckConflicts → RecordCleanAudit / RecordConflictAudit` |
| **AI Parsing** | Amazon Bedrock (`@aws-sdk/client-bedrock-runtime`) | Translates plain-English / Hinglish rules (incl. compound clauses) into structured constraints with deterministic fallback |
| **Backend Compute** | AWS Lambda (Node.js ESM) | Runs NLP parser, priority constraint solver (strict 50-table / 400-seat cap), and incremental diff engine |
| **Database (Model)** | Amazon DynamoDB (`@aws-sdk/lib-dynamodb`) | Persists versioned seating plans, active rules, change history, and audit status (`in-memory` fallback locally) |
| **Hosting** | AWS Amplify | Hosts and auto-deploys the React + Vite frontend from GitHub |

---

## How the Algorithm Works

1. **Connected-Component Companion Grouping:** Multi-person and compound rules (e.g., `"Keep all four sons together with mom"`, `"Keep Suresh and Mukesh Uncle together with grandmother"`, `"Keep Mom, Jay, and Veer apart and seat Mom with all four sons together"`) are grouped via BFS so companions sit at the same table and inherit Heated VIP + Wheelchair priority when paired with an elderly/wheelchair guest.
2. **Priority Scarcity Triage (When Heaters Are Limited):**
   * **Tier 1 (`85–100`):** Wheelchair & Elderly (70+) guests (plus grouped companions) get Heated VIP + wide-aisle tables first.
   * **Tier 2 (`75`):** Host live overrides.
   * **Tier 3–4 (`35–50`):** Families with infants and senior uncles/aunts.
   * **Tier 5 (`10`):** Young adults/friends (placed in Normal Indoor or Cold Entrance to preserve warm seats).
   * If heated tables drop (e.g., `12 → 2`), lower-priority warm requests gracefully overflow to **Normal Indoor** and trigger a live amber warning.
3. **Strict 400-Seat Cap & Clean Rule Resets:** Ad-hoc guests added by live rules swap generic Tier-5 fillers when the hall is full (never creating `T51+`). Clicking **Clear all** resets ad-hoc rule guests cleanly while keeping the selected heater count.
4. **Minimal-Disruption Re-Solving:** Existing valid seat assignments carry a move penalty during re-solves, preserving most existing seats when a new rule or heater change arrives.

---

## Project Structure (MVC)

```text
shaadi-seating-solver/
├── frontend/
│   └── src/
│       ├── models/         # Zone themes & quick demo scenarios
│       ├── api/            # API Gateway / local HTTP client (session-scoped planId)
│       ├── controllers/    # useSeatingController state & actions
│       ├── components/     # HostCommandBar, StatusStrip, VenueFloorMap, TableInspector, DecisionSummary
│       └── pages/          # Dashboard view
└── backend/
    ├── models/             # venueModel.js (400-seat blueprint) & planModel.js (DynamoDB / local)
    ├── services/           # constraintParser.js (Bedrock + fallback NLP) & seatingSolver.js (DSA solver)
    ├── controllers/        # seatingController.js (rule CRUD, placement tracking, orchestration)
    ├── handlers/           # apiHandler.js (AWS Lambda) & localServer.js (dev server)
    ├── workflows/          # seating-state-machine.asl.json (AWS Step Functions ASL)
    └── tests/              # solverTest.js (10 scenarios) & apiTest.js (12 API/workflow checks)
```

---

## Run Locally

**1. Start Backend (`http://localhost:3001`):**
```bash
cd backend
npm install
npm run dev
```

**2. Run Backend Tests (10 Scenarios + 12 API/Workflow Checks):**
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
*(In production builds, the frontend connects to AWS API Gateway automatically; override with `VITE_API_URL=<your-api-gateway-url>` if needed.)*

---

## Development Process & AI Assistance Disclosure

This project was designed, built, and deployed during **Winter Hacks (Dec 17–20, 2026)** using an iterative workflow with limited AI coding assistance (**Antigravity**):

* **Author Ownership:** Defined the real-world winter wedding problem (based on North Bihar outdoor pandal conditions), priority tier model, constraint rules, MVC separation, AWS architecture choices, end-to-end deployment/IAM wiring (Amplify, API Gateway, Lambda, Step Functions, Bedrock, DynamoDB), manual bug discovery/edge-case testing, and demo video presentation.
* **AI Assistance (Supporting Tooling):** Used as a pair-programming aid for UI styling tweaks, boilerplate scaffolding, syntax/debugging checks, and drafting regression test cases—all reviewed, tested, and verified locally and on live AWS before shipping.
