import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const g = globalThis as unknown as { prisma?: PrismaClient };

function createClient() {
  const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    max: 1,
    idleTimeoutMillis: 2000,
    connectionTimeoutMillis: 5000,
  });
  return new PrismaClient({ adapter });
}

export const db = g.prisma ?? (g.prisma = createClient());
