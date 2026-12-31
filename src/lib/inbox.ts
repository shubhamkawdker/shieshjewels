import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { inviteCodeIn, isSharedChat, SHARED_PREFIX } from "./shared";
import { addParticipants, createGroup, deleteGroup, sendChoice, sendGroupText, sendTemplate, sendText, templateName } from "./whatsapp";

/** Participant limit is 8 and we assume the business number takes one of them. */
export const CUSTOMERS_PER_GROUP = 7;
export const MAX_TEXT = 4096;

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

const REPLY_WINDOW_MS = 24 * 60 * 60 * 1000;

/** WhatsApp only accepts free text for 24 hours after the person last wrote to us. */
async function canSendFreely(waId: string) {
  const recent = await db.message.findFirst({
    where: { senderWaId: waId, direction: "IN", createdAt: { gt: new Date(Date.now() - REPLY_WINDOW_MS) } },
    select: { id: true },
  });
  return Boolean(recent);
}

/** Sends our own message to one person: as plain text if WhatsApp allows it now, otherwise inside the approved template. */
async function sendToPerson(waId: string, text: string) {
  return templateName() && !(await canSendFreely(waId)) ? sendTemplate(waId, text) : sendText(waId, text);
}

/** `phoneNumbers`, if given, are invited into this group directly instead of waiting for the invite link. */
export async function addGroup(conversationId: number, phoneNumbers: string[] = []) {
  const conversation = await db.conversation.findUniqueOrThrow({
    where: { id: conversationId },
    include: { _count: { select: { groups: true } } },
  });
  const n = conversation._count.groups + 1;
  const suffix = n > 1 ? ` (${n})` : "";
  const name = conversation.title.slice(0, 128 - suffix.length) + suffix;
  const group = await db.waGroup.create({ data: { conversationId, name } });
  try {
    const created = await createGroup(name);
    await db.waGroup.update({ where: { id: group.id }, data: created });
    if (created.waGroupId && phoneNumbers.length) {
      const added = await addParticipants(created.waGroupId, phoneNumbers);
      for (const waId of added) {
        await db.participant.upsert({
          where: { groupId_waId: { groupId: group.id, waId } },
          update: {},
          create: { groupId: group.id, waId },
        });
      }
      if (isSharedChat(created.waGroupId)) await welcomeToSharedChat(group.id, added);
    }
  } catch (e) {
    await db.waGroup.update({ where: { id: group.id }, data: { error: errorText(e) } });
  }
}

/** Why these people can't be added to this shared chat, or null. One person may be in several chats. */
export async function sharedChatProblem(groupId: number, waIds: string[]): Promise<string | null> {
  const group = await db.waGroup.findUniqueOrThrow({ where: { id: groupId } });
  const already = await db.participant.findFirst({
    where: { waId: { in: waIds }, leftAt: null, group: { conversationId: group.conversationId } },
  });
  if (already) return `${already.name || already.waId} is already in this conversation`;
  const members = await db.participant.count({ where: { groupId, leftAt: null } });
  return members + waIds.length > CUSTOMERS_PER_GROUP ? `This chat is full (${CUSTOMERS_PER_GROUP} people)` : null;
}

/** The shared chats this person is in now, oldest first. */
const sharedChatsOf = (waId: string) =>
  db.waGroup.findMany({
    where: { waGroupId: { startsWith: SHARED_PREFIX }, participants: { some: { waId, leftAt: null } } },
    orderBy: { id: "asc" },
  });

/** Names new members we already know from their 1:1 chat, and tells them their messages are now shared. */
export async function welcomeToSharedChat(groupId: number, waIds: string[]) {
  const group = await db.waGroup.findUniqueOrThrow({ where: { id: groupId } });
  const known = await db.conversation.findMany({ where: { customerWaId: { in: waIds } } });
  for (const c of known) {
    await db.participant.updateMany({ where: { groupId, waId: c.customerWaId!, name: null }, data: { name: c.title } });
  }
  const body = `You have been added to the shared chat "${group.name}". Messages you send here, with your name, go to everyone in it.${group.inviteLink ? `\n\nTo add someone, forward this link to them:\n${group.inviteLink}` : ""}`;
  const message = await db.message.create({
    data: { conversationId: group.conversationId, groupId, direction: "OUT", senderName: "Automatic notice", body },
  });
  await deliverToMembers(message.id, groupId, body, { waId: { in: waIds } });
}

