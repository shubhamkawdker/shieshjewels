// Fixed on purpose: this demo can only ever use Meta's free TEST number, never the real business number.
import fs from "node:fs";
import path from "node:path";

export const TEST_PHONE_NUMBER_ID = "1509841675552331"; // +1 555-669-4523
export const TEST_WABA_ID = "1162338516418446"; // "Test Messaging Account"
export const DIR = import.meta.dirname;
export const GRAPH = "https://graph.facebook.com/v26.0";

export function readKeys(names) {
  const file = path.join(DIR, ".env");
  if (!fs.existsSync(file)) stop("demo/.env is missing. Copy demo/.env.example to demo/.env and fill it in.");
  process.loadEnvFile(file);
  const missing = names.filter((n) => !process.env[n]);
  if (missing.length) stop(`Fill in ${missing.join(", ")} in demo/.env`);
}

export function stop(message) {
  console.error(message);
  process.exit(1);
}
