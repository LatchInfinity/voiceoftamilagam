import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import { getPrisma } from "@/lib/prisma";
import path from "path";
import { getDbInstance } from "@/lib/db";
import { syncAllFeeds, syncSingleSource } from "@/lib/rss/sync";
import { RSS_SOURCES } from "@/lib/rss/sources";
import {
  getSessionCookieName,
  validateSession,
} from "@/lib/admin-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ActionRequest {
  action: string;
  params?: Record<string, unknown>;
}

interface ActionResult {
  success: boolean;
  data?: unknown;
  error?: string;
}

function isAuthorized(request: NextRequest): boolean {
  const cookieName = getSessionCookieName();
  const sessionId = request.cookies.get(cookieName)?.value;
  return validateSession(sessionId);
}

function fail(error: string, status = 400): NextResponse {
  return NextResponse.json({ success: false, error } satisfies ActionResult, { status });
}

function getDbDir(): string {
  return (
    process.env.KURAL_DB_DIR ||
    (process.env.VERCEL
      ? path.join("/tmp", "kural-data")
      : path.join(process.cwd(), "data"))
  );
}

function getCacheDir(subdir: string): string {
  return path.join(
    process.env.VERCEL ? "/tmp" : process.cwd(),
    "data",
    subdir,
  );
}

async function handleToggleFeed(params: Record<string, unknown>): Promise<ActionResult> {
  const feedId = params.feedId as string | undefined;
  const active = params.active as boolean | undefined;
  if (!feedId || typeof active !== "boolean") {
    return { success: false, error: "feedId and active are required" };
  }
  if (process.env.VERCEL && RSS_SOURCES.some((source) => source.id === feedId)) {
    await getPrisma().feedSetting.upsert({ where: { id: feedId }, create: { id: feedId, active }, update: { active } });
    return { success: true, data: { feedId, active } };
  }
  const db = getDbInstance();
  const existing = db.prepare("SELECT id FROM rss_sources WHERE id = ?").get(feedId);
  if (!existing) {
    return { success: false, error: `Feed not found: ${feedId}` };
  }
  db.prepare("UPDATE rss_sources SET active = ? WHERE id = ?").run(active ? 1 : 0, feedId);
  return { success: true, data: { feedId, active } };
}

async function handleManualSync(params: Record<string, unknown>): Promise<ActionResult> {
  const sourceId = params.sourceId as string | undefined;
  if (sourceId) {
    const source = RSS_SOURCES.find((s) => s.id === sourceId);
    if (!source) {
      return { success: false, error: `Source not found: ${sourceId}` };
    }
    const result = await syncSingleSource(source);
    return { success: true, data: result };
  }
  const result = await syncAllFeeds({ reason: "admin-manual" });
  return { success: true, data: result };
}

async function handleDeleteArticle(params: Record<string, unknown>): Promise<ActionResult> {
  const articleId = params.articleId;
  if (typeof articleId !== "string" || !articleId) return { success: false, error: "articleId is required" };
  if (process.env.VERCEL) {
    const db = getPrisma();
    const { count } = await db.news.deleteMany({ where: { id: articleId } });
    return count ? { success: true, data: { deletedId: articleId } } : { success: false, error: "Article not found" };
  }
  const db = getDbInstance();
  const existing = db.prepare("SELECT id FROM articles WHERE id = ?").get(articleId) as { id: string } | undefined;
  if (!existing) {
    return { success: false, error: `Article not found: ${articleId}` };
  }
  db.prepare("DELETE FROM articles WHERE id = ?").run(articleId);
  return { success: true, data: { deletedId: articleId } };
}

