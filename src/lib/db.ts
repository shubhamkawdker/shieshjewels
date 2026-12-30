import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import pg from "pg";

// ---------------------------------------------------------------------------
// Why this file looks the way it does (Cloudflare Workers, Free plan)
//
// 1. CPU. Workers Free allows 10 ms of CPU per request. Starting Prisma's
//    query engine (a 2.3 MB WebAssembly module plus the schema) costs more
//    than that, so building a PrismaClient per request made requests fail with
//    "Worker exceeded CPU time limit". So the client, and its engine, is now
//    built once per isolate and reused by every request that isolate serves.
//
// 2. Cross-request I/O. A Worker may not use a socket opened by a different
//    request; doing so makes the request hang until Cloudflare cancels it
//    ("Worker's code had hung"). A normal pg Pool shares sockets between
//    requests, so the shared client gets a pool (RequestScopedPool) that opens
//    a fresh connection for every query, inside the request that runs it, and
//    closes it afterwards. Hyperdrive keeps the real database connections warm,
//    so a new connection to it is cheap.
//
// 3. A poisoned client. If a request is cancelled while the engine is still
//    starting, later requests can wait on that start-up forever. Every query
//    therefore has a deadline; when one is missed, the shared client is thrown
//    away and the next request builds a fresh one.
// ---------------------------------------------------------------------------

const QUERY_DEADLINE_MS = 8000;

type Done = (err?: Error) => void;

/** A pg Pool that never shares a connection: one new connection per use. */
class RequestScopedPool extends pg.Pool {
  private async open(): Promise<pg.Client> {
    const client = new pg.Client(this.options);
    // A dropped connection emits "error"; without a listener it would crash the isolate.
    client.on("error", () => {});
    await client.connect();
    return client;
  }

  // Used for transactions: the adapter calls release() when it is done.
  override async connect(): Promise<pg.PoolClient> {
    const client = await this.open();
    return Object.assign(client, {
      release: () => { client.end().catch(() => {}); },
    }) as unknown as pg.PoolClient;
  }

  // Used for every ordinary query.
  // @ts-expect-error -- narrower than pg's overloads, which the adapter doesn't use
  override async query(config: pg.QueryConfig, values?: unknown[]): Promise<pg.QueryResult> {
    const client = await this.open();
    try {
      return await client.query(config, values);
    } finally {
      client.end().catch(() => {});
    }
  }

  override async end(): Promise<void> {
    // Nothing pooled, nothing to close.
  }
}

function createClient(pool: pg.Pool): PrismaClient {
  const client: PrismaClient = withSafety(new PrismaClient({
    // The demo keeps its tables in their own schema, apart from the earlier real contacts in "public" (DATABASE_SCHEMA in wrangler.jsonc).
    adapter: new PrismaPg(pool, { schema: process.env.DATABASE_SCHEMA || undefined }),
  }), () => {
    if (shared === client) shared = undefined;
  });
  return client;
}

// Hyperdrive occasionally drops a connection mid-query ("Network connection
// lost"). A read is safe to repeat, so retry it once on a fresh connection;
// writes are never retried, so nothing can be applied twice.
const READ_OPERATIONS = new Set([
  "findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow",
  "findMany", "count", "aggregate", "groupBy",
]);

class DeadlineError extends Error {}

// Skip errors a retry cannot fix: an invalid query, "record not found", or a
// missed deadline (the client has just been discarded; retrying would wait again).
function isRetryable(error: unknown): boolean {
  const e = error as { name?: string; code?: string };
  if (error instanceof DeadlineError) return false;
  if (e?.name === "PrismaClientValidationError") return false;
  if (e?.code === "P2025") return false;
  return true;
}

function withDeadline<T>(promise: Promise<T>, onMissed: () => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      onMissed();
      reject(new DeadlineError(`Database query took longer than ${QUERY_DEADLINE_MS} ms`));
    }, QUERY_DEADLINE_MS);
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

function withSafety(client: PrismaClient, discard: () => void): PrismaClient {
  return client.$extends({
    query: {
      async $allOperations({ operation, args, query }) {
        try {
          return await withDeadline(query(args), discard);
        } catch (error) {
          if (!READ_OPERATIONS.has(operation) || !isRetryable(error)) throw error;
          return withDeadline(query(args), discard);
        }
      },
    },
  }) as unknown as PrismaClient;
}

let shared: PrismaClient | undefined;

function getDb(): PrismaClient {
  if (shared) return shared;
  let hyperdrive: string | undefined;
  try {
    const env = getCloudflareContext().env as unknown as { HYPERDRIVE?: { connectionString: string } };
    hyperdrive = env.HYPERDRIVE?.connectionString;
  } catch {
    // Not inside a Cloudflare request (e.g. local `next dev`).
  }
  shared = hyperdrive
    ? createClient(new RequestScopedPool({ connectionString: hyperdrive }) as unknown as pg.Pool)
    : createClient(new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 }));
  return shared;
}

export const db = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getDb();
    const value = Reflect.get(client as object, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
