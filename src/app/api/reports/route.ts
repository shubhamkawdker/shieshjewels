import type { LeadStatus } from "@prisma/client";
import { api, requireUser, visibleTo } from "@/lib/access";
import { db } from "@/lib/db";
import { isRealConversation } from "@/lib/leads";

const STATUSES: LeadStatus[] = ["NEW", "QUALIFIED", "PROPOSAL", "FOLLOWUP", "WON", "LOST"];

export const GET = () =>
  api(async () => {
    const user = await requireUser();
    const scope = { AND: [isRealConversation, visibleTo(user)] };

    const [grouped, totalIn, totalOut, outByRep, scopedConversations, allConversations, messagesPerConversation, allUsers] =
      await Promise.all([
        db.conversation.groupBy({ by: ["status"], where: scope, _count: { _all: true } }),
        db.message.count({ where: { direction: "IN", conversation: visibleTo(user) } }),
        db.message.count({ where: { direction: "OUT", conversation: visibleTo(user) } }),
        db.message.groupBy({
          by: ["senderUserId"],
          where: { direction: "OUT", senderUserId: { not: null }, conversation: visibleTo(user) },
          _count: { _all: true },
        }),
        db.conversation.findMany({ where: scope, select: { estimatedValue: true, customerWaId: true } }),
        // Representative activity is org-wide, like the Sales Team roster: not scoped to visibleTo.
        db.conversation.findMany({ where: isRealConversation, select: { id: true, ownerId: true, estimatedValue: true } }),
        db.message.groupBy({ by: ["conversationId"], _count: { _all: true } }),
        db.user.findMany({ where: { role: { in: ["ADMIN", "SALES"] } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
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

    const pipelineValue = scopedConversations.reduce((sum, c) => sum + c.estimatedValue, 0);
    const groupConversations = scopedConversations.filter((c) => !c.customerWaId).length;

    const msgCountByConversation = new Map(messagesPerConversation.map((m) => [m.conversationId, m._count._all]));
    const activityByRep = allUsers.map((u) => {
      const owned = allConversations.filter((c) => c.ownerId === u.id);
      const messages = owned.reduce((sum, c) => sum + (msgCountByConversation.get(c.id) ?? 0), 0);
      const value = owned.reduce((sum, c) => sum + c.estimatedValue, 0);
      return { userId: u.id, name: u.name, leads: owned.length, messages, value };
    });

    return {
      pipeline,
      pipelineValue,
      groupConversations,
      messages: { received: totalIn, sent: totalOut },
      messagesByRep,
      activityByRep,
      conversion: { won, lost, closed, rate: closed ? won / closed : null },
    };
  });
