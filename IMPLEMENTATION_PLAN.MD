# Implementation Plan: Interactive System Design Sandbox

## 1. Project Overview & Goal
Build a local, Dockerized, miniature distributed system paired with an interactive web application. 

The ultimate purpose of this project is to give software engineers a **high-level architectural overview** of a standard scalable web stack, while allowing them to **click as deep into the weeds as they want** (inspecting live configs, source code, and metrics for every component) and **run real-world failure simulations directly from the browser**—breaking parts of the system on purpose, observing the cascading effects, and figuring out how to fix them.

### Core Design Principles
- **Minimal & Readable:** Keep the codebase small and approachable. Every service should be concise enough to read in a few minutes.
- **Real Infrastructure:** Use real Nginx, Redis, PostgreSQL, and RabbitMQ containers—not mocked JavaScript objects.
- **Source-of-Truth Inspector:** The web UI must dynamically read the actual repository files (`nginx.conf`, `docker-compose.yml`, `server.js`, `worker.js`, etc.) from disk so any edits the user makes to fix a scenario are immediately reflected in the UI.
- **Browser-Driven Chaos:** Users should be able to trigger traffic, inject faults (latency, crashes, cache flushes, worker pauses), and trace live requests directly from the browser.

---

## 2. Target Directory Structure
Keep the entire project clean and cohesive using Node.js/TypeScript across the services and frontend:

```text
system-design-sandbox/
├── docker-compose.yml          # Orchestrates the entire stack
├── README.md                   # Purpose, setup, and guided real-world scenarios
├── infra/
│   ├── cdn/
│   │   └── nginx.conf          # Edge cache (proxy_cache) + rate limiting
│   ├── lb/
│   │   └── nginx.conf          # Load balancer (round-robin + health checks)
│   └── postgres/
│       └── init.sql            # Schema & seed data
├── services/
│   ├── api/
│   │   ├── Dockerfile
│   │   ├── package.json
│   │   └── server.js           # Stateless API (runs as api-1, api-2, api-3)
│   ├── worker/
│   │   ├── Dockerfile
│   │   ├── package.json
│   │   └── worker.js           # RabbitMQ consumer -> updates Postgres
│   └── control-plane/
│       ├── Dockerfile
│       ├── package.json
│       └── server.js           # Reads repo files, aggregates metrics, proxies chaos toggles
└── web/                        # Interactive React + React Flow frontend
    ├── Dockerfile
    ├── package.json
    ├── index.html
    └── src/
        ├── App.jsx
        ├── components/
        │   ├── ArchitectureGraph.jsx  # React Flow canvas & custom nodes
        │   ├── InspectorDrawer.jsx    # Deep-dive panel (concepts, live metrics, real files)
        │   ├── SimulationBar.jsx      # Traffic triggers & chaos injection controls
        │   └── TraceLog.jsx           # Live hop-by-hop request path viewer
        └── data/
            └── nodeMetadata.js        # High-level descriptions & mapped file paths per node
```

---

## 3. Architecture & Component Mapping

| Block | Container / Service | Port (Host) | Responsibility |
| :--- | :--- | :--- | :--- |
| **Client / Web UI** | `web` (React + Vite) | `3000` | Interactive diagram, file inspector, traffic generator, chaos controls |
| **Control Plane** | `control-plane` (Node) | `4000` | Mounts project root read-only to serve real files; queries Redis/RabbitMQ/API health; dispatches chaos toggles |
| **CDN / Edge Cache** | `cdn` (Nginx) | `8080` | Caches `GET` responses (`X-Cache-Status: HIT/MISS`), applies basic rate limiting |
| **Load Balancer** | `lb` (Nginx) | Internal (`80`) | Round-robins traffic across `api-1`, `api-2`, `api-3` with passive health checks (`max_fails=2 fail_timeout=10s`) |
| **API Servers** | `api-1`, `api-2`, `api-3` | Internal (`3001`) | Stateless Express apps; read-through/cache-aside Redis, query Postgres, publish jobs to RabbitMQ |
| **Cache** | `redis` (Redis 7) | `6379` | In-memory key-value cache with configurable TTLs |
| **Database** | `postgres` (Postgres 16) | `5432` | Primary relational store for items and async job statuses |
| **Message Queue** | `rabbitmq` (RabbitMQ 3) | `5672`, `15672` | Durable job queue (`jobs_queue`) with management plugin enabled |
| **Background Worker** | `worker` (Node) | Internal | Consumes `jobs_queue`, simulates work (1.5s), updates job status in Postgres |

---

## 4. Detailed Backend & Infrastructure Specifications

