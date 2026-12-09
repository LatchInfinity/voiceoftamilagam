import {
  buildEnglishSummary,
  cleanNewsText,
  cleanNewsTitle,
  getArticleHeadlineText,
  isMostlyTamil,
} from "@/lib/news-text";

export interface ArticleTranslationInput {
  title: string;
  headline?: string;
  summary?: string;
  content?: string;
  category?: string;
}

export interface ArticleTranslationResult {
  englishTitle: string;
  englishHeadline: string;
  englishSummary: string;
  englishContent: string;
  provider: "google" | "local";
  translatedAt: string;
}

interface GoogleTranslateResponse {
  data?: {
    translations?: { translatedText?: string }[];
  };
  error?: {
    message?: string;
  };
}

const MAX_GOOGLE_BATCH_CHARS = 24000;
const TRANSLATED_BODY_CHARS = 700;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const translationCache = new Map<string, { value: string; expiresAt: number }>();

function googleTranslateApiKey(): string {
  return process.env.GOOGLE_TRANSLATE_API_KEY || process.env.GOOGLE_CLOUD_TRANSLATE_API_KEY || "";
}

/** Without a key, English text for Tamil stories is only a generic placeholder. */
export function hasMachineTranslation(): boolean {
  return Boolean(googleTranslateApiKey());
}

function cacheKey(text: string, pair = "ta:en"): string {
  return `${pair}:${text}`;
}

function getCachedTranslation(text: string, pair?: string): string | null {
  const key = cacheKey(text, pair);
  const cached = translationCache.get(key);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    translationCache.delete(key);
    return null;
  }
  return cached.value;
}

function setCachedTranslation(text: string, value: string, pair?: string): void {
  translationCache.set(cacheKey(text, pair), { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

function normalizeGoogleError(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as GoogleTranslateResponse;
    if (parsed.error?.message) return parsed.error.message;
  } catch {}
  return raw || "Google Translate failed";
}

function localArticleTranslation(input: ArticleTranslationInput): ArticleTranslationResult {
  const headline = cleanNewsTitle(input.headline || input.title);
  const summary = cleanNewsText(input.summary || input.content || headline, { maxLength: 520 });
  const content = cleanNewsText(input.content || summary || headline, { maxLength: 1200 });
  const source = {
    title: cleanNewsTitle(input.title || headline),
    headline,
    summary,
    tamilSummary: summary,
    content,
    category: input.category,
  };
  const englishHeadline = getArticleHeadlineText(source, "en", 180);
  const englishSummary = buildEnglishSummary(source);
  const englishContent = cleanNewsText(buildEnglishSummary({ ...source, summary: content, content }), { maxLength: 1200 });

  return {
    englishTitle: englishHeadline,
    englishHeadline,
    englishSummary,
    englishContent: englishContent || englishSummary,
    provider: "local",
    translatedAt: new Date().toISOString(),
  };
}

async function translateTextsWithGoogle(
  texts: string[],
  apiKey: string,
  source: "ta" | "en" = "ta",
  target: "ta" | "en" = "en",
): Promise<string[]> {
  const pair = `${source}:${target}`;
  const results = new Array<string>(texts.length);
  const uncachedIndexes: number[] = [];
  let uncachedChars = 0;

  texts.forEach((text, index) => {
    const cached = getCachedTranslation(text, pair);
    if (cached) {
      results[index] = cached;
    } else if (uncachedChars + text.length <= MAX_GOOGLE_BATCH_CHARS) {
      uncachedIndexes.push(index);
      uncachedChars += text.length;
    } else {
      results[index] = text;
    }
  });

  if (uncachedIndexes.length > 0) {
    const response = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        q: uncachedIndexes.map((index) => texts[index]),
        source,
        target,
        format: "text",
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });

    const raw = await response.text();
    if (!response.ok) throw new Error(normalizeGoogleError(raw));

    const data = JSON.parse(raw) as GoogleTranslateResponse;
    const translations = data.data?.translations || [];
    uncachedIndexes.forEach((sourceIndex, chunkIndex) => {
      const translated = cleanNewsText(translations[chunkIndex]?.translatedText || texts[sourceIndex], {
        // Tamil script needs far more characters than the English it translates.
        maxLength: Math.max(texts[sourceIndex].length * (target === "ta" ? 3 : 2), 240),
      });
      results[sourceIndex] = translated;
      setCachedTranslation(texts[sourceIndex], translated, pair);
    });
  }

  return results.map((result, index) => result || texts[index]);
}

