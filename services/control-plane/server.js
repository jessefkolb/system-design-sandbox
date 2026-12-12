import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import pg from 'pg';
import { createClient } from 'redis';

const { Pool } = pg;

const PORT = Number(process.env.PORT || 4000);
const WORKSPACE_DIR = path.resolve(process.env.WORKSPACE_DIR || '/workspace');
const REDIS_URL = process.env.REDIS_URL || 'redis://redis:6379';
const DATABASE_URL = process.env.DATABASE_URL || 'postgres://sandbox:sandbox@postgres:5432/sandbox';
const RABBITMQ_API_URL = process.env.RABBITMQ_API_URL || 'http://rabbitmq:15672/api';
const RABBITMQ_USER = process.env.RABBITMQ_USER || 'sandbox';
const RABBITMQ_PASS = process.env.RABBITMQ_PASS || 'sandbox';
const API_NODES = (process.env.API_NODES || 'api-1:3001,api-2:3001,api-3:3001')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const WORKER_URL = process.env.WORKER_URL || 'http://worker:3002';
const CDN_URL = process.env.CDN_URL || 'http://cdn:80';
const LB_URL = process.env.LB_URL || 'http://lb:80';

const pool = new Pool({ connectionString: DATABASE_URL });
pool.on('error', (err) => {
  console.error('[control-plane] Postgres pool error:', err.message);
});

const redisClient = createClient({
  url: REDIS_URL,
  socket: {
    reconnectStrategy: (retries) => Math.min(retries * 200, 3000),
  },
});
redisClient.on('error', (err) => {
  console.error('[control-plane] Redis error:', err.message);
});
redisClient.connect().catch((err) => {
  console.error('[control-plane] Initial Redis connect failed:', err.message);
});

async function fetchJson(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(1500),
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  return { ok: res.ok, status: res.status, data };
}

function getApiHostMap() {
  const map = {};
  for (const hostPort of API_NODES) {
    const name = hostPort.split(':')[0];
    map[name] = `http://${hostPort}`;
  }
  return map;
}

const app = express();
app.use(cors());
app.use(express.json());

