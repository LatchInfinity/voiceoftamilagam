"use client";

import { useCallback, useMemo, useRef } from "react";
import { AudioLines, ChevronLeft, ChevronRight, Play } from "lucide-react";
import NewsCardActionsMenu from "@/components/news-card-actions-menu";
import { PrepEqualizer } from "@/components/audio/narration-prep-card";
import { useNewsStore } from "@/store/news-store";
import { useAppStore } from "@/store/app-store";
import { useAudioStore } from "@/store/audio-store";
import { getArticleHeadlineText, getArticleDisplayText, getArticleContentText, getCategoryDisplayText } from "@/lib/news-text";
import { NEWS_PER_CATEGORY } from "@/lib/news-config";
import { useLanguage } from "@/components/language-provider";
import { NewsCardIllustrationHeader } from "@/components/news-illustration";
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
  const audioArticleId = useAudioStore((s) => s.articleId);
  const audioCurrentTrack = useAudioStore((s) => s.currentTrack);
  const audioIsPlaying = useAudioStore((s) => s.isPlaying);
  const audioIsLoading = useAudioStore((s) => s.isLoading);
  const toggleAudio = useAudioStore((s) => s.toggle);
  const setAudioLanguage = useAudioStore((s) => s.setLanguage);
  const { language, t, category: translateCategory } = useLanguage();

  const scroll = (dir: number) => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollBy({ left: dir * 300, behavior: "smooth" });
  };

  const handleListen = useCallback((item: NewsItem) => {
    if (audioArticleId === item.id && audioCurrentTrack) {
      toggleAudio();
      return;
    }

    setAudioLanguage(language);
    const queued = toQueueItem(item);
    playNews(queued, 0, [queued]);
  }, [audioArticleId, audioCurrentTrack, language, playNews, setAudioLanguage, toggleAudio]);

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
          const isCurrentArticle = audioArticleId === item.id && Boolean(audioCurrentTrack);
          // Its narration is still being prepared (first listen): nothing is playing yet.
          const isPreparing = isCurrentArticle && audioIsLoading;
          const categoryLabel = translateCategory(item.category) || getCategoryDisplayText(item.category, language);
          const statusLabel = isPreparing
            ? t("common.preparingAudio")
            : isCurrentArticle
              ? (audioIsPlaying ? t("common.nowPlaying") : t("common.paused"))
              : t("audio.audioNews");
          const playLabel = isPreparing
            ? t("audio.preparingShort")
            : isCurrentArticle && audioIsPlaying ? t("common.nowPlaying") : t("common.listen");
          const playAriaLabel = isCurrentArticle && audioIsPlaying ? t("common.pause") : t("common.listen");

          return (
            <article
              key={item.id}
              className={`kural-news-card kural-desktop-audio-card group flex w-[340px] shrink-0 flex-col overflow-hidden rounded-lg border p-5 transition-all duration-200 ease-out ${isCurrentArticle && audioIsPlaying ? "is-playing" : ""}`}
            >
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

              <h3 className="kural-news-headline mt-3 text-[21px] font-black leading-snug text-foreground transition-colors line-clamp-3 group-hover:text-accent">
                  {getArticleHeadlineText(item, language)}
              </h3>

              <p className="kural-news-summary mt-3 text-[15px] leading-6 text-foreground-secondary/80 line-clamp-3">
                {getArticleDisplayText(item, language)}
              </p>

              <div className="notranslate mt-auto pt-6" translate="no">
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => handleListen(item)}
                    className="kural-desktop-play-button cursor-pointer"
                    aria-label={playAriaLabel}
                    title={playAriaLabel}
                  >
                    {isPreparing ? <PrepEqualizer /> : isCurrentArticle && audioIsPlaying ? <AudioLines size={16} /> : <Play size={15} fill="currentColor" />}
                    {playLabel}
                  </button>

                  <NewsCardActionsMenu item={item} language={language} />
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export default function CategoryStrips() {
  const allArticles = useNewsStore((s) => s.articles);
  const category = useNewsStore((s) => s.categoryFilter);
  const articles = useMemo(() => category ? allArticles.filter((item) => item.category === category) : allArticles, [allArticles, category]);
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
