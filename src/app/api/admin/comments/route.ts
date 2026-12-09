import { NextRequest, NextResponse } from "next/server";
import { isPrismaConfigured } from "@/lib/prisma";
import { jsonError } from "@/lib/auth/http";
import { moderateComment, moderatedComments } from "@/lib/comment-moderation";
import { getDbInstance } from "@/lib/db";
import { getSessionCookieName, validateSession } from "@/lib/admin-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ApiResponse {
  success: boolean;
  data?: unknown;
  error?: string;
}

function isAuthorized(request: NextRequest): boolean {
  const cookieName = getSessionCookieName();
  const sessionId = request.cookies.get(cookieName)?.value;
  return validateSession(sessionId);
}

interface DbComment {
  id: string;
  news_id: string;
  user_id: string | null;
  username: string;
  avatar: string;
  text: string;
  parent_id: string | null;
  likes: number;
  liked_by: string;
  status: string;
  flagged: number;
  flag_reason: string | null;
  created_at: string;
  updated_at: string;
}

export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ success: false, error: "Unauthorized" } satisfies ApiResponse, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status") || "all";
  const newsId = searchParams.get("newsId");
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
  const limit = Math.max(1, Math.min(parseInt(searchParams.get("limit") || "50", 10) || 50, 200));
  const offset = (page - 1) * limit;

  try {
    if (isPrismaConfigured()) return NextResponse.json({ success: true, data: await moderatedComments(status, newsId, page, limit) });
    const db = getDbInstance();

    let whereClause = "WHERE 1=1";
    const queryParams: unknown[] = [];

    if (status === "flagged") {
      whereClause += " AND flagged = 1";
    } else if (status !== "all") {
      whereClause += " AND status = ?";
      queryParams.push(status);
    }
    if (newsId) {
      whereClause += " AND news_id = ?";
      queryParams.push(newsId);
    }

    const totalRow = db.prepare(`SELECT COUNT(*) as total FROM comments ${whereClause}`).get(...queryParams) as { total: number };
    const total = totalRow.total;

    const comments = db.prepare(`SELECT * FROM comments ${whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .all(...queryParams, limit, offset) as DbComment[];

    const totalComments = (db.prepare("SELECT COUNT(*) as c FROM comments").get() as { c: number }).c;
    const activeComments = (db.prepare("SELECT COUNT(*) as c FROM comments WHERE status = 'active'").get() as { c: number }).c;
    const flaggedComments = (db.prepare("SELECT COUNT(*) as c FROM comments WHERE flagged = 1").get() as { c: number }).c;
    const deletedComments = (db.prepare("SELECT COUNT(*) as c FROM comments WHERE status = 'deleted'").get() as { c: number }).c;

    const safeComments = comments.map((c) => ({
      id: c.id,
      newsId: c.news_id,
      userId: c.user_id,
      username: c.username,
      avatar: c.avatar,
      text: c.text,
      parentId: c.parent_id,
      likes: c.likes,
      likedBy: (() => { try { return JSON.parse(c.liked_by); } catch { return []; } })(),
      status: c.status,
      flagged: c.flagged === 1,
      flagReason: c.flag_reason,
      createdAt: c.created_at,
      updatedAt: c.updated_at,
    }));

    return NextResponse.json({
      success: true,
      data: {
        comments: safeComments,
        total,
        totalComments,
        activeComments,
        flaggedComments,
        deletedComments,
        page,
        limit,
      },
    } satisfies ApiResponse);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Internal server error";
    return NextResponse.json({ success: false, error: message } satisfies ApiResponse, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ success: false, error: "Unauthorized" } satisfies ApiResponse, { status: 401 });
  }

  let body: { action: string; params?: Record<string, unknown> };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON body" } satisfies ApiResponse, { status: 400 });
  }

  const { action, params = {} } = body;
  try {
    if (isPrismaConfigured()) {
      return NextResponse.json({ success: true, data: await moderateComment(action, params) });
    }
    const db = getDbInstance();
    switch (action) {
      case "sync": {
        const comments = (params.comments as Array<Record<string, unknown>>) || [];
        let synced = 0;
        const upsert = db.prepare(`
          INSERT INTO comments (id, news_id, user_id, username, avatar, text, parent_id, likes, liked_by, status, flagged, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            likes = excluded.likes,
            liked_by = excluded.liked_by,
            status = CASE WHEN comments.status = 'deleted' THEN 'deleted' ELSE excluded.status END,
            flagged = CASE WHEN comments.flagged = 1 THEN 1 ELSE excluded.flagged END,
            updated_at = datetime('now')
        `);
        for (const c of comments) {
          upsert.run(
            c.id, c.newsId, c.userId || null, c.username, c.avatar || "",
            c.text, c.parentId || null, c.likes || 0,
            JSON.stringify(c.likedBy || []),
            c.status || "active", c.flagged ? 1 : 0,
            c.createdAt || new Date().toISOString(),
            new Date().toISOString(),
          );
          synced++;
        }
        return NextResponse.json({ success: true, data: { synced } } satisfies ApiResponse);
      }

      case "delete": {
        const commentId = params.commentId as string;
        if (!commentId) {
          return NextResponse.json({ success: false, error: "commentId is required" } satisfies ApiResponse, { status: 400 });
        }
        const existing = db.prepare("SELECT id FROM comments WHERE id = ?").get(commentId);
        if (!existing) {
          return NextResponse.json({ success: false, error: "Comment not found" } satisfies ApiResponse, { status: 404 });
        }
        db.prepare("UPDATE comments SET status = 'deleted', updated_at = datetime('now') WHERE id = ?").run(commentId);
        db.prepare("UPDATE comments SET status = 'deleted', updated_at = datetime('now') WHERE parent_id = ?").run(commentId);
        return NextResponse.json({ success: true, data: { deletedId: commentId } } satisfies ApiResponse);
      }

      case "restore": {
        const commentId = params.commentId as string;
        if (!commentId) {
          return NextResponse.json({ success: false, error: "commentId is required" } satisfies ApiResponse, { status: 400 });
        }
        db.prepare("UPDATE comments SET status = 'active', updated_at = datetime('now') WHERE id = ?").run(commentId);
        return NextResponse.json({ success: true, data: { restoredId: commentId } } satisfies ApiResponse);
      }

      case "flag": {
        const commentId = params.commentId as string;
        const reason = (params.reason as string) || "Flagged by admin";
        if (!commentId) {
          return NextResponse.json({ success: false, error: "commentId is required" } satisfies ApiResponse, { status: 400 });
        }
        db.prepare("UPDATE comments SET flagged = 1, flag_reason = ?, updated_at = datetime('now') WHERE id = ?").run(reason, commentId);
        return NextResponse.json({ success: true, data: { flaggedId: commentId } } satisfies ApiResponse);
      }

      case "unflag": {
        const commentId = params.commentId as string;
        if (!commentId) {
          return NextResponse.json({ success: false, error: "commentId is required" } satisfies ApiResponse, { status: 400 });
        }
        db.prepare("UPDATE comments SET flagged = 0, flag_reason = NULL, updated_at = datetime('now') WHERE id = ?").run(commentId);
        return NextResponse.json({ success: true, data: { unflaggedId: commentId } } satisfies ApiResponse);
      }

      case "delete-by-news": {
        const newsId = params.newsId as string;
        if (!newsId) {
          return NextResponse.json({ success: false, error: "newsId is required" } satisfies ApiResponse, { status: 400 });
        }
        const result = db.prepare("UPDATE comments SET status = 'deleted', updated_at = datetime('now') WHERE news_id = ?").run(newsId);
        return NextResponse.json({ success: true, data: { deletedCount: result.changes } } satisfies ApiResponse);
      }

      case "delete-by-user": {
        const userId = params.userId as string;
        if (!userId) {
          return NextResponse.json({ success: false, error: "userId is required" } satisfies ApiResponse, { status: 400 });
        }
        const result = db.prepare("UPDATE comments SET status = 'deleted', updated_at = datetime('now') WHERE user_id = ?").run(userId);
        return NextResponse.json({ success: true, data: { deletedCount: result.changes } } satisfies ApiResponse);
      }

      case "delete-all-flagged": {
        const result = db.prepare("UPDATE comments SET status = 'deleted', updated_at = datetime('now') WHERE flagged = 1").run();
        return NextResponse.json({ success: true, data: { deletedCount: result.changes } } satisfies ApiResponse);
      }

      default:
        return NextResponse.json({ success: false, error: `Unknown action: ${action}` } satisfies ApiResponse, { status: 400 });
    }
  } catch (err) {
    return jsonError(err, "Unable to moderate comment");
  }
}
