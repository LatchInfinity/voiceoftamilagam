import { syncAllFeeds } from "./sync";
import { SYNC_INTERVAL_MS } from "@/lib/news-config";

let intervalHandle: ReturnType<typeof setInterval> | null = null;
let isRunning = false;

/**
 * This module is loaded once from instrumentation, and HMR never reloads it, so a
 * direct syncAllFeeds call keeps running the sync code from server start. In dev,
 * run the sync through the cron route instead, which always uses the current code
 * (and broadcasts SSE events from the same module layer as /api/events).
 * Returns false only when the server is not accepting connections yet.
 */
async function runDevSyncThroughRoute(): Promise<boolean> {
  const url = `http://localhost:${process.env.PORT || 3000}/api/cron/sync-feeds`;
  const secret = process.env.CRON_SECRET;
  try {
    const response = await fetch(url, {
      cache: "no-store",
      headers: secret ? { Authorization: `Bearer ${secret}` } : undefined,
    });
    const body = await response.json().catch(() => null) as {
      syncStatus?: string;
      totalNew?: number;
      totalFound?: number;
      error?: string;
    } | null;
    if (!response.ok) {
      console.warn(`[RSS Sync] Route sync failed: HTTP ${response.status} ${body?.error || ""}`.trim());
    } else {
      console.log(`[RSS Sync] Completed via route: status=${body?.syncStatus || "unknown"}, ${body?.totalNew ?? 0} new, ${body?.totalFound ?? 0} total`);
    }
    return true;
  } catch (err) {
    const code = (err as { cause?: { code?: string } } | null)?.cause?.code;
    if (code === "ECONNREFUSED") return false;
    console.error("[RSS Sync] Route sync error:", err);
    return true;
  }
}

export async function runSyncOnce(): Promise<void> {
  if (isRunning) return;
  isRunning = true;
  try {
    if (process.env.NODE_ENV === "development" && await runDevSyncThroughRoute()) return;
    const result = await syncAllFeeds({ reason: "scheduler", skipIfFresh: true });
    console.log(`[RSS Sync] Completed: ${result.totalNew} new, ${result.totalFound} total from ${result.sourceResults.length} sources; cleanup expired=${result.cleanup.expired}, blocked=${result.cleanup.blocked}`);
    for (const r of result.sourceResults) {
      if (r.status === "error") {
        console.warn(`[RSS Sync] ${r.source}: ERROR - ${r.error}`);
      }
    }
  } catch (err) {
    console.error("[RSS Sync] Fatal sync error:", err);
  } finally {
    isRunning = false;
  }
}

export function startScheduler(): void {
  if (intervalHandle) return;
  console.log(`[RSS Scheduler] Starting (interval: ${SYNC_INTERVAL_MS / 1000}s)`);
  runSyncOnce();
  intervalHandle = setInterval(runSyncOnce, SYNC_INTERVAL_MS);
}

export function stopScheduler(): void {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
}
