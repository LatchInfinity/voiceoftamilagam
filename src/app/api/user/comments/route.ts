import { NextRequest, NextResponse } from "next/server";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma";
import { authenticateRequest } from "@/lib/auth/session";
import { jsonError, noStoreHeaders, requireSameOrigin } from "@/lib/auth/http";
import { authenticateDummyRequest, isDummyAuthEnabled } from "@/lib/auth/dummy-session";
import { normalizeArticleId } from "@/lib/auth/validation";
import { ensurePermanentNews } from "@/lib/permanent-news";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function normalizeCommentId(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, 120) : "";
}

function normalizeCommentText(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, 500) : "";
}

function normalizeLikedBy(value: unknown): string {
  if (!Array.isArray(value)) return "[]";
  return JSON.stringify(value.filter((item) => typeof item === "string").slice(0, 500));
}

export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);
    if (!isPrismaConfigured()) {
      if (isDummyAuthEnabled()) {
        authenticateDummyRequest(request, { requireCsrf: true });
        const body = await request.json().catch(() => ({})) as {
          id?: unknown;
          articleId?: unknown;
          text?: unknown;
        };
        if (!normalizeCommentId(body.id) || !normalizeArticleId(body.articleId) || !normalizeCommentText(body.text)) {
          return NextResponse.json({ success: false, error: "id, articleId, and text are required" }, { status: 400, headers: noStoreHeaders() });
        }
        return NextResponse.json({ success: true }, { headers: noStoreHeaders() });
      }
      return NextResponse.json({ success: false, error: "PostgreSQL is not configured" }, { status: 503, headers: noStoreHeaders() });
    }

    const prisma = getPrisma();
    const auth = await authenticateRequest(prisma, request, { requireCsrf: true });
    const body = await request.json().catch(() => ({})) as {
      id?: unknown;
      articleId?: unknown;
      parentId?: unknown;
      text?: unknown;
      avatar?: unknown;
      likes?: unknown;
      likedBy?: unknown;
      createdAt?: unknown;
    };

    const id = normalizeCommentId(body.id);
    const articleId = normalizeArticleId(body.articleId);
    const parentId = normalizeCommentId(body.parentId) || null;
    const text = normalizeCommentText(body.text);
    const avatar = typeof body.avatar === "string" ? body.avatar.slice(0, 512) : "";
    const likes = typeof body.likes === "number" ? Math.max(0, Math.floor(body.likes)) : 0;
    const createdAt = typeof body.createdAt === "string" ? new Date(body.createdAt) : new Date();

    if (!id || !articleId || !text) {
      return NextResponse.json({ success: false, error: "id, articleId, and text are required" }, { status: 400, headers: noStoreHeaders() });
    }

    const exists = await ensurePermanentNews(prisma, articleId);
    if (!exists) {
      return NextResponse.json({ success: false, error: "Article not found" }, { status: 404, headers: noStoreHeaders() });
    }

    await prisma.comment.upsert({
      where: { id },
      update: {
        text,
        parentId,
        avatar,
        likes,
        likedBy: normalizeLikedBy(body.likedBy),
      },
      create: {
        id,
        userId: auth.user.id,
        articleId,
        parentId,
        username: auth.user.name,
        avatar,
        text,
        likes,
        likedBy: normalizeLikedBy(body.likedBy),
        createdAt: Number.isFinite(createdAt.getTime()) ? createdAt : new Date(),
      },
    });

    return NextResponse.json({ success: true }, { headers: noStoreHeaders() });
  } catch (error: unknown) {
    return jsonError(error, "Unable to save comment");
  }
}
