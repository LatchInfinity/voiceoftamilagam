import type { News, PrismaClient, Prisma } from "@prisma/client";
import type { ArticleDbRow } from "./api-utils";
import { getDbInstance } from "./db";

export function permanentArticleRow(news: News): ArticleDbRow {
  const snapshot = news.feedData as Partial<ArticleDbRow> | null;
  return {
    ...snapshot,
    id: news.id, title: news.title, headline: snapshot?.headline || news.title,
    summary: news.summary, content: news.content, category: news.category, district: news.district,
    source: news.source, source_url: news.sourceUrl, source_logo_url: snapshot?.source_logo_url || null, image_url: news.imageUrl,
    ai_image_url: snapshot?.ai_image_url || news.imageUrl, plays_count: news.playsCount, shares_count: news.sharesCount,
    saves_count: news.savesCount, reactions_count: news.reactionsCount, retention: snapshot?.retention || "recent",
    published_at: news.publishedAt.toISOString(),
  };
}

export async function persistNewsRow(prisma: PrismaClient, row: ArticleDbRow) {
  const data = {
    title: row.title, summary: row.summary, content: row.content, category: row.category || "general",
    district: row.district, language: row.language || "ta", source: row.source, sourceUrl: row.source_url || null,
    imageUrl: row.ai_image_url || row.image_url, publishedAt: new Date(row.published_at),
    feedData: { ...row } as Prisma.InputJsonObject,
  };
  await prisma.news.upsert({
    where: process.env.VERCEL && row.source_url ? { sourceUrl: row.source_url } : { id: row.id },
    create: { id: row.id, ...data }, update: data,
  });
}

export async function ensurePermanentNews(prisma: PrismaClient, articleId: string): Promise<boolean> {
  if (await prisma.news.findUnique({ where: { id: articleId }, select: { id: true } })) return true;
  const row = getDbInstance().prepare("SELECT * FROM articles WHERE id = ?").get(articleId) as ArticleDbRow | undefined;
  if (!row) return false;
  await persistNewsRow(prisma, row);
  return true;
}

export async function persistRecentPermanentNews(prisma: PrismaClient, limit = 500): Promise<number> {
  const rows = getDbInstance().prepare("SELECT * FROM articles ORDER BY published_at DESC LIMIT ?").all(limit) as ArticleDbRow[];
  for (const row of rows) await persistNewsRow(prisma, row);
  return rows.length;
}
