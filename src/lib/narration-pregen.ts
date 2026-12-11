import { after } from "next/server";
import { type ArticleDbRow, mapArticleRow } from "@/lib/api-utils";
import { getDbInstance } from "@/lib/db";
import { readFeedRows } from "@/lib/feed-reader";
import { NEWS_RETENTION_MS, TAMIL_NADU_NEWS_CATEGORIES } from "@/lib/news-config";
import { getArticleSpeechText, isPredominantlyTamil } from "@/lib/news-text";
import { ensureTamilRows } from "@/lib/tamil-on-read";
import { getCachedAudioInfo, saveCachedAudio } from "@/lib/tts-cache";
import {
  articleNarrationCacheKey,
  getElevenLabsApiKeys,
  prepareNarrationText,
  synthesizeWithElevenLabs,
  type TtsBody,
} from "@/lib/tts-elevenlabs";

/**
 * Records each new story's Tamil narration with ElevenLabs right after a feed sync, so a reader's
 * Listen plays at once instead of waiting for (and paying for) a generation on the click.
 *
 * The voice matches what the player asks for by default (Tamil, female voice, generated at speed
 * 1; the player changes speed locally), and the audio is stored under the story's id
 * (articleNarrationCacheKey), which /api/tts checks before generating. Readers who chose another
 * voice or English still get their narration generated on Listen, as before.
 *
 * Each run looks at the newest stories in the feed and records only those without narration, so
 * stories a run could not reach (time budget, ElevenLabs refused) are picked up by the next sync.
 *
 * Settings: NARRATION_PREGENERATE=false turns this off; NARRATION_PREGENERATE_LIMIT (default 30)
 * is how many of the newest stories each run covers, which caps the ElevenLabs characters spent.
 */

const DEFAULT_STORY_LIMIT = 30;
const MAX_STORY_LIMIT = 200;
// Vercel runs this in after() of the sync's request, inside the route's maxDuration.
const VERCEL_TIME_BUDGET_MS = 60_000;
const LOCAL_TIME_BUDGET_MS = 10 * 60_000;
// ElevenLabs answers these when the key, plan or credits will not allow more audio for now.
const STOP_STATUSES = new Set([401, 402, 403, 429]);
const STOP_CODES = /quota|credit|limit|unusual_activity|payment|subscription/i;

/** The narration the player requests by default; see TTS_GENERATION_SPEED in global-audio-provider. */
const DEFAULT_VOICE: Pick<TtsBody, "language" | "gender" | "speed"> = { language: "ta", gender: "female", speed: 1 };

export interface NarrationPregenSummary {
  reason: string;
  checked: number;
  generated: number;
  alreadyRecorded: number;
  notTamil: number;
  failed: number;
  stoppedBy: "done" | "time_budget" | "elevenlabs_refused" | "disabled" | "no_elevenlabs_key" | "already_running";
  elapsedMs: number;
}

let activeRun: Promise<NarrationPregenSummary> | null = null;

function pregenerationDisabled(): boolean {
  return /^(false|0|off|no)$/i.test((process.env.NARRATION_PREGENERATE || "").trim());
}

function storyLimit(): number {
  const value = Number.parseInt(process.env.NARRATION_PREGENERATE_LIMIT || "", 10);
  if (!Number.isFinite(value) || value < 0) return DEFAULT_STORY_LIMIT;
  return Math.min(value, MAX_STORY_LIMIT);
}

function emptySummary(reason: string, stoppedBy: NarrationPregenSummary["stoppedBy"]): NarrationPregenSummary {
  return { reason, checked: 0, generated: 0, alreadyRecorded: 0, notTamil: 0, failed: 0, stoppedBy, elapsedMs: 0 };
}

async function readNewestStories(limit: number): Promise<ArticleDbRow[]> {
  const freshCutoff = new Date(Date.now() - NEWS_RETENTION_MS).toISOString();
  const categories = TAMIL_NADU_NEWS_CATEGORIES.map(() => "?").join(", ");
  const rows = await readFeedRows<ArticleDbRow>(`
    SELECT id, title, headline, summary, content,
           english_title, english_headline, english_summary, english_content,
           source, source_url, category, district, retention, published_at, created_at,
           search_keywords, tags
    FROM articles
    WHERE retention != 'archived' AND category IN (${categories}) AND published_at >= ?
    ORDER BY published_at DESC
    LIMIT ?
  `, ...TAMIL_NADU_NEWS_CATEGORIES, freshCutoff, limit);
  // English-source stories normally get Tamil at ingest; this is the same safety net the feed uses.
  return ensureTamilRows(rows, "ta");
}

