export const TUTORIALS = [
  {
    id: 'node-crash',
    name: '1. API Node Crash & Failover',
    subtitle: 'See Nginx passive health checks route around a crashed replica with zero downtime.',
    steps: [
      {
        id: 'select-api1',
        title: 'Inspect API Replica 1',
        instruction: 'Click the "api-1" node on the architecture diagram to open its Inspector Drawer.',
        why: 'Every API replica is stateless and exposes health/chaos controls for live failure testing.',
        docSlug: 'stateless-scaling',
        extraDocs: [{ slug: 'client-server-http', label: 'HTTP & Status Codes' }],
        evaluate: ({ selectedNodeId }) => {
          const completed = selectedNodeId === 'api-1';
          return {
            completed,
            target: completed ? null : { type: 'node', id: 'api-1' },
            observation: completed
              ? 'Inspector opened on api-1. Next we will simulate a crash on this replica.'
              : null,
          };
        },
      },
      {
        id: 'crash-api1',
        title: 'Crash api-1 (503)',
        instruction:
          'Open the "Metrics & Chaos" tab and click "Simulate Crash on api-1 (503)".',
        why: 'Simulating a 503 outage lets you watch how the Nginx Load Balancer reacts without stopping containers.',
        docSlug: 'health-checks-failover',
        extraDocs: [{ slug: 'client-server-http', label: 'What 503 Means' }],
        quickAction: { label: 'Crash api-1 for me', type: 'crash-api-1' },
        evaluate: ({ status, selectedNodeId, inspectorTab }) => {
          const isDown = status?.apis?.['api-1']?.healthy === false;
          let target = null;
          if (!isDown) {
            if (selectedNodeId !== 'api-1') target = { type: 'node', id: 'api-1' };
            else if (inspectorTab !== 'metrics') target = { type: 'inspector', id: 'tab-metrics' };
            else target = { type: 'inspector', id: 'chaos-crash-api-1' };
          }
          return {
            completed: isDown,
            target,
            observation: isDown
              ? 'api-1 is now DOWN (returning HTTP 503). Traffic sent to the cluster will test LB failover.'
              : null,
          };
        },
      },
      {
        id: 'test-failover',
        title: 'Verify Zero-Downtime Failover',
        instruction:
          'Check "Bypass CDN" and click "Send Read (GET)" twice (or "Traffic Burst (20x)") to hit the Load Balancer.',
        why: 'Bypassing the CDN ensures requests reach the Load Balancer so it hits api-1, retries on a healthy node, and marks api-1 failed.',
        docSlug: 'bypass-cdn',
        extraDocs: [
          { slug: 'health-checks-failover', label: 'Healthy Node Networks' },
          { slug: 'load-balancer', label: 'Load Balancer' },
        ],
        evaluate: ({ status, bypassCdn, newTraces }) => {
          const isDown = status?.apis?.['api-1']?.healthy === false;
          const goodRead = newTraces.find(
            (t) =>
              t.method === 'GET' &&
              t.status === 200 &&
              t.handledBy !== 'cdn' &&
              t.handledBy !== 'api-1'
          );
          const completed = Boolean(isDown && goodRead);
          let target = null;
          if (!completed) {
            target = !bypassCdn
              ? { type: 'button', id: 'bypass-cdn' }
              : { type: 'button', id: 'send-read' };
          }
          return {
            completed,
            target,
            observation: completed
              ? `200 OK served by ${goodRead.handledBy} in ${goodRead.totalMs}ms even though api-1 is crashed!`
              : null,
          };
        },
      },
      {
        id: 'inspect-lb',
        title: 'Inspect Load Balancer Failover Config',
        instruction:
          'Click the "Load Balancer" (lb) node and switch to the "Source / Config" tab to inspect infra/lb/nginx.conf.',
        why: 'max_fails=2 fail_timeout=10s and proxy_next_upstream http_503 are the exact directives enabling passive failover.',
        docSlug: 'load-balancer',
        extraDocs: [{ slug: 'health-checks-failover', label: 'Passive Health Checks' }],
        quickAction: { label: 'Open lb/nginx.conf', type: 'inspect-lb-source' },
        evaluate: ({ selectedNodeId, inspectorTab }) => {
          const completed = selectedNodeId === 'lb' && inspectorTab === 'source';
          let target = null;
          if (!completed) {
            target =
              selectedNodeId !== 'lb'
                ? { type: 'node', id: 'lb' }
                : { type: 'inspector', id: 'tab-source' };
          }
          return {
            completed,
            target,
            observation: completed
              ? 'Viewing live infra/lb/nginx.conf — check upstream api_cluster (max_fails=2) and proxy_next_upstream http_503.'
              : null,
          };
        },
      },
    ],
  },
  {
    id: 'cold-cache',
    name: '2. Cold Cache Spike & DB Latency',
    subtitle: 'Compare a 500ms Postgres cold-cache MISS against a sub-10ms Redis HIT.',
    steps: [
      {
        id: 'inject-cold-cache',
        title: 'Flush Redis & Slow Down Postgres',
        instruction:
          'Click "Apply Cold-Cache Setup" below (or flush Redis, set 500ms DB delay on APIs, and check Bypass CDN).',
        why: 'A wiped cache combined with slow database queries simulates a real-world cache stampede / cold-start spike.',
        docSlug: 'cache-invalidation',
        extraDocs: [
          { slug: 'bypass-cdn', label: 'Bypassing the CDN' },
          { slug: 'database-latency', label: 'DB Bottlenecks' },
        ],
        quickAction: { label: 'Apply Cold-Cache Setup', type: 'setup-cold-cache' },
        evaluate: ({ status, bypassCdn }) => {
          const keysZero = (status?.redis?.keys ?? 1) === 0;
          const hasDelay = Object.values(status?.apis || {}).some(
            (a) => (a?.chaos?.dbLatencyMs || 0) >= 300
          );
          const completed = Boolean(keysZero && hasDelay && bypassCdn);
          return {
            completed,
            target: completed ? null : { type: 'node', id: 'redis' },
            observation: completed
              ? 'Redis is empty (0 keys), DB delay is active, and Bypass CDN is enabled. Ready for a cold read.'
              : null,
          };
        },
      },
      {
        id: 'read-miss',
        title: 'Trigger a Cold-Cache MISS',
        instruction: 'Click "Send Read (GET)" once and watch the edge latency labels on the graph.',
        why: 'With Redis empty, the API falls back to Postgres, pays the full 500ms delay, and populates Redis (30s TTL).',
        docSlug: 'redis-cache-aside',
        extraDocs: [
          { slug: 'database-latency', label: 'Bottlenecks' },
          { slug: 'relational-database', label: 'PostgreSQL' },
        ],
        evaluate: ({ newTraces }) => {
          const miss = newTraces.find(
            (t) => t.method === 'GET' && t.status === 200 && t.appCache === 'MISS'
          );
          return {
            completed: Boolean(miss),
            target: miss ? null : { type: 'button', id: 'send-read' },
            observation: miss
              ? `Cache MISS (${miss.totalMs}ms total, Postgres: ${miss.timings?.postgresMs ?? '?'}ms) via ${miss.handledBy}. Look at the thick red bottleneck edge!`
              : null,
          };
        },
      },
      {
        id: 'read-hit',
        title: 'Observe a Warm Redis HIT',
        instruction: 'Immediately click "Send Read (GET)" a second time for the same item.',
        why: 'The previous MISS populated Redis, so this request never touches Postgres.',
        docSlug: 'redis-cache-aside',
        extraDocs: [{ slug: 'caching-layers-compared', label: '3 Caching Layers' }],
        evaluate: ({ newTraces }) => {
          const hit = newTraces.find(
            (t) => t.method === 'GET' && t.status === 200 && t.appCache === 'HIT'
          );
          return {
            completed: Boolean(hit),
            target: hit ? null : { type: 'button', id: 'send-read' },
            observation: hit
              ? `Cache HIT in ${hit.totalMs}ms (Redis: ${hit.timings?.redisMs ?? 0}ms, Postgres: 0ms) — ~50x faster!`
              : null,
          };
        },
      },
      {
        id: 'write-invalidate',
        title: 'Invalidate Cache via Write',
        instruction: 'Click "Send Write (POST)" to update the item and invalidate its Redis key.',
        why: 'Explicitly deleting item:<id> on write prevents stale reads inside the API tier (try one more Read afterward!).',
        docSlug: 'cache-invalidation',
        extraDocs: [{ slug: 'relational-database', label: 'Source of Truth' }],
        evaluate: ({ newTraces }) => {
          const write = newTraces.find(
            (t) => t.method === 'POST' && t.path === '/api/items' && t.appCache === 'INVALIDATED'
          );
          return {
            completed: Boolean(write),
            target: write ? null : { type: 'button', id: 'send-write' },
            observation: write
              ? `Write completed (${write.totalMs}ms) and invalidated Redis. The next Read will repopulate the cache.`
              : null,
          };
        },
      },
    ],
  },
  {
    id: 'worker-outage',
    name: '3. Worker Outage & Backpressure',
    subtitle: 'Pause the background worker, pile up jobs in RabbitMQ, then drain the backlog.',
    steps: [
      {
        id: 'pause-worker',
        title: 'Pause the Background Worker',
        instruction:
          'Click the "Worker" node, open "Metrics & Chaos", and click "Pause Worker Consumer".',
        why: 'Cancelling the AMQP consumer simulates a hung or redeploying worker without dropping messages.',
        docSlug: 'background-workers',
        extraDocs: [{ slug: 'message-queues', label: 'Message Queues' }],
        quickAction: { label: 'Pause Worker for me', type: 'pause-worker' },
        evaluate: ({ status, selectedNodeId, inspectorTab }) => {
          const paused = Boolean(status?.worker?.paused);
          let target = null;
          if (!paused) {
            if (selectedNodeId !== 'worker') target = { type: 'node', id: 'worker' };
            else if (inspectorTab !== 'metrics') target = { type: 'inspector', id: 'tab-metrics' };
            else target = { type: 'inspector', id: 'chaos-pause-worker' };
          }
          return {
            completed: paused,
            target,
            observation: paused
              ? 'Worker consumer is PAUSED. New jobs will buffer safely in RabbitMQ.'
              : null,
          };
        },
      },
      {
        id: 'enqueue-backlog',
        title: 'Enqueue 3 Async Jobs',
        instruction: 'Click "Enqueue Job (Async)" 3 times while the worker is paused.',
        why: 'Notice the API responds immediately with 202 Accepted while RabbitMQ absorbs the backlog.',
        docSlug: 'message-queues',
        extraDocs: [{ slug: 'client-server-http', label: '202 Accepted' }],
        evaluate: ({ status, newTraces }) => {
          const jobCount = newTraces.filter(
            (t) => t.method === 'POST' && t.path === '/api/jobs' && t.status === 202
          ).length;
          const ready = status?.rabbitmq?.messagesReady ?? 0;
          const completed = jobCount >= 3;
          return {
            completed,
            target: completed ? null : { type: 'button', id: 'enqueue-job' },
            observation:
              jobCount > 0
                ? `Enqueued ${jobCount}/3 jobs (fast 202 Accepted). RabbitMQ queue depth: ${ready} ready.`
                : null,
          };
        },
      },
      {
        id: 'resume-worker',
        title: 'Resume the Worker Consumer',
        instruction: 'In the Worker Inspector ("Metrics & Chaos"), click "Resume Worker Consumer".',
        why: 'Re-attaching the consumer starts draining durable messages at prefetch=1 concurrency.',
        docSlug: 'background-workers',
        quickAction: { label: 'Resume Worker', type: 'resume-worker' },
        evaluate: ({ status, selectedNodeId, inspectorTab }) => {
          const resumed = status?.worker?.paused === false;
          let target = null;
          if (!resumed) {
            if (selectedNodeId !== 'worker') target = { type: 'node', id: 'worker' };
            else if (inspectorTab !== 'metrics') target = { type: 'inspector', id: 'tab-metrics' };
            else target = { type: 'inspector', id: 'chaos-pause-worker' };
          }
          return {
            completed: resumed,
            target,
            observation: resumed
              ? 'Worker resumed! Watch the purple RabbitMQ → Worker → Postgres edges animate as the backlog drains.'
              : null,
          };
        },
      },
      {
        id: 'watch-drain',
        title: 'Observe Queue Drain to Postgres',
        instruction: 'Watch RabbitMQ drain to 0 ready while Postgres job statuses reach COMPLETED.',
        why: 'Decoupling ingestion (202) from execution (1.5s/job) keeps user-facing latency flat during spikes.',
        docSlug: 'background-workers',
        extraDocs: [{ slug: 'relational-database', label: 'PostgreSQL Durability' }],
        evaluate: ({ status, hadBacklogInStep }) => {
          const ready = status?.rabbitmq?.messagesReady ?? 0;
          const unacked = status?.rabbitmq?.messagesUnacked ?? 0;
          const processed = status?.worker?.stats?.processed ?? 0;
          const paused = Boolean(status?.worker?.paused);
          const drained = !paused && ready === 0 && unacked === 0 && (hadBacklogInStep || processed > 0);
          return {
            completed: drained,
            target: null,
            observation: drained
              ? `Backlog drained! RabbitMQ ready: 0 • Worker completed: ${processed} jobs.`
              : `Draining queue... ${ready} ready, ${unacked} in-flight (${processed} completed).`,
          };
        },
      },
    ],
  },
  {
    id: 'rate-limit',
    name: '4. Edge Rate Limiting (429)',
    subtitle: 'Flood the CDN edge with 20 concurrent requests and inspect Nginx limit_req.',
    steps: [
      {
        id: 'send-burst',
        title: 'Fire a 20x Concurrent Traffic Burst',
        instruction: 'Click "Traffic Burst (20x)" in the top bar.',
        why: 'The CDN allows 5 req/s with a burst of 5; excess requests are rejected at the edge before reaching APIs.',
        docSlug: 'rate-limiting',
        extraDocs: [{ slug: 'cdn-edge-cache', label: 'CDN Edge Protection' }],
        evaluate: ({ newTraces }) => {
          const has429 = newTraces.some((t) => t.status === 429);
          const count429 = newTraces.filter((t) => t.status === 429).length;
          const count200 = newTraces.filter((t) => t.status === 200).length;
          return {
            completed: has429,
            target: has429 ? null : { type: 'button', id: 'traffic-burst' },
            observation: has429
              ? `Burst result: ${count200} passed (200 OK), ${count429} blocked at CDN edge (429 Too Many Requests).`
              : null,
          };
        },
      },
      {
        id: 'inspect-cdn',
        title: 'Inspect CDN Rate-Limit Config',
        instruction:
          'Click the "CDN / Edge" node and open "Source / Config" to inspect infra/cdn/nginx.conf.',
        why: 'limit_req_zone rate=5r/s, burst=5 nodelay, and limit_req_status 429 protect downstream services.',
        docSlug: 'cdn-edge-cache',
        extraDocs: [{ slug: 'rate-limiting', label: 'Rate Limiting' }],
        quickAction: { label: 'Open cdn/nginx.conf', type: 'inspect-cdn-source' },
        evaluate: ({ selectedNodeId, inspectorTab }) => {
          const completed = selectedNodeId === 'cdn' && inspectorTab === 'source';
          let target = null;
          if (!completed) {
            target =
              selectedNodeId !== 'cdn'
                ? { type: 'node', id: 'cdn' }
                : { type: 'inspector', id: 'tab-source' };
          }
          return {
            completed,
            target,
            observation: completed
              ? 'Viewing live infra/cdn/nginx.conf — check limit_req_zone and @rate_limited.'
              : null,
          };
        },
      },
    ],
  },
  {
    id: 'stateless-scaling',
    name: '5. Stateless Round-Robin Scaling',
    subtitle: 'Verify traffic distributes evenly across api-1, api-2, and api-3.',
    steps: [
      {
        id: 'reset-clean',
        title: 'Restore Healthy Cluster & Bypass CDN',
        instruction: 'Click "Reset" in the top bar (so all 3 APIs are healthy) and check "Bypass CDN".',
        why: 'With all replicas healthy and CDN bypassed, every read reaches the Load Balancer.',
        docSlug: 'bypass-cdn',
        extraDocs: [{ slug: 'health-checks-failover', label: 'Healthy Node Network' }],
        quickAction: { label: 'Reset All Faults', type: 'reset-clean' },
        evaluate: ({ status, bypassCdn }) => {
          const allHealthy = ['api-1', 'api-2', 'api-3'].every(
            (id) => status?.apis?.[id]?.healthy !== false
          );
          const completed = Boolean(allHealthy && bypassCdn);
          let target = null;
          if (!completed) {
            target = !allHealthy
              ? { type: 'button', id: 'reset-faults' }
              : { type: 'button', id: 'bypass-cdn' };
          }
          return {
            completed,
            target,
            observation: completed
              ? 'All 3 API replicas are healthy and CDN is bypassed.'
              : null,
          };
        },
      },
      {
        id: 'observe-rr',
        title: 'Observe Round-Robin Across 3 Replicas',
        instruction: 'Click "Send Read (GET)" 3 times and watch "Handled By" in the Trace Log.',
        why: 'Because API servers hold no local session state, any replica can serve any request identically.',
        docSlug: 'stateless-scaling',
        extraDocs: [{ slug: 'load-balancer', label: 'Round-Robin Routing' }],
        evaluate: ({ newTraces }) => {
          const apiReads = newTraces.filter(
            (t) => t.method === 'GET' && t.status === 200 && t.handledBy.startsWith('api-')
          );
          const replicas = [...new Set(apiReads.map((t) => t.handledBy))];
          const completed = apiReads.length >= 3;
          return {
            completed,
            target: completed ? null : { type: 'button', id: 'send-read' },
            observation:
              apiReads.length > 0
                ? `${apiReads.length}/3 reads traced — served by: ${replicas.join(', ')}.`
                : null,
          };
        },
      },
      {
        id: 'inspect-compose',
        title: 'Inspect Replica Definitions',
        instruction:
          'Click "api-1" -> "Source / Config" (or check docker-compose.yml) to see how replicas are configured.',
        why: 'Adding a 4th stateless replica only requires another service entry and upstream line in nginx.conf.',
        docSlug: 'stateless-scaling',
        quickAction: { label: 'Inspect api-1 Source', type: 'inspect-api-source' },
        evaluate: ({ selectedNodeId, inspectorTab }) => {
          const completed = selectedNodeId === 'api-1' && inspectorTab === 'source';
          let target = null;
          if (!completed) {
            target =
              selectedNodeId !== 'api-1'
                ? { type: 'node', id: 'api-1' }
                : { type: 'inspector', id: 'tab-source' };
          }
          return {
            completed,
            target,
            observation: completed
              ? 'Inspecting services/api/server.js — notice NODE_NAME and shared Redis/Postgres clients.'
              : null,
          };
        },
      },
    ],
  },
  {
    id: 'apollo-frontend-cache',
    name: '6. Frontend vs. Backend Cache (Apollo GraphQL)',
    subtitle: 'Compare Apollo Client browser InMemoryCache (0ms) against backend Redis & Postgres.',
    steps: [
      {
        id: 'gql-first-read',
        title: 'Send First GraphQL Query',
        instruction:
          'Click "GraphQL Read" in the top bar (if already cached in Apollo, click "Clear Apollo Cache" first).',
        why: 'The first GraphQL query misses the browser cache, calls POST /graphql on Apollo Server, hits Redis/Postgres, and stores the result in Apollo InMemoryCache.',
        docSlug: 'graphql-vs-rest',
        extraDocs: [{ slug: 'apollo-client-cache', label: 'Apollo Client Cache' }],
        quickAction: { label: 'Clear Apollo Cache', type: 'clear-apollo-cache' },
        evaluate: ({ newTraces }) => {
          const netGql = newTraces.find(
            (t) => t.path.startsWith('/graphql') && t.clientCache === 'MISS' && t.status < 400
          );
          return {
            completed: Boolean(netGql),
            target: netGql ? null : { type: 'button', id: 'graphql-read' },
            observation: netGql
              ? `Network GraphQL request completed in ${netGql.totalMs}ms via ${netGql.handledBy} (Redis: ${netGql.appCache}). Item is now cached in browser RAM!`
              : null,
          };
        },
      },
      {
        id: 'gql-apollo-hit',
        title: 'Observe a 0ms Frontend Cache HIT',
        instruction: 'Click "GraphQL Read" a second time immediately.',
        why: 'With Apollo’s cache-first policy, repeat reads are served straight from browser memory—zero HTTP requests even leave your browser!',
        docSlug: 'apollo-client-cache',
        extraDocs: [{ slug: 'caching-layers-compared', label: '3 Caching Layers' }],
        evaluate: ({ newTraces }) => {
          const hit = newTraces.find((t) => t.clientCache === 'HIT');
          return {
            completed: Boolean(hit),
            target: hit ? null : { type: 'button', id: 'graphql-read' },
            observation: hit
              ? `Apollo Cache HIT in ${hit.totalMs}ms! Only Browser Client lit up—CDN, LB, API, Redis, and Postgres did zero work.`
              : null,
          };
        },
      },
      {
        id: 'flush-redis-compare',
        title: 'Prove Frontend Cache != Backend Cache',
        instruction:
          'Click "Flush Redis (Backend)" below, then click "GraphQL Read" again.',
        why: 'Wiping Redis clears the backend cache for all users, yet your browser still answers from its private Apollo InMemoryCache.',
        docSlug: 'caching-layers-compared',
        extraDocs: [{ slug: 'redis-cache-aside', label: 'Backend Redis Cache' }],
        quickAction: { label: 'Flush Redis (Backend)', type: 'flush-redis' },
        evaluate: ({ status, newTraces }) => {
          const redisEmpty = (status?.redis?.keys ?? 1) === 0;
          const hit = newTraces.find((t) => t.clientCache === 'HIT');
          const completed = Boolean(redisEmpty && hit);
          return {
            completed,
            target: completed
              ? null
              : !redisEmpty
              ? { type: 'node', id: 'redis' }
              : { type: 'button', id: 'graphql-read' },
            observation: completed
              ? 'Still 0ms from Apollo browser memory even with Redis completely empty!'
              : redisEmpty
              ? 'Redis is empty (0 keys). Now click "GraphQL Read" to test browser cache!'
              : null,
          };
        },
      },
      {
        id: 'clear-apollo-cache',
        title: 'Clear Frontend Cache & Refetch',
        instruction:
          'Click "Browser Client" -> "Metrics & Chaos" -> "Clear Apollo Cache" (or use the quick button), then click "GraphQL Read".',
        why: 'Once the browser cache clears (or the user refreshes the tab), the next GraphQL Read must travel back across the network.',
        docSlug: 'apollo-client-cache',
        extraDocs: [{ slug: 'cache-invalidation', label: 'Cache Invalidation' }],
        quickAction: { label: 'Clear Apollo Cache', type: 'clear-apollo-cache' },
        evaluate: ({
          newTraces,
          apolloClearedAtTraceId,
          stepStartTraceId,
          selectedNodeId,
          inspectorTab,
          apolloStats,
        }) => {
          const clearedThisStep =
            apolloClearedAtTraceId > stepStartTraceId ||
            (apolloStats?.snapshot?.itemCount ?? 1) === 0;
          const refetched = newTraces.find(
            (t) =>
              t.id > Math.max(stepStartTraceId, apolloClearedAtTraceId) &&
              t.path.startsWith('/graphql') &&
              t.clientCache === 'MISS'
          );
          let target = null;
          if (!refetched) {
            if (!clearedThisStep) {
              if (selectedNodeId !== 'client') target = { type: 'node', id: 'client' };
              else if (inspectorTab !== 'metrics') target = { type: 'inspector', id: 'tab-metrics' };
              else target = { type: 'inspector', id: 'chaos-clear-apollo' };
            } else {
              target = { type: 'button', id: 'graphql-read' };
            }
          }
          return {
            completed: Boolean(refetched),
            target,
            observation: refetched
              ? `Apollo cache cleared -> GraphQL Read hit the network again (${refetched.totalMs}ms via ${refetched.handledBy}).`
              : clearedThisStep
              ? 'Apollo InMemoryCache is now empty! Click "GraphQL Read" to fetch fresh data from the server.'
              : null,
          };
        },
      },
    ],
  },
];
