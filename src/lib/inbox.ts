import { db } from "./db";
import { addParticipants, createGroup, deleteGroup, sendGroupText, sendText } from "./whatsapp";

/** Participant limit is 8 and we assume the business number takes one of them. */
export const CUSTOMERS_PER_GROUP = 7;
export const MAX_TEXT = 4096;

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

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
    }
  } catch (e) {
    await db.waGroup.update({ where: { id: group.id }, data: { error: errorText(e) } });
  }
}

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
      const waMessageId = await sendText(conversation.customerWaId, body);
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

  if (!m.group_id) return receiveDirectMessage(waId, name, body, m.id, m.timestamp);

  const group = await db.waGroup.findUnique({ where: { waGroupId: m.group_id }, include: { conversation: true } });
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
      const businessNumber = String(value.metadata?.display_phone_number ?? "").replace(/\D/g, "");
      for (const m of value.messages ?? []) await receiveMessage(m, value.contacts ?? []);
      for (const m of value.message_echoes ?? []) await receiveEcho(m);
      for (const h of value.history ?? []) await receiveHistory(h, businessNumber);
      for (const s of value.state_sync ?? []) await receiveContact(s);
      for (const g of value.groups ?? []) await groupEvent(g);
      for (const s of value.statuses ?? []) {
        await db.delivery.updateMany({ where: { waMessageId: s.id }, data: { status: s.status } });
      }
    }
  }
}