export async function translateArticleToEnglish(input: ArticleTranslationInput): Promise<ArticleTranslationResult> {
  const local = localArticleTranslation(input);
  const apiKey = googleTranslateApiKey();
  if (!apiKey) return local;

  const title = cleanNewsTitle(input.headline || input.title);
  // The summary is normally the opening of the content, so translate one passage and use it for both.
  // ~700 characters covers the English summary and a 30 second narration while keeping the billed
  // characters per article low (Google charges per character sent).
  const longer = (input.content || "").length >= (input.summary || "").length ? input.content : input.summary;
  const body = cleanNewsText(longer || title, { maxLength: TRANSLATED_BODY_CHARS });
  const sourceTexts = [title, body];

  if (!sourceTexts.some(isMostlyTamil)) return {
    englishTitle: title,
    englishHeadline: title,
    englishSummary: cleanNewsText(body, { maxLength: 520 }),
    englishContent: cleanNewsText(input.content || body, { maxLength: 5000 }),
    provider: "google",
    translatedAt: new Date().toISOString(),
  };

  try {
    const translated = await translateTextsWithGoogle(sourceTexts, apiKey);
    if (isMostlyTamil(translated[0] || "") && isMostlyTamil(translated[1] || "")) throw new Error("Translation returned Tamil text");
    return {
      englishTitle: cleanNewsTitle(translated[0] || local.englishTitle),
      englishHeadline: cleanNewsTitle(translated[0] || local.englishHeadline),
      englishSummary: cleanNewsText(translated[1] || local.englishSummary, { maxLength: 520 }),
      englishContent: cleanNewsText(translated[1] || local.englishContent, { maxLength: 1200 }),
      provider: "google",
      translatedAt: new Date().toISOString(),
    };
  } catch (error) {
    console.warn("[TRANSLATION FALLBACK]", error instanceof Error ? error.message : String(error));
    return local;
  }
}

export interface TamilArticleText {
  title: string;
  summary: string;
  content: string;
}

/**
 * Tamil text for a story published in English (The Hindu, DT Next, The Commune…),
 * so readers who chose Tamil see and hear it in Tamil. Like the English direction,
 * only the headline and the opening ~700 characters are sent: enough for the card
 * summary and the 30 second narration, and it keeps the billed characters low.
 * Returns null when there is no key, the story is already Tamil, or translation fails.
 */
export async function translateArticleToTamil(input: { title: string; summary?: string; content?: string }): Promise<TamilArticleText | null> {
  const apiKey = googleTranslateApiKey();
  if (!apiKey) return null;

  const title = cleanNewsTitle(input.title);
  const longer = (input.content || "").length >= (input.summary || "").length ? input.content : input.summary;
  const body = cleanNewsText(longer || title, { maxLength: TRANSLATED_BODY_CHARS });
  // Decide by the headline: an English story often quotes a Tamil name in its body, and
  // isMostlyTamil() is true for any Tamil letter, so checking the body would skip it.
  if (!title || isMostlyTamil(title)) return null;

  try {
    const [tamilTitle, tamilBody] = await translateTextsWithGoogle([title, body], apiKey, "en", "ta");
    if (!isMostlyTamil(tamilTitle || "")) throw new Error("Translation returned no Tamil text");
    // Hashtag-only video posts translate to no Tamil body: use the Tamil headline instead.
    const text = isMostlyTamil(tamilBody || "") ? tamilBody : tamilTitle;
    return {
      title: cleanNewsTitle(tamilTitle),
      summary: cleanNewsText(text, { maxLength: 520 }),
      content: cleanNewsText(text, { maxLength: 5000 }),
    };
  } catch (error) {
    console.warn("[TAMIL TRANSLATION SKIPPED]", error instanceof Error ? error.message : String(error));
    return null;
  }
}
