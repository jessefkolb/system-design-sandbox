# Interactive System Design Sandbox

A local, Dockerized miniature distributed system paired with an interactive React Flow visualizer. Move seamlessly from high-level architecture boxes down into the actual running infrastructure configs and source code—then break parts of the system on purpose from your browser, watch cascading failures unfold, and inspect how to fix them.

---

## 1. Purpose & Philosophy

Most system design diagrams are static whiteboards. This sandbox runs **real infrastructure**—Nginx, Redis, PostgreSQL, RabbitMQ, stateless Node.js/Express APIs, and an asynchronous background worker—and pairs it with a live browser control plane:

- **High-Level to "Into the Weeds":** Click any node on the architecture canvas to read its architectural trade-offs, monitor live metrics, or inspect the exact `nginx.conf`, `server.js`, `graphql.js`, `worker.js`, `init.sql`, and `docker-compose.yml` files read directly from disk.
- **Interactive Tutorial Mode & Beginner Wiki (`#/docs`):** Toggle **Tutorial Mode** in the top bar for step-by-step live coaching across 6 scenarios, complete with **"More info"** links that open a cross-linked System Design Wiki in a new tab.
- **3 Caching Layers (Browser vs. CDN vs. Redis):** Compare **Apollo Client `InMemoryCache`** (0ms browser RAM), **Nginx CDN edge cache**, and **Redis cache-aside** side by side.
- **Learn by Breaking Things:** Inject API crashes (`503`), database latency spikes, Redis cache flushes, worker outages, and edge rate-limit bursts directly from the UI without needing extra CLI tools.
- **End-to-End Request Tracing:** Every request returns hop-by-hop trace timings, bottleneck highlights, and waterfall breakdown bars so you can watch exact execution paths light up across the graph.

---

## 2. Architecture Overview

```mermaid
flowchart LR
    Client["Browser Client (:3000)"] --> CDN["CDN / Edge Cache<br/>Nginx (:8080)"]
    CDN --> LB["Load Balancer<br/>Nginx (:80)"]
    LB --> API1["api-1<br/>Express (:3001)"]
    LB --> API2["api-2<br/>Express (:3001)"]
    LB --> API3["api-3<br/>Express (:3001)"]
    API1 & API2 & API3 --> Redis[("Redis Cache (:6379)")]
    API1 & API2 & API3 --> Postgres[("PostgreSQL (:5432)")]
    API1 & API2 & API3 --> RabbitMQ["RabbitMQ<br/>jobs_queue (:5672)"]
    RabbitMQ --> Worker["Background Worker (:3002)"]
    Worker --> Postgres
```

| Component | Service / Image | Host Port | Role |
| :--- | :--- | :--- | :--- |
| **Web UI** | `web` (React + Vite + React Flow + Apollo Client) | `3000` | Interactive architecture diagram, Tutorial Mode, System Design Wiki (`#/docs`), Apollo `InMemoryCache` |
| **Control Plane** | `control-plane` (Node + Express) | `4000` | Mounts repo read-only (`/workspace:ro`), aggregates metrics, dispatches chaos toggles |
| **CDN / Edge Cache** | `cdn` (`nginx:1.27-alpine`) | `8080` | Caches `GET /api/items` (`10s` TTL), adds `X-Edge-Cache`, enforces `5 req/s` rate limit |
| **Load Balancer** | `lb` (`nginx:1.27-alpine`) | Internal (`80`) | Round-robins across `api-1..3` with passive health checks (`max_fails=2 fail_timeout=10s`) |
| **API Replicas** | `api-1`, `api-2`, `api-3` (Node + Apollo Server) | Internal (`3001`) | Stateless Express + GraphQL (`/graphql`) servers: cache-aside Redis reads, Postgres writes, RabbitMQ publishing |
| **Cache** | `redis` (`redis:7-alpine`) | `6379` | In-memory key-value cache (`30s` TTL per item) |
| **Database** | `postgres` (`postgres:16-alpine`) | `5432` | Relational store for `items` and async `jobs` (`sandbox` / `sandbox`) |
| **Message Queue** | `rabbitmq` (`rabbitmq:3-management-alpine`) | `5672`, `15672` | Durable `jobs_queue` + Management UI (`sandbox` / `sandbox`) |
| **Background Worker** | `worker` (Node) | Internal (`3002`) | Consumes `jobs_queue` (`prefetch=1`), simulates 1.5s work, updates Postgres |

---

## 3. Prerequisites & Quick Start

### Prerequisites
- Docker Desktop (or Docker Engine + Docker Compose v2)

### Start the Stack
```bash
docker compose up --build
```
*(Or `docker compose up --build -d` to run in the background.)*

