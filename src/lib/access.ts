import type { Prisma, Role } from "@prisma/client";
import { currentUser } from "./auth";
import { db } from "./db";

export type SessionUser = { id: number; name: string; email: string; role: Role };

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** The one rule for who sees which chat: admins all, salespeople only their own. */
export function visibleTo(user: SessionUser): Prisma.ConversationWhereInput {
  return user.role === "ADMIN" ? {} : { ownerId: user.id };
}

export async function requireUser(role?: Role) {
  const user = await currentUser();
  if (!user) throw new HttpError(401, "Please log in");
  if (role && user.role !== role) throw new HttpError(403, "Not allowed");
  return user;
}

export async function requireConversation(user: SessionUser, id: string) {
  const conversation = await db.conversation.findFirst({
    where: { AND: [{ id: Number(id) || 0 }, visibleTo(user)] },
  });
  // 404, not 403, so a salesperson cannot discover that a colleague's chat exists.
  if (!conversation) throw new HttpError(404, "Chat not found");
  return conversation;
}

export async function api(fn: () => Promise<unknown>) {
  try {
    return Response.json((await fn()) ?? { ok: true });
  } catch (e) {
    if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
    console.error(e);
    return Response.json({ error: "Something went wrong" }, { status: 500 });
  }
}
