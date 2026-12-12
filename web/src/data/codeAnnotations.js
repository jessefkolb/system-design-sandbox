export const CODE_ANNOTATIONS = {
  'docker-compose.yml': [
    {
      id: 'dc-postgres',
      match: '  postgres:',
      beforeMatch: '  redis:',
      title: 'Primary Database Container (PostgreSQL 16)',
      body: 'Starts a real [[relational-database|PostgreSQL 16]] database on port 5432. Mounting init.sql into /docker-entrypoint-initdb.d/ automatically creates our tables and seed rows on first boot, and the healthcheck lets APIs wait until Postgres is ready.',
      wikiSlugs: ['relational-database'],
      codeLinks: [{ path: 'infra/postgres/init.sql', anchor: 'pg-items-table', label: 'infra/postgres/init.sql' }],
    },
    {
      id: 'dc-redis',
      match: '  redis:',
      beforeMatch: '  rabbitmq:',
      title: 'In-Memory Cache Container (Redis 7)',
      body: 'Runs a real [[redis-cache-aside|Redis 7]] server in RAM on port 6379. API servers store hot item lookups here for 30 seconds so repeat reads skip Postgres.',
      wikiSlugs: ['redis-cache-aside', 'caching-layers-compared'],
      codeLinks: [{ path: 'services/api/server.js', anchor: 'api-cache-aside', label: 'services/api/server.js' }],
    },
    {
      id: 'dc-rabbitmq',
      match: '  rabbitmq:',
      beforeMatch: '  api-1:',
      title: 'Message Broker Container (RabbitMQ)',
      body: 'Runs [[message-queues|RabbitMQ]] with the management plugin enabled (AMQP on 5672, web dashboard on 15672). Holds durable background jobs so slow tasks never block API responses.',
      wikiSlugs: ['message-queues', 'background-workers'],
      codeLinks: [{ path: 'services/worker/worker.js', anchor: 'worker-prefetch', label: 'services/worker/worker.js' }],
    },
    {
      id: 'dc-apis',
      match: '  api-1:',
      beforeMatch: '  worker:',
      title: '3 Stateless API Replicas (api-1, api-2, api-3)',
      body: 'Launches three identical Node.js containers built from services/api, differing only by NODE_NAME. Because they store zero local state, the [[load-balancer|Load Balancer]] can route traffic to any healthy replica or scale up by adding more entries.',
      wikiSlugs: ['stateless-scaling', 'load-balancer'],
      codeLinks: [
        { path: 'infra/lb/nginx.conf', anchor: 'lb-upstream', label: 'infra/lb/nginx.conf' },
        { path: 'services/api/server.js', anchor: 'api-chaos-gate', label: 'services/api/server.js' },
      ],
    },
    {
      id: 'dc-worker',
      match: '  worker:',
      beforeMatch: '  lb:',
      title: 'Async Background Worker',
      body: 'Runs a dedicated [[background-workers|worker process]] that pulls queued jobs from RabbitMQ and updates PostgreSQL. Exposes internal port 3002 for pause/fail chaos testing.',
      wikiSlugs: ['background-workers', 'message-queues'],
      codeLinks: [{ path: 'services/worker/worker.js', anchor: 'worker-handle-msg', label: 'services/worker/worker.js' }],
    },
    {
      id: 'dc-lb-cdn',
      match: '  lb:',
      beforeMatch: '  control-plane:',
      title: 'Nginx Load Balancer & CDN Edge Tier',
      body: 'Mounts our real Nginx config files into two separate containers: lb (internal traffic routing across api-1..3) and cdn (public port 8080 edge caching + [[rate-limiting|rate limiting]]).',
      wikiSlugs: ['cdn-edge-cache', 'load-balancer'],
      codeLinks: [
        { path: 'infra/cdn/nginx.conf', anchor: 'cdn-items-cache', label: 'infra/cdn/nginx.conf' },
        { path: 'infra/lb/nginx.conf', anchor: 'lb-upstream', label: 'infra/lb/nginx.conf' },
      ],
    },
    {
      id: 'dc-control-plane',
      match: '  control-plane:',
      beforeMatch: '  web:',
      title: 'Control Plane (Read-Only Repo Inspector & Chaos Proxy)',
      body: 'Mounts the entire repository read-only at /workspace:ro so this Code Viewer and the Inspector Drawer always display the exact files currently on disk.',
      wikiSlugs: ['health-checks-failover'],
      codeLinks: [{ path: 'services/control-plane/server.js', anchor: 'cp-file-reader', label: 'services/control-plane/server.js' }],
    },
    {
      id: 'dc-web',
      match: '  web:',
      spanLines: 7,
      title: 'Interactive React Frontend',
      body: 'Serves the React Flow visualizer, [[apollo-client-cache|Apollo Client]] frontend cache, Docs wiki, and this Code Viewer on port 3000.',
      wikiSlugs: ['client-server-http', 'apollo-client-cache'],
      codeLinks: [{ path: 'web/src/App.jsx', anchor: 'app-hash-routing', label: 'web/src/App.jsx' }],
    },
  ],

  'infra/cdn/nginx.conf': [
    {
      id: 'cdn-cache-zone',
      match: '  proxy_cache_path',
      spanLines: 1,
      title: 'Edge Cache Storage Zone',
      body: 'Allocates a 10MB in-memory index (edge_cache) pointing to cached HTTP responses on Nginx disk. [[cdn-edge-cache|Edge caching]] lets repeat GET requests finish right here without touching the backend.',
      wikiSlugs: ['cdn-edge-cache', 'caching-layers-compared'],
    },
    {
      id: 'cdn-rate-limit',
      match: '  limit_req_zone',
      spanLines: 2,
      title: 'Per-IP Rate Limiting Rules (429)',
      body: 'Tracks requests per client IP ($binary_remote_addr) at 5 requests/second. Setting limit_req_status 429 ensures blocked traffic receives [[rate-limiting|HTTP 429 Too Many Requests]] instead of Nginx’s default 503.',
      wikiSlugs: ['rate-limiting'],
    },
    {
      id: 'cdn-429-handler',
      match: '    location @rate_limited {',
      endMatch: '    }',
      title: 'Custom JSON Response for Rate-Limited Requests',
      body: 'When a client triggers 429, Nginx runs this block: adds CORS headers so browser fetch() can read the error, and returns JSON showing hops: ["client", "cdn"]—proving the request stopped at the edge.',
      wikiSlugs: ['rate-limiting', 'client-server-http'],
      codeLinks: [{ path: 'web/src/App.jsx', anchor: 'app-cdn-hit-override', label: 'web/src/App.jsx' }],
    },
    {
      id: 'cdn-items-cache',
      match: '    location /api/items {',
      beforeMatch: '    location / {',
      title: 'Edge Caching + Bypass Support for /api/items',
      body: 'Caches 200 OK GET responses for 10 seconds and sets the X-Edge-Cache header (HIT, MISS, or BYPASS). The proxy_cache_bypass $arg_bypass_cdn line is what powers [[bypass-cdn|Bypassing the CDN]] when ?bypass_cdn=1 is in the URL.',
      wikiSlugs: ['cdn-edge-cache', 'bypass-cdn'],
      codeLinks: [{ path: 'infra/lb/nginx.conf', anchor: 'lb-upstream', label: 'infra/lb/nginx.conf' }],
    },
    {
      id: 'cdn-fallback',
      match: '    location / {',
      beforeMatch: '  }',
      title: 'Uncached Pass-Through (Jobs, GraphQL & Writes)',
      body: 'Routes POST writes, /api/jobs, and [[graphql-vs-rest|POST /graphql]] straight to the Load Balancer with proxy_cache off while still enforcing rate limits and CORS headers (including Apollo headers).',
      wikiSlugs: ['graphql-vs-rest', 'rate-limiting'],
      codeLinks: [{ path: 'web/src/apolloClient.js', anchor: 'apollo-net-tracker', label: 'web/src/apolloClient.js' }],
    },
  ],

  'infra/lb/nginx.conf': [
    {
      id: 'lb-upstream',
      match: '  upstream api_cluster {',
      endMatch: '  }',
      title: 'API Replica Pool & Passive Health Checks',
      body: 'Lists all 3 [[stateless-scaling|stateless API replicas]] for round-robin balancing. max_fails=2 fail_timeout=10s tells Nginx: if a replica fails twice, stop sending it traffic for 10 seconds before trying it again.',
      wikiSlugs: ['load-balancer', 'health-checks-failover', 'stateless-scaling'],
      codeLinks: [{ path: 'docker-compose.yml', anchor: 'dc-apis', label: 'docker-compose.yml' }],
    },
    {
      id: 'lb-health',
      match: '    location = /lb-health {',
      endMatch: '    }',
      title: 'Load Balancer Liveness Endpoint',
      body: 'A tiny dedicated health endpoint polled by the Control Plane so the UI knows the Load Balancer container itself is alive even if all API replicas behind it are down.',
      wikiSlugs: ['health-checks-failover'],
      codeLinks: [{ path: 'services/control-plane/server.js', anchor: 'cp-status-poll', label: 'services/control-plane/server.js' }],
    },
    {
      id: 'lb-failover',
      match: '      # Retry on healthy replicas',
      endMatch: 'add_header X-Upstream-Server',
      title: 'Automatic In-Flight Retry & Failover',
      body: 'If the chosen API node returns 502, 503 (simulated crash), or 504, Nginx does NOT return that error to the user—it silently retries up to 3 times on healthy replicas so the client still gets 200 OK.',
      wikiSlugs: ['health-checks-failover', 'load-balancer'],
      codeLinks: [{ path: 'services/api/server.js', anchor: 'api-chaos-gate', label: 'services/api/server.js' }],
    },
  ],

  'infra/postgres/init.sql': [
    {
      id: 'pg-items-table',
      match: 'CREATE TABLE IF NOT EXISTS items',
      endMatch: ');',
      title: 'Catalog Items Table (Source of Truth)',
      body: 'Defines the durable items table in [[relational-database|PostgreSQL]]. Caches in Redis and Apollo Client only hold temporary copies of rows stored here.',
      wikiSlugs: ['relational-database'],
    },
    {
      id: 'pg-jobs-table',
      match: 'CREATE TABLE IF NOT EXISTS jobs',
      endMatch: ');',
      title: 'Async Background Jobs Table',
      body: 'Tracks every job enqueued via POST /api/jobs through its lifecycle: PENDING -> PROCESSING -> COMPLETED (or FAILED), including attempt counts.',
      wikiSlugs: ['message-queues', 'background-workers'],
      codeLinks: [
        { path: 'services/api/server.js', anchor: 'api-enqueue-job', label: 'services/api/server.js' },
        { path: 'services/worker/worker.js', anchor: 'worker-handle-msg', label: 'services/worker/worker.js' },
      ],
    },
    {
      id: 'pg-seed-data',
      match: 'INSERT INTO items',
      endMatch: 'ON CONFLICT (id) DO NOTHING;',
      title: 'Initial Seed Data (Items #1–#5)',
      body: 'Pre-populates 5 system-design items on fresh database initialization so you can immediately trigger reads, writes, and cache experiments.',
      wikiSlugs: ['relational-database'],
    },
  ],

  'services/api/server.js': [
    {
      id: 'api-chaos-state',
      match: 'const chaos = {',
      spanLines: 4,
      title: 'In-Memory Chaos Fault State',
      body: 'Holds per-replica fault toggles: down (simulates a 503 crash) and dbLatencyMs (adds artificial delay before Postgres queries to simulate [[database-latency|database bottlenecks]]).',
      wikiSlugs: ['database-latency', 'health-checks-failover'],
      codeLinks: [{ path: 'services/control-plane/server.js', anchor: 'cp-chaos-proxy', label: 'services/control-plane/server.js' }],
    },
    {
      id: 'api-query-db',
      match: 'async function queryDb',
      endMatch: '}',
      title: 'Measured Database Query Helper',
      body: 'Applies any injected dbLatencyMs delay and measures exact wall-clock milliseconds spent querying Postgres so the frontend can highlight slow DB edges in red.',
      wikiSlugs: ['database-latency', 'relational-database'],
    },
    {
      id: 'api-chaos-gate',
      match: "app.use(['/api', '/graphql']",
      endMatch: '});',
      title: 'Simulated Crash Gate (503 Service Unavailable)',
      body: 'Runs before every REST and GraphQL route. If chaos.down is true, it immediately returns 503—allowing the [[load-balancer|Nginx Load Balancer]] to detect the failure and fail over to healthy replicas.',
      wikiSlugs: ['health-checks-failover', 'client-server-http'],
      codeLinks: [{ path: 'infra/lb/nginx.conf', anchor: 'lb-failover', label: 'infra/lb/nginx.conf' }],
    },
    {
      id: 'api-cache-aside',
      match: "app.get('/api/items/:id'",
      beforeMatch: "app.post('/api/items'",
      title: 'Cache-Aside Read Pattern (Redis -> Postgres)',
      body: 'Checks [[redis-cache-aside|Redis]] first for key item:<id>. On a HIT, returns immediately in ~1ms. On a MISS, queries PostgreSQL, saves the result in Redis with a 30s TTL, and records exact redisMs and postgresMs timings.',
      wikiSlugs: ['redis-cache-aside', 'caching-layers-compared'],
      codeLinks: [{ path: 'services/api/graphql.js', anchor: 'gql-item-resolver', label: 'services/api/graphql.js' }],
    },
    {
      id: 'api-write-invalidate',
      match: "app.post('/api/items'",
      beforeMatch: "app.post('/api/jobs'",
      title: 'Database Write + Redis Cache Invalidation',
      body: 'Updates or inserts the item in PostgreSQL, then immediately deletes item:<id> from Redis ([[cache-invalidation|cache invalidation]]) so the next read fetches fresh data instead of stale cached values.',
      wikiSlugs: ['cache-invalidation', 'relational-database'],
    },
    {
      id: 'api-enqueue-job',
      match: "app.post('/api/jobs'",
      beforeMatch: "app.get('/api/jobs'",
      title: 'Async Job Ingestion (202 Accepted -> RabbitMQ)',
      body: 'Saves a PENDING job row in Postgres, publishes a persistent message to RabbitMQ’s jobs_queue, and responds with [[message-queues|202 Accepted]] in milliseconds without waiting for the worker.',
      wikiSlugs: ['message-queues', 'background-workers'],
      codeLinks: [{ path: 'services/worker/worker.js', anchor: 'worker-handle-msg', label: 'services/worker/worker.js' }],
    },
    {
      id: 'api-graphql-mount',
      match: 'async function start()',
      spanLines: 14,
      title: 'Mounting Apollo GraphQL at /graphql',
      body: 'Starts [[graphql-vs-rest|Apollo Server]] using the same Redis client, queryDb helper, and chaos stats, then mounts it on /graphql alongside REST routes.',
      wikiSlugs: ['graphql-vs-rest', 'apollo-client-cache'],
      codeLinks: [{ path: 'services/api/graphql.js', anchor: 'gql-typedefs', label: 'services/api/graphql.js' }],
    },
  ],

  'services/api/graphql.js': [
    {
      id: 'gql-typedefs',
      match: 'const typeDefs =',
      endMatch: '`;',
      title: 'GraphQL Schema Definition (SDL)',
      body: 'Declares the exact types, queries (item, items), and mutations (updateItem) clients can request—plus TraceMeta so GraphQL responses return the same per-hop timings as REST.',
      wikiSlugs: ['graphql-vs-rest'],
      codeLinks: [{ path: 'web/src/apolloClient.js', anchor: 'apollo-queries', label: 'web/src/apolloClient.js' }],
    },
    {
      id: 'gql-item-resolver',
      match: '      item: async',
      beforeMatch: '      items: async',
      title: 'GraphQL Query.item Resolver (Shared Redis Cache)',
      body: 'Even though the client talks GraphQL, the backend resolver still uses the exact same [[redis-cache-aside|Redis cache-aside]] and PostgreSQL query pipeline—proving GraphQL sits at the API boundary, not in place of your database.',
      wikiSlugs: ['graphql-vs-rest', 'redis-cache-aside'],
      codeLinks: [{ path: 'services/api/server.js', anchor: 'api-cache-aside', label: 'services/api/server.js' }],
    },
    {
      id: 'gql-mutation-resolver',
      match: '    Mutation: {',
      beforeMatch: '  return new ApolloServer',
      title: 'GraphQL Mutation + Backend Cache Invalidation',
      body: 'Updates the item in Postgres and deletes the key from Redis. Note that clearing Redis does not clear a browser’s private [[apollo-client-cache|Apollo InMemoryCache]] unless the mutation returns updated data or the client refetches.',
      wikiSlugs: ['cache-invalidation', 'apollo-client-cache'],
    },
  ],

  'services/worker/worker.js': [
    {
      id: 'worker-chaos-state',
      match: 'const chaos = {',
      spanLines: 5,
      title: 'Worker Chaos & Speed Controls',
      body: 'Controls whether the worker is paused, its simulated random failure percentage (failRate), and how long each job takes (1500ms default).',
      wikiSlugs: ['background-workers'],
    },
    {
      id: 'worker-handle-msg',
      match: 'async function handleMessage',
      beforeMatch: 'async function startConsuming',
      title: 'Processing Jobs with ACK / NACK Reliability',
      body: 'Marks the job PROCESSING in Postgres, waits workDurationMs, and either marks it COMPLETED + ack(msg), or simulates a failure + nack(msg, false, true) so RabbitMQ requeues the job instead of losing it.',
      wikiSlugs: ['background-workers', 'message-queues'],
      codeLinks: [{ path: 'services/api/server.js', anchor: 'api-enqueue-job', label: 'services/api/server.js' }],
    },
    {
      id: 'worker-pause-resume',
      match: 'async function startConsuming',
      beforeMatch: 'async function connectRabbitMQ',
      title: 'Pausing & Resuming Consumption Safely',
      body: 'Calling channel.cancel(tag) cleanly detaches the consumer so new messages accumulate in RabbitMQ’s ready count instead of staying trapped in worker memory.',
      wikiSlugs: ['background-workers', 'message-queues'],
    },
    {
      id: 'worker-prefetch',
      match: '      const ch = await conn.createChannel()',
      spanLines: 8,
      title: 'Fair Dispatch with channel.prefetch(1)',
      body: 'Tells RabbitMQ to deliver only 1 unacknowledged message at a time to this worker, creating healthy [[background-workers|backpressure]] so the worker never gets overwhelmed.',
      wikiSlugs: ['background-workers'],
    },
  ],

  'services/control-plane/server.js': [
    {
      id: 'cp-file-reader',
      match: "app.get('/control/files'",
      beforeMatch: "app.get('/control/status'",
      title: 'Read-Only Workspace File Reader',
      body: 'Safely resolves requested repo paths against WORKSPACE_DIR (/workspace), blocks .git, node_modules, .env, and path traversal, and serves raw file contents directly from disk.',
      wikiSlugs: ['client-server-http'],
    },
    {
      id: 'cp-status-poll',
      match: "app.get('/control/status'",
      beforeMatch: "app.post('/control/chaos/flush-redis'",
      title: 'Live Multi-Tier Health & Metrics Aggregator',
      body: 'Polls CDN, LB, api-1..3, Worker, Redis (keys/hits/misses), Postgres (item & job counts), and RabbitMQ Management API concurrently every time the UI refreshes.',
      wikiSlugs: ['health-checks-failover'],
      codeLinks: [{ path: 'infra/lb/nginx.conf', anchor: 'lb-health', label: 'infra/lb/nginx.conf' }],
    },
    {
      id: 'cp-chaos-proxy',
      match: "app.post('/control/chaos'",
      beforeMatch: "app.post('/control/chaos/reset'",
      title: 'Browser-Safe Chaos Dispatcher',
      body: 'Forwards UI fault buttons (crash api-1, inject DB latency, pause worker, flush Redis) to internal Docker service endpoints without needing Docker socket access.',
      wikiSlugs: ['health-checks-failover', 'cache-invalidation'],
    },
  ],

  'web/src/apolloClient.js': [
    {
      id: 'apollo-net-tracker',
      match: 'let networkFetchCount = 0;',
      spanLines: 10,
      title: 'Network vs. Memory Cache Detector',
      body: 'A lightweight ApolloLink that increments a counter only when an operation actually goes out over HTTP to http://localhost:8080/graphql—proving when [[apollo-client-cache|Apollo InMemoryCache]] answered in 0ms without touching the network.',
      wikiSlugs: ['apollo-client-cache', 'caching-layers-compared'],
      codeLinks: [{ path: 'web/src/App.jsx', anchor: 'app-gql-read', label: 'web/src/App.jsx' }],
    },
    {
      id: 'apollo-inmemory-cache',
      match: 'export const apolloClient',
      endMatch: '});',
      title: 'Frontend Browser InMemoryCache',
      body: 'Configures Apollo Client’s normalized browser RAM cache using id as the key field for Item objects. Unlike [[redis-cache-aside|Redis]], this lives strictly inside this single browser tab.',
      wikiSlugs: ['apollo-client-cache', 'caching-layers-compared'],
      codeLinks: [{ path: 'infra/cdn/nginx.conf', anchor: 'cdn-fallback', label: 'infra/cdn/nginx.conf' }],
    },
    {
      id: 'apollo-queries',
      match: 'export const GET_ITEM_QUERY',
      beforeMatch: 'export function getNetworkFetchCount',
      title: 'GraphQL Query & Mutation Operations',
      body: 'Typed GraphQL documents sent to Apollo Server on /graphql, requesting both the Item fields and trace meta timings in a single round-trip.',
      wikiSlugs: ['graphql-vs-rest'],
      codeLinks: [{ path: 'services/api/graphql.js', anchor: 'gql-typedefs', label: 'services/api/graphql.js' }],
    },
    {
      id: 'apollo-snapshot',
      match: 'export function getApolloCacheSnapshot',
      spanLines: 15,
      title: 'Live Cache Inspector & Reset Helpers',
      body: 'Extracts normalized Item:* records from browser RAM for display inside the Browser Client Inspector, and exposes clearStore() to wipe the frontend cache on demand.',
      wikiSlugs: ['apollo-client-cache', 'cache-invalidation'],
    },
  ],

  'web/src/App.jsx': [
    {
      id: 'app-breakdown',
      match: 'function buildTraceBreakdown',
      beforeMatch: 'export default function App()',
      title: 'Per-Hop Timing & Bottleneck Calculator',
      body: 'Splits total client latency into Edge/LB, Redis, Postgres, and RabbitMQ segments, maps timings onto graph edges, and flags any single step taking >=100ms and >=50% of total time as the [[database-latency|bottleneck]].',
      wikiSlugs: ['database-latency', 'caching-layers-compared'],
    },
    {
      id: 'app-cdn-hit-override',
      match: "        if (edgeCache === 'HIT')",
      spanLines: 8,
      title: 'Accurate CDN Edge HIT Hop Override',
      body: 'Because the CDN replays the original JSON body (which still mentions api-* in meta.hops), checking the live X-Edge-Cache header ensures a CDN HIT accurately animates only client -> cdn.',
      wikiSlugs: ['cdn-edge-cache', 'bypass-cdn'],
      codeLinks: [{ path: 'infra/cdn/nginx.conf', anchor: 'cdn-items-cache', label: 'infra/cdn/nginx.conf' }],
    },
    {
      id: 'app-gql-read',
      match: '  const handleGraphQLRead = async',
      beforeMatch: '  const handleClearApolloCache',
      title: 'GraphQL Read & 0ms Apollo Cache Trace',
      body: 'Runs apolloClient.query() and compares networkFetchCount before/after. If zero network requests occurred, logs a cyan 0ms APOLLO HIT confined to the Browser Client node.',
      wikiSlugs: ['apollo-client-cache', 'graphql-vs-rest'],
      codeLinks: [{ path: 'web/src/apolloClient.js', anchor: 'apollo-net-tracker', label: 'web/src/apolloClient.js' }],
    },
    {
      id: 'app-hash-routing',
      match: '  // Render the System Design Wiki',
      beforeMatch: '  return (',
      title: 'Hash-Based Routing (#/docs & #/code)',
      body: 'Routes #/docs/<slug> to the System Design Wiki and #/code?path=... to this Read-Only Annotated Code Viewer so clicking "More info" opens cleanly in a new browser tab.',
      wikiSlugs: ['client-server-http'],
    },
  ],
};

