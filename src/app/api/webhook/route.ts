import { createHmac, timingSafeEqual } from "node:crypto";
import { processWebhook } from "@/lib/inbox";
import { isLive } from "@/lib/whatsapp";

// Meta calls this once to verify the webhook address.
export function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const token = process.env.WHATSAPP_VERIFY_TOKEN;
  if (token && q.get("hub.mode") === "subscribe" && q.get("hub.verify_token") === token) {
    return new Response(q.get("hub.challenge"));
  }
  return new Response("Forbidden", { status: 403 });
}

export async function POST(req: Request) {
  // In mock mode nothing from outside is accepted; the simulator does not use this route.
  const appSecret = process.env.WHATSAPP_APP_SECRET;
  if (!isLive() || !appSecret) return new Response("Forbidden", { status: 403 });

  const raw = await req.text();
  const expected = Buffer.from("sha256=" + createHmac("sha256", appSecret).update(raw).digest("hex"));
  const given = Buffer.from(req.headers.get("x-hub-signature-256") ?? "");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return new Response("Bad signature", { status: 401 });
  }
  await processWebhook(JSON.parse(raw));
  return new Response("OK");
}
