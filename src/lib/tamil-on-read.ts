import { getDbInstance } from "@/lib/db";
import { sharedFeedReady } from "@/lib/feed-reader";
import { isMostlyTamil, isPredominantlyTamil } from "@/lib/news-text";
import { hasMachineTranslation, translateArticleToTamil } from "@/lib/news-translation";
import { storeTamilTranslation } from "@/lib/rss/content-backfill";

/**
 * Safety net for the Tamil view: a story from an English-language source normally gets
 * its Tamil text at ingest (or from the sync backfill). If one is served before that
 * happened (an older server process ingested it, or translation briefly failed), it is
 * translated here once, saved, and served in Tamil.
 *
 * Bounded so a page load never waits long or translates much: at most MAX_PER_REQUEST
 * stories per request, a short wait, and stories that cannot be translated (hashtag-only
 * video posts) are not retried for RETRY_AFTER_MS.
 */
const MAX_PER_REQUEST = 12;
const MAX_WAIT_MS = 4000;
const RETRY_AFTER_MS = 6 * 60 * 60 * 1000;

const failedAt = new Map<string, number>();
const inFlight = new Map<string, Promise<void>>();

interface TranslatableRow {
  id: string;
  title: string;
  headline?: string | null;
  summary: string | null;
  content: string | null;
  english_title?: string | null;
  english_summary?: string | null;
  english_content?: string | null;
}

function needsTamil(row: TranslatableRow): boolean {
  if (isMostlyTamil(row.title || "") || isPredominantlyTamil(`${row.title || ""} ${row.summary || ""}`)) return false;
  const failed = failedAt.get(row.id);
  return !failed || Date.now() - failed > RETRY_AFTER_MS;
}

function translateRow(row: TranslatableRow): Promise<void> {
  const existing = inFlight.get(row.id);
  if (existing) return existing;

  const task = (async () => {
    try {
      const tamil = await translateArticleToTamil({ title: row.title, summary: row.summary || "", content: row.content || "" });
      if (!tamil) {
        failedAt.set(row.id, Date.now());
        return;
      }
      // Save first so later requests read Tamil from the database, then update this row in place.
      const original = {
        id: row.id,
        title: row.title,
        summary: row.summary,
        content: row.content,
        english_title: row.english_title ?? null,
        english_summary: row.english_summary ?? null,
        english_content: row.english_content ?? null,
      };
      storeTamilTranslation(getDbInstance(), original, tamil);
      row.english_title = row.english_title && !isMostlyTamil(row.english_title) ? row.english_title : original.title;
      row.english_summary = row.english_summary && !isMostlyTamil(row.english_summary) ? row.english_summary : original.summary;
      row.english_content = row.english_content && !isMostlyTamil(row.english_content) ? row.english_content : original.content;
      row.title = tamil.title;
      row.headline = tamil.title;
      row.summary = tamil.summary;
      row.content = tamil.content;
    } catch (error) {
      failedAt.set(row.id, Date.now());
      console.warn("[TAMIL ON READ]", error instanceof Error ? error.message : String(error));
    } finally {
      inFlight.delete(row.id);
    }
  })();

  inFlight.set(row.id, task);
  return task;
}

/**
 * Make sure rows served to the Tamil view carry Tamil text. Mutates and returns the rows.
 * Translations are saved to SQLite, so this is skipped while the feed is read from PostgreSQL.
 */
export async function ensureTamilRows<T extends TranslatableRow>(rows: T[], language: string | undefined): Promise<T[]> {
  if ((language || "ta") !== "ta" || !hasMachineTranslation() || await sharedFeedReady()) return rows;

  const pending = rows.filter(needsTamil).slice(0, MAX_PER_REQUEST);
  if (pending.length === 0) return rows;

  // Translations that finish after the wait still get saved for the next request.
  await Promise.race([
    Promise.allSettled(pending.map(translateRow)),
    new Promise((resolve) => setTimeout(resolve, MAX_WAIT_MS)),
  ]);
  return rows;
}
