"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { NewsItem, TimeFilter as TimeFilterType } from "@/types";
import {
  buildEnglishSummary,
  buildNewsContent,
  buildNewsSummary,
  cleanNewsTitle,
  cleanNewsText,
  isMostlyTamil,
} from "@/lib/news-text";
import type { LanguageCode } from "@/lib/i18n";
import { MAX_ARTICLES_HOME, NEWS_PER_CATEGORY, NEWS_RETENTION_MS, SYNC_INTERVAL_MS } from "@/lib/news-config";
import { isDisplayableNewsCategory, isDisplayableNewsItem } from "@/lib/news-policy";
import { illustrationUrl, resolveNewsIllustrationKey } from "@/lib/news-illustration";

export type PulseTab = "breaking" | "last-hour" | "today" | "last-3-days";

let feedRequest: { controller: AbortController; promise: Promise<void> } | null = null;
let liveUpdateCleanup: (() => void) | null = null;
let feedLoadedThisVisit = false;
const INITIAL_FEED_RETRY_MS = 3000;

function clearFeedRequest(controller: AbortController) {
  if (feedRequest?.controller === controller) feedRequest = null;
}

interface ApiNewsArticle {
  id: string;
  title: string;
  headline?: string;
  englishTitle?: string;
  englishHeadline?: string;
  summary?: string;
  tamilSummary?: string;
  englishSummary?: string;
  englishContent?: string;
  content?: string;
  source: string;
  sourceUrl?: string;
  sourceLogoUrl?: string;
  imageUrl?: string;
  aiImageUrl?: string;
  aiVideoUrl?: string;
  videoStatus?: NewsItem["videoStatus"];
  videoPrompt?: string;
  videoGeneratedAt?: string;
  videoDuration?: number;
  videoThumbnail?: string;
  district?: string;
  playsCount?: number;
  sharesCount?: number;
  savesCount?: number;
  reactionsCount?: number;
  category: NewsItem["category"];
  publishedAt: string;
  publishedHour?: number;
  audioDuration?: string;
  isBreaking?: boolean;
  trending?: boolean;
  retention?: NewsItem["retention"];
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error || "Unable to refresh news");
}

interface NewsState {
  articles: NewsItem[];
  loading: boolean;
  lastUpdated: number | null;
  hasNewArticles: boolean;
  newArticlesCount: number;
  pendingNewArticles: NewsItem[];
  error: string | null;
  sseConnected: boolean;
  pulseTab: PulseTab;
  categoryFilter: string;
  timeFilter: TimeFilterType;
  setPulseTab: (tab: PulseTab) => void;
  setCategoryFilter: (cat: string) => void;
  setTimeFilter: (f: TimeFilterType) => void;

  initialize: () => void;
  refresh: (language?: LanguageCode) => Promise<void>;
  acceptNewArticles: () => void;
  fetchFromApi: (language?: LanguageCode) => Promise<void>;
  getPulseArticles: (tab: PulseTab) => NewsItem[];
  getArticlesByCategory: (category: string) => NewsItem[];
  getFilteredArticles: () => NewsItem[];
  destroy: () => void;
}

