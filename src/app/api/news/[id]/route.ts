import { NextRequest, NextResponse } from "next/server";
import { getDbInstance } from "@/lib/db";
import { errorMessage, errorStack, type ArticleDbRow, localizeStaticNewsItem, mapArticleRow } from "@/lib/api-utils";
import { languageFromRequest } from "@/lib/api-language";
import { NEWS_RETENTION_MS, TAMIL_NADU_NEWS_CATEGORIES } from "@/lib/news-config";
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

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
  const { id } = await params;
  const db = getDbInstance();
  const language = languageFromRequest(_request);
  const freshCutoff = new Date(Date.now() - NEWS_RETENTION_MS).toISOString();
  const allowedCategoryPlaceholders = TAMIL_NADU_NEWS_CATEGORIES.map(() => "?").join(", ");

  const row = db.prepare(`
    SELECT id, title, headline, summary, content,
           english_title, english_headline, english_summary, english_content, translation_provider, translation_updated_at,
           source, source_url, source_logo_url,
           image_url, image_source, ai_image_url, ai_image_prompt, ai_image_generated_at,
           ai_video_url, video_status, video_prompt, video_generated_at, video_duration, video_thumbnail,
           animation_scene, animation_embed_url, district,
           plays_count, shares_count, saves_count, reactions_count,
           category, published_at, language, audio_generated, retention, created_at, updated_at,
           slug, search_keywords, tags
    FROM articles WHERE id = ? AND category IN (${allowedCategoryPlaceholders}) AND published_at >= ?
  `).get(id, ...TAMIL_NADU_NEWS_CATEGORIES, freshCutoff) as ArticleDbRow | undefined;

  if (!row) {
    const fallback = newsData.find((item) => item.id === id);
    if (fallback) {
      return NextResponse.json(localizeStaticNewsItem(fallback, language), { headers: NO_STORE_HEADERS });
    }
    return NextResponse.json({ error: "Article not found" }, { status: 404, headers: NO_STORE_HEADERS });
  }

  const mapped = mapArticleRow(row, { language });
  if (!isDisplayableNewsItem(mapped)) {
    const fallback = newsData.find((item) => item.id === id);
    if (fallback) {
      return NextResponse.json(localizeStaticNewsItem(fallback, language), { headers: NO_STORE_HEADERS });
    }
    return NextResponse.json({ error: "Article not found" }, { status: 404, headers: NO_STORE_HEADERS });
  }

  return NextResponse.json(mapped, { headers: NO_STORE_HEADERS });
  } catch (err: unknown) {
    console.error("[API NEWS ERROR]", {
      route: "/api/news/[id]",
      message: errorMessage(err),
      stack: errorStack(err),
    });
    return NextResponse.json(
      { error: "Internal Server Error", message: errorMessage(err) },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
