import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { getDbInstance } from "@/lib/db";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma";
import { RSS_SOURCES } from "@/lib/rss/sources";
import {
  getSessionCookieName,
  validateSession,
} from "@/lib/admin-session";
import {
  NEWS_RETENTION_DAYS,
  NEWS_PER_CATEGORY,
  SYNC_INTERVAL_MINUTES,
  VIDEO_ENABLED,
  VIDEO_DURATION_SECONDS,
  VIDEO_RESOLUTION,
  VIDEO_STYLE,
  VIDEO_STORAGE,
  VIDEO_AUTO_DELETE_DAYS,
  NEWS_RETENTION_MS,
  TAMIL_NADU_NEWS_CATEGORIES,
} from "@/lib/news-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VALID_SECTIONS = new Set([
  "dashboard",
  "rss",
  "news",
  "images",
  "tts",
  "cache",
  "sync",
  "queue",
  "errors",
  "users",
  "comments",
  "costs",
  "performance",
  "health",
  "logs",
  "settings",
  "analytics",
  "security",
]);

interface ArticleRow {
  id: string;
  title: string;
  headline: string;
  summary: string | null;
  source: string;
  source_url: string | null;
  category: string;
  district: string | null;
  language: string;
  image_url: string | null;
  ai_image_url: string | null;
  ai_image_prompt: string | null;
  ai_video_url: string | null;
  video_status: string | null;
  audio_generated: number;
  plays_count: number;
  shares_count: number;
  saves_count: number;
  reactions_count: number;
  published_at: string;
  created_at: string;
  updated_at: string;
  translation_provider: string | null;
  retention: string;
}

interface SourceRow {
  id: string;
  name: string;
  name_ta: string;
  feed_url: string;
  website_url: string | null;
  logo_url: string | null;
  category: string | null;
  active: number;
  last_fetched_at: string | null;
  error_count: number;
  last_error: string | null;
  created_at: string;
}

interface SyncLogRow {
  id: string;
  source_id: string | null;
  source_name: string | null;
  started_at: string;
  completed_at: string | null;
  status: string;
  articles_found: number;
  articles_new: number;
  articles_duplicate: number;
  error: string | null;
}

interface FeedErrorRow {
  id: string;
  source_id: string | null;
  source_name: string | null;
  error_type: string | null;
  error_message: string | null;
  occurred_at: string;
}

function isAuthorized(request: NextRequest): boolean {
  if (process.env.NODE_ENV !== "production") return true;
  const cookieName = getSessionCookieName();
  const sessionId = request.cookies.get(cookieName)?.value;
  return validateSession(sessionId);
}

function getDbFileSize(): number {
  try {
    const dbDir = process.env.KURAL_DB_DIR
      || (process.env.VERCEL
        ? path.join("/tmp", "kural-data")
        : path.join(process.cwd(), "data"));
    const dbPath = path.join(dbDir, "kural.db");
    if (!fs.existsSync(dbPath)) return 0;
    const stats = fs.statSync(dbPath);
    return stats.size;
  } catch {
    return 0;
  }
}

function getDirectorySize(dirPath: string): { count: number; size: number } {
  let count = 0;
  let totalSize = 0;
  try {
    if (!fs.existsSync(dirPath)) return { count: 0, size: 0 };
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        const sub = getDirectorySize(fullPath);
        count += sub.count;
        totalSize += sub.size;
      } else {
        count += 1;
        try {
          totalSize += fs.statSync(fullPath).size;
        } catch {
          // skip inaccessible files
        }
      }
    }
  } catch {
    // directory doesn't exist or unreadable
  }
  return { count, size: totalSize };
}

function safeQuery<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch (err) {
    console.error("[Admin Data]", err);
    return fallback;
  }
}

// ─── Section Handlers ────────────────────────────────────────────────

async function getPostgresDashboardMetrics() {
  if (!isPrismaConfigured()) {
    return {
      totalUsers: 0,
      verifiedEmails: 0,
      activeUsers: 0,
      totalNews: 0,
      savedArticlesCount: 0,
      readingHistoryCount: 0,
      reactionsCount: 0,
      commentsCount: 0,
    };
  }

  try {
    const prisma = getPrisma();
    const activeSince = new Date(Date.now() - 15 * 60 * 1000);
    const [
      totalUsers,
      verifiedEmails,
      activeUsers,
      totalNews,
      savedArticlesCount,
      readingHistoryCount,
      reactionsCount,
      commentsCount,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { emailVerified: true } }),
      prisma.user.count({
        where: {
          sessions: {
            some: {
              revokedAt: null,
              expiresAt: { gt: new Date() },
              lastSeenAt: { gt: activeSince },
            },
          },
        },
      }),
      prisma.news.count(),
      prisma.savedArticle.count(),
      prisma.readingHistory.count(),
      prisma.reaction.count(),
      prisma.comment.count(),
    ]);

    return {
      totalUsers,
      verifiedEmails,
      activeUsers,
      totalNews,
      savedArticlesCount,
      readingHistoryCount,
      reactionsCount,
      commentsCount,
    };
  } catch (err) {
    console.error("[Admin Data] PostgreSQL metrics unavailable", err);
    return {
      totalUsers: 0,
      verifiedEmails: 0,
      activeUsers: 0,
      totalNews: 0,
      savedArticlesCount: 0,
      readingHistoryCount: 0,
      reactionsCount: 0,
      commentsCount: 0,
    };
  }
}

