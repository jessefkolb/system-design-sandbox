import express from 'express';
import pg from 'pg';
import amqp from 'amqplib';

const { Pool } = pg;

const CHAOS_PORT = Number(process.env.CHAOS_PORT || 3002);
const DATABASE_URL = process.env.DATABASE_URL || 'postgres://sandbox:sandbox@postgres:5432/sandbox';
const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://sandbox:sandbox@rabbitmq:5672';
const QUEUE_NAME = 'jobs_queue';

const chaos = {
  paused: false,
  failRate: 0,
  workDurationMs: 1500,
};

const stats = {
  processed: 0,
  failed: 0,
  active: 0,
  lastJobId: null,
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const pool = new Pool({ connectionString: DATABASE_URL });
pool.on('error', (err) => {
  console.error('[worker] Postgres pool error:', err.message);
});

let channel = null;
let consumerTag = null;

async function handleMessage(msg) {
  if (!msg) return;

  stats.active += 1;
  let jobId = null;

  try {
    const payload = JSON.parse(msg.content.toString());
    jobId = payload.jobId;

    await pool.query(
      `UPDATE jobs
       SET status = 'PROCESSING', attempts = attempts + 1, updated_at = NOW()
       WHERE id = $1`,
      [jobId]
    );

    await sleep(chaos.workDurationMs);

    if (chaos.failRate > 0 && Math.random() < chaos.failRate) {
      stats.failed += 1;
      await pool.query(
        `UPDATE jobs SET status = 'FAILED', updated_at = NOW() WHERE id = $1`,
        [jobId]
      );
      await sleep(400);
      channel.nack(msg, false, true);
      return;
    }

    await pool.query(
      `UPDATE jobs
       SET status = 'COMPLETED', processed_by = 'worker', updated_at = NOW()
       WHERE id = $1`,
      [jobId]
    );
    stats.processed += 1;
    stats.lastJobId = jobId;
    channel.ack(msg);
  } catch (err) {
    stats.failed += 1;
    console.error(`[worker] Error processing job ${jobId}:`, err.message);
    if (channel) {
      await sleep(400);
      channel.nack(msg, false, true);
    }
  } finally {
    stats.active = Math.max(0, stats.active - 1);
  }
}

async function startConsuming() {
  if (!channel || consumerTag || chaos.paused) return;
  const res = await channel.consume(QUEUE_NAME, handleMessage, { noAck: false });
  consumerTag = res.consumerTag;
  console.log(`[worker] Consuming ${QUEUE_NAME} (tag=${consumerTag})`);
}

async function stopConsuming() {
  if (!channel || !consumerTag) return;
  const tag = consumerTag;
  consumerTag = null;
  await channel.cancel(tag);
  console.log(`[worker] Paused consumer (cancelled tag=${tag})`);
}

async function connectRabbitMQ() {
  while (true) {
    try {
      const conn = await amqp.connect(RABBITMQ_URL);
      conn.on('error', (err) => {
        console.error('[worker] RabbitMQ connection error:', err.message);
      });
      conn.on('close', () => {
        channel = null;
        consumerTag = null;
        console.warn('[worker] RabbitMQ connection closed, reconnecting...');
        setTimeout(connectRabbitMQ, 2000);
      });

      const ch = await conn.createChannel();
      await ch.assertQueue(QUEUE_NAME, { durable: true });
      await ch.prefetch(1);
      channel = ch;

      if (!chaos.paused) {
        await startConsuming();
      }
      return;
    } catch (err) {
      console.error('[worker] RabbitMQ connect failed:', err.message);
      await sleep(2000);
    }
  }
}
connectRabbitMQ();

const app = express();
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({
    node: 'worker',
    healthy: true,
    paused: chaos.paused,
    chaos: { ...chaos },
    stats: { ...stats },
  });
});

app.get('/_status', (_req, res) => {
  res.json({
    node: 'worker',
    healthy: true,
    paused: chaos.paused,
    chaos: { ...chaos },
    stats: { ...stats },
  });
});

app.post('/_chaos', async (req, res) => {
  const { paused, failRate, workDurationMs } = req.body || {};
  const wasPaused = chaos.paused;

  if (typeof paused === 'boolean') {
    chaos.paused = paused;
  }
  if (typeof failRate === 'number' && Number.isFinite(failRate)) {
    chaos.failRate = Math.max(0, Math.min(1, failRate));
  }
  if (typeof workDurationMs === 'number' && Number.isFinite(workDurationMs)) {
    chaos.workDurationMs = Math.max(100, Math.min(10000, Math.round(workDurationMs)));
  }

  try {
    if (!wasPaused && chaos.paused) {
      await stopConsuming();
    } else if (wasPaused && !chaos.paused) {
      await startConsuming();
    }
  } catch (err) {
    console.error('[worker] Failed toggling consumer:', err.message);
  }

  res.json({ ok: true, chaos: { ...chaos } });
});

app.listen(CHAOS_PORT, () => {
  console.log(`[worker] Chaos & status HTTP listening on port ${CHAOS_PORT}`);
});
