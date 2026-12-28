import { api, requireUser } from "@/lib/access";

export const GET = () =>
  api(async () => {
    await requireUser();
    const { isLive } = await import("@/lib/whatsapp");
    if (!isLive()) return { live: false };
    const version = process.env.WHATSAPP_GRAPH_VERSION || "v26.0";
    const res = await fetch(
      `https://graph.facebook.com/${version}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/groups?limit=200`,
      { headers: { Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}` } },
    );
    const body = await res.json().catch(() => ({}));
    return { status: res.status, body };
  });
