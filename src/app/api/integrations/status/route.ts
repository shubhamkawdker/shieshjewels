import { api, requireUser } from "@/lib/access";
import { db } from "@/lib/db";
import { isLive, numberStatus } from "@/lib/whatsapp";

function mask(v: string | undefined) {
  if (!v) return null;
  return v.length <= 4 ? "••••" : `••••${v.slice(-4)}`;
}

export const GET = () =>
  api(async () => {
    await requireUser("ADMIN");
    const [lastInbound, lastOutbound, failedDeliveries, totalLeads, lastPhoneApp, coexistence] = await Promise.all([
      db.message.findFirst({ where: { direction: "IN" }, orderBy: { id: "desc" }, select: { createdAt: true } }),
      db.message.findFirst({ where: { direction: "OUT" }, orderBy: { id: "desc" }, select: { createdAt: true } }),
      db.delivery.count({ where: { status: "failed" } }),
      db.conversation.count({ where: { customerWaId: { not: null } } }),
      db.message.findFirst({ where: { direction: "OUT", senderUserId: null, groupId: null }, orderBy: { id: "desc" }, select: { createdAt: true } }),
      numberStatus().catch((e) => ({ error: e instanceof Error ? e.message : String(e) })),
    ]);
    return {
      mode: isLive() ? "live" : "mock",
      graphVersion: process.env.WHATSAPP_GRAPH_VERSION || "v26.0",
      env: {
        accessToken: Boolean(process.env.WHATSAPP_ACCESS_TOKEN),
        phoneNumberId: Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID),
        appSecret: Boolean(process.env.WHATSAPP_APP_SECRET),
        verifyToken: Boolean(process.env.WHATSAPP_VERIFY_TOKEN),
      },
      phoneNumberIdMasked: mask(process.env.WHATSAPP_PHONE_NUMBER_ID),
      lastInboundAt: lastInbound?.createdAt ?? null,
      lastOutboundAt: lastOutbound?.createdAt ?? null,
      failedDeliveries,
      totalLeads,
      coexistence,
      lastPhoneAppAt: lastPhoneApp?.createdAt ?? null,
    };
  });
