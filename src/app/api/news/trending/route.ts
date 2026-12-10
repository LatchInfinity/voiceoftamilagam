import { NextRequest, NextResponse } from "next/server";
import { readFeedRows } from "@/lib/feed-reader";
import { errorMessage, errorStack, type ArticleDbRow, mapArticleRow } from "@/lib/api-utils";
import { languageFromRequest } from "@/lib/api-language";
import { NEWS_RETENTION_MS, TAMIL_NADU_NEWS_CATEGORIES } from "@/lib/news-config";
import { isDisplayableInLanguage } from "@/lib/news-policy";
import { ensureTamilRows } from "@/lib/tamil-on-read";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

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

export async function GET(request: NextRequest) {
  try {
  const url = new URL(request.url);
  const language = languageFromRequest(request);
  const requestedLimit = parseInt(url.searchParams.get("limit") || "10", 10);
  const limit = Math.min(20, Math.max(1, requestedLimit || 10));
  const freshCutoff = new Date(Date.now() - NEWS_RETENTION_MS).toISOString();
  const allowedCategoryPlaceholders = TAMIL_NADU_NEWS_CATEGORIES.map(() => "?").join(", ");

  const rows = await readFeedRows<ArticleDbRow>(`
    SELECT ${ARTICLE_SELECT_FIELDS}
    FROM articles
    WHERE retention != 'archived' AND category IN (${allowedCategoryPlaceholders}) AND published_at >= ?
    ORDER BY (plays_count + shares_count + saves_count + reactions_count) DESC, published_at DESC
    LIMIT ?
  `, ...TAMIL_NADU_NEWS_CATEGORIES, freshCutoff, limit);

  await ensureTamilRows(rows, language);
  const mapped = rows.map((row) => ({ ...mapArticleRow(row, { language }), trending: true })).filter((item) => isDisplayableInLanguage(item, language));

  return NextResponse.json(
    { articles: mapped },
    { headers: NO_STORE_HEADERS },
  );
  } catch (err: unknown) {
    console.error("[API NEWS ERROR]", {
      route: "/api/news/trending",
      url: request.url,
      message: errorMessage(err),
      stack: errorStack(err),
    });
    return NextResponse.json({ articles: [] }, { headers: NO_STORE_HEADERS });
  }
}
