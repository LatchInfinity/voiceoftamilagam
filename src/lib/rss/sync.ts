import crypto from "crypto";
import { cleanupStoredArticles, getDbInstance, ensureSchema } from "@/lib/db";
import { RSS_SOURCES, type RSSSourceConfig } from "./sources";
import { fetchFeed, type ParsedArticle } from "./parser";
import { filterTamilNadu } from "./tn-filter";
import { sseManager } from "@/lib/sse";
import { NEWS_RETENTION_HOURS } from "@/lib/news-config";
import { backfillArticleVideos, resolveArticleVideo } from "@/lib/news-video";
import { illustrationUrl, resolveNewsIllustrationKey } from "@/lib/news-illustration";
import { translateArticleToEnglish, translateArticleToTamil } from "@/lib/news-translation";
import { enrichArticleContent, needsFullContent } from "./article-content";
import { backfillStoredArticleText } from "./content-backfill";
import { isMostlyTamil } from "@/lib/news-text";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma";
import { ensurePermanentNews } from "@/lib/permanent-news";
import { sharedFeedProbeErrored, sharedFeedReady } from "@/lib/feed-reader";
import { scheduleNarrationPregeneration } from "@/lib/narration-pregen";

/** Pick the editorial illustration that matches this specific story at ingest time. */
function articleIllustration(article: ParsedArticle, category: string, retention: string): { url: string; prompt: string } {
  const key = resolveNewsIllustrationKey({
    headline: article.title,
    title: article.title,
    summary: article.summary,
    content: article.content,
    category,
    keywords: article.categories,
    isBreaking: retention === "breaking",
  });
  return { url: illustrationUrl(key), prompt: `illustration:${key}` };
}

const RSS_SYNC_CONCURRENCY = 4;
/** Page fetches per source per sync for items whose feed gave only a headline. */
const MAX_CONTENT_FETCHES_PER_SOURCE = 15;
export const RSS_AUTO_SYNC_MIN_INTERVAL_MS = 10 * 60 * 1000;
const RSS_SYNC_LOCK_STALE_MS = 15 * 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

type RssSyncStatus = "success" | "skipped" | "already_running";

export interface RssSyncMetadata {
  lastSyncStarted: string | null;
  lastSyncCompleted: string | null;
  articlesAdded: number;
  articlesSkipped: number;
}

export interface RssSyncSourceResult {
  source: string;
  status: string;
  articlesNew: number;
  articlesFound: number;
  articlesFiltered: number;
  error: string | null;
}

export interface RssSyncResult extends RssSyncMetadata {
  status: RssSyncStatus;
  totalNew: number;
  totalFound: number;
  totalFiltered: number;
  videosBackfilled: number;
  cleanup: { expired: number; blocked: number };
  sourceResults: RssSyncSourceResult[];
  skippedReason?: string;
}

interface SyncAllFeedsOptions {
  reason?: string;
  skipIfFresh?: boolean;
}

interface SyncLockResult {
  acquired: boolean;
  syncId?: string;
  runningSyncId?: string;
  runningStartedAt?: string | null;
}

let activeSyncPromise: Promise<RssSyncResult> | null = null;

function ageInDays(ms: number): number {
  return ms / MS_PER_DAY;
}

