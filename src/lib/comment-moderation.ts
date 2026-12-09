import { getPrisma } from "./prisma";
import { AuthError } from "./auth/session";

export async function moderatedComments(status: string, articleId: string | null, page: number, limit: number) {
  const db = getPrisma().comment;
  const where = {
    ...(status === "flagged" ? { flagged: true } : status !== "all" ? { status } : {}),
    ...(articleId ? { articleId } : {}),
  };
  const [rows, total, totalComments, activeComments, flaggedComments, deletedComments] = await Promise.all([
    db.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "asc" }], skip: (page - 1) * limit, take: limit }),
    db.count({ where }), db.count(), db.count({ where: { status: "active" } }),
    db.count({ where: { flagged: true } }), db.count({ where: { status: "deleted" } }),
  ]);
  return { comments: rows.map((row) => ({ ...row, newsId: row.articleId, likedBy: JSON.parse(row.likedBy) })),
    total, totalComments, activeComments, flaggedComments, deletedComments, page, limit };
}

export async function moderateComment(action: string, params: Record<string, unknown>) {
  const db = getPrisma().comment;
  const id = typeof params.commentId === "string" ? params.commentId : "";
  if (action === "delete-all-flagged" || action === "delete-by-user" || action === "delete-by-news") {
    const key = action === "delete-by-news" ? params.newsId : params.userId;
    if (action !== "delete-all-flagged" && (typeof key !== "string" || !key)) throw new AuthError("Missing identifier", 400);
    const where = action === "delete-all-flagged" ? { flagged: true }
      : action === "delete-by-news" ? { articleId: String(key) } : { userId: String(key) };
    const result = await db.updateMany({ where, data: { status: "deleted" } });
    return { deletedCount: result.count };
  }
  if (!id) throw new AuthError("commentId is required", 400);
  if (action === "delete") {
    const results = await getPrisma().$transaction(async (tx) => {
      const root = await tx.comment.updateMany({ where: { id }, data: { status: "deleted" } });
      if (!root.count) throw new AuthError("Comment not found", 404);
      await tx.comment.updateMany({ where: { parentId: id }, data: { status: "deleted" } });
      return { deletedId: id };
    });
    return results;
  }
  const changes = action === "flag" ? { flagged: true, flagReason: String(params.reason || "Flagged by admin") }
    : action === "unflag" ? { flagged: false, flagReason: null }
    : action === "restore" ? { status: "active" } : null;
  if (!changes) throw new AuthError("Unknown moderation action", 400);
  const result = await db.updateMany({ where: { id }, data: changes });
  if (!result.count) throw new AuthError("Comment not found", 404);
  return { commentId: id };
}
