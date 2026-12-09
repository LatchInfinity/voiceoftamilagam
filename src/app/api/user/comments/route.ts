import { NextRequest, NextResponse } from "next/server";
import type { Comment } from "@/types";
import { getDbInstance } from "@/lib/db";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma";
import { authenticateRequest, AuthError } from "@/lib/auth/session";
import { jsonError, noStoreHeaders, requireSameOrigin } from "@/lib/auth/http";
import { authenticateDummyRequest, isDummyAuthEnabled } from "@/lib/auth/dummy-session";
import { normalizeArticleId } from "@/lib/auth/validation";
import { ensurePermanentNews } from "@/lib/permanent-news";
import { usesSharedFeed } from "@/lib/feed-reader";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface CommentRow {
  id: string;
  username: string;
  avatar: string | null;
  text: string;
  likes: number;
  likedBy: string;
  parentId: string | null;
  createdAt: Date | string;
}

async function readerFor(request: NextRequest, requireCsrf = false) {
  // Demo mode always uses the cookie-only reader, whether or not DATABASE_URL is set.
  if (!isDummyAuthEnabled() && isPrismaConfigured()) {
    const prisma = getPrisma();
    const { user } = await authenticateRequest(prisma, request, { requireCsrf });
    return { user, prisma };
  }
  if (!isDummyAuthEnabled()) throw new AuthError("PostgreSQL is not configured", 503);
  return { user: authenticateDummyRequest(request, { requireCsrf }), prisma: null };
}

export async function GET(request: NextRequest) {
  try {
    const { prisma } = await readerFor(request);
    const articleId = normalizeArticleId(request.nextUrl.searchParams.get("articleId"));
    if (!articleId) throw new AuthError("articleId is required", 400);
    // Vercel demo: the cookie-only demo reader has no shared comment store.
    if (!prisma && usesSharedFeed()) return NextResponse.json({ comments: [] }, { headers: noStoreHeaders() });
    const rows: CommentRow[] = prisma
      ? await prisma.comment.findMany({
          where: { articleId, status: "active" },
          orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: 500,
        })
      : getDbInstance().prepare(`
          SELECT id, username, avatar, text, likes, liked_by AS likedBy, parent_id AS parentId,
                 strftime('%Y-%m-%dT%H:%M:%fZ', created_at) AS createdAt
          FROM comments WHERE news_id = ? AND status = 'active' ORDER BY created_at DESC, id ASC LIMIT 500
        `).all(articleId) as CommentRow[];
    const items = new Map<string, Comment>();
    for (const row of rows) {
      items.set(row.id, {
        id: row.id, newsId: articleId, username: row.username, avatar: row.avatar || "", text: row.text,
        likes: row.likes, likedBy: JSON.parse(row.likedBy || "[]"), timestamp: new Date(row.createdAt).getTime(),
        reactions: [], replies: [],
      });
    }
    const roots: Comment[] = [];
    for (const row of rows.reverse()) {
      const item = items.get(row.id)!;
      if (row.parentId) items.get(row.parentId)?.replies.push(item);
      else roots.push(item);
    }
    return NextResponse.json({ comments: roots }, { headers: noStoreHeaders() });
  } catch (error) {
    return jsonError(error, "Unable to load comments");
  }
}

export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);
    const { user, prisma } = await readerFor(request, true);
    const body = await request.json().catch(() => ({}));
    const id = typeof body.id === "string" ? body.id.trim().slice(0, 120) : "";
    const articleId = normalizeArticleId(body.articleId);
    const parentId = typeof body.parentId === "string" ? body.parentId.trim().slice(0, 120) || null : null;
    const text = typeof body.text === "string" ? body.text.trim().slice(0, 500) : "";
    const avatar = typeof body.avatar === "string" ? body.avatar.slice(0, 512) : "";
    if (!id || !articleId || !text) throw new AuthError("id, articleId, and text are required", 400);
    // Vercel demo: the cookie-only demo reader has no shared comment store; accept without saving.
    if (!prisma && usesSharedFeed()) return NextResponse.json({ success: true, persisted: false }, { headers: noStoreHeaders() });

    if (prisma) {
      if (!await ensurePermanentNews(prisma, articleId)) throw new AuthError("Article not found", 404);
      await prisma.$transaction(async (tx) => {
        if (parentId && !await tx.comment.findFirst({ where: { id: parentId, articleId, status: "active" }, select: { id: true } })) {
          throw new AuthError("Parent comment not found", 404);
        }
        const inserted = await tx.comment.createMany({
          skipDuplicates: true, data: { id, userId: user.id, articleId, parentId, username: user.name, avatar, text },
        });
        if (inserted.count) return;
        const updated = await tx.comment.updateMany({
          where: { id, userId: user.id, articleId, status: "active" }, data: { text, avatar },
        });
        if (!updated.count) throw new AuthError("Comment cannot be edited", 403);
      });
    } else {
      const db = getDbInstance();
      if (!db.prepare("SELECT id FROM articles WHERE id = ?").get(articleId)) throw new AuthError("Article not found", 404);
      if (parentId && !db.prepare("SELECT id FROM comments WHERE id = ? AND news_id = ? AND status = 'active'").get(parentId, articleId)) {
        throw new AuthError("Parent comment not found", 404);
      }
      const result = db.prepare(`
        INSERT INTO comments (id, news_id, user_id, username, avatar, text, parent_id) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET text = excluded.text, avatar = excluded.avatar, updated_at = datetime('now')
        WHERE comments.user_id = excluded.user_id AND comments.news_id = excluded.news_id AND comments.status = 'active'
      `).run(id, articleId, user.id, user.name, avatar, text, parentId);
      if (!result.changes) throw new AuthError("Comment cannot be edited", 403);
    }
    return NextResponse.json({ success: true }, { headers: noStoreHeaders() });
  } catch (error) {
    return jsonError(error, "Unable to save comment");
  }
}
