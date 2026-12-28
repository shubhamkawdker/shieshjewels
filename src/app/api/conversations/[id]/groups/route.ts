import { api, requireConversation, requireUser } from "@/lib/access";
import { addGroup } from "@/lib/inbox";

export const POST = (_: Request, { params }: { params: Promise<{ id: string }> }) =>
  api(async () => {
    const user = await requireUser();
    const { id } = await requireConversation(user, (await params).id);
    await addGroup(id);
  });
