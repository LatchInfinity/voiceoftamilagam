import type Database from "better-sqlite3";
import { NEWS_RETENTION_HOURS } from "@/lib/news-config";
import { cleanNewsText, cleanNewsTitle, isMostlyTamil, isPredominantlyTamil } from "@/lib/news-text";
import { hasMachineTranslation, translateArticleToEnglish, translateArticleToTamil, type TamilArticleText } from "@/lib/news-translation";
import { enrichArticleContent, needsFullContent } from "./article-content";

/**
 * Repairs articles already stored:
 *  - fills in the story text for items whose feed carried only a headline, and
 *  - re-translates items that only have the placeholder English text, once a
 *    translation key is configured.
 * Each article's page is fetched at most once (tracked in article_content_fetches),
 * so headline-only video posts are not re-fetched on every sync.
 */

interface StoredArticleRow {
  id: string;
  title: string;
  headline: string | null;
  summary: string | null;
  content: string | null;
  source_url: string | null;
  category: string | null;
  translation_provider: string | null;
}

export interface ArticleTextBackfillOptions {
  maxFetches?: number;
  maxTranslations?: number;
  /** English-language stories to translate into Tamil per run. */
  maxTamilTranslations?: number;
  timeBudgetMs?: number;
  concurrency?: number;
}

export interface ArticleTextBackfillResult {
  checked: number;
  fetched: number;
  enriched: number;
  translated: number;
  tamilTranslated?: number;
}

