"use client";
import { useState, useCallback, useEffect, useRef, useMemo, memo } from "react";
import { motion, AnimatePresence, animate, useMotionValue, useReducedMotion, useTransform } from "framer-motion";
import { Bookmark, BookmarkCheck, ChevronLeft, ChevronRight, ExternalLink, Heart, Languages, Newspaper, Share2, Star, ThumbsUp, TrendingUp, Volume2, X } from "lucide-react";
import { useAppStore } from "@/store/app-store";
import { NEWS_PREVIEW_DURATION_SECONDS, useAudioStore } from "@/store/audio-store";
import { useUserStore } from "@/store/user-store";
import { getCurrentEdition } from "@/lib/editions";
import { useNewsStore } from "@/store/news-store";
import DeskEnvironment, { SunMoon, DeskCalendar } from "@/components/newspaper/desk-items";
import { useLanguage } from "@/components/language-provider";
import { getCategoryGradient } from "@/lib/category-gradients";
import { getArticleContentText, getArticleDisplayText, getArticleHeadlineText } from "@/lib/news-text";
import type { NewsItem, ReactionType } from "@/types";
import type { QueueItem } from "@/lib/audio-engine";
import NewsIllustration from "@/components/news-illustration";

const CLOSE_DURATION = 520;
const OPEN_DURATION = 640;

function publishedTimeValue(item: NewsItem): number {
  const value = new Date(item.publishedAt).getTime();
  return Number.isFinite(value) ? value : 0;
}

function resolveNewspaperArticles(liveArticles: NewsItem[]): NewsItem[] {
  const seen = new Map<string, NewsItem>();
  for (const item of liveArticles) {
    if (item.retention === "archived") continue;
    if (!seen.has(item.id)) seen.set(item.id, item);
  }
  return Array.from(seen.values()).sort((a, b) => publishedTimeValue(b) - publishedTimeValue(a));
}

const NewspaperThumbnail = memo(function NewspaperThumbnail({
  article,
  aspectRatio = "16/9",
  showCategoryLabel = false,
  editionAccent,
}: {
  article: NewsItem;
  isActive: boolean;
  aspectRatio?: string;
  showCategoryLabel?: boolean;
  editionAccent?: string;
}) {
  const { category: translateCategory } = useLanguage();
  const gradient = getCategoryGradient(article.category);

  return (
    <div
      className="relative w-full overflow-hidden rounded-sm"
      style={{ aspectRatio, background: gradient.background }}
    >
      <NewsIllustration item={article} />
      <span
        className="absolute right-2 top-2 rounded px-1.5 py-0.5 text-[8px] font-black uppercase tracking-[0.08em] text-white shadow-sm"
        style={{ background: gradient.badge }}
      >
        {translateCategory(article.category)}
      </span>
      <span
        className="absolute bottom-2 left-2 h-1.5 w-10 rounded-full"
        style={{ background: `linear-gradient(90deg, ${gradient.accent}, ${gradient.secondary})` }}
        aria-hidden="true"
      />
      {showCategoryLabel && editionAccent && (
        <span
          className="absolute bottom-2 left-14 text-[8px] font-bold text-white px-1.5 py-0.5 rounded-sm z-10"
          style={{ background: `${editionAccent}cc` }}
        >
          {translateCategory(article.category)}
        </span>
      )}
    </div>
  );
});

const reactionIcons: Record<ReactionType, React.ReactNode> = {
  like: <ThumbsUp size={14} />,
  love: <Heart size={14} />,
  trending: <TrendingUp size={14} />,
  celebrate: <Star size={14} />,
  helpful: <ThumbsUp size={14} />,
};

const reactionColors: Record<ReactionType, string> = {
  like: "#2563eb",
  love: "#e11d48",
  trending: "#0f766e",
  celebrate: "#d97706",
  helpful: "#64748b",
};

const newspaperReactionTypes = ["like", "love"] as const satisfies readonly ReactionType[];
const mobileNewspaperReactionTypes = newspaperReactionTypes;

/** Seconds one leaf takes to travel from one side of the spine to the other. */
const PAGE_TURN_DURATION = 0.95;
/** Slow lift off the page, quick swing through the middle, soft landing. */
const PAGE_TURN_EASE: [number, number, number, number] = [0.42, 0.02, 0.18, 1];
const SPREAD_PAGE_HEIGHT = "min(82vh, 840px)";

function readingTimeFor(text: string, language: "ta" | "en"): string {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.ceil(words / 180));
  if (language === "ta") return `${minutes} நிமிட வாசிப்பு`;
  return `${minutes} min read`;
}

function truncateAtSentence(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  const clipped = value.slice(0, maxLength);
  const boundary = Math.max(
    clipped.lastIndexOf("."),
    clipped.lastIndexOf("!"),
    clipped.lastIndexOf("?"),
    clipped.lastIndexOf("।"),
    clipped.lastIndexOf(" "),
  );
  return `${clipped.slice(0, boundary > 260 ? boundary : maxLength).trim()}...`;
}

function mobileArticleUrl(articleId: string): string {
  if (typeof window === "undefined") return "";
  const url = new URL(window.location.href);
  url.searchParams.set("view", "newspaper");
  url.searchParams.set("article", articleId);
  return url.toString();
}

function getUrlArticleId(): string | null {
  if (typeof window === "undefined") return null;
  const url = new URL(window.location.href);
  return url.searchParams.get("article") || url.searchParams.get("news");
}

function toNewspaperQueueItem(item: NewsItem): QueueItem {
  return {
    id: item.id,
    headline: item.headline,
    englishHeadline: item.englishHeadline,
    imageUrl: item.imageUrl,
    aiImageUrl: item.aiImageUrl,
    tamilSummary: item.tamilSummary,
    englishSummary: item.englishSummary,
    content: item.content,
    source: item.source,
    sourceUrl: item.sourceUrl,
    category: item.category,
    publishedAt: item.publishedAt,
  };
}

function isMobileViewport(): boolean {
  return typeof window !== "undefined" && window.innerWidth < 768;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest("button,a,input,textarea,select,[role='button']"));
}

function PaperTexture() {
  return (
    <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 0 }}>
      <div className="absolute inset-0 opacity-[0.015]"
        style={{
          backgroundImage: [
            `repeating-linear-gradient(0deg, transparent, transparent 1px, rgba(0,0,0,0.03) 1px, rgba(0,0,0,0.03) 2px)`,
            `repeating-linear-gradient(90deg, transparent, transparent 2px, rgba(0,0,0,0.015) 2px, rgba(0,0,0,0.015) 3px)`,
          ].join(", "),
        }}
      />
    </div>
  );
}

const KURAL_NEWSROOM_BACKGROUND_SRC = "/images/newspaper/kural-newsroom-background.png";

