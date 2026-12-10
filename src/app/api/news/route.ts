import { NextRequest, NextResponse } from "next/server";
import { readFeedRows, toFeedTimestamp } from "@/lib/feed-reader";
import { errorMessage, errorStack, type ArticleDbRow, mapArticleRow } from "@/lib/api-utils";
import { languageFromRequest } from "@/lib/api-language";
import { balanceSources } from "@/lib/rss/balancer";
import { MAX_ARTICLES_HOME, NEWS_PER_CATEGORY, NEWS_RETENTION_MS, TAMIL_NADU_NEWS_CATEGORIES } from "@/lib/news-config";
import { isDisplayableInLanguage, isDisplayableNewsCategory } from "@/lib/news-policy";
import { ensureTamilRows } from "@/lib/tamil-on-read";
import { requestFeedSyncAfterResponse } from "@/lib/rss/request-sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;
// Leaves time for the feed sync that a Vercel request may start after its response (after()).
// The background first sync of a cold Vercel instance can take ~90 s or more (same limit as /api/events).
export const maxDuration = 300;

const SORT_OPTIONS = {
  published_at: "published_at DESC",
  trending: "plays_count + shares_count + saves_count + reactions_count DESC, published_at DESC",
} as const;

const ARTICLE_SELECT_FIELDS = `
  id, title, headline, summary, content,
  english_title, english_headline, english_summary, english_content, translation_provider, translation_updated_at,
  source, source_url, source_logo_url,
  image_url, image_source, ai_image_url, ai_image_prompt, ai_image_generated_at,
  ai_video_url, video_status, video_prompt, video_generated_at, video_duration, video_thumbnail,
  animation_scene, animation_embed_url, district,
  plays_count, shares_count, saves_count, reactions_count,
  category, published_at, language, audio_generated, retention, created_at, updated_at,
  slug, search_keywords, tags
`;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  "Pragma": "no-cache",
  "Expires": "0",
};

function getFallbackPagination(request: NextRequest) {
  const url = new URL(request.url);
  const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10) || 1);
  const requestedLimit = parseInt(url.searchParams.get("limit") || String(MAX_ARTICLES_HOME), 10);
  const limit = Math.min(MAX_ARTICLES_HOME, Math.max(1, requestedLimit || MAX_ARTICLES_HOME));

  return {
    page,
    limit,
    total: 0,
    totalPages: 0,
    hasMore: false,
  };
}

export async function GET(request: NextRequest) {
  // Vercel only: refill an empty or stale feed in the background (no-op on local servers).
  requestFeedSyncAfterResponse();
  try {

  const url = new URL(request.url);
  const language = languageFromRequest(request);
  const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10) || 1);
  const limit = Math.min(MAX_ARTICLES_HOME, Math.max(1, parseInt(url.searchParams.get("limit") || String(MAX_ARTICLES_HOME), 10) || MAX_ARTICLES_HOME));
  const offset = (page - 1) * limit;
  const retention = url.searchParams.get("retention") || "active";
  const category = url.searchParams.get("category") || "";
  const source = url.searchParams.get("source") || "";
  const search = url.searchParams.get("search") || "";
  const since = toFeedTimestamp(url.searchParams.get("since") || "");
  const timeFilter = url.searchParams.get("timeFilter") || "";
  const district = url.searchParams.get("district") || "";
  const sort = url.searchParams.get("sort") || "published_at";
  const freshCutoff = new Date(Date.now() - NEWS_RETENTION_MS).toISOString();
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayCutoff = todayStart.toISOString();

  const allowedCategoryPlaceholders = TAMIL_NADU_NEWS_CATEGORIES.map(() => "?").join(", ");
  let where = `category IN (${allowedCategoryPlaceholders})`;
  const params: (string | number)[] = [...TAMIL_NADU_NEWS_CATEGORIES];

  where += " AND published_at >= ?";
  params.push(freshCutoff);

  if (retention === "active") {
    where += " AND retention != 'archived'";
  } else if (retention !== "all") {
    where += " AND retention = ?";
    params.push(retention);
  }

  if (category) {
    if (!isDisplayableNewsCategory(category)) {
      return NextResponse.json({
        articles: [],
        pagination: {
          page,
          limit,
          total: 0,
          totalPages: 0,
          hasMore: false,
        },
      }, { headers: NO_STORE_HEADERS });
    }
    where += " AND category = ?";
    params.push(category);
  }

  if (source) {
    where += " AND source = ?";
    params.push(source);
  }

  if (search) {
    where += language === "en"
      ? " AND (english_title LIKE ? OR english_headline LIKE ? OR english_summary LIKE ? OR english_content LIKE ? OR search_keywords LIKE ?)"
      : " AND (title LIKE ? OR summary LIKE ? OR content LIKE ? OR search_keywords LIKE ?)";
    const q = `%${search}%`;
    if (language === "en") params.push(q, q, q, q, q);
    else params.push(q, q, q, q);
  }

  if (since) {
    where += " AND created_at > ?";
    params.push(since);
  }

  if (district) {
    where += " AND district = ?";
    params.push(district);
  }

  if (timeFilter) {
    const now = new Date();
    let sinceDate: Date;
    switch (timeFilter) {
      case "last-hour":
        sinceDate = new Date(now.getTime() - 60 * 60 * 1000);
        where += " AND published_at >= ?";
        params.push(sinceDate.toISOString());
        break;
      case "today": {
        const startOfDay = new Date(now);
        startOfDay.setHours(0, 0, 0, 0);
        where += " AND published_at >= ?";
        params.push(startOfDay.toISOString());
        break;
      }
      case "last-3-days":
        sinceDate = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
        where += " AND published_at >= ?";
        params.push(sinceDate.toISOString());
        break;
    }
  }

  const orderBy = sort === "trending" ? SORT_OPTIONS.trending : SORT_OPTIONS.published_at;

  const rankedParams: (string | number)[] = [todayCutoff, ...params, NEWS_PER_CATEGORY];
  const rows = await readFeedRows<ArticleDbRow>(`
    WITH ranked_articles AS (
      SELECT ${ARTICLE_SELECT_FIELDS},
             ROW_NUMBER() OVER (
               PARTITION BY category
               ORDER BY CASE WHEN published_at >= ? THEN 0 ELSE 1 END, ${orderBy}, id ASC
             ) as category_rank
      FROM articles
      WHERE ${where}
    )
    SELECT ${ARTICLE_SELECT_FIELDS}
    FROM ranked_articles
    WHERE category_rank <= ?
    ORDER BY CASE WHEN published_at >= ? THEN 0 ELSE 1 END, ${orderBy}, id ASC
  `, ...rankedParams, todayCutoff);

  await ensureTamilRows(rows, language);
  const mapped = rows.map((row) => mapArticleRow(row, { language })).filter((item) => isDisplayableInLanguage(item, language));
  const balanced = balanceSources(mapped, { maxConsecutive: 1, sortByRecency: sort !== "trending" });
  const total = balanced.length;
  const articles = balanced.slice(offset, offset + limit);

  return NextResponse.json({
    articles,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      hasMore: offset + limit < total,
    },
  }, { headers: NO_STORE_HEADERS });
  } catch (err: unknown) {
    console.error("[API NEWS ERROR]", {
      route: "/api/news",
      url: request.url,
      message: errorMessage(err),
      stack: errorStack(err),
    });
    return NextResponse.json({
      articles: [],
      pagination: getFallbackPagination(request),
    }, { status: 503, headers: NO_STORE_HEADERS });
  }
}
