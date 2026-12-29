import { api, HttpError, requireUser, visibleTo } from "@/lib/access";
import { db } from "@/lib/db";

type Ctx = { params: Promise<{ id: string }> };

export const DELETE = (_: Request, { params }: Ctx) =>
  api(async () => {
    const user = await requireUser();
    const id = Number((await params).id) || 0;
    const followup = await db.followup.findFirst({
      where: { AND: [{ id }, { conversation: visibleTo(user) }] },
    });
    if (!followup) throw new HttpError(404, "Follow-up not found");
    await db.followup.delete({ where: { id } });
  });
