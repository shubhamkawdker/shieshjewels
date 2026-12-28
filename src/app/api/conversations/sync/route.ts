import { api, HttpError, requireUser } from "@/lib/access";
import { db } from "@/lib/db";
import { listGroups } from "@/lib/whatsapp";

/** Pulls in WhatsApp groups that already exist for this number but were never created through this app. */
export const POST = () =>
  api(async () => {
    const user = await requireUser();
    const remote = await listGroups().catch((e) => {
      throw new HttpError(502, e instanceof Error ? e.message : String(e));
    });
    let added = 0;
    for (const g of remote) {
      const existing = await db.waGroup.findUnique({ where: { waGroupId: g.id } });
      if (existing) continue;
      const title = (g.subject || "WhatsApp group").slice(0, 128);
      await db.conversation.create({
        data: {
          title,
          customerCompany: "",
          ownerId: user.id,
          groups: { create: { name: title, waGroupId: g.id } },
        },
      });
      added++;
    }
    return { found: remote.length, added };
  });
