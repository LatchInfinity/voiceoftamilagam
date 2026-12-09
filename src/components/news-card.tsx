"use client";

import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { AudioLines, Play } from "lucide-react";
import NewsCardActionsMenu from "@/components/news-card-actions-menu";
import type { NewsItem } from "@/types";
import type { QueueItem } from "@/lib/audio-engine";
import { useAppStore } from "@/store/app-store";
import { useAudioStore } from "@/store/audio-store";
import { useUserStore } from "@/store/user-store";
import { useNewsStore } from "@/store/news-store";
import { getArticleContentText, getArticleDisplayText, getArticleHeadlineText, getCategoryDisplayText } from "@/lib/news-text";
import { useLanguage } from "@/components/language-provider";
import { NewsCardIllustrationHeader } from "@/components/news-illustration";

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

export type NewsCardLanguage = "ta" | "en";

export default function NewsCard({
  item,
  index,
  language = "ta",
  renderLanguage,
}: {
  item: NewsItem;
  index: number;
  language?: NewsCardLanguage;
  renderLanguage?: NewsCardLanguage;
  onLanguageChange?: (language: NewsCardLanguage) => void;
  animatedThumbnail?: boolean;
}) {
  const playNews = useAppStore((s) => s.playNews);
  const activeNav = useAppStore((s) => s.activeNav);
  const audioArticleId = useAudioStore((s) => s.articleId);
  const audioCurrentTrack = useAudioStore((s) => s.currentTrack);
  const audioIsPlaying = useAudioStore((s) => s.isPlaying);
  const toggleAudio = useAudioStore((s) => s.toggle);
  const setAudioLanguage = useAudioStore((s) => s.setLanguage);
  const setPopupOpen = useAudioStore((s) => s.setPopupOpen);
  const trackReading = useUserStore((s) => s.trackReading);
  const { language: appLanguage, t, category: translateCategory } = useLanguage();

  const isCurrentArticle = audioArticleId === item.id && Boolean(audioCurrentTrack);
  const effectiveLanguage = renderLanguage ?? appLanguage ?? language;
  const textLanguage = effectiveLanguage;
  const displayHeadline = getArticleHeadlineText(item, textLanguage);
  const displaySummary = getArticleDisplayText(item, textLanguage);
  const [transitioningLanguage, setTransitioningLanguage] = useState(false);
  const previousTextLanguage = useRef(textLanguage);

  useEffect(() => {
    if (previousTextLanguage.current === textLanguage) return;
    previousTextLanguage.current = textLanguage;
    setTransitioningLanguage(true);
    const timeout = window.setTimeout(() => setTransitioningLanguage(false), 180);
    return () => window.clearTimeout(timeout);
  }, [textLanguage]);

  const handlePlay = useCallback((e: MouseEvent) => {
    e.stopPropagation();

    if (isCurrentArticle) {
      toggleAudio();
      return;
    }

    trackReading(item.id);
    setAudioLanguage(textLanguage);
    const playItem = toQueueItem(item);
    const storeArticles = useNewsStore.getState().articles;

    if (activeNav === "audio-news") {
      playNews(playItem, index, storeArticles.map(toQueueItem));
      setPopupOpen(false);
    } else {
      playNews(playItem, 0, [playItem]);
    }
  }, [activeNav, index, isCurrentArticle, item, playNews, setAudioLanguage, setPopupOpen, textLanguage, toggleAudio, trackReading]);

  const categoryLabel = translateCategory(item.category) || getCategoryDisplayText(item.category, textLanguage);
  const statusLabel = isCurrentArticle
    ? (audioIsPlaying ? t("common.nowPlaying") : t("common.paused"))
    : t("audio.audioNews");
  const playLabel = isCurrentArticle && audioIsPlaying ? t("common.nowPlaying") : t("common.listen");
  const playAriaLabel = isCurrentArticle && audioIsPlaying ? t("common.pause") : t("common.listen");

  return (
    <article className={`kural-news-card kural-desktop-audio-card group flex flex-col overflow-hidden rounded-lg border p-5 transition-all duration-200 ease-out ${isCurrentArticle && audioIsPlaying ? "is-playing" : ""}`}>
      <NewsCardIllustrationHeader item={item} categoryLabel={categoryLabel} />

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

      <h3
        key={`headline-${item.id}-${textLanguage}`}
        className={`kural-news-headline mt-3 text-[21px] font-black leading-snug text-foreground transition-all duration-200 ease-out line-clamp-3 group-hover:text-accent ${transitioningLanguage ? "opacity-0 translate-y-1" : "opacity-100 translate-y-0"}`}
      >
        {displayHeadline}
      </h3>

      <p
        key={`summary-${item.id}-${textLanguage}`}
        className={`kural-news-summary mt-3 text-[15px] leading-6 text-foreground-secondary/80 transition-all duration-200 ease-out line-clamp-3 ${transitioningLanguage ? "opacity-0 translate-y-1" : "opacity-100 translate-y-0"}`}
      >
        {displaySummary}
      </p>

      <div className="notranslate mt-auto pt-6" translate="no">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handlePlay}
            aria-label={playAriaLabel}
            className="kural-desktop-play-button cursor-pointer"
          >
            {isCurrentArticle && audioIsPlaying ? <AudioLines size={16} /> : <Play size={15} fill="currentColor" />}
            {playLabel}
          </button>

          <NewsCardActionsMenu item={item} language={textLanguage} />
        </div>
      </div>
    </article>
  );
}
