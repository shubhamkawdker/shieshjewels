import { api, HttpError, requireConversation, requireUser } from "@/lib/access";
import { db } from "@/lib/db";
import { addParticipants } from "@/lib/whatsapp";

type Ctx = { params: Promise<{ id: string; groupId: string }> };

// Indian numbers are often typed without the country code; assume 91 for a bare 10-digit number.
function normalizeWaId(raw: string) {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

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
    if (waId.length < 10) throw new HttpError(400, "Enter a valid phone number");

    await addParticipants(group.waGroupId!, [waId]).catch((e) => {
      throw new HttpError(502, e instanceof Error ? e.message : String(e));
    });

    await db.participant.upsert({
      where: { groupId_waId: { groupId: group.id, waId } },
      create: { groupId: group.id, waId },
      update: { leftAt: null },
    });
  });