function comparableNewsText(value: string): string {
  return cleanNewsText(value, { maxLength: 280 })
    .toLowerCase()
    .replace(/[^a-z0-9\u0B80-\u0BFF\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenSimilarity(a: string, b: string): number {
  const left = new Set(a.split(" ").filter((token) => token.length > 2));
  const right = new Set(b.split(" ").filter((token) => token.length > 2));
  // Too few tokens to judge: a one-word title would otherwise "match" any headline containing it.
  if (Math.min(left.size, right.size) < 3) return 0;
  let overlap = 0;
  for (const token of left) {
    if (right.has(token)) overlap++;
  }
  return overlap / Math.min(left.size, right.size);
}

function isFreshArticle(item: NewsItem): boolean {
  const published = new Date(item.publishedAt).getTime();
  if (Number.isNaN(published)) return false;
  return Date.now() - published <= NEWS_RETENTION_MS;
}

function isSameNews(candidate: NewsItem, existing: NewsItem): boolean {
  const candidateTitle = comparableNewsText(candidate.headline || candidate.title);
  const existingTitle = comparableNewsText(existing.headline || existing.title);
  if (candidateTitle && existingTitle) {
    if (candidateTitle === existingTitle) return true;
    // Containment only counts for real headlines on whole words, so one-word video titles
    // like "Salem" or "Khan" are not swallowed by unrelated stories that mention them.
    const [shorter, longer] = candidateTitle.length <= existingTitle.length
      ? [candidateTitle, existingTitle]
      : [existingTitle, candidateTitle];
    if (shorter.split(" ").length >= 4 && ` ${longer} `.includes(` ${shorter} `)) return true;
    if (tokenSimilarity(candidateTitle, existingTitle) >= 0.72) return true;
  }

  const candidateBody = comparableNewsText(`${candidate.summary} ${candidate.tamilSummary} ${candidate.content}`);
  const existingBody = comparableNewsText(`${existing.summary} ${existing.tamilSummary} ${existing.content}`);
  return tokenSimilarity(candidateBody, existingBody) >= 0.82;
}

function deduplicateById(items: NewsItem[]): NewsItem[] {
  const seen = new Map<string, NewsItem>();
  for (const item of items) {
    if (!isDisplayableNewsItem(item)) continue;
    if (!isFreshArticle(item)) continue;
    if (seen.has(item.id)) continue;
    if (Array.from(seen.values()).some((existing) => isSameNews(item, existing))) continue;
    seen.set(item.id, item);
  }
  const categoryCounts = new Map<string, number>();
  return Array.from(seen.values()).filter((item) => {
    const category = item.category || "unknown";
    const count = categoryCounts.get(category) || 0;
    if (count >= NEWS_PER_CATEGORY) return false;
    categoryCounts.set(category, count + 1);
    return true;
  });
}

function resolveDisplayArticles(items: NewsItem[] | undefined): NewsItem[] {
  const normalized = (Array.isArray(items) ? items : []).filter(isFreshArticle).map((item) => {
    const { publishedAt } = item;
    const retention = item.retention || (item.isBreaking ? "breaking" : "latest");
    const headline = cleanNewsTitle(item.headline || item.title);
    const content = buildNewsContent(item.summary || item.tamilSummary, item.content, headline);
    const summary = buildNewsSummary(item.summary || item.tamilSummary, content, headline);
    const topicImage = {
      url: illustrationUrl(resolveNewsIllustrationKey({
        headline,
        title: item.title,
        englishHeadline: item.englishHeadline,
        summary,
        englishSummary: item.englishSummary,
        content,
        category: item.category,
        isBreaking: item.isBreaking || retention === "breaking",
      })),
    };

    return {
      ...item,
      title: cleanNewsTitle(item.title || headline),
      headline,
      englishHeadline: cleanNewsTitle(item.englishHeadline || ""),
      summary,
      tamilSummary: summary,
      englishSummary: buildEnglishSummary({ ...item, headline, summary, content }),
      content,
      publishedAt,
      publishedHour: new Date(publishedAt).getHours(),
      imageUrl: topicImage.url,
      aiImageUrl: topicImage.url,
      videoThumbnail: topicImage.url,
      retention,
      isBreaking: item.isBreaking || retention === "breaking",
      trending: item.trending || retention === "breaking",
    };
  });
  return deduplicateById(normalized);
}

function mapDbArticle(a: ApiNewsArticle): NewsItem {
  const headline = cleanNewsTitle(a.headline || a.title);
  const content = buildNewsContent(a.summary || a.tamilSummary, a.content || "", headline);
  const summary = buildNewsSummary(a.summary || a.tamilSummary, content, headline);
  const apiEnglishSummary = cleanNewsText(a.englishSummary || "", { maxLength: 520 });
  const englishSummary = apiEnglishSummary && !isMostlyTamil(apiEnglishSummary)
    ? apiEnglishSummary
    : cleanNewsText(buildEnglishSummary({ ...a, headline, summary, content }), { maxLength: 520 });
  const apiEnglishContent = cleanNewsText(a.englishContent || "", { maxLength: 1200 });
  const englishContent = apiEnglishContent && !isMostlyTamil(apiEnglishContent)
    ? apiEnglishContent
    : englishSummary;
  const topicImage = {
    url: illustrationUrl(resolveNewsIllustrationKey({
      headline,
      title: a.title,
      englishHeadline: a.englishHeadline,
      summary,
      englishSummary,
      content,
      category: a.category,
      isBreaking: a.isBreaking || a.retention === "breaking",
    })),
  };

  return {
    id: a.id,
    title: cleanNewsTitle(a.title),
    headline,
    englishHeadline: cleanNewsTitle(a.englishHeadline || ""),
    summary,
    tamilSummary: summary,
    englishSummary,
    englishContent,
    content,
    source: a.source,
    sourceUrl: a.sourceUrl || "",
    sourceLogoUrl: a.sourceLogoUrl || "",
    imageUrl: topicImage.url,
    aiImageUrl: topicImage.url,
    aiVideoUrl: a.aiVideoUrl || "",
    videoStatus: a.videoStatus,
    videoPrompt: a.videoPrompt || "",
    videoGeneratedAt: a.videoGeneratedAt || "",
    videoDuration: a.videoDuration || 5,
    videoThumbnail: topicImage.url,
    district: a.district || "",
    playsCount: a.playsCount || 0,
    sharesCount: a.sharesCount || 0,
    savesCount: a.savesCount || 0,
    reactionsCount: a.reactionsCount || 0,
    category: a.category,
    publishedAt: a.publishedAt,
    publishedHour: a.publishedHour || new Date(a.publishedAt).getHours(),
    audioDuration: a.audioDuration || "",
    isBreaking: a.isBreaking || a.retention === "breaking",
    trending: a.trending || a.retention === "breaking",
    retention: a.retention,
  };
}

export const useNewsStore = create<NewsState>()(
  persist(
    (set, get) => ({
      articles: [],
      loading: false,
      lastUpdated: null,
      hasNewArticles: false,
      newArticlesCount: 0,
      pendingNewArticles: [],
      error: null,
      sseConnected: false,
      pulseTab: "breaking" as PulseTab,
      categoryFilter: "",
      timeFilter: "all" as TimeFilterType,

      setPulseTab: (tab) => set({ pulseTab: tab }),
      setCategoryFilter: (cat) => set({ categoryFilter: cat && isDisplayableNewsCategory(cat) ? cat : "" }),
      setTimeFilter: (f) => set({ timeFilter: f }),

      getPulseArticles: (tab) => {
        const all = get().articles;
        const now = Date.now();
        switch (tab) {
          case "breaking":
            return all.filter((a) => a.retention === "breaking");
          case "last-hour": {
            const oneHour = 60 * 60 * 1000;
            return all.filter((a) => {
              const t = new Date(a.publishedAt).getTime();
              return now - t <= oneHour;
            });
          }
          case "today": {
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            return all.filter((a) => new Date(a.publishedAt) >= today);
          }
          case "last-3-days": {
            const threeDays = 3 * 24 * 60 * 60 * 1000;
            return all.filter((a) => {
              const t = new Date(a.publishedAt).getTime();
              return now - t <= threeDays;
            });
          }
          default:
            return all;
        }
      },

      getArticlesByCategory: (category) => {
        return get().articles.filter((a) => a.category === category);
      },

      getFilteredArticles: () => {
        let result = get().articles.filter((a) => a.retention !== "archived");
        const now = Date.now();

        const catFilter = get().categoryFilter;
        if (catFilter) {
          result = result.filter((a) => a.category === catFilter);
        }

        const timeFilter = get().timeFilter;
        if (timeFilter === "last-hour") {
          const oneHour = 60 * 60 * 1000;
          result = result.filter((a) => now - new Date(a.publishedAt).getTime() <= oneHour);
        } else if (timeFilter === "today") {
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          result = result.filter((a) => new Date(a.publishedAt) >= today);
        } else if (timeFilter === "last-3-days") {
          const threeDays = 3 * 24 * 60 * 60 * 1000;
          result = result.filter((a) => now - new Date(a.publishedAt).getTime() <= threeDays);
        }

        return result;
      },

      // The store always holds the canonical Tamil feed, which also carries the english* fields;
      // components localise through the news-text helpers. Loading lang=en here put English text
      // into the Tamil fields, which Tamil narration then read aloud.
      fetchFromApi: () => {
        if (feedRequest) return feedRequest.promise;
        const controller = new AbortController();
        set({ loading: true, error: null });
        const promise = (async () => {
          try {
            const response = await fetch(`/api/news?retention=active&limit=${MAX_ARTICLES_HOME}&lang=ta`, {
              cache: "no-store", signal: controller.signal,
            });
            if (!response.ok) throw new Error("Unable to load news");
            const data = await response.json() as { articles: ApiNewsArticle[] };
            if (controller.signal.aborted) return;
            const articles = deduplicateById(data.articles.map(mapDbArticle));
            // A cold server still filling its feed answers with an empty list: keep what is shown.
            if (!articles.length && get().articles.length) {
              set({ loading: false, error: null });
              return;
            }
            // The first load of a page visit replaces the persisted list. After that, keep the
            // on-screen order and only refresh stories already shown; new ones wait in
            // pendingNewArticles until the reader accepts them, so lists and audio indexes stay put.
            const byId = new Map(articles.map((article) => [article.id, article]));
            const kept = feedLoadedThisVisit ? get().articles.flatMap((article) => byId.get(article.id) ?? []) : [];
            const shown = new Set(kept.map((article) => article.id));
            const pending = kept.length ? articles.filter((article) => !shown.has(article.id)) : [];
            feedLoadedThisVisit = true;
            set({ articles: kept.length ? kept : articles, pendingNewArticles: pending, hasNewArticles: pending.length > 0,
              newArticlesCount: pending.length, lastUpdated: Date.now(), loading: false, error: null });
          } catch (error) {
            if (!controller.signal.aborted) set({ loading: false, error: errorMessage(error) });
          } finally {
            clearFeedRequest(controller);
          }
        })();
        feedRequest = { controller, promise };
        return promise;
      },

      initialize: () => {
        if (liveUpdateCleanup) return;
        const es = new EventSource("/api/events");
        es.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data) as { type?: string; count?: number };
            if (data.type === "new-articles") {
              set({ hasNewArticles: true, newArticlesCount: data.count ?? 0 });
              void get().fetchFromApi();
            }
            if (data.type === "connected") {
              set({ sseConnected: true });
            }
          } catch { /* ignore */ }
        };
        es.onerror = () => set({ sseConnected: false });

        let stopped = false;
        let pollTimer: ReturnType<typeof setTimeout> | undefined;
        let retryDelay = INITIAL_FEED_RETRY_MS;
        const poll = async () => {
          await get().fetchFromApi();
          if (stopped) return;
          const delay = get().articles.length ? SYNC_INTERVAL_MS : retryDelay;
          retryDelay = Math.min(delay * 2, SYNC_INTERVAL_MS);
          pollTimer = setTimeout(poll, delay);
        };
        void poll();

        liveUpdateCleanup = () => {
          stopped = true;
          clearTimeout(pollTimer);
          feedRequest?.controller.abort();
          feedRequest = null;
          es.close();
          liveUpdateCleanup = null;
          set({ sseConnected: false, loading: false });
        };

        set({ destroy: () => { liveUpdateCleanup?.(); } });
      },

      // A manual refresh is the reader asking for the latest stories, so show them straight away.
      refresh: async () => {
        await get().fetchFromApi();
        get().acceptNewArticles();
      },

      acceptNewArticles: () => {
        const state = get();
        if (state.pendingNewArticles.length === 0) {
          if (state.hasNewArticles || state.newArticlesCount) set({ hasNewArticles: false, newArticlesCount: 0 });
          return;
        }
        const merged = deduplicateById([...state.pendingNewArticles, ...state.articles]);
        const dupesRemoved = state.pendingNewArticles.length + state.articles.length - merged.length;
        if (dupesRemoved > 0) {
          console.log(`acceptNewArticles: removed ${dupesRemoved} duplicates`);
        }
        set({
          articles: merged,
          pendingNewArticles: [],
          hasNewArticles: false,
          newArticlesCount: 0,
        });
      },

      destroy: () => {},
    }),
    {
      name: "kural-news-storage",
      // v2: articles saved while the store loaded lang=en can hold English in the Tamil fields.
      version: 2,
      migrate: (persisted) => {
        const settings = persisted as Partial<NewsState> | undefined;
        return { articles: [], lastUpdated: null, categoryFilter: settings?.categoryFilter || "",
          timeFilter: settings?.timeFilter || "all" };
      },
      merge: (persistedState, currentState) => {
        const persisted = persistedState as Partial<NewsState> | undefined;
        return {
          ...currentState,
          ...persisted,
          articles: resolveDisplayArticles(persisted?.articles || currentState.articles),
        };
      },
      partialize: (state) => ({
        articles: state.articles,
        lastUpdated: state.lastUpdated,
        categoryFilter: state.categoryFilter,
        timeFilter: state.timeFilter,
      }),
    }
  )
);
