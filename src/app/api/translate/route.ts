import { NextRequest, NextResponse } from "next/server";
import {
  buildEnglishSummary,
  cleanNewsText,
  cleanNewsTitle,
  getArticleHeadlineText,
  isMostlyTamil,
} from "@/lib/news-text";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface TranslateArticleInput {
  id?: string;
  title?: string;
  headline?: string;
  summary?: string;
  tamilSummary?: string;
  content?: string;
}

interface TranslateArticleOutput {
  id: string;
  englishHeadline: string;
  englishSummary: string;
  provider: "google" | "local";
}

interface CommentTranslationOutput {
  text: string;
  provider: "google" | "local";
  translated: boolean;
  error?: string;
}

interface GoogleTranslateResponse {
  data?: {
    translations?: { translatedText?: string }[];
  };
  error?: {
    message?: string;
  };
}

interface TranslationCacheEntry {
  value: string;
  expiresAt: number;
}

type GoogleLanguage = "ta" | "en";

const MAX_ARTICLES = 50;
const MAX_HEADLINE_CHARS = 180;
const MAX_SUMMARY_CHARS = 760;
const MAX_GOOGLE_BATCH_ITEMS = 80;
const MAX_GOOGLE_BATCH_CHARS = 24000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const translationCache = new Map<string, TranslationCacheEntry>();

function getGoogleTranslateApiKey(): string {
  return process.env.GOOGLE_TRANSLATE_API_KEY || process.env.GOOGLE_CLOUD_TRANSLATE_API_KEY || "";
}

function cacheKey(text: string, source: GoogleLanguage, target: GoogleLanguage): string {
  return `${source}:${target}:${text}`;
}

function getCachedTranslation(text: string, source: GoogleLanguage, target: GoogleLanguage): string | null {
  const key = cacheKey(text, source, target);
  const cached = translationCache.get(key);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    translationCache.delete(key);
    return null;
  }
  return cached.value;
}

