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
        return NextResponse.json({ success: true, savedArticles: [] }, { headers: noStoreHeaders() });
      }
      return NextResponse.json({ success: false, error: "PostgreSQL is not configured" }, { status: 503, headers: noStoreHeaders() });
    }
    const prisma = getPrisma();
    const auth = await authenticateRequest(prisma, request);
    const rows = await prisma.savedArticle.findMany({
      where: { userId: auth.user.id },
      select: { articleId: true, savedAt: true },
      orderBy: { savedAt: "desc" },
      take: 500,
    });
    return NextResponse.json({ success: true, savedArticles: rows }, { headers: noStoreHeaders() });
  } catch (error: unknown) {
    return jsonError(error, "Unable to load saved articles");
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

    await prisma.savedArticle.upsert({
      where: { userId_articleId: { userId: auth.user.id, articleId } },
      update: { savedAt: new Date() },
      create: { userId: auth.user.id, articleId },
    });

    return NextResponse.json({ success: true }, { headers: noStoreHeaders() });
  } catch (error: unknown) {
    return jsonError(error, "Unable to save article");
  }
}

export async function DELETE(request: NextRequest) {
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

    await prisma.savedArticle.deleteMany({
      where: { userId: auth.user.id, articleId },
    });

    return NextResponse.json({ success: true }, { headers: noStoreHeaders() });
  } catch (error: unknown) {
    return jsonError(error, "Unable to remove saved article");
  }
}
