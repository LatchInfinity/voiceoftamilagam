import type { PrismaClient } from "@prisma/client";
import { getDbInstance } from "@/lib/db";

interface ArticleRow {
  id: string;
  title: string | null;
  headline: string | null;
  summary: string | null;
  content: string | null;
  category: string | null;
  district: string | null;
  language: string | null;
  source: string | null;
  source_url: string | null;
  image_url: string | null;
  ai_image_url: string | null;
  published_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

function safeDate(value: string | null | undefined): Date {
  if (!value) return new Date();
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : new Date();
}

function mapArticle(row: ArticleRow) {
  const title = row.title || row.headline || "Untitled";
  return {
    id: row.id,
    title,
    summary: row.summary || "",
    content: row.content || "",
    category: row.category || "general",
    district: row.district || null,
    language: row.language || "ta",
    source: row.source || "Kural",
    sourceUrl: row.source_url || null,
    imageUrl: row.ai_image_url || row.image_url || null,
    audioUrl: null,
    publishedAt: safeDate(row.published_at),
    createdAt: safeDate(row.created_at),
    updatedAt: safeDate(row.updated_at),
  };
}

export async function ensurePermanentNews(prisma: PrismaClient, articleId: string): Promise<boolean> {
  const db = getDbInstance();
  const row = db.prepare(`
    SELECT id, title, headline, summary, content, category, district, language,
           source, source_url, image_url, ai_image_url, published_at, created_at, updated_at
    FROM articles
    WHERE id = ?
  `).get(articleId) as ArticleRow | undefined;

  if (!row?.id) return false;
  const data = mapArticle(row);

  await prisma.news.upsert({
    where: { id: data.id },
    update: {
      title: data.title,
      summary: data.summary,
      content: data.content,
      category: data.category,
      district: data.district,
      language: data.language,
      source: data.source,
      sourceUrl: data.sourceUrl,
      imageUrl: data.imageUrl,
      audioUrl: data.audioUrl,
      publishedAt: data.publishedAt,
    },
    create: data,
  });

  return true;
}

export async function persistRecentPermanentNews(prisma: PrismaClient, limit = 500): Promise<number> {
  const db = getDbInstance();
  const rows = db.prepare(`
    SELECT id, title, headline, summary, content, category, district, language,
           source, source_url, image_url, ai_image_url, published_at, created_at, updated_at
    FROM articles
    ORDER BY published_at DESC
    LIMIT ?
  `).all(limit) as ArticleRow[];

  let persisted = 0;
  for (const row of rows) {
    const data = mapArticle(row);
    await prisma.news.upsert({
      where: { id: data.id },
      update: {
        title: data.title,
        summary: data.summary,
        content: data.content,
        category: data.category,
        district: data.district,
        language: data.language,
        source: data.source,
        sourceUrl: data.sourceUrl,
        imageUrl: data.imageUrl,
        audioUrl: data.audioUrl,
        publishedAt: data.publishedAt,
      },
      create: data,
    });
    persisted += 1;
  }
  return persisted;
}