function ensureFetchLog(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS article_content_fetches (
      article_id TEXT PRIMARY KEY,
      fetched_at TEXT NOT NULL,
      enriched INTEGER NOT NULL DEFAULT 0
    )
  `);
}

async function runLimited<T>(items: T[], concurrency: number, deadline: number, task: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length && Date.now() < deadline) {
      await task(items[next++]);
    }
  }));
}

export async function backfillStoredArticleText(
  db: Database.Database,
  options: ArticleTextBackfillOptions = {},
): Promise<ArticleTextBackfillResult> {
  const { maxFetches = 40, maxTranslations = 80, maxTamilTranslations = 80, timeBudgetMs = 90_000, concurrency = 4 } = options;
  const deadline = Date.now() + timeBudgetMs;
  ensureFetchLog(db);

  const rows = db.prepare(`
    SELECT a.id, a.title, a.headline, a.summary, a.content, a.source_url, a.category, a.translation_provider
    FROM articles a
    LEFT JOIN article_content_fetches f ON f.article_id = a.id
    WHERE a.published_at > datetime('now', ?)
      AND (f.article_id IS NULL OR COALESCE(a.translation_provider, 'local') <> 'google')
    ORDER BY a.published_at DESC
  `).all(`-${NEWS_RETENTION_HOURS} hours`) as StoredArticleRow[];

  const attempted = new Set(
    (db.prepare("SELECT article_id FROM article_content_fetches").all() as { article_id: string }[]).map((row) => row.article_id),
  );

  const toFetch = rows
    .filter((row) => !attempted.has(row.id))
    .filter((row) => needsFullContent({ title: row.title, summary: row.summary, content: row.content, link: row.source_url }))
    .slice(0, maxFetches);

  const result: ArticleTextBackfillResult = { checked: rows.length, fetched: 0, enriched: 0, translated: 0 };
  const updateText = db.prepare("UPDATE articles SET summary = ?, content = ?, updated_at = datetime('now') WHERE id = ?");
  const logFetch = db.prepare(
    "INSERT OR REPLACE INTO article_content_fetches (article_id, fetched_at, enriched) VALUES (?, datetime('now'), ?)",
  );

  await runLimited(toFetch, concurrency, deadline, async (row) => {
    const enriched = await enrichArticleContent({
      title: row.title,
      summary: row.summary || "",
      content: row.content || "",
      link: row.source_url || "",
    });
    result.fetched++;
    logFetch.run(row.id, enriched.enriched ? 1 : 0);
    if (!enriched.enriched) return;
    updateText.run(enriched.summary, enriched.content, row.id);
    row.summary = enriched.summary;
    row.content = enriched.content;
    row.translation_provider = "stale";
    result.enriched++;
  });

  const updateEnglish = db.prepare(`
    UPDATE articles SET english_title = ?, english_headline = ?, english_summary = ?, english_content = ?,
      translation_provider = ?, translation_updated_at = ?, updated_at = datetime('now')
    WHERE id = ?
  `);
  // New story text always needs fresh English (English-language sources reuse it as is);
  // older placeholder translations are redone only when a translation key exists.
  const machine = hasMachineTranslation();
  const toTranslate = rows
    .filter((row) => row.translation_provider === "stale" || (machine && row.translation_provider !== "google"))
    .slice(0, maxTranslations);

  await runLimited(toTranslate, concurrency, Math.max(deadline, Date.now() + 30_000), async (row) => {
    const translation = await translateArticleToEnglish({
      title: row.title,
      headline: row.headline || row.title,
      summary: row.summary || "",
      content: row.content || "",
      category: row.category || undefined,
    });
    if (translation.provider !== "google" && row.translation_provider !== "stale") return;
    updateEnglish.run(
      translation.englishTitle,
      translation.englishHeadline,
      translation.englishSummary,
      translation.englishContent,
      translation.provider,
      translation.translatedAt,
      row.id,
    );
    result.translated++;
  });

  result.tamilTranslated = await backfillTamilText(db, maxTamilTranslations, concurrency);
  return result;
}

export interface EnglishSourceRow {
  id: string;
  title: string;
  summary: string | null;
  content: string | null;
  english_title: string | null;
  english_summary: string | null;
  english_content: string | null;
}

/**
 * Stories from English-language sources were stored in English, so readers who chose
 * Tamil saw English. Put a Tamil translation in the main fields and keep the original
 * English in the english_* fields (which the English view already reads).
 * A translated row has a Tamil title, so it is not picked up again.
 */
async function backfillTamilText(db: Database.Database, limit: number, concurrency: number): Promise<number> {
  if (!hasMachineTranslation() || limit <= 0) return 0;
  const since = new Date(Date.now() - NEWS_RETENTION_HOURS * 60 * 60 * 1000).toISOString();
  const rows = (db.prepare(`
    SELECT id, title, summary, content, english_title, english_summary, english_content
    FROM articles WHERE published_at > ? ORDER BY published_at DESC
  `).all(since) as EnglishSourceRow[])
    .filter((row) => !isMostlyTamil(row.title) && !isPredominantlyTamil(`${row.title} ${row.summary || ""}`))
    .slice(0, limit);

  let translated = 0;
  await runLimited(rows, concurrency, Date.now() + 5 * 60_000, async (row) => {
    const tamil = await translateArticleToTamil({ title: row.title, summary: row.summary || "", content: row.content || "" });
    if (!tamil) return;
    storeTamilTranslation(db, row, tamil);
    translated++;
  });
  return translated;
}

/**
 * Save a story's Tamil translation in the main fields and keep its original English
 * in the english_* fields (preferring an already stored, longer English text).
 */
export function storeTamilTranslation(db: Database.Database, row: EnglishSourceRow, tamil: TamilArticleText): void {
  const keepEnglish = (stored: string | null, original: string) =>
    stored && !isMostlyTamil(stored) && stored.length >= original.length ? stored : original;
  const englishTitle = keepEnglish(row.english_title, cleanNewsTitle(row.title));
  db.prepare(`
    UPDATE articles SET title = ?, headline = ?, summary = ?, content = ?,
      english_title = ?, english_headline = ?, english_summary = ?, english_content = ?,
      updated_at = datetime('now')
    WHERE id = ?
  `).run(
    tamil.title,
    tamil.title,
    tamil.summary,
    tamil.content,
    englishTitle,
    englishTitle,
    keepEnglish(row.english_summary, cleanNewsText(row.summary || row.content || "", { maxLength: 520 })),
    keepEnglish(row.english_content, cleanNewsText(row.content || row.summary || "", { maxLength: 5000 })),
    row.id,
  );
}