function setCachedTranslation(text: string, value: string, source: GoogleLanguage, target: GoogleLanguage): void {
  translationCache.set(cacheKey(text, source, target), { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

function buildLocalTranslations(articles: TranslateArticleInput[]): TranslateArticleOutput[] {
  return articles.map((article) => {
    const headline = cleanNewsTitle(article.headline || article.title || "");
    const summary = cleanNewsText(article.tamilSummary || article.summary || article.content || headline, {
      maxLength: MAX_SUMMARY_CHARS,
    });
    const source = {
      ...article,
      headline,
      title: cleanNewsTitle(article.title || headline),
      summary,
      tamilSummary: summary,
      content: article.content || summary,
    };

    return {
      id: article.id || "",
      englishHeadline: getArticleHeadlineText(source, "en", MAX_HEADLINE_CHARS),
      englishSummary: buildEnglishSummary(source),
      provider: "local" as const,
    };
  }).filter((article) => article.id);
}

function normalizeGoogleError(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as GoogleTranslateResponse;
    if (parsed.error?.message) return parsed.error.message;
  } catch {}
  return raw || "Google Translate failed";
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function warnGoogleFallback(context: string, err: unknown): void {
  console.warn(`[TRANSLATE GOOGLE FALLBACK] ${context}: ${errorMessage(err)}`);
}

function buildLocalCommentTranslation(
  commentText: string,
  targetLanguage: GoogleLanguage,
  sourceLanguage: GoogleLanguage,
  error?: string,
): CommentTranslationOutput {
  if (sourceLanguage === targetLanguage) {
    return { text: commentText, provider: "local", translated: true, error };
  }

  if (targetLanguage === "en") {
    const [fallback] = buildLocalTranslations([{ id: "comment", summary: commentText, content: commentText }]);
    const text = fallback?.englishSummary || commentText;
    return {
      text,
      provider: "local",
      translated: text !== commentText,
      error,
    };
  }

  return {
    text: commentText,
    provider: "local",
    translated: false,
    error: error || "Google Translate API key is required for English to Tamil translation",
  };
}

function chunkTextIndexes(indexes: number[], texts: string[]): number[][] {
  const chunks: number[][] = [];
  let current: number[] = [];
  let currentChars = 0;

  for (const index of indexes) {
    const length = texts[index]?.length || 0;
    if (
      current.length > 0 &&
      (current.length >= MAX_GOOGLE_BATCH_ITEMS || currentChars + length > MAX_GOOGLE_BATCH_CHARS)
    ) {
      chunks.push(current);
      current = [];
      currentChars = 0;
    }
    current.push(index);
    currentChars += length;
  }

  if (current.length > 0) chunks.push(current);
  return chunks;
}

async function translateTextsWithGoogle(
  texts: string[],
  apiKey: string,
  source: GoogleLanguage = "ta",
  target: GoogleLanguage = "en",
): Promise<string[]> {
  const results = new Array<string>(texts.length);
  const uncachedIndexes: number[] = [];

  texts.forEach((text, index) => {
    const cached = getCachedTranslation(text, source, target);
    if (cached) {
      results[index] = cached;
    } else {
      uncachedIndexes.push(index);
    }
  });

  for (const chunk of chunkTextIndexes(uncachedIndexes, texts)) {
    const q = chunk.map((index) => texts[index]);
    const response = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        q,
        source,
        target,
        format: "text",
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });

    const raw = await response.text();
    if (!response.ok) {
      throw new Error(normalizeGoogleError(raw));
    }

    const data = JSON.parse(raw) as GoogleTranslateResponse;
    const translations = data.data?.translations || [];
    chunk.forEach((sourceIndex, chunkIndex) => {
      const translated = cleanNewsText(translations[chunkIndex]?.translatedText || texts[sourceIndex], {
        maxLength: Math.max(texts[sourceIndex].length * 2, 240),
      });
      results[sourceIndex] = translated;
      setCachedTranslation(texts[sourceIndex], translated, source, target);
    });
  }

  return results.map((result, index) => result || texts[index]);
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({})) as { articles?: TranslateArticleInput[]; text?: string; targetLanguage?: "ta" | "en" };
    const commentText = cleanNewsText(body.text || "", { maxLength: 1000 });
    if (commentText) {
      const targetLanguage = body.targetLanguage || "en";
      const apiKey = getGoogleTranslateApiKey();
      const sourceLanguage: GoogleLanguage = isMostlyTamil(commentText) ? "ta" : "en";

      if (sourceLanguage === targetLanguage) {
        return NextResponse.json(buildLocalCommentTranslation(commentText, targetLanguage, sourceLanguage));
      }

      if (apiKey) {
        try {
          const translated = await translateTextsWithGoogle([commentText], apiKey, sourceLanguage, targetLanguage);
          return NextResponse.json({
            text: cleanNewsText(translated[0] || commentText, { maxLength: 1000 }),
            provider: "google",
            translated: true,
          });
        } catch (err) {
          warnGoogleFallback("comment", err);
          const fallback = buildLocalCommentTranslation(commentText, targetLanguage, sourceLanguage, errorMessage(err));
          const status = fallback.translated ? 200 : 503;
          return NextResponse.json(fallback, { status });
        }
      }

      const fallback = buildLocalCommentTranslation(commentText, targetLanguage, sourceLanguage);
      const status = fallback.translated ? 200 : 503;
      return NextResponse.json(fallback, { status });
    }

    const articles = Array.isArray(body.articles) ? body.articles.slice(0, MAX_ARTICLES) : [];
    if (articles.length === 0) {
      return NextResponse.json({ articles: [], provider: "google" });
    }

    const apiKey = getGoogleTranslateApiKey();
    if (!apiKey) {
      return NextResponse.json({
        articles: buildLocalTranslations(articles),
        provider: "local",
      });
    }

    const textsToTranslate: string[] = [];
    const slots: { articleIndex: number; field: "englishHeadline" | "englishSummary"; maxLength: number }[] = [];
    const output = articles.map((article) => ({
      id: article.id || "",
      englishHeadline: "",
      englishSummary: "",
      provider: "google" as const,
    }));

    articles.forEach((article, articleIndex) => {
      const headline = cleanNewsTitle(article.headline || article.title || "");
      if (headline) {
        if (isMostlyTamil(headline)) {
          slots.push({ articleIndex, field: "englishHeadline", maxLength: MAX_HEADLINE_CHARS });
          textsToTranslate.push(headline);
        } else {
          output[articleIndex].englishHeadline = headline;
        }
      }

      const summary = cleanNewsText(article.tamilSummary || article.summary || article.content || headline, {
        maxLength: MAX_SUMMARY_CHARS,
      });
      if (summary) {
        if (isMostlyTamil(summary)) {
          slots.push({ articleIndex, field: "englishSummary", maxLength: 520 });
          textsToTranslate.push(summary);
        } else {
          output[articleIndex].englishSummary = summary;
        }
      }
    });

    let translations: string[];
    try {
      translations = textsToTranslate.length > 0
        ? await translateTextsWithGoogle(textsToTranslate, apiKey, "ta", "en")
        : [];
    } catch (err) {
      warnGoogleFallback("articles", err);
      return NextResponse.json({
        articles: buildLocalTranslations(articles),
        provider: "local",
        error: errorMessage(err),
      });
    }

    slots.forEach((slot, index) => {
      const translated = slot.field === "englishHeadline"
        ? cleanNewsTitle(translations[index])
        : cleanNewsText(translations[index], { maxLength: slot.maxLength });
      output[slot.articleIndex][slot.field] = translated;
    });

    return NextResponse.json({
      articles: output.filter((article) => article.id),
      provider: "google",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err), provider: "local" },
      { status: 502 },
    );
  }
}
