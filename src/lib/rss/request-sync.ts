import { after } from "next/server";
import { RSS_AUTO_SYNC_MIN_INTERVAL_MS, syncAllFeeds } from "./sync";

const RETRY_AFTER_FAILURE_MS = 60_000;

let lastTriggeredAt = 0;

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err || "Unknown error");
}

/**
 * Vercel has no long-running process: instrumentation skips the startup sync and the scheduler
 * there, and the daily cron alone leaves a new deployment's feed empty for up to a day (and for
 * good without CRON_SECRET). This starts a feed sync after the current response, at most once per
 * instance per interval; after() keeps the function alive for it, up to the route's maxDuration.
 * syncAllFeeds({ skipIfFresh: true }) returns at once when a sync succeeded within the interval
 * (the shared lease with the PostgreSQL feed, this instance's sync_logs with the SQLite feed), so
 * the RSS sources are fetched only when the feed is empty or stale.
 *
 * Local servers never use this: they sync from instrumentation (the dev scheduler, or the startup
 * sync under `next start`).
 */
export function requestFeedSyncAfterResponse(): void {
  if (!process.env.VERCEL) return;
  const now = Date.now();
  if (now - lastTriggeredAt < RSS_AUTO_SYNC_MIN_INTERVAL_MS) return;
  lastTriggeredAt = now;

  try {
    after(async () => {
      try {
        const result = await syncAllFeeds({ reason: "on_request", skipIfFresh: true });
        const skipped = result.skippedReason ? ` skippedReason=${result.skippedReason}` : "";
        console.log(`[RSS AUTO SYNC] reason=on_request status=${result.status} new=${result.totalNew}${skipped}`);
      } catch (err: unknown) {
        // Let a later request retry after a minute instead of the full interval.
        lastTriggeredAt = Date.now() - RSS_AUTO_SYNC_MIN_INTERVAL_MS + RETRY_AFTER_FAILURE_MS;
        console.error(`[RSS AUTO SYNC] reason=on_request status=error error=${errorText(err)}`);
      }
    });
  } catch (err: unknown) {
    // after() needs a request scope; never let scheduling break the response.
    lastTriggeredAt = 0;
    console.error(`[RSS AUTO SYNC] reason=on_request status=error error=${errorText(err)}`);
  }
}
