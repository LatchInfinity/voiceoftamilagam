import { NextRequest, NextResponse } from "next/server";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma";
import { authenticateRequest } from "@/lib/auth/session";
import { jsonError, noStoreHeaders, requireSameOrigin } from "@/lib/auth/http";
import { authenticateDummyRequest, isDummyAuthEnabled } from "@/lib/auth/dummy-session";
import { normalizeArticleId } from "@/lib/auth/validation";
import { ensurePermanentNews } from "@/lib/permanent-news";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function normalizeReaction(value: unknown): "LOVE" | "LIKE" | null {
  if (value === "love" || value === "LOVE") return "LOVE";
  if (value === "like" || value === "LIKE") return "LIKE";
  return null;
}

export async function GET(request: NextRequest) {
  try {
    if (isDummyAuthEnabled() || !isPrismaConfigured()) {
      if (isDummyAuthEnabled()) {
        authenticateDummyRequest(request);
        return NextResponse.json({ success: true, reactions: {} }, { headers: noStoreHeaders() });
      }
      return NextResponse.json({ success: false, error: "PostgreSQL is not configured" }, { status: 503, headers: noStoreHeaders() });
    }

    const prisma = getPrisma();
    const auth = await authenticateRequest(prisma, request);
    const rows = await prisma.reaction.findMany({
      where: { userId: auth.user.id },
      select: { articleId: true, reactionType: true },
      take: 1000,
    });
    return NextResponse.json({
      success: true,
      reactions: rows.reduce<Record<string, "love" | "like">>((acc, row) => {
        acc[row.articleId] = row.reactionType === "LOVE" ? "love" : "like";
        return acc;
      }, {}),
    }, { headers: noStoreHeaders() });
  } catch (error: unknown) {
    return jsonError(error, "Unable to load reactions");
  }
}

export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);
    if (isDummyAuthEnabled() || !isPrismaConfigured()) {
      if (isDummyAuthEnabled()) {
        authenticateDummyRequest(request, { requireCsrf: true });
        const body = await request.json().catch(() => ({})) as { articleId?: unknown; reactionType?: unknown };
        if (!normalizeArticleId(body.articleId) || !normalizeReaction(body.reactionType)) {
          return NextResponse.json({ success: false, error: "articleId and reactionType are required" }, { status: 400, headers: noStoreHeaders() });
        }
        return NextResponse.json({ success: true }, { headers: noStoreHeaders() });
      }
      return NextResponse.json({ success: false, error: "PostgreSQL is not configured" }, { status: 503, headers: noStoreHeaders() });
    }

    const prisma = getPrisma();
    const auth = await authenticateRequest(prisma, request, { requireCsrf: true });
    const body = await request.json().catch(() => ({})) as { articleId?: unknown; reactionType?: unknown };
    const articleId = normalizeArticleId(body.articleId);
    const reactionType = normalizeReaction(body.reactionType);
    if (!articleId || !reactionType) {
      return NextResponse.json({ success: false, error: "articleId and reactionType are required" }, { status: 400, headers: noStoreHeaders() });
    }
    const exists = await ensurePermanentNews(prisma, articleId);
    if (!exists) {
      return NextResponse.json({ success: false, error: "Article not found" }, { status: 404, headers: noStoreHeaders() });
    }

    await prisma.reaction.upsert({
      where: { userId_articleId: { userId: auth.user.id, articleId } },
      update: { reactionType },
      create: { userId: auth.user.id, articleId, reactionType },
    });

    return NextResponse.json({ success: true }, { headers: noStoreHeaders() });
  } catch (error: unknown) {
    return jsonError(error, "Unable to save reaction");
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

    await prisma.reaction.deleteMany({
      where: { userId: auth.user.id, articleId },
    });

    return NextResponse.json({ success: true }, { headers: noStoreHeaders() });
  } catch (error: unknown) {
    return jsonError(error, "Unable to remove reaction");
  }
}
