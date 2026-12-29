import { api, HttpError, requireUser } from "@/lib/access";
import { requestAppSync } from "@/lib/whatsapp";

const TYPES = ["smb_app_state_sync", "history"] as const;

export const POST = (req: Request) =>
  api(async () => {
    await requireUser("ADMIN");
    const { type } = await req.json();
    if (!TYPES.includes(type)) throw new HttpError(400, `type must be one of ${TYPES.join(", ")}`);
    await requestAppSync(type).catch((e) => {
      throw new HttpError(502, e instanceof Error ? e.message : String(e));
    });
  });
