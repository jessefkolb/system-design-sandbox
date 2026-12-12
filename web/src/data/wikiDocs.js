export const WIKI_CATEGORIES = [
  'Foundations',
  'Frontend & APIs',
  'Edge & Routing',
  'Caching & Data',
  'Async & Reliability',
];

export const WIKI_DOCS = {
  'client-server-http': {
    slug: 'client-server-http',
    title: 'Clients, Servers & HTTP Requests',
    category: 'Foundations',
    tldr: 'Every web app works by having a Client (your browser) send a structured HTTP message to a Server (a remote program), which sends back data and a status code.',
    analogy:
      'Think of ordering food at a restaurant: you (the Client) place an order from the menu (an HTTP Request), the kitchen (the Server) prepares it, and brings back your meal (an HTTP Response) or tells you an item is sold out (status code 404).',
    sections: [
      {
        heading: 'What happens when you click a button?',
        body: 'When you click "Send Read (GET)" in this sandbox, your browser creates an HTTP request addressed to http://localhost:8080/api/items/1. The verb GET means "read data without changing anything," while POST means "create or update something." Before reaching our application code, that request usually passes through a [[cdn-edge-cache|CDN]] and a [[load-balancer|Load Balancer]].',
      },
      {
        heading: 'Reading HTTP Status Codes like a Pro',
        body: 'Every response begins with a 3-digit status code. 200 OK means it succeeded. 202 Accepted means "I received your request and queued it for later" (common with [[message-queues|message queues]]). 429 means you sent too many requests too fast ([[rate-limiting|rate limiting]]). 503 Service Unavailable means a server is crashed or overloaded (triggering [[health-checks-failover|failover]]).',
      },
      {
        heading: 'Where caches short-circuit the trip',
        body: 'Not every request needs to travel all the way to the [[relational-database|database]]. A [[apollo-client-cache|frontend browser cache]], a [[cdn-edge-cache|CDN edge cache]], or [[redis-cache-aside|Redis]] can answer much earlier—turning a 500ms trip into <5ms.',
      },
    ],
    inThisSandbox: {
      files: ['web/src/App.jsx', 'services/api/server.js'],
      summary:
        'Your React browser UI sends HTTP requests to port 8080 (Nginx CDN), which forwards them across the stack and returns JSON with hop-by-hop trace timings.',
    },
    related: ['graphql-vs-rest', 'caching-layers-compared', 'cdn-edge-cache'],
  },

  'apollo-client-cache': {
    slug: 'apollo-client-cache',
    title: 'Frontend Cache: Apollo Client InMemoryCache',
    category: 'Frontend & APIs',
    tldr: 'A frontend cache stores previously fetched data right inside your browser tab’s RAM so repeat reads take 0ms and make zero network requests.',
    analogy:
      'If you already wrote a friend’s phone number on a sticky note on your desk, you don’t call directory assistance again—you just glance at the sticky note in zero seconds.',
    sections: [
      {
        heading: 'Why cache in the browser at all?',
        body: 'Even the fastest backend [[redis-cache-aside|Redis cache]] still requires your browser to send a request over Wi-Fi/internet, wait for a response, and parse it. With [[graphql-vs-rest|Apollo Client]] configured with InMemoryCache (cache-first policy), the second time your UI asks for Item #1, Apollo checks browser memory first and returns it in 0ms—nothing even leaves your laptop.',
      },
      {
        heading: 'Normalized Caching by ID',
        body: 'Unlike a simple URL cache, Apollo breaks GraphQL responses into individual objects by type and ID (like Item:1, Item:2) and stores them in a flat lookup table in browser memory. If a mutation updates Item:1, Apollo automatically updates every component on screen showing Item:1.',
      },
      {
        heading: 'Frontend Cache vs. Backend Cache',
        body: 'A frontend cache only helps ONE user in ONE browser tab, and disappears when they refresh or clear the store. A backend cache like [[redis-cache-aside|Redis]] or a [[cdn-edge-cache|CDN]] is shared across millions of users. See [[caching-layers-compared|The 3 Caching Layers Compared]] for the full picture.',
      },
    ],
    inThisSandbox: {
      files: ['web/src/apolloClient.js', 'web/src/components/InspectorDrawer.jsx'],
      summary:
        'Click "GraphQL Read" twice to watch a 0ms Apollo HIT light up only the Browser Client node, and click Browser Client -> Metrics & Chaos to inspect or wipe the live InMemoryCache.',
    },
    related: ['caching-layers-compared', 'graphql-vs-rest', 'cache-invalidation'],
  },

  'graphql-vs-rest': {
    slug: 'graphql-vs-rest',
    title: 'GraphQL & Apollo Server vs. REST APIs',
    category: 'Frontend & APIs',
    tldr: 'REST exposes separate URL endpoints per resource (like /api/items/1), while GraphQL exposes a single /graphql endpoint where clients ask for the exact fields they need.',
    analogy:
      'REST is like buying fixed combo meals (#1, #2, #3) from separate counters. GraphQL is like handing one chef a custom checklist of the exact ingredients you want on one plate.',
    sections: [
      {
        heading: 'How REST works in this stack',
        body: 'Our Express API exposes REST routes such as GET /api/items/:id, POST /api/items, and POST /api/jobs. Each URL maps to a specific action, which makes HTTP caching in a [[cdn-edge-cache|CDN]] straightforward because GET URLs make easy cache keys.',
      },
      {
        heading: 'How Apollo GraphQL works in this stack',
        body: 'Our API servers also mount Apollo Server at POST /graphql. The browser uses [[apollo-client-cache|Apollo Client]] to send a typed query asking for item(id: $id). Because GraphQL typically uses POST requests, CDNs bypass caching by default, making client-side caching ([[apollo-client-cache|InMemoryCache]]) and backend caching ([[redis-cache-aside|Redis]]) even more important.',
      },
      {
        heading: 'Shared Backend Infrastructure',
        body: 'Notice that GraphQL does not replace your database or cache—inside the server, Apollo resolvers still call the exact same [[redis-cache-aside|Redis]] and [[relational-database|PostgreSQL]] layers as REST!',
      },
    ],
    inThisSandbox: {
      files: ['services/api/graphql.js', 'services/api/server.js', 'web/src/apolloClient.js'],
      summary:
        'Each api-1..3 container runs both REST (/api/*) and Apollo Server (/graphql) sharing the same Redis, Postgres, and chaos controls.',
    },
    related: ['apollo-client-cache', 'client-server-http', 'redis-cache-aside'],
  },

  'caching-layers-compared': {
    slug: 'caching-layers-compared',
    title: 'The 3 Caching Layers Compared',
    category: 'Caching & Data',
    tldr: 'Modern web apps stack three distinct caches: Browser Cache (closest to user, private), CDN Edge Cache (close to region, shared), and Redis (inside backend, shared & flexible).',
    analogy:
      'Browser cache is snacks in your backpack (instant, just for you). CDN cache is a corner convenience store in your neighborhood (fast, shared by neighbors). Redis is a restaurant’s prep fridge right next to the stove (shared across all chefs, protects the farm/warehouse).',
    sections: [
      {
        heading: 'Layer 1: Frontend Browser Cache (Apollo InMemoryCache)',
        body: 'Lives in browser RAM (~0ms, 0 network hops). Managed by [[apollo-client-cache|Apollo Client]]. Best for avoiding repeat UI fetches while navigating an app. Downside: private to one browser tab and can go stale until refetched or cleared.',
      },
      {
        heading: 'Layer 2: Edge / CDN Cache (Nginx proxy_cache)',
        body: 'Lives on edge servers near users (~1-10ms). Managed by [[cdn-edge-cache|Nginx CDN]]. Best for public, identical GET requests (product pages, static assets) so spikes never touch your servers. Downside: coarse URL-based invalidation (TTL).',
      },
      {
        heading: 'Layer 3: Backend Cache (Redis)',
        body: 'Lives inside your data center next to your [[stateless-scaling|API servers]] (~1-3ms). Managed by [[redis-cache-aside|Redis]]. Best for personalized data, database query results, and fine-grained [[cache-invalidation|invalidation]] whenever data changes.',
      },
    ],
    inThisSandbox: {
      files: ['web/src/apolloClient.js', 'infra/cdn/nginx.conf', 'services/api/server.js'],
      summary:
        'You can test all three layers live: click GraphQL Read twice (Apollo), Send Read twice (CDN), or check Bypass CDN and Send Read twice (Redis).',
    },
    related: ['apollo-client-cache', 'cdn-edge-cache', 'redis-cache-aside'],
  },

  'cdn-edge-cache': {
    slug: 'cdn-edge-cache',
    title: 'CDN & Edge Caching',
    category: 'Edge & Routing',
    tldr: 'A Content Delivery Network (CDN) sits at the very front of your system, caching responses close to users and blocking abusive traffic before it reaches your servers.',
    analogy:
      'Instead of every customer in Seattle flying to a bakery in New York for the same loaf of bread, the bakery stocks a local Seattle storefront with fresh copies every 10 minutes.',
    sections: [
      {
        heading: 'How Edge Caching Saves Your Backend',
        body: 'When a user requests GET /api/items/1, our Nginx CDN checks its local disk/memory cache. On the first request (X-Edge-Cache: MISS), it forwards the request to the [[load-balancer|Load Balancer]]. On repeat requests within 10 seconds (X-Edge-Cache: HIT), the CDN replies directly—the Load Balancer, APIs, Redis, and Postgres do zero work.',
      },
      {
        heading: 'Edge Protection (Rate Limiting & TLS)',
        body: 'Because the CDN is the public front door, it is also the ideal place to enforce [[rate-limiting|rate limits (HTTP 429)]], inspect headers, and absorb traffic spikes.',
      },
      {
        heading: 'Why You Sometimes Need to Bypass It',
        body: 'If you are testing backend failover or Redis latency, an edge HIT hides everything behind the CDN! Read [[bypass-cdn|What "Bypassing the CDN" Means]] to see how ?bypass_cdn=1 works.',
      },
    ],
    inThisSandbox: {
      files: ['infra/cdn/nginx.conf'],
      summary:
        'The cdn Nginx container on port 8080 caches 200 OK GET /api/items responses for 10 seconds and emits the X-Edge-Cache header.',
    },
    related: ['bypass-cdn', 'rate-limiting', 'caching-layers-compared'],
  },

  'bypass-cdn': {
    slug: 'bypass-cdn',
    title: 'What "Bypassing the CDN" Means',
    category: 'Edge & Routing',
    tldr: 'Bypassing the CDN tells the edge cache "do not serve me a saved copy—force this request all the way through to the backend servers."',
    analogy:
      'It’s like telling the neighborhood coffee shop "don’t hand me a pre-poured cup from the carafe—have the barista brew a fresh one in the back so I can see if the espresso machine is working."',
    sections: [
      {
        heading: 'Why would anyone want to bypass a fast cache?',
        body: 'In production, normal users love [[cdn-edge-cache|CDN cache HITs]]. But when you are debugging or running chaos experiments—like crashing api-1 or testing [[redis-cache-aside|Redis]] vs. [[relational-database|Postgres]]—a CDN HIT answers at the front door without ever touching your [[load-balancer|Load Balancer]] or API servers.',
      },
      {
        heading: 'How it works in Nginx',
        body: 'When you check "Bypass CDN" in the top bar, the UI appends ?bypass_cdn=1 to the URL. In infra/cdn/nginx.conf, the directives proxy_cache_bypass $arg_bypass_cdn; and proxy_no_cache $arg_bypass_cdn; tell Nginx: skip the edge cache lookup, forward straight to the Load Balancer, and don’t save the response.',
      },
      {
        heading: 'Real-World Equivalent',
        body: 'In real systems, logged-in requests (carrying an Authorization header or session cookie), POST writes, or Cache-Control: no-cache headers bypass the CDN automatically so private or dynamic data isn’t served to the wrong user.',
      },
    ],
    inThisSandbox: {
      files: ['infra/cdn/nginx.conf', 'web/src/App.jsx'],
      summary:
        'Check "Bypass CDN" to see X-Edge-Cache: BYPASS in the Trace Log and watch requests reach api-1..3, Redis, and Postgres.',
    },
    related: ['cdn-edge-cache', 'health-checks-failover', 'load-balancer'],
  },

  'rate-limiting': {
    slug: 'rate-limiting',
    title: 'Rate Limiting & HTTP 429 Too Many Requests',
    category: 'Edge & Routing',
    tldr: 'Rate limiting caps how many requests a single client can send per second, rejecting excess bursts with HTTP 429 so one noisy user cannot crash the system for everyone else.',
    analogy:
      'Think of a nightclub bouncer or a highway metering light: cars enter smoothly at 5 per second, and anyone trying to rush the door all at once gets asked to wait.',
    sections: [
      {
        heading: 'The Token Bucket / Leaky Bucket Idea',
        body: 'Our [[cdn-edge-cache|CDN]] uses Nginx’s limit_req_zone configured at 5 requests per second (5r/s) per IP address, plus a small burst=5 buffer. Up to ~5–10 simultaneous requests are allowed through, and any extra concurrent requests are rejected instantly with HTTP 429 Too Many Requests.',
      },
      {
        heading: 'Why Rejecting Early Matters',
        body: 'Notice in the Trace Log that 429 responses have hops client -> cdn. Your [[load-balancer|Load Balancer]], API servers, and [[relational-database|PostgreSQL]] never spend a single millisecond of CPU on blocked traffic.',
      },
    ],
    inThisSandbox: {
      files: ['infra/cdn/nginx.conf'],
      summary:
        'Click "Traffic Burst (20x)" to fire 20 concurrent requests and trigger real Nginx 429 JSON responses from @rate_limited.',
    },
    related: ['cdn-edge-cache', 'client-server-http', 'load-balancer'],
  },

  'load-balancer': {
    slug: 'load-balancer',
    title: 'Load Balancers & Round-Robin Traffic',
    category: 'Edge & Routing',
    tldr: 'A Load Balancer sits in front of multiple identical servers and spreads incoming requests evenly across them so no single server gets overwhelmed.',
    analogy:
      'Like a supermarket host directing shoppers to open checkout lanes (#1, #2, #3) in turn—and skipping lane #1 automatically if the cashier closes their register.',
    sections: [
      {
        heading: 'Round-Robin Distribution',
        body: 'By default, our Nginx Load Balancer uses round-robin: request 1 goes to api-1, request 2 goes to api-2, request 3 goes to api-3, and repeat. This only works seamlessly when servers are [[stateless-scaling|stateless]].',
      },
      {
        heading: 'Automatic Failover Around Dead Nodes',
        body: 'A Load Balancer doesn’t just split traffic—it also monitors server health. Using [[health-checks-failover|passive health checks and retries]], if api-1 fails or returns 503, Nginx immediately retries that same user’s request on api-2 so the user never sees an error.',
      },
    ],
    inThisSandbox: {
      files: ['infra/lb/nginx.conf', 'docker-compose.yml'],
      summary:
        'The lb Nginx container routes internal traffic across api-1:3001, api-2:3001, and api-3:3001.',
    },
    related: ['health-checks-failover', 'stateless-scaling', 'bypass-cdn'],
  },

  'health-checks-failover': {
    slug: 'health-checks-failover',
    title: 'Healthy Node Networks, Health Checks & Failover',
    category: 'Edge & Routing',
    tldr: 'A healthy node network automatically detects when one server crashes (503) and shifts traffic onto remaining healthy replicas without dropping user requests.',
    analogy:
      'Think of a multi-engine airplane: if Engine #1 shuts down mid-flight, the system isolates it and Engines #2 and #3 keep flying safely to the destination.',
    sections: [
      {
        heading: 'What is a "Healthy Node Network"?',
        body: 'Instead of running one big server (a Single Point of Failure), you run a cluster of identical nodes (api-1, api-2, api-3) behind a [[load-balancer|Load Balancer]]. A node is "healthy" when it answers requests quickly with 200 OK, and "unhealthy" when it crashes, times out, or returns 503 Service Unavailable.',
      },
      {
        heading: 'Passive Health Checks & Retries in Nginx',
        body: 'In infra/lb/nginx.conf, each replica is configured with max_fails=2 fail_timeout=10s. Combined with proxy_next_upstream error timeout http_502 http_503 http_504, if api-1 returns 503, Nginx silently retries that exact request on api-2 within milliseconds. After 2 failures, Nginx takes api-1 out of rotation for 10 seconds before testing it again.',
      },
      {
        heading: 'Active vs. Passive Health Checks',
        body: 'Passive checks watch real user traffic fail and react instantly; active checks periodically ping a /health endpoint (like our Control Plane does every 1.5s) to show status dashboards and alert engineers.',
      },
    ],
    inThisSandbox: {
      files: ['infra/lb/nginx.conf', 'services/api/server.js'],
      summary:
        'Simulate a crash on api-1 (503) and send reads with Bypass CDN enabled—your requests still return 200 OK via api-2 and api-3.',
    },
    related: ['load-balancer', 'stateless-scaling', 'bypass-cdn'],
  },

  'stateless-scaling': {
    slug: 'stateless-scaling',
    title: 'Stateless API Servers & Horizontal Scaling',
    category: 'Frontend & APIs',
    tldr: 'Stateless servers store zero permanent data in their own memory—all shared state lives in Redis, Postgres, and RabbitMQ—so you can add or remove replicas anytime.',
    analogy:
      'Think of fast-food cashiers using one shared order screen and one shared kitchen. Any cashier can help the next customer in line because none of them keep secret notes in their pockets.',
    sections: [
      {
        heading: 'Vertical vs. Horizontal Scaling',
        body: 'Vertical scaling means buying a bigger, more expensive machine (more CPU/RAM). Horizontal scaling means running more copies of the same small service (api-1, api-2, api-3) behind a [[load-balancer|Load Balancer]]. Horizontal scaling also gives you [[health-checks-failover|fault tolerance]] if one machine dies.',
      },
      {
        heading: 'Why Statelessness is the Secret',
        body: 'If api-1 kept its own private item cache in JavaScript memory, api-2 wouldn’t see updates made through api-1. By keeping state in [[redis-cache-aside|Redis]] and [[relational-database|PostgreSQL]], any replica can serve any request identically.',
      },
    ],
    inThisSandbox: {
      files: ['docker-compose.yml', 'services/api/server.js', 'infra/lb/nginx.conf'],
      summary:
        'Three identical containers built from services/api run side by side as api-1, api-2, and api-3.',
    },
    related: ['load-balancer', 'health-checks-failover', 'redis-cache-aside'],
  },

  'redis-cache-aside': {
    slug: 'redis-cache-aside',
    title: 'Backend Cache: Redis & Cache-Aside Pattern',
    category: 'Caching & Data',
    tldr: 'Redis is an ultra-fast in-memory database. In the cache-aside pattern, the API checks Redis first, falls back to Postgres on a miss, and saves the result in Redis with a TTL.',
    analogy:
      'Like keeping your most-used reference book open on your desk (Redis, 1ms) instead of walking down to the basement archive (Postgres, 50-500ms) every single time.',
    sections: [
      {
        heading: 'Step-by-Step: Cache-Aside Read',
        body: '1. API checks Redis for key item:1. 2. If found (Cache HIT), return immediately in ~1-2ms—[[relational-database|Postgres]] is never touched. 3. If not found (Cache MISS), query Postgres, store the row in Redis with a 30-second expiration (TTL), and return it.',
      },
      {
        heading: 'Why Use a TTL (Time To Live)?',
        body: 'RAM is expensive compared to disk, and stale data is dangerous. Setting EX: 30 ensures unused keys expire automatically and bounds how long stale data could ever survive.',
      },
    ],
    inThisSandbox: {
      files: ['services/api/server.js', 'services/api/graphql.js'],
      summary:
        'Both REST GET /api/items/:id and GraphQL Query.item implement cache-aside against redis:6379 with a 30s TTL.',
    },
    related: ['cache-invalidation', 'caching-layers-compared', 'database-latency'],
  },

  'cache-invalidation': {
    slug: 'cache-invalidation',
    title: 'Cache Invalidation & Cold Cache Stampedes',
    category: 'Caching & Data',
    tldr: 'When data changes in the database, cached copies become outdated (stale). Cache invalidation deletes or updates those stale keys; flushing an entire cache causes a cold-cache spike.',
    analogy:
      'If a store changes a product’s price in its main ledger, it has to tear down the old printed price sign on the shelf—otherwise shoppers see the wrong price.',
    sections: [
      {
        heading: 'Write-Time Invalidation',
        body: 'Whenever POST /api/items or GraphQL updateItem modifies an item in [[relational-database|PostgreSQL]], our API calls redis.del("item:" + id). That guarantees the very next read sees a Cache MISS and fetches fresh data from Postgres.',
      },
      {
        heading: 'What is a Cold Cache Spike?',
        body: 'If Redis restarts or gets flushed (FLUSHALL) while traffic is high, suddenly 100% of requests become Cache MISSes and slam the database at once—exposing full [[database-latency|database latency]].',
      },
    ],
    inThisSandbox: {
      files: ['services/api/server.js', 'services/control-plane/server.js'],
      summary:
        'Click "Flush Redis Cache" in the Redis inspector and send a Read to feel the cold-cache latency jump.',
    },
    related: ['redis-cache-aside', 'database-latency', 'caching-layers-compared'],
  },

  'relational-database': {
    slug: 'relational-database',
    title: 'Primary Databases & PostgreSQL',
    category: 'Caching & Data',
    tldr: 'PostgreSQL is the durable "source of truth" stored on disk—structured into tables with ACID guarantees so committed data is never lost.',
    analogy:
      'If caches are sticky notes and whiteboards, PostgreSQL is the official bank vault ledger written in permanent ink.',
    sections: [
      {
        heading: 'Source of Truth',
        body: 'Caches like [[redis-cache-aside|Redis]] and [[apollo-client-cache|Apollo InMemoryCache]] can be wiped anytime because every item and job is safely persisted in Postgres tables (items and jobs).',
      },
      {
        heading: 'Why Protect the Database?',
        body: 'Disk reads, SQL parsing, locks, and transactions make relational databases far heavier per query than RAM caches. That’s why [[cdn-edge-cache|CDNs]], [[redis-cache-aside|Redis]], and [[message-queues|queues]] exist—to shield Postgres from unnecessary read storms and write spikes.',
      },
    ],
    inThisSandbox: {
      files: ['infra/postgres/init.sql', 'services/api/server.js', 'services/worker/worker.js'],
      summary:
        'PostgreSQL 16 stores the 5 seeded items and tracks every async job from PENDING to PROCESSING to COMPLETED.',
    },
    related: ['database-latency', 'redis-cache-aside', 'background-workers'],
  },

  'database-latency': {
    slug: 'database-latency',
    title: 'Database Latency & Bottlenecks',
    category: 'Caching & Data',
    tldr: 'A bottleneck is the single slowest step in a request path that dominates total wait time—most commonly an unindexed or overloaded database query.',
    analogy:
      'If airport security takes 45 minutes and walking to your gate takes 2 minutes, speeding up your walk won’t help—security is the bottleneck.',
    sections: [
      {
        heading: 'Spotting Bottlenecks with Per-Hop Timings',
        body: 'In this sandbox, edge timing pills and the Trace Log waterfall bar break down total latency into Edge/LB, Redis, Postgres, and RabbitMQ. When Postgres takes 506ms out of 512ms (98%), the graph thickens that edge in rose red and flags Postgres as the bottleneck.',
      },
      {
        heading: 'How Engineers Fix DB Bottlenecks',
        body: '1. Add caching ([[redis-cache-aside|Redis]] / [[cdn-edge-cache|CDN]]) so repeat reads skip the DB. 2. Add database indexes so queries scan fewer rows. 3. Offload heavy writes to [[message-queues|message queues]] and [[background-workers|workers]].',
      },
    ],
    inThisSandbox: {
      files: ['services/api/server.js', 'web/src/components/ArchitectureGraph.jsx'],
      summary:
        'Inject 500ms DB delay on any API node to watch the api -> postgres edge turn thick red and trigger the top Bottleneck callout.',
    },
    related: ['relational-database', 'redis-cache-aside', 'cache-invalidation'],
  },

  'message-queues': {
    slug: 'message-queues',
    title: 'Message Queues, RabbitMQ & HTTP 202 Accepted',
    category: 'Async & Reliability',
    tldr: 'A message queue acts as a durable buffer between your API and slow background work, letting the API reply immediately (202 Accepted) instead of making users wait.',
    analogy:
      'When you drop off dry cleaning, the clerk hands you a claim ticket in 5 seconds (202 Accepted) and puts your clothes on the rack (the queue). You don’t stand at the counter for two hours while they wash it.',
    sections: [
      {
        heading: 'Synchronous vs. Asynchronous Work',
        body: 'If sending emails, generating PDFs, or processing payments happened synchronously inside an HTTP request, users would stare at a spinning loader and requests could time out. Instead, POST /api/jobs saves a PENDING row in [[relational-database|Postgres]], pushes a message onto RabbitMQ’s durable jobs_queue, and returns 202 Accepted in milliseconds.',
      },
      {
        heading: 'Durability During Outages',
        body: 'Because jobs_queue is durable and messages are marked persistent, even if all [[background-workers|workers]] pause or crash, zero jobs are lost—they simply wait in RabbitMQ until workers come back.',
      },
    ],
    inThisSandbox: {
      files: ['services/api/server.js', 'services/worker/worker.js', 'docker-compose.yml'],
      summary:
        'RabbitMQ 3 hosts jobs_queue on port 5672 and exposes a live Management UI on port 15672 (sandbox/sandbox).',
    },
    related: ['background-workers', 'client-server-http', 'relational-database'],
  },

  'background-workers': {
    slug: 'background-workers',
    title: 'Background Workers, Prefetch & Backpressure',
    category: 'Async & Reliability',
    tldr: 'Background workers pull queued jobs at a steady, safe pace so traffic spikes turn into harmless queue backlog (backpressure) instead of crashing your database.',
    analogy:
      'Think of a sushi conveyor or kitchen ticket rail: even if 50 diners arrive at once, the chef cooks 1–2 orders at a time at a sustainable speed without setting the kitchen on fire.',
    sections: [
      {
        heading: 'Fair Dispatch & ACK/NACK',
        body: 'Our worker sets channel.prefetch(1), meaning RabbitMQ only hands it 1 job at a time until it finishes and sends an acknowledgment (ACK). If the job fails (or chaos failRate triggers), the worker sends NACK with requeue=true so the job isn’t silently dropped.',
      },
      {
        heading: 'Backpressure & Queue Drain',
        body: 'When you pause the worker and enqueue 10 jobs, the queue depth grows visibly on the RabbitMQ node while API latency stays flat. Unpausing lets the worker drain the backlog smoothly into [[relational-database|PostgreSQL]].',
      },
    ],
    inThisSandbox: {
      files: ['services/worker/worker.js'],
      summary:
        'Click the Worker node -> Metrics & Chaos to pause consumption, adjust work duration (ms), or inject random job failures.',
    },
    related: ['message-queues', 'relational-database', 'database-latency'],
  },
};