async function handleDashboard(db: ReturnType<typeof getDbInstance>) {
  const sqliteMetrics = safeQuery(() => {
    const todayArticles = (db
      .prepare("SELECT COUNT(*) as c FROM articles WHERE date(published_at) = date('now')")
      .get() as { c: number }).c;
    const totalArticles = (db
      .prepare("SELECT COUNT(*) as c FROM articles")
      .get() as { c: number }).c;
    const rssSourcesActive = (db
      .prepare("SELECT COUNT(*) as c FROM rss_sources WHERE active = 1")
      .get() as { c: number }).c;
    const rssSourcesFailed = (db
      .prepare("SELECT COUNT(*) as c FROM rss_sources WHERE error_count > 5")
      .get() as { c: number }).c;
    const todayImages = (db
      .prepare("SELECT COUNT(*) as c FROM articles WHERE ai_image_url IS NOT NULL AND date(created_at) = date('now')")
      .get() as { c: number }).c;
    const failedImages = (db
      .prepare("SELECT COUNT(*) as c FROM articles WHERE ai_image_url IS NULL")
      .get() as { c: number }).c;
    const todayAudio = (db
      .prepare("SELECT COUNT(*) as c FROM articles WHERE audio_generated = 1 AND date(created_at) = date('now')")
      .get() as { c: number }).c;
    const cachedAudio = (db
      .prepare("SELECT COUNT(*) as c FROM articles WHERE audio_generated = 1")
      .get() as { c: number }).c;
    const totalPlays = (db
      .prepare("SELECT COALESCE(SUM(plays_count), 0) as c FROM articles")
      .get() as { c: number }).c;
    const totalShares = (db
      .prepare("SELECT COALESCE(SUM(shares_count), 0) as c FROM articles")
      .get() as { c: number }).c;
    const totalSaves = (db
      .prepare("SELECT COALESCE(SUM(saves_count), 0) as c FROM articles")
      .get() as { c: number }).c;
    const totalReactions = (db
      .prepare("SELECT COALESCE(SUM(reactions_count), 0) as c FROM articles")
      .get() as { c: number }).c;
    const totalComments = (db
      .prepare("SELECT COUNT(*) as c FROM comments")
      .get() as { c: number }).c;
    const lastSync = (db
      .prepare("SELECT MAX(completed_at) as c FROM sync_logs")
      .get() as { c: string | null }).c;
    const dbSize = getDbFileSize();

    return {
      todayArticles,
      totalArticles,
      rssSourcesActive,
      rssSourcesFailed,
      todayImages,
      failedImages,
      todayAudio,
      cachedAudio,
      totalPlays,
      totalShares,
      totalSaves,
      totalReactions,
      totalComments,
      lastSync,
      dbSize,
    };
  }, {
    todayArticles: 0,
    totalArticles: 0,
    rssSourcesActive: 0,
    rssSourcesFailed: 0,
    todayImages: 0,
    failedImages: 0,
    todayAudio: 0,
    cachedAudio: 0,
    totalPlays: 0,
    totalShares: 0,
    totalSaves: 0,
    totalReactions: 0,
    totalComments: 0,
    lastSync: null,
    dbSize: 0,
  });

  const postgresMetrics = await getPostgresDashboardMetrics();
  return {
    ...sqliteMetrics,
    ...postgresMetrics,
    totalNews: postgresMetrics.totalNews || sqliteMetrics.totalArticles,
    totalSaves: postgresMetrics.savedArticlesCount || sqliteMetrics.totalSaves,
    totalReactions: postgresMetrics.reactionsCount || sqliteMetrics.totalReactions,
    totalComments: postgresMetrics.commentsCount || sqliteMetrics.totalComments,
  };
}

function handleRss(db: ReturnType<typeof getDbInstance>) {
  return safeQuery(() => {
    const sources = db
      .prepare(
        `SELECT id, name, name_ta, feed_url, website_url, logo_url, category, active,
                last_fetched_at, error_count, last_error, created_at
         FROM rss_sources ORDER BY name`
      )
      .all() as SourceRow[];

    return {
      databaseSources: sources.map((s) => ({
        id: s.id,
        name: s.name,
        nameTa: s.name_ta,
        feedUrl: s.feed_url,
        websiteUrl: s.website_url || "",
        logoUrl: s.logo_url || "",
        category: s.category || "general",
        active: Boolean(s.active),
        lastFetchedAt: s.last_fetched_at,
        errorCount: s.error_count,
        lastError: s.last_error,
        createdAt: s.created_at,
      })),
      configSources: RSS_SOURCES.map((s) => ({
        id: s.id,
        name: s.name,
        nameTa: s.nameTa,
        feedUrl: s.feedUrl,
        websiteUrl: s.websiteUrl,
        logoUrl: s.logoUrl,
        category: s.category,
        active: s.active,
        hasScraper: Boolean(s.scraper),
        apiProvider: s.apiProvider || null,
        notes: s.notes || null,
      })),
    };
  }, { databaseSources: [], configSources: [] });
}

