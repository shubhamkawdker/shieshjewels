import bcrypt from "bcryptjs";
import { api, HttpError, requireUser } from "@/lib/access";
import { db } from "@/lib/db";

const fields = { id: true, name: true, email: true, role: true } as const;

export const GET = () =>
  api(async () => {
    await requireUser("ADMIN");
    return db.user.findMany({ select: fields, orderBy: { id: "asc" } });
  });

export const POST = (req: Request) =>
  api(async () => {
    await requireUser("ADMIN");
    const input = await req.json();
    const name = String(input.name ?? "").trim();
    const email = String(input.email ?? "").trim().toLowerCase();
    const password = String(input.password ?? "");
    if (!name || !email.includes("@") || password.length < 8) {
      throw new HttpError(400, "Enter a name, an email and a password of 8+ characters");
    }
    if (await db.user.findUnique({ where: { email } })) throw new HttpError(409, "That email already exists");
    return db.user.create({
      data: { name, email, passwordHash: await bcrypt.hash(password, 10), role: "SALES" },
      select: fields,
    });
  });