### 4.1 Request Tracing Standard
Every request sent from the Web UI to `http://localhost:8080` (the CDN) should return a structured JSON response containing a `trace` array and response headers so the UI can animate the exact path taken:
- **CDN (`infra/cdn/nginx.conf`):** Adds `X-Edge-Cache: $upstream_cache_status` (`HIT`, `MISS`, `BYPASS`) and forwards to `http://lb`.
- **Load Balancer (`infra/lb/nginx.conf`):** Adds `X-Upstream-Server: $upstream_addr` and routes to `api-1`, `api-2`, `api-3`.
- **API Server (`services/api/server.js`):**
  - Identifies itself via `os.hostname()` (e.g., `api-1`).
  - Records timing and hops in the JSON response payload:
    ```json
    {
      "data": { "...": "..." },
      "meta": {
        "handledBy": "api-2",
        "cacheStatus": "MISS",
        "dbLatencyMs": 42,
        "totalMs": 55,
        "hops": ["client", "cdn", "lb", "api-2", "redis", "postgres"]
      }
    }
    ```
  - **Endpoints:**
    - `GET /api/items/:id` — Cache-aside read (checks Redis -> falls back to Postgres -> populates Redis with 30s TTL).
    - `POST /api/items` — Writes to Postgres and invalidates/updates Redis.
    - `POST /api/jobs` — Inserts a `PENDING` job in Postgres, publishes a message to RabbitMQ `jobs_queue`, returns `202 Accepted`.
    - `GET /api/jobs` — Lists recent jobs and their statuses (`PENDING`, `PROCESSING`, `COMPLETED`).
    - `GET /health` — Returns `200 OK` (or `503 Service Unavailable` when chaos "crash" mode is active).

### 4.2 Chaos / Fault Injection Mechanism
To ensure browser-driven chaos works reliably across macOS, Linux, and Windows without requiring Docker socket permission hacks, implement lightweight internal chaos endpoints on the services, orchestrated by `control-plane`:
- **API Nodes (`POST /_chaos`):**
  - `down: true/false` — Immediately drops/returns `503` on all requests and `/health` so the Load Balancer routes around the node.
  - `dbLatencyMs: number` — Injects artificial delay before querying Postgres.
- **Worker (`POST /_chaos` on a tiny internal HTTP port `3002`):**
  - `paused: true/false` — Stops consuming messages from RabbitMQ (simulating a dead/hung worker so queue depth grows).
  - `failRate: 0..1` — Randomly nacks/requeues messages to simulate poison pills or downstream failures.
- **Cache (`POST /control/chaos/flush-redis` on `control-plane`):**
  - Executes `FLUSHALL` on Redis to simulate a cold cache / cache stampede.
- **CDN Rate Limit (`infra/cdn/nginx.conf`):**
  - Configure a real Nginx `limit_req_zone` (e.g., `5r/s` with a small burst) so clicking "Burst Traffic (20 reqs)" in the UI triggers genuine `429 Too Many Requests` responses.

### 4.3 Control Plane (`services/control-plane/server.js`)
- Mounts the host repository root as a read-only volume (`/workspace:ro`).
- `GET /control/files?path=infra/lb/nginx.conf` — Safely validates the path is inside `/workspace` and returns the raw file contents.
- `GET /control/status` — Polls health of `api-1..3`, `worker`, Redis stats (key count, hits/misses), Postgres row count, and RabbitMQ queue depth (via RabbitMQ Management HTTP API).
- `POST /control/chaos` — Proxies chaos state changes to the target service.

---

## 5. Frontend Web App Specifications (`web/`)
Build with **React, Vite, Tailwind CSS, and `@xyflow/react`**.

### 5.1 Main Layout
1. **Top Simulation Bar (`SimulationBar.jsx`):**
   - **Traffic Actions:**
     - `Send Read (GET)` — Fetches an item (watch CDN/Redis HIT vs MISS).
     - `Send Write (POST)` — Mutates data and tests cache invalidation.
     - `Enqueue Job (Async)` — Fires a background job and watches RabbitMQ -> Worker -> Postgres.
     - `Traffic Burst (20x)` — Fires 20 concurrent requests to test Load Balancing and CDN Rate Limiting.
   - **Scenario Quick-Select Dropdown:** Highlights a real-world scenario (e.g., *"API Node Crash"*, *"Cold Cache Spike"*, *"Worker Outage & Backpressure"*) with a 1-click "Trigger Fault" button and a "Hint / How to Fix" toggle.
2. **Center Interactive Canvas (`ArchitectureGraph.jsx`):**
   - Renders all 8 architecture blocks as custom React Flow nodes with live status badges (green/red health dot, live RPS/latency, or queue depth badge on RabbitMQ).
   - **Live Request Animation:** When a request completes, animate the edges along the `hops` array returned in the trace (e.g., glowing animated edge from `Client -> CDN -> LB -> API-2 -> Redis -> Postgres`).
   - Clicking any node opens the **Inspector Drawer**.
