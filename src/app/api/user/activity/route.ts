import { permanentArticleRow } from "@/lib/permanent-news";
import { mapArticleRow } from "@/lib/api-utils";
import { isDisplayableNewsItem } from "@/lib/news-policy";
import { NextRequest, NextResponse } from "next/server";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma";
import { authenticateRequest } from "@/lib/auth/session";
import { jsonError, noStoreHeaders } from "@/lib/auth/http";
import { authenticateDummyRequest, isDummyAuthEnabled } from "@/lib/auth/dummy-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    if (isDummyAuthEnabled() || !isPrismaConfigured()) {
      if (isDummyAuthEnabled()) {
        authenticateDummyRequest(request);
        return NextResponse.json({
          success: true,
          savedArticles: [],
          readingHistory: [],
          reactions: {},
        }, { headers: noStoreHeaders() });
      }
      return NextResponse.json({ success: false, error: "PostgreSQL is not configured" }, { status: 503, headers: noStoreHeaders() });
    }

    const prisma = getPrisma();
    const auth = await authenticateRequest(prisma, request);
    const [saved, history, reactions] = await Promise.all([
      prisma.savedArticle.findMany({
        where: { userId: auth.user.id },
        select: { articleId: true },
        orderBy: { savedAt: "desc" },
        take: 500,
      }),
      prisma.readingHistory.findMany({
        where: { userId: auth.user.id },
        select: { articleId: true, viewedAt: true },
        orderBy: { viewedAt: "desc" },
        take: 200,
      }),
      prisma.reaction.findMany({
        where: { userId: auth.user.id },
        select: { articleId: true, reactionType: true },
        take: 1000,
      }),
    ]);

    const ids = [...new Set([...saved, ...history].map((entry) => entry.articleId))];
    const rows = await prisma.news.findMany({ where: { id: { in: ids } } });
    const libraryArticles = rows.map(permanentArticleRow)
      .filter((row) => row.retention !== "archived")
      .map((row) => mapArticleRow(row))
      .filter(isDisplayableNewsItem);
    return NextResponse.json({
      success: true,
      libraryArticles,
      savedArticles: saved.map((item) => item.articleId),
      readingHistory: history.map((item) => ({ articleId: item.articleId, viewedAt: item.viewedAt.toISOString() })),
      reactions: reactions.reduce<Record<string, "love" | "like">>((acc, item) => {
        acc[item.articleId] = item.reactionType === "LOVE" ? "love" : "like";
        return acc;
      }, {}),
    }, { headers: noStoreHeaders() });
  } catch (error: unknown) {
    return jsonError(error, "Unable to load user activity");
  }
}
