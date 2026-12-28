import { api, HttpError, requireConversation, requireUser } from "@/lib/access";
import { MAX_TEXT, sendFromApp } from "@/lib/inbox";

export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  api(async () => {
    const user = await requireUser();
    const { id } = await requireConversation(user, (await params).id);
    const body = String((await req.json()).body ?? "").trim();
    if (!body || body.length > MAX_TEXT) throw new HttpError(400, `Message must be 1 to ${MAX_TEXT} characters`);
    await sendFromApp(id, user, body);
  });