function handleNews(db: ReturnType<typeof getDbInstance>, searchParams: URLSearchParams) {
  return safeQuery(() => {
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "20", 10)));
    const q = searchParams.get("q") || "";
    const offset = (page - 1) * limit;

    let articles: ArticleRow[];
    let total: number;

    if (q) {
      const likePattern = `%${q}%`;
      const countRow = db
        .prepare("SELECT COUNT(*) as c FROM articles WHERE title LIKE ? OR headline LIKE ? OR summary LIKE ?")
        .get(likePattern, likePattern, likePattern) as { c: number };
      total = countRow.c;
      articles = db
        .prepare(
          `SELECT id, title, headline, summary, source, source_url, category, district, language,
                  image_url, ai_image_url, ai_image_prompt, ai_video_url, video_status,
                  audio_generated, plays_count, shares_count, saves_count, reactions_count,
                  published_at, created_at, updated_at, translation_provider, retention
           FROM articles
           WHERE title LIKE ? OR headline LIKE ? OR summary LIKE ?
           ORDER BY published_at DESC
           LIMIT ? OFFSET ?`
        )
        .all(likePattern, likePattern, likePattern, limit, offset) as ArticleRow[];
    } else {
      const countRow = db
        .prepare("SELECT COUNT(*) as c FROM articles")
        .get() as { c: number };
      total = countRow.c;
      articles = db
        .prepare(
          `SELECT id, title, headline, summary, source, source_url, category, district, language,
                  image_url, ai_image_url, ai_image_prompt, ai_video_url, video_status,
                  audio_generated, plays_count, shares_count, saves_count, reactions_count,
                  published_at, created_at, updated_at, translation_provider, retention
           FROM articles
           ORDER BY published_at DESC
           LIMIT ? OFFSET ?`
        )
        .all(limit, offset) as ArticleRow[];
    }

    return {
      articles: articles.map((a) => ({
        id: a.id,
        title: a.title,
        headline: a.headline,
        summary: a.summary,
        source: a.source,
        sourceUrl: a.source_url,
        category: a.category,
        district: a.district,
        language: a.language,
        imageUrl: a.image_url,
        aiImageUrl: a.ai_image_url,
        aiImagePrompt: a.ai_image_prompt,
        aiVideoUrl: a.ai_video_url,
        videoStatus: a.video_status,
        audioGenerated: Boolean(a.audio_generated),
        playsCount: a.plays_count,
        sharesCount: a.shares_count,
        savesCount: a.saves_count,
        reactionsCount: a.reactions_count,
        publishedAt: a.published_at,
        createdAt: a.created_at,
        updatedAt: a.updated_at,
        translationProvider: a.translation_provider,
        retention: a.retention,
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }, { articles: [], total: 0, page: 1, limit: 20, totalPages: 0 });
}

function handleImages(db: ReturnType<typeof getDbInstance>, searchParams: URLSearchParams) {
  return safeQuery(() => {
    const filter = searchParams.get("filter") || "all";
    let whereClause = "";
    if (filter === "success") {
      whereClause = "WHERE ai_image_url IS NOT NULL AND ai_image_url != ''";
    } else if (filter === "failed") {
      whereClause = "WHERE (ai_image_url IS NULL OR ai_image_url = '')";
    }

    const articles = db
      .prepare(
        `SELECT id, title, source, category, image_url, ai_image_url, ai_image_prompt,
                ai_video_url, video_status, published_at
         FROM articles
         ${whereClause}
         ORDER BY published_at DESC
         LIMIT 200`
      )
      .all() as {
        id: string;
        title: string;
        source: string;
        category: string;
        image_url: string | null;
        ai_image_url: string | null;
        ai_image_prompt: string | null;
        ai_video_url: string | null;
        video_status: string | null;
        published_at: string;
      }[];

    const totalArticles = (db.prepare("SELECT COUNT(*) as c FROM articles").get() as { c: number }).c;
    const withImage = (db
      .prepare("SELECT COUNT(*) as c FROM articles WHERE ai_image_url IS NOT NULL AND ai_image_url != ''")
      .get() as { c: number }).c;
    const withoutImage = (db
      .prepare("SELECT COUNT(*) as c FROM articles WHERE ai_image_url IS NULL OR ai_image_url = ''")
      .get() as { c: number }).c;

    return {
      articles: articles.map((a) => ({
        id: a.id,
        title: a.title,
        source: a.source,
        category: a.category,
        imageUrl: a.image_url,
        aiImageUrl: a.ai_image_url,
        aiImagePrompt: a.ai_image_prompt,
        aiVideoUrl: a.ai_video_url,
        videoStatus: a.video_status,
        publishedAt: a.published_at,
        status: a.ai_image_url ? "success" : "failed",
      })),
      stats: {
        total: totalArticles,
        withImage,
        withoutImage,
        successRate: totalArticles > 0 ? Math.round((withImage / totalArticles) * 100) : 0,
      },
      filter,
    };
  }, { articles: [], stats: { total: 0, withImage: 0, withoutImage: 0, successRate: 0 }, filter: "all" });
}

function handleTts(db: ReturnType<typeof getDbInstance>) {
  return safeQuery(() => {
    const articles = db
      .prepare(
        `SELECT id, title, headline, source, category, language, audio_generated,
                plays_count, published_at, created_at
         FROM articles
         WHERE audio_generated = 1
         ORDER BY published_at DESC
         LIMIT 200`
      )
      .all() as {
        id: string;
        title: string;
        headline: string;
        source: string;
        category: string;
        language: string;
        audio_generated: number;
        plays_count: number;
        published_at: string;
        created_at: string;
      }[];

    const totalAudio = (db
      .prepare("SELECT COUNT(*) as c FROM articles WHERE audio_generated = 1")
      .get() as { c: number }).c;
    const totalPlays = (db
      .prepare("SELECT COALESCE(SUM(plays_count), 0) as c FROM articles WHERE audio_generated = 1")
      .get() as { c: number }).c;

    return {
      articles: articles.map((a) => ({
        id: a.id,
        title: a.title,
        headline: a.headline,
        source: a.source,
        category: a.category,
        language: a.language,
        audioGenerated: Boolean(a.audio_generated),
        playsCount: a.plays_count,
        publishedAt: a.published_at,
        createdAt: a.created_at,
      })),
      stats: {
        totalAudio,
        totalPlays,
      },
    };
  }, { articles: [], stats: { totalAudio: 0, totalPlays: 0 } });
}

function handleCache() {
  return safeQuery(() => {
    const ttsCacheDir = path.join(
      process.env.VERCEL ? "/tmp" : process.cwd(),
      "data",
      "tts-cache"
    );
    const tts = getDirectorySize(ttsCacheDir);

    const imageCacheDir = path.join(
      process.env.VERCEL ? "/tmp" : process.cwd(),
      "public",
      "generated-images"
    );
    const images = getDirectorySize(imageCacheDir);

    const db = getDbInstance();
    const generatedImagesCount = (db
      .prepare("SELECT COUNT(*) as c FROM generated_images")
      .get() as { c: number }).c;

    return {
      ttsCache: {
        directory: ttsCacheDir,
        fileCount: tts.count,
        totalSizeBytes: tts.size,
        totalSizeMB: Math.round((tts.size / (1024 * 1024)) * 100) / 100,
      },
      imageCache: {
        directory: imageCacheDir,
        fileCount: images.count,
        totalSizeBytes: images.size,
        totalSizeMB: Math.round((images.size / (1024 * 1024)) * 100) / 100,
        dbRecordCount: generatedImagesCount,
      },
    };
  }, {
    ttsCache: { directory: "", fileCount: 0, totalSizeBytes: 0, totalSizeMB: 0 },
    imageCache: { directory: "", fileCount: 0, totalSizeBytes: 0, totalSizeMB: 0, dbRecordCount: 0 },
  });
}

function handleSync(db: ReturnType<typeof getDbInstance>) {
  return safeQuery(() => {
    const logs = db
      .prepare(
        `SELECT id, source_id, source_name, started_at, completed_at, status,
                articles_found, articles_new, articles_duplicate, error
         FROM sync_logs
         ORDER BY started_at DESC
         LIMIT 50`
      )
      .all() as SyncLogRow[];

    return logs.map((l) => ({
      id: l.id,
      sourceId: l.source_id,
      sourceName: l.source_name,
      startedAt: l.started_at,
      completedAt: l.completed_at,
      status: l.status,
      articlesFound: l.articles_found,
      articlesNew: l.articles_new,
      articlesDuplicate: l.articles_duplicate,
      error: l.error,
    }));
  }, []);
}

function handleQueue(db: ReturnType<typeof getDbInstance>) {
  return safeQuery(() => {
    const pendingImages = (db
      .prepare("SELECT COUNT(*) as c FROM articles WHERE ai_image_url IS NULL OR ai_image_url = ''")
      .get() as { c: number }).c;
    const pendingAudio = (db
      .prepare("SELECT COUNT(*) as c FROM articles WHERE audio_generated = 0")
      .get() as { c: number }).c;
    const pendingVideo = (db
      .prepare(
        "SELECT COUNT(*) as c FROM articles WHERE video_status IS NULL OR video_status = 'pending'"
      )
      .get() as { c: number }).c;
    const generatingVideo = (db
      .prepare("SELECT COUNT(*) as c FROM articles WHERE video_status = 'generating'")
      .get() as { c: number }).c;
    const failedVideo = (db
      .prepare("SELECT COUNT(*) as c FROM articles WHERE video_status = 'failed'")
      .get() as { c: number }).c;
    const completedVideo = (db
      .prepare("SELECT COUNT(*) as c FROM articles WHERE video_status = 'completed'")
      .get() as { c: number }).c;

    return {
      pendingImages,
      pendingAudio,
      pendingVideo,
      generatingVideo,
      failedVideo,
      completedVideo,
    };
  }, {
    pendingImages: 0,
    pendingAudio: 0,
    pendingVideo: 0,
    generatingVideo: 0,
    failedVideo: 0,
    completedVideo: 0,
  });
}

function handleErrors(db: ReturnType<typeof getDbInstance>) {
  return safeQuery(() => {
    const errors = db
      .prepare(
        `SELECT id, source_id, source_name, error_type, error_message, occurred_at
         FROM feed_errors
         ORDER BY occurred_at DESC
         LIMIT 100`
      )
      .all() as FeedErrorRow[];

    return errors.map((e) => ({
      id: e.id,
      sourceId: e.source_id,
      sourceName: e.source_name,
      errorType: e.error_type,
      errorMessage: e.error_message,
      occurredAt: e.occurred_at,
    }));
  }, []);
}

function handleHealth(db: ReturnType<typeof getDbInstance>) {
  return safeQuery(() => {
    const lastSync = (db
      .prepare("SELECT MAX(completed_at) as c FROM sync_logs")
      .get() as { c: string | null }).c;
    const recentErrors = (db
      .prepare(
        "SELECT COUNT(*) as c FROM feed_errors WHERE occurred_at > datetime('now', '-1 hour')"
      )
      .get() as { c: number }).c;
    const totalSources = (db
      .prepare("SELECT COUNT(*) as c FROM rss_sources WHERE active = 1")
      .get() as { c: number }).c;
    const failedSources = (db
      .prepare("SELECT COUNT(*) as c FROM rss_sources WHERE error_count > 5")
      .get() as { c: number }).c;
    const totalArticles = (db
      .prepare("SELECT COUNT(*) as c FROM articles")
      .get() as { c: number }).c;
    const articlesWithImages = (db
      .prepare("SELECT COUNT(*) as c FROM articles WHERE ai_image_url IS NOT NULL AND ai_image_url != ''")
      .get() as { c: number }).c;
    const articlesWithAudio = (db
      .prepare("SELECT COUNT(*) as c FROM articles WHERE audio_generated = 1")
      .get() as { c: number }).c;

    const rssScore = totalSources > 0
      ? Math.round(((totalSources - failedSources) / totalSources) * 100)
      : 0;
    const imageScore = totalArticles > 0
      ? Math.round((articlesWithImages / totalArticles) * 100)
      : 0;
    const audioScore = totalArticles > 0
      ? Math.round((articlesWithAudio / totalArticles) * 100)
      : 0;

    let dbScore = 100;
    try {
      const integrity = db.prepare("PRAGMA integrity_check").get() as { integrity_check?: string };
      if (integrity.integrity_check && integrity.integrity_check.toLowerCase() !== "ok") {
        dbScore = 0;
      }
    } catch {
      dbScore = 50;
    }

    const ttsCacheDir = path.join(
      process.env.VERCEL ? "/tmp" : process.cwd(),
      "data",
      "tts-cache"
    );
    const cacheExists = fs.existsSync(ttsCacheDir);
    const cacheScore = cacheExists ? 100 : 0;

    const overall = Math.round((rssScore + imageScore + audioScore + dbScore + cacheScore) / 5);

    function statusFromScore(score: number): string {
      if (score >= 80) return "healthy";
      if (score >= 50) return "degraded";
      return "down";
    }

    return {
      overall: {
        score: overall,
        status: statusFromScore(overall),
      },
      services: {
        rss: {
          score: rssScore,
          status: statusFromScore(rssScore),
          details: { totalSources, failedSources, lastSync, recentErrors },
        },
        images: {
          score: imageScore,
          status: statusFromScore(imageScore),
          details: { totalArticles, withImages: articlesWithImages },
        },
        audio: {
          score: audioScore,
          status: statusFromScore(audioScore),
          details: { totalArticles, withAudio: articlesWithAudio },
        },
        database: {
          score: dbScore,
          status: statusFromScore(dbScore),
          details: { totalArticles, dbSizeBytes: getDbFileSize() },
        },
        cache: {
          score: cacheScore,
          status: statusFromScore(cacheScore),
          details: { ttsCacheExists: cacheExists },
        },
      },
    };
  }, {
    overall: { score: 0, status: "down" },
    services: {
      rss: { score: 0, status: "down", details: { totalSources: 0, failedSources: 0, lastSync: null, recentErrors: 0 } },
      images: { score: 0, status: "down", details: { totalArticles: 0, withImages: 0 } },
      audio: { score: 0, status: "down", details: { totalArticles: 0, withAudio: 0 } },
      database: { score: 0, status: "down", details: { totalArticles: 0, dbSizeBytes: 0 } },
      cache: { score: 0, status: "down", details: { ttsCacheExists: false } },
    },
  });
}

function handleLogs(db: ReturnType<typeof getDbInstance>, searchParams: URLSearchParams) {
  return safeQuery(() => {
    const service = searchParams.get("service") || "";
    const date = searchParams.get("date") || "";

    let syncQuery = "SELECT id, source_id, source_name, started_at, completed_at, status, articles_found, articles_new, articles_duplicate, error FROM sync_logs";
    let errorQuery = "SELECT id, source_id, source_name, error_type, error_message, occurred_at FROM feed_errors";

    const syncParams: string[] = [];
    const errorParams: string[] = [];
    const syncConditions: string[] = [];
    const errorConditions: string[] = [];

    if (service) {
      syncConditions.push("source_name LIKE ?");
      syncParams.push(`%${service}%`);
      errorConditions.push("source_name LIKE ?");
      errorParams.push(`%${service}%`);
    }
    if (date) {
      syncConditions.push("date(started_at) = ?");
      syncParams.push(date);
      errorConditions.push("date(occurred_at) = ?");
      errorParams.push(date);
    }

    if (syncConditions.length > 0) syncQuery += " WHERE " + syncConditions.join(" AND ");
    if (errorConditions.length > 0) errorQuery += " WHERE " + errorConditions.join(" AND ");

    syncQuery += " ORDER BY started_at DESC LIMIT 100";
    errorQuery += " ORDER BY occurred_at DESC LIMIT 100";

    const syncLogs = db.prepare(syncQuery).all(...syncParams) as SyncLogRow[];
    const feedErrors = db.prepare(errorQuery).all(...errorParams) as FeedErrorRow[];

    const combined = [
      ...syncLogs.map((l) => ({
        type: "sync" as const,
        id: l.id,
        sourceName: l.source_name,
        timestamp: l.started_at,
        status: l.status,
        details: `Found: ${l.articles_found}, New: ${l.articles_new}, Dup: ${l.articles_duplicate}`,
        error: l.error,
      })),
      ...feedErrors.map((e) => ({
        type: "error" as const,
        id: e.id,
        sourceName: e.source_name,
        timestamp: e.occurred_at,
        status: "error",
        details: e.error_type,
        error: e.error_message,
      })),
    ].sort((a, b) => (b.timestamp || "").localeCompare(a.timestamp || ""))
      .slice(0, 200);

    return { logs: combined };
  }, { logs: [] });
}

function handleAnalytics(db: ReturnType<typeof getDbInstance>) {
  return safeQuery(() => {
    const categoryDistribution = db
      .prepare(
        `SELECT category, COUNT(*) as count
         FROM articles
         GROUP BY category
         ORDER BY count DESC`
      )
      .all() as { category: string; count: number }[];

    const sourceDistribution = db
      .prepare(
        `SELECT source, COUNT(*) as count
         FROM articles
         GROUP BY source
         ORDER BY count DESC`
      )
      .all() as { source: string; count: number }[];

    const dailyArticleCounts = db
      .prepare(
        `SELECT date(published_at) as date, COUNT(*) as count
         FROM articles
         WHERE published_at >= datetime('now', '-7 days')
         GROUP BY date(published_at)
         ORDER BY date DESC`
      )
      .all() as { date: string; count: number }[];

    const languageDistribution = db
      .prepare(
        `SELECT language, COUNT(*) as count
         FROM articles
         GROUP BY language
         ORDER BY count DESC`
      )
      .all() as { language: string; count: number }[];

    const retentionDistribution = db
      .prepare(
        `SELECT retention, COUNT(*) as count
         FROM articles
         GROUP BY retention
         ORDER BY count DESC`
      )
      .all() as { retention: string; count: number }[];

    return {
      categoryDistribution,
      sourceDistribution,
      dailyArticleCounts,
      languageDistribution,
      retentionDistribution,
    };
  }, {
    categoryDistribution: [],
    sourceDistribution: [],
    dailyArticleCounts: [],
    languageDistribution: [],
    retentionDistribution: [],
  });
}

function handleSettings() {
  return safeQuery(() => {
    return {
      newsRetentionDays: NEWS_RETENTION_DAYS,
      newsPerCategory: NEWS_PER_CATEGORY,
      syncIntervalMinutes: SYNC_INTERVAL_MINUTES,
      videoEnabled: VIDEO_ENABLED,
      videoDurationSeconds: VIDEO_DURATION_SECONDS,
      videoResolution: VIDEO_RESOLUTION,
      videoStyle: VIDEO_STYLE,
      videoStorage: VIDEO_STORAGE,
      videoAutoDeleteDays: VIDEO_AUTO_DELETE_DAYS,
      newsRetentionMs: NEWS_RETENTION_MS,
      syncIntervalMs: SYNC_INTERVAL_MINUTES * 60 * 1000,
      categories: [...TAMIL_NADU_NEWS_CATEGORIES],
      rssSourcesCount: RSS_SOURCES.length,
      activeRssSourcesCount: RSS_SOURCES.filter((s) => s.active).length,
    };
  }, {
    newsRetentionDays: 0,
    newsPerCategory: 0,
    syncIntervalMinutes: 0,
    videoEnabled: false,
    videoDurationSeconds: 0,
    videoResolution: "",
    videoStyle: "",
    videoStorage: "",
    videoAutoDeleteDays: 0,
    newsRetentionMs: 0,
    syncIntervalMs: 0,
    categories: [],
    rssSourcesCount: 0,
    activeRssSourcesCount: 0,
  });
}

function handleUsers(db: ReturnType<typeof getDbInstance>) {
  return safeQuery(() => {
    const users = db.prepare("SELECT id, username, email, profile_image, language, role, blocked, points, level, reading_streak, listening_streak, last_active_at, created_at FROM users ORDER BY created_at DESC").all() as Array<Record<string, unknown>>;
    const totalUsers = users.length;
    const blockedUsers = (db.prepare("SELECT COUNT(*) as c FROM users WHERE blocked = 1").get() as { c: number }).c;
    const adminUsers = (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin'").get() as { c: number }).c;
    return {
      users: users.map((u) => ({
        id: u.id,
        username: u.username,
        email: u.email,
        profileImage: u.profile_image,
        language: u.language,
        role: u.role,
        blocked: u.blocked === 1,
        points: u.points,
        level: u.level,
        readingStreak: u.reading_streak,
        listeningStreak: u.listening_streak,
        lastActiveAt: u.last_active_at,
        createdAt: u.created_at,
      })),
      totalUsers,
      blockedUsers,
      adminUsers,
      activeSessions: 0,
    };
  }, {
    users: [],
    totalUsers: 0,
    blockedUsers: 0,
    adminUsers: 0,
    activeSessions: 0,
  });
}

function handleComments(db: ReturnType<typeof getDbInstance>) {
  return safeQuery(() => {
    const totalComments = (db.prepare("SELECT COUNT(*) as c FROM comments").get() as { c: number }).c;
    const activeComments = (db.prepare("SELECT COUNT(*) as c FROM comments WHERE status = 'active'").get() as { c: number }).c;
    const flaggedComments = (db.prepare("SELECT COUNT(*) as c FROM comments WHERE flagged = 1").get() as { c: number }).c;
    const deletedComments = (db.prepare("SELECT COUNT(*) as c FROM comments WHERE status = 'deleted'").get() as { c: number }).c;
    const comments = db.prepare("SELECT * FROM comments ORDER BY created_at DESC LIMIT 100").all() as Array<Record<string, unknown>>;
    return {
      comments: comments.map((c) => ({
        id: c.id,
        newsId: c.news_id,
        userId: c.user_id,
        username: c.username,
        text: c.text,
        parentId: c.parent_id,
        likes: c.likes,
        status: c.status,
        flagged: c.flagged === 1,
        createdAt: c.created_at,
      })),
      totalComments,
      activeComments,
      flaggedComments,
      deletedComments,
    };
  }, {
    comments: [],
    totalComments: 0,
    activeComments: 0,
    flaggedComments: 0,
    deletedComments: 0,
  });
}

function handleCosts(db: ReturnType<typeof getDbInstance>) {
  return safeQuery(() => {
    const audioCount = (db
      .prepare("SELECT COUNT(*) as c FROM articles WHERE audio_generated = 1")
      .get() as { c: number }).c;
    const imageCount = (db
      .prepare(
        "SELECT COUNT(*) as c FROM articles WHERE ai_image_url IS NOT NULL AND ai_image_url != ''"
      )
      .get() as { c: number }).c;
    const videoCount = (db
      .prepare("SELECT COUNT(*) as c FROM articles WHERE video_status = 'completed'")
      .get() as { c: number }).c;
    const totalArticles = (db
      .prepare("SELECT COUNT(*) as c FROM articles")
      .get() as { c: number }).c;

    const estAudioCostPerUnit = 0.006;
    const estImageCostPerUnit = 0.04;
    const estVideoCostPerUnit = 0.10;

    return {
      usage: {
        audioGenerations: audioCount,
        imageGenerations: imageCount,
        videoGenerations: videoCount,
        totalArticles,
      },
      estimatedCosts: {
        audio: Math.round(audioCount * estAudioCostPerUnit * 100) / 100,
        images: Math.round(imageCount * estImageCostPerUnit * 100) / 100,
        videos: Math.round(videoCount * estVideoCostPerUnit * 100) / 100,
        total:
          Math.round(
            (audioCount * estAudioCostPerUnit +
              imageCount * estImageCostPerUnit +
              videoCount * estVideoCostPerUnit) *
              100
          ) / 100,
      },
      rates: {
        audioPerUnit: estAudioCostPerUnit,
        imagePerUnit: estImageCostPerUnit,
        videoPerUnit: estVideoCostPerUnit,
      },
    };
  }, {
    usage: { audioGenerations: 0, imageGenerations: 0, videoGenerations: 0, totalArticles: 0 },
    estimatedCosts: { audio: 0, images: 0, videos: 0, total: 0 },
    rates: { audioPerUnit: 0, imagePerUnit: 0, videoPerUnit: 0 },
  });
}

function handlePerformance(db: ReturnType<typeof getDbInstance>) {
  return safeQuery(() => {
    const syncTimings = db
      .prepare(
        `SELECT source_name,
                started_at,
                completed_at,
                status,
                articles_found,
                articles_new
         FROM sync_logs
         WHERE completed_at IS NOT NULL
         ORDER BY started_at DESC
         LIMIT 50`
      )
      .all() as {
        source_name: string | null;
        started_at: string;
        completed_at: string | null;
        status: string;
        articles_found: number;
        articles_new: number;
      }[];

    const avgSyncDuration = syncTimings.reduce((sum, log) => {
      if (!log.completed_at) return sum;
      const start = new Date(log.started_at).getTime();
      const end = new Date(log.completed_at).getTime();
      return sum + (end - start);
    }, 0) / (syncTimings.length || 1);

    const avgArticlesPerSync = syncTimings.reduce((sum, log) => sum + log.articles_found, 0) / (syncTimings.length || 1);

    const recentSyncCount = (db
      .prepare(
        "SELECT COUNT(*) as c FROM sync_logs WHERE started_at > datetime('now', '-24 hours')"
      )
      .get() as { c: number }).c;
    const successfulSyncCount = (db
      .prepare(
        "SELECT COUNT(*) as c FROM sync_logs WHERE status = 'completed' AND started_at > datetime('now', '-24 hours')"
      )
      .get() as { c: number }).c;

    return {
      syncTimings: syncTimings.map((s) => ({
        sourceName: s.source_name,
        startedAt: s.started_at,
        completedAt: s.completed_at,
        status: s.status,
        articlesFound: s.articles_found,
        articlesNew: s.articles_new,
      })),
      averages: {
        syncDurationMs: Math.round(avgSyncDuration),
        articlesPerSync: Math.round(avgArticlesPerSync * 10) / 10,
      },
      last24Hours: {
        totalSyncs: recentSyncCount,
        successfulSyncs: successfulSyncCount,
        successRate:
          recentSyncCount > 0
            ? Math.round((successfulSyncCount / recentSyncCount) * 100)
            : 0,
      },
    };
  }, {
    syncTimings: [],
    averages: { syncDurationMs: 0, articlesPerSync: 0 },
    last24Hours: { totalSyncs: 0, successfulSyncs: 0, successRate: 0 },
  });
}

const failedAuthAttempts: Array<{ timestamp: string; ip: string; reason: string }> = [];

function handleSecurity(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip") || "unknown";
  return {
    recentFailedAttempts: failedAuthAttempts.slice(-50),
    totalFailedAttempts: failedAuthAttempts.length,
    sessionCookieName: getSessionCookieName(),
    rateLimitNote: "Rate limiting is handled at the infrastructure level.",
    ip,
  };
}

// ─── Route Handler ───────────────────────────────────────────────────

export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const section = searchParams.get("section") || "dashboard";

  if (!VALID_SECTIONS.has(section)) {
    return NextResponse.json(
      {
        error: `Invalid section: ${section}`,
        validSections: Array.from(VALID_SECTIONS),
      },
      { status: 400 }
    );
  }

  let db: ReturnType<typeof getDbInstance> | null = null;
  try {
    db = getDbInstance();
  } catch (err) {
    console.error("[Admin Data] Failed to open database:", err);
    return NextResponse.json(
      { data: { error: "Database unavailable" }, section },
      { status: 503 }
    );
  }

  try {
    let data: unknown;

    switch (section) {
      case "dashboard":
        data = await handleDashboard(db);
        break;
      case "rss":
        data = handleRss(db);
        break;
      case "news":
        data = handleNews(db, searchParams);
        break;
      case "images":
        data = handleImages(db, searchParams);
        break;
      case "tts":
        data = handleTts(db);
        break;
      case "cache":
        data = handleCache();
        break;
      case "sync":
        data = handleSync(db);
        break;
      case "queue":
        data = handleQueue(db);
        break;
      case "errors":
        data = handleErrors(db);
        break;
      case "users":
        data = handleUsers(db);
        break;
      case "comments":
        data = handleComments(db);
        break;
      case "costs":
        data = handleCosts(db);
        break;
      case "performance":
        data = handlePerformance(db);
        break;
      case "health":
        data = handleHealth(db);
        break;
      case "logs":
        data = handleLogs(db, searchParams);
        break;
      case "settings":
        data = handleSettings();
        break;
      case "analytics":
        data = handleAnalytics(db);
        break;
      case "security":
        data = handleSecurity(request);
        break;
      default:
        data = { error: "Unknown section" };
    }

    return NextResponse.json({ data, section });
  } catch (err) {
    console.error(`[Admin Data] Error handling section "${section}":`, err);
    return NextResponse.json(
      { data: null, section, error: "Internal server error" },
      { status: 500 }
    );
  }
}
