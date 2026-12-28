import { api, HttpError, requireUser, visibleTo } from "@/lib/access";
import { db } from "@/lib/db";
import { addGroup, CUSTOMERS_PER_GROUP } from "@/lib/inbox";

// Shown once a conversation is real: either it has a group that actually exists on
// WhatsApp, or it's a direct 1:1 lead (which has no group at all).
const isReal = {
  OR: [{ groups: { some: { waGroupId: { not: null }, error: null } } }, { customerWaId: { not: null } }],
};

export const GET = () =>
  api(async () => {
    const user = await requireUser();
    const conversations = await db.conversation.findMany({
      where: { AND: [isReal, visibleTo(user)] },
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
    const rawPhoneNumbers: unknown[] = Array.isArray(input.phoneNumbers) ? input.phoneNumbers : [];
    const phoneNumbers: string[] = [...new Set(rawPhoneNumbers.map((p) => String(p).trim()).filter(Boolean))];
    if (!phoneNumbers.every((p) => /^\d{7,15}$/.test(p))) {
      throw new HttpError(400, "Phone numbers must be digits only, e.g. 919800000001");
    }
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
