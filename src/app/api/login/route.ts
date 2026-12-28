import bcrypt from "bcryptjs";
import { api, HttpError } from "@/lib/access";
import { startSession } from "@/lib/auth";
import { db } from "@/lib/db";

export const POST = (req: Request) =>
  api(async () => {
    const { email, password } = await req.json();
    const user = await db.user.findUnique({ where: { email: String(email).trim().toLowerCase() } });
    if (!user || !(await bcrypt.compare(String(password), user.passwordHash))) {
      throw new HttpError(401, "Wrong email or password");
    }
    await startSession(user.id);
  });