3. **Right Inspector Drawer (`InspectorDrawer.jsx`):**
   - **Tab 1: Overview & Concepts** — Explains what this block does, why it exists, and key system design trade-offs.
   - **Tab 2: Live Metrics & Chaos Controls** — Shows live stats for that specific node and node-specific fault toggles (e.g., clicking `API-1` lets you toggle *"Simulate Crash (503)"*; clicking `Redis` lets you click *"Flush Cache"*; clicking `Worker` lets you toggle *"Pause Consumer"*).
   - **Tab 3: Source & Config ("Into the Weeds")** — Lists all files associated with this node (fetched live from `/control/files`) with syntax-highlighted code viewing and a "Refresh from Disk" button.
4. **Bottom Trace Log (`TraceLog.jsx`):**
   - Collapsible log of recent requests showing HTTP status, total latency, cache status (`HIT`/`MISS`), which API replica handled it, and the hop sequence.

---

## 6. Real-World Scenarios to Support & Document
The system must support at least these 5 hands-on scenarios:
1. **Single Point of Failure / Node Crash:** Crash `api-1` from the UI, send a traffic burst, observe Nginx's passive health check routing around it to `api-2` and `api-3`, then inspect `infra/lb/nginx.conf` to see how `max_fails` and `fail_timeout` work.
2. **Cache Invalidation & Cold Cache Latency:** Send a read (observe `MISS` -> Postgres latency), send it again (observe `HIT` -> sub-5ms), then flush Redis and inject 500ms DB latency to feel the impact of a cache miss storm.
3. **Async Backpressure & Queue Pileup:** Pause the `worker` node, enqueue 10 background jobs, watch the RabbitMQ queue depth climb while the API stays fast (`202 Accepted`), then unpause the worker and watch it drain the backlog.
4. **Edge Rate Limiting & Traffic Spikes:** Trigger a 20x Traffic Burst against the CDN, observe `429 Too Many Requests` responses, and inspect/tune `limit_req_zone` in `infra/cdn/nginx.conf`.
5. **Stateless Scaling:** Observe round-robin distribution across `api-1`, `api-2`, `api-3` in the trace log, then practice scaling the replica count in `docker-compose.yml`.

---

## 7. `README.md` Generation Requirements
Generate a thorough, well-structured `README.md` at the repository root that includes:
1. **Purpose & Philosophy:** Clearly explain that this is an interactive system design sandbox for moving from high-level architecture boxes down into real configs/code, and learning by breaking things on purpose.
2. **Architecture Overview:** A clean ASCII or Mermaid diagram matching the web app.
3. **Prerequisites & Quick Start:** Exact commands to run (`docker compose up --build`), ports to open (`http://localhost:3000` for the Web UI, `http://localhost:15672` for RabbitMQ Management), and how to tear down/reset (`docker compose down -v`).
4. **Guided Real-World Scenarios:** Step-by-step walkthroughs for all 5 scenarios above, structured as:
   - *The Situation* (real-world parallel)
   - *How to Break It* (which button to click in the UI or command to run)
   - *What to Observe* (metrics, trace paths, logs)
   - *How to Fix / Experiment* (which config file to open and tweak)
5. **Project Map:** Quick reference of where each service and config lives.

---

## 8. Phased Implementation Steps for Claude Code
Execute the build in the following order, verifying each phase before moving to the next:

- **Phase 1: Core Infrastructure & Data Layer**
  - Create `docker-compose.yml`, `infra/postgres/init.sql`, `infra/lb/nginx.conf`, and `infra/cdn/nginx.conf`.
  - Verify `postgres`, `redis`, and `rabbitmq` boot cleanly.
- **Phase 2: Application Services (`api`, `worker`, `control-plane`)**
  - Implement `services/api/server.js` with cache-aside reads, writes, RabbitMQ job publishing, trace metadata, and `/_chaos` endpoint.
  - Implement `services/worker/worker.js` with RabbitMQ consumption, Postgres updates, and `/_chaos` pause/fail controls.
  - Implement `services/control-plane/server.js` with safe read-only file serving, aggregated health/metrics polling, and chaos proxy endpoints.
- **Phase 3: Interactive Web App (`web/`)**
  - Scaffold React + Vite + Tailwind + `@xyflow/react`.
  - Build `ArchitectureGraph.jsx` with custom nodes and animated trace edges.
  - Build `InspectorDrawer.jsx` with the 3 tabs (Overview, Live Metrics & Chaos, Live Source/Config viewer).
  - Build `SimulationBar.jsx` and `TraceLog.jsx`.
- **Phase 4: Integration & Scenario Verification**
  - Run `docker compose up --build` and verify end-to-end flows: Read (MISS -> HIT), Write, Async Job, Burst (429), Node Crash failover, and Worker Pause/Resume.
- **Phase 5: Documentation**
  - Generate the complete `README.md` covering purpose, setup, and all 5 guided real-world scenarios.