// Copies the prerendered pages into the Worker's static assets, where the
// static-assets incremental cache (see open-next.config.ts) reads them.
// Same as `opennextjs-cloudflare populateCache` does for that cache, without
// needing a database connection string at build time.
import fs from "node:fs";

fs.rmSync(".open-next/assets/cdn-cgi/_next_cache", { recursive: true, force: true });
fs.cpSync(".open-next/cache", ".open-next/assets/cdn-cgi/_next_cache", { recursive: true });
console.log("Copied prerendered pages into .open-next/assets/cdn-cgi/_next_cache");
