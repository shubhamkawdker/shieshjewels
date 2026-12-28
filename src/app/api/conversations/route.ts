import { api, HttpError, requireUser, visibleTo } from "@/lib/access";
import { db } from "@/lib/db";
import { addGroup, CUSTOMERS_PER_GROUP } from "@/lib/inbox";

export const GET = () =>
  api(async () => {
    const user = await requireUser();
    const conversations = await db.conversation.findMany({
      where: visibleTo(user),
      include: { owner: { select: { name: true } } },
      orderBy: { updatedAt: "desc" },
    });
    return { user, conversations };
  });

export const POST = (req: Request) =>
  api(async () => {
    const user = await requireUser();
    const input = await req.json();
    const title = String(input.title ?? "").trim();
    const customerCompany = String(input.customerCompany ?? "").trim();
    const people = Number(input.people);
    if (!title || !customerCompany || title.length > 128 || customerCompany.length > 128) {
      throw new HttpError(400, "Enter a group name and customer company (up to 128 characters)");
    }
    if (!Number.isInteger(people) || people < 1 || people > 70) {
      throw new HttpError(400, "Number of customer people must be between 1 and 70");
    }
    // Only an admin may create a chat on behalf of someone else.
    let ownerId = user.id;
    if (user.role === "ADMIN" && input.ownerId) {
      const owner = await db.user.findUnique({ where: { id: Number(input.ownerId) } });
      if (!owner) throw new HttpError(400, "Unknown salesperson");
      ownerId = owner.id;
    }
    const conversation = await db.conversation.create({ data: { title, customerCompany, ownerId } });
    for (let i = 0; i < Math.ceil(people / CUSTOMERS_PER_GROUP); i++) await addGroup(conversation.id);
    return conversation;
  });
