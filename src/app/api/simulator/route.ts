import { randomUUID } from "node:crypto";
import { api, HttpError, requireUser } from "@/lib/access";
import { db } from "@/lib/db";
import { CUSTOMERS_PER_GROUP, processWebhook } from "@/lib/inbox";
import { isLive } from "@/lib/whatsapp";

async function guard() {
  if (isLive()) throw new HttpError(404, "Simulator is off in live mode");
  await requireUser("ADMIN");
}

export const GET = () =>
  api(async () => {
    await guard();
    return db.waGroup.findMany({
      where: { waGroupId: { not: null } },
      include: {
        participants: { where: { leftAt: null } },
        messages: true,
        deliveries: { include: { message: true } },
      },
      orderBy: { id: "desc" },
    });
  });

// Builds the same kind of payload WhatsApp would send to our webhook.
export const POST = (req: Request) =>
  api(async () => {
    await guard();
    const { groupId, phone, name, text } = await req.json();
    const from = String(phone ?? "").replace(/\D/g, "");
    if (from.length < 8 || !String(name ?? "").trim()) throw new HttpError(400, "Enter a name and phone number");
    const group = await db.waGroup.findUnique({
      where: { id: Number(groupId) },
      include: { participants: { where: { leftAt: null } } },
    });
    if (!group?.waGroupId) throw new HttpError(404, "Group not found");

    const member = group.participants.some((p) => p.waId === from);
    if (!member && group.participants.length >= CUSTOMERS_PER_GROUP) {
      throw new HttpError(409, `This group is full (${CUSTOMERS_PER_GROUP} customer people)`);
    }
    if (!member) {
      await processWebhook({
        entry: [{ changes: [{ value: { groups: [
          { type: "participant_joined", group_id: group.waGroupId, participants: [{ wa_id: from, name }] },
        ] } }] }],
      });
    }
    if (String(text ?? "").trim()) {
      await processWebhook({
        entry: [{ changes: [{ value: {
          contacts: [{ wa_id: from, profile: { name } }],
          messages: [{ id: `wamid.SIM-${randomUUID()}`, from, group_id: group.waGroupId, type: "text", text: { body: String(text).trim() } }],
        } }] }],
      });
    }
  });