// Safe read-only repository file tree for the Code Viewer sidebar
app.get('/control/files/tree', async (_req, res) => {
  const results = [];
  const skipDirs = new Set(['.git', 'node_modules', 'dist']);

  async function walk(dir) {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith('.env')) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (skipDirs.has(entry.name)) continue;
        await walk(fullPath);
      } else if (entry.isFile()) {
        if (entry.name === 'package-lock.json') continue;
        const rel = path.relative(WORKSPACE_DIR, fullPath).replace(/\\/g, '/');
        results.push(rel);
      }
    }
  }

  try {
    await walk(WORKSPACE_DIR);
    results.sort((a, b) => {
      const aNested = a.includes('/');
      const bNested = b.includes('/');
      if (aNested !== bNested) return aNested ? 1 : -1;
      return a.localeCompare(b);
    });
    res.json({ files: results });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Safe read-only repository file reader ("Source-of-Truth Inspector")
app.get('/control/files', async (req, res) => {
  const reqPath = typeof req.query.path === 'string' ? req.query.path.trim() : '';
  if (!reqPath) {
    return res.status(400).json({ error: 'Missing required "path" query parameter' });
  }

  const normalized = reqPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const segments = normalized.split('/');
  if (segments.some((seg) => seg === '.git' || seg === 'node_modules' || seg.startsWith('.env'))) {
    return res.status(403).json({ error: 'Access to protected path is forbidden' });
  }

  const resolved = path.resolve(WORKSPACE_DIR, normalized);
  const rootPrefix = WORKSPACE_DIR.endsWith(path.sep) ? WORKSPACE_DIR : WORKSPACE_DIR + path.sep;
  if (!resolved.startsWith(rootPrefix)) {
    return res.status(403).json({ error: 'Path traversal outside workspace is forbidden' });
  }

  try {
    const stat = await fs.promises.stat(resolved);
    if (!stat.isFile()) {
      return res.status(400).json({ error: 'Requested path is not a file' });
    }
    const content = await fs.promises.readFile(resolved, 'utf8');
    res.json({
      path: normalized,
      content,
      size: stat.size,
      modifiedAt: stat.mtime.toISOString(),
    });
  } catch (err) {
    if (err.code === 'ENOENT') {
      return res.status(404).json({ error: `File not found: ${normalized}` });
    }
    res.status(500).json({ error: err.message });
  }
});

// Aggregated live status across every infrastructure & application tier
app.get('/control/status', async (_req, res) => {
  const apiMap = getApiHostMap();

  const [cdn, lb, apis, worker, redis, postgres, rabbitmq] = await Promise.all([
    fetchJson(`${CDN_URL}/health`)
      .then((r) => ({ healthy: r.ok }))
      .catch((err) => ({ healthy: false, error: err.message })),

    fetchJson(`${LB_URL}/lb-health`)
      .then((r) => ({ healthy: r.ok }))
      .catch((err) => ({ healthy: false, error: err.message })),

    Promise.all(
      Object.entries(apiMap).map(async ([name, baseUrl]) => {
        try {
          const r = await fetchJson(`${baseUrl}/_status`);
          return [name, r.ok ? r.data : { node: name, healthy: false, error: `HTTP ${r.status}` }];
        } catch (err) {
          return [name, { node: name, healthy: false, error: err.message }];
        }
      })
    ).then((entries) => Object.fromEntries(entries)),

    fetchJson(`${WORKER_URL}/_status`)
      .then((r) => (r.ok ? r.data : { node: 'worker', healthy: false, error: `HTTP ${r.status}` }))
      .catch((err) => ({ node: 'worker', healthy: false, error: err.message })),

    (async () => {
      try {
        if (!redisClient.isReady) throw new Error('Redis client not ready');
        const [keys, statsInfo, memInfo] = await Promise.all([
          redisClient.dbSize(),
          redisClient.info('stats'),
          redisClient.info('memory'),
        ]);
        const hits = Number(statsInfo.match(/^keyspace_hits:(\d+)/m)?.[1] || 0);
        const misses = Number(statsInfo.match(/^keyspace_misses:(\d+)/m)?.[1] || 0);
        const usedMemoryHuman = memInfo.match(/^used_memory_human:([^\r\n]+)/m)?.[1]?.trim() || '0B';
        return { healthy: true, keys, hits, misses, usedMemoryHuman };
      } catch (err) {
        return { healthy: false, keys: 0, hits: 0, misses: 0, usedMemoryHuman: '0B', error: err.message };
      }
    })(),

    (async () => {
      try {
        const [itemsRes, jobCountsRes, recentJobsRes] = await Promise.all([
          pool.query('SELECT COUNT(*)::int AS count FROM items'),
          pool.query('SELECT status, COUNT(*)::int AS count FROM jobs GROUP BY status'),
          pool.query(
            'SELECT id, type, status, attempts, processed_by, created_at, updated_at FROM jobs ORDER BY id DESC LIMIT 8'
          ),
        ]);
        const counts = { PENDING: 0, PROCESSING: 0, COMPLETED: 0, FAILED: 0 };
        for (const row of jobCountsRes.rows) {
          counts[row.status] = row.count;
        }
        return {
          healthy: true,
          itemCount: itemsRes.rows[0]?.count || 0,
          pendingJobs: counts.PENDING,
          processingJobs: counts.PROCESSING,
          completedJobs: counts.COMPLETED,
          failedJobs: counts.FAILED,
          recentJobs: recentJobsRes.rows,
        };
      } catch (err) {
        return {
          healthy: false,
          itemCount: 0,
          pendingJobs: 0,
          processingJobs: 0,
          completedJobs: 0,
          failedJobs: 0,
          recentJobs: [],
          error: err.message,
        };
      }
    })(),

    (async () => {
      try {
        const auth = Buffer.from(`${RABBITMQ_USER}:${RABBITMQ_PASS}`).toString('base64');
        const r = await fetchJson(`${RABBITMQ_API_URL}/queues/%2F/jobs_queue`, {
          headers: { Authorization: `Basic ${auth}` },
        });
        if (r.status === 404) {
          return {
            healthy: true,
            queueName: 'jobs_queue',
            messagesReady: 0,
            messagesUnacked: 0,
            messagesTotal: 0,
            consumers: 0,
          };
        }
        if (!r.ok) {
          throw new Error(`RabbitMQ API HTTP ${r.status}`);
        }
        return {
          healthy: true,
          queueName: 'jobs_queue',
          messagesReady: r.data.messages_ready ?? 0,
          messagesUnacked: r.data.messages_unacknowledged ?? 0,
          messagesTotal: r.data.messages ?? 0,
          consumers: r.data.consumers ?? 0,
        };
      } catch (err) {
        return {
          healthy: false,
          queueName: 'jobs_queue',
          messagesReady: 0,
          messagesUnacked: 0,
          messagesTotal: 0,
          consumers: 0,
          error: err.message,
        };
      }
    })(),
  ]);

  res.json({
    timestamp: new Date().toISOString(),
    cdn,
    lb,
    apis,
    worker,
    redis,
    postgres,
    rabbitmq,
  });
});

app.post('/control/chaos/flush-redis', async (_req, res) => {
  try {
    await redisClient.flushAll();
    res.json({ ok: true, action: 'flush-redis' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/control/chaos', async (req, res) => {
  const { target, down, dbLatencyMs, paused, failRate, workDurationMs } = req.body || {};
  const apiMap = getApiHostMap();

  try {
    if (target === 'redis') {
      await redisClient.flushAll();
      return res.json({ ok: true, target: 'redis', action: 'flush-redis' });
    }

    if (target === 'worker') {
      const r = await fetchJson(`${WORKER_URL}/_chaos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paused, failRate, workDurationMs }),
      });
      return res.status(r.status).json(r.data);
    }

    if (target === 'all-apis') {
      const results = await Promise.all(
        Object.entries(apiMap).map(async ([name, baseUrl]) => {
          const r = await fetchJson(`${baseUrl}/_chaos`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ down, dbLatencyMs }),
          });
          return [name, r.data];
        })
      );
      return res.json({ ok: true, target: 'all-apis', results: Object.fromEntries(results) });
    }

    if (apiMap[target]) {
      const r = await fetchJson(`${apiMap[target]}/_chaos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ down, dbLatencyMs }),
      });
      return res.status(r.status).json(r.data);
    }

    return res.status(400).json({ error: `Unknown chaos target: ${target}` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/control/chaos/reset', async (_req, res) => {
  const apiMap = getApiHostMap();
  try {
    await Promise.all([
      ...Object.values(apiMap).map((baseUrl) =>
        fetchJson(`${baseUrl}/_chaos`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ down: false, dbLatencyMs: 0 }),
        })
      ),
      fetchJson(`${WORKER_URL}/_chaos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paused: false, failRate: 0, workDurationMs: 1500 }),
      }),
    ]);
    res.json({ ok: true, action: 'reset-all' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`[control-plane] Listening on port ${PORT}, workspace=${WORKSPACE_DIR}`);
});
