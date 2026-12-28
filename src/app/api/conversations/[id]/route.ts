import { api, HttpError, requireConversation, requireUser } from "@/lib/access";
import { db } from "@/lib/db";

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
    const { relayReplies } = await req.json();
    if (typeof relayReplies !== "boolean") throw new HttpError(400, "relayReplies must be true or false");
    await db.conversation.update({ where: { id }, data: { relayReplies } });
  });