### Open the Interfaces
- **Interactive Sandbox UI:** [http://localhost:3000](http://localhost:3000)
- **RabbitMQ Management UI:** [http://localhost:15672](http://localhost:15672) (username: `sandbox`, password: `sandbox`)
- **CDN API Entrypoint:** [http://localhost:8080/api/items/1](http://localhost:8080/api/items/1)
- **Control Plane Status API:** [http://localhost:4000/control/status](http://localhost:4000/control/status)

### Tear Down & Reset State
```bash
docker compose down -v
```

---

## 4. Guided Real-World Scenarios

You can trigger every scenario below using the **Scenario Quick-Select** dropdown in the top bar (or individually via the node Inspector Drawer).

### Scenario 1: Single Point of Failure & Node Crash Failover
- **The Situation:** One application server crashes or starts throwing `503 Service Unavailable` errors in production during peak traffic.
- **How to Break It:**
  1. Select **1. API Node Crash & Failover** in the top scenario dropdown and click **Trigger Fault** (or click `api-1` on the graph -> **Metrics & Chaos** -> **Simulate Crash on api-1 (503)**).
  2. Ensure **Bypass CDN** is checked, then click **Send Read (GET)** several times or **Traffic Burst (20x)**.
- **What to Observe:**
  - `api-1` turns red (`DOWN (503)`) on the diagram.
  - Requests still return `200 OK` to the client! The Trace Log shows `handledBy` rotating strictly between `api-2` and `api-3`.
- **How to Fix / Experiment:**
  - Click the **Load Balancer (`lb`)** node -> **Source / Config** -> open [`infra/lb/nginx.conf`](infra/lb/nginx.conf).
  - Inspect `max_fails=2 fail_timeout=10s` and `proxy_next_upstream error timeout http_502 http_503 http_504;`. Try changing `fail_timeout` or removing `http_503` and reloading `lb` to see what breaks when passive failover is disabled.

---

### Scenario 2: Cache Invalidation & Cold Cache Latency Storm
- **The Situation:** Your Redis cache gets wiped (restart, eviction, or failover) right when database queries are slow, exposing users to full database latency until the cache warms up again.
- **How to Break It:**
  1. Select **2. Cold Cache Spike & DB Latency** and click **Trigger Fault** (flushes Redis and injects `500ms` DB latency on `api-1..3`, with **Bypass CDN** enabled).
  2. Click **Send Read (GET)** once for `Item #1`.
  3. Immediately click **Send Read (GET)** a second time for `Item #1`.
  4. Click **Send Write (POST)** to update `Item #1`, then click **Send Read (GET)** again.
- **What to Observe:**
  - **First Read:** Takes `~500ms+`, shows `App Cache: MISS`, and traces `client → cdn → lb → api-* → redis → postgres`.
  - **Second Read:** Takes `<10ms`, shows `App Cache: HIT`, and stops at `redis` (never touching `postgres`).
  - **After Write:** `POST /api/items` invalidates `item:1` in Redis (`INVALIDATED`), so the very next read pays the `500ms` DB miss again to refresh the cache.
- **How to Fix / Experiment:**
  - Inspect [`services/api/server.js`](services/api/server.js) on any API node to review the cache-aside read (`EX: 30`) and write-invalidation logic.

---

### Scenario 3: Async Backpressure & Queue Pileup
- **The Situation:** A downstream worker deployment hangs or loses connectivity, causing background jobs to pile up. A well-architected API stays fast and durable instead of timing out users.
- **How to Break It:**
  1. Select **3. Worker Outage & Backpressure** and click **Trigger Fault** (pauses the worker consumer and enqueues 10 jobs).
  2. Alternatively, click **Worker** -> **Metrics & Chaos** -> **Pause Worker Consumer**, then click **Enqueue Job (Async)** repeatedly.
- **What to Observe:**
  - Every `POST /api/jobs` returns `202 Accepted` in a few milliseconds (`client → cdn → lb → api-* → postgres → rabbitmq`).
  - The **RabbitMQ** node badge highlights in amber (`Queue: 10 ready`), and **PostgreSQL** shows `PENDING` rows in its Recent Jobs table.
- **How to Fix / Experiment:**
  - Click **Worker** -> **Metrics & Chaos** -> **Resume Worker Consumer** (and optionally experiment with **Simulated Job Fail Rate**).
  - Watch the RabbitMQ queue drain one job every `1.5s` (`prefetch=1`) as the `rabbitmq → worker → postgres` edges pulse purple.
  - Inspect [`services/worker/worker.js`](services/worker/worker.js) to see `channel.prefetch(1)` and `channel.cancel(tag)`.

---

### Scenario 4: Edge Rate Limiting & Traffic Spikes
- **The Situation:** A sudden bot spike or misbehaving client floods your origin. Without edge rate limiting, the burst could overwhelm APIs and databases.
- **How to Break It:**
  1. Select **4. Edge Rate Limiting (429)** and click **Trigger Fault** (or click **Traffic Burst (20x)** directly).
- **What to Observe:**
  - The first ~5–6 requests pass through to the backend (`200 OK`), while excess concurrent requests are immediately rejected at the edge with **`429 Too Many Requests`**.
  - Red `429` rows in the Trace Log show `handledBy: cdn` and hops `client → cdn`—the load balancer and APIs never even see the rejected traffic.
- **How to Fix / Experiment:**
  - Click **CDN / Edge** -> **Source / Config** -> open [`infra/cdn/nginx.conf`](infra/cdn/nginx.conf).
  - Experiment with `limit_req_zone ... rate=5r/s;` and `limit_req zone=api_limit burst=5 nodelay;`, then click **Refresh** in the UI to verify your edits from disk.

---

### Scenario 5: Stateless Horizontal Scaling & Round-Robin Distribution
- **The Situation:** Confirming that your application tier is truly stateless so traffic spreads evenly across replicas and adding capacity is just a replica-count change.
- **How to Break / Test It:**
  1. Select **5. Stateless Round-Robin Scaling** and click **Trigger Fault** (resets all faults and fires 6 spaced reads bypassing the CDN).
- **What to Observe:**
  - Look at the `Handled By` column in the Trace Log: requests distribute evenly across `api-1`, `api-2`, and `api-3` while sharing the exact same Redis cache and Postgres database.
- **How to Fix / Experiment:**
  - Open [`docker-compose.yml`](docker-compose.yml) and [`infra/lb/nginx.conf`](infra/lb/nginx.conf) inside the Inspector Drawer to see how `api-1..3` are wired into `upstream api_cluster`.

---

### Scenario 6: Frontend vs. Backend Caching (Apollo GraphQL)
- **The Situation:** Understanding why caching inside the user's browser (`Apollo InMemoryCache`) behaves completely differently from a shared backend cache (`Redis`) or `CDN`.
- **How to Break / Test It:**
  1. Click **GraphQL Read** once to query `POST /graphql` (Apollo misses browser memory and hits `api-*` -> `Redis` / `Postgres`).
  2. Immediately click **GraphQL Read** a second time.
  3. Open **Redis Cache** -> **Flush Redis Cache**, then click **GraphQL Read** again.
  4. Click **Browser Client** -> **Metrics & Chaos** -> **Clear Apollo InMemoryCache**, then click **GraphQL Read** again.
- **What to Observe:**
  - Step 2 returns in **`0 ms` (`APOLLO HIT`)** and lights up **only** the `Browser Client` node—zero requests leave the browser.
  - Flushing Redis in Step 3 still returns `0 ms` from browser RAM, proving frontend caches are private per browser tab and independent of backend caches.
  - Clearing Apollo's store in Step 4 forces the next `GraphQL Read` back over the network.
- **How to Fix / Experiment:**
  - Inspect [`web/src/apolloClient.js`](web/src/apolloClient.js) and [`services/api/graphql.js`](services/api/graphql.js), or toggle Apollo's fetch policy (`cache-first` vs `network-only`) inside the **Browser Client** inspector.

---

## 5. Project Map

```text
system-design-sandbox/
├── docker-compose.yml          # Full 11-container stack orchestration
├── README.md                   # Architecture guide & scenario walkthroughs
├── infra/
│   ├── cdn/
│   │   └── nginx.conf          # Edge proxy_cache (10s TTL) + 5r/s rate limiting (429)
│   ├── lb/
│   │   └── nginx.conf          # Round-robin upstream + passive health checks & failover
│   └── postgres/
│       └── init.sql            # items & jobs schema + 5 seeded catalog items
├── services/
│   ├── api/
│   │   ├── Dockerfile
│   │   ├── package.json
│   │   └── server.js           # Stateless Express API (cache-aside, Postgres, RabbitMQ, /_chaos)
│   ├── worker/
│   │   ├── Dockerfile
│   │   ├── package.json
│   │   └── worker.js           # RabbitMQ consumer -> Postgres updates + /_chaos pause/fail
│   └── control-plane/
│       ├── Dockerfile
│       ├── package.json
│       └── server.js           # Read-only repo file inspector, live status polling, chaos proxy
└── web/                        # React + Vite + Tailwind + @xyflow/react UI
    ├── Dockerfile
    ├── package.json
    ├── index.html
    └── src/
        ├── App.jsx
        ├── components/
        │   ├── ArchitectureGraph.jsx
        │   ├── InspectorDrawer.jsx
        │   ├── SimulationBar.jsx
        │   └── TraceLog.jsx
        └── data/
            └── nodeMetadata.js
```
