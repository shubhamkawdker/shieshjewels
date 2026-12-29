export async function call(url: string, body?: object, method = body ? "POST" : "GET") {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  if (res.status === 401 && !url.endsWith("/login")) location.href = "/login";
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "Request failed");
  return json;
}

/**
 * Run `tick` now and then every `ms` milliseconds, for live-updating pages.
 * Unlike setInterval, the next run is scheduled only after the previous one
 * finishes, so a slow server never gets a pile-up of overlapping requests;
 * and nothing runs while the tab is hidden, so idle background tabs cost the
 * server nothing. Returns a function that stops the polling (for useEffect).
 */
export function poll(tick: () => Promise<unknown>, ms: number): () => void {
  let stopped = false;
  let running = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function run() {
    clearTimeout(timer);
    if (stopped || running || document.hidden) return;
    running = true;
    try {
      await tick();
    } catch {
      // A failed poll is retried on the next tick.
    } finally {
      running = false;
    }
    if (!stopped) timer = setTimeout(run, ms);
  }

  // Coming back to the tab refreshes at once instead of waiting a full interval.
  const onVisible = () => { if (!document.hidden) run(); };
  document.addEventListener("visibilitychange", onVisible);
  run();
  return () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisible);
  };
}
