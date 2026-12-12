export const NODE_METADATA = {
  client: {
    id: 'client',
    title: 'Browser Client (Apollo)',
    subtitle: 'Web App + InMemoryCache • :3000',
    tier: 'Edge / Client',
    overview:
      'Represents end users and the React UI running Apollo Client InMemoryCache in browser memory alongside REST fetch triggers to port 8080.',
    whyItExists:
      'A frontend cache (Apollo InMemoryCache) stores normalized GraphQL entities directly in browser RAM so repeat reads finish in 0ms with zero network traffic.',
    tradeoffs: [
      'Frontend caching is instant (0ms) and private to one user/tab, whereas Redis and CDNs are shared across all users.',
      'Client-side retries improve perceived reliability but can amplify outages (retry storms) without jitter/backoff.',
    ],
    files: [
      { label: 'apolloClient.js', path: 'web/src/apolloClient.js', language: 'javascript' },
      { label: 'App.jsx', path: 'web/src/App.jsx', language: 'javascript' },
      { label: 'SimulationBar.jsx', path: 'web/src/components/SimulationBar.jsx', language: 'javascript' },
    ],
  },
  cdn: {
    id: 'cdn',
    title: 'CDN / Edge Cache',
    subtitle: 'Nginx Proxy Cache • :8080',
    tier: 'Edge Tier',
    overview:
      'An Nginx reverse proxy acting as a CDN edge node. It caches GET /api/items responses for 10 seconds and enforces per-IP rate limiting (5 req/s + burst 5).',
    whyItExists:
      'Terminating cacheable reads and abusive bursts at the edge shields downstream load balancers, API servers, and databases from traffic spikes.',
    tradeoffs: [
      'Edge caching delivers sub-millisecond reads, but risks serving stale data up to the cache TTL (10s here) after a write unless purged.',
      'Rate limiting (limit_req) protects backend capacity, but aggressive limits return 429 Too Many Requests to legitimate burst traffic.',
    ],
    files: [
      { label: 'cdn/nginx.conf', path: 'infra/cdn/nginx.conf', language: 'nginx' },
      { label: 'docker-compose.yml', path: 'docker-compose.yml', language: 'yaml' },
    ],
  },
  lb: {
    id: 'lb',
    title: 'Load Balancer',
    subtitle: 'Nginx Upstream • :80',
    tier: 'Routing Tier',
    overview:
      'Layer-7 Nginx load balancer distributing requests round-robin across three stateless API replicas (api-1, api-2, api-3) with passive health checks.',
    whyItExists:
      'Eliminates single points of failure at the application tier and allows horizontal scaling by adding stateless replicas behind a single virtual endpoint.',
    tradeoffs: [
      'Passive health checks (max_fails=2 fail_timeout=10s + proxy_next_upstream) detect crashed nodes inline without active probe overhead, though 1–2 initial failures trigger a retry.',
      'Round-robin assumes homogeneous replicas; heterogeneous workloads often benefit from least_conn.',
    ],
    files: [
      { label: 'lb/nginx.conf', path: 'infra/lb/nginx.conf', language: 'nginx' },
      { label: 'docker-compose.yml', path: 'docker-compose.yml', language: 'yaml' },
    ],
  },
  'api-1': {
    id: 'api-1',
    title: 'API Server 1',
    subtitle: 'Express Replica • :3001',
    tier: 'Application Tier',
    overview:
      'Stateless Node.js/Express application instance. Implements cache-aside reads with Redis, writes to PostgreSQL, and publishes async tasks to RabbitMQ.',
    whyItExists:
      'Keeping business logic stateless lets the load balancer route any request to any healthy replica and makes horizontal scaling trivial.',
    tradeoffs: [
      'Stateless nodes are easy to replace or scale, pushing state management complexity down to Redis, Postgres, and RabbitMQ.',
      'Synchronous DB calls tie up request latency; slow queries degrade tail latency unless cached or offloaded.',
    ],
    files: [
      { label: 'api/server.js', path: 'services/api/server.js', language: 'javascript' },
      { label: 'api/graphql.js', path: 'services/api/graphql.js', language: 'javascript' },
      { label: 'api/Dockerfile', path: 'services/api/Dockerfile', language: 'dockerfile' },
      { label: 'lb/nginx.conf', path: 'infra/lb/nginx.conf', language: 'nginx' },
    ],
  },
  'api-2': {
    id: 'api-2',
    title: 'API Server 2',
    subtitle: 'Express Replica • :3001',
    tier: 'Application Tier',
    overview:
      'Identical stateless Express replica running alongside api-1 and api-3 behind the Nginx Load Balancer.',
    whyItExists:
      'Provides redundancy and shared throughput. If api-1 crashes or enters maintenance, api-2 and api-3 absorb traffic seamlessly.',
    tradeoffs: [
      'Multiple replicas multiply database and cache connection pools—connection pooling limits become critical at scale.',
      'No in-process memory caching is shared across replicas; shared state must live in Redis.',
    ],
    files: [
      { label: 'api/server.js', path: 'services/api/server.js', language: 'javascript' },
      { label: 'api/graphql.js', path: 'services/api/graphql.js', language: 'javascript' },
      { label: 'docker-compose.yml', path: 'docker-compose.yml', language: 'yaml' },
    ],
  },
  'api-3': {
    id: 'api-3',
    title: 'API Server 3',
    subtitle: 'Express Replica • :3001',
    tier: 'Application Tier',
    overview:
      'Third stateless Express replica participating in the round-robin upstream pool.',
    whyItExists:
      'Demonstrates N+2 redundancy: even with one node down, two remaining replicas maintain load-balanced availability.',
    tradeoffs: [
      'Horizontal scaling improves throughput and fault tolerance, but adds deployment coordination and observability overhead.',
    ],
    files: [
      { label: 'api/server.js', path: 'services/api/server.js', language: 'javascript' },
      { label: 'api/graphql.js', path: 'services/api/graphql.js', language: 'javascript' },
      { label: 'docker-compose.yml', path: 'docker-compose.yml', language: 'yaml' },
    ],
  },
  redis: {
    id: 'redis',
    title: 'Redis Cache',
    subtitle: 'In-Memory KV • :6379',
    tier: 'Cache Tier',
    overview:
      'In-memory key-value store used by API servers in a cache-aside pattern with a 30-second TTL (item:<id>) and explicit invalidation on writes.',
    whyItExists:
      'Reads from RAM take sub-millisecond time compared to disk/SQL queries, absorbing repetitive read traffic and protecting Postgres.',
    tradeoffs: [
      'Cache-aside only caches requested keys, avoiding wasted RAM, but suffers cold-start misses (and stampedes if flushed under load).',
      'Cache invalidation on writes prevents stale reads inside the API tier, though race conditions require careful TTLs.',
    ],
    files: [
      { label: 'api/server.js', path: 'services/api/server.js', language: 'javascript' },
      { label: 'control-plane/server.js', path: 'services/control-plane/server.js', language: 'javascript' },
    ],
  },
  postgres: {
    id: 'postgres',
    title: 'PostgreSQL',
    subtitle: 'Primary RDBMS • :5432',
    tier: 'Data Tier',
    overview:
      'Durable relational database storing catalog items and background job state transitions (PENDING -> PROCESSING -> COMPLETED / FAILED).',
    whyItExists:
      'Acts as the durable source of truth with ACID transactions, relational constraints, and persistent storage across restarts.',
    tradeoffs: [
      'Strong consistency and durability come at higher latency and lower raw QPS than Redis.',
      'A single primary database can become a bottleneck without read caching, indexing, and async write offloading.',
    ],
    files: [
      { label: 'postgres/init.sql', path: 'infra/postgres/init.sql', language: 'sql' },
      { label: 'api/server.js', path: 'services/api/server.js', language: 'javascript' },
      { label: 'worker/worker.js', path: 'services/worker/worker.js', language: 'javascript' },
    ],
  },
  rabbitmq: {
    id: 'rabbitmq',
    title: 'RabbitMQ',
    subtitle: 'Durable Broker • :5672',
    tier: 'Async Messaging',
    overview:
      'AMQP message broker hosting the durable jobs_queue. Decouples fast API job acceptance (202 Accepted) from slower background processing.',
    whyItExists:
      'Buffers spikes and isolates slow work so API threads never block on long-running jobs. Even if workers crash, durable messages wait safely in the queue.',
    tradeoffs: [
      'Introduces eventual consistency: clients receive 202 Accepted before the job actually finishes.',
      'Unbounded queue growth during worker outages creates backpressure and consumer lag that must be monitored.',
    ],
    files: [
      { label: 'api/server.js', path: 'services/api/server.js', language: 'javascript' },
      { label: 'worker/worker.js', path: 'services/worker/worker.js', language: 'javascript' },
      { label: 'docker-compose.yml', path: 'docker-compose.yml', language: 'yaml' },
    ],
  },
  worker: {
    id: 'worker',
    title: 'Background Worker',
    subtitle: 'AMQP Consumer • :3002',
    tier: 'Async Execution',
    overview:
      'Consumes messages from jobs_queue (prefetch=1), simulates 1.5s of CPU/IO work, updates Postgres job status, and ACKs or NACKs messages.',
    whyItExists:
      'Executes heavy or failure-prone tasks asynchronously at a controlled concurrency rate without impacting user-facing API latency.',
    tradeoffs: [
      'Prefetch=1 ensures fair dispatch and safe recovery on crash, but limits single-worker throughput.',
      'Requeuing failed messages (NACK with requeue=true) risks infinite poison-pill loops without dead-letter queues (DLQ).',
    ],
    files: [
      { label: 'worker/worker.js', path: 'services/worker/worker.js', language: 'javascript' },
      { label: 'worker/Dockerfile', path: 'services/worker/Dockerfile', language: 'dockerfile' },
    ],
  },
};

