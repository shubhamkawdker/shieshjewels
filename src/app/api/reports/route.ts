import type { LeadStatus } from "@prisma/client";
import { api, requireUser, visibleTo } from "@/lib/access";
import { db } from "@/lib/db";
import { isRealConversation } from "@/lib/leads";

const STATUSES: LeadStatus[] = ["NEW", "CONTACTED", "QUALIFIED", "WON", "LOST"];

export const GET = () =>
  api(async () => {
    const user = await requireUser();
    const scope = { AND: [isRealConversation, visibleTo(user)] };

    const [grouped, totalIn, totalOut, outByRep] = await Promise.all([
      db.conversation.groupBy({ by: ["status"], where: scope, _count: { _all: true } }),
      db.message.count({ where: { direction: "IN", conversation: visibleTo(user) } }),
      db.message.count({ where: { direction: "OUT", conversation: visibleTo(user) } }),
      db.message.groupBy({
        by: ["senderUserId"],
        where: { direction: "OUT", senderUserId: { not: null }, conversation: visibleTo(user) },
        _count: { _all: true },
      }),
    ]);

    const pipeline = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<LeadStatus, number>;
    for (const g of grouped) pipeline[g.status] = g._count._all;

    const repIds = outByRep.map((r) => r.senderUserId!).filter(Boolean);
    const reps = repIds.length ? await db.user.findMany({ where: { id: { in: repIds } }, select: { id: true, name: true } }) : [];
    const repName = new Map(reps.map((r) => [r.id, r.name]));
    const messagesByRep = outByRep
      .map((r) => ({ userId: r.senderUserId!, name: repName.get(r.senderUserId!) ?? "Unknown", sent: r._count._all }))
      .sort((a, b) => b.sent - a.sent);

    const won = pipeline.WON;
    const lost = pipeline.LOST;
    const closed = won + lost;

    return {
      pipeline,
      messages: { received: totalIn, sent: totalOut },
      messagesByRep,
      conversion: { won, lost, closed, rate: closed ? won / closed : null },
    };
  });
