import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { getCloudflareContext } from "@opennextjs/cloudflare";

const g = globalThis as unknown as { prisma?: PrismaClient };

function createClient(connectionString: string) {
  const adapter = new PrismaPg({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 10_000,
    statement_timeout: 10_000,
    query_timeout: 10_000,
  });
  return new PrismaClient({ adapter });
}

function getConnectionString(): string {
  try {
    const { env } = getCloudflareContext();
    const hyperdrive = (env as unknown as { HYPERDRIVE?: { connectionString: string } }).HYPERDRIVE;
    if (hyperdrive?.connectionString) return hyperdrive.connectionString;
  } catch {
    // Not running inside a Cloudflare request context (e.g. local `next dev`); fall through.
  }
  return process.env.DATABASE_URL!;
}

function getClient(): PrismaClient {
  // Create the pool (and its connection string lookup) exactly once per isolate.
  // Hyperdrive's connection string is not guaranteed stable across requests, so
  // re-deriving and comparing it on every access would recreate the pool
  // per-request and leak connections, exactly like the bug this replaced.
  return g.prisma ?? (g.prisma = createClient(getConnectionString()));
}

export const db = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getClient();
    return Reflect.get(client as object, prop, client);
  },
});