async function handleHideArticle(params: Record<string, unknown>): Promise<ActionResult> {
  const articleId = params.articleId;
  if (typeof articleId !== "string" || !articleId) return { success: false, error: "articleId is required" };
  if (process.env.VERCEL) {
    const db = getPrisma();
    const count = await db.$executeRaw`UPDATE news SET feed_data = COALESCE(feed_data, '{}'::jsonb) || '{"retention":"archived"}'::jsonb WHERE id = ${articleId}`;
    return count ? { success: true, data: { hiddenId: articleId } } : { success: false, error: "Article not found" };
  }
  const db = getDbInstance();
  const existing = db.prepare("SELECT id FROM articles WHERE id = ?").get(articleId) as { id: string } | undefined;
  if (!existing) {
    return { success: false, error: `Article not found: ${articleId}` };
  }
  db.prepare("UPDATE articles SET retention = 'archived', updated_at = datetime('now') WHERE id = ?").run(articleId);
  return { success: true, data: { hiddenId: articleId } };
}

async function handleRegenerateImage(params: Record<string, unknown>): Promise<ActionResult> {
  const articleId = params.articleId as string | undefined;
  if (!articleId) {
    return { success: false, error: "articleId is required" };
  }
  const db = getDbInstance();
  const existing = db.prepare("SELECT id FROM articles WHERE id = ?").get(articleId) as { id: string } | undefined;
  if (!existing) {
    return { success: false, error: `Article not found: ${articleId}` };
  }
  db.prepare(
    "UPDATE articles SET ai_image_url = NULL, ai_image_prompt = NULL, ai_image_generated_at = NULL, updated_at = datetime('now') WHERE id = ?"
  ).run(articleId);
  return { success: true, data: { regeneratedImageId: articleId } };
}

async function handleRegenerateAudio(params: Record<string, unknown>): Promise<ActionResult> {
  const articleId = params.articleId as string | undefined;
  if (!articleId) {
    return { success: false, error: "articleId is required" };
  }
  const db = getDbInstance();
  const existing = db.prepare("SELECT id FROM articles WHERE id = ?").get(articleId) as { id: string } | undefined;
  if (!existing) {
    return { success: false, error: `Article not found: ${articleId}` };
  }
  db.prepare("UPDATE articles SET audio_generated = 0, updated_at = datetime('now') WHERE id = ?").run(articleId);
  return { success: true, data: { regeneratedAudioId: articleId } };
}

function removeFilesInDir(dir: string): number {
  let removed = 0;
  try {
    if (!fs.existsSync(dir)) return 0;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        removed += removeFilesInDir(full);
        try { fs.rmdirSync(full); } catch { /* ignore */ }
      } else {
        try {
          fs.rmSync(full);
          removed++;
        } catch { /* ignore */ }
      }
    }
  } catch { /* ignore */ }
  return removed;
}

async function handleClearCache(params: Record<string, unknown>): Promise<ActionResult> {
  const type = (params.type as string) || "all";
  if (type !== "tts" && type !== "images" && type !== "all") {
    return { success: false, error: "type must be 'tts', 'images', or 'all'" };
  }
  let removedFiles = 0;
  if (type === "tts" || type === "all") {
    const ttsDir = getCacheDir("tts-cache");
    removedFiles += removeFilesInDir(ttsDir);
  }
  if (type === "images" || type === "all") {
    const imagesDir = path.join(
      process.env.VERCEL ? "/tmp" : process.cwd(),
      "public",
      "generated-images",
    );
    removedFiles += removeFilesInDir(imagesDir);
  }
  return { success: true, data: { type, removedFiles } };
}

async function handleRepairImages(): Promise<ActionResult> {
  const db = getDbInstance();
  const rows = db.prepare(
    "SELECT id FROM articles WHERE ai_image_url IS NULL OR ai_image_url = '' OR ai_image_url = 'null' OR ai_image_url = 'undefined'"
  ).all() as { id: string }[];
  return { success: true, data: { articleIds: rows.map((r) => r.id), count: rows.length } };
}

async function handleRepairAudio(): Promise<ActionResult> {
  const db = getDbInstance();
  const rows = db.prepare(
    "SELECT id FROM articles WHERE audio_generated = 0"
  ).all() as { id: string }[];
  return { success: true, data: { articleIds: rows.map((r) => r.id), count: rows.length } };
}

