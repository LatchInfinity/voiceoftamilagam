"use client";

import { useCallback, useEffect, useMemo } from "react";
import {
  AudioLines,
  Play,
} from "lucide-react";
import NewsCardActionsMenu from "@/components/news-card-actions-menu";
import { getCategoryEmoji } from "@/lib/category-images";
import { TAMIL_NADU_NEWS_CATEGORIES } from "@/lib/news-config";
import {
  getArticleContentText,
  getArticleDisplayText,
  getArticleHeadlineText,
  getCategoryDisplayText,
} from "@/lib/news-text";
import type { QueueItem } from "@/lib/audio-engine";
import type { NewsItem } from "@/types";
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

interface AudioNewsCardProps {
  item: NewsItem;
  language: "ta" | "en";
  isCurrent: boolean;
  isPlaying: boolean;
  onPlay: (item: NewsItem) => void;
}

function AudioNewsCard({
  item,
  language,
  isCurrent,
  isPlaying,
  onPlay,
}: AudioNewsCardProps) {
  const { t, category: translateCategory } = useLanguage();
  const headline = getArticleHeadlineText(item, language);
  const summary = getArticleDisplayText(item, language);
  const categoryLabel = translateCategory(item.category) || getCategoryDisplayText(item.category, language);
  const statusLabel = isCurrent
    ? (isPlaying ? t("common.nowPlaying") : t("common.paused"))
    : t("audio.audioNews");
  const playLabel = isCurrent && isPlaying ? t("common.nowPlaying") : t("common.listen");
  const playAriaLabel = isCurrent && isPlaying ? t("common.pause") : t("common.listen");

  return (
    <article className={`kural-news-card kural-desktop-audio-card group flex flex-col overflow-hidden rounded-lg border p-5 transition-all duration-200 ease-out ${isCurrent && isPlaying ? "is-playing" : ""}`}>
      <div className="notranslate" translate="no">
        <span className="kural-desktop-audio-chip">
          <span className="kural-desktop-audio-bars" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          {statusLabel}
        </span>
      </div>

      <div className="notranslate mt-4 text-[12px] font-black uppercase tracking-[0.14em] text-accent" translate="no">
        {categoryLabel}
      </div>

      <h3 className="kural-news-headline mt-3 text-[21px] font-black leading-snug text-foreground transition-colors line-clamp-3 group-hover:text-accent">
        {headline}
      </h3>

      <p className="kural-news-summary mt-3 text-[15px] leading-6 text-foreground-secondary/80 line-clamp-3">
        {summary}
      </p>

      <div className="notranslate mt-auto pt-6" translate="no">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onPlay(item)}
            className="kural-desktop-play-button cursor-pointer"
            aria-label={playAriaLabel}
            title={playAriaLabel}
          >
            {isCurrent && isPlaying ? <AudioLines size={16} /> : <Play size={15} fill="currentColor" />}
            {playLabel}
          </button>

          <NewsCardActionsMenu item={item} language={language} />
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
  const setPreviewMode = useAudioStore((s) => s.setPreviewMode);
  const setPopupOpen = useAudioStore((s) => s.setPopupOpen);
  const trackReading = useUserStore((s) => s.trackReading);
  const { language, t, category: translateCategory } = useLanguage();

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

  const playArticle = useCallback((item: NewsItem) => {
    if (currentTrack?.articleId === item.id) {
      toggle();
      return;
    }

    const index = Math.max(0, audioItems.findIndex((article) => article.id === item.id));
    trackReading(item.id);
    setAudioLanguage(language);
    setPreviewMode(true);
    setPopupOpen(false);
    setTrack(toQueueItem(item), {
      index,
      queue: audioItems.map(toQueueItem),
      language,
      openPopup: false,
    });
  }, [audioItems, currentTrack?.articleId, language, setAudioLanguage, setPopupOpen, setPreviewMode, setTrack, toggle, trackReading]);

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
                      onPlay={playArticle}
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
