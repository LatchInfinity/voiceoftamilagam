"use client";

import { useMemo } from "react";
import { motion } from "framer-motion";
import { Play, Clock, ExternalLink, Volume2 } from "lucide-react";
import { useNewsStore } from "@/store/news-store";
import { useAppStore } from "@/store/app-store";
import { useAudioStore } from "@/store/audio-store";
import { getArticleHeadlineText, getArticleDisplayText, getCategoryDisplayText, getArticleContentText } from "@/lib/news-text";
import { NEWS_NARRATION_DURATION_LABEL } from "@/lib/audio-duration";
import { useLanguage } from "@/components/language-provider";
import { getCategoryGradient } from "@/lib/category-gradients";
import NewsReactions from "@/components/news-reactions";
import NewsIllustration from "@/components/news-illustration";
import { PrepEqualizer } from "@/components/audio/narration-prep-card";
import FeedStatus from "./feed-status";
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

export default function TopStory() {
  const allArticles = useNewsStore((s) => s.articles);
  const category = useNewsStore((s) => s.categoryFilter);
  const articles = useMemo(() => category ? allArticles.filter((item) => item.category === category) : allArticles, [allArticles, category]);
  const { playNews } = useAppStore();
  const setAudioLanguage = useAudioStore((s) => s.setLanguage);
  const audioArticleId = useAudioStore((s) => s.articleId);
  const audioIsLoading = useAudioStore((s) => s.isLoading);
  const { language, t, category: categoryLabel, date } = useLanguage();

  const top = useMemo(() => {
    const breaking = articles.filter((n) => n.isBreaking || n.retention === "breaking");
    return (breaking.length > 0 ? breaking : [...articles]).sort(
      (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
    )[0];
  }, [articles]);

  const handleListen = () => {
    if (!top) return;
    setAudioLanguage(language);
    const queued = toQueueItem(top);
    playNews(queued, 0, [queued]);
  };

  if (!top) return <FeedStatus />;

  const gradient = getCategoryGradient(top.category);
  const isPreparing = audioIsLoading && audioArticleId === top.id;

  return (
    <section className="border-b border-border">
      <div className="max-w-7xl mx-auto px-4 py-6 sm:py-8">
        <motion.div
          key={top.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.4 }}
          className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8"
        >
          <div
            className="relative aspect-[16/9] min-h-[280px] overflow-hidden rounded-lg border border-border lg:aspect-auto lg:h-full"
            style={{ background: gradient.background }}
          >
            <NewsIllustration item={top} priority className="kl-kenburns" />
            {top.category && (
              <span
                className="absolute left-3 top-3 inline-flex items-center rounded px-2 py-1 text-[9px] font-black uppercase tracking-[0.12em] text-white shadow-sm"
                style={{ background: gradient.badge }}
              >
                {categoryLabel(top.category) || getCategoryDisplayText(top.category, language)}
              </span>
            )}
            <span
              className="absolute bottom-3 left-3 rounded-full bg-white/70 px-3 py-1 text-[10px] font-bold backdrop-blur-sm"
              style={{ color: gradient.ink }}
            >
              {top.source || t("common.news")}
            </span>
          </div>

          <div className="flex flex-col justify-center gap-4">
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-foreground-secondary/60">
              {top.source && <span>{top.source}</span>}
              <span className="w-1 h-1 rounded-full bg-foreground-secondary/30" />
              <span className="flex items-center gap-1">
                <Clock size={10} />
                {date(top.publishedAt, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
              </span>
            </div>

            <h1 className="kural-news-headline text-2xl sm:text-3xl lg:text-4xl font-black leading-tight text-foreground">
              {getArticleHeadlineText(top, language)}
            </h1>

            <p className="kural-news-summary text-sm leading-7 text-foreground-secondary/80 line-clamp-3">
              {getArticleDisplayText(top, language)}
            </p>

            <NewsReactions articleId={top.id} compact className="pt-1" />

            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-border">
              <button
                onClick={handleListen}
                disabled={isPreparing}
                aria-busy={isPreparing}
                className="inline-flex items-center gap-2 rounded-sm bg-red-600 px-5 py-2.5 text-xs font-black uppercase tracking-[0.12em] text-white hover:bg-red-700 transition-colors disabled:cursor-progress disabled:hover:bg-red-600"
              >
                {isPreparing ? <PrepEqualizer /> : <Play size={14} fill="currentColor" />}
                {isPreparing ? t("audio.preparingShort") : t("common.listenNow")}
              </button>
              {top.sourceUrl && (
                <a
                  href={top.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-sm border border-border px-5 py-2.5 text-xs font-black uppercase tracking-[0.12em] text-foreground-secondary hover:text-foreground hover:border-foreground/30 transition-colors"
                >
                  <ExternalLink size={14} />
                  {t("common.openArticle")}
                </a>
              )}
              <span className="flex items-center gap-1.5 text-[10px] text-foreground-secondary/50">
                <Volume2 size={12} />
                {NEWS_NARRATION_DURATION_LABEL}
              </span>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