/**
 * Sends one stored message to a shared chat's members 1:1, recording the result for each person.
 * Someone in several shared chats sees them all in one WhatsApp chat, so theirs starts with the chat's name.
 * Pass `sendText` for messages the members cause themselves, so a busy chat never sends paid templates.
 */
async function deliverToMembers(messageId: number, groupId: number, text: string, filter: Prisma.ParticipantWhereInput = {}, send = sendToPerson) {
  const group = await db.waGroup.findUniqueOrThrow({ where: { id: groupId } });
  const members = await db.participant.findMany({ where: { AND: [{ groupId, leftAt: null }, filter] } });
  await Promise.all(members.map(async (p) => {
    try {
      const several = (await sharedChatsOf(p.waId)).length > 1;
      const waMessageId = await send(p.waId, (several ? `*${group.name}*\n${text}` : text).slice(0, MAX_TEXT));
      await db.delivery.create({ data: { messageId, groupId, waMessageId, status: "sent" } });
    } catch (e) {
      await db.delivery.create({ data: { messageId, groupId, status: "failed", error: `${p.name || p.waId}: ${errorText(e)}` } });
    }
  }));
}

const KEEP_CHAT_MS = 30 * 60 * 1000;

/**
 * Which of a person's several shared chats a message is for, or null if we can't be sure.
 * Guessing wrong would show it to other customers, so only two things count: they replied to a
 * message from that chat, or they wrote there in the last 30 minutes and no other chat has been active since.
 */
async function intendedChat<G extends { id: number; conversationId: number }>(waId: string, repliedTo: string | undefined, chats: G[]) {
  if (repliedTo) {
    const delivery = await db.delivery.findUnique({ where: { waMessageId: repliedTo } });
    const chat = chats.find((g) => g.id === delivery?.groupId);
    if (chat) return chat;
  }
  const last = await db.message.findFirst({
    where: { senderWaId: waId, direction: "IN", groupId: { in: chats.map((g) => g.id) }, createdAt: { gt: new Date(Date.now() - KEEP_CHAT_MS) } },
    orderBy: { id: "desc" },
  });
  const chat = chats.find((g) => g.id === last?.groupId);
  if (!last || !chat) return null;
  const others = chats.filter((g) => g.id !== chat.id).map((g) => g.conversationId);
  const newer = await db.message.count({ where: { conversationId: { in: others }, id: { gt: last.id } } });
  return newer ? null : chat;
}

const CHOICE_PREFIX = "shared-chat:";

/** Keeps the message in the person's own 1:1 chat, seen by nobody else in a group, and asks which chat it is for. */
async function askWhichChat(waId: string, name: string, m: any, body: string, chats: { id: number; name: string }[]) {
  const conversation = await directConversation(waId, name);
  const stored = await storeDirectMessage({
    conversationId: conversation.id, direction: "IN", senderName: name, senderWaId: waId, body, waMessageId: m.id, createdAt: sentAt(m.timestamp),
  });
  if (!stored) return; // the same webhook again
  const held = await db.message.findUniqueOrThrow({ where: { waMessageId: m.id } });
  const options = chats.slice(0, 10).map((g, i) => ({ id: `${CHOICE_PREFIX}${g.id}:${held.id}`, title: `${i + 1}. ${g.name}` }));
  const question = `Which chat is this message for?\n\n${options.map((o) => o.title).join("\n")}\n\nTip: swipe a message to reply in its chat.`;
  await sendChoice(waId, question.slice(0, 1024), options).catch((e) => console.error("Could not ask which chat:", errorText(e)));
}

/** The person tapped a chat: move the message they wrote out of their 1:1 chat and share it there. */
async function receiveChoice(waId: string, choice: string) {
  const [groupId, messageId] = choice.slice(CHOICE_PREFIX.length).split(":").map(Number);
  const group = (await sharedChatsOf(waId)).find((g) => g.id === groupId);
  const held = await db.message.findFirst({ where: { id: messageId || 0, senderWaId: waId, groupId: null, direction: "IN" } });
  if (!group || !held) return;
  // Conditional, so a second tap or a repeated webhook can't share it twice.
  const moved = await db.message.updateMany({ where: { id: held.id, groupId: null }, data: { conversationId: group.conversationId, groupId } });
  if (!moved.count) return;
  await db.conversation.update({ where: { id: group.conversationId }, data: { updatedAt: new Date() } });
  // Drop the 1:1 lead if it only existed to hold this message.
  await db.conversation.deleteMany({
    where: { id: held.conversationId, customerWaId: waId, status: "NEW", estimatedValue: 0, messages: { none: {} }, followups: { none: {} } },
  });
  await shareInChat(held.id, groupId, waId, held.senderName, held.body);
}

