import { NextRequest, NextResponse } from "next/server";
import { readFeedRows } from "@/lib/feed-reader";
import { resolveArticleImage } from "@/lib/article-image";
import { type ArticleDbRow, errorStack, mapArticleRow } from "@/lib/api-utils";
import { languageFromRequest } from "@/lib/api-language";
import { NEWS_RETENTION_MS, TAMIL_NADU_NEWS_CATEGORIES } from "@/lib/news-config";
import { isDisplayableInLanguage } from "@/lib/news-policy";
import { ensureTamilRows } from "@/lib/tamil-on-read";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  "Pragma": "no-cache",
  "Expires": "0",
};

export async function GET(request: NextRequest) {
  try {
    const url = new URL(request.url);
    const language = languageFromRequest(request);
    const q = url.searchParams.get("q") || "";
    const limit = Math.min(50, Math.max(1, parseInt(url.searchParams.get("limit") || "20", 10) || 20));

    if (!q.trim()) {
      return NextResponse.json({ articles: [], query: q }, { headers: NO_STORE_HEADERS });
    }

    const searchTerm = `%${q}%`;
    const freshCutoff = new Date(Date.now() - NEWS_RETENTION_MS).toISOString();
    const allowedCategoryPlaceholders = TAMIL_NADU_NEWS_CATEGORIES.map(() => "?").join(", ");
    const searchWhere = language === "en"
      ? "(english_title LIKE ? OR english_headline LIKE ? OR english_summary LIKE ? OR english_content LIKE ? OR source LIKE ? OR category LIKE ? OR search_keywords LIKE ?)"
      : "(title LIKE ? OR summary LIKE ? OR content LIKE ? OR source LIKE ? OR category LIKE ? OR search_keywords LIKE ?)";
    const searchParams = language === "en"
      ? [searchTerm, searchTerm, searchTerm, searchTerm, searchTerm, searchTerm, searchTerm]
      : [searchTerm, searchTerm, searchTerm, searchTerm, searchTerm, searchTerm];

    const rows = await readFeedRows<ArticleDbRow>(`
      SELECT id, title, headline, summary, content, source, source_url, source_logo_url,
             english_title, english_headline, english_summary, english_content, translation_provider, translation_updated_at,
             image_url, image_source, ai_image_url, ai_image_prompt, ai_image_generated_at,
             ai_video_url, video_status, video_prompt, video_generated_at, video_duration, video_thumbnail,
             animation_scene, animation_embed_url,
             district, plays_count, shares_count, saves_count, reactions_count,
             category, published_at, language, audio_generated, retention, created_at, updated_at,
             slug, search_keywords, tags
      FROM articles
      WHERE retention != 'archived'
        AND category IN (${allowedCategoryPlaceholders})
        AND published_at >= ?
        AND ${searchWhere}
      ORDER BY published_at DESC
      LIMIT ?
    `, ...TAMIL_NADU_NEWS_CATEGORIES, freshCutoff, ...searchParams, limit);

    await ensureTamilRows(rows, language);
    const articles = rows.map((row) => mapArticleRow(row, {
      language,
      resolveImage: (article) => resolveArticleImage({
        imageUrl: article.image_url || "",
        imageSource: article.image_source || "",
        category: article.category || "",
        sceneName: article.ai_image_prompt || "",
      }),
    })).filter((item) => isDisplayableInLanguage(item, language));

    return NextResponse.json({ articles, query: q, total: articles.length }, { headers: NO_STORE_HEADERS });
  } catch (err: unknown) {
    console.error("[API Search] Error:", errorStack(err));
    return NextResponse.json({ articles: [], query: "", total: 0 }, { headers: NO_STORE_HEADERS });
  }
}
