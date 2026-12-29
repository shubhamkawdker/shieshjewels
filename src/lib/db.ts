import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { getCloudflareContext } from "@opennextjs/cloudflare";

function createClient(connectionString: string): PrismaClient {
  // `maxUses: 1` closes each pg connection after one use, so no socket is
  // ever carried over into another request (Hyperdrive does the real pooling).
  // `max: 3` caps how many connections one request opens at once: routes like
  // /api/reports run eight queries in a Promise.all, and a few such requests
  // in parallel otherwise exceed the database's connection limit and get
  // refused. Extra queries wait for a free connection instead of failing.
  const adapter = new PrismaPg({ connectionString, maxUses: 1, max: 3 });
  return withReadRetry(new PrismaClient({ adapter }));
}

// Hyperdrive occasionally drops a connection mid-query ("Network connection
// lost"). A read is safe to repeat, so retry it once on a fresh connection;
// writes are never retried, so nothing can be applied twice.
const READ_OPERATIONS = new Set([
  "findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow",
  "findMany", "count", "aggregate", "groupBy",
]);

// A read is idempotent, so retrying is safe for any transient failure. Skip
// only errors a retry cannot fix: an invalid query, or "record not found".
function isRetryable(error: unknown): boolean {
  const e = error as { name?: string; code?: string };
  if (e?.name === "PrismaClientValidationError") return false;
  if (e?.code === "P2025") return false;
  return true;
}

function withReadRetry(client: PrismaClient): PrismaClient {
  return client.$extends({
    query: {
      async $allOperations({ operation, args, query }) {
        try {
          return await query(args);
        } catch (error) {
          if (!READ_OPERATIONS.has(operation) || !isRetryable(error)) throw error;
          return query(args);
        }
      },
    },
  }) as unknown as PrismaClient;
}

// One client per request. On Workers, the request's ExecutionContext (`ctx`)
// is a fresh object for every request, so keying a WeakMap on it gives each
// request its own client, shared by all of that request's queries, and lets
// the client be garbage-collected when the request ends.
//
// This replaces React `cache()`, which only memoizes during a React render:
// inside API route handlers it did nothing, so every `db.x` access built a
// brand-new PrismaClient (and WASM query engine) that was never released.
// Those piled up until the isolate ran out of memory and Cloudflare started
// cancelling requests, which surfaced as intermittent 500s/503s on every page.
const perRequest = new WeakMap<object, PrismaClient>();
let localClient: PrismaClient | undefined;

function getDb(): PrismaClient {
  let ctx: object | undefined;
  let hyperdrive: string | undefined;
  try {
    const cf = getCloudflareContext();
    ctx = cf.ctx as unknown as object;
    hyperdrive = (cf.env as unknown as { HYPERDRIVE?: { connectionString: string } }).HYPERDRIVE?.connectionString;
  } catch {
    // Not inside a Cloudflare request (e.g. local `next dev`): one shared client.
  }

  if (!ctx || !hyperdrive) {
    localClient ??= createClient(process.env.DATABASE_URL!);
    return localClient;
  }

  let client = perRequest.get(ctx);
  if (!client) {
    client = createClient(hyperdrive);
    perRequest.set(ctx, client);
  }
  return client;
}

export const db = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getDb();
    const value = Reflect.get(client as object, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