async function handleCleanOldNews(params: Record<string, unknown>): Promise<ActionResult> {
  const days = (params.days as number) || 30;
  if (typeof days !== "number" || days < 1) {
    return { success: false, error: "days must be a positive number" };
  }
  const db = getDbInstance();
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const result = db.prepare("DELETE FROM articles WHERE published_at < ?").run(cutoff);
  return { success: true, data: { deletedCount: result.changes, olderThanDays: days } };
}

async function handleBackupDb(): Promise<ActionResult> {
  const dbDir = getDbDir();
  const dbPath = path.join(dbDir, "kural.db");
  if (!fs.existsSync(dbPath)) {
    return { success: false, error: "Database file not found" };
  }
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupDir = path.join(dbDir, "backups");
  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
  const backupPath = path.join(backupDir, `kural-db-${timestamp}.db`);
  // SQLite online backup: includes pages still in the WAL and gives a consistent snapshot.
  await getDbInstance().backup(backupPath);
  const stats = fs.statSync(backupPath);
  return { success: true, data: { backupPath, sizeBytes: stats.size, type: "database" } };
}

async function handleBackupImages(): Promise<ActionResult> {
  const imagesDir = path.join(process.cwd(), "public", "generated-images");
  if (!fs.existsSync(imagesDir)) {
    return { success: true, data: { message: "No images directory found", count: 0, type: "images" } };
  }
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupDir = path.join(getDbDir(), "backups");
  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
  const backupPath = path.join(backupDir, `kural-images-${timestamp}`);
  fs.cpSync(imagesDir, backupPath, { recursive: true });
  const count = fs.readdirSync(backupPath).length;
  return { success: true, data: { backupPath, count, type: "images" } };
}

async function handleBackupAudio(): Promise<ActionResult> {
  const ttsDir = getCacheDir("tts-cache");
  if (!fs.existsSync(ttsDir)) {
    return { success: true, data: { message: "No audio cache found", count: 0, type: "audio" } };
  }
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupDir = path.join(getDbDir(), "backups");
  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
  const backupPath = path.join(backupDir, `kural-audio-${timestamp}`);
  fs.cpSync(ttsDir, backupPath, { recursive: true });
  const count = fs.readdirSync(backupPath).length;
  return { success: true, data: { backupPath, count, type: "audio" } };
}

async function handleTestPrompt(params: Record<string, unknown>): Promise<ActionResult> {
  const prompt = params.prompt as string | undefined;
  if (!prompt) {
    return { success: false, error: "prompt is required" };
  }
  const formatted = `AI Image Generation Prompt:\n${prompt}\n\nThis prompt will be sent to the AI image generation service.`;
  return { success: true, data: { prompt, formatted } };
}

const ACTION_HANDLERS: Record<
  string,
  (params: Record<string, unknown>) => Promise<ActionResult>
> = {
  "toggle-feed": handleToggleFeed,
  "manual-sync": handleManualSync,
  "delete-article": handleDeleteArticle,
  "hide-article": handleHideArticle,
  "regenerate-image": handleRegenerateImage,
  "regenerate-audio": handleRegenerateAudio,
  "clear-cache": handleClearCache,
  "repair-images": handleRepairImages,
  "repair-audio": handleRepairAudio,
  "clean-old-news": handleCleanOldNews,
  "backup-db": handleBackupDb,
  "backup-images": handleBackupImages,
  "backup-audio": handleBackupAudio,
  "test-prompt": handleTestPrompt,
};

export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  let body: ActionRequest;
  try {
    body = await request.json();
  } catch {
    return fail("Invalid JSON body");
  }

  const { action, params = {} } = body;
  if (!action) {
    return fail("action is required");
  }

  const handler = ACTION_HANDLERS[action];
  if (!handler) {
    return fail(`Unknown action: ${action}`, 404);
  }

  try {
    const result = await handler(params);
    if (!result.success) {
      return NextResponse.json(result, { status: 400 });
    }
    return NextResponse.json(result);
  } catch (err) {
    console.error(`[Admin Actions] Error executing action "${action}":`, err);
    const message = err instanceof Error ? err.message : "Internal server error";
    return NextResponse.json({ success: false, error: message } satisfies ActionResult, {
      status: 500,
    });
  }
}