function DecorativeNewspaperBackdrop({ mood }: { mood: "desk" | "landing" | "mobile" }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (reduceMotion || typeof window === "undefined" || !window.matchMedia("(pointer: fine)").matches) return;

    let frame = 0;
    const handlePointerMove = (event: PointerEvent) => {
      if (frame) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const node = containerRef.current;
        if (!node) return;
        const x = (event.clientX / window.innerWidth - 0.5) * 10;
        const y = (event.clientY / window.innerHeight - 0.5) * 7;
        const image = node.querySelector<HTMLElement>("[data-newsroom-bg]");
        if (image) image.style.transform = `translate3d(${x}px, ${y}px, 0) scale(1.035)`;
      });
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [reduceMotion]);

  const imageOpacity = mood === "mobile" ? 0.78 : mood === "landing" ? 0.96 : 0.9;
  const edgeShade = mood === "mobile" ? 0.34 : 0.18;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[1] overflow-hidden"
    >
      <img
        data-newsroom-bg
        src={KURAL_NEWSROOM_BACKGROUND_SRC}
        alt=""
        aria-hidden="true"
        loading="lazy"
        decoding="async"
        draggable={false}
        className="absolute inset-0 h-full w-full select-none object-cover object-center"
        style={{
          opacity: imageOpacity,
          filter: "saturate(1.03) contrast(1.03)",
          transform: "translate3d(0,0,0) scale(1.035)",
          willChange: reduceMotion ? "auto" : "transform",
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(ellipse at 50% 47%, transparent 0%, transparent 44%, rgba(13,8,5,${edgeShade}) 100%)`,
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          background: "radial-gradient(ellipse at 50% 32%, rgba(255,217,156,0.14) 0%, rgba(255,217,156,0.045) 28%, transparent 56%)",
        }}
      />
    </div>
  );
}

const PageCard = memo(function PageCard({
  article,
  isActive,
  edition,
  handlePlay,
  handleReaction,
  layout = "desktop",
  articleNumber,
  totalArticles,
  shareUrl,
  onClose,
  isAudioActive = false,
  isAudioLoading = false,
  isAudioPlaying = false,
  companionArticles = [],
}: {
  article: NewsItem;
  isActive: boolean;
  edition: ReturnType<typeof getCurrentEdition>;
  handlePlay: (item: NewsItem, language?: "ta" | "en") => void;
  handleReaction: (articleId: string, reaction: ReactionType) => void;
  layout?: "desktop" | "mobile";
  articleNumber?: number;
  totalArticles?: number;
  shareUrl?: string;
  onClose?: () => void;
  isAudioActive?: boolean;
  isAudioLoading?: boolean;
  isAudioPlaying?: boolean;
  companionArticles?: NewsItem[];
}) {
  const getReactionCounts = useAppStore(s => s.getReactionCounts);
  const getUserReaction = useAppStore(s => s.getUserReaction);
  const savedArticles = useAppStore(s => s.savedArticles);
  const saveArticle = useAppStore(s => s.saveArticle);
  const unsaveArticle = useAppStore(s => s.unsaveArticle);
  const addToast = useAppStore(s => s.addToast);
  const username = useUserStore(s => s.currentUser?.username || "anonymous");
  const updateDailyTask = useUserStore(s => s.updateDailyTaskProgress);
  const setAudioLanguage = useAudioStore(s => s.setLanguage);
  const { language, interfaceLanguage, t, category: translateCategory, date, time } = useLanguage();

  const counts = getReactionCounts(article.id);
  const totalReactions = newspaperReactionTypes.reduce((total, reaction) => total + (counts[reaction] || 0), 0);
  const activeReaction = getUserReaction(article.id, username);
  const isSaved = savedArticles.includes(article.id);
  const headline = getArticleHeadlineText(article, language);
  const summary = getArticleDisplayText(article, language);
  const fullArticle = getArticleContentText(article, language);
  const [articleExpanded, setArticleExpanded] = useState(false);
  const visibleArticle = articleExpanded ? fullArticle : truncateAtSentence(fullArticle, 920);
  const hasMoreArticle = fullArticle.length > visibleArticle.length;
  const listenLabel = isAudioActive && isAudioLoading ? t("common.loading") : isAudioActive && isAudioPlaying ? t("common.playing") : t("common.listen");

  const handleShare = async () => {
    updateDailyTask("share-article", 1);
    const url = shareUrl || article.sourceUrl || (typeof window !== "undefined" ? window.location.href : "");
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title: headline, text: summary, url });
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
  };

  const handleSave = () => {
    if (isSaved) {
      unsaveArticle(article.id);
      addToast(t("toasts.articleRemoved"));
      return;
    }

    saveArticle(article.id);
    addToast(t("toasts.articleSaved"));
    updateDailyTask("save-articles", 1);
  };

  if (layout === "mobile") {
    return (
      <article
        className="relative h-[100dvh] overflow-hidden rounded-none bg-white"
        style={{
          fontFamily: "'Noto Sans Tamil', Georgia, serif",
          boxShadow: isActive ? `inset 0 0 0 1px ${edition.accent}30` : "none",
          contain: "layout style paint",
        }}
      >
        <PaperTexture />
        <div className="absolute inset-0 z-[1] flex flex-col">
          <div
            className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2 pt-[calc(0.8rem+env(safe-area-inset-top))]"
            style={{ borderBottom: "1px solid #e8e1d6" }}
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="max-w-[44vw] truncate rounded-sm px-2 py-1 text-[9px] font-bold uppercase tracking-[0.12em] text-white" style={{ background: edition.accent }}>
                  {translateCategory(article.category)}
                </span>
                {articleNumber && totalArticles ? (
                  <span className="shrink-0 text-[10px] font-semibold" style={{ color: "#8a8175" }}>
                    {articleNumber}/{totalArticles}
                  </span>
                ) : null}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  setAudioLanguage(language);
                  handlePlay(article, language);
                }}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-sm px-3 text-[11px] font-bold text-white"
                style={{ background: isAudioActive ? "#1f2937" : edition.accent }}
                aria-label={t("common.listen")}
              >
                <Volume2 size={13} className={isAudioActive && isAudioLoading ? "animate-pulse" : ""} />
                {listenLabel}
              </button>
              {onClose ? (
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    onClose();
                  }}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-black/10 bg-white text-[#6d6258] shadow-sm"
                  aria-label={t("common.close")}
                >
                  <X size={15} />
                </button>
              ) : null}
            </div>
          </div>

          <div
            className="flex-1 overflow-y-auto px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-4"
            style={{ WebkitOverflowScrolling: "touch", overscrollBehavior: "contain" }}
          >
            <h1 className="text-[25px] font-black leading-[1.18] tracking-normal" style={{ color: "#171717" }}>
              {headline}
            </h1>

            <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold" style={{ color: "#776f65" }}>
              {article.sourceUrl ? (
                <a
                  href={article.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 underline-offset-2 hover:underline"
                  style={{ color: edition.accent }}
                >
                  <span>{article.source}</span>
                  <ExternalLink size={11} />
                </a>
              ) : (
                <span>{article.source}</span>
              )}
              <span>{date(article.publishedAt, { day: "numeric", month: "short", year: "numeric" })}</span>
              <span>{time(article.publishedAt)}</span>
              <span>{readingTimeFor(fullArticle, interfaceLanguage)}</span>
            </div>

            <div className="mt-4 overflow-hidden rounded-sm">
              <NewspaperThumbnail article={article} isActive={isActive} aspectRatio="16/10" />
            </div>

            {summary && summary !== fullArticle ? (
              <p className="mt-4 border-l-2 pl-3 text-[13px] font-semibold leading-relaxed" style={{ borderColor: `${edition.accent}66`, color: "#4f4a43" }}>
                {summary}
              </p>
            ) : null}

            <div className="mt-5 text-[15px] leading-[1.85]" style={{ color: "#292521" }}>
              {visibleArticle.split(/\n+/).filter(Boolean).map((paragraph, index) => (
                <p key={`${article.id}-p-${index}`} className="mb-4">
                  {paragraph}
                </p>
              ))}
            </div>

            {hasMoreArticle ? (
              <button
                type="button"
                onClick={() => setArticleExpanded((expanded) => !expanded)}
                className="mb-5 rounded-sm border px-3 py-2 text-[12px] font-bold"
                style={{ borderColor: `${edition.accent}55`, color: edition.accent, background: `${edition.accent}08` }}
              >
                    {articleExpanded ? t("common.showLess") : t("common.showMore")}
              </button>
            ) : null}

            <div className="mt-2 border-t pt-3" style={{ borderColor: "#e8e1d6" }}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-1">
                  {mobileNewspaperReactionTypes.map(r => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => handleReaction(article.id, r)}
                      className="grid h-9 w-9 place-items-center rounded-sm transition-colors"
                      style={{
                        color: activeReaction === r ? reactionColors[r] : "#948b80",
                        background: activeReaction === r ? `${reactionColors[r]}12` : "#f7f2ea",
                      }}
                      title={t(`newspaper.reactions.${r}`)}
                      aria-label={t(`newspaper.reactions.${r}`)}
                    >
                      {reactionIcons[r]}
                    </button>
                  ))}
                  {totalReactions > 0 && (
                    <span className="ml-1 text-[11px] font-bold" style={{ color: "#8a8175" }}>{totalReactions}</span>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => { void handleShare(); }}
                    className="grid h-9 w-9 place-items-center rounded-sm"
                    style={{ color: "#7d746a", background: "#f7f2ea" }}
                    title={t("common.share")}
                    aria-label={t("common.share")}
                  >
                    <Share2 size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={handleSave}
                    className="grid h-9 w-9 place-items-center rounded-sm"
                    style={{ color: isSaved ? edition.accent : "#7d746a", background: "#f7f2ea" }}
                    title={isSaved ? t("common.saved") : t("common.save")}
                    aria-label={isSaved ? t("common.saved") : t("common.save")}
                  >
                    {isSaved ? <BookmarkCheck size={15} style={{ fill: edition.accent }} /> : <Bookmark size={15} />}
                  </button>
                </div>
              </div>
            </div>

          </div>
        </div>
      </article>
    );
  }

  return (
    <div
      className="relative overflow-hidden rounded-[1px] flex flex-col"
      style={{
        flex: 1, height: "min(82vh, 840px)",
        background: "#ffffff",
        transition: "box-shadow 0.35s ease, border-color 0.35s ease",
        boxShadow: isActive
          ? `0 0 0 1px rgba(230,170,60,0.3), 0 0 20px rgba(230,170,60,0.15), 0 4px 24px rgba(0,0,0,0.08)`
          : "0 4px 20px rgba(0,0,0,0.06)",
        borderLeft: isActive ? "3px solid rgba(230,170,60,0.8)" : "3px solid transparent",
        willChange: "transform",
        transform: "translateZ(0)",
        contain: "layout style paint",
      }}
    >
      <PaperTexture />
      <div className="absolute inset-0 flex flex-col p-5" style={{ zIndex: 1, fontFamily: "var(--font-sans)" }}>
        <div className="flex items-center gap-2 mb-3 flex-shrink-0">
          <span className="px-2 py-1 text-[9px] font-bold text-white rounded-sm" style={{ background: edition.accent }}>
            {translateCategory(article.category)}
          </span>
          {isActive && (
            <div
              className="flex items-center gap-1 px-1.5 py-0.5 rounded-sm animate-fade-in"
              style={{ background: `${edition.accent}15`, animation: "fadeIn 0.3s ease-out" }}
            >
              <div className="flex items-end gap-[1.5px]" style={{ height: "12px" }}>
                {[1,2,3].map(i => (
                  <div key={i}
                    className="w-[2px] rounded-full equalizer-bar"
                    style={{
                      height: "12px",
                      background: edition.accent,
                      transformOrigin: "bottom",
                      animation: `equalizer 0.7s ease-in-out ${i * 0.12}s infinite`,
                    }}
                  />
                ))}
              </div>
              <span className="text-[9px] font-bold tracking-[0.3px]" style={{ color: edition.accent }}>{t("common.nowPlaying")}</span>
            </div>
          )}
        </div>

        <h3 className="kural-news-headline text-[19px] font-black leading-snug mb-3 line-clamp-2 flex-shrink-0" style={{ color: "#1a1a1a" }}>
          {headline}
        </h3>

        <div className="relative w-full mb-3 overflow-hidden rounded-sm flex-shrink-0">
          <NewspaperThumbnail article={article} isActive={isActive} aspectRatio="16/8" />
        </div>

        <div className="flex-1 min-h-0 overflow-hidden">
          <div className="flex h-full flex-col gap-3">
            <p className="kural-news-summary text-[13px] leading-relaxed line-clamp-4" style={{ color: "#46413b" }}>
              {summary}
            </p>

            {companionArticles.length > 0 && (
              <div className="grid min-h-0 flex-1 grid-cols-2 auto-rows-fr gap-2 overflow-hidden">
                {companionArticles.slice(0, 2).map((item) => {
                  const itemGradient = getCategoryGradient(item.category);
                  const itemHeadline = getArticleHeadlineText(item, language);
                  return (
                    <button
                      key={`${article.id}-brief-${item.id}`}
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        setAudioLanguage(language);
                        handlePlay(item, language);
                      }}
                      className="group flex h-full min-h-[118px] gap-2 overflow-hidden rounded-sm border p-2 text-left transition-colors hover:bg-[#fff7e8]"
                      style={{ borderColor: "#eadfcd", background: "#fffdf8" }}
                    >
                      <div
                        className="relative h-full w-[86px] shrink-0 overflow-hidden rounded-sm"
                        style={{ background: itemGradient.background }}
                      >
                        <NewsIllustration item={item} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="inline-flex rounded-sm px-1.5 py-0.5 text-[8px] font-black uppercase text-white" style={{ background: itemGradient.badge }}>
                          {translateCategory(item.category)}
                        </span>
                        <p className="kural-news-headline mt-1 line-clamp-3 text-[11px] font-bold leading-snug" style={{ color: "#2b2722" }}>
                          {itemHeadline}
                        </p>
                        <span className="mt-1 inline-flex items-center gap-1 text-[9px] font-bold" style={{ color: edition.accent }}>
                          <Volume2 size={11} />
                          {t("newspaper.listenLabel")}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="pt-3 pb-1 flex-shrink-0" style={{ borderTop: "1px solid #e8e8e8" }}>
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              {article.sourceUrl ? (
                <a
                  href={article.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[10px] font-semibold"
                  style={{ color: "#888" }}
                  title={t("common.originalSource")}
                >
                  <span>{article.source}</span>
                  <ExternalLink size={11} />
                </a>
              ) : (
                <span className="text-[10px] font-semibold" style={{ color: "#888" }}>{article.source}</span>
              )}
              <span className="text-[9px] font-medium" style={{ color: "#aaa" }}>{date(article.publishedAt, { day: "numeric", month: "short" })}</span>
            </div>
            {!isActive && (
              <button onClick={() => {
                setAudioLanguage(language);
                handlePlay(article, language);
              }}
                className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold text-white rounded-sm cursor-pointer shadow-sm"
                style={{ background: edition.accent }}>
                <Volume2 size={14} /> {t("newspaper.listenLabel")}
              </button>
            )}
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1">
              {newspaperReactionTypes.map(r => (
                <button
                  key={r}
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    handleReaction(article.id, r);
                  }}
                  className="grid h-8 w-8 place-items-center rounded-full border transition-colors cursor-pointer"
                  style={{
                    color: activeReaction === r ? reactionColors[r] : "#8b8277",
                    background: activeReaction === r ? `${reactionColors[r]}12` : "#fffdf8",
                    borderColor: activeReaction === r ? `${reactionColors[r]}45` : "#ece4d8",
                  }}
                  title={t(`newspaper.reactions.${r}`)}
                  aria-label={t(`newspaper.reactions.${r}`)}
                >
                  {reactionIcons[r]}
                </button>
              ))}
              {totalReactions > 0 && (
                <span className="text-[10px] font-semibold ml-0.5" style={{ color: "#999" }}>{totalReactions}</span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => { void handleShare(); }}
                className="grid h-8 w-8 place-items-center rounded-sm transition-colors cursor-pointer"
                style={{ color: "#999" }}
                title={t("common.share")}
                aria-label={t("common.share")}
              >
                <Share2 size={14} />
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="grid h-8 w-8 place-items-center rounded-sm transition-colors cursor-pointer"
                style={{ color: isSaved ? edition.accent : "#999" }}
                title={isSaved ? t("common.saved") : t("common.save")}
                aria-label={isSaved ? t("common.saved") : t("common.save")}
              >
                {isSaved ? <BookmarkCheck size={14} style={{ fill: edition.accent }} /> : <Bookmark size={14} />}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

export function MobileNewspaperView() {
  const liveArticles = useNewsStore(s => s.articles);
  const setReaction = useAppStore(s => s.setReaction);
  const removeReaction = useAppStore(s => s.removeReaction);
  const getUserReaction = useAppStore(s => s.getUserReaction);
  const setActiveNav = useAppStore(s => s.setActiveNav);
  const setNewspaperAudioMode = useAppStore(s => s.setNewspaperAudioMode);
  const audioArticleId = useAudioStore(s => s.articleId);
  const audioIsLoading = useAudioStore(s => s.isLoading);
  const audioIsPlaying = useAudioStore(s => s.isPlaying);
  const audioIsPopupOpen = useAudioStore(s => s.isPopupOpen);
  const playAudio = useAudioStore(s => s.play);
  const setAudioLanguage = useAudioStore(s => s.setLanguage);
  const setPreviewMode = useAudioStore(s => s.setPreviewMode);
  const setAudioTrack = useAudioStore(s => s.setTrack);
  const setAudioPopupOpen = useAudioStore(s => s.setPopupOpen);
  const { language, setLanguage, t } = useLanguage();
  const currentUser = useUserStore(s => s.currentUser);
  const edition = getCurrentEdition();
  const newsData = useMemo(() => resolveNewspaperArticles(liveArticles), [liveArticles]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const touchRef = useRef({
    startX: 0,
    startY: 0,
    dx: 0,
    dy: 0,
    intent: "undecided" as "undecided" | "horizontal" | "vertical",
  });
  const currentIndexRef = useRef(0);
  const newsDataRef = useRef(newsData);
  const didWriteInitialUrl = useRef(false);
  const sectionRef = useRef<HTMLElement | null>(null);
  const username = currentUser?.username || "anonymous";

  useEffect(() => {
    newsDataRef.current = newsData;
  }, [newsData]);

  useEffect(() => {
    currentIndexRef.current = currentIndex;
  }, [currentIndex]);

  const writeArticleHistory = useCallback((articleId: string, mode: "push" | "replace" = "push") => {
    if (!isMobileViewport() || !articleId) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("article") === articleId && url.searchParams.get("view") === "newspaper") return;
    url.searchParams.set("view", "newspaper");
    url.searchParams.set("article", articleId);
    window.history[mode === "push" ? "pushState" : "replaceState"](
      { kuralMobileNewspaper: true, articleId },
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }, []);

  const blurFocusedArticleControl = useCallback(() => {
    if (typeof document === "undefined") return;
    const activeElement = document.activeElement;
    if (!(activeElement instanceof HTMLElement)) return;
    const activeSlide = activeElement.closest("[data-article-id]");
    if (activeSlide && sectionRef.current?.contains(activeSlide)) {
      activeElement.blur();
    }
  }, []);

  const goToIndex = useCallback((nextIndex: number, historyMode: "push" | "replace" | "none" = "push") => {
    const bounded = Math.max(0, Math.min(nextIndex, newsDataRef.current.length - 1));
    if (bounded === currentIndexRef.current || newsDataRef.current.length === 0) return;
    blurFocusedArticleControl();
    currentIndexRef.current = bounded;
    setCurrentIndex(bounded);
    const nextArticle = newsDataRef.current[bounded];
    if (nextArticle && historyMode !== "none") writeArticleHistory(nextArticle.id, historyMode);
  }, [blurFocusedArticleControl, writeArticleHistory]);

  const handlePlay = useCallback((item: NewsItem, language: "ta" | "en" = "ta") => {
    setPreviewMode(true, NEWS_PREVIEW_DURATION_SECONDS);
    setAudioLanguage(language);
    setAudioPopupOpen(false);

    if (audioArticleId === item.id) {
      if (!audioIsPlaying) playAudio();
      setNewspaperAudioMode(true);
      return;
    }

    const queue = newsData.map(toNewspaperQueueItem);
    const queueIndex = Math.max(0, queue.findIndex((article) => article.id === item.id));
    const track = toNewspaperQueueItem(item);
    setAudioTrack(track, { index: queueIndex, queue, language, openPopup: false });
    setActiveNav("newspaper-view");
    setNewspaperAudioMode(true);
  }, [audioArticleId, audioIsPlaying, newsData, playAudio, setActiveNav, setAudioLanguage, setAudioPopupOpen, setAudioTrack, setNewspaperAudioMode, setPreviewMode]);

  const languageLabel = language === "ta" ? t("language.switchToEnglish") : t("language.switchToTamil");
  const toggleNewspaperLanguage = useCallback(() => {
    const next = language === "ta" ? "en" : "ta";
    setLanguage(next);
    setAudioLanguage(next);
  }, [language, setAudioLanguage, setLanguage]);

  const handleReactionFn = useCallback((articleId: string, reaction: ReactionType) => {
    const active = getUserReaction(articleId, username);
    if (active === reaction) removeReaction(articleId);
    else setReaction(articleId, reaction);
  }, [getUserReaction, username, removeReaction, setReaction]);

  useEffect(() => {
    if (!isMobileViewport() || newsData.length === 0) return;
    const articleId = getUrlArticleId();
    const urlIndex = articleId ? newsData.findIndex((article) => article.id === articleId) : -1;
    if (urlIndex >= 0) {
      currentIndexRef.current = urlIndex;
      queueMicrotask(() => setCurrentIndex(urlIndex));
      didWriteInitialUrl.current = true;
      return;
    }
    if (!didWriteInitialUrl.current) {
      didWriteInitialUrl.current = true;
      writeArticleHistory(newsData[0].id, "push");
    }
  }, [newsData, writeArticleHistory]);

  useEffect(() => {
    if (!isMobileViewport()) return;
    const handlePopState = () => {
      if (!isMobileViewport()) return;
      const articleId = getUrlArticleId();
      if (!articleId) return;
      const nextIndex = newsDataRef.current.findIndex((article) => article.id === articleId);
      if (nextIndex >= 0) goToIndex(nextIndex, "none");
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [goToIndex]);

  useEffect(() => {
    if (currentIndex >= newsData.length && newsData.length > 0) {
      goToIndex(newsData.length - 1, "replace");
    }
  }, [currentIndex, goToIndex, newsData.length]);

  const handleTouchStart = (event: React.TouchEvent<HTMLElement>) => {
    if (event.touches.length !== 1) return;
    if (isInteractiveTarget(event.target)) return;
    const touch = event.touches[0];
    touchRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      dx: 0,
      dy: 0,
      intent: "undecided",
    };
    setIsDragging(true);
  };

  const handleTouchMove = (event: React.TouchEvent<HTMLElement>) => {
    if (event.touches.length !== 1) return;
    if (isInteractiveTarget(event.target)) return;
    const touch = event.touches[0];
    const state = touchRef.current;
    state.dx = touch.clientX - state.startX;
    state.dy = touch.clientY - state.startY;
    const absX = Math.abs(state.dx);
    const absY = Math.abs(state.dy);

    if (state.intent === "undecided" && (absX > 8 || absY > 8)) {
      state.intent = absX > absY * 1.28 ? "horizontal" : "vertical";
    }

    if (state.intent !== "horizontal") return;
    const atStart = currentIndexRef.current === 0 && state.dx > 0;
    const atEnd = currentIndexRef.current === newsDataRef.current.length - 1 && state.dx < 0;
    const resistance = atStart || atEnd ? 0.32 : 1;
    setDragX(Math.max(-110, Math.min(110, state.dx * resistance)));
  };

  const handleTouchEnd = (event?: React.TouchEvent<HTMLElement>) => {
    if (event && isInteractiveTarget(event.target)) {
      setIsDragging(false);
      setDragX(0);
      touchRef.current.intent = "undecided";
      return;
    }
    const state = touchRef.current;
    setIsDragging(false);
    setDragX(0);
    if (state.intent !== "horizontal") return;
    const absX = Math.abs(state.dx);
    const absY = Math.abs(state.dy);
    if (absX < 54 || absX < absY * 1.35) return;
    if (state.dx < 0) goToIndex(currentIndexRef.current + 1);
    else goToIndex(currentIndexRef.current - 1);
  };

  if (newsData.length === 0) {
    return (
      <div className="grid h-[100dvh] place-items-center bg-white px-6 text-center">
        <div>
          <Newspaper className="mx-auto mb-3" size={34} style={{ color: edition.accent }} />
          <p className="text-sm font-bold text-foreground-secondary">{t("newspaper.noArticles")}</p>
        </div>
      </div>
    );
  }

  return (
    <section
      ref={sectionRef}
      className="fixed inset-0 z-[80] overflow-hidden bg-[#f5f1ea] notranslate"
      translate="no"
      style={{ touchAction: "pan-y" }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      <div className="pointer-events-none absolute inset-0 z-0" style={{ background: `radial-gradient(ellipse at 50% 0%, ${edition.accent}12 0%, transparent 58%)` }} />
      <DecorativeNewspaperBackdrop mood="mobile" />

      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          toggleNewspaperLanguage();
        }}
        onPointerDown={(event) => event.stopPropagation()}
        onTouchStart={(event) => event.stopPropagation()}
        className="fixed left-4 z-[5] inline-flex h-10 items-center gap-2 rounded-full bg-white/90 px-3 text-[11px] font-black text-[#5f574f] shadow-lg backdrop-blur"
        style={{
          bottom: audioArticleId && !audioIsPopupOpen
            ? "calc(4.85rem + env(safe-area-inset-bottom))"
            : "calc(0.85rem + env(safe-area-inset-bottom))",
        }}
        aria-label={languageLabel}
        title={languageLabel}
      >
        <Languages size={14} />
        {language === "ta" ? t("language.tamil") : t("language.english")}
      </button>

      <div
        className="relative z-[1] flex h-full will-change-transform"
        style={{
          width: `${newsData.length * 100}vw`,
          transform: `translate3d(${dragX}px, 0, 0) translateX(${-currentIndex * 100}vw)`,
          transition: isDragging ? "none" : "transform 300ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        {newsData.map((article, index) => (
          <div
            key={article.id}
            className="h-[100dvh] w-screen shrink-0 overflow-hidden"
            data-article-id={article.id}
            data-active={index === currentIndex ? "true" : "false"}
            aria-hidden={index !== currentIndex}
            style={{ pointerEvents: index === currentIndex ? "auto" : "none" }}
          >
            <PageCard
              article={article}
              isActive={index === currentIndex}
              edition={edition}
              handlePlay={handlePlay}
              handleReaction={handleReactionFn}
              layout="mobile"
              articleNumber={index + 1}
              totalArticles={newsData.length}
              shareUrl={mobileArticleUrl(article.id)}
              onClose={() => setActiveNav("home")}
              isAudioActive={audioArticleId === article.id}
              isAudioLoading={audioArticleId === article.id && audioIsLoading}
              isAudioPlaying={audioArticleId === article.id && audioIsPlaying}
            />
          </div>
        ))}
      </div>

      <div
        className="pointer-events-none fixed left-1/2 z-[4] flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-white/85 px-2.5 py-1.5 shadow-lg backdrop-blur"
        style={{
          bottom: audioArticleId && !audioIsPopupOpen
            ? "calc(4.85rem + env(safe-area-inset-bottom))"
            : "calc(0.85rem + env(safe-area-inset-bottom))",
        }}
      >
        {newsData.slice(Math.max(0, currentIndex - 2), Math.min(newsData.length, currentIndex + 3)).map((article) => {
          const index = newsData.findIndex((item) => item.id === article.id);
          return (
            <span
              key={article.id}
              className="block h-1.5 rounded-full"
              style={{
                width: index === currentIndex ? 18 : 6,
                background: index === currentIndex ? edition.accent : "rgba(80,70,60,0.24)",
                transition: "width 300ms ease, background 300ms ease",
              }}
            />
          );
        })}
      </div>
    </section>
  );
}

interface SpreadPageData {
  article: NewsItem | null;
  companions: NewsItem[];
}

interface SpreadTurn {
  from: number;
  to: number;
  dir: 1 | -1;
}

function getSpreadPages(newsData: NewsItem[], spreadIndex: number): { left: SpreadPageData; right: SpreadPageData } {
  const left = newsData[spreadIndex * 2] ?? null;
  const right = newsData[spreadIndex * 2 + 1] ?? null;
  const visibleArticleIds = new Set([left?.id, right?.id].filter((id): id is string => Boolean(id)));
  const relatedArticlesFor = (startIndex: number): NewsItem[] =>
    [...newsData.slice(startIndex), ...newsData.slice(0, startIndex)]
      .filter((item) => !visibleArticleIds.has(item.id))
      .slice(0, 4);

  return {
    left: { article: left, companions: left ? relatedArticlesFor(spreadIndex * 2 + 2) : [] },
    right: { article: right, companions: right ? relatedArticlesFor(spreadIndex * 2 + 4) : [] },
  };
}

function SpreadPage({ page, activeArticleId, edition, handlePlay, handleReactionFn }: {
  page: SpreadPageData;
  activeArticleId: string | null;
  edition: ReturnType<typeof getCurrentEdition>;
  handlePlay: (item: NewsItem, language?: "ta" | "en") => void;
  handleReactionFn: (articleId: string, reaction: ReactionType) => void;
}) {
  const { t } = useLanguage();

  if (!page.article) {
    return (
      <div className="relative flex flex-1 items-center justify-center overflow-hidden rounded-[1px]"
        style={{ height: SPREAD_PAGE_HEIGHT, background: "#f5f5f0" }}
      >
        <PaperTexture />
        <span className="text-[9px] font-medium tracking-wider" style={{ color: "#ccc" }}>— {t("newspaper.endOfEdition")} —</span>
      </div>
    );
  }

  return (
    <PageCard
      article={page.article}
      isActive={activeArticleId === page.article.id}
      edition={edition}
      handlePlay={handlePlay}
      handleReaction={handleReactionFn}
      companionArticles={page.companions}
    />
  );
}

/**
 * One sheet of newsprint swinging over the spine. It mounts for a single turn,
 * drives every transform and shadow from one progress value (0 = flat on the
 * page it leaves, 1 = flat on the page it lands on) and reports when it lands.
 */
function PageTurnLeaf({ dir, front, back, onComplete }: {
  dir: 1 | -1;
  front: React.ReactNode;
  back: React.ReactNode;
  onComplete: () => void;
}) {
  const progress = useMotionValue(0);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    let active = true;
    const controls = animate(progress, 1, { duration: PAGE_TURN_DURATION, ease: PAGE_TURN_EASE });
    controls.finished.then(
      () => { if (active) onCompleteRef.current(); },
      () => undefined,
    );
    return () => {
      active = false;
      controls.stop();
    };
  }, [progress]);

  // Forward turns hinge the right page on its left edge and swing it over to
  // the left (negative rotateY); backward turns mirror that.
  const rotateY = useTransform(progress, (value) => value * -180 * dir);
  // The sheet lifts toward the reader in the middle of the swing...
  const lift = useTransform(progress, [0, 0.5, 1], [0, 64, 0]);
  // ...and its free edge sags behind the spine like soft newsprint.
  const sag = useTransform(progress, [0, 0.3, 0.68, 1], [0, 2.6 * dir, 1.1 * dir, 0]);
  // Lighting: the face turning away from the light darkens, the face turning
  // toward it brightens, and a glossy sheen rolls across the curve.
  const frontShade = useTransform(progress, [0, 0.5], [0, 0.6]);
  const backShade = useTransform(progress, [0.5, 1], [0.6, 0]);
  const sheen = useTransform(progress, [0, 0.22, 0.45, 0.55, 0.78, 1], [0, 0.4, 0, 0, 0.32, 0]);
  const dropShadow = useTransform(progress, [0, 0.5, 1], [0, 1, 0]);
  // Shadow the leaf throws on the page it uncovers (shrinks toward the spine
  // as the leaf stands up) and on the page it is about to cover (grows).
  const revealShadowOpacity = useTransform(progress, [0, 0.12, 0.5], [0, 0.7, 0]);
  const revealShadowScale = useTransform(progress, [0, 0.5], [1, 0.08]);
  const landShadowOpacity = useTransform(progress, [0.5, 0.9, 1], [0, 0.6, 0]);
  const landShadowScale = useTransform(progress, [0.5, 1], [0.08, 1]);

  // Screen side of the spine for the sheet's front, its back, and the pages below.
  const frontSpine = dir > 0 ? "left" : "right";
  const backSpine = dir > 0 ? "right" : "left";
  const frontAway = backSpine;
  const backAway = frontSpine;
  const revealSide = dir > 0 ? "right" : "left";
  const landSide = dir > 0 ? "left" : "right";

  const faceStyle: React.CSSProperties = {
    backfaceVisibility: "hidden",
    WebkitBackfaceVisibility: "hidden",
  };

  const renderFace = (content: React.ReactNode, spine: "left" | "right", away: "left" | "right", shade: typeof frontShade) => (
    <>
      <motion.div
        className="absolute inset-0"
        style={{ opacity: dropShadow, boxShadow: "0 22px 60px rgba(20,12,4,0.38), 0 6px 18px rgba(20,12,4,0.22)" }}
      />
      <div className="absolute inset-0 flex">{content}</div>
      <div
        className="absolute inset-y-0 w-5"
        style={{ [spine]: 0, background: `linear-gradient(to ${away}, rgba(0,0,0,0.13), rgba(0,0,0,0.04) 45%, transparent)` }}
      />
      <motion.div
        className="absolute inset-0"
        style={{ opacity: shade, background: `linear-gradient(to ${away}, rgba(28,18,8,0.22), rgba(28,18,8,0.5) 70%, rgba(28,18,8,0.72))` }}
      />
      <motion.div
        className="absolute inset-0"
        style={{ opacity: sheen, background: `linear-gradient(to ${away}, transparent 18%, rgba(255,250,240,0.85) 52%, transparent 82%)`, mixBlendMode: "soft-light" }}
      />
    </>
  );

  return (
    <div
      className="pointer-events-none absolute inset-0 z-30"
      aria-hidden="true"
      inert
      style={{ perspective: "2400px", perspectiveOrigin: "50% 45%" }}
    >
      <motion.div
        className="absolute inset-y-0 w-1/2"
        style={{
          [revealSide]: 0,
          opacity: revealShadowOpacity,
          scaleX: revealShadowScale,
          transformOrigin: `${frontSpine} center`,
          background: `linear-gradient(to ${revealSide}, rgba(20,12,4,0.55), rgba(20,12,4,0.22) 55%, transparent)`,
        }}
      />
      <motion.div
        className="absolute inset-y-0 w-1/2"
        style={{
          [landSide]: 0,
          opacity: landShadowOpacity,
          scaleX: landShadowScale,
          transformOrigin: `${backSpine} center`,
          background: `linear-gradient(to ${landSide}, rgba(20,12,4,0.5), rgba(20,12,4,0.2) 55%, transparent)`,
        }}
      />

      <motion.div
        className="absolute inset-y-0 w-1/2"
        style={{
          left: dir > 0 ? "50%" : 0,
          transformOrigin: `${frontSpine} center`,
          transformStyle: "preserve-3d",
          rotateY,
          z: lift,
          skewY: sag,
          willChange: "transform",
        }}
      >
        <div className="absolute inset-0" style={faceStyle}>
          {renderFace(front, frontSpine, frontAway, frontShade)}
        </div>
        <div className="absolute inset-0" style={{ ...faceStyle, transform: "rotateY(180deg)" }}>
          {renderFace(back, backSpine, backAway, backShade)}
        </div>
      </motion.div>
    </div>
  );
}

/** A dog-eared outer corner: a hint that the page can be turned, and a click target for it. */
function PageCornerTurn({ side, label, onTurn }: { side: "left" | "right"; label: string; onTurn: () => void }) {
  // Gradient runs from the outer corner inward.
  const angle = side === "right" ? 225 : 135;
  const foldSize = "absolute top-0 block h-3.5 w-3.5 transition-all duration-300 ease-out group-hover:h-10 group-hover:w-10 group-focus-visible:h-10 group-focus-visible:w-10";

  return (
    <button
      type="button"
      onClick={onTurn}
      aria-label={label}
      title={label}
      className="group absolute top-0 z-20 h-10 w-10 cursor-pointer"
      style={{ [side]: 0 }}
    >
      {/* The page underneath, showing where the corner has folded away. */}
      <span className={foldSize} style={{ [side]: 0, background: `linear-gradient(${angle}deg, #e4dbcc 0 50%, transparent 50%)` }} />
      {/* The back of the folded corner. */}
      <span
        className={foldSize}
        style={{
          [side]: 0,
          background: `linear-gradient(${angle}deg, transparent 50%, #ece3d4 50%, #fffaf1 74%, #d6cab6 100%)`,
          filter: `drop-shadow(${side === "right" ? -2 : 2}px 3px 3px rgba(40,26,12,0.3))`,
        }}
      />
    </button>
  );
}

const NewspaperSpread = memo(function NewspaperSpread({
  spreadIndex, activeArticleId, edition,
  handlePlay, handleReactionFn, newsData,
  canPrev, canNext, onTurn,
}: {
  spreadIndex: number;
  activeArticleId: string | null;
  edition: ReturnType<typeof getCurrentEdition>;
  handlePlay: (item: NewsItem, language?: "ta" | "en") => void;
  handleReactionFn: (articleId: string, reaction: ReactionType) => void;
  newsData: NewsItem[];
  canPrev: boolean;
  canNext: boolean;
  onTurn: (dir: 1 | -1) => void;
}) {
  const { t } = useLanguage();
  const reduceMotion = useReducedMotion();
  const [displayedIndex, setDisplayedIndex] = useState(spreadIndex);
  const [turn, setTurn] = useState<SpreadTurn | null>(null);

  // The spread on the desk follows the requested one, one leaf at a time.
  // (State adjusted during render, so the turn starts in the same frame.)
  if (!turn && spreadIndex !== displayedIndex) {
    if (reduceMotion) {
      setDisplayedIndex(spreadIndex);
    } else {
      setTurn({ from: displayedIndex, to: spreadIndex, dir: spreadIndex > displayedIndex ? 1 : -1 });
    }
  }

  const finishTurn = useCallback(() => {
    if (!turn) return;
    setDisplayedIndex(turn.to);
    setTurn(null);
  }, [turn]);

  if (newsData.length === 0) return null;

  const renderPage = (page: SpreadPageData) => (
    <SpreadPage
      page={page}
      activeArticleId={activeArticleId}
      edition={edition}
      handlePlay={handlePlay}
      handleReactionFn={handleReactionFn}
    />
  );

  let baseLeft: SpreadPageData;
  let baseRight: SpreadPageData;
  let leafFront: SpreadPageData | null = null;
  let leafBack: SpreadPageData | null = null;

  if (turn) {
    const from = getSpreadPages(newsData, turn.from);
    const to = getSpreadPages(newsData, turn.to);
    if (turn.dir > 0) {
      // Right page lifts off and lands on the left; the new right page is underneath.
      baseLeft = from.left;
      baseRight = to.right;
      leafFront = from.right;
      leafBack = to.left;
    } else {
      baseLeft = to.left;
      baseRight = from.right;
      leafFront = from.left;
      leafBack = to.right;
    }
  } else {
    const current = getSpreadPages(newsData, displayedIndex);
    baseLeft = current.left;
    baseRight = current.right;
  }

  return (
    <div className="relative" style={{ width: "88vw", maxWidth: "1500px" }}>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{ boxShadow: "0 22px 56px rgba(0,0,0,0.3), 0 6px 16px rgba(0,0,0,0.16)" }}
      />
      <div className="grid grid-cols-2">
        <div className="flex min-w-0">{renderPage(baseLeft)}</div>
        <div className="flex min-w-0">{renderPage(baseRight)}</div>
      </div>

      {/* Center fold where the two pages meet. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-1/2 z-10 w-10 -translate-x-1/2"
        style={{
          background: "linear-gradient(90deg, transparent, rgba(0,0,0,0.04) 30%, rgba(0,0,0,0.13) 50%, rgba(0,0,0,0.04) 70%, transparent)",
        }}
      />

      {!turn && canNext && (
        <PageCornerTurn side="right" label={t("newspaper.nextPage")} onTurn={() => onTurn(1)} />
      )}
      {!turn && canPrev && (
        <PageCornerTurn side="left" label={t("newspaper.previousPage")} onTurn={() => onTurn(-1)} />
      )}

      {turn && leafFront && leafBack && (
        <PageTurnLeaf
          key={`${turn.from}-${turn.to}`}
          dir={turn.dir}
          front={renderPage(leafFront)}
          back={renderPage(leafBack)}
          onComplete={finishTurn}
        />
      )}
    </div>
  );
});

function CoverPageComponent({ edition, today, newsData, handleOpen }: {
  edition: ReturnType<typeof getCurrentEdition>;
  today: string;
  newsData: NewsItem[];
  handleOpen: () => void;
}) {
  const { language, interfaceLanguage, t, category: translateCategory } = useLanguage();
  const leadArticle = newsData[0];
  const headline = getArticleHeadlineText(leadArticle, language);
  const summary = truncateAtSentence(getArticleDisplayText(leadArticle, language), 170);
  const categoryLabel = translateCategory(leadArticle.category);
  const sourceLabel = leadArticle.source || t("common.news");

  return (
    <div className="relative h-[720px] w-[560px] overflow-hidden rounded-[2px]"
      style={{
        background: "linear-gradient(180deg, #fffdf8 0%, #fbf6ed 56%, #f5eadc 100%)",
        boxShadow: "0 26px 110px rgba(0,0,0,0.34), 0 10px 34px rgba(56,39,25,0.18)",
      }}>
      <PaperTexture />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          zIndex: 0,
          background: `
            radial-gradient(circle at 16% 8%, ${edition.accent}12, transparent 28%),
            linear-gradient(90deg, rgba(64,43,25,0.03), transparent 22%, transparent 78%, rgba(64,43,25,0.04))
          `,
        }}
      />
      <div className="absolute inset-0 flex flex-col" style={{ zIndex: 1 }}>
        <header className="px-10 pb-4 pt-9 text-center">
          <p className="text-[8px] font-black uppercase tracking-[4px]" style={{ color: edition.accent }}>{edition.label}</p>
          <h1 className="mt-1 text-6xl font-black leading-none tracking-tight" style={{ color: "#181612", fontFamily: "Georgia, serif", letterSpacing: "-1.5px" }}>Kural</h1>
          <p className="mt-2 text-[10px] font-semibold uppercase tracking-[2px]" style={{ color: "#8b8277" }}>{t("newspaper.aiPowered")}</p>
          <div className="mx-auto mt-3 h-[1.5px] w-28" style={{ background: `linear-gradient(90deg, transparent, ${edition.accent}, transparent)` }} />
          <p className="mt-2 text-[8px] font-semibold tracking-[1px]" style={{ color: "#a1988e" }}>{today}</p>
        </header>

        <main className="mx-10 flex min-h-0 flex-1 flex-col">
          <div className="mb-3 flex items-center justify-between gap-3 border-y py-2" style={{ borderColor: "#e8ddcd" }}>
            <span className="rounded-sm px-2 py-1 text-[8px] font-black uppercase tracking-[0.14em] text-white" style={{ background: edition.accent }}>
              {categoryLabel}
            </span>
            <span className="truncate text-[8px] font-bold uppercase tracking-[0.14em]" style={{ color: "#8e8377" }}>
              {sourceLabel}
            </span>
          </div>

          <div className="relative overflow-hidden rounded-md shadow-sm">
            <NewspaperThumbnail article={leadArticle} isActive={false} aspectRatio="16/8.6" showCategoryLabel editionAccent={edition.accent} />
            <div
              className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 px-4 pb-3 pt-10"
              style={{ background: "linear-gradient(180deg, transparent, rgba(20,18,15,0.26))" }}
            >
              <span className="rounded-full bg-white/85 px-2.5 py-1 text-[8px] font-black uppercase tracking-[0.12em]" style={{ color: edition.accent }}>
                {t("home.breaking")}
              </span>
              <span className="rounded-full bg-black/45 px-2.5 py-1 text-[8px] font-bold text-white">
                {readingTimeFor(getArticleContentText(leadArticle, language), interfaceLanguage)}
              </span>
            </div>
          </div>

          <section className="mt-4 rounded-md border px-5 py-4" style={{ borderColor: "#eadfce", background: "rgba(255,255,255,0.46)" }}>
            <h2 className="text-[26px] font-black leading-[1.12] tracking-tight line-clamp-3" style={{ color: "#1f1b16", fontFamily: "var(--font-serif)" }}>
              {headline}
            </h2>
            <p className="mt-3 text-[12px] font-semibold leading-relaxed line-clamp-3" style={{ color: "#5f574f" }}>
              {summary}
            </p>
          </section>
        </main>

        <div className="shrink-0 px-10 pb-4 pt-3">
          <motion.button
            onClick={handleOpen}
            className="relative mx-auto flex min-h-12 items-center gap-3 rounded-full px-7 py-3 cursor-pointer"
            style={{ background: edition.accent, border: "1px solid rgba(255,255,255,0.32)", boxShadow: `0 12px 30px ${edition.accent}32` }}
            whileHover={{ scale: 1.04, y: -1 }}
            whileTap={{ scale: 0.96 }}
          >
            <span className="grid h-8 w-8 place-items-center rounded-full bg-white/18 text-white">
              <Newspaper size={17} />
            </span>
            <span className="flex flex-col items-start">
              <span className="text-[13px] font-black leading-none text-white tracking-wide">{t("common.openArticle")}</span>
              <span className="mt-1 text-[9px] text-white/72 tracking-[1.5px] uppercase font-medium">{t("nav.newspaper")}</span>
            </span>
          </motion.button>
        </div>

        <div className="flex h-7 shrink-0 items-center px-4" style={{ background: "#2d251e" }}>
          <span className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[1px]" style={{ color: "#f7d7a6" }}>
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse-dot" /> {t("home.breaking")}
          </span>
          <span className="ml-3 truncate text-[8px] text-white/78">{headline}</span>
        </div>
      </div>
    </div>
  );
}

function FoldedNewspaperComponent({ edition, today, newsData, handleFoldedClick, zoomComplete }: {
  edition: ReturnType<typeof getCurrentEdition>;
  today: string;
  newsData: NewsItem[];
  handleFoldedClick: () => void;
  zoomComplete: boolean;
}) {
  const { language, t, category: translateCategory } = useLanguage();
  const leadArticle = newsData[0];
  const headline = getArticleHeadlineText(leadArticle, language);
  const summary = truncateAtSentence(getArticleDisplayText(leadArticle, language), 150);

  return (
    <motion.div className="relative flex cursor-pointer flex-col items-center"
      style={{ perspective: "1200px", transformStyle: "preserve-3d", backfaceVisibility: "hidden" }}
      onClick={handleFoldedClick}>
      <div className="relative"
        style={{ width: "360px", height: "500px", transform: "perspective(1200px) rotateX(10deg)", transformStyle: "preserve-3d", backfaceVisibility: "hidden", willChange: "transform" }}>
        <div className="absolute inset-0 rounded-sm overflow-hidden"
          style={{
            background: "linear-gradient(180deg, #fffdf8 0%, #fbf7ef 100%)",
            boxShadow: "0 22px 80px rgba(0,0,0,0.42), 0 8px 24px rgba(0,0,0,0.22)",
          }}>
          <PaperTexture />
          <div className="absolute inset-0 z-1 flex flex-col">
            <div className="px-7 pb-4 pt-7">
              <div className="text-center">
                <p className="text-[7px] font-black uppercase tracking-[3.2px]" style={{ color: edition.accent }}>{edition.label}</p>
                <h2 className="mt-1 text-4xl font-black leading-none tracking-tight" style={{ color: "#191713", fontFamily: "Georgia, serif" }}>Kural</h2>
                <p className="mt-1 text-[8px] font-semibold uppercase tracking-[2px]" style={{ color: "#8b8277" }}>{t("newspaper.aiPowered")}</p>
                <p className="mt-1 text-[8px] font-medium" style={{ color: "#a1988e" }}>{today}</p>
              </div>
            </div>
            <div className="mx-7 h-[1px]" style={{ background: "linear-gradient(90deg, transparent, rgba(61,48,36,0.12), rgba(61,48,36,0.18), rgba(61,48,36,0.12), transparent)" }} />
            <div className="px-7 pb-7 pt-4">
              <div className="flex items-center justify-between gap-3 pb-3">
                <span className="rounded-sm px-2 py-1 text-[8px] font-black uppercase tracking-[0.12em] text-white" style={{ background: edition.accent }}>
                  {translateCategory(leadArticle.category)}
                </span>
                <span className="text-[8px] font-bold uppercase tracking-[0.16em]" style={{ color: "#9a8f82" }}>
                  {newsData.length} {t("newspaper.articles")}
                </span>
              </div>
              <div className="w-full overflow-hidden rounded-md shadow-sm">
                <NewspaperThumbnail article={leadArticle} isActive={false} aspectRatio="16/9" />
              </div>
              <h2 className="mt-4 text-[18px] font-black leading-[1.18] tracking-tight line-clamp-3" style={{ color: "#1f1b16", fontFamily: "var(--font-serif)" }}>
                {headline}
              </h2>
              <p className="mt-2 text-[10px] font-semibold leading-relaxed line-clamp-3" style={{ color: "#655d54" }}>
                {summary}
              </p>
              <div className="mt-4 flex items-center justify-between border-t pt-3" style={{ borderColor: "#ebe2d4" }}>
                <span className="truncate text-[8px] font-bold uppercase tracking-[0.14em]" style={{ color: "#8e8377" }}>
                  {leadArticle.source || t("common.news")}
                </span>
                <span className="text-[8px] font-bold uppercase tracking-[0.14em]" style={{ color: edition.accent }}>
                  {t("home.breaking")}
                </span>
              </div>
            </div>
            <div className="absolute left-4 right-4 top-1/2 h-[1px] pointer-events-none"
              style={{ background: "linear-gradient(90deg, transparent, rgba(61,48,36,0.04), rgba(61,48,36,0.08), rgba(61,48,36,0.04), transparent)" }} />
          </div>
        </div>
      </div>
      {zoomComplete && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5, duration: 0.6 }}
          className="mt-6 flex flex-col items-center gap-2">
          <motion.div animate={{ y: [0, -4, 0] }} transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.58)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 12.5V6a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v0" />
              <path d="M14 10V4a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v6" />
              <path d="M10 10.5V6a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v8" />
              <path d="M18 8a2 2 0 0 1 2 2v4.5A5.5 5.5 0 0 1 14.5 20H12a6 6 0 0 1-6-6v-1.5" />
              <path d="M12 12V8" />
            </svg>
          </motion.div>
          <button
            onClick={(event) => {
              event.stopPropagation();
              handleFoldedClick();
            }}
            className="flex items-center gap-2 rounded-full px-6 py-3 text-[12px] font-black tracking-wide shadow-lg cursor-pointer"
            style={{ background: edition.accent, color: "#fff", boxShadow: `0 12px 34px ${edition.accent}38` }}
          >
            <Newspaper size={14} />
            {t("newspaper.open")}
          </button>
          <span className="text-[10px] font-semibold tracking-[1.8px] uppercase" style={{ color: "rgba(255,255,255,0.62)" }}>{t("newspaper.tapPaperOrOpen")}</span>
        </motion.div>
      )}
    </motion.div>
  );
}

export default function NewspaperView() {
  const liveArticles = useNewsStore(s => s.articles);
  const fetchLatestNews = useNewsStore(s => s.fetchFromApi);
  const newspaperView = useAppStore(s => s.newspaperView);
  const setNewspaperView = useAppStore(s => s.setNewspaperView);
  const isNewspaperAudioMode = useAppStore(s => s.isNewspaperAudioMode);
  const setNewspaperAudioMode = useAppStore(s => s.setNewspaperAudioMode);
  const playNews = useAppStore(s => s.playNews);
  const engineCurrentIndex = useAudioStore(s => s.currentIndex);
  const audioTrack = useAudioStore(s => s.currentTrack);
  const audioQueueLength = useAudioStore(s => s.queue.length);
  const audioIsPlaying = useAudioStore(s => s.isPlaying);
  const audioIsLoading = useAudioStore(s => s.isLoading);
  const audioError = useAudioStore(s => s.error);
  const nextNews = useAudioStore(s => s.next);
  const prevNews = useAudioStore(s => s.prev);
  const pauseNews = useAudioStore(s => s.pause);
  const resumeNews = useAudioStore(s => s.play);
  const stopNews = useAudioStore(s => s.reset);
  const setAudioLanguage = useAudioStore(s => s.setLanguage);
  const setReaction = useAppStore(s => s.setReaction);
  const removeReaction = useAppStore(s => s.removeReaction);
  const getUserReaction = useAppStore(s => s.getUserReaction);
  const { language, setLanguage, t, date } = useLanguage();
  const setActiveNav = useAppStore(s => s.setActiveNav);

  const currentUser = useUserStore(s => s.currentUser);
  const edition = getCurrentEdition();
  const engineState = audioIsLoading ? "loading" : audioError ? "error" : audioIsPlaying ? "playing" : audioTrack ? "paused" : "idle";

  const [cinematicPhase, setCinematicPhase] = useState<"folded" | "cover">("folded");
  const [zoomComplete, setZoomComplete] = useState(false);
  const initialMount = useRef(true);
  const [isTurning, setIsTurning] = useState(false);
  const [manualSpreadIndex, setManualSpreadIndex] = useState(0);

  const isClosed = newspaperView === "closed";
  const isOpening = newspaperView === "opening";
  const isOpen = newspaperView === "open";
  const isClosing = newspaperView === "closing";

  const newsData = useMemo(() => resolveNewspaperArticles(liveArticles), [liveArticles]);
  const totalSpreads = Math.ceil(newsData.length / 2);
  // The audio queue is a snapshot, so find the narrated story in the live list by id
  // rather than by queue position (the list can change while audio plays).
  const audioArticleId = audioTrack?.articleId || audioTrack?.id || null;
  const audioArticleIndex = isNewspaperAudioMode && audioArticleId
    ? newsData.findIndex((item) => item.id === audioArticleId)
    : -1;
  const liveAudioIndex = audioArticleIndex >= 0 ? audioArticleIndex : engineCurrentIndex;
  const spreadIndex = isNewspaperAudioMode
    ? Math.min(Math.floor(liveAudioIndex / 2), totalSpreads - 1)
    : Math.min(manualSpreadIndex, totalSpreads - 1);

  const username = currentUser?.username || "anonymous";
  const activeArticleId = isNewspaperAudioMode ? newsData[liveAudioIndex]?.id ?? null : null;

  const leftArticleNum = spreadIndex * 2 + 1;
  const rightArticleNum = Math.min(spreadIndex * 2 + 2, newsData.length);

  useEffect(() => {
    void fetchLatestNews();
  }, [fetchLatestNews, language]);

  useEffect(() => {
    if (manualSpreadIndex >= totalSpreads) {
      const nextIndex = Math.max(0, totalSpreads - 1);
      queueMicrotask(() => setManualSpreadIndex(nextIndex));
    }
  }, [manualSpreadIndex, totalSpreads]);

  useEffect(() => {
    if (newspaperView === "closed") {
      if (initialMount.current) { initialMount.current = false; return; }
      setCinematicPhase("folded");
      setZoomComplete(true);
    }
  }, [newspaperView]);

  useEffect(() => {
    if (isMobileViewport()) return;
    if (isClosing || isClosed) {
      if (isNewspaperAudioMode) {
        stopNews();
        setNewspaperAudioMode(false);
      }
    }
  }, [isClosing, isClosed, isNewspaperAudioMode, setNewspaperAudioMode, stopNews]);

  useEffect(() => {
    if (isMobileViewport()) return;
    if (isNewspaperAudioMode && (engineState === "idle" || engineState === "error")) {
      setNewspaperAudioMode(false);
    }
  }, [engineState, isNewspaperAudioMode, setNewspaperAudioMode]);

  const handleFoldedClick = useCallback(() => {
    if (!zoomComplete) return;
    setCinematicPhase("cover");
  }, [zoomComplete]);

  const handleOpen = useCallback(() => {
    if (newspaperView === "closed" || newspaperView === "closing") {
      setNewspaperView("opening");
      setTimeout(() => setNewspaperView("open"), OPEN_DURATION);
    }
  }, [newspaperView, setNewspaperView]);

  const handleClose = useCallback(() => {
    if (newspaperView !== "open") return;
    stopNews();
    setNewspaperAudioMode(false);
    setNewspaperView("closing");
    setTimeout(() => setNewspaperView("closed"), CLOSE_DURATION);
  }, [newspaperView, setNewspaperView, stopNews, setNewspaperAudioMode]);

  const turnPage = useCallback((dir: 1 | -1) => {
    if (isTurning || newspaperView !== "open") return;
    setIsTurning(true);
    if (isNewspaperAudioMode) {
      if (dir === 1 && engineCurrentIndex < audioQueueLength - 1) nextNews();
      else if (dir === -1 && engineCurrentIndex > 0) prevNews();
    } else {
      const next = manualSpreadIndex + dir;
      if (next >= 0 && next < totalSpreads) {
        setManualSpreadIndex(next);
      }
    }
    setTimeout(() => setIsTurning(false), PAGE_TURN_DURATION * 1000);
  }, [isTurning, newspaperView, isNewspaperAudioMode, engineCurrentIndex, audioQueueLength, nextNews, prevNews, manualSpreadIndex, totalSpreads]);

  const today = date(new Date(), { weekday: "long", year: "numeric", month: "long", day: "numeric" });

  const handlePlay = useCallback((item: NewsItem, itemLanguage: "ta" | "en" = language) => {
    setAudioLanguage(itemLanguage);
    playNews({
      id: item.id, headline: item.headline, englishHeadline: item.englishHeadline, imageUrl: item.imageUrl,
      tamilSummary: item.tamilSummary, englishSummary: item.englishSummary,
      content: item.content,
      source: item.source, sourceUrl: item.sourceUrl, category: item.category, publishedAt: item.publishedAt,
    }, newsData.indexOf(item), newsData.map(n => ({
      id: n.id, headline: n.headline, englishHeadline: n.englishHeadline, imageUrl: n.imageUrl,
      tamilSummary: n.tamilSummary, englishSummary: n.englishSummary,
      content: n.content,
      source: n.source, sourceUrl: n.sourceUrl, category: n.category, publishedAt: n.publishedAt,
    })));
    setNewspaperAudioMode(true);
  }, [language, newsData, playNews, setAudioLanguage, setNewspaperAudioMode]);

  const handleReactionFn = useCallback((articleId: string, reaction: ReactionType) => {
    const active = getUserReaction(articleId, username);
    if (active === reaction) removeReaction(articleId);
    else setReaction(articleId, reaction);
  }, [getUserReaction, username, removeReaction, setReaction]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (newspaperView !== "open") return;
      if (e.key === "ArrowRight") { e.preventDefault(); turnPage(1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); turnPage(-1); }
      else if (e.key === " ") {
        e.preventDefault();
        if (!isNewspaperAudioMode) return;
        if (engineState === "playing") pauseNews();
        else if (engineState === "paused") resumeNews();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [newspaperView, turnPage, engineState, pauseNews, resumeNews, isNewspaperAudioMode]);

  const canPrev = isNewspaperAudioMode ? engineCurrentIndex > 0 : manualSpreadIndex > 0;
  const canNext = isNewspaperAudioMode ? engineCurrentIndex < audioQueueLength - 1 : manualSpreadIndex < totalSpreads - 1;
  const languageLabel = language === "ta" ? t("language.switchToEnglish") : t("language.switchToTamil");

  const toggleNewspaperLanguage = useCallback(() => {
    const next = language === "ta" ? "en" : "ta";
    setLanguage(next);
    setAudioLanguage(next);
  }, [language, setAudioLanguage, setLanguage]);

  const newspaperBg = {
    background: `
      radial-gradient(ellipse at 50% 0%, ${edition.accent}08 0%, transparent 60%),
      #f5f5f0
    `,
  };

  const deskBg = {
    background: `
      radial-gradient(ellipse at 50% 0%, rgba(100,65,40,0.3) 0%, transparent 60%),
      linear-gradient(180deg, #2c1810 0%, #3d2317 25%, #4a2c1a 50%, #3d2317 75%, #1a0f0a 100%)
    `,
  };

  const isReadingMode = isOpen || isOpening || isClosing;
  const showDesk = isReadingMode || (isClosed && cinematicPhase === "folded");

  return (
    <div className="fixed inset-0 z-10 flex flex-col overflow-hidden" style={showDesk ? deskBg : newspaperBg}>
      <div className="z-1">
        {showDesk && (
          <div className="absolute inset-0 pointer-events-none" style={{
            backgroundImage: `
              repeating-linear-gradient(87deg, transparent 0px, transparent 25px, rgba(0,0,0,0.02) 25px, rgba(0,0,0,0.02) 26px),
              repeating-linear-gradient(93deg, transparent 0px, transparent 45px, rgba(255,255,255,0.008) 45px, rgba(255,255,255,0.008) 46px)
            `,
          }} />
        )}
        {showDesk && (
          <motion.div
            className="absolute inset-0 pointer-events-none"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, ease: "easeOut" }}
            style={{
              background: (() => {
                const h = new Date().getHours();
                if (h >= 6 && h <= 11) return "radial-gradient(ellipse at 15% 5%, rgba(255,215,140,0.15) 0%, rgba(255,215,140,0.06) 20%, transparent 50%)";
                if (h >= 12 && h <= 16) return "radial-gradient(ellipse at 50% 0%, rgba(255,235,200,0.1) 0%, rgba(255,235,200,0.04) 30%, transparent 60%)";
                if (h >= 17 && h <= 18) return "radial-gradient(ellipse at 20% 8%, rgba(255,150,80,0.18) 0%, rgba(255,120,60,0.08) 20%, transparent 50%)";
                return "radial-gradient(ellipse at 85% 5%, rgba(150,180,255,0.1) 0%, rgba(100,140,255,0.04) 20%, transparent 50%)";
              })()
            }}
          />
        )}
        {showDesk && (
          <div className="absolute inset-0 pointer-events-none"
            style={{ background: "radial-gradient(ellipse at center, transparent 50%, rgba(0,0,0,0.35) 100%)" }}
          />
        )}
      </div>
      <DecorativeNewspaperBackdrop mood={showDesk ? "desk" : "landing"} />

      {isClosed && cinematicPhase === "folded" && (
        <div className="z-10 flex-1 flex flex-col">
          <div className="absolute left-[5%] top-[6%] pointer-events-none select-none">
            <motion.div
              initial={{ opacity: 0, x: -15 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.6, delay: 0.25, ease: "easeOut" }}>
              <SunMoon />
            </motion.div>
          </div>
          <div className="absolute right-[5%] top-[6%] pointer-events-none select-none">
            <motion.div
              initial={{ opacity: 0, x: 15 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.6, delay: 0.35, ease: "easeOut" }}>
              <DeskCalendar />
            </motion.div>
          </div>
          <div className="flex-1 flex items-center justify-center relative z-[6]">
            <AnimatePresence mode="wait">
              <motion.div key="folded-scene"
                exit={{ y: -80, scale: 1.1, opacity: 0, transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] } }}
                className="flex flex-col items-center">
                <motion.div
                  initial={{ y: 250, opacity: 0, rotateX: 30, scale: 0.85 }}
                  animate={{
                    y: [250, 0, -8, -3, 0], opacity: [0, 1, 1, 1, 1],
                    rotateX: [30, 18, 15, 16, 16], scale: [0.85, 1.02, 0.99, 1.005, 1],
                  }}
                  transition={{ duration: 0.64, times: [0, 0.54, 0.72, 0.9, 1], ease: [0.12, 0.75, 0.25, 1] }}
                  onAnimationComplete={() => setZoomComplete(true)}
                  className="relative"
                  style={{ perspective: "1200px", transformStyle: "preserve-3d", backfaceVisibility: "hidden", willChange: "transform" }}>
                  <motion.div
                    className="absolute -bottom-5 left-[-10%] right-[-10%] h-8 rounded-full z-[-1]"
                    initial={{ opacity: 0, scale: 0.6 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.52, delay: 0.08, ease: "easeOut" }}
                    style={{ background: "radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0.12) 50%, transparent 75%)" }}
                  />
                  <motion.div
                    animate={zoomComplete ? { scale: [1, 1.005, 1], transition: { duration: 4.5, repeat: Infinity, ease: "easeInOut", repeatDelay: 3 } } : {}}>
                    <FoldedNewspaperComponent edition={edition} today={today} newsData={newsData} handleFoldedClick={handleFoldedClick} zoomComplete={zoomComplete} />
                  </motion.div>
                </motion.div>
              </motion.div>
            </AnimatePresence>
          </div>
          <motion.button onClick={() => setActiveNav("home")}
            className="absolute top-5 right-5 z-50 w-9 h-9 rounded-full flex items-center justify-center bg-white/80 border border-border cursor-pointer"
            whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.5 }}>
            <X size={12} className="text-foreground-secondary" />
          </motion.button>
        </div>
      )}

      {isClosed && cinematicPhase === "cover" && (
        <div className="z-10 flex-1 flex items-center justify-center">
          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay: 0.2 }}>
            <div className="absolute -bottom-6 left-[-8%] right-[-8%] h-12 rounded-full blur-2xl bg-black/20" />
            <div style={{ perspective: "1200px", transformStyle: "preserve-3d", backfaceVisibility: "hidden" }}>
              <CoverPageComponent edition={edition} today={today} newsData={newsData} handleOpen={handleOpen} />
            </div>
          </motion.div>
          <motion.button onClick={() => { setCinematicPhase("folded"); setZoomComplete(true); }}
            className="absolute top-5 right-16 z-50 w-9 h-9 rounded-full flex items-center justify-center bg-white/80 border border-border cursor-pointer"
            whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }}>
            <span className="text-foreground-secondary text-[10px] font-bold leading-none">⟲</span>
          </motion.button>
          <motion.button onClick={() => setActiveNav("home")}
            className="absolute top-5 right-5 z-50 w-9 h-9 rounded-full flex items-center justify-center bg-white/80 border border-border cursor-pointer"
            whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }}>
            <X size={12} className="text-foreground-secondary" />
          </motion.button>
        </div>
      )}

      {(isOpening || isClosing) && (
        <div className="z-10 flex-1 flex items-center justify-center">
          <motion.div className="relative"
            initial={isOpening ? { scale: 0.5, opacity: 0, y: 100, rotateX: 18, rotateY: -6 } : { scale: 1, opacity: 1, y: 0, rotateX: 0, rotateY: 0 }}
            animate={isOpening ? { scale: 1, opacity: 1, y: 0, rotateX: 0, rotateY: 0 } : { scale: 0.35, opacity: 0, y: 80, rotateX: 15, rotateY: -5 }}
            style={{ perspective: "1200px", transformStyle: "preserve-3d", backfaceVisibility: "hidden", willChange: "transform" }}
            transition={{ duration: isOpening ? OPEN_DURATION / 1000 : CLOSE_DURATION / 1000, ease: [0.22, 1, 0.36, 1] }}>
            <motion.div
              className="absolute left-[-10%] right-[-10%] h-16 rounded-full blur-3xl bg-black/20 pointer-events-none"
              animate={isOpening ? { bottom: [-16, -8, -8, -12], opacity: [1, 1.6, 1.4, 1] } : { bottom: [-12, -8, -16], opacity: [1, 1.4, 1.2] }}
              transition={{ duration: isOpening ? OPEN_DURATION / 1000 : CLOSE_DURATION / 1000, ease: [0.22, 1, 0.36, 1], times: isOpening ? [0, 0.25, 0.5, 1] : [0, 0.5, 1] }} />
            <motion.div className="relative"
              animate={isOpening ? { rotateX: [0, -16, -8, -3, 0], rotateY: [0, -10, -5, -2, 0], y: [0, -45, -18, -6, 0] } : { rotateX: [0, 4, 10, 16], rotateY: [0, 4, 8, 10], y: [0, 12, 30, 50] }}
              style={{ transformStyle: "preserve-3d", backfaceVisibility: "hidden", willChange: "transform" }}
              transition={{ duration: isOpening ? OPEN_DURATION / 1000 : CLOSE_DURATION / 1000, ease: [0.22, 1, 0.36, 1], times: isOpening ? [0, 0.2, 0.45, 0.7, 1] : [0, 0.3, 0.6, 1] }}>
              <div className="relative w-[520px] h-[700px] rounded-[1px] overflow-hidden"
                style={{ background: "#ffffff", boxShadow: "0 20px 100px rgba(0,0,0,0.4), 0 8px 32px rgba(0,0,0,0.2)" }}>
                <PaperTexture />
                <div className="px-8 pt-8 pb-4 text-center" style={{ zIndex: 1, position: "relative" }}>
                  <p className="text-[8px] tracking-[4px] uppercase font-medium" style={{ color: edition.accent }}>{edition.label}</p>
                  <h1 className="text-5xl font-black tracking-tight mt-1" style={{ color: "#1a1a1a", fontFamily: "Georgia, serif" }}>Kural</h1>
                  <p className="text-[10px] italic mt-0.5 tracking-[2px] uppercase" style={{ color: "#888" }}>{t("newspaper.aiPowered")}</p>
                  <div className="h-[1.5px] w-16 mx-auto mt-2" style={{ background: edition.accent }} />
                </div>
                <div className="absolute bottom-6 left-0 right-0 flex items-center justify-center">
                  <div className="flex items-center gap-2 px-3 py-1.5 text-white text-[9px] font-semibold rounded-sm" style={{ background: edition.accent }}>
                    {edition.label}
                  </div>
                </div>
              </div>
              {isOpening && (
                <>
                  <motion.div className="absolute top-0 left-0" style={{ width: "260px", height: "100%", transformOrigin: "right center", zIndex: 2, transformStyle: "preserve-3d", backfaceVisibility: "hidden", willChange: "transform" }}
                    initial={{ rotateY: 0 }} animate={{ rotateY: -180, transition: { duration: 0.62, delay: 0.08, ease: [0.12, 0.75, 0.25, 1] } }}>
                    <div className="absolute inset-0" style={{ background: "linear-gradient(90deg, #ffffff 0%, #f8f8f4 50%, #f5f5ef 100%)" }} />
                    <div className="absolute inset-y-0 right-0 w-[3px]" style={{ background: "linear-gradient(90deg, rgba(0,0,0,0.04), rgba(0,0,0,0.12) 40%, rgba(0,0,0,0.15) 100%)" }} />
                    <div className="absolute inset-y-0 right-0 w-8" style={{ background: "linear-gradient(90deg, transparent, rgba(0,0,0,0.05) 40%, rgba(0,0,0,0.12) 100%)" }} />
                  </motion.div>
                  <motion.div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 z-10" style={{ width: "10px", background: "linear-gradient(90deg, rgba(0,0,0,0.15), rgba(0,0,0,0.03) 25%, rgba(0,0,0,0.01) 50%, rgba(0,0,0,0.03) 75%, rgba(0,0,0,0.15))", transformStyle: "preserve-3d", backfaceVisibility: "hidden" }}
                    initial={{ opacity: 0, scaleY: 0.4 }} animate={{ opacity: 1, scaleY: 1 }} transition={{ duration: 0.48, delay: 0.12, ease: [0.22, 1, 0.36, 1] }} />
                  <motion.div className="absolute top-0 right-0" style={{ width: "260px", height: "100%", transformOrigin: "left center", zIndex: 2, transformStyle: "preserve-3d", backfaceVisibility: "hidden", willChange: "transform" }}
                    initial={{ rotateY: 0 }} animate={{ rotateY: 180, transition: { duration: 0.62, delay: 0.08, ease: [0.12, 0.75, 0.25, 1] } }}>
                    <div className="absolute inset-0" style={{ background: "linear-gradient(270deg, #ffffff 0%, #f8f8f4 50%, #f5f5ef 100%)" }} />
                    <div className="absolute inset-y-0 left-0 w-[3px]" style={{ background: "linear-gradient(270deg, rgba(0,0,0,0.04), rgba(0,0,0,0.12) 40%, rgba(0,0,0,0.15) 100%)" }} />
                    <div className="absolute inset-y-0 left-0 w-8" style={{ background: "linear-gradient(270deg, transparent, rgba(0,0,0,0.05) 40%, rgba(0,0,0,0.12) 100%)" }} />
                  </motion.div>
                </>
              )}
              {isClosing && (
                <>
                  <motion.div className="absolute top-0 left-0 z-2" style={{ width: "260px", height: "100%", transformOrigin: "right center", transformStyle: "preserve-3d", backfaceVisibility: "hidden", willChange: "transform" }}
                    initial={{ rotateY: -180 }} animate={{ rotateY: 0, transition: { duration: 0.52, delay: 0.02, ease: [0.4, 0, 0.6, 1] } }}>
                    <div className="absolute inset-0" style={{ background: "linear-gradient(90deg, #ffffff 0%, #f5f5ef 100%)" }} />
                  </motion.div>
                  <motion.div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 z-10" style={{ width: "6px", background: "linear-gradient(90deg, rgba(0,0,0,0.12), rgba(0,0,0,0.03), rgba(0,0,0,0.12))", transformStyle: "preserve-3d", backfaceVisibility: "hidden" }}
                    initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 0.42, delay: 0.04 }} />
                  <motion.div className="absolute top-0 right-0 z-2" style={{ width: "260px", height: "100%", transformOrigin: "left center", transformStyle: "preserve-3d", backfaceVisibility: "hidden", willChange: "transform" }}
                    initial={{ rotateY: 180 }} animate={{ rotateY: 0, transition: { duration: 0.52, delay: 0.02, ease: [0.4, 0, 0.6, 1] } }}>
                    <div className="absolute inset-0" style={{ background: "linear-gradient(270deg, #ffffff 0%, #f5f5ef 100%)" }} />
                  </motion.div>
                </>
              )}
            </motion.div>
          </motion.div>
        </div>
      )}

      {isOpen && (
        <div className="z-20 flex-1 flex flex-col items-center justify-center px-6 pb-24">
          <motion.div
            initial={{ scale: 0.95, opacity: 0, y: 12 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            className="z-20 relative flex flex-col items-center">
            <NewspaperSpread
              spreadIndex={spreadIndex}
              activeArticleId={activeArticleId}
              edition={edition}
              handlePlay={handlePlay}
              handleReactionFn={handleReactionFn}
              newsData={newsData}
              canPrev={canPrev && !isTurning}
              canNext={canNext && !isTurning}
              onTurn={turnPage}
            />
          </motion.div>

          <DeskEnvironment isActive={isOpen} />

          <div className="z-30 flex items-center gap-6 mt-5">
            <motion.button onClick={() => turnPage(-1)} disabled={!canPrev || isTurning}
              className="relative flex items-center justify-center rounded-full cursor-pointer disabled:opacity-15 bg-white/80 border border-border"
              style={{ width: "68px", height: "68px" }}
              whileHover={{ scale: 1.08 }} whileTap={{ scale: 0.92 }}>
              <motion.div whileHover={{ x: -3 }} transition={{ type: "spring", stiffness: 300, damping: 20 }}>
                <ChevronLeft size={28} style={{ color: edition.accent }} />
              </motion.div>
            </motion.button>

            <div className="flex flex-col items-center min-w-[140px]">
              <motion.span key={spreadIndex}
                initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                className="text-sm font-bold tracking-wide" style={{ color: edition.accent }}>
                {t("newspaper.spread")} {spreadIndex + 1} / {totalSpreads}
              </motion.span>
              <span className="text-[8px] font-medium mt-0.5" style={{ color: `${edition.accent}99` }}>
                {t("newspaper.articles")} {leftArticleNum}–{rightArticleNum}
              </span>
              <span className="text-[7px] font-semibold tracking-[1.5px] uppercase mt-1" style={{ color: `${edition.accent}77` }}>
                {edition.label}
              </span>
            </div>

            <motion.button onClick={() => turnPage(1)} disabled={!canNext || isTurning}
              className="relative flex items-center justify-center rounded-full cursor-pointer disabled:opacity-15 bg-white/80 border border-border"
              style={{ width: "68px", height: "68px" }}
              whileHover={{ scale: 1.08 }} whileTap={{ scale: 0.92 }}>
              <motion.div whileHover={{ x: 3 }} transition={{ type: "spring", stiffness: 300, damping: 20 }}>
                <ChevronRight size={28} style={{ color: edition.accent }} />
              </motion.div>
            </motion.button>
          </div>

          <motion.button onClick={handleClose}
            className="fixed top-6 right-6 z-50 w-11 h-11 rounded-full bg-white/80 border border-border flex items-center justify-center cursor-pointer hover:bg-surface-highlight transition-colors shadow-md"
            whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }}>
            <X size={18} className="text-foreground-secondary" />
          </motion.button>

          <div className="z-10 absolute top-5 left-5 flex items-center gap-2">
            <div className="flex items-center gap-1.5 px-3 py-1.5 text-white text-[10px] font-bold rounded-sm" style={{ background: edition.accent }}>
              {edition.label}
            </div>
            <button
              type="button"
              onClick={toggleNewspaperLanguage}
              className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-white/85 px-3 py-1.5 text-[10px] font-bold text-foreground-secondary shadow-sm transition-colors hover:text-foreground"
              aria-label={languageLabel}
              title={languageLabel}
            >
              <Languages size={14} />
              {language === "ta" ? t("language.tamil") : t("language.english")}
            </button>
          </div>
        </div>
      )}

    </div>
  );
}
