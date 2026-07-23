"use client";

import { useCallback, useMemo, useRef } from "react";
import { Bookmark, BookmarkCheck, ChevronLeft, ChevronRight, Clock, ExternalLink, Languages, Play, Share2 } from "lucide-react";
import { useNewsStore } from "@/store/news-store";
import { useAppStore } from "@/store/app-store";
import { useAudioStore } from "@/store/audio-store";
import { useUserStore } from "@/store/user-store";
import { getArticleHeadlineText, getArticleDisplayText, getArticleContentText } from "@/lib/news-text";
import { NEWS_PER_CATEGORY } from "@/lib/news-config";
import { getCategoryGradient } from "@/lib/category-gradients";
import { useLanguage } from "@/components/language-provider";
import type { NewsItem } from "@/types";
import type { QueueItem } from "@/lib/audio-engine";

const CATEGORIES = [
  { key: "தமிழ்நாடு அரசியல்", icon: "🗳️" },
  { key: "தமிழ்நாடு வானிலை", icon: "🌤️" },
  { key: "தமிழ்நாடு வேளாண்மை", icon: "🌾" },
  { key: "தமிழ்நாடு வணிகம்", icon: "💼" },
  { key: "தமிழ்நாடு கல்வி", icon: "📚" },
  { key: "தமிழ்நாடு தொழில்நுட்பம்", icon: "💻" },
  { key: "தமிழ்நாடு விபத்து", icon: "⚠️" },
  { key: "தமிழ்நாடு குற்றம்", icon: "🔍" },
  { key: "தமிழ்நாடு அரசு", icon: "🏛️" },
  { key: "தமிழ்நாடு போக்குவரத்து", icon: "🚆" },
  { key: "தமிழ்நாடு விளையாட்டு", icon: "🏏" },
  { key: "தமிழ்நாடு உள்ளூர்", icon: "📍" },
];

function toQueueItem(item: NewsItem): QueueItem {
  return {
    id: item.id,
    headline: item.headline,
    englishHeadline: item.englishHeadline,
    imageUrl: item.imageUrl,
    aiImageUrl: item.aiImageUrl,
    tamilSummary: getArticleDisplayText(item, "ta"),
    englishSummary: getArticleDisplayText(item, "en"),
    content: getArticleContentText(item, "ta"),
    source: item.source,
    sourceUrl: item.sourceUrl,
    category: item.category,
    publishedAt: item.publishedAt,
  };
}

