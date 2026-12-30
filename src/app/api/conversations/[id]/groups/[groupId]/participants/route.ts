import { api, HttpError, requireConversation, requireUser } from "@/lib/access";
import { db } from "@/lib/db";
import { sharedChatProblem, welcomeToSharedChat } from "@/lib/inbox";
import { isSharedChat } from "@/lib/shared";
import { addParticipants, normalizeWaId, phoneProblem } from "@/lib/whatsapp";

type Ctx = { params: Promise<{ id: string; groupId: string }> };

export const POST = (req: Request, { params }: Ctx) =>
  api(async () => {
    const user = await requireUser();
    const { id, groupId } = await params;
    const { id: conversationId } = await requireConversation(user, id);
    const group = await db.waGroup.findFirst({
      where: { id: Number(groupId) || 0, conversationId, waGroupId: { not: null }, error: null },
    });
    if (!group) throw new HttpError(404, "Group not found");

    const { phone } = await req.json();
    const waId = normalizeWaId(String(phone || ""));
    const badNumber = phoneProblem(waId);
    if (badNumber) throw new HttpError(400, badNumber);

    const shared = isSharedChat(group.waGroupId);
    const problem = shared ? await sharedChatProblem(group.id, [waId]) : null;
    if (problem) throw new HttpError(409, problem);

    await addParticipants(group.waGroupId!, [waId]).catch((e) => {
      throw new HttpError(502, e instanceof Error ? e.message : String(e));
    });

    await db.participant.upsert({
      where: { groupId_waId: { groupId: group.id, waId } },
      create: { groupId: group.id, waId },
      update: { leftAt: null },
    });
    if (shared) await welcomeToSharedChat(group.id, [waId]);
  });

/** Removes someone from a shared chat. They can't rejoin with the invite link, but can be added again here. */
export const DELETE = (req: Request, { params }: Ctx) =>
  api(async () => {
    const user = await requireUser();
    const { id, groupId } = await params;
    const { id: conversationId } = await requireConversation(user, id);
    const group = await db.waGroup.findFirst({ where: { id: Number(groupId) || 0, conversationId } });
    if (!group) throw new HttpError(404, "Group not found");
    if (!isSharedChat(group.waGroupId)) throw new HttpError(400, "People can only be removed from shared chats");
    const { waId } = await req.json();
    const removed = await db.participant.updateMany({
      where: { groupId: group.id, waId: String(waId), leftAt: null },
      data: { leftAt: new Date() },
    });
    if (!removed.count) throw new HttpError(404, "This person is not in the chat");
  });
