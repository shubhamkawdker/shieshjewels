import { api, HttpError, requireUser, visibleTo, type SessionUser } from "@/lib/access";
import { db } from "@/lib/db";
import { addGroup, CUSTOMERS_PER_GROUP, MAX_TEXT, sendFromApp } from "@/lib/inbox";
import { isRealConversation } from "@/lib/leads";
import { groupsShared, normalizeWaId, phoneProblem, templateName } from "@/lib/whatsapp";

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
    return { user, conversations, groupsShared: groupsShared(), canWriteFirst: Boolean(templateName()) };
  });

/** Writes to one phone number, creating its 1:1 lead if there is none yet. */
async function writeToNumber(user: SessionUser, input: any) {
  const waId = normalizeWaId(String(input.phone ?? ""));
  const problem = phoneProblem(waId);
  if (problem) throw new HttpError(400, problem);
  const name = String(input.name ?? "").trim();
  const customerCompany = String(input.customerCompany ?? "").trim();
  const body = String(input.body ?? "").trim();
  if (name.length > 128 || customerCompany.length > 128) throw new HttpError(400, "Name and company can have up to 128 characters");
  if (!body || body.length > MAX_TEXT) throw new HttpError(400, `Message must be 1 to ${MAX_TEXT} characters`);
  const conversation = await db.conversation.upsert({
    where: { customerWaId: waId },
    update: {},
    create: { title: name || waId, customerCompany, ownerId: user.id, customerWaId: waId },
  });
  if (user.role !== "ADMIN" && conversation.ownerId !== user.id) throw new HttpError(409, "You can't write to this number. Please ask an admin");
  await sendFromApp(conversation.id, user, body);
  return conversation;
}

export const POST = (req: Request) =>
  api(async () => {
    const user = await requireUser();
    const input = await req.json();
    if (input.phone !== undefined) return writeToNumber(user, input);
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
