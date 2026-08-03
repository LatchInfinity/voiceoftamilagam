import { NextRequest, NextResponse } from "next/server";
import { getDbInstance } from "@/lib/db";
import { resolveArticleImage } from "@/lib/article-image";
import { type ArticleDbRow, errorStack, localizeStaticNewsItem, mapArticleRow } from "@/lib/api-utils";
import { languageFromRequest } from "@/lib/api-language";
import { balanceSources } from "@/lib/rss/balancer";
import { MAX_ARTICLES_HOME, NEWS_RETENTION_MS, TAMIL_NADU_NEWS_CATEGORIES } from "@/lib/news-config";
import { isDisplayableNewsItem } from "@/lib/news-policy";
import { newsData } from "@/lib/news";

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
    const db = getDbInstance();
    const url = new URL(request.url);
    const language = languageFromRequest(request);
    const limit = Math.min(MAX_ARTICLES_HOME, parseInt(url.searchParams.get("limit") || "10", 10));
    const since = url.searchParams.get("since") || "";
    const freshCutoff = new Date(Date.now() - NEWS_RETENTION_MS).toISOString();

    const allowedCategoryPlaceholders = TAMIL_NADU_NEWS_CATEGORIES.map(() => "?").join(", ");
    let where = `retention != 'archived' AND category IN (${allowedCategoryPlaceholders}) AND published_at >= ?`;
    const params: unknown[] = [...TAMIL_NADU_NEWS_CATEGORIES, freshCutoff];

    if (since) {
      where += " AND created_at > ?";
      params.push(since);
    }

    params.push(limit);

    const rows = db.prepare(`
      SELECT id, title, headline, summary, content,
             english_title, english_headline, english_summary, english_content, translation_provider, translation_updated_at,
             source, source_url, source_logo_url,
             image_url, image_source, ai_image_url, ai_image_prompt, ai_image_generated_at,
             ai_video_url, video_status, video_prompt, video_generated_at, video_duration, video_thumbnail,
             animation_scene, animation_embed_url,
             district, plays_count, shares_count, saves_count, reactions_count,
             category, published_at, language, audio_generated, retention, created_at, updated_at,
             slug, search_keywords, tags
      FROM articles
      WHERE ${where}
      ORDER BY published_at DESC
      LIMIT ?
    `).all(...params) as ArticleDbRow[];

    const articles = balanceSources(rows.map((row) => mapArticleRow(row, {
      language,
      resolveImage: (article) => resolveArticleImage({
        imageUrl: article.image_url || "",
        imageSource: article.image_source || "",
        category: article.category || "",
        sceneName: article.ai_image_prompt || "",
      }),
    })).filter(isDisplayableNewsItem), { maxConsecutive: 1 });

    if (articles.length === 0) {
      const fallbackArticles = newsData.slice(0, limit).map((item) => localizeStaticNewsItem(item, language)).filter(isDisplayableNewsItem);
      return NextResponse.json({
        articles: fallbackArticles,
        total: fallbackArticles.length,
      }, { headers: NO_STORE_HEADERS });
    }

    return NextResponse.json({ articles, total: articles.length }, { headers: NO_STORE_HEADERS });
  } catch (err: unknown) {
    console.error("[API Latest] Error:", errorStack(err));
    return NextResponse.json({ articles: [], total: 0 }, { headers: NO_STORE_HEADERS });
  }
}
