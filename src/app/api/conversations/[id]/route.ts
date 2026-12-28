import type { LeadStatus } from "@prisma/client";
import { api, HttpError, requireConversation, requireUser } from "@/lib/access";
import { db } from "@/lib/db";

const LEAD_STATUSES: LeadStatus[] = ["NEW", "CONTACTED", "QUALIFIED", "WON", "LOST"];

type Ctx = { params: Promise<{ id: string }> };

export const GET = (_: Request, { params }: Ctx) =>
  api(async () => {
    const user = await requireUser();
    const { id } = await requireConversation(user, (await params).id);
    return db.conversation.findUnique({
      where: { id },
      include: {
        // Only groups that actually exist on WhatsApp are shown to the admin.
        groups: {
          where: { waGroupId: { not: null }, error: null },
          include: { participants: { where: { leftAt: null } } },
          orderBy: { id: "asc" },
        },
        messages: {
          include: { deliveries: true, group: { select: { name: true } } },
          orderBy: { id: "asc" },
        },
      },
    });
  });

export const PATCH = (req: Request, { params }: Ctx) =>
  api(async () => {
    const user = await requireUser();
    const { id } = await requireConversation(user, (await params).id);
    const { relayReplies, status, followUpAt } = await req.json();
    const data: { relayReplies?: boolean; status?: LeadStatus; followUpAt?: Date | null } = {};
    if (relayReplies !== undefined) {
      if (typeof relayReplies !== "boolean") throw new HttpError(400, "relayReplies must be true or false");
      data.relayReplies = relayReplies;
    }
    if (status !== undefined) {
      if (!LEAD_STATUSES.includes(status)) throw new HttpError(400, `status must be one of ${LEAD_STATUSES.join(", ")}`);
      data.status = status;
    }
    if (followUpAt !== undefined) {
      if (followUpAt === null) {
        data.followUpAt = null;
      } else {
        const d = new Date(followUpAt);
        if (Number.isNaN(d.getTime())) throw new HttpError(400, "followUpAt must be a valid date or null");
        data.followUpAt = d;
      }
    }
    await db.conversation.update({ where: { id }, data });
  });