/** Someone sent the ready-typed message of an invite link. Returns false if it matches no chat. */
async function joinByInvite(waId: string, name: string, m: any, code: string) {
  const group = await db.waGroup.findFirst({
    where: { waGroupId: { startsWith: SHARED_PREFIX }, inviteLink: { contains: code } },
    include: { participants: { where: { waId } } },
  });
  if (!group) return false;
  const reply = (text: string) => sendText(waId, text).catch((e) => console.error("Could not answer an invite:", errorText(e)));
  // Like WhatsApp groups: someone the company removed can't come back with the link.
  if (group.participants[0]?.leftAt) {
    await reply(`You can't join "${group.name}" with this link. Please ask us to add you.`);
    return true;
  }
  const problem = await sharedChatProblem(group.id, [waId]);
  if (problem) {
    await reply(group.participants.length ? `You are already in "${group.name}".` : `You can't join "${group.name}": ${problem}`);
    return true;
  }
  let message;
  try {
    message = await db.message.create({
      data: {
        conversationId: group.conversationId, groupId: group.id, direction: "IN", senderName: name, senderWaId: waId,
        body: "Joined with the invite link", waMessageId: m.id,
      },
    });
  } catch (e: any) {
    if (e?.code === "P2002") return true; // the same webhook again
    throw e;
  }
  await db.participant.create({ data: { groupId: group.id, waId, name } });
  await db.conversation.update({ where: { id: group.conversationId }, data: { updatedAt: new Date() } });
  await deliverToMembers(message.id, group.id, `${name} joined "${group.name}" with the invite link.`, { waId: { not: waId } }, sendText);
  await welcomeToSharedChat(group.id, [waId]);
  return true;
}

const shareInChat = (messageId: number, groupId: number, waId: string, name: string, body: string) =>
  deliverToMembers(messageId, groupId, `${name}: ${body}`, { waId: { not: waId } }, sendText);

/** Dissolves the group on WhatsApp (if it ever got there) and removes it from this app. */
export async function removeGroup(groupId: number) {
  const group = await db.waGroup.findUniqueOrThrow({ where: { id: groupId } });
  if (group.waGroupId) await deleteGroup(group.waGroupId);

  await db.message.updateMany({ where: { groupId }, data: { groupId: null } });
  await db.delivery.deleteMany({ where: { groupId } });
  await db.participant.deleteMany({ where: { groupId } });
  await db.waGroup.delete({ where: { id: groupId } });

  const remaining = await db.waGroup.count({ where: { conversationId: group.conversationId } });
  if (remaining === 0) {
    await db.message.deleteMany({ where: { conversationId: group.conversationId } });
    await db.conversation.delete({ where: { id: group.conversationId } });
  }
}

/** Send one stored message to the given groups and record the result for each. */
async function deliver(messageId: number, groups: { id: number; waGroupId: string | null }[], text: string) {
  for (const group of groups) {
    if (isSharedChat(group.waGroupId)) {
      await deliverToMembers(messageId, group.id, text);
      continue;
    }
    try {
      if (!group.waGroupId) throw new Error("Group is not ready yet");
      const waMessageId = await sendGroupText(group.waGroupId, text);
      await db.delivery.create({ data: { messageId, groupId: group.id, waMessageId, status: "sent" } });
    } catch (e) {
      await db.delivery.create({ data: { messageId, groupId: group.id, status: "failed", error: errorText(e) } });
    }
  }
}

/** Spreads new inbound leads across sales reps by picking whoever currently owns the fewest conversations. */
async function assignRep() {
  const withCounts = { include: { _count: { select: { conversations: true } } } } as const;
  const reps = await db.user.findMany({ where: { role: "SALES" }, ...withCounts });
  const pool = reps.length ? reps : await db.user.findMany({ where: { role: "ADMIN" }, ...withCounts });
  if (!pool.length) throw new Error("No user to assign this lead to");
  return pool.reduce((least, u) => (u._count.conversations < least._count.conversations ? u : least));
}

