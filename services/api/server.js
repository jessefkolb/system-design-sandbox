import os from 'node:os';
import express from 'express';
import { expressMiddleware } from '@apollo/server/express4';
import pg from 'pg';
import { createClient } from 'redis';
import amqp from 'amqplib';
import { createApolloServer } from './graphql.js';

const { Pool } = pg;

const PORT = Number(process.env.PORT || 3001);
const NODE_NAME = process.env.NODE_NAME || os.hostname();
const REDIS_URL = process.env.REDIS_URL || 'redis://redis:6379';
const DATABASE_URL = process.env.DATABASE_URL || 'postgres://sandbox:sandbox@postgres:5432/sandbox';
const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://sandbox:sandbox@rabbitmq:5672';
const QUEUE_NAME = 'jobs_queue';
const CACHE_TTL_SECONDS = 30;

const chaos = {
  down: false,
  dbLatencyMs: 0,
};

const stats = {
  requests: 0,
  cacheHits: 0,
  cacheMisses: 0,
  writes: 0,
  jobsEnqueued: 0,
  errors: 0,
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Postgres pool
const pool = new Pool({ connectionString: DATABASE_URL });
pool.on('error', (err) => {
  console.error(`[${NODE_NAME}] Postgres pool error:`, err.message);
});

// Redis client with auto-reconnect
const redisClient = createClient({
  url: REDIS_URL,
  socket: {
    reconnectStrategy: (retries) => Math.min(retries * 200, 3000),
  },
});
redisClient.on('error', (err) => {
  console.error(`[${NODE_NAME}] Redis error:`, err.message);
});
redisClient.connect().catch((err) => {
  console.error(`[${NODE_NAME}] Initial Redis connect failed:`, err.message);
});

// RabbitMQ publisher channel with background reconnect
let rabbitChannel = null;
async function connectRabbitMQ() {
  while (true) {
    try {
      const conn = await amqp.connect(RABBITMQ_URL);
      conn.on('error', (err) => {
        console.error(`[${NODE_NAME}] RabbitMQ connection error:`, err.message);
      });
      conn.on('close', () => {
        rabbitChannel = null;
        console.warn(`[${NODE_NAME}] RabbitMQ connection closed, retrying...`);
        setTimeout(connectRabbitMQ, 2000);
      });
      const ch = await conn.createChannel();
      await ch.assertQueue(QUEUE_NAME, { durable: true });
      rabbitChannel = ch;
      console.log(`[${NODE_NAME}] Connected to RabbitMQ (${QUEUE_NAME})`);
      return;
    } catch (err) {
      console.error(`[${NODE_NAME}] RabbitMQ connect failed: ${err.message}`);
      await sleep(2000);
    }
  }
}
connectRabbitMQ();

async function queryDb(sql, params = []) {
  const dbStart = Date.now();
  if (chaos.dbLatencyMs > 0) {
    await sleep(chaos.dbLatencyMs);
  }
  const result = await pool.query(sql, params);
  return {
    result,
    dbLatencyMs: Date.now() - dbStart,
    injectedLatencyMs: chaos.dbLatencyMs,
  };
}

const app = express();
app.use(express.json());

app.use((req, res, next) => {
  res.setHeader('X-Handled-By', NODE_NAME);
  next();
});

// Always responds 200 so control-plane can observe simulated crash state
app.get('/_status', (_req, res) => {
  res.json({
    node: NODE_NAME,
    healthy: !chaos.down,
    chaos: { ...chaos },
    stats: { ...stats },
  });
});

app.post('/_chaos', (req, res) => {
  const { down, dbLatencyMs } = req.body || {};
  if (typeof down === 'boolean') {
    chaos.down = down;
  }
  if (typeof dbLatencyMs === 'number' && Number.isFinite(dbLatencyMs)) {
    chaos.dbLatencyMs = Math.max(0, Math.min(5000, Math.round(dbLatencyMs)));
  }
  res.json({ ok: true, node: NODE_NAME, chaos: { ...chaos } });
});

app.get('/health', (_req, res) => {
  if (chaos.down) {
    return res.status(503).json({ status: 'down', node: NODE_NAME });
  }
  res.json({ status: 'ok', node: NODE_NAME });
});

// Gate all /api/* and /graphql endpoints when chaos "down" is enabled
app.use(['/api', '/graphql'], (_req, res, next) => {
  stats.requests += 1;
  if (chaos.down) {
    stats.errors += 1;
    return res.status(503).json({
      error: `${NODE_NAME} is simulated down (503 Service Unavailable)`,
      meta: {
        handledBy: NODE_NAME,
        cacheStatus: 'N/A',
        dbLatencyMs: 0,
        totalMs: 0,
        hops: ['client', 'cdn', 'lb', NODE_NAME],
      },
    });
  }
  next();
});

app.get('/api/items', async (_req, res) => {
  const start = Date.now();
  try {
    const { result, dbLatencyMs } = await queryDb('SELECT * FROM items ORDER BY id ASC');
    const totalMs = Date.now() - start;
    res.json({
      data: result.rows,
      meta: {
        handledBy: NODE_NAME,
        cacheStatus: 'BYPASS',
        dbLatencyMs,
        totalMs,
        timings: { redisMs: 0, postgresMs: dbLatencyMs, rabbitmqMs: 0, apiMs: totalMs },
        hops: ['client', 'cdn', 'lb', NODE_NAME, 'postgres'],
      },
    });
  } catch (err) {
    stats.errors += 1;
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/items/:id', async (req, res) => {
  const start = Date.now();
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid item id' });
  }

  const cacheKey = `item:${id}`;
  let redisGetMs = 0;
  let redisSetMs = 0;
  try {
    if (redisClient.isReady) {
      const rStart = Date.now();
      const cached = await redisClient.get(cacheKey);
      redisGetMs = Date.now() - rStart;
      if (cached) {
        stats.cacheHits += 1;
        const totalMs = Date.now() - start;
        return res.json({
          data: JSON.parse(cached),
          meta: {
            handledBy: NODE_NAME,
            cacheStatus: 'HIT',
            dbLatencyMs: 0,
            totalMs,
            timings: { redisMs: redisGetMs, postgresMs: 0, rabbitmqMs: 0, apiMs: totalMs },
            hops: ['client', 'cdn', 'lb', NODE_NAME, 'redis'],
          },
        });
      }
    }

    stats.cacheMisses += 1;
    const { result, dbLatencyMs } = await queryDb('SELECT * FROM items WHERE id = $1', [id]);
    if (result.rowCount === 0) {
      const totalMs = Date.now() - start;
      return res.status(404).json({
        error: `Item ${id} not found`,
        meta: {
          handledBy: NODE_NAME,
          cacheStatus: 'MISS',
          dbLatencyMs,
          totalMs,
          timings: { redisMs: redisGetMs, postgresMs: dbLatencyMs, rabbitmqMs: 0, apiMs: totalMs },
          hops: ['client', 'cdn', 'lb', NODE_NAME, 'redis', 'postgres'],
        },
      });
    }

    const item = result.rows[0];
    if (redisClient.isReady) {
      const rSetStart = Date.now();
      await redisClient.set(cacheKey, JSON.stringify(item), { EX: CACHE_TTL_SECONDS });
      redisSetMs = Date.now() - rSetStart;
    }

    const totalMs = Date.now() - start;
    res.json({
      data: item,
      meta: {
        handledBy: NODE_NAME,
        cacheStatus: 'MISS',
        dbLatencyMs,
        totalMs,
        timings: {
          redisMs: redisGetMs + redisSetMs,
          postgresMs: dbLatencyMs,
          rabbitmqMs: 0,
          apiMs: totalMs,
        },
        hops: ['client', 'cdn', 'lb', NODE_NAME, 'redis', 'postgres'],
      },
    });
  } catch (err) {
    stats.errors += 1;
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/items', async (req, res) => {
  const start = Date.now();
  stats.writes += 1;
  const { id, name, category, price, description } = req.body || {};

  try {
    let dbResult;
    let statusCode = 201;

    if (id !== undefined && id !== null) {
      dbResult = await queryDb(
        `UPDATE items
         SET name = COALESCE($2, name),
             category = COALESCE($3, category),
             price = COALESCE($4, price),
             description = COALESCE($5, description),
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [Number(id), name ?? null, category ?? null, price ?? null, description ?? null]
      );
      if (dbResult.result.rowCount > 0) {
        statusCode = 200;
      }
    }

    if (!dbResult || dbResult.result.rowCount === 0) {
      dbResult = await queryDb(
        `INSERT INTO items (name, category, price, description)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [
          name || `Custom Component ${Date.now() % 1000}`,
          category || 'general',
          price ?? 42.0,
          description || 'Created via POST /api/items',
        ]
      );
      statusCode = 201;
    }

    const item = dbResult.result.rows[0];
    let redisDelMs = 0;
    if (redisClient.isReady) {
      const rDelStart = Date.now();
      await redisClient.del(`item:${item.id}`);
      redisDelMs = Date.now() - rDelStart;
    }

    const totalMs = Date.now() - start;
    res.status(statusCode).json({
      data: item,
      meta: {
        handledBy: NODE_NAME,
        cacheStatus: 'INVALIDATED',
        dbLatencyMs: dbResult.dbLatencyMs,
        totalMs,
        timings: {
          redisMs: redisDelMs,
          postgresMs: dbResult.dbLatencyMs,
          rabbitmqMs: 0,
          apiMs: totalMs,
        },
        hops: ['client', 'cdn', 'lb', NODE_NAME, 'postgres', 'redis'],
      },
    });
  } catch (err) {
    stats.errors += 1;
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/jobs', async (req, res) => {
  const start = Date.now();
  stats.jobsEnqueued += 1;
  const { type = 'process_order', payload = { source: 'sandbox-ui' } } = req.body || {};

  try {
    if (!rabbitChannel) {
      stats.errors += 1;
      return res.status(503).json({ error: 'RabbitMQ channel unavailable' });
    }

    const { result, dbLatencyMs } = await queryDb(
      `INSERT INTO jobs (type, payload, status)
       VALUES ($1, $2::jsonb, 'PENDING')
       RETURNING *`,
      [type, JSON.stringify(payload)]
    );
    const job = result.rows[0];

    const mqStart = Date.now();
    rabbitChannel.sendToQueue(
      QUEUE_NAME,
      Buffer.from(JSON.stringify({ jobId: job.id, type: job.type, payload: job.payload })),
      { persistent: true }
    );
    const rabbitmqMs = Date.now() - mqStart;
    const totalMs = Date.now() - start;

    res.status(202).json({
      data: job,
      meta: {
        handledBy: NODE_NAME,
        cacheStatus: 'N/A',
        dbLatencyMs,
        totalMs,
        timings: { redisMs: 0, postgresMs: dbLatencyMs, rabbitmqMs, apiMs: totalMs },
        hops: ['client', 'cdn', 'lb', NODE_NAME, 'postgres', 'rabbitmq'],
      },
    });
  } catch (err) {
    stats.errors += 1;
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/jobs', async (_req, res) => {
  const start = Date.now();
  try {
    const { result, dbLatencyMs } = await queryDb(
      'SELECT * FROM jobs ORDER BY id DESC LIMIT 25'
    );
    const totalMs = Date.now() - start;
    res.json({
      data: result.rows,
      meta: {
        handledBy: NODE_NAME,
        cacheStatus: 'N/A',
        dbLatencyMs,
        totalMs,
        timings: { redisMs: 0, postgresMs: dbLatencyMs, rabbitmqMs: 0, apiMs: totalMs },
        hops: ['client', 'cdn', 'lb', NODE_NAME, 'postgres'],
      },
    });
  } catch (err) {
    stats.errors += 1;
    res.status(500).json({ error: err.message });
  }
});

async function start() {
  const apolloServer = createApolloServer({
    nodeName: NODE_NAME,
    redisClient,
    queryDb,
    cacheTtlSeconds: CACHE_TTL_SECONDS,
    stats,
  });
  await apolloServer.start();
  app.use('/graphql', expressMiddleware(apolloServer));

  app.listen(PORT, () => {
    console.log(`[${NODE_NAME}] API & GraphQL listening on port ${PORT}`);
  });
}

start();
