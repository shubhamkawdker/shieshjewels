import { api, HttpError, requireUser, visibleTo } from "@/lib/access";
import { db } from "@/lib/db";

export const GET = () =>
  api(async () => {
    const user = await requireUser();
    const followups = await db.followup.findMany({
      where: { conversation: visibleTo(user) },
      include: {
        owner: { select: { name: true } },
        conversation: { select: { id: true, title: true, customerCompany: true, status: true } },
      },
      orderBy: { dueAt: "asc" },
    });
    return { followups };
  });

export const POST = (req: Request) =>
  api(async () => {
    const user = await requireUser();
    const { conversationId, dueAt, note, ownerId } = await req.json();
    const conversation = await db.conversation.findFirst({
      where: { AND: [{ id: Number(conversationId) || 0 }, visibleTo(user)] },
    });
    if (!conversation) throw new HttpError(404, "Lead not found");

    const due = new Date(dueAt);
    if (Number.isNaN(due.getTime())) throw new HttpError(400, "dueAt must be a valid date");

    const trimmedNote = String(note ?? "").trim();
    if (!trimmedNote) throw new HttpError(400, "note is required");

    let owner = conversation.ownerId;
    if (ownerId !== undefined && ownerId !== null && ownerId !== "") {
      const candidate = await db.user.findUnique({ where: { id: Number(ownerId) } });
      if (!candidate || !["ADMIN", "SALES"].includes(candidate.role)) throw new HttpError(400, "Invalid owner");
      owner = candidate.id;
    }

    const followup = await db.followup.create({
      data: { conversationId: conversation.id, ownerId: owner, dueAt: due, note: trimmedNote },
    });
    return { followup };
  });
