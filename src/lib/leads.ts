import type { Prisma } from "@prisma/client";

// Shown once a conversation is real: either someone tried to start a WhatsApp group for it
// (whether or not that attempt succeeded — a failed attempt still needs to be visible so it
// can be seen and retried), or it's a direct 1:1 lead (which has no group at all).
export const isRealConversation: Prisma.ConversationWhereInput = {
  OR: [{ groups: { some: {} } }, { customerWaId: { not: null } }],
};