export async function sendFromApp(conversationId: number, user: { id: number; name: string }, body: string) {
  const conversation = await db.conversation.findUniqueOrThrow({ where: { id: conversationId } });
  // The salesperson's name is stored here only. The text sent to WhatsApp is unchanged.
  const message = await db.message.create({
    data: { conversationId, direction: "OUT", senderUserId: user.id, senderName: user.name, body },
  });
  await db.conversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } });

  if (conversation.customerWaId) {
    try {
      const waMessageId = await sendToPerson(conversation.customerWaId, body);
      await db.delivery.create({ data: { messageId: message.id, waMessageId, status: "sent" } });
    } catch (e) {
      await db.delivery.create({ data: { messageId: message.id, status: "failed", error: errorText(e) } });
    }
    return;
  }

  const groups = await db.waGroup.findMany({ where: { conversationId } });
  await deliver(message.id, groups, body);
}

const messageBody = (m: any): string =>
  m.type === "text" ? m.text?.body ?? "" : `[${m.type}] ${m[m.type]?.caption ?? ""}`.trim();

/** The lead for this customer's 1:1 chat, created (and assigned to a rep) the first time they appear. */
async function directConversation(waId: string, name: string) {
  const existing = await db.conversation.findUnique({ where: { customerWaId: waId } });
  if (existing) return existing;
  const rep = await assignRep();
  // upsert, not create: a concurrent/retried delivery for the same new customer can race here,
  // and create() would throw an uncaught unique-constraint error on customerWaId.
  return db.conversation.upsert({
    where: { customerWaId: waId },
    update: {},
    create: { title: name, customerCompany: "", ownerId: rep.id, customerWaId: waId },
  });
}

/** Stores one message of a 1:1 chat; returns false if WhatsApp already delivered it before. */
async function storeDirectMessage(data: {
  conversationId: number; direction: "IN" | "OUT"; senderName: string; senderWaId?: string;
  body: string; waMessageId: string; createdAt?: Date;
}) {
  try {
    await db.message.create({ data });
  } catch (e: any) {
    if (e?.code === "P2002") return false;
    throw e;
  }
  const at = data.createdAt ?? new Date();
  await db.conversation.updateMany({ where: { id: data.conversationId, updatedAt: { lt: at } }, data: { updatedAt: at } });
  return true;
}

const sentAt = (timestamp: unknown) => {
  const s = Number(timestamp);
  return Number.isFinite(s) && s > 0 ? new Date(s * 1000) : new Date();
};

/** A direct 1:1 enquiry: find the lead for this customer, or auto-create one, then store the message. */
async function receiveDirectMessage(waId: string, name: string, body: string, waMessageId: string, timestamp: unknown) {
  const conversation = await directConversation(waId, name);
  await storeDirectMessage({
    conversationId: conversation.id, direction: "IN", senderName: name, senderWaId: waId, body, waMessageId,
    createdAt: sentAt(timestamp),
  });
}

const PHONE_APP_SENDER = "WhatsApp app";

/** Coexistence: a message the business sent from the WhatsApp Business phone app, so it shows in the thread too. */
async function receiveEcho(m: any) {
  const customer: string | undefined = m?.to ?? m?.to_user_id;
  if (!m?.id || !customer) return;
  const conversation = await directConversation(customer, customer);
  await storeDirectMessage({
    conversationId: conversation.id, direction: "OUT", senderName: PHONE_APP_SENDER,
    body: messageBody(m), waMessageId: m.id, createdAt: sentAt(m.timestamp),
  });
}

/** Coexistence: one-time import of past 1:1 chats from the phone app after onboarding (group chats are not included). */
async function receiveHistory(chunk: any, businessNumber: string) {
  for (const thread of chunk?.threads ?? []) {
    const customer: string | undefined = thread?.id;
    if (!customer) continue;
    const conversation = await directConversation(customer, customer);
    for (const m of thread.messages ?? []) {
      if (!m?.id) continue;
      const fromBusiness = m.from === businessNumber || (m.to && m.to === customer);
      await storeDirectMessage({
        conversationId: conversation.id,
        direction: fromBusiness ? "OUT" : "IN",
        senderName: fromBusiness ? PHONE_APP_SENDER : conversation.title,
        senderWaId: fromBusiness ? undefined : customer,
        body: messageBody(m), waMessageId: m.id, createdAt: sentAt(m.timestamp),
      });
    }
  }
}

/** Coexistence: phone-app contacts, used to give leads still named by their number a real name. */
async function receiveContact(item: any) {
  const phone: string | undefined = item?.contact?.phone_number?.replace(/\D/g, "");
  const name: string | undefined = item?.contact?.full_name || item?.contact?.first_name;
  if (item?.type !== "contact" || item?.action === "remove" || !phone || !name) return;
  await db.conversation.updateMany({ where: { customerWaId: phone, title: phone }, data: { title: name.slice(0, 128) } });
}

