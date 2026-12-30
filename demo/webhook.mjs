// Sends the TEST account's incoming messages to this demo (connect <https address>), or back to
// the app's normal address (disconnect). The real account's webhook is never touched.
import { GRAPH, readKeys, stop, TEST_PHONE_NUMBER_ID, TEST_WABA_ID } from "./config.mjs";

readKeys(["WHATSAPP_ACCESS_TOKEN", "WHATSAPP_VERIFY_TOKEN"]);

async function graph(path, method = "GET", body) {
  const res = await fetch(`${GRAPH}/${path}`, {
    method,
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) stop(`Meta refused: ${json.error?.message ?? res.status}`);
  return json;
}

const [action, address] = process.argv.slice(2);
const { data = [] } = await graph(`${TEST_WABA_ID}/phone_numbers`);
if (data.length !== 1 || data[0].id !== TEST_PHONE_NUMBER_ID) stop("The test account does not hold exactly the test number. Nothing was changed.");

if (action === "connect") {
  if (!/^https:\/\/[^/]+$/.test(address ?? "")) stop("Usage: npm run connect -- https://<your-tunnel-address>");
  await graph(`${TEST_WABA_ID}/subscribed_apps`, "POST"); // Meta wants the plain subscription first
  await graph(`${TEST_WABA_ID}/subscribed_apps`, "POST", {
    override_callback_uri: `${address}/api/webhook`,
    verify_token: process.env.WHATSAPP_VERIFY_TOKEN,
  });
  console.log("Test number's messages now go to", address);
} else if (action === "disconnect") {
  await graph(`${TEST_WABA_ID}/subscribed_apps`, "POST");
  console.log("Test number's messages go to the app's normal address again.");
} else stop("Use: npm run connect -- https://... or npm run disconnect");