/** The admin's TTS list reads this flag from the local feed; the narration itself is in the TTS cache. */
function markAudioGenerated(articleId: string): void {
  try {
    getDbInstance().prepare("UPDATE articles SET audio_generated = 1 WHERE id = ?").run(articleId);
  } catch {
    // The flag is informational only.
  }
}

async function runPregeneration(reason: string, timeBudgetMs: number, limit: number): Promise<NarrationPregenSummary> {
  const startedAt = Date.now();
  const keys = getElevenLabsApiKeys();
  if (keys.length === 0) return emptySummary(reason, "no_elevenlabs_key");

  const summary = emptySummary(reason, "done");
  if (limit === 0) return summary;

  const rows = await readNewestStories(limit);
  for (const row of rows) {
    if (Date.now() - startedAt > timeBudgetMs) {
      summary.stoppedBy = "time_budget";
      break;
    }
    summary.checked += 1;

    const cacheKey = articleNarrationCacheKey(row.id, DEFAULT_VOICE);
    if (await getCachedAudioInfo(cacheKey)) {
      summary.alreadyRecorded += 1;
      continue;
    }

    const item = mapArticleRow(row, { language: "ta" });
    const speech = getArticleSpeechText(item, "ta").trim();
    // A story still waiting for its Tamil translation would be read in English by a Tamil voice.
    if (!speech || !isPredominantlyTamil(speech)) {
      summary.notTamil += 1;
      continue;
    }

    const text = prepareNarrationText(speech, "ta");
    const result = await synthesizeWithElevenLabs(keys, { ...DEFAULT_VOICE, newsId: row.id }, text, {
      cacheKey,
      newsId: row.id,
      pregenerate: reason,
    });
    if (!result.ok) {
      summary.failed += 1;
      if (STOP_STATUSES.has(result.status) || (result.code && STOP_CODES.test(result.code))) {
        console.warn("[NARRATION PREGEN] ElevenLabs refused, stopping this run", {
          status: result.status,
          code: result.code,
          error: result.message,
        });
        summary.stoppedBy = "elevenlabs_refused";
        break;
      }
      continue;
    }

    try {
      await saveCachedAudio(cacheKey, result.audio, {
        provider: "elevenlabs",
        contentType: result.contentType,
        voiceId: result.voiceId,
        voiceName: result.voiceName,
        createdAt: new Date().toISOString(),
      }, row.id);
      markAudioGenerated(row.id);
      summary.generated += 1;
    } catch (err) {
      summary.failed += 1;
      console.error("[NARRATION PREGEN] Could not save narration", {
        newsId: row.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  summary.elapsedMs = Date.now() - startedAt;
  return summary;
}

/**
 * Records narration for the newest stories that have none yet. One run at a time per server.
 * limit (how many of the newest stories to cover) defaults to NARRATION_PREGENERATE_LIMIT.
 */
export async function pregenerateArticleNarrations(options: { reason: string; timeBudgetMs?: number; limit?: number }): Promise<NarrationPregenSummary> {
  if (pregenerationDisabled()) return emptySummary(options.reason, "disabled");
  if (activeRun) return emptySummary(options.reason, "already_running");

  const timeBudgetMs = options.timeBudgetMs ?? (process.env.VERCEL ? VERCEL_TIME_BUDGET_MS : LOCAL_TIME_BUDGET_MS);
  const limit = Math.min(options.limit ?? storyLimit(), MAX_STORY_LIMIT);
  activeRun = runPregeneration(options.reason, timeBudgetMs, limit)
    .then((summary) => {
      if (summary.checked > 0 || summary.stoppedBy !== "done") console.log("[NARRATION PREGEN]", summary);
      return summary;
    })
    .finally(() => {
      activeRun = null;
    });
  return activeRun;
}

/**
 * Starts pregenerateArticleNarrations without holding up the caller: in the background on a
 * long-running server, and in after() on Vercel, which keeps the function alive for it.
 */
export function scheduleNarrationPregeneration(reason: string): void {
  if (pregenerationDisabled() || getElevenLabsApiKeys().length === 0) return;

  const run = async () => {
    try {
      await pregenerateArticleNarrations({ reason });
    } catch (err) {
      console.error("[NARRATION PREGEN] Run failed", { reason, error: err instanceof Error ? err.message : String(err) });
    }
  };

  if (!process.env.VERCEL) {
    void run();
    return;
  }
  try {
    after(run);
  } catch (err) {
    // after() needs a request scope; the next sync that has one records the narration instead.
    console.warn("[NARRATION PREGEN] Not scheduled outside a request", { reason, error: err instanceof Error ? err.message : String(err) });
  }
}