function normalizeHashText(value: string): string {
  return value
    .toLowerCase()
    .replace(/<[^>]+>/g, " ")
    .replace(/[^a-z0-9\u0B80-\u0BFF\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function contentHash(article: ParsedArticle): string {
  const body = normalizeHashText(`${article.title} ${article.summary} ${article.content}`);
  const fallback = normalizeHashText(`${article.title} ${article.link} ${article.guid || ""}`);
  return crypto.createHash("sha256").update(body || fallback).digest("hex").slice(0, 32);
}


function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err || "Unknown error");
}

function generateId(): string {
  return crypto.randomUUID();
}

function articleOrigin(article: ParsedArticle, feed: RSSSourceConfig) {
  return {
    source: feed.publisher || article.publisher || feed.name,
    sourceLogoUrl: article.publisher && !feed.publisher ? "" : feed.logoUrl,
    language: isMostlyTamil(`${article.title} ${article.summary}`) ? "ta" : "en",
  };
}

/**
 * `shared` is sharedFeedReady() for the running sync: the PostgreSQL feed is the store readers
 * see, so an article that cannot be saved there is removed and the error counts against the
 * source. Without it, on Vercel the article lives only in the instance's /tmp SQLite file, and
 * local servers copy it to PostgreSQL when one is configured, best effort.
 */
async function persistArticlePermanently(articleId: string, shared: boolean): Promise<void> {
  if (!shared && (process.env.VERCEL || !isPrismaConfigured())) return;
  try {
    await ensurePermanentNews(getPrisma(), articleId);
  } catch (err: unknown) {
    if (shared) {
      getDbInstance().prepare("DELETE FROM articles WHERE id = ?").run(articleId);
      throw err;
    }
    console.warn("[RSS] PostgreSQL news persistence skipped", {
      articleId,
      error: errorMessage(err),
    });
  }
}

async function isStoredInSharedFeed(url: string, hash: string, shared: boolean): Promise<boolean> {
  if (!shared) return false;
  return Boolean(await getPrisma().news.findUnique({
    where: url ? { sourceUrl: url } : { id: hash }, select: { id: true },
  }));
}

function isDuplicateByHash(db: ReturnType<typeof getDbInstance>, hash: string): boolean {
  const row = db.prepare("SELECT id FROM articles WHERE content_hash = ?").get(hash);
  return !!row;
}

function isDuplicateByUrl(db: ReturnType<typeof getDbInstance>, url: string): boolean {
  if (!url) return false;
  const row = db.prepare("SELECT id FROM articles WHERE source_url = ?").get(url);
  return !!row;
}

function isDuplicateByGuid(db: ReturnType<typeof getDbInstance>, source: string, guid?: string): boolean {
  if (!guid) return false;
  const row = db.prepare("SELECT id FROM articles WHERE source = ? AND source_guid = ?").get(source, guid);
  return !!row;
}

function normalizeDuplicateText(value: string): string {
  return value
    .toLowerCase()
    .replace(/<[^>]+>/g, " ")
    .replace(/[^a-z0-9\u0B80-\u0BFF\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 260);
}

function duplicateSimilarity(a: string, b: string, minTokens = 1): number {
  const left = new Set(normalizeDuplicateText(a).split(" ").filter((token) => token.length > 2));
  const right = new Set(normalizeDuplicateText(b).split(" ").filter((token) => token.length > 2));
  if (Math.min(left.size, right.size) < minTokens) return 0;
  let overlap = 0;
  for (const token of left) {
    if (right.has(token)) overlap++;
  }
  return overlap / Math.min(left.size, right.size);
}

const TITLE_DEDUP_WINDOW_MS = 36 * 60 * 60 * 1000;

function isDuplicateByTitle(db: ReturnType<typeof getDbInstance>, title: string, bodyText: string, publishedAt?: Date): boolean {
  const normalized = normalizeDuplicateText(title).slice(0, 120);
  // Compare with stories published around this item's own time, not just the newest
  // rows: the same story arrives hours apart via the publisher feed and Google News.
  const center = publishedAt && !Number.isNaN(publishedAt.getTime()) ? publishedAt.getTime() : Date.now();
  const from = new Date(center - TITLE_DEDUP_WINDOW_MS).toISOString();
  const to = new Date(center + TITLE_DEDUP_WINDOW_MS).toISOString();
  const centerIso = new Date(center).toISOString();
  // English-source stories are stored in Tamil, with the original headline in english_title.
  if (db.prepare("SELECT 1 FROM articles WHERE (title = ? OR english_title = ?) AND published_at BETWEEN ? AND ? LIMIT 1").get(title, title, from, to)) return true;
  const rows = db.prepare(`
    SELECT id, title, summary, content, english_title, english_summary FROM articles
    WHERE retention != 'archived' AND published_at BETWEEN ? AND ?
    ORDER BY ABS(julianday(published_at) - julianday(?)) LIMIT 500
  `).all(from, to, centerIso) as {
    id: string; title: string; summary: string | null; content: string | null;
    english_title: string | null; english_summary: string | null;
  }[];
  for (const row of rows) {
    const candidates = [
      { title: row.title, body: `${row.summary || ""} ${row.content || ""}` },
      { title: row.english_title || "", body: row.english_summary || "" },
    ];
    for (const candidate of candidates) {
      const existing = normalizeDuplicateText(candidate.title).slice(0, 120);
      if (!normalized || !existing) continue;
      if (normalized === existing) return true;
      // A one- or two-word title ("Salem", "நாமக்கல்") is contained in many unrelated
      // headlines from the same place; only compare such titles exactly.
      const comparableTitles = Math.min(normalized.split(" ").length, existing.split(" ").length) >= 3;
      if (comparableTitles && (normalized.includes(existing) || existing.includes(normalized))) return true;
      if (comparableTitles && duplicateSimilarity(normalized, existing) >= 0.72) return true;
      if (duplicateSimilarity(`${title} ${bodyText}`, `${candidate.title} ${candidate.body}`, 8) >= 0.82) return true;
    }
  }
  return false;
}

// Sources sync concurrently, so another worker may have stored the same story while
// this one awaited content/translation. better-sqlite3 is synchronous, so a check run
// right before the insert cannot interleave with another worker's insert.
function isStoredSinceCheck(
  db: ReturnType<typeof getDbInstance>,
  article: { title: string; link: string; summary?: string; content?: string },
  publishedAt: Date,
): boolean {
  return isDuplicateByUrl(db, article.link)
    || isDuplicateByTitle(db, article.title, `${article.summary || ""} ${article.content || ""}`, publishedAt);
}

function runRetention(db: ReturnType<typeof getDbInstance>): { expired: number; blocked: number } {
  const now = new Date();
  const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const retentionCutoff = new Date(now.getTime() - NEWS_RETENTION_HOURS * 60 * 60 * 1000).toISOString();

  db.prepare(`
    UPDATE articles SET retention = 'breaking', updated_at = datetime('now')
    WHERE published_at >= ? AND retention != 'archived' AND retention != 'breaking'
  `).run(twentyFourHoursAgo);

  db.prepare(`
    UPDATE articles SET retention = 'recent', updated_at = datetime('now')
    WHERE published_at < ? AND published_at >= ? AND retention != 'archived'
  `).run(twentyFourHoursAgo, retentionCutoff);

  return cleanupStoredArticles(db);
}

function insertArticle(db: ReturnType<typeof getDbInstance>, article: {
  id: string; title: string; headline: string; summary: string;
  content: string; source: string; sourceUrl: string; sourceGuid: string; sourceLogoUrl: string;
  englishTitle: string; englishHeadline: string; englishSummary: string; englishContent: string;
  translationProvider: string; translationUpdatedAt: string;
  imageUrl: string; imageSource: string; aiImageUrl: string; aiImagePrompt: string; aiImageGeneratedAt: string;
  aiVideoUrl: string; videoStatus: string; videoPrompt: string; videoGeneratedAt: string; videoDuration: number; videoThumbnail: string;
  district: string | null;
  category: string; publishedAt: string;
  language: string; contentHash: string; retention: string;
}): boolean {
  try {
    const result = db.prepare(`
      INSERT OR IGNORE INTO articles (
        id, title, headline, summary, content, source, source_url, source_guid, source_logo_url,
        english_title, english_headline, english_summary, english_content, translation_provider, translation_updated_at,
        image_url, image_source, ai_image_url, ai_image_prompt, ai_image_generated_at,
        ai_video_url, video_status, video_prompt, video_generated_at, video_duration, video_thumbnail,
        district, category, published_at, language, content_hash, retention
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      article.id, article.title, article.headline, article.summary,
      article.content, article.source, article.sourceUrl, article.sourceGuid, article.sourceLogoUrl,
      article.englishTitle, article.englishHeadline, article.englishSummary, article.englishContent,
      article.translationProvider, article.translationUpdatedAt,
      article.imageUrl, article.imageSource, article.aiImageUrl, article.aiImagePrompt, article.aiImageGeneratedAt,
      article.aiVideoUrl, article.videoStatus, article.videoPrompt, article.videoGeneratedAt, article.videoDuration, article.videoThumbnail,
      article.district,
      article.category, article.publishedAt,
      article.language, article.contentHash, article.retention
    );
    return result.changes > 0;
  } catch (err: unknown) {
    const message = errorMessage(err);
    if (message.includes("UNIQUE")) {
      console.log("Duplicate Article (DB constraint)", article.id, article.title);
      return false;
    }
    throw err;
  }
}

function updateSourceStatus(db: ReturnType<typeof getDbInstance>, sourceId: string, success: boolean, errorMsg?: string): void {
  if (success) {
    db.prepare("UPDATE rss_sources SET last_fetched_at = datetime('now'), error_count = 0, last_error = NULL WHERE id = ?").run(sourceId);
  } else {
    db.prepare("UPDATE rss_sources SET last_fetched_at = datetime('now'), error_count = error_count + 1, last_error = ? WHERE id = ?").run(errorMsg || "Unknown error", sourceId);
  }
}

function sourceEndpointKey(src: RSSSourceConfig): string {
  if (src.feedUrl) return src.feedUrl;
  if (src.apiProvider) return `api://${src.apiProvider}/${src.id}`;
  if (src.scraper?.listUrl) return `scraper://${src.id}`;
  return `manual://${src.id}`;
}

function seedSources(db: ReturnType<typeof getDbInstance>): void {
  const configuredIds = RSS_SOURCES.map((src) => src.id);
  if (configuredIds.length > 0) {
    const placeholders = configuredIds.map(() => "?").join(", ");
    db.prepare(`UPDATE rss_sources SET active = 0 WHERE id NOT IN (${placeholders})`).run(...configuredIds);
  }

  const upsert = db.prepare(`
    INSERT INTO rss_sources (id, name, name_ta, feed_url, website_url, logo_url, category, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      name_ta = excluded.name_ta,
      feed_url = excluded.feed_url,
      website_url = excluded.website_url,
      logo_url = excluded.logo_url,
      category = excluded.category
  `);

  for (const src of RSS_SOURCES) {
    upsert.run(
      src.id,
      src.name,
      src.nameTa,
      sourceEndpointKey(src),
      src.websiteUrl,
      src.logoUrl,
      src.category,
      src.active ? 1 : 0,
    );
  }
}

function readSyncMetadataById(db: ReturnType<typeof getDbInstance>, syncId: string): RssSyncMetadata {
  const row = db.prepare(`
    SELECT started_at, completed_at, articles_new, articles_duplicate
    FROM sync_logs
    WHERE id = ?
  `).get(syncId) as {
    started_at: string | null;
    completed_at: string | null;
    articles_new: number | null;
    articles_duplicate: number | null;
  } | undefined;

  return {
    lastSyncStarted: row?.started_at || null,
    lastSyncCompleted: row?.completed_at || null,
    articlesAdded: row?.articles_new || 0,
    articlesSkipped: row?.articles_duplicate || 0,
  };
}

function readLastSuccessfulSyncMetadata(db: ReturnType<typeof getDbInstance>): RssSyncMetadata {
  const row = db.prepare(`
    SELECT started_at, completed_at, articles_new, articles_duplicate
    FROM sync_logs
    WHERE source_id IS NULL
      AND status = 'success'
      AND completed_at IS NOT NULL
    ORDER BY completed_at DESC
    LIMIT 1
  `).get() as {
    started_at: string | null;
    completed_at: string | null;
    articles_new: number | null;
    articles_duplicate: number | null;
  } | undefined;

  return {
    lastSyncStarted: row?.started_at || null,
    lastSyncCompleted: row?.completed_at || null,
    articlesAdded: row?.articles_new || 0,
    articlesSkipped: row?.articles_duplicate || 0,
  };
}

function hasFreshSuccessfulSync(db: ReturnType<typeof getDbInstance>, maxAgeMs: number): boolean {
  const row = db.prepare(`
    SELECT id FROM (
      SELECT id, status, completed_at FROM sync_logs
      WHERE source_id IS NULL AND completed_at IS NOT NULL
      ORDER BY completed_at DESC, rowid DESC LIMIT 1
    ) WHERE status = 'success' AND julianday(completed_at) >= julianday('now') - ?
  `).get(ageInDays(maxAgeMs));
  return !!row;
}

function skippedSyncResult(
  status: Exclude<RssSyncStatus, "success">,
  reason: string,
  metadata: RssSyncMetadata,
): RssSyncResult {
  return {
    status,
    totalNew: 0,
    totalFound: 0,
    totalFiltered: 0,
    videosBackfilled: 0,
    cleanup: { expired: 0, blocked: 0 },
    sourceResults: [],
    skippedReason: reason,
    ...metadata,
  };
}

function acquireSyncLock(db: ReturnType<typeof getDbInstance>): SyncLockResult {
  const syncId = generateId();
  let result: SyncLockResult = { acquired: false };

  db.exec("BEGIN IMMEDIATE");
  try {
    const running = db.prepare(`
      SELECT id, started_at
      FROM sync_logs
      WHERE source_id IS NULL
        AND status = 'running'
        AND julianday(started_at) >= julianday('now') - ?
      ORDER BY started_at DESC
      LIMIT 1
    `).get(ageInDays(RSS_SYNC_LOCK_STALE_MS)) as { id: string; started_at: string | null } | undefined;

    if (running) {
      result = {
        acquired: false,
        runningSyncId: running.id,
        runningStartedAt: running.started_at,
      };
    } else {
      db.prepare(`
        UPDATE sync_logs
        SET completed_at = COALESCE(completed_at, datetime('now')),
            status = 'error',
            error = COALESCE(error, 'Stale RSS sync lock released')
        WHERE source_id IS NULL
          AND status = 'running'
      `).run();

      db.prepare(`
        INSERT INTO sync_logs (id, started_at, status)
        VALUES (?, datetime('now'), 'running')
      `).run(syncId);

      result = { acquired: true, syncId };
    }

    db.exec("COMMIT");
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // Ignore rollback errors and preserve the original failure.
    }
    throw err;
  }

  return result;
}

export function getLastSuccessfulRssSyncMetadata(): RssSyncMetadata {
  ensureSchema();
  const db = getDbInstance();
  return readLastSuccessfulSyncMetadata(db);
}

export function hasRecentSuccessfulRssSync(maxAgeMs = RSS_AUTO_SYNC_MIN_INTERVAL_MS): boolean {
  ensureSchema();
  const db = getDbInstance();
  return hasFreshSuccessfulSync(db, maxAgeMs);
}

async function runSyncPipeline(syncId: string, shared: boolean): Promise<RssSyncResult> {
  ensureSchema();
  const db = getDbInstance();
  seedSources(db);
  if (shared) {
    const settings = await getPrisma().feedSetting.findMany();
    const update = db.prepare("UPDATE rss_sources SET active = ? WHERE id = ?");
    for (const setting of settings) update.run(Number(setting.active), setting.id);
  }
  const initialCleanup = cleanupStoredArticles(db);

  const sourceResults: RssSyncSourceResult[] = [];

  let totalNew = 0;
  let totalFound = 0;
  let totalFiltered = 0;

  const enabled = db.prepare("SELECT id FROM rss_sources WHERE active = 1").all() as { id: string }[];
  const enabledIds = new Set(enabled.map((row) => row.id));
  const activeSources = RSS_SOURCES.filter((source) => enabledIds.has(source.id));
  let nextSourceIndex = 0;
  const workerCount = Math.min(RSS_SYNC_CONCURRENCY, activeSources.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (nextSourceIndex < activeSources.length) {
      const source = activeSources[nextSourceIndex++];
      const sourceSyncId = generateId();
      const logStmt = db.prepare(`
        INSERT INTO sync_logs (id, source_id, source_name, started_at, status)
        VALUES (?, ?, ?, datetime('now'), 'running')
      `);
      logStmt.run(sourceSyncId, source.id, source.name);

      try {
        const result = await fetchFeed(source);
        totalFound += result.articles.length;

        if (result.error) {
          updateSourceStatus(db, source.id, false, result.error);
          db.prepare("INSERT INTO feed_errors (id, source_id, source_name, error_type, error_message) VALUES (?, ?, ?, 'fetch_error', ?)")
            .run(generateId(), source.id, source.name, result.error);
          db.prepare("UPDATE sync_logs SET completed_at = datetime('now'), status = 'error', articles_found = ?, error = ? WHERE id = ?")
            .run(result.articles.length, result.error, sourceSyncId);
          sourceResults.push({
            source: source.name, status: "error",
            articlesNew: 0, articlesFound: result.articles.length, articlesFiltered: 0, error: result.error,
          });
          continue;
        }

        let articlesNew = 0;
        let articlesDuplicate = 0;
        let articlesFiltered = 0;
        let contentFetches = 0;

        for (const article of result.articles) {
        if (!article.title) continue;
        const origin = articleOrigin(article, source);

        const filterResult = filterTamilNadu({
          title: article.title,
          summary: article.summary,
          content: `${article.content} ${article.categories.join(" ")}`,
          source: origin.source,
          category: source.category,
        });

        if (!filterResult.relevant) {
          articlesFiltered++;
          totalFiltered++;
          continue;
        }

        const sourceGuid = article.guid || "";
        const hash = contentHash(article);
        if (isDuplicateByHash(db, hash) || await isStoredInSharedFeed(article.link, hash, shared)) {
          console.log("Duplicate Article (content_hash)", article.title);
          articlesDuplicate++;
          continue;
        }

        if (isDuplicateByGuid(db, origin.source, sourceGuid)) {
          console.log("Duplicate Article (guid)", article.title);
          articlesDuplicate++;
          continue;
        }

        if (isDuplicateByUrl(db, article.link)) {
          console.log("Duplicate Article (source_url)", article.title);
          articlesDuplicate++;
          continue;
        }

        const publishedDate = new Date(article.pubDate);
        if (isDuplicateByTitle(db, article.title, `${article.summary || ""} ${article.content || ""}`, publishedDate)) {
          console.log("Duplicate Article (title match)", article.title);
          articlesDuplicate++;
          continue;
        }

        const now = new Date();
        const hoursAgo = (now.getTime() - publishedDate.getTime()) / (1000 * 60 * 60);
        if (Number.isNaN(hoursAgo) || hoursAgo > NEWS_RETENTION_HOURS) {
          articlesFiltered++;
          totalFiltered++;
          continue;
        }
        let retention = "latest";
        if (hoursAgo <= 24) {
          retention = "breaking";
        } else {
          retention = "recent";
        }
        // The feed gave only a headline: read the story from the publisher's page.
        if (contentFetches < MAX_CONTENT_FETCHES_PER_SOURCE && needsFullContent(article)) {
          contentFetches++;
          Object.assign(article, await enrichArticleContent(article));
        }

        const aiImage = articleIllustration(article, filterResult.category, retention);
        const finalImageUrl = aiImage.url;
        const imageSource = "illustration";

        console.log(`[IMAGE] STORE id=${"(pending)"} title="${article.title.slice(0, 60)}" category=${filterResult.category} image_source=${imageSource} source_url=${article.imageUrl ? article.imageUrl.slice(0, 60) : "none"} ai_url=${aiImage.url.slice(0, 60)}`);

        const articleId = process.env.VERCEL ? (article.link ? crypto.createHash("sha256").update(article.link).digest("hex") : hash) : generateId();
        const video = resolveArticleVideo({
          id: articleId,
          title: article.title,
          headline: article.title,
          summary: article.summary,
          content: article.content,
          category: filterResult.category,
          district: filterResult.district,
          keywords: article.categories,
          thumbnailUrl: aiImage.url || finalImageUrl,
        });
        if (isStoredSinceCheck(db, article, publishedDate)) {
          console.log("Duplicate Article (stored by another worker)", article.title);
          articlesDuplicate++;
          continue;
        }
        const translation = await translateArticleToEnglish({
          title: article.title,
          headline: article.title,
          summary: article.summary,
          content: article.content,
          category: filterResult.category,
        });
        // Any story with an English headline (an English-language source, or an English item in a
        // Tamil feed such as Google News) is translated, so readers who chose Tamil get it in Tamil.
        // translateArticleToTamil returns null at once for a Tamil headline or without a key.
        const tamil = await translateArticleToTamil({ title: article.title, summary: article.summary, content: article.content });
        if (isStoredSinceCheck(db, article, publishedDate)) {
          console.log("Duplicate Article (stored by another worker)", article.title);
          articlesDuplicate++;
          continue;
        }

        const inserted = insertArticle(db, {
          id: articleId,
          title: tamil?.title || article.title,
          headline: tamil?.title || article.title,
          summary: tamil?.summary || article.summary,
          content: tamil?.content || article.content,
          englishTitle: translation.englishTitle,
          englishHeadline: translation.englishHeadline,
          englishSummary: translation.englishSummary,
          englishContent: translation.englishContent,
          translationProvider: translation.provider,
          translationUpdatedAt: translation.translatedAt,
          ...origin,
          sourceUrl: article.link,
          sourceGuid,
          imageUrl: finalImageUrl,
          imageSource,
          aiImageUrl: aiImage.url,
          aiImagePrompt: aiImage.prompt,
          aiImageGeneratedAt: now.toISOString(),
          aiVideoUrl: video.aiVideoUrl,
          videoStatus: video.videoStatus,
          videoPrompt: video.videoPrompt,
          videoGeneratedAt: video.videoGeneratedAt,
          videoDuration: video.videoDuration,
          videoThumbnail: video.videoThumbnail || aiImage.url || finalImageUrl,
          district: filterResult.district,
          category: filterResult.category,
          publishedAt: publishedDate.toISOString(),
          contentHash: hash,
          retention,
        });
        if (inserted) {
          await persistArticlePermanently(articleId, shared);
          articlesNew++;
          totalNew++;
          console.log(`[IMAGE] SAVE id=${articleId} title="${article.title.slice(0, 60)}" category=${filterResult.category} status=SUCCESS`);
        } else {
          console.log(`[IMAGE] SAVE id=${articleId} title="${article.title.slice(0, 60)}" category=${filterResult.category} status=DUPLICATE`);
          articlesDuplicate++;
        }
      }

        updateSourceStatus(db, source.id, true);
        db.prepare(`
          UPDATE sync_logs SET completed_at = datetime('now'), status = 'success',
          articles_found = ?, articles_new = ?, articles_duplicate = ? WHERE id = ?
        `).run(result.articles.length, articlesNew, articlesDuplicate, sourceSyncId);

        sourceResults.push({
          source: source.name, status: "success",
          articlesNew, articlesFound: result.articles.length, articlesFiltered, error: null,
        });
      } catch (err: unknown) {
        const message = errorMessage(err);
        updateSourceStatus(db, source.id, false, message);
        db.prepare("UPDATE sync_logs SET completed_at = datetime('now'), status = 'error', error = ? WHERE id = ?")
          .run(message, sourceSyncId);
        sourceResults.push({
          source: source.name, status: "error",
          articlesNew: 0, articlesFound: 0, articlesFiltered: 0, error: message,
        });
      }
    }
  });
  await Promise.all(workers);
  if (sourceResults.length && sourceResults.every((source) => source.status === "error")) {
    throw new Error("All RSS sources failed");
  }

  // Stored items from before content fetching existed, or whose page fetch hit this sync's cap.
  if (!process.env.VERCEL) {
    try {
      const textBackfill = await backfillStoredArticleText(db, { maxFetches: 40, timeBudgetMs: 60_000 });
      console.log(`[RSS] article text backfill`, textBackfill);
    } catch (err: unknown) {
      console.warn("[RSS] article text backfill failed", errorMessage(err));
    }
  }

  const videosBackfilled = backfillArticleVideos(db);
  const finalCleanup = runRetention(db);
  const cleanup = {
    expired: initialCleanup.expired + finalCleanup.expired,
    blocked: initialCleanup.blocked + finalCleanup.blocked,
  };

  const articlesSkipped = Math.max(totalFound - totalNew, 0);

  db.prepare(`
    UPDATE sync_logs SET completed_at = datetime('now'), status = 'success',
    articles_found = ?, articles_new = ?, articles_duplicate = ? WHERE id = ? AND status = 'running'
  `).run(totalFound, totalNew, articlesSkipped, syncId);

  const countMissingImageColumn = (column: "image_url" | "ai_image_url"): { count: number } => {
    return db.prepare(`
      SELECT COUNT(*) as count FROM articles
      WHERE ${column} IS NULL OR ${column} = '' OR ${column} = 'null' OR ${column} = 'undefined'
    `).get() as { count: number };
  };
  const missingImage = countMissingImageColumn("image_url");
  const missingAiImage = countMissingImageColumn("ai_image_url");
  const totalArticles = db.prepare("SELECT COUNT(*) as count FROM articles").get() as { count: number };
  console.log(`[IMAGE] VERIFY total=${totalArticles.count} bad_image=${missingImage.count} bad_ai_image=${missingAiImage.count}`);

  if (totalNew > 0) {
    sseManager.broadcast({
      type: "new-articles",
      count: totalNew,
      timestamp: new Date().toISOString(),
    });
  }

  const metadata = readSyncMetadataById(db, syncId);
  console.log(`[RSS COMPLETE] syncId=${syncId} articlesAdded=${totalNew} articlesSkipped=${articlesSkipped} totalFound=${totalFound}`);
  // Record the new stories' narration now, so Listen plays without waiting for ElevenLabs.
  scheduleNarrationPregeneration("rss_sync");

  return {
    status: "success",
    totalNew,
    totalFound,
    totalFiltered,
    articlesAdded: totalNew,
    articlesSkipped,
    videosBackfilled,
    cleanup,
    sourceResults,
    lastSyncStarted: metadata.lastSyncStarted,
    lastSyncCompleted: metadata.lastSyncCompleted,
  };
}

export async function syncAllFeeds(options: SyncAllFeedsOptions = {}): Promise<RssSyncResult> {
  // Without a ready PostgreSQL feed (local servers, or Vercel without DATABASE_URL or the
  // reader_storage migration) the feed is this instance's SQLite file, guarded by its sync_logs lock.
  if (!(await sharedFeedReady())) {
    // DATABASE_URL is set but PostgreSQL did not answer (cold start, network): wait for it
    // instead of filling this instance's temporary SQLite feed, which would then be out of step.
    if (sharedFeedProbeErrored()) {
      return skippedSyncResult("skipped", "database_unreachable", {
        lastSyncStarted: null, lastSyncCompleted: null, articlesAdded: 0, articlesSkipped: 0,
      });
    }
    return syncLocalFeeds(options, false);
  }
  const prisma = getPrisma();
  const token = generateId();
  const cutoff = new Date(Date.now() - RSS_AUTO_SYNC_MIN_INTERVAL_MS);
  const lockedUntil = new Date(Date.now() + RSS_SYNC_LOCK_STALE_MS);
  const acquired = await prisma.$executeRaw`
    INSERT INTO feed_sync_leases (id, token, locked_until) VALUES ('rss', ${token}, ${lockedUntil})
    ON CONFLICT (id) DO UPDATE SET token = EXCLUDED.token, locked_until = EXCLUDED.locked_until
    WHERE (feed_sync_leases.locked_until IS NULL OR feed_sync_leases.locked_until <= CURRENT_TIMESTAMP)
      AND (${!options.skipIfFresh} OR feed_sync_leases.last_success_at IS NULL OR feed_sync_leases.last_success_at < ${cutoff})`;
  if (!acquired) {
    const lease = await prisma.feedSyncLease.findUnique({ where: { id: "rss" } });
    const busy = Boolean(lease?.token);
    return skippedSyncResult(busy ? "already_running" : "skipped", busy ? "lock_held" : "recent_success", {
      lastSyncStarted: null, lastSyncCompleted: lease?.lastSuccessAt?.toISOString() || null, articlesAdded: 0, articlesSkipped: 0,
    });
  }
  let lastSuccessAt: Date | null | undefined;
  try {
    const result = await syncLocalFeeds({ ...options, skipIfFresh: false }, true);
    if (result.status === "success") lastSuccessAt = new Date();
    return result;
  } catch (error) {
    lastSuccessAt = null;
    throw error;
  } finally {
    await prisma.feedSyncLease.updateMany({ where: { id: "rss", token },
      data: { token: null, lockedUntil: null, lastSuccessAt } });
  }
}

async function syncLocalFeeds(options: SyncAllFeedsOptions, shared: boolean): Promise<RssSyncResult> {
  ensureSchema();
  const db = getDbInstance();
  const reason = options.reason || "manual";
  const metadata = readLastSuccessfulSyncMetadata(db);

  if (options.skipIfFresh && hasFreshSuccessfulSync(db, RSS_AUTO_SYNC_MIN_INTERVAL_MS)) {
    console.log(`[RSS SKIPPED] reason=${reason} lastSyncCompleted=${metadata.lastSyncCompleted || "never"} thresholdMinutes=10`);
    return skippedSyncResult("skipped", "recent_success", metadata);
  }

  if (activeSyncPromise) {
    console.log(`[RSS ALREADY RUNNING] reason=${reason}`);
    return skippedSyncResult("already_running", "active_sync", metadata);
  }

  const lock = acquireSyncLock(db);
  if (!lock.acquired || !lock.syncId) {
    console.log(`[RSS ALREADY RUNNING] reason=${reason} syncId=${lock.runningSyncId || "unknown"} startedAt=${lock.runningStartedAt || "unknown"}`);
    return skippedSyncResult("already_running", "lock_held", metadata);
  }

  const syncId = lock.syncId;
  console.log(`[RSS START] reason=${reason} syncId=${syncId} lastSyncCompleted=${metadata.lastSyncCompleted || "never"}`);

  activeSyncPromise = runSyncPipeline(syncId, shared)
    .catch((err: unknown) => {
      const message = errorMessage(err);
      const failureDb = getDbInstance();
      failureDb.prepare(`
        UPDATE sync_logs
        SET completed_at = datetime('now'),
            status = 'error',
            error = ?
        WHERE id = ?
          AND status = 'running'
      `).run(message, syncId);
      console.error(`[RSS COMPLETE] syncId=${syncId} status=error error=${message}`);
      throw err;
    })
    .finally(() => {
      activeSyncPromise = null;
    });

  return activeSyncPromise;
}

export async function syncSingleSource(source: RSSSourceConfig): Promise<{
  status: string; articlesNew: number; articlesFound: number; articlesFiltered: number; videosBackfilled: number; error: string | null;
}> {
  const shared = await sharedFeedReady();
  ensureSchema();
  const db = getDbInstance();
  const sourceSyncId = generateId();
  db.prepare(`
    INSERT INTO sync_logs (id, source_id, source_name, started_at, status)
    VALUES (?, ?, ?, datetime('now'), 'running')
  `).run(sourceSyncId, source.id, source.name);

  try {
    const result = await fetchFeed(source);
    if (result.error) {
      updateSourceStatus(db, source.id, false, result.error);
      db.prepare("UPDATE sync_logs SET completed_at = datetime('now'), status = 'error', articles_found = ?, error = ? WHERE id = ?")
        .run(result.articles.length, result.error, sourceSyncId);
      return { status: "error", articlesNew: 0, articlesFound: result.articles.length, articlesFiltered: 0, videosBackfilled: 0, error: result.error };
    }

    let articlesNew = 0;
    let articlesDuplicate = 0;
    let articlesFiltered = 0;
    let contentFetches = 0;

    for (const article of result.articles) {
      if (!article.title) continue;
      const origin = articleOrigin(article, source);

      const filterResult = filterTamilNadu({
        title: article.title,
        summary: article.summary,
        content: `${article.content} ${article.categories.join(" ")}`,
        source: origin.source,
        category: source.category,
      });

      if (!filterResult.relevant) {
        articlesFiltered++;
        continue;
      }

      const sourceGuid = article.guid || "";
      const hash = contentHash(article);
      if (isDuplicateByHash(db, hash) || await isStoredInSharedFeed(article.link, hash, shared)) {
        console.log("Duplicate Article (content_hash)", article.title);
        articlesDuplicate++; continue;
      }
      if (isDuplicateByGuid(db, origin.source, sourceGuid)) {
        console.log("Duplicate Article (guid)", article.title);
        articlesDuplicate++; continue;
      }
      if (isDuplicateByUrl(db, article.link)) {
        console.log("Duplicate Article (source_url)", article.title);
        articlesDuplicate++; continue;
      }
      const publishedDate = new Date(article.pubDate);
      if (isDuplicateByTitle(db, article.title, `${article.summary || ""} ${article.content || ""}`, publishedDate)) {
        console.log("Duplicate Article (title match)", article.title);
        articlesDuplicate++; continue;
      }

      const hoursAgo = (Date.now() - publishedDate.getTime()) / (1000 * 60 * 60);
      if (Number.isNaN(hoursAgo) || hoursAgo > NEWS_RETENTION_HOURS) {
        articlesFiltered++;
        continue;
      }
      const retention = hoursAgo <= 24 ? "breaking" : "recent";
      if (contentFetches < MAX_CONTENT_FETCHES_PER_SOURCE && needsFullContent(article)) {
        contentFetches++;
        Object.assign(article, await enrichArticleContent(article));
      }

      const aiImage = articleIllustration(article, filterResult.category, retention);
      const finalImageUrl = aiImage.url;
      const imageSource = "illustration";

      console.log(`[IMAGE] STORE id=${"(pending)"} title="${article.title.slice(0, 60)}" category=${filterResult.category} image_source=${imageSource} source_url=${article.imageUrl ? article.imageUrl.slice(0, 60) : "none"} ai_url=${aiImage.url.slice(0, 60)}`);

      const articleId = process.env.VERCEL ? (article.link ? crypto.createHash("sha256").update(article.link).digest("hex") : hash) : generateId();
      const video = resolveArticleVideo({
        id: articleId,
        title: article.title,
        headline: article.title,
        summary: article.summary,
        content: article.content,
        category: filterResult.category,
        district: filterResult.district,
        keywords: article.categories,
        thumbnailUrl: aiImage.url || finalImageUrl,
      });
      if (isStoredSinceCheck(db, article, publishedDate)) {
        console.log("Duplicate Article (stored by another worker)", article.title);
        articlesDuplicate++; continue;
      }
      const translation = await translateArticleToEnglish({
        title: article.title,
        headline: article.title,
        summary: article.summary,
        content: article.content,
        category: filterResult.category,
      });
      // Any story with an English headline (an English-language source, or an English item in a
      // Tamil feed such as Google News) is translated, so readers who chose Tamil get it in Tamil.
      // translateArticleToTamil returns null at once for a Tamil headline or without a key.
      const tamil = await translateArticleToTamil({ title: article.title, summary: article.summary, content: article.content });
      if (isStoredSinceCheck(db, article, publishedDate)) {
        console.log("Duplicate Article (stored by another worker)", article.title);
        articlesDuplicate++; continue;
      }

      const inserted = insertArticle(db, {
        id: articleId,
        title: tamil?.title || article.title,
        headline: tamil?.title || article.title,
        summary: tamil?.summary || article.summary,
        content: tamil?.content || article.content,
        englishTitle: translation.englishTitle,
        englishHeadline: translation.englishHeadline,
        englishSummary: translation.englishSummary,
        englishContent: translation.englishContent,
        translationProvider: translation.provider,
        translationUpdatedAt: translation.translatedAt,
        ...origin,
        sourceUrl: article.link,
        sourceGuid,
        imageUrl: finalImageUrl,
        imageSource,
        aiImageUrl: aiImage.url,
        aiImagePrompt: aiImage.prompt,
        aiImageGeneratedAt: new Date().toISOString(),
        aiVideoUrl: video.aiVideoUrl,
        videoStatus: video.videoStatus,
        videoPrompt: video.videoPrompt,
        videoGeneratedAt: video.videoGeneratedAt,
        videoDuration: video.videoDuration,
        videoThumbnail: video.videoThumbnail || aiImage.url || finalImageUrl,
        district: filterResult.district,
        category: filterResult.category,
        publishedAt: publishedDate.toISOString(),
        contentHash: hash,
        retention,
      });
      if (inserted) {
        await persistArticlePermanently(articleId, shared);
        articlesNew++;
        console.log(`[IMAGE] SAVE id=${articleId} title="${article.title.slice(0, 60)}" category=${filterResult.category} status=SUCCESS`);
      } else {
        console.log(`[IMAGE] SAVE id=${articleId} title="${article.title.slice(0, 60)}" category=${filterResult.category} status=DUPLICATE`);
        articlesDuplicate++;
      }
    }

    updateSourceStatus(db, source.id, true);
    db.prepare(`
      UPDATE sync_logs SET completed_at = datetime('now'), status = 'success',
      articles_found = ?, articles_new = ?, articles_duplicate = ? WHERE id = ?
    `).run(result.articles.length, articlesNew, articlesDuplicate, sourceSyncId);

    const videosBackfilled = backfillArticleVideos(db);
    if (articlesNew > 0) scheduleNarrationPregeneration("rss_source_sync");
    return { status: "success", articlesNew, articlesFound: result.articles.length, articlesFiltered, videosBackfilled, error: null };
  } catch (err: unknown) {
    const message = errorMessage(err);
    updateSourceStatus(db, source.id, false, message);
    db.prepare("UPDATE sync_logs SET completed_at = datetime('now'), status = 'error', error = ? WHERE id = ?")
      .run(message, sourceSyncId);
    return { status: "error", articlesNew: 0, articlesFound: 0, articlesFiltered: 0, videosBackfilled: 0, error: message };
  }
}