async function receiveMessage(m: any, contacts: any[]) {
  if (!m?.id) return;
  const waId: string = m.from ?? m.from_user_id ?? "unknown";
  const contact = contacts.find((c) => c.wa_id === m.from || c.user_id === m.from_user_id);
  const name: string = contact?.profile?.name || waId;
  const body: string = messageBody(m);

  const choice: string | undefined = m.interactive?.button_reply?.id ?? m.interactive?.list_reply?.id;
  if (choice?.startsWith(CHOICE_PREFIX)) return receiveChoice(waId, choice);

  const invite = m.group_id ? null : inviteCodeIn(body);
  if (invite && (await joinByInvite(waId, name, m, invite))) return;

  let groupId: number | undefined;
  if (!m.group_id) {
    // A member of a shared chat writes from their 1:1 chat, so there is no group_id to go by.
    const chats = await sharedChatsOf(waId);
    if (!chats.length) return receiveDirectMessage(waId, name, body, m.id, m.timestamp);
    const chat = chats.length === 1 ? chats[0] : await intendedChat(waId, m.context?.id, chats);
    if (!chat) return askWhichChat(waId, name, m, body, chats);
    groupId = chat.id;
  }
  const group = await db.waGroup.findUnique({
    where: groupId ? { id: groupId } : { waGroupId: m.group_id },
    include: { conversation: true },
  });
  if (!group) return;

  let message;
  try {
    message = await db.message.create({
      data: {
        conversationId: group.conversationId, groupId: group.id, direction: "IN",
        senderName: name, senderWaId: waId, body, waMessageId: m.id,
      },
    });
  } catch (e: any) {
    if (e?.code === "P2002") return; // WhatsApp delivered the same webhook twice
    throw e;
  }
  await db.participant.upsert({
    where: { groupId_waId: { groupId: group.id, waId } },
    update: { name, leftAt: null },
    create: { groupId: group.id, waId, name },
  });
  await db.conversation.update({ where: { id: group.conversationId }, data: { updatedAt: new Date() } });

  if (isSharedChat(group.waGroupId)) {
    await shareInChat(message.id, group.id, waId, name, body);
  }
  if (group.conversation.relayReplies) {
    const others = await db.waGroup.findMany({
      where: { conversationId: group.conversationId, id: { not: group.id } },
    });
    await deliver(message.id, others, `${name}: ${body}`.slice(0, MAX_TEXT));
  }
}

async function groupEvent(event: any) {
  const where = event.group_id
    ? { waGroupId: event.group_id }
    : event.request_id
      ? { requestId: event.request_id }
      : null;
  if (!where) return;
  const group = await db.waGroup.findFirst({ where });
  if (!group) return;

  if (event.group_id || event.invite_link) {
    await db.waGroup.update({
      where: { id: group.id },
      data: { waGroupId: event.group_id, inviteLink: event.invite_link, error: event.errors?.[0]?.message },
    });
  }
  const left = String(event.type).includes("left") || String(event.type).includes("remove");
  const people: any[] = event.added_participants ?? event.removed_participants ?? event.participants ?? [];
  for (const p of people) {
    const waId: string | undefined = p.wa_id ?? p.user_id ?? p.input;
    if (!waId) continue;
    await db.participant.upsert({
      where: { groupId_waId: { groupId: group.id, waId } },
      update: { leftAt: left ? new Date() : null },
      create: { groupId: group.id, waId, name: p.name, leftAt: left ? new Date() : null },
    });
  }
}

export async function processWebhook(payload: any) {
  for (const entry of payload?.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value ?? {};
      // One Meta app can serve several numbers (e.g. the test number): ignore events for the others.
      const numberId = value.metadata?.phone_number_id;
      if (numberId && process.env.WHATSAPP_PHONE_NUMBER_ID && String(numberId) !== process.env.WHATSAPP_PHONE_NUMBER_ID) continue;
      const businessNumber = String(value.metadata?.display_phone_number ?? "").replace(/\D/g, "");
      for (const m of value.messages ?? []) await receiveMessage(m, value.contacts ?? []);
      for (const m of value.message_echoes ?? []) await receiveEcho(m);
      for (const h of value.history ?? []) await receiveHistory(h, businessNumber);
      for (const s of value.state_sync ?? []) await receiveContact(s);
      for (const g of value.groups ?? []) await groupEvent(g);
      for (const s of value.statuses ?? []) {
        await db.delivery.updateMany({ where: { waMessageId: s.id }, data: { status: s.status, error: s.errors?.[0]?.message } });
      }
    }
  }
}
