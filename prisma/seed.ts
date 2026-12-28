import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcryptjs";

const db = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash(process.env.SEED_PASSWORD || "Demo@1234", 10);
  const users: [string, string, Role][] = [
    ["Admin", "admin@demo.local", "ADMIN"],
    ["Priya", "priya@demo.local", "SALES"],
    ["Rahul", "rahul@demo.local", "SALES"],
  ];
  for (const [name, email, role] of users) {
    await db.user.upsert({ where: { email }, update: {}, create: { name, email, role, passwordHash } });
  }
  console.log("Demo users ready:", users.map((u) => u[1]).join(", "));
}

main().finally(() => db.$disconnect());
