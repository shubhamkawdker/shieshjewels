import bcrypt from "bcryptjs";
import type { LeadStatus } from "@prisma/client";
import { api, HttpError, requireUser } from "@/lib/access";
import { db } from "@/lib/db";
import { isRealConversation } from "@/lib/leads";

const STATUSES: LeadStatus[] = ["NEW", "QUALIFIED", "PROPOSAL", "FOLLOWUP", "WON", "LOST"];

export const GET = () =>
  api(async () => {
    await requireUser();
    const [users, grouped] = await Promise.all([
      db.user.findMany({
        where: { role: { in: ["ADMIN", "SALES"] } },
        select: { id: true, name: true, email: true, role: true, createdAt: true },
        orderBy: { name: "asc" },
      }),
      db.conversation.groupBy({ by: ["ownerId", "status"], where: isRealConversation, _count: { _all: true } }),
    ]);
    const team = users.map((u) => {
      const counts = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<LeadStatus, number>;
      let total = 0;
      for (const g of grouped) {
        if (g.ownerId !== u.id) continue;
        counts[g.status] = g._count._all;
        total += g._count._all;
      }
      return { ...u, counts, total };
    });
    return { team };
  });

export const POST = (req: Request) =>
  api(async () => {
    await requireUser("ADMIN");
    const input = await req.json();
    const name = String(input.name ?? "").trim();
    const email = String(input.email ?? "").trim().toLowerCase();
    const password = String(input.password ?? "");
    if (!name || name.length > 80) throw new HttpError(400, "Enter a name (up to 80 characters)");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Enter a valid email address");
    if (password.length < 8) throw new HttpError(400, "Password must be at least 8 characters");
    const existing = await db.user.findUnique({ where: { email } });
    if (existing) throw new HttpError(400, "A user with that email already exists");
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await db.user.create({ data: { name, email, passwordHash, role: "SALES" } });
    return { id: user.id, name: user.name, email: user.email, role: user.role };
  });
