import { knownTopicImagePrompt, stableImageSeed } from "@/lib/ai-image-url";
import {
  ensureCachedAiImage,
  isExternalAiImageGenerationDisabled,
  readCachedAiImage,
  readRelatedCachedAiImage,
  aiImageCacheKey,
} from "@/lib/ai-image-cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function clampNumber(value: string | null, fallback: number, min: number, max: number): number {
  if (!value || !value.trim()) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.round(parsed)));
}

const IMMUTABLE_CACHE = "public, max-age=31536000, immutable";
// Stand-in images (another topic's photo, the SVG placeholder) must not be pinned
// to this URL for a year: the real image may be generated later.
const FALLBACK_CACHE = "public, max-age=300";

function imageResponse(buffer: Buffer, cacheStatus: string, key: string, cacheControl = IMMUTABLE_CACHE): Response {
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": cacheControl,
      "X-Image-Cache": cacheStatus,
      "X-Image-Topic": key,
    },
  });
}

function localFallbackImageResponse(key: string, width: number, height: number): Response {
  const seed = stableImageSeed(key);
  const hue = seed % 360;
  const hueTwo = (hue + 34) % 360;
  const hueThree = (hue + 188) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Kural news image">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
<stop offset="0%" stop-color="hsl(${hue}, 42%, 84%)"/>
<stop offset="55%" stop-color="hsl(${hueTwo}, 38%, 79%)"/>
<stop offset="100%" stop-color="hsl(${hueThree}, 34%, 86%)"/>
</linearGradient>
<linearGradient id="paper" x1="0" y1="0" x2="1" y2="0">
<stop offset="0%" stop-color="rgba(255,255,255,0.54)"/>
<stop offset="100%" stop-color="rgba(255,255,255,0.16)"/>
</linearGradient>
</defs>
<rect width="100%" height="100%" fill="url(#bg)"/>
<circle cx="${Math.round(width * 0.16)}" cy="${Math.round(height * 0.18)}" r="${Math.round(width * 0.16)}" fill="rgba(255,255,255,0.26)"/>
<circle cx="${Math.round(width * 0.84)}" cy="${Math.round(height * 0.2)}" r="${Math.round(width * 0.22)}" fill="rgba(255,255,255,0.18)"/>
<path d="M ${Math.round(width * 0.08)} ${Math.round(height * 0.72)} C ${Math.round(width * 0.28)} ${Math.round(height * 0.56)}, ${Math.round(width * 0.5)} ${Math.round(height * 0.88)}, ${Math.round(width * 0.92)} ${Math.round(height * 0.62)}" fill="none" stroke="rgba(255,255,255,0.32)" stroke-width="${Math.max(2, Math.round(width * 0.01))}"/>
<g opacity="0.5" fill="url(#paper)">
<rect x="${Math.round(width * 0.12)}" y="${Math.round(height * 0.64)}" width="${Math.round(width * 0.32)}" height="${Math.round(height * 0.11)}" rx="8"/>
<rect x="${Math.round(width * 0.5)}" y="${Math.round(height * 0.58)}" width="${Math.round(width * 0.36)}" height="${Math.round(height * 0.13)}" rx="8"/>
</g>
</svg>`;

  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": FALLBACK_CACHE,
      "X-Image-Cache": "local-render-fallback",
      "X-Image-Topic": key,
    },
  });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const prompt = (url.searchParams.get("prompt") || "").trim();
  const topicKey = (url.searchParams.get("topic") || "").trim();
  const width = clampNumber(url.searchParams.get("width"), 800, 320, 1280);
  const height = clampNumber(url.searchParams.get("height"), 450, 240, 720);
  const seed = clampNumber(url.searchParams.get("seed"), stableImageSeed(topicKey || prompt), 1, 4294967295);
  const key = aiImageCacheKey({ topicKey, prompt, width, height, seed });

  const cached = await readCachedAiImage(key);
  if (cached) {
    console.log(`[IMAGE GENERATED] route=/api/ai-image cache=hit topic=${key} bytes=${cached.length}`);
    return imageResponse(cached, "hit", key);
  }

  // Generate only for the fixed set of article topics, with a server-built prompt.
  // The client's prompt/seed never reach the provider, so arbitrary requests cannot
  // fill the disk, flood the queue, or overwrite a real topic's cached image.
  const serverPrompt = topicKey ? knownTopicImagePrompt(key) : null;
  if (!serverPrompt) {
    return localFallbackImageResponse(key, width, height);
  }

  const result = await ensureCachedAiImage({ topicKey: key, prompt: serverPrompt, width, height, seed: stableImageSeed(key) });
  if (!result.buffer) {
    const externalGenerationDisabled = isExternalAiImageGenerationDisabled();
    const related = await readRelatedCachedAiImage(result.key);
    if (related) {
      if (!externalGenerationDisabled) {
        console.warn(`[IMAGE FALLBACK] route=/api/ai-image reason=${result.error || "generation_failed"} topic=${result.key} related=${related.key}`);
      }
      return imageResponse(related.buffer, "related-hit", related.key, FALLBACK_CACHE);
    }
    if (externalGenerationDisabled) {
      return localFallbackImageResponse(result.key, width, height);
    }
    return new Response(result.error || "AI image generation failed", { status: 503 });
  }

  return imageResponse(result.buffer, result.generated ? "miss" : "pending-hit", result.key);
}
