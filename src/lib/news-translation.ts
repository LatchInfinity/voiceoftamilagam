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
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const translationCache = new Map<string, { value: string; expiresAt: number }>();

function googleTranslateApiKey(): string {
  return process.env.GOOGLE_TRANSLATE_API_KEY || process.env.GOOGLE_CLOUD_TRANSLATE_API_KEY || "";
}

function cacheKey(text: string): string {
  return `ta:en:${text}`;
}

function getCachedTranslation(text: string): string | null {
  const key = cacheKey(text);
  const cached = translationCache.get(key);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    translationCache.delete(key);
    return null;
  }
  return cached.value;
}

function setCachedTranslation(text: string, value: string): void {
  translationCache.set(cacheKey(text), { value, expiresAt: Date.now() + CACHE_TTL_MS });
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

async function translateTextsWithGoogle(texts: string[], apiKey: string): Promise<string[]> {
  const results = new Array<string>(texts.length);
  const uncachedIndexes: number[] = [];
  let uncachedChars = 0;

  texts.forEach((text, index) => {
    const cached = getCachedTranslation(text);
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
        source: "ta",
        target: "en",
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
        maxLength: Math.max(texts[sourceIndex].length * 2, 240),
      });
      results[sourceIndex] = translated;
      setCachedTranslation(texts[sourceIndex], translated);
    });
  }

  return results.map((result, index) => result || texts[index]);
}

export async function translateArticleToEnglish(input: ArticleTranslationInput): Promise<ArticleTranslationResult> {
  const local = localArticleTranslation(input);
  const apiKey = googleTranslateApiKey();
  if (!apiKey) return local;

  const title = cleanNewsTitle(input.headline || input.title);
  const summary = cleanNewsText(input.summary || input.content || title, { maxLength: 760 });
  const content = cleanNewsText(input.content || summary || title, { maxLength: 1600 });
  const sourceTexts = [title, summary, content];

  if (!sourceTexts.some(isMostlyTamil)) return {
    englishTitle: title,
    englishHeadline: title,
    englishSummary: summary,
    englishContent: content,
    provider: "google",
    translatedAt: new Date().toISOString(),
  };

  try {
    const translated = await translateTextsWithGoogle(sourceTexts, apiKey);
    return {
      englishTitle: cleanNewsTitle(translated[0] || local.englishTitle),
      englishHeadline: cleanNewsTitle(translated[0] || local.englishHeadline),
      englishSummary: cleanNewsText(translated[1] || local.englishSummary, { maxLength: 520 }),
      englishContent: cleanNewsText(translated[2] || translated[1] || local.englishContent, { maxLength: 1200 }),
      provider: "google",
      translatedAt: new Date().toISOString(),
    };
  } catch (error) {
    console.warn("[TRANSLATION FALLBACK]", error instanceof Error ? error.message : String(error));
    return local;
  }
}