export function resolveFileBlocks(content, filePath) {
  const lines = (content || '').split(/\r?\n/);
  const definitions = CODE_ANNOTATIONS[filePath] || [];
  const resolved = [];
  let cursor = 0; // 0-indexed search start so blocks never overlap

  for (const def of definitions) {
    let startIdx = -1;
    for (let i = cursor; i < lines.length; i += 1) {
      if (lines[i].includes(def.match)) {
        startIdx = i;
        break;
      }
    }
    if (startIdx === -1) continue;

    let endIdx = startIdx;
    if (def.beforeMatch) {
      for (let i = startIdx + 1; i < lines.length; i += 1) {
        if (lines[i].includes(def.beforeMatch)) {
          endIdx = i - 1;
          break;
        }
      }
      // Trim trailing blank lines before the next block
      while (endIdx > startIdx && lines[endIdx].trim() === '') {
        endIdx -= 1;
      }
    } else if (def.endMatch) {
      for (let i = startIdx + 1; i < lines.length; i += 1) {
        if (lines[i].includes(def.endMatch)) {
          endIdx = i;
          break;
        }
      }
    } else if (def.spanLines) {
      endIdx = Math.min(lines.length - 1, startIdx + def.spanLines - 1);
    }

    resolved.push({
      startLine: startIdx + 1,
      endLine: endIdx + 1,
      annotation: def,
    });
    cursor = endIdx + 1;
  }

  const blocks = [];
  let currentLine = 1;

  for (const item of resolved) {
    if (item.startLine > currentLine) {
      blocks.push({
        type: 'plain',
        startLine: currentLine,
        endLine: item.startLine - 1,
      });
    }
    blocks.push({
      type: 'annotated',
      startLine: item.startLine,
      endLine: item.endLine,
      annotation: item.annotation,
    });
    currentLine = item.endLine + 1;
  }

  if (currentLine <= lines.length) {
    blocks.push({
      type: 'plain',
      startLine: currentLine,
      endLine: lines.length,
    });
  }

  return { lines, blocks };
}
