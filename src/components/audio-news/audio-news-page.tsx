"use client";

import { useCallback, useEffect, useMemo } from "react";
import {
  Bookmark,
  BookmarkCheck,
  Clock,
  ExternalLink,
  Languages,
  Pause,
  Play,
  Share2,
} from "lucide-react";
import { getCategoryEmoji } from "@/lib/category-images";
import { getCategoryGradient } from "@/lib/category-gradients";
import { TAMIL_NADU_NEWS_CATEGORIES } from "@/lib/news-config";
import {
  getArticleContentText,
  getArticleDisplayText,
  getArticleHeadlineText,
  getCategoryDisplayText,
} from "@/lib/news-text";
import type { QueueItem } from "@/lib/audio-engine";
import type { NewsItem } from "@/types";
import { useAppStore } from "@/store/app-store";
import { useAudioStore } from "@/store/audio-store";
import { useNewsStore } from "@/store/news-store";
import { useUserStore } from "@/store/user-store";
import { useLanguage } from "@/components/language-provider";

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

function dedupeById(items: NewsItem[]): NewsItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

function newestFirst(items: NewsItem[]): NewsItem[] {
  return [...items].sort((a, b) => {
    const aTime = new Date(a.publishedAt).getTime();
    const bTime = new Date(b.publishedAt).getTime();
    return (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0);
  });
}

function durationLabel(item: NewsItem): string {
  if (item.audioDuration) return item.audioDuration;
  return item.videoDuration ? `${item.videoDuration}:00` : "2:00";
}

interface AudioNewsCardProps {
  item: NewsItem;
  language: "ta" | "en";
  isCurrent: boolean;
  isPlaying: boolean;
  isSaved: boolean;
  onPlay: (item: NewsItem) => void;
  onSave: (item: NewsItem) => void;
  onShare: (item: NewsItem) => void;
  onLanguageToggle: () => void;
}

