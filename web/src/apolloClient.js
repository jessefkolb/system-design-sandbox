import { ApolloClient, ApolloLink, HttpLink, InMemoryCache, gql } from '@apollo/client';

let networkFetchCount = 0;

const networkTrackerLink = new ApolloLink((operation, forward) => {
  networkFetchCount += 1;
  return forward(operation);
});

const httpLink = new HttpLink({
  uri: 'http://localhost:8080/graphql',
});

export const apolloClient = new ApolloClient({
  link: ApolloLink.from([networkTrackerLink, httpLink]),
  cache: new InMemoryCache({
    typePolicies: {
      Item: {
        keyFields: ['id'],
      },
    },
  }),
});

export const GET_ITEM_QUERY = gql`
  query GetItem($id: ID!) {
    item(id: $id) {
      data {
        id
        name
        category
        price
        description
        updated_at
      }
      meta {
        handledBy
        cacheStatus
        dbLatencyMs
        totalMs
        hops
        timings {
          redisMs
          postgresMs
          rabbitmqMs
          apiMs
        }
      }
    }
  }
`;

export const UPDATE_ITEM_MUTATION = gql`
  mutation UpdateItem($id: ID!, $price: Float) {
    updateItem(id: $id, price: $price) {
      data {
        id
        name
        category
        price
        description
        updated_at
      }
      meta {
        handledBy
        cacheStatus
        dbLatencyMs
        totalMs
        hops
        timings {
          redisMs
          postgresMs
          rabbitmqMs
          apiMs
        }
      }
    }
  }
`;

export function getNetworkFetchCount() {
  return networkFetchCount;
}

export function getApolloCacheSnapshot() {
  const raw = apolloClient.cache.extract();
  const items = Object.entries(raw)
    .filter(([key]) => key.startsWith('Item:'))
    .map(([key, value]) => ({ key, ...value }));
  return {
    itemCount: items.length,
    totalKeys: Object.keys(raw).length,
    items,
    raw,
  };
}

export async function clearApolloCache() {
  await apolloClient.clearStore();
}
