"use client";

import { useCallback, useMemo, useRef } from "react";
import { Bookmark, BookmarkCheck, ChevronLeft, ChevronRight, ExternalLink, Languages, Pause, Play, Radio, Share2 } from "lucide-react";
import { useNewsStore } from "@/store/news-store";
import { useAppStore } from "@/store/app-store";
import { useAudioStore } from "@/store/audio-store";
import { useUserStore } from "@/store/user-store";
import { getArticleHeadlineText, getArticleDisplayText, getArticleContentText } from "@/lib/news-text";
import { useLanguage } from "@/components/language-provider";
import { getCategoryGradient } from "@/lib/category-gradients";
import type { NewsItem } from "@/types";
import type { QueueItem } from "@/lib/audio-engine";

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

export default function AudioNewsStrip() {
  const articles = useNewsStore((s) => s.articles);
  const scrollRef = useRef<HTMLDivElement>(null);
  const playNews = useAppStore((s) => s.playNews);
  const savedArticles = useAppStore((s) => s.savedArticles);
  const saveArticle = useAppStore((s) => s.saveArticle);
  const unsaveArticle = useAppStore((s) => s.unsaveArticle);
  const addToast = useAppStore((s) => s.addToast);
  const updateDailyTask = useUserStore((s) => s.updateDailyTaskProgress);
  const setAudioLanguage = useAudioStore((s) => s.setLanguage);
  const { language, setLanguage: setAppLanguage, t, category: translateCategory } = useLanguage();
  const currentTrack = useAudioStore((s) => s.currentTrack);
  const isPlaying = useAudioStore((s) => s.isPlaying);
  const toggle = useAudioStore((s) => s.toggle);

  const recent = useMemo(
    () =>
      [...articles]
        .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
        .slice(0, 20),
    [articles],
  );

  const scroll = (dir: number) => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollBy({ left: dir * 350, behavior: "smooth" });
  };

  const shareArticle = useCallback(async (item: NewsItem) => {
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

  const toggleSave = useCallback((item: NewsItem) => {
    if (savedArticles.includes(item.id)) {
      unsaveArticle(item.id);
      addToast(t("toasts.articleRemoved"));
      return;
    }

    saveArticle(item.id);
    addToast(t("toasts.articleSaved"));
    updateDailyTask("save-articles", 1);
  }, [addToast, saveArticle, savedArticles, t, unsaveArticle, updateDailyTask]);

  if (recent.length === 0) return null;

  return (
    <section className="border-b border-border">
      <div className="max-w-7xl mx-auto px-4 py-6">
        <div className="flex items-center gap-2 mb-4">
          <Radio size={16} className="text-red-600" />
          <h2 className="text-sm font-black uppercase tracking-[0.12em] text-foreground">
            {t("home.todaysAudioNews")}
          </h2>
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
          className="flex gap-4 overflow-x-auto scrollbar-none -mx-4 px-4 pb-2"
        >
          {recent.map((item, itemIndex) => {
            const isCurrent = currentTrack?.id === item.id;
            const isSaved = savedArticles.includes(item.id);
            const languageLabel = language === "ta" ? t("language.switchToEnglish") : t("language.switchToTamil");
            const gradient = getCategoryGradient(item.category);
            return (
              <div
                key={item.id}
                className="group w-[260px] shrink-0 rounded-lg border border-border overflow-hidden hover:border-red-600/30 hover:shadow-md transition-all bg-surface"
              >
                <div
                  className="relative aspect-[16/9] overflow-hidden"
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
                  <button
                    onClick={() => {
                      if (isCurrent) {
                        toggle();
                      } else {
                        setAudioLanguage(language);
                        const queued = toQueueItem(item);
                        playNews(queued, itemIndex, recent.map(toQueueItem));
                      }
                    }}
                    className="absolute bottom-2 left-2 p-2 rounded-full bg-red-600 text-white hover:bg-red-700 transition-colors shadow-lg"
                    aria-label={isCurrent && isPlaying ? t("common.pause") : t("common.play")}
                  >
                    {isCurrent && isPlaying ? (
                      <Pause size={14} fill="currentColor" />
                    ) : (
                      <Play size={14} fill="currentColor" />
                    )}
                  </button>
                  {item.audioDuration && (
                    <span className="absolute bottom-2 right-2 rounded bg-black/35 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                      {item.audioDuration}
                    </span>
                  )}
                </div>
                <div className="p-3">
                  <h3 className="text-xs font-bold leading-snug text-foreground line-clamp-2 mb-1">
                    {getArticleHeadlineText(item, language)}
                  </h3>
                  <div className="mt-2 flex items-center justify-between gap-2 border-t border-border-light pt-2">
                    {item.sourceUrl ? (
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex min-w-0 items-center gap-1 text-[9px] font-semibold text-foreground-secondary/50 transition-colors hover:text-accent"
                        aria-label={`${t("common.originalSource")}: ${item.source || t("common.news")}`}
                      >
                        <span className="truncate">{item.source || t("common.source")}</span>
                        <ExternalLink size={10} className="shrink-0" />
                      </a>
                    ) : (
                      <span className="min-w-0 truncate text-[9px] font-semibold text-foreground-secondary/40">{item.source}</span>
                    )}

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const next = language === "ta" ? "en" : "ta";
                          setAppLanguage(next);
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
                        onClick={(e) => {
                          e.stopPropagation();
                          void shareArticle(item);
                        }}
                        className="grid h-7 w-7 place-items-center rounded-full text-foreground-secondary/50 transition-colors hover:bg-accent/10 hover:text-accent"
                        aria-label={t("common.share")}
                      >
                        <Share2 size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSave(item);
                        }}
                        className="grid h-7 w-7 place-items-center rounded-full transition-colors hover:bg-accent/10"
                        style={{ color: isSaved ? "var(--color-accent)" : "color-mix(in oklab, var(--color-foreground-secondary) 50%, transparent)" }}
                        aria-label={isSaved ? t("common.saved") : t("common.save")}
                      >
                        {isSaved ? <BookmarkCheck size={12} style={{ fill: "var(--color-accent)" }} /> : <Bookmark size={12} />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
