import type { LeadStatus } from "@prisma/client";
import { api, HttpError, requireConversation, requireUser } from "@/lib/access";
import { db } from "@/lib/db";

const LEAD_STATUSES: LeadStatus[] = ["NEW", "QUALIFIED", "PROPOSAL", "FOLLOWUP", "WON", "LOST"];

type Ctx = { params: Promise<{ id: string }> };

export const GET = (_: Request, { params }: Ctx) =>
  api(async () => {
    const user = await requireUser();
    const { id } = await requireConversation(user, (await params).id);
    return db.conversation.findUnique({
      where: { id },
      include: {
        owner: { select: { name: true } },
        groups: {
          include: { participants: { where: { leftAt: null } } },
          orderBy: { id: "asc" },
        },
        messages: {
          include: { deliveries: true, group: { select: { name: true } } },
          // By send time, not insert order: imported phone-app history arrives after newer messages.
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        },
        followups: {
          include: { owner: { select: { name: true } } },
          orderBy: { dueAt: "asc" },
        },
      },
    });
  });

export const PATCH = (req: Request, { params }: Ctx) =>
  api(async () => {
    const user = await requireUser();
    const { id } = await requireConversation(user, (await params).id);
    const { relayReplies, status, estimatedValue, ownerId } = await req.json();
    const data: { relayReplies?: boolean; status?: LeadStatus; estimatedValue?: number; ownerId?: number } = {};
    if (relayReplies !== undefined) {
      if (typeof relayReplies !== "boolean") throw new HttpError(400, "relayReplies must be true or false");
      data.relayReplies = relayReplies;
    }
    if (status !== undefined) {
      if (!LEAD_STATUSES.includes(status)) throw new HttpError(400, `status must be one of ${LEAD_STATUSES.join(", ")}`);
      data.status = status;
    }
    if (estimatedValue !== undefined) {
      const v = Number(estimatedValue);
      if (!Number.isFinite(v) || v < 0) throw new HttpError(400, "estimatedValue must be a non-negative number");
      data.estimatedValue = Math.round(v);
    }
    if (ownerId !== undefined) {
      if (user.role !== "ADMIN") throw new HttpError(403, "Only an admin can reassign a chat's owner");
      const owner = await db.user.findUnique({ where: { id: Number(ownerId) } });
      if (!owner || !["ADMIN", "SALES"].includes(owner.role)) throw new HttpError(400, "Unknown salesperson");
      data.ownerId = owner.id;
    }
    await db.conversation.update({ where: { id }, data });
  });
