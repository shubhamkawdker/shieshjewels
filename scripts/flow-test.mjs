// End-to-end check against a running app in mock mode with seeded users.
// It creates test data, so point it at a throwaway database.
import assert from "node:assert/strict";

const BASE = process.env.BASE_URL || "http://127.0.0.1:3000";
const PASSWORD = process.env.SEED_PASSWORD || "Demo@1234";

async function login(email) {
  const res = await fetch(`${BASE}/api/login`, { method: "POST", body: JSON.stringify({ email, password: PASSWORD }) });
  assert.equal(res.status, 200, `login ${email}`);
  const cookie = res.headers.get("set-cookie").split(";")[0];
  return async (path, body, method = body ? "POST" : "GET") => {
    const r = await fetch(BASE + path, { method, headers: { cookie }, body: body && JSON.stringify(body) });
    return { status: r.status, data: await r.json().catch(() => null) };
  };
}

const [admin, priya, rahul] = await Promise.all(["admin", "priya", "rahul"].map((n) => login(`${n}@demo.local`)));

const created = await priya("/api/conversations", { title: "Acme order", customerCompany: "Acme", people: 10 });
assert.equal(created.status, 200);
const id = created.data.id;
let chat = (await priya(`/api/conversations/${id}`)).data;
assert.equal(chat.groups.length, 2, "10 people need 2 linked groups");
const [g1, g2] = chat.groups;

// Privacy between salespeople
assert.equal((await rahul(`/api/conversations/${id}`)).status, 404);
assert.equal((await rahul(`/api/conversations/${id}/messages`, { body: "x" })).status, 404);
assert.equal((await rahul(`/api/conversations/${id}/groups`, {})).status, 404);
assert.equal((await rahul(`/api/conversations/${id}`, { relayReplies: true }, "PATCH")).status, 404);
assert.ok(!(await rahul("/api/conversations")).data.conversations.some((c) => c.id === id));
assert.ok((await admin("/api/conversations")).data.conversations.some((c) => c.id === id));
assert.equal((await rahul("/api/users")).status, 403);
assert.equal((await rahul("/api/simulator")).status, 403);
assert.equal((await fetch(`${BASE}/api/conversations`)).status, 401);
assert.equal((await fetch(`${BASE}/api/webhook`, { method: "POST", body: "{}" })).status, 403);

// Sending: one message reaches both groups, tagged with the salesperson's name
assert.equal((await priya(`/api/conversations/${id}/messages`, { body: "Hello team" })).status, 200);
chat = (await admin(`/api/conversations/${id}`)).data;
assert.equal(chat.messages[0].senderName, "Priya");
assert.deepEqual(chat.messages[0].deliveries.map((d) => d.status), ["sent", "sent"]);

// Receiving, and no sharing between groups unless switched on
assert.equal((await admin("/api/simulator", { groupId: g1.id, name: "Asha", phone: "919800000001", text: "Hi" })).status, 200);
chat = (await priya(`/api/conversations/${id}`)).data;
assert.equal(chat.messages[1].senderName, "Asha");
assert.equal(chat.messages[1].deliveries.length, 0);
assert.equal(chat.groups[0].participants.length, 1);

await priya(`/api/conversations/${id}`, { relayReplies: true }, "PATCH");
await admin("/api/simulator", { groupId: g2.id, name: "Ben", phone: "919800000002", text: "Price?" });
chat = (await priya(`/api/conversations/${id}`)).data;
assert.deepEqual(chat.messages[2].deliveries.map((d) => d.groupId), [g1.id]);

// Group capacity: 7 customer people
for (let i = 3; i <= 8; i++) await admin("/api/simulator", { groupId: g1.id, name: `P${i}`, phone: `9198000000${10 + i}` });
const full = await admin("/api/simulator", { groupId: g1.id, name: "Late", phone: "919800000099" });
assert.equal(full.status, 409, "8th customer is refused");

console.log("All checks passed");
