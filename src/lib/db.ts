import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { cache } from "react";
import { after } from "next/server";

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

// Cloudflare's Hyperdrive docs warn against caching a Pool/Client across
// requests at module scope: Hyperdrive does its own pooling to the origin,
// and a Worker-side client cached on globalThis can go stale and hang.
// `cache()` scopes this to a single request (via Next's per-request storage)
// so queries within one request share a client, but each request gets a
// fresh one. `maxUses: 1` ensures no single pg connection is reused either.
const getDb = cache((): PrismaClient => {
  const adapter = new PrismaPg({
    connectionString: getConnectionString(),
    maxUses: 1,
  });
  const client = new PrismaClient({ adapter });
  // Without this, the pg Pool outlives the request and can later emit an
  // error event (or hold a stale connection) during an unrelated later
  // request sharing the same isolate, crashing it with an uncaught exception.
  try {
    after(() => client.$disconnect());
  } catch {
    // after() needs a request context (e.g. not available in local scripts); nothing to clean up there.
  }
  return client;
});

export const db = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getDb();
    return Reflect.get(client as object, prop, client);
  },
});