function CategoryStrip({
  category,
  icon,
  articles,
}: {
  category: string;
  icon: string;
  articles: NewsItem[];
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const playNews = useAppStore((s) => s.playNews);
  const savedArticles = useAppStore((s) => s.savedArticles);
  const saveArticle = useAppStore((s) => s.saveArticle);
  const unsaveArticle = useAppStore((s) => s.unsaveArticle);
  const addToast = useAppStore((s) => s.addToast);
  const updateDailyTask = useUserStore((s) => s.updateDailyTaskProgress);
  const setAudioLanguage = useAudioStore((s) => s.setLanguage);
  const { language, setLanguage, t, category: translateCategory, date } = useLanguage();

  const scroll = (dir: number) => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollBy({ left: dir * 300, behavior: "smooth" });
  };

  const handleListen = (item: NewsItem) => {
    setAudioLanguage(language);
    const queued = toQueueItem(item);
    playNews(queued, 0, [queued]);
  };

  const handleShare = useCallback(async (item: NewsItem) => {
    updateDailyTask("share-article", 1);
    const title = getArticleHeadlineText(item, language);
    const text = getArticleDisplayText(item, language);
    const url = item.sourceUrl || (typeof window !== "undefined" ? window.location.href : "");

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      addToast(t("toasts.linkCopied"));
    } catch {
      addToast(t("toasts.copyFailed"), "error");
    }
  }, [addToast, language, t, updateDailyTask]);

  const handleSave = useCallback((item: NewsItem) => {
    if (savedArticles.includes(item.id)) {
      unsaveArticle(item.id);
      addToast(t("toasts.articleRemoved"));
      return;
    }

    saveArticle(item.id);
    addToast(t("toasts.articleSaved"));
    updateDailyTask("save-articles", 1);
  }, [addToast, saveArticle, savedArticles, t, unsaveArticle, updateDailyTask]);

  if (articles.length === 0) return null;

  return (
    <section>
      <div className="flex items-center gap-2 mb-3">
        <span className="text-lg">{icon}</span>
        <h2 className="text-sm font-black uppercase tracking-[0.1em] text-foreground">
          {translateCategory(category)}
        </h2>
        <span className="text-[9px] text-foreground-secondary/40 font-semibold">
          {translateCategory(category)}
        </span>
        <div className="h-px flex-1 bg-border" />
        <div className="flex items-center gap-1">
          <button
            onClick={() => scroll(-1)}
            className="p-1 rounded text-foreground-secondary/40 hover:text-foreground hover:bg-surface transition-colors"
            aria-label={t("common.scrollLeft")}
          >
            <ChevronLeft size={14} />
          </button>
          <button
            onClick={() => scroll(1)}
            className="p-1 rounded text-foreground-secondary/40 hover:text-foreground hover:bg-surface transition-colors"
            aria-label={t("common.scrollRight")}
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="flex gap-3 overflow-x-auto scrollbar-none pb-2 -mx-4 px-4"
      >
        {articles.map((item) => {
          const isSaved = savedArticles.includes(item.id);
          const languageLabel = language === "ta" ? t("language.switchToEnglish") : t("language.switchToTamil");
          const gradient = getCategoryGradient(item.category);
          return (
            <div
              key={item.id}
              className="group flex h-[300px] w-[220px] shrink-0 flex-col overflow-hidden rounded-lg border border-border bg-surface transition-all hover:border-accent/20 hover:shadow-sm"
            >
              <div
                className="relative h-[138px] shrink-0 overflow-hidden"
                style={{ background: gradient.background }}
              >
                <div className="absolute inset-0 kural-thumb-grid" aria-hidden="true" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/10 via-transparent to-white/10" aria-hidden="true" />
                <span
                  className="absolute left-2 top-2 rounded px-1.5 py-0.5 text-[8px] font-black uppercase tracking-[0.08em] text-white shadow-sm"
                  style={{ background: gradient.badge }}
                >
                  {translateCategory(item.category)}
                </span>
                <span className="absolute right-2 top-2 rounded bg-black/35 px-1.5 py-0.5 text-[8px] font-bold text-white">
                  {item.audioDuration || "4 min"}
                </span>
                <span
                  className="absolute bottom-2 left-2 rounded-full bg-white/65 px-2 py-1 text-[9px] font-bold backdrop-blur-sm"
                  style={{ color: gradient.ink }}
                >
                  {icon}
                </span>
              </div>
              <div className="flex flex-1 flex-col p-3">
                <h3 className="min-h-[34px] text-xs font-bold leading-snug text-foreground line-clamp-2">
                  {getArticleHeadlineText(item, language)}
                </h3>
                <div className="mt-2 min-w-0">
                  <p className="truncate text-[9px] text-foreground-secondary/40">
                    {item.source}
                  </p>
                  <p className="flex items-center gap-1 text-[9px] text-foreground-secondary/30">
                    <Clock size={8} />
                    {date(item.publishedAt, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </p>
                </div>

                <div className="mt-auto flex items-center justify-between gap-1 border-t border-border-light pt-2">
                  {item.sourceUrl ? (
                    <a
                      href={item.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="grid h-7 w-7 place-items-center rounded-full text-foreground-secondary/50 transition-colors hover:bg-accent/10 hover:text-accent"
                      aria-label={`${t("common.originalSource")}: ${item.source || t("common.news")}`}
                      title={t("common.originalSource")}
                    >
                      <ExternalLink size={12} />
                    </a>
                  ) : (
                    <span className="grid h-7 w-7 place-items-center rounded-full text-foreground-secondary/20" aria-hidden="true">
                      <ExternalLink size={12} />
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const next = language === "ta" ? "en" : "ta";
                      setLanguage(next);
                      setAudioLanguage(next);
                    }}
                    className="grid h-7 w-7 place-items-center rounded-full text-foreground-secondary/50 transition-colors hover:bg-accent/10 hover:text-accent"
                    aria-label={languageLabel}
                    title={languageLabel}
                  >
                    <Languages size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={() => { void handleShare(item); }}
                    className="grid h-7 w-7 place-items-center rounded-full text-foreground-secondary/50 transition-colors hover:bg-accent/10 hover:text-accent"
                    aria-label={t("common.share")}
                    title={t("common.share")}
                  >
                    <Share2 size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSave(item)}
                    className="grid h-7 w-7 place-items-center rounded-full transition-colors hover:bg-accent/10"
                    style={{ color: isSaved ? "var(--color-accent)" : "color-mix(in oklab, var(--color-foreground-secondary) 50%, transparent)" }}
                    aria-label={isSaved ? t("common.saved") : t("common.save")}
                    title={isSaved ? t("common.saved") : t("common.save")}
                  >
                    {isSaved ? <BookmarkCheck size={12} style={{ fill: "var(--color-accent)" }} /> : <Bookmark size={12} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleListen(item)}
                    className="grid h-7 w-7 place-items-center rounded-full bg-red-600 text-white transition-colors hover:bg-red-700"
                    aria-label={t("common.play")}
                    title={t("common.listen")}
                  >
                    <Play size={11} fill="currentColor" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default function CategoryStrips() {
  const articles = useNewsStore((s) => s.articles);
  const { t } = useLanguage();

  const grouped = useMemo(() => {
    const result: Record<string, NewsItem[]> = {};
    for (const cat of CATEGORIES) {
      result[cat.key] = articles
        .filter((a) => a.category === cat.key)
        .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
        .slice(0, NEWS_PER_CATEGORY);
    }
    return result;
  }, [articles]);

  const hasAny = CATEGORIES.some((cat) => (grouped[cat.key]?.length ?? 0) > 0);
  if (!hasAny) return null;

  return (
    <section className="border-b border-border">
      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        <div className="flex items-center gap-2 mb-2">
          <h2 className="text-sm font-black uppercase tracking-[0.12em] text-foreground">
            {t("home.newsByCategory")}
          </h2>
          <div className="h-px flex-1 bg-border" />
        </div>
        {CATEGORIES.map((cat) => (
          <CategoryStrip
            key={cat.key}
            category={cat.key}
            icon={cat.icon}
            articles={grouped[cat.key] || []}
          />
        ))}
      </div>
    </section>
  );
}