export const SCENARIOS = [
  {
    id: 'node-crash',
    name: '1. API Node Crash & Failover',
    summary: 'Crash api-1 (503) and observe Nginx passive health checks automatically routing traffic to api-2 & api-3.',
    focusNode: 'lb',
    faultLabel: 'Crash api-1 (503)',
    hint: 'Click "Traffic Burst (20x)" or multiple "Send Read" calls with Bypass CDN enabled. Watch the Load Balancer fail over around api-1 to api-2 and api-3. Inspect infra/lb/nginx.conf to see max_fails=2, fail_timeout=10s, and proxy_next_upstream http_503.',
  },
  {
    id: 'cold-cache',
    name: '2. Cold Cache Spike & DB Latency',
    summary: 'Flush Redis and inject 500ms DB latency to feel the difference between a cold cache miss and a warm Redis hit.',
    focusNode: 'redis',
    faultLabel: 'Flush Redis + 500ms DB Delay',
    hint: 'With "Bypass CDN" checked, click "Send Read (GET)" once: notice ~500ms latency and cacheStatus=MISS (hops hit postgres). Click "Send Read (GET)" again immediately: notice <10ms latency and cacheStatus=HIT (served from redis).',
  },
  {
    id: 'worker-outage',
    name: '3. Worker Outage & Backpressure',
    summary: 'Pause the background worker and enqueue 10 async jobs so RabbitMQ buffers the backlog while APIs stay fast.',
    focusNode: 'worker',
    faultLabel: 'Pause Worker + Enqueue 10 Jobs',
    hint: 'Watch RabbitMQ queue depth climb to 10 while every POST /api/jobs returns 202 Accepted in milliseconds. Open the Worker node inspector and unpause the consumer to watch the queue drain smoothly into Postgres.',
  },
  {
    id: 'rate-limit',
    name: '4. Edge Rate Limiting (429)',
    summary: 'Send a 20x concurrent burst through the CDN edge to trigger genuine Nginx 429 Too Many Requests responses.',
    focusNode: 'cdn',
    faultLabel: 'Trigger 20x Traffic Burst',
    hint: 'Look at the Trace Log for red 429 rows handled directly by "cdn" (never reaching lb or api-*). Inspect infra/cdn/nginx.conf to see limit_req_zone (5r/s) and burst=5 nodelay.',
  },
  {
    id: 'stateless-scaling',
    name: '5. Stateless Round-Robin Scaling',
    summary: 'Reset all nodes healthy and observe evenly balanced round-robin traffic across api-1, api-2, and api-3.',
    focusNode: 'api-1',
    faultLabel: 'Reset Healthy + Send 6 Reads',
    hint: 'Look at the "Handled By" column in the Trace Log—requests rotate cleanly across api-1, api-2, and api-3. Inspect docker-compose.yml and infra/lb/nginx.conf to see how additional replicas are added.',
  },
  {
    id: 'apollo-frontend-cache',
    name: '6. Frontend vs. Backend Cache (Apollo)',
    summary: 'Compare 0ms Apollo Client browser InMemoryCache hits against backend Redis and Postgres.',
    focusNode: 'client',
    faultLabel: 'Clear Apollo + Flush Redis + Query',
    hint: 'Click "GraphQL Read" once (hits /graphql over the network), then click "GraphQL Read" again (0ms Apollo browser cache HIT with zero network traffic). Inspect Browser Client -> Metrics & Chaos to see normalized InMemoryCache entities.',
  },
];
