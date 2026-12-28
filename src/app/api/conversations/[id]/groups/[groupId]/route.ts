import { api, HttpError, requireConversation, requireUser } from "@/lib/access";
import { db } from "@/lib/db";
import { removeGroup } from "@/lib/inbox";

type Ctx = { params: Promise<{ id: string; groupId: string }> };

export const DELETE = (_: Request, { params }: Ctx) =>
  api(async () => {
    const user = await requireUser();
    const { id } = await requireConversation(user, (await params).id);
    const { groupId } = await params;
    const group = await db.waGroup.findFirst({ where: { id: Number(groupId) || 0, conversationId: id } });
    if (!group) throw new HttpError(404, "Group not found");

    await removeGroup(group.id).catch((e) => {
      throw new HttpError(502, e instanceof Error ? e.message : String(e));
    });
  });
