import { NextRequest, NextResponse } from "next/server";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma";
import { authenticateRequest } from "@/lib/auth/session";
import { jsonError, noStoreHeaders, requireSameOrigin } from "@/lib/auth/http";
import { authenticateDummyRequest, isDummyAuthEnabled } from "@/lib/auth/dummy-session";
import { normalizeArticleId } from "@/lib/auth/validation";
import { ensurePermanentNews } from "@/lib/permanent-news";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    if (isDummyAuthEnabled() || !isPrismaConfigured()) {
      if (isDummyAuthEnabled()) {
        authenticateDummyRequest(request);
        return NextResponse.json({ success: true, readingHistory: [] }, { headers: noStoreHeaders() });
      }
      return NextResponse.json({ success: false, error: "PostgreSQL is not configured" }, { status: 503, headers: noStoreHeaders() });
    }

    const prisma = getPrisma();
    const auth = await authenticateRequest(prisma, request);
    const rows = await prisma.readingHistory.findMany({
      where: { userId: auth.user.id },
      select: { articleId: true, viewedAt: true },
      orderBy: { viewedAt: "desc" },
      take: 200,
    });

    return NextResponse.json({ success: true, readingHistory: rows }, { headers: noStoreHeaders() });
  } catch (error: unknown) {
    return jsonError(error, "Unable to load reading history");
  }
}

export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);
    if (isDummyAuthEnabled() || !isPrismaConfigured()) {
      if (isDummyAuthEnabled()) {
        authenticateDummyRequest(request, { requireCsrf: true });
        const body = await request.json().catch(() => ({})) as { articleId?: unknown };
        if (!normalizeArticleId(body.articleId)) {
          return NextResponse.json({ success: false, error: "articleId is required" }, { status: 400, headers: noStoreHeaders() });
        }
        return NextResponse.json({ success: true }, { headers: noStoreHeaders() });
      }
      return NextResponse.json({ success: false, error: "PostgreSQL is not configured" }, { status: 503, headers: noStoreHeaders() });
    }

    const prisma = getPrisma();
    const auth = await authenticateRequest(prisma, request, { requireCsrf: true });
    const body = await request.json().catch(() => ({})) as { articleId?: unknown };
    const articleId = normalizeArticleId(body.articleId);
    if (!articleId) {
      return NextResponse.json({ success: false, error: "articleId is required" }, { status: 400, headers: noStoreHeaders() });
    }
    const exists = await ensurePermanentNews(prisma, articleId);
    if (!exists) {
      return NextResponse.json({ success: false, error: "Article not found" }, { status: 404, headers: noStoreHeaders() });
    }

    // Re-reading an article moves its existing entry to the top instead of adding a duplicate row.
    const updated = await prisma.readingHistory.updateMany({
      where: { userId: auth.user.id, articleId },
      data: { viewedAt: new Date() },
    });
    if (updated.count === 0) {
      await prisma.readingHistory.create({
        data: { userId: auth.user.id, articleId },
      });
    }

    return NextResponse.json({ success: true }, { headers: noStoreHeaders() });
  } catch (error: unknown) {
    return jsonError(error, "Unable to record reading history");
  }
}
