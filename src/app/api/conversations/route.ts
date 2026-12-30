import { api, HttpError, requireUser, visibleTo } from "@/lib/access";
import { db } from "@/lib/db";
import { addGroup, CUSTOMERS_PER_GROUP } from "@/lib/inbox";
import { isRealConversation } from "@/lib/leads";
import { groupsShared, normalizeWaId, phoneProblem } from "@/lib/whatsapp";

export const GET = () =>
  api(async () => {
    const user = await requireUser();
    const rows = await db.conversation.findMany({
      where: { AND: [isRealConversation, visibleTo(user)] },
      orderBy: { updatedAt: "desc" },
      include: {
        owner: { select: { name: true } },
        _count: { select: { messages: true } },
        messages: { take: 1, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { body: true, direction: true, createdAt: true } },
      },
    });
    const conversations = rows.map(({ messages, _count, owner, ...c }) => ({
      ...c,
      ownerName: owner.name,
      messageCount: _count.messages,
      lastMessage: messages[0] ?? null,
    }));
    return { user, conversations, groupsShared: groupsShared() };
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
    const rawPhoneNumbers: unknown[] = Array.isArray(input.phoneNumbers) ? input.phoneNumbers : [];
    const phoneNumbers: string[] = [...new Set(rawPhoneNumbers.map((p) => normalizeWaId(String(p))).filter(Boolean))];
    const badNumber = phoneNumbers.map(phoneProblem).find(Boolean);
    if (badNumber) throw new HttpError(400, badNumber);
    if (phoneNumbers.length > people) {
      throw new HttpError(400, "You listed more phone numbers than the number of customer people");
    }
    // Only an admin may create a chat on behalf of someone else.
    let ownerId = user.id;
    if (user.role === "ADMIN" && input.ownerId) {
      const owner = await db.user.findUnique({ where: { id: Number(input.ownerId) } });
      if (!owner) throw new HttpError(400, "Unknown salesperson");
      ownerId = owner.id;
    }
    const conversation = await db.conversation.create({ data: { title, customerCompany, ownerId } });
    const groupCount = Math.ceil(people / CUSTOMERS_PER_GROUP);
    for (let i = 0; i < groupCount; i++) {
      await addGroup(conversation.id, phoneNumbers.slice(i * CUSTOMERS_PER_GROUP, (i + 1) * CUSTOMERS_PER_GROUP));
    }
    return conversation;
  });
