// A shared chat stands in for a WhatsApp group while Meta blocks the Groups API for our number.
// Members stay in their own 1:1 chat with the business number, and this app passes each message
// on to the others. It uses the group tables; this id prefix marks it as not a real WhatsApp group.
export const SHARED_PREFIX = "SHARED-";

export const isSharedChat = (waGroupId: string | null | undefined) => Boolean(waGroupId?.startsWith(SHARED_PREFIX));

// Invite links open a WhatsApp chat with our number and a ready-typed message ending in "(ref CODE)".
// Members can forward them; whoever sends that message joins the chat. No I, O, 0 or 1 in codes.
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function newInviteLink(businessNumber: string, chatName: string) {
  const code = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
  return `https://wa.me/${businessNumber}?text=${encodeURIComponent(`Join ${chatName.slice(0, 60)} (ref ${code})`)}`;
}

/** The part of a stored invite link that matches the code in this message, or null if it has none. */
export function inviteCodeIn(text: string): string | null {
  const code = /\(ref ([A-HJ-NP-Z2-9]{12})\)/.exec(text)?.[1];
  return code ? encodeURIComponent(`ref ${code}`) : null;
}
