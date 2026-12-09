import { getPrisma } from "./prisma";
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

  if (process.env.VERCEL) {
    const asset = await getPrisma().mediaAsset.findUnique({ where: { key: cacheKey }, select: { metadata: true, size: true } });
    if (!asset?.metadata) return null;
    return { audioPath: cacheKey, metaPath: cacheKey, size: asset.size, meta: JSON.parse(asset.metadata) as CachedAudioMeta };
  }
  const { audioPath, metaPath } = cachePaths(cacheKey);
  try {
    const [stat, metaRaw] = await Promise.all([
      fs.stat(`data/tts-cache/${cacheKey}.audio`),
      fs.readFile(`data/tts-cache/${cacheKey}.json`, "utf8"),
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
  if (process.env.VERCEL && isValidTtsCacheKey(cacheKey)) {
    const asset = await getPrisma().mediaAsset.findUnique({ where: { key: cacheKey } });
    if (!asset?.metadata) return null;
    return { audio: Buffer.from(asset.bytes), info: { audioPath: cacheKey, metaPath: cacheKey, size: asset.size, meta: JSON.parse(asset.metadata) as CachedAudioMeta } };
  }
  const info = await getCachedAudioInfo(cacheKey);
  if (!info) return null;

  try {
    const audio = await fs.readFile(`data/tts-cache/${cacheKey}.audio`);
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

  if (process.env.VERCEL) {
    const data = { bytes: new Uint8Array(audio), contentType, size: audio.length, metadata: JSON.stringify(nextMeta) };
    await getPrisma().mediaAsset.upsert({ where: { key: cacheKey }, create: { key: cacheKey, ...data }, update: data });
    return { audioPath: cacheKey, metaPath: cacheKey, size: audio.length, meta: nextMeta };
  }
  await fs.mkdir(ttsCacheDir(), { recursive: true });
  await Promise.all([
    fs.writeFile(audioPath, audio),
    fs.writeFile(metaPath, JSON.stringify(nextMeta, null, 2), "utf8"),
  ]);

  const info = await getCachedAudioInfo(cacheKey);
  if (!info) {
    throw new Error("Generated audio file was not found after writing cache");
  }

  return info;
}

export async function deleteCachedAudio(cacheKey: string): Promise<void> {
  if (!isValidTtsCacheKey(cacheKey)) return;
  if (process.env.VERCEL) {
    await getPrisma().mediaAsset.deleteMany({ where: { key: cacheKey } });
    return;
  }
  const { audioPath, metaPath } = cachePaths(cacheKey);
  await Promise.allSettled([
    fs.rm(audioPath, { force: true }),
    fs.rm(metaPath, { force: true }),
  ]);
}
