import type { Prisma } from "@prisma/client";

// Shown once a conversation is real: either it has a group that actually exists on
// WhatsApp, or it's a direct 1:1 lead (which has no group at all).
export const isRealConversation: Prisma.ConversationWhereInput = {
  OR: [{ groups: { some: { waGroupId: { not: null }, error: null } } }, { customerWaId: { not: null } }],
};
