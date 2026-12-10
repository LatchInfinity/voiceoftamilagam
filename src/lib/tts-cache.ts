import { getPrisma, isPrismaConfigured } from "./prisma";
import path from "path";
import { promises as fs } from "fs";

export type TtsProvider = "sarvam" | "elevenlabs" | "openai";

export interface CachedAudioMeta {
  provider: TtsProvider;
  contentType: string;
  voiceId?: string;
  voiceName: string;
  createdAt: string;
  newsId?: string;
}

export interface CachedAudioInfo {
  audioPath: string;
  metaPath: string;
  meta: CachedAudioMeta;
  size: number;
}

export const TTS_CACHE_KEY_RE = /^[a-f0-9]{64}$/;
export const TTS_CACHE_ROOT = path.join(/* turbopackIgnore: true */ process.cwd(), "data", "tts-cache");

export function ttsCacheDir(): string {
  return TTS_CACHE_ROOT;
}

// Vercel's deployment folder is read-only, so without a usable database the cache lives in /tmp
// for the life of the instance. Locally it stays in data/tts-cache, as before.
const VERCEL_FILE_CACHE_DIR = "/tmp/kural-data/tts-cache";

function fileCacheFile(cacheKey: string, ext: "audio" | "json"): string {
  return process.env.VERCEL ? path.posix.join(VERCEL_FILE_CACHE_DIR, `${cacheKey}.${ext}`) : `data/tts-cache/${cacheKey}.${ext}`;
}

// The shared Postgres cache (media_assets) is used on Vercel only when DATABASE_URL is set. A
// failing query (database unreachable, migration not applied) falls back to the file cache
// instead of failing the narration request.
function usesDatabaseCache(): boolean {
  return Boolean(process.env.VERCEL) && isPrismaConfigured();
}

function warnDatabaseCache(action: string, err: unknown): void {
  const message = err instanceof Error ? err.message : String(err);
  console.warn(`[TTS CACHE] Database cache ${action} failed, using the file cache:`, message.replace(/\s+/g, " ").slice(0, 300));
}

export function isValidTtsCacheKey(cacheKey: string): boolean {
  return TTS_CACHE_KEY_RE.test(cacheKey);
}

export function cachePaths(cacheKey: string): { audioPath: string; metaPath: string } {
  if (!isValidTtsCacheKey(cacheKey)) {
    throw new Error("Invalid audio cache key");
  }

  return {
    audioPath: path.join(TTS_CACHE_ROOT, `${cacheKey}.audio`),
    metaPath: path.join(TTS_CACHE_ROOT, `${cacheKey}.json`),
  };
}

export function normalizeAudioContentType(value: string | null | undefined): "audio/mpeg" | "audio/wav" | null {
  const contentType = (value || "").split(";")[0].trim().toLowerCase();
  if (contentType === "audio/mpeg" || contentType === "audio/mp3") return "audio/mpeg";
  if (contentType === "audio/wav" || contentType === "audio/x-wav" || contentType === "audio/wave") return "audio/wav";
  return null;
}

export function isSupportedAudioContentType(value: string | null | undefined): boolean {
  return normalizeAudioContentType(value) !== null;
}

function isValidHost(value: string): boolean {
  return /^[a-z0-9.-]+(?::\d+)?$/i.test(value);
}

export function getBaseUrl(req: Request): string {
  const host = req.headers.get("host")?.trim();
  if (!host || !isValidHost(host)) {
    throw new Error("Cannot generate audio URL: missing or invalid host header");
  }

  const protocol = process.env.NODE_ENV === "production" ? "https" : "http";
  return `${protocol}://${host}`;
}

export function buildAudioUrl(request: Request, cacheKey: string): string {
  if (!isValidTtsCacheKey(cacheKey)) {
    throw new Error("Cannot generate audio URL: invalid cache key");
  }

  return `${getBaseUrl(request)}/api/tts/audio/${cacheKey}`;
}

export function validateAudioUrl(audioUrl: string, request: Request, cacheKey: string): void {
  const url = new URL(audioUrl);
  const expectedBaseUrl = getBaseUrl(request);
  const expectedPath = `/api/tts/audio/${cacheKey}`;

  if (url.origin !== expectedBaseUrl || url.pathname !== expectedPath || url.search || url.hash) {
    throw new Error("Cannot return audio URL: generated URL failed validation");
  }
}

