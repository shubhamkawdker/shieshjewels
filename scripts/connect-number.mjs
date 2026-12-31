// Activates the business number on the Cloud API and sends its messages to the live site.
//   node scripts/connect-number.mjs check      read-only: do the keys work, and what state is the number in?
//   node scripts/connect-number.mjs activate   register the number, using WHATSAPP_PIN as its two-step PIN
//   node scripts/connect-number.mjs webhook    after the live site has the new keys: point Meta's events at it
//   node scripts/connect-number.mjs webhook https://<tunnel>   point them at a local copy instead, for testing
import fs from "node:fs";

const PHONE_NUMBER_ID = "1564449356750314";
const WABA_ID = "1185760504421954"; // Galaxy Weblinks
const CALLBACK = "https://shieshjewels.shubham-kawdker.workers.dev/api/webhook";
const FILE = ".env.number";

function stop(message) {
  console.error(message);
  process.exit(1);
}

if (!fs.existsSync(FILE)) stop(`${FILE} is missing`);
process.loadEnvFile(FILE);
const key = (name) => process.env[name]?.trim() || stop(`Fill in ${name} in ${FILE}`);

async function graph(path, { token = key("WHATSAPP_ACCESS_TOKEN"), body } = {}) {
  const res = await fetch(`https://graph.facebook.com/v26.0/${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) stop(`Meta refused ${path.split("?")[0]}: ${json.error?.message ?? res.status}`);
  return json;
}

const appToken = () => `${key("META_APP_ID")}|${key("WHATSAPP_APP_SECRET")}`;
const command = process.argv[2];

if (command === "check") {
  const { data } = await graph(`debug_token?input_token=${encodeURIComponent(key("WHATSAPP_ACCESS_TOKEN"))}`, { token: appToken() });
  console.log("Token:", data.is_valid ? "valid" : "NOT valid", "| type:", data.type, "| expires:", data.expires_at ? new Date(data.expires_at * 1000).toISOString() : "never", "| permissions:", data.scopes?.join(", "));
  const n = await graph(`${PHONE_NUMBER_ID}?fields=display_phone_number,verified_name,name_status,code_verification_status,status,platform_type`);
  console.log("Number:", JSON.stringify(n));
  const t = await graph(`${WABA_ID}/message_templates?fields=name,status,language,category`);
  console.log("Templates:", t.data.map((x) => `${x.name} ${x.language} ${x.category} ${x.status}`).join("; ") || "none");
} else if (command === "activate") {
  const pin = key("WHATSAPP_PIN");
  if (!/^\d{6}$/.test(pin)) stop("WHATSAPP_PIN must be 6 digits");
  await graph(`${PHONE_NUMBER_ID}/register`, { body: { messaging_product: "whatsapp", pin } });
  console.log("The number is active on the Cloud API.");
} else if (command === "webhook") {
  const target = process.argv[3] ? new URL("/api/webhook", process.argv[3]).href : CALLBACK;
  await graph(`${key("META_APP_ID")}/subscriptions`, {
    token: appToken(),
    body: { object: "whatsapp_business_account", callback_url: target, verify_token: key("WHATSAPP_VERIFY_TOKEN"), fields: "messages" },
  });
  await graph(`${WABA_ID}/subscribed_apps`, { body: {} });
  console.log(`The number's messages now go to ${target}`);
} else {
  stop("Use: check, activate or webhook");
}
