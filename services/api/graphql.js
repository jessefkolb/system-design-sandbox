import { ApolloServer } from '@apollo/server';

const typeDefs = `#graphql
  type Item {
    id: ID!
    name: String!
    category: String!
    price: Float!
    description: String
    updated_at: String
  }

  type HopTimings {
    redisMs: Int!
    postgresMs: Int!
    rabbitmqMs: Int!
    apiMs: Int!
  }

  type TraceMeta {
    handledBy: String!
    cacheStatus: String!
    dbLatencyMs: Int!
    totalMs: Int!
    hops: [String!]!
    timings: HopTimings!
  }

  type ItemPayload {
    data: Item
    meta: TraceMeta!
  }

  type ItemsPayload {
    data: [Item!]!
    meta: TraceMeta!
  }

  type Query {
    item(id: ID!): ItemPayload!
    items: ItemsPayload!
  }

  type Mutation {
    updateItem(id: ID!, name: String, price: Float): ItemPayload!
  }
`;

function formatItem(row) {
  if (!row) return null;
  return {
    id: String(row.id),
    name: row.name,
    category: row.category,
    price: Number(row.price),
    description: row.description ?? null,
    updated_at: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  };
}

export function createApolloServer({ nodeName, redisClient, queryDb, cacheTtlSeconds, stats }) {
  const resolvers = {
    Query: {
      item: async (_parent, { id }) => {
        const start = Date.now();
        const numId = Number(id);
        const cacheKey = `item:${numId}`;
        let redisGetMs = 0;
        let redisSetMs = 0;

        if (redisClient.isReady) {
          const rStart = Date.now();
          const cached = await redisClient.get(cacheKey);
          redisGetMs = Date.now() - rStart;
          if (cached) {
            stats.cacheHits += 1;
            const totalMs = Date.now() - start;
            return {
              data: formatItem(JSON.parse(cached)),
              meta: {
                handledBy: nodeName,
                cacheStatus: 'HIT',
                dbLatencyMs: 0,
                totalMs,
                hops: ['client', 'cdn', 'lb', nodeName, 'redis'],
                timings: { redisMs: redisGetMs, postgresMs: 0, rabbitmqMs: 0, apiMs: totalMs },
              },
            };
          }
        }

        stats.cacheMisses += 1;
        const { result, dbLatencyMs } = await queryDb('SELECT * FROM items WHERE id = $1', [numId]);
        if (result.rowCount === 0) {
          const totalMs = Date.now() - start;
          return {
            data: null,
            meta: {
              handledBy: nodeName,
              cacheStatus: 'MISS',
              dbLatencyMs,
              totalMs,
              hops: ['client', 'cdn', 'lb', nodeName, 'redis', 'postgres'],
              timings: { redisMs: redisGetMs, postgresMs: dbLatencyMs, rabbitmqMs: 0, apiMs: totalMs },
            },
          };
        }

        const item = result.rows[0];
        if (redisClient.isReady) {
          const rSetStart = Date.now();
          await redisClient.set(cacheKey, JSON.stringify(item), { EX: cacheTtlSeconds });
          redisSetMs = Date.now() - rSetStart;
        }

        const totalMs = Date.now() - start;
        return {
          data: formatItem(item),
          meta: {
            handledBy: nodeName,
            cacheStatus: 'MISS',
            dbLatencyMs,
            totalMs,
            hops: ['client', 'cdn', 'lb', nodeName, 'redis', 'postgres'],
            timings: {
              redisMs: redisGetMs + redisSetMs,
              postgresMs: dbLatencyMs,
              rabbitmqMs: 0,
              apiMs: totalMs,
            },
          },
        };
      },

      items: async () => {
        const start = Date.now();
        const { result, dbLatencyMs } = await queryDb('SELECT * FROM items ORDER BY id ASC');
        const totalMs = Date.now() - start;
        return {
          data: result.rows.map(formatItem),
          meta: {
            handledBy: nodeName,
            cacheStatus: 'BYPASS',
            dbLatencyMs,
            totalMs,
            hops: ['client', 'cdn', 'lb', nodeName, 'postgres'],
            timings: { redisMs: 0, postgresMs: dbLatencyMs, rabbitmqMs: 0, apiMs: totalMs },
          },
        };
      },
    },

    Mutation: {
      updateItem: async (_parent, { id, name, price }) => {
        const start = Date.now();
        stats.writes += 1;
        const numId = Number(id);

        const { result, dbLatencyMs } = await queryDb(
          `UPDATE items
           SET name = COALESCE($2, name),
               price = COALESCE($3, price),
               updated_at = NOW()
           WHERE id = $1
           RETURNING *`,
          [numId, name ?? null, price ?? null]
        );

        const item = result.rows[0] || null;
        let redisDelMs = 0;
        if (item && redisClient.isReady) {
          const rDelStart = Date.now();
          await redisClient.del(`item:${item.id}`);
          redisDelMs = Date.now() - rDelStart;
        }

        const totalMs = Date.now() - start;
        return {
          data: formatItem(item),
          meta: {
            handledBy: nodeName,
            cacheStatus: 'INVALIDATED',
            dbLatencyMs,
            totalMs,
            hops: ['client', 'cdn', 'lb', nodeName, 'postgres', 'redis'],
            timings: { redisMs: redisDelMs, postgresMs: dbLatencyMs, rabbitmqMs: 0, apiMs: totalMs },
          },
        };
      },
    },
  };

  return new ApolloServer({ typeDefs, resolvers });
}
