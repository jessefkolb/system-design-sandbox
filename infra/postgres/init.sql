-- Schema and seed data for the System Design Sandbox

CREATE TABLE IF NOT EXISTS items (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  category VARCHAR(60) NOT NULL DEFAULT 'general',
  price NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  description TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS jobs (
  id SERIAL PRIMARY KEY,
  type VARCHAR(80) NOT NULL DEFAULT 'process_order',
  payload JSONB NOT NULL DEFAULT '{}',
  status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
  attempts INT NOT NULL DEFAULT 0,
  processed_by VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO items (id, name, category, price, description) VALUES
  (1, 'Distributed Lock', 'coordination', 49.00, 'Lease-based mutual exclusion primitive backed by quorum consensus.'),
  (2, 'Consistent Hash Ring', 'partitioning', 79.00, 'Virtual-node partitioning scheme minimizing key movement on scale events.'),
  (3, 'Write-Ahead Log', 'storage', 35.00, 'Append-only durability log enabling crash recovery and replication.'),
  (4, 'Bloom Filter', 'indexing', 19.00, 'Space-efficient probabilistic set membership check to avoid disk reads.'),
  (5, 'Raft Consensus', 'replication', 99.00, 'Understandable replicated state machine with leader election and log safety.')
ON CONFLICT (id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('items', 'id'), COALESCE((SELECT MAX(id) FROM items), 1));
