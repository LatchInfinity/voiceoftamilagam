import { authenticateMedia, consumeMediaQuota } from "@/lib/auth/media-access";
import { jsonError } from "@/lib/auth/http";
import { AuthError } from "@/lib/auth/session";
import { NextRequest, NextResponse } from "next/server";
import {
  buildAudioUrl,
  getCachedAudioInfo,
  saveCachedAudio,
  validateAudioUrl,
  type CachedAudioInfo,
} from "@/lib/tts-cache";
import {
  articleNarrationCacheKey,
  clampElevenLabsSpeed,
  elevenLabsDiagnostics,
  getElevenLabsApiKeys,
  prepareNarrationText,
  sanitizeText,
  synthesizeWithElevenLabs,
  ttsCacheKey,
  type TtsBody,
} from "@/lib/tts-elevenlabs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function headerSafe(value: string): string {
  const safe = value.replace(/[^\x20-\x7E]/g, "").trim();
  return safe || "Generated voice";
}

/**
 * Tells the client to read the story with the browser's own voice (useBrowserNarration), which
 * says so when the browser has no Tamil voice. Used when no ElevenLabs key is configured, when the
 * reader's hourly narration allowance is used up, and when every ElevenLabs attempt failed.
 */
function browserSpeechResponse(
  cacheKey: string,
  startedAt: number,
  reason: "no_elevenlabs_key" | "narration_quota" | "elevenlabs_failed",
  upstream?: { status: number; code: string | null },
): NextResponse {
  console.log("[AUDIO API RESPONSE]", {
    status: "ready",
    cacheKey,
    provider: "browser",
    reason,
    upstream,
    elapsedMs: Date.now() - startedAt,
  });
  // reason (and ElevenLabs' own status/code when it refused) says why no server voice was used, so
  // a missing key on the host can be told apart from ElevenLabs blocking it. Neither holds a secret.
  return NextResponse.json({ status: "ready", provider: "browser", reason, ...(upstream ? { upstream } : {}) });
}

function logAudioFileExists(cacheKey: string, info: CachedAudioInfo): void {
  console.log("[AUDIO FILE EXISTS]", {
    cacheKey,
    exists: true,
    path: info.audioPath,
    bytes: info.size,
    contentType: info.meta.contentType,
  });
}

function readyAudioResponse(
  request: NextRequest,
  cacheKey: string,
  info: CachedAudioInfo,
  cacheStatus: "HIT" | "MISS",
  startedAt: number,
): NextResponse {
  const audioUrl = buildAudioUrl(request, cacheKey);
  validateAudioUrl(audioUrl, request, cacheKey);
  const finishedAt = Date.now();

  logAudioFileExists(cacheKey, info);
  console.log("[AUDIO URL GENERATED]", {
    cacheKey,
    audioUrl,
    environment: process.env.NODE_ENV,
  });
  console.log("[AUDIO URL]", {
    cacheKey,
    url: audioUrl,
    expires: false,
  });
  console.log("[AUDIO API RESPONSE]", {
    status: "ready",
    cacheKey,
    cache: cacheStatus,
    provider: info.meta.provider,
    contentType: info.meta.contentType,
    bytes: info.size,
    startedAt: new Date(startedAt).toISOString(),
    finishedAt: new Date(finishedAt).toISOString(),
    elapsedMs: finishedAt - startedAt,
  });

  return NextResponse.json({
    status: "ready",
    audioUrl,
    cacheKey,
    cache: cacheStatus,
    provider: info.meta.provider,
    contentType: info.meta.contentType,
    bytes: info.size,
    voiceName: info.meta.voiceName,
    voiceId: info.meta.voiceId || null,
  }, {
    headers: {
      "Cache-Control": "no-store",
      "X-Kural-TTS": info.meta.provider,
      "X-Kural-TTS-Cache": cacheStatus,
      ...(info.meta.voiceId ? { "X-Kural-Voice-Id": info.meta.voiceId } : {}),
      "X-Kural-Voice-Name": headerSafe(info.meta.voiceName),
      "X-Kural-Audio-Url": audioUrl,
    },
  });
}

export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  let userId: string;
  try {
    userId = await authenticateMedia(request, "narration");
  } catch (error) {
    return jsonError(error);
  }
  try {
    const body = await request.json().catch(() => ({})) as TtsBody;
    const language = body.language || "ta";
    if (!sanitizeText(body.text || "")) {
      return NextResponse.json({ error: "Text is required" }, { status: 400 });
    }
    const text = prepareNarrationText(body.text || "", language);

    const cacheKey = ttsCacheKey(text, body);
    const newsId = body.newsId || null;
    console.log("[AUDIO START]", {
      cacheKey,
      newsId,
      language,
      gender: body.gender || "female",
      speed: clampElevenLabsSpeed(body.speed),
      forceRegenerate: Boolean(body.forceRegenerate),
      startedAt: new Date(startedAt).toISOString(),
    });

    // forceRegenerate skips the cache hit; the cached file is only overwritten after a successful synthesis.
    if (!body.forceRegenerate) {
      const cached = await getCachedAudioInfo(cacheKey);
      if (cached) {
        return readyAudioResponse(request, cacheKey, cached, "HIT", startedAt);
      }
      // The feed sync records each new story's narration ahead of time, keyed by the story.
      if (newsId) {
        const storyKey = articleNarrationCacheKey(newsId, body);
        const recorded = await getCachedAudioInfo(storyKey);
        if (recorded) {
          return readyAudioResponse(request, storyKey, recorded, "HIT", startedAt);
        }
      }
    }

    const elevenLabsKeys = getElevenLabsApiKeys();
    if (elevenLabsKeys.length === 0) {
      return browserSpeechResponse(cacheKey, startedAt, "no_elevenlabs_key");
    }

    // Only paid generations count against the hourly quota; cache hits and the browser fallback are free.
    try {
      await consumeMediaQuota(userId, "narration", request);
    } catch (error) {
      // Hourly allowance used up: the story is still read, with the browser's voice.
      if (error instanceof AuthError && error.status === 429) {
        return browserSpeechResponse(cacheKey, startedAt, "narration_quota");
      }
      return jsonError(error);
    }

    const result = await synthesizeWithElevenLabs(elevenLabsKeys, body, text, { cacheKey, newsId });
    if (result.ok) {
      const info = await saveCachedAudio(cacheKey, result.audio, {
        provider: "elevenlabs",
        contentType: result.contentType,
        voiceId: result.voiceId,
        voiceName: result.voiceName,
        createdAt: new Date().toISOString(),
      }, body.newsId);
      return readyAudioResponse(request, cacheKey, info, "MISS", startedAt);
    }

    // Every ElevenLabs attempt failed (credits used up, rate limit, key blocked): log why, and let
    // the reader hear the story with the browser's voice instead of getting no audio at all.
    console.error("[TTS FAILURE] ElevenLabs unavailable, using browser speech", {
      cacheKey,
      error: result.message,
      attemptedKeys: elevenLabsKeys.length,
      diagnostics: elevenLabsDiagnostics(),
      httpStatus: result.status,
      code: result.code,
    });
    return browserSpeechResponse(cacheKey, startedAt, "elevenlabs_failed", { status: result.status, code: result.code });
  } catch (err) {
    console.log("[AUDIO API RESPONSE]", {
      status: "error",
      error: err instanceof Error ? err.message : String(err),
      elapsedMs: Date.now() - startedAt,
    });
    // Internal details (database, file system) stay in the server log in production.
    const message = process.env.NODE_ENV === "production"
      ? "Unable to prepare narration"
      : err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
