"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bookmark, Share2, BookmarkCheck, Clock, ExternalLink, Play, Languages } from "lucide-react";
import NewsImageSection from "@/components/news-image-section";
import type { NewsItem } from "@/types";
import type { QueueItem } from "@/lib/audio-engine";
import { useAppStore } from "@/store/app-store";
import { useAudioStore } from "@/store/audio-store";
import { useUserStore } from "@/store/user-store";
import { useNewsStore } from "@/store/news-store";
import { getArticleContentText, getArticleDisplayText, getArticleHeadlineText, getCategoryDisplayText } from "@/lib/news-text";
import { useLanguage } from "@/components/language-provider";
import { resolveNewsAnimationScene } from "@/lib/news-animation";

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
  onLanguageChange,
  animatedThumbnail = true,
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
  const setAudioLanguage = useAudioStore((s) => s.setLanguage);
  const setPopupOpen = useAudioStore((s) => s.setPopupOpen);
  const savedArticles = useAppStore((s) => s.savedArticles);
  const saveArticle = useAppStore((s) => s.saveArticle);
  const unsaveArticle = useAppStore((s) => s.unsaveArticle);
  const addToast = useAppStore((s) => s.addToast);
  const trackReading = useUserStore((s) => s.trackReading);
  const updateDailyTask = useUserStore((s) => s.updateDailyTaskProgress);
  const { language: appLanguage, setLanguage: setAppLanguage, t, category: translateCategory, relativeTime } = useLanguage();

  const isCurrentlyPlaying = audioArticleId === item.id && (audioIsPlaying || Boolean(audioCurrentTrack));
  const isSaved = savedArticles.includes(item.id);
  const effectiveLanguage = renderLanguage ?? appLanguage ?? language;
  const textLanguage = effectiveLanguage;
  const displayHeadline = getArticleHeadlineText(item, textLanguage);
  const displaySummary = getArticleDisplayText(item, textLanguage);
  const [transitioningLanguage, setTransitioningLanguage] = useState(false);
  const previousTextLanguage = useRef(textLanguage);
  const [savedAnimation, setSavedAnimation] = useState({
    id: item.id,
    scene: item.animationScene || "",
  });
  const cachedAnimationScene = savedAnimation.id === item.id ? savedAnimation.scene : item.animationScene || "";

  const animationScene = useMemo(() => {
    return resolveNewsAnimationScene({
      animationScene: cachedAnimationScene || item.animationScene,
      category: item.category,
      title: item.title,
      headline: item.headline,
      summary: item.tamilSummary || item.summary,
      content: item.content,
      source: item.source,
      retention: item.retention,
      isBreaking: item.isBreaking,
    });
  }, [
    cachedAnimationScene,
    item.animationScene,
    item.category,
    item.title,
    item.headline,
    item.tamilSummary,
    item.summary,
    item.content,
    item.source,
    item.retention,
    item.isBreaking,
  ]);

  useEffect(() => {
    if (previousTextLanguage.current === textLanguage) return;
    previousTextLanguage.current = textLanguage;
    setTransitioningLanguage(true);
    const timeout = window.setTimeout(() => setTransitioningLanguage(false), 180);
    return () => window.clearTimeout(timeout);
  }, [textLanguage]);

  useEffect(() => {
    if (!animatedThumbnail || cachedAnimationScene || item.animationScene) return;

    const controller = new AbortController();
    void fetch("/api/news/animation-scene", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        newsId: item.id,
        category: item.category,
        title: item.title,
        headline: item.headline,
        summary: item.tamilSummary || item.summary,
        content: item.content,
        source: item.source,
        retention: item.retention,
        isBreaking: item.isBreaking,
      }),
      signal: controller.signal,
    })
      .then((response) => response.ok ? response.json() as Promise<{ scene?: string }> : null)
      .then((data) => {
        if (data?.scene) {
          setSavedAnimation({
            id: item.id,
            scene: data.scene || cachedAnimationScene,
          });
        }
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
      });

    return () => controller.abort();
  }, [
    animatedThumbnail,
    cachedAnimationScene,
    item.animationScene,
    item.id,
    item.category,
    item.title,
    item.headline,
    item.tamilSummary,
    item.summary,
    item.content,
    item.source,
    item.retention,
    item.isBreaking,
  ]);

  const handlePlay = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    trackReading(item.id);
    setAudioLanguage(language);
    const playItem = toQueueItem(item);
    const storeArticles = useNewsStore.getState().articles;

    if (activeNav === "audio-news") {
      playNews(playItem, index, storeArticles.map(toQueueItem));
      setPopupOpen(false);
    } else {
      playNews(playItem, 0, [playItem]);
    }
  }, [item, activeNav, index, playNews, setPopupOpen, trackReading, setAudioLanguage, language]);

  const handleSave = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    if (isSaved) {
      unsaveArticle(item.id);
      addToast(t("toasts.articleRemoved"));
      return;
    }
    saveArticle(item.id);
    addToast(t("toasts.articleSaved"));
    updateDailyTask("save-articles", 1);
  }, [isSaved, item.id, unsaveArticle, addToast, saveArticle, updateDailyTask, t]);

  const handleShare = useCallback(async (e: React.MouseEvent) => {
    e.stopPropagation();
    updateDailyTask("share-article", 1);
    const url = item.sourceUrl || (typeof window !== "undefined" ? window.location.href : "");
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title: displayHeadline, text: displaySummary, url });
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
  }, [item.sourceUrl, displayHeadline, displaySummary, updateDailyTask, addToast, t]);

  const handleLanguageToggle = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    const next = effectiveLanguage === "ta" ? "en" : "ta";
    onLanguageChange?.(next);
    setAppLanguage(next);
    setAudioLanguage(next);
  }, [effectiveLanguage, onLanguageChange, setAppLanguage, setAudioLanguage]);

  const ago = useMemo(() => relativeTime(item.publishedAt, true), [item.publishedAt, relativeTime]);
  const categoryLabel = translateCategory(item.category) || getCategoryDisplayText(item.category, textLanguage);
  const languageLabel = effectiveLanguage === "ta" ? t("language.switchToEnglish") : t("language.switchToTamil");

  return (
    <article className="kural-news-card group overflow-hidden rounded-lg border border-border bg-surface transition-all duration-200 ease-out">
      <div className="relative">
        <NewsImageSection
          category={item.category}
          headline={displayHeadline}
          summary={displaySummary}
          source={item.source}
          aiVideoUrl={item.aiVideoUrl || ""}
          videoThumbnail={item.videoThumbnail || item.aiImageUrl || item.imageUrl}
          imageUrl={item.imageUrl}
          aiImageUrl={item.aiImageUrl || ""}
          videoDuration={item.videoDuration || 5}
          animationScene={animationScene}
          isCurrentlyPlaying={isCurrentlyPlaying}
          onPlay={handlePlay}
          publishedAt={item.publishedAt}
          variant={animatedThumbnail ? "animated" : "compact"}
        />
      </div>

      <div className="p-4 flex flex-col gap-3">
        <div className="notranslate flex items-center justify-between gap-3" translate="no">
          <span className="inline-flex max-w-[70%] items-center rounded-full bg-accent/10 px-2.5 py-1 text-[10px] font-bold text-accent truncate">
            {categoryLabel}
          </span>
          <span className="flex items-center gap-1 text-[10px] text-foreground-secondary/60 shrink-0">
            <Clock size={10} />
            {ago}
          </span>
        </div>

        <h3
          key={`headline-${item.id}-${textLanguage}`}
          className={`text-[15px] font-extrabold leading-snug text-foreground group-hover:text-accent transition-all duration-200 ease-out ${transitioningLanguage ? "opacity-0 translate-y-1" : "opacity-100 translate-y-0"}`}
          style={{
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {displayHeadline}
        </h3>

        <p
          key={`summary-${item.id}-${textLanguage}`}
          className={`text-xs leading-5 text-foreground-secondary/70 min-h-[40px] transition-all duration-200 ease-out ${transitioningLanguage ? "opacity-0 translate-y-1" : "opacity-100 translate-y-0"}`}
          style={{
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {displaySummary}
        </p>

        <div className="notranslate pt-3 border-t border-border-light" translate="no">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-[0.16em] text-foreground-secondary/40">{t("common.source")}</div>
            {item.sourceUrl ? (
              <a
                href={item.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex max-w-[140px] items-center gap-1 text-[11px] font-bold text-foreground-secondary/80 transition-colors hover:text-accent"
                aria-label={`${t("common.originalSource")}: ${item.source || t("common.news")}`}
              >
                <span className="truncate">{item.source || t("common.originalSource")}</span>
                <ExternalLink size={11} className="shrink-0" />
              </a>
            ) : (
              <div className="text-[11px] font-bold text-foreground-secondary/80 truncate max-w-[140px]">{item.source}</div>
            )}
          </div>

          <div className="mt-3 flex items-center justify-between gap-1.5">
            <button
              onClick={handleLanguageToggle}
              aria-label={languageLabel}
              title={languageLabel}
              className="grid h-9 w-9 place-items-center rounded-full border border-border text-foreground-secondary/70 hover:text-accent hover:border-accent/20 hover:bg-accent/10 transition-colors cursor-pointer"
            >
              <Languages size={12} />
            </button>
            <button
              onClick={handlePlay}
              aria-label={t("common.listen")}
              className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-2 text-[11px] font-bold text-white shadow-sm hover:bg-accent-soft transition-colors cursor-pointer"
            >
              <Play size={12} fill="currentColor" />
              {t("common.listen")}
            </button>
            <button
              onClick={handleShare}
              aria-label={t("common.share")}
              className="p-2 rounded-full text-foreground-secondary/50 hover:text-accent hover:bg-accent/10 transition-colors cursor-pointer"
            >
              <Share2 size={13} />
            </button>
            <button
              onClick={handleSave}
              aria-label={isSaved ? t("common.saved") : t("common.save")}
              className="p-2 rounded-full hover:bg-accent/10 transition-colors cursor-pointer"
              style={{ color: isSaved ? "var(--color-accent)" : "color-mix(in oklab, var(--color-foreground-secondary) 50%, transparent)" }}
            >
              {isSaved ? <BookmarkCheck size={13} style={{ fill: "var(--color-accent)" }} /> : <Bookmark size={13} />}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