export async function getCachedAudioInfo(cacheKey: string): Promise<CachedAudioInfo | null> {
  if (!isValidTtsCacheKey(cacheKey)) return null;

  if (usesDatabaseCache()) {
    try {
      const asset = await getPrisma().mediaAsset.findUnique({ where: { key: cacheKey }, select: { metadata: true, size: true } });
      if (asset?.metadata) {
        return { audioPath: cacheKey, metaPath: cacheKey, size: asset.size, meta: JSON.parse(asset.metadata) as CachedAudioMeta };
      }
    } catch (err) {
      warnDatabaseCache("read", err);
    }
  }
  const { audioPath, metaPath } = cachePaths(cacheKey);
  try {
    const [stat, metaRaw] = await Promise.all([
      fs.stat(fileCacheFile(cacheKey, "audio")),
      fs.readFile(fileCacheFile(cacheKey, "json"), "utf8"),
    ]);
    const meta = JSON.parse(metaRaw) as CachedAudioMeta;
    const contentType = normalizeAudioContentType(meta.contentType);
    if (!stat.isFile() || stat.size <= 0 || !contentType || !meta.provider) return null;

    return {
      audioPath,
      metaPath,
      meta: {
        ...meta,
        contentType,
      },
      size: stat.size,
    };
  } catch {
    return null;
  }
}

export async function readCachedAudio(cacheKey: string): Promise<{ audio: Buffer; info: CachedAudioInfo } | null> {
  if (usesDatabaseCache() && isValidTtsCacheKey(cacheKey)) {
    try {
      const asset = await getPrisma().mediaAsset.findUnique({ where: { key: cacheKey } });
      if (asset?.metadata) {
        return { audio: Buffer.from(asset.bytes), info: { audioPath: cacheKey, metaPath: cacheKey, size: asset.size, meta: JSON.parse(asset.metadata) as CachedAudioMeta } };
      }
    } catch (err) {
      warnDatabaseCache("read", err);
    }
  }
  const info = await getCachedAudioInfo(cacheKey);
  if (!info) return null;

  try {
    const audio = await fs.readFile(fileCacheFile(cacheKey, "audio"));
    if (audio.byteLength <= 0) return null;
    return { audio, info };
  } catch {
    return null;
  }
}

export async function saveCachedAudio(cacheKey: string, audio: Buffer, meta: CachedAudioMeta, newsId?: string): Promise<CachedAudioInfo> {
  const { audioPath, metaPath } = cachePaths(cacheKey);
  const contentType = normalizeAudioContentType(meta.contentType);
  if (!contentType) {
    throw new Error(`Unsupported audio content type: ${meta.contentType || "unknown"}`);
  }
  if (audio.byteLength <= 0) {
    throw new Error("Generated audio file is empty");
  }

  const nextMeta: CachedAudioMeta = {
    ...meta,
    contentType,
    ...(newsId ? { newsId } : {}),
  };

  if (usesDatabaseCache()) {
    try {
      const data = { bytes: new Uint8Array(audio), contentType, size: audio.length, metadata: JSON.stringify(nextMeta) };
      await getPrisma().mediaAsset.upsert({ where: { key: cacheKey }, create: { key: cacheKey, ...data }, update: data });
      return { audioPath: cacheKey, metaPath: cacheKey, size: audio.length, meta: nextMeta };
    } catch (err) {
      warnDatabaseCache("write", err);
    }
  }
  const audioFile = process.env.VERCEL ? fileCacheFile(cacheKey, "audio") : audioPath;
  const metaFile = process.env.VERCEL ? fileCacheFile(cacheKey, "json") : metaPath;
  await fs.mkdir(process.env.VERCEL ? VERCEL_FILE_CACHE_DIR : ttsCacheDir(), { recursive: true });
  await Promise.all([
    fs.writeFile(audioFile, audio),
    fs.writeFile(metaFile, JSON.stringify(nextMeta, null, 2), "utf8"),
  ]);

  const info = await getCachedAudioInfo(cacheKey);
  if (!info) {
    throw new Error("Generated audio file was not found after writing cache");
  }

  return info;
}

export async function deleteCachedAudio(cacheKey: string): Promise<void> {
  if (!isValidTtsCacheKey(cacheKey)) return;
  if (usesDatabaseCache()) {
    try {
      await getPrisma().mediaAsset.deleteMany({ where: { key: cacheKey } });
    } catch (err) {
      warnDatabaseCache("delete", err);
    }
  }
  const { audioPath, metaPath } = cachePaths(cacheKey);
  await Promise.allSettled([
    fs.rm(process.env.VERCEL ? fileCacheFile(cacheKey, "audio") : audioPath, { force: true }),
    fs.rm(process.env.VERCEL ? fileCacheFile(cacheKey, "json") : metaPath, { force: true }),
  ]);
}
