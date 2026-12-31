// Runs the app on the TEST number with its own local database (demo/data). The live site,
// its database and the real number are not involved.
// `node start.mjs number` uses the Galaxy Weblinks number (keys in ../.env.number) and a separate local database instead.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { DIR, readKeys, stop, TEST_PHONE_NUMBER_ID } from "./config.mjs";

const APP_PORT = 3200;
const WEBHOOK_PORT = 3201;
const DB_PORT = 54330;

const galaxy = process.argv[2] === "number";
const DB_NAME = galaxy ? "galaxy" : "demo";
// Loaded first: keys already set are not replaced by demo/.env.
if (galaxy) process.loadEnvFile(path.join(DIR, "..", ".env.number"));
readKeys(["WHATSAPP_VERIFY_TOKEN", "SESSION_SECRET", "SEED_PASSWORD"]);
if (!process.env.WHATSAPP_ACCESS_TOKEN || !process.env.WHATSAPP_APP_SECRET) {
  console.warn("WARNING: Meta keys are missing in demo/.env. The app opens, but no message can be sent or received.");
}

const data = path.join(DIR, "data");
const fresh = !fs.existsSync(data);
const pg = new EmbeddedPostgres({ databaseDir: data, user: "postgres", password: "local", port: DB_PORT, persistent: true, onLog: () => {} });
if (fresh) await pg.initialise();
await pg.start();
const admin = pg.getPgClient();
await admin.connect();
if (!(await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [DB_NAME])).rowCount) {
  // Explicit UTF8: on Windows the default character set cannot store emoji or Hindi.
  await admin.query(`CREATE DATABASE ${DB_NAME} ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0`);
}
await admin.end();

const url = `postgresql://postgres:local@127.0.0.1:${DB_PORT}/${DB_NAME}`;
const env = {
  ...process.env, // set here, these win over the project's own .env
  DATABASE_URL: url, DIRECT_URL: url, COOKIE_SECURE: "false",
  WHATSAPP_MODE: "live", WHATSAPP_GROUPS_MODE: "shared", WHATSAPP_PHONE_NUMBER_ID: TEST_PHONE_NUMBER_ID,
  ...(galaxy && { WHATSAPP_PHONE_NUMBER_ID: "1564449356750314", WHATSAPP_TEMPLATE_NAME: "new_message", WHATSAPP_TEMPLATE_LANGUAGE: "en" }),
};
const root = path.dirname(DIR);
const bin = (p) => path.join(root, "node_modules", p);
const run = (args) => spawnSync(process.execPath, args, { cwd: root, env, stdio: "inherit" }).status === 0;
if (!run([bin("prisma/build/index.js"), "db", "push", "--skip-generate"]) || !run([bin("tsx/dist/cli.mjs"), "prisma/seed.ts"])) {
  await pg.stop();
  stop("Could not prepare the demo database.");
}

const app = spawn(process.execPath, [bin("next/dist/bin/next"), "dev", "-H", "127.0.0.1", "-p", String(APP_PORT)], { cwd: root, env, stdio: "inherit" });

// The public tunnel points here, so the internet reaches only the webhook, not the login or the chats.
http.createServer((req, res) => {
  if (req.url.split("?")[0] !== "/api/webhook") return res.writeHead(404).end();
  const upstream = http.request({ host: "127.0.0.1", port: APP_PORT, path: req.url, method: req.method, headers: req.headers }, (r) => {
    res.writeHead(r.statusCode, r.headers);
    r.pipe(res);
  });
  upstream.on("error", () => res.writeHead(502).end());
  req.pipe(upstream);
}).listen(WEBHOOK_PORT, "127.0.0.1");

console.log(`\nDemo app: http://127.0.0.1:${APP_PORT}   Webhook only: http://127.0.0.1:${WEBHOOK_PORT}\nPress Ctrl+C to stop.\n`);

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  app.kill();
  await pg.stop();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
app.on("exit", shutdown);
