import { NextRequest, NextResponse } from "next/server";
import { readFeedRows, toFeedTimestamp } from "@/lib/feed-reader";
import { NEWS_RETENTION_MS, TAMIL_NADU_NEWS_CATEGORIES } from "@/lib/news-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const since = toFeedTimestamp(url.searchParams.get("since") || "");
  const freshCutoff = new Date(Date.now() - NEWS_RETENTION_MS).toISOString();

  const allowedCategoryPlaceholders = TAMIL_NADU_NEWS_CATEGORIES.map(() => "?").join(", ");
  let where = `retention != 'archived' AND category IN (${allowedCategoryPlaceholders}) AND published_at >= ?`;
  const params: string[] = [...TAMIL_NADU_NEWS_CATEGORIES, freshCutoff];

  if (since) {
    where += " AND created_at > ?";
    params.push(since);
  }

  const [countRow] = await readFeedRows<{ total: number }>(`SELECT COUNT(*) as total FROM articles WHERE ${where}`, ...params);

  return NextResponse.json({
    count: countRow.total,
    timestamp: new Date().toISOString(),
  });
}
