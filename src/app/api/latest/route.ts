import { NextRequest, NextResponse } from "next/server";
import { readFeedRows, toFeedTimestamp } from "@/lib/feed-reader";
import { resolveArticleImage } from "@/lib/article-image";
import { type ArticleDbRow, errorStack, mapArticleRow } from "@/lib/api-utils";
import { languageFromRequest } from "@/lib/api-language";
import { balanceSources } from "@/lib/rss/balancer";
import { MAX_ARTICLES_HOME, NEWS_RETENTION_MS, TAMIL_NADU_NEWS_CATEGORIES } from "@/lib/news-config";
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
    const limit = Math.min(MAX_ARTICLES_HOME, Math.max(1, parseInt(url.searchParams.get("limit") || "10", 10) || 10));
    const since = toFeedTimestamp(url.searchParams.get("since") || "");
    const freshCutoff = new Date(Date.now() - NEWS_RETENTION_MS).toISOString();

    const allowedCategoryPlaceholders = TAMIL_NADU_NEWS_CATEGORIES.map(() => "?").join(", ");
    let where = `retention != 'archived' AND category IN (${allowedCategoryPlaceholders}) AND published_at >= ?`;
    const params: (string | number)[] = [...TAMIL_NADU_NEWS_CATEGORIES, freshCutoff];

    if (since) {
      where += " AND created_at > ?";
      params.push(since);
    }

    params.push(limit);

    const rows = await readFeedRows<ArticleDbRow>(`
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
    `, ...params);

    await ensureTamilRows(rows, language);
    const articles = balanceSources(rows.map((row) => mapArticleRow(row, {
      language,
      resolveImage: (article) => resolveArticleImage({
        imageUrl: article.image_url || "",
        imageSource: article.image_source || "",
        category: article.category || "",
        sceneName: article.ai_image_prompt || "",
      }),
    })).filter((item) => isDisplayableInLanguage(item, language)), { maxConsecutive: 1 });


    return NextResponse.json({ articles, total: articles.length }, { headers: NO_STORE_HEADERS });
  } catch (err: unknown) {
    console.error("[API Latest] Error:", errorStack(err));
    return NextResponse.json({ articles: [], total: 0 }, { headers: NO_STORE_HEADERS });
  }
}
