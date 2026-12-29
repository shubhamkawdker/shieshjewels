import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

// Every page is prerendered at build time (each is a client component that
// loads its data from /api/*). Serving that prebuilt HTML from Workers static
// assets, and answering before the Next.js server even loads (cache
// interception), keeps page loads within the Workers Free plan's 10 ms CPU
// limit; rendering the page on each request exceeded it (Error 1102).
// The cache files are copied into the assets by `populateCache` in cf:build.
export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
  enableCacheInterception: true,
});