function AudioNewsCard({
  item,
  language,
  isCurrent,
  isPlaying,
  isSaved,
  onPlay,
  onSave,
  onShare,
  onLanguageToggle,
}: AudioNewsCardProps) {
  const { t, category: translateCategory, date } = useLanguage();
  const gradient = getCategoryGradient(item.category);
  const headline = getArticleHeadlineText(item, language);
  const source = item.source || t("common.source");
  const languageLabel = language === "ta" ? t("language.switchToEnglish") : t("language.switchToTamil");
  const categoryLabel = translateCategory(item.category) || getCategoryDisplayText(item.category, language);

  return (
    <article className="group flex min-h-[374px] flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-sm transition-all hover:border-accent/20 hover:shadow-md">
      <div
        className="relative h-[174px] shrink-0 overflow-hidden"
        style={{ background: gradient.background }}
      >
        <div className="absolute inset-0 kural-thumb-grid" aria-hidden="true" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/10 via-transparent to-white/10" aria-hidden="true" />
        <span
          className="absolute left-3 top-3 rounded px-2 py-1 text-[9px] font-black uppercase tracking-[0.08em] text-white shadow-sm"
          style={{ background: gradient.badge }}
        >
          {categoryLabel}
        </span>
        <span className="absolute right-3 top-3 rounded bg-black/35 px-2 py-1 text-[9px] font-bold text-white">
          {durationLabel(item)}
        </span>
        <span className="absolute bottom-3 left-3 grid h-8 w-8 place-items-center rounded-full bg-white/70 text-sm shadow-sm backdrop-blur-sm">
          {getCategoryEmoji(item.category)}
        </span>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <h3 className="min-h-[54px] text-[15px] font-black leading-snug text-foreground line-clamp-2">
          {headline}
        </h3>

        <div className="mt-3 space-y-1 text-[10px] font-semibold text-foreground-secondary/40">
          <p className="truncate">{source}</p>
          <p className="flex items-center gap-1">
            <Clock size={10} />
            {date(item.publishedAt, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
          </p>
        </div>

        <div className="mt-auto flex items-center gap-2 border-t border-border-light pt-3">
          {item.sourceUrl ? (
            <a
              href={item.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="grid h-8 w-8 place-items-center rounded-full text-foreground-secondary/50 transition-colors hover:bg-accent/10 hover:text-accent"
              aria-label={`${t("common.originalSource")}: ${source}`}
              title={t("common.originalSource")}
            >
              <ExternalLink size={13} />
            </a>
          ) : (
            <span className="grid h-8 w-8 place-items-center rounded-full text-foreground-secondary/20" aria-hidden="true">
              <ExternalLink size={13} />
            </span>
          )}

          <button
            type="button"
            onClick={onLanguageToggle}
            className="grid h-8 w-8 place-items-center rounded-full text-foreground-secondary/50 transition-colors hover:bg-accent/10 hover:text-accent"
            aria-label={languageLabel}
            title={languageLabel}
          >
            <Languages size={13} />
          </button>

          <button
            type="button"
            onClick={() => onShare(item)}
            className="grid h-8 w-8 place-items-center rounded-full text-foreground-secondary/50 transition-colors hover:bg-accent/10 hover:text-accent"
            aria-label={t("common.share")}
            title={t("common.share")}
          >
            <Share2 size={13} />
          </button>

          <button
            type="button"
            onClick={() => onSave(item)}
            className="grid h-8 w-8 place-items-center rounded-full transition-colors hover:bg-accent/10"
            style={{ color: isSaved ? "var(--color-accent)" : "color-mix(in oklab, var(--color-foreground-secondary) 50%, transparent)" }}
            aria-label={isSaved ? t("common.saved") : t("common.save")}
            title={isSaved ? t("common.saved") : t("common.save")}
          >
            {isSaved ? <BookmarkCheck size={13} style={{ fill: "var(--color-accent)" }} /> : <Bookmark size={13} />}
          </button>

          <button
            type="button"
            onClick={() => onPlay(item)}
            className="ml-auto grid h-10 w-10 place-items-center rounded-full bg-red-600 text-white shadow-sm transition-colors hover:bg-red-700"
            aria-label={isCurrent && isPlaying ? t("common.pause") : t("common.play")}
            title={isCurrent && isPlaying ? t("common.pause") : t("common.listen")}
          >
            {isCurrent && isPlaying ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
          </button>
        </div>
      </div>
    </article>
  );
}

export default function AudioNewsPage() {
  const articles = useNewsStore((s) => s.articles);
  const currentTrack = useAudioStore((s) => s.currentTrack);
  const isPlaying = useAudioStore((s) => s.isPlaying);
  const setTrack = useAudioStore((s) => s.setTrack);
  const toggle = useAudioStore((s) => s.toggle);
  const setAudioLanguage = useAudioStore((s) => s.setLanguage);
  const setPopupOpen = useAudioStore((s) => s.setPopupOpen);
  const savedArticles = useAppStore((s) => s.savedArticles);
  const saveArticle = useAppStore((s) => s.saveArticle);
  const unsaveArticle = useAppStore((s) => s.unsaveArticle);
  const addToast = useAppStore((s) => s.addToast);
  const updateDailyTask = useUserStore((s) => s.updateDailyTaskProgress);
  const trackReading = useUserStore((s) => s.trackReading);
  const { language, setLanguage: setAppLanguage, t, category: translateCategory } = useLanguage();

  useEffect(() => {
    setPopupOpen(false);
  }, [setPopupOpen]);

  const audioItems = useMemo(
    () => newestFirst(dedupeById(articles.filter((item) => item.retention !== "archived"))),
    [articles],
  );

  const sections = useMemo(() => {
    return TAMIL_NADU_NEWS_CATEGORIES
      .map((category) => ({
        category,
        items: audioItems.filter((item) => item.category === category).slice(0, 8),
      }))
      .filter((section) => section.items.length > 0);
  }, [audioItems]);

  const handleLanguageToggle = useCallback(() => {
    const next = language === "ta" ? "en" : "ta";
    setAppLanguage(next);
    setAudioLanguage(next);
  }, [language, setAppLanguage, setAudioLanguage]);

  const playArticle = useCallback((item: NewsItem) => {
    if (currentTrack?.articleId === item.id) {
      toggle();
      return;
    }

    const index = Math.max(0, audioItems.findIndex((article) => article.id === item.id));
    trackReading(item.id);
    setAudioLanguage(language);
    setPopupOpen(false);
    setTrack(toQueueItem(item), {
      index,
      queue: audioItems.map(toQueueItem),
      language,
      openPopup: false,
    });
  }, [audioItems, currentTrack?.articleId, language, setAudioLanguage, setPopupOpen, setTrack, toggle, trackReading]);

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

  if (audioItems.length === 0) {
    return (
      <main className="min-h-screen bg-background px-4 py-10 text-foreground">
        <div className="mx-auto grid min-h-[48vh] max-w-4xl place-items-center rounded-lg border border-border bg-surface text-center">
          <div>
            <Play className="mx-auto text-foreground-secondary/25" size={42} />
            <h1 className="mt-4 text-2xl font-black">{t("audio.audioNews")}</h1>
            <p className="mt-2 text-sm text-foreground-secondary/50">{t("audio.noStories")}</p>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background px-4 py-7 pb-14 text-foreground">
      <div className="mx-auto max-w-7xl space-y-10">
        {sections.map((section) => {
          const sectionLabel = translateCategory(section.category) || getCategoryDisplayText(section.category, language);
          return (
            <section key={section.category}>
              <div className="mb-4 flex items-center gap-2">
                <span className="text-xl" aria-hidden="true">{getCategoryEmoji(section.category)}</span>
                <h2 className="text-xl font-black tracking-tight text-foreground md:text-2xl">
                  {sectionLabel}
                </h2>
                <span className="text-[11px] font-bold text-foreground-secondary/35">
                  {sectionLabel}
                </span>
                <div className="h-px flex-1 bg-border" />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {section.items.map((item) => {
                  const isCurrent = currentTrack?.articleId === item.id;
                  return (
                    <AudioNewsCard
                      key={item.id}
                      item={item}
                      language={language}
                      isCurrent={isCurrent}
                      isPlaying={isCurrent && isPlaying}
                      isSaved={savedArticles.includes(item.id)}
                      onPlay={playArticle}
                      onSave={handleSave}
                      onShare={(article) => { void handleShare(article); }}
                      onLanguageToggle={handleLanguageToggle}
                    />
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </main>
  );
}
