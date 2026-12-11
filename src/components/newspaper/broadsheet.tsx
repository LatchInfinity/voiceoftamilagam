"use client";

/**
 * The desktop newspaper: one story per broadsheet page, set like a printed Tamil daily, and
 * turned with a paper peel. Styles live in src/app/newspaper-broadsheet.css.
 *
 * The peel is a fold line, the perpendicular bisector between the page's bottom-right corner
 * and the point that corner has been lifted to. The page keeps the part on the spine side of
 * the fold (a clip-path); the part beyond it is mirrored across the fold and drawn on top as
 * the back of the sheet. Every frame only moves that one corner point, written straight to
 * the DOM, so a turn never re-renders React.
 */

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { animate, useReducedMotion } from "framer-motion";
import { Bookmark, BookmarkCheck, ExternalLink, Heart, Mic, Pause, Play, Share2, ThumbsUp, Volume2, X } from "lucide-react";
import { useAppStore } from "@/store/app-store";
import { useAudioStore } from "@/store/audio-store";
import { useUserStore } from "@/store/user-store";
import { useLanguage } from "@/components/language-provider";
import NewsIllustration from "@/components/news-illustration";
import { getNewsIllustrationUrl } from "@/lib/news-illustration";
import { getArticleContentText, getArticleDisplayText, getArticleHeadlineText } from "@/lib/news-text";
import type { Edition, NewsItem, ReactionType } from "@/types";

/** Seconds a page takes to peel over. NewspaperView holds its page-turn lock this long. */
export const BROADSHEET_TURN_SECONDS = 1.05;
/** Slow lift off the page, quick swing across, soft landing. */
const TURN_EASE: [number, number, number, number] = [0.42, 0.02, 0.22, 1];
const SETTLE_EASE: [number, number, number, number] = [0.2, 0.8, 0.2, 1];
/** How far the corner lifts while the pointer rests on it. */
const PEEK_OFFSET = { x: 54, y: 40 };
/** How high the corner arcs above its straight path during a full turn, as a share of page height. */
const TURN_LIFT = 0.2;

// Shadow the curling sheet throws on the page it uncovers, measured from the fold.
const REVEAL_SHADOW =
  "linear-gradient(90deg, rgba(18,10,4,0.42) 0px, rgba(18,10,4,0.16) 26px, rgba(18,10,4,0.05) 80px, transparent 170px)";
// Back of the sheet: dark in the crease, a highlight where it rolls over, then flat paper.
const FLAP_SHADING =
  "linear-gradient(90deg, rgba(70,48,22,0.34) 0px, rgba(255,252,242,0.6) 10px, rgba(255,250,238,0.22) 46px, transparent 130px, transparent 360px, rgba(60,40,18,0.12) 700px)";

const reactionTypes = ["like", "love"] as const satisfies readonly ReactionType[];
const reactionIcons: Record<(typeof reactionTypes)[number], React.ReactNode> = {
  like: <ThumbsUp size={15} />,
  love: <Heart size={15} />,
};

type PageRole = "main" | "under" | "leaf" | "copy";
type Point = { x: number; y: number };
type Fold = { mx: number; my: number; nx: number; ny: number; dist: number };

/* ---- Geometry ------------------------------------------------------------------------------ */

/** Fold for a page W x H whose bottom-right corner has been lifted to `corner`; null when flat. */
function foldFor(corner: Point, W: number, H: number): Fold | null {
  const dx = W - corner.x;
  const dy = H - corner.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.5) return null;
  return { mx: (W + corner.x) / 2, my: (H + corner.y) / 2, nx: dx / dist, ny: dy / dist, dist };
}

/** The page rectangle cut by the fold: side 1 is the part that has lifted, -1 the part still flat. */
function halfPlanePolygon(W: number, H: number, fold: Fold, side: 1 | -1): string {
  const corners: Point[] = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }];
  const distance = (p: Point) => side * ((p.x - fold.mx) * fold.nx + (p.y - fold.my) * fold.ny);
  const points: Point[] = [];
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % corners.length];
    const da = distance(a);
    const db = distance(b);
    if (da >= 0) points.push(a);
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db);
      points.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  if (points.length < 3) return "polygon(0px 0px, 0px 0px, 0px 0px)";
  return `polygon(${points.map((p) => `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px`).join(", ")})`;
}

/** CSS matrix mirroring page coordinates across the fold (transform-origin 0 0). */
function reflectionAcross(fold: Fold): string {
  const { nx, ny } = fold;
  const k = 2 * (fold.mx * nx + fold.my * ny);
  return `matrix(${1 - 2 * nx * nx}, ${-2 * nx * ny}, ${-2 * nx * ny}, ${1 - 2 * ny * ny}, ${k * nx}, ${k * ny})`;
}

/** Paper does not stretch: the lifted corner stays within reach of both ends of the spine. */
function constrainCorner(point: Point, W: number, H: number): Point {
  let { x, y } = point;
  const fromBottom = Math.hypot(x, y - H);
  if (fromBottom > W) {
    x = (x / fromBottom) * W;
    y = H + ((y - H) / fromBottom) * W;
  }
  const diagonal = Math.hypot(W, H);
  const fromTop = Math.hypot(x, y);
  if (fromTop > diagonal) {
    x = (x / fromTop) * diagonal;
    y = (y / fromTop) * diagonal;
  }
  return { x, y: Math.min(y, H) };
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/* ---- Text ---------------------------------------------------------------------------------- */

function readingTimeFor(text: string, language: "ta" | "en"): string {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.ceil(words / 180));
  return language === "ta" ? `${minutes} நிமிட வாசிப்பு` : `${minutes} min read`;
}

function collapse(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function openingSentences(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  const clipped = text.slice(0, maxLength);
  const boundary = Math.max(clipped.lastIndexOf(". "), clipped.lastIndexOf("! "), clipped.lastIndexOf("? "), clipped.lastIndexOf("।"));
  if (boundary > maxLength * 0.4) return clipped.slice(0, boundary + 1).trim();
  const space = clipped.lastIndexOf(" ");
  return `${clipped.slice(0, space > 0 ? space : maxLength).trim()}…`;
}

/** Beside the columns: the summary as a brief, or, when it only repeats the story's opening, a pull quote. */
function sideTextFor(summary: string, story: string): { kind: "brief" | "quote"; text: string } {
  const brief = collapse(summary);
  const body = collapse(story);
  if (brief && !body.startsWith(brief.slice(0, Math.min(80, brief.length)))) return { kind: "brief", text: brief };
  return { kind: "quote", text: openingSentences(body || brief, 150) };
}

function headlineLength(headline: string, language: "ta" | "en"): "short" | "medium" | "long" {
  const [medium, long] = language === "ta" ? [55, 95] : [70, 120];
  if (headline.length > long) return "long";
  if (headline.length > medium) return "medium";
  return "short";
}

function editionDate(now: Date): string {
  const pad = (value: number) => value.toString().padStart(2, "0");
  return `${pad(now.getDate())}.${pad(now.getMonth() + 1)}.${now.getFullYear()}`;
}

/* ---- One page -------------------------------------------------------------------------------- */

/** Narration progress, drawn along the date band; its own component so only it re-renders. */
function NarrationRule() {
  const progress = useAudioStore((s) => s.progress);
  return <span className="np-narration-rule" style={{ width: `${Math.max(0, Math.min(100, progress))}%` }} aria-hidden="true" />;
}

interface BroadsheetPageProps {
  article: NewsItem;
  pageNumber: number;
  totalPages: number;
  edition: Edition;
  role: PageRole;
  isActive: boolean;
  /** Play the rolling-off-the-press animation (the page the newspaper opens at). */
  printIn?: boolean;
  onListen: (item: NewsItem, language?: "ta" | "en") => void;
  onReaction: (articleId: string, reaction: ReactionType) => void;
}

export const BroadsheetPage = memo(function BroadsheetPage({
  article,
  pageNumber,
  totalPages,
  edition,
  role,
  isActive,
  printIn = false,
  onListen,
  onReaction,
}: BroadsheetPageProps) {
  const { language, interfaceLanguage, t, category: translateCategory, date, time } = useLanguage();
  const articleReactions = useAppStore((s) => s.articleReactions[article.id]);
  const isSaved = useAppStore((s) => s.savedArticles.includes(article.id));
  const saveArticle = useAppStore((s) => s.saveArticle);
  const unsaveArticle = useAppStore((s) => s.unsaveArticle);
  const addToast = useAppStore((s) => s.addToast);
  const username = useUserStore((s) => s.currentUser?.username || "anonymous");
  const updateDailyTask = useUserStore((s) => s.updateDailyTaskProgress);
  const audioIsPlaying = useAudioStore((s) => s.isPlaying);
  const audioIsLoading = useAudioStore((s) => s.isLoading);
  const toggleAudio = useAudioStore((s) => s.toggle);
  const setAudioLanguage = useAudioStore((s) => s.setLanguage);
  const [insertOpen, setInsertOpen] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const columnsRef = useRef<HTMLDivElement>(null);

  const headline = getArticleHeadlineText(article, language);
  const summary = getArticleDisplayText(article, language);
  const story = getArticleContentText(article, language) || summary;
  const paragraphs = useMemo(() => story.split(/\n+/).map((p) => p.trim()).filter(Boolean), [story]);
  const side = useMemo(() => sideTextFor(summary, story), [summary, story]);
  const categoryLabel = translateCategory(article.category);
  const editionLabel = interfaceLanguage === "ta" ? edition.labelTa : edition.label;
  const today = new Date();
  const published = `${date(article.publishedAt, { day: "numeric", month: "short" })}, ${time(article.publishedAt)}`;
  const isDecorative = role === "copy";

  const counts = { like: 0, love: 0 };
  for (const value of Object.values(articleReactions || {})) {
    if (value === "like" || value === "love") counts[value]++;
  }
  const totalReactions = counts.like + counts.love;
  const activeReaction = articleReactions?.[username] ?? null;

  // The columns are as tall as the page allows; a story longer than that continues in the insert.
  useEffect(() => {
    const element = columnsRef.current;
    if (!element || isDecorative) return;
    const check = () => setOverflowing(element.scrollWidth > element.clientWidth + 2);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(element);
    let cancelled = false;
    void document.fonts.ready.then(() => { if (!cancelled) check(); });
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [paragraphs, isDecorative]);

  useEffect(() => {
    if (!insertOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setInsertOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [insertOpen]);

  const handleShare = async () => {
    updateDailyTask("share-article", 1);
    const url = article.sourceUrl || window.location.href;
    if (navigator.share) {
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

  const handleListen = () => {
    if (isActive) {
      toggleAudio();
      return;
    }
    setAudioLanguage(language);
    onListen(article, language);
  };

  const listenLabel = !isActive
    ? t("newspaper.listenLabel")
    : audioIsLoading
      ? t("common.loading")
      : audioIsPlaying
        ? t("common.pauseAudio")
        : t("common.playAudio");

  const sourceLink = article.sourceUrl ? (
    <a href={article.sourceUrl} target="_blank" rel="noopener noreferrer" title={t("common.originalSource")}>
      {article.source}
      <ExternalLink size={10} />
    </a>
  ) : (
    article.source
  );

  return (
    <article
      className="np-page notranslate"
      translate="no"
      lang={language}
      data-lang={language}
      data-role={role}
      data-active={isActive ? "true" : "false"}
      data-print={printIn ? "true" : "false"}
    >
      <div className="np-inner">
        <header className="np-masthead">
          <div className="np-ear">
            <span className="np-ear-kicker">{editionLabel}</span>
            <span className="np-ear-number">{totalPages}</span>
            <span className="np-ear-label">{t("newspaper.storiesToday")}</span>
          </div>
          <div className="np-title">
            <span className="np-title-ta" lang="ta">குரல்</span>
            <span className="np-title-en">KURAL</span>
            <span className="np-title-tagline">{t("newspaper.aiPowered")}</span>
          </div>
          <div className="np-seal" aria-hidden="true">
            <svg viewBox="0 0 100 100">
              <circle className="np-seal-ring" cx="50" cy="50" r="46" fill="none" stroke="currentColor" strokeWidth="2.5" strokeDasharray="2 3.4" />
              <circle cx="50" cy="50" r="39" fill="none" stroke="currentColor" strokeWidth="2" />
              <circle cx="50" cy="50" r="35" fill="none" stroke="currentColor" strokeWidth="0.8" />
            </svg>
            <span className="np-seal-core">
              <Mic size={20} strokeWidth={2.4} />
              <span>AI</span>
            </span>
          </div>
        </header>

        <div className="np-datebar">
          <span>{editionDate(today)}</span>
          <span>{date(today, { weekday: "long" })} · {editionLabel}</span>
          <span>{t("newspaper.page")} {pageNumber} / {totalPages}</span>
          {isActive && !isDecorative ? <NarrationRule /> : null}
        </div>

        <div className="np-kicker">
          <span>{article.source || t("common.news")}</span>
          <span aria-hidden="true">•</span>
          <span>{published}</span>
        </div>

        <h1 className="np-headline" data-length={headlineLength(headline, language)}>
          <span className="np-headline-ink">{headline}</span>
        </h1>

        <div className="np-strap">
          <span className="np-strap-left">{categoryLabel}</span>
          <span className="np-strap-right">{readingTimeFor(story, interfaceLanguage)}</span>
        </div>

        <div className="np-body">
          <aside className="np-side">
            <div className="np-side-heading">{side.kind === "brief" ? t("newspaper.inBrief") : t("newspaper.highlight")}</div>
            {side.kind === "brief" ? (
              <p className="np-side-text">{side.text}</p>
            ) : (
              <blockquote className="np-quote">{side.text}</blockquote>
            )}
            <dl className="np-facts">
              <div className="np-fact">
                <dt>{t("newspaper.source")}</dt>
                <dd>{sourceLink}</dd>
              </div>
              <div className="np-fact">
                <dt>{t("newspaper.published")}</dt>
                <dd>{published}</dd>
              </div>
              <div className="np-fact">
                <dt>{t("newspaper.section")}</dt>
                <dd>{categoryLabel}</dd>
              </div>
            </dl>
          </aside>

          <div className="np-main">
            <figure className="np-photo">
              <div className="np-photo-frame">
                <NewsIllustration item={article} priority />
                {isActive && !isDecorative ? (
                  <div className="np-stamp">
                    <span className="np-bars" data-paused={audioIsPlaying ? "false" : "true"} aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                    {t("newspaper.onAir")}
                  </div>
                ) : null}
              </div>
              <figcaption>{categoryLabel} · {t("newspaper.illustration")}</figcaption>
            </figure>

            <div ref={columnsRef} className="np-columns" data-overflow={overflowing && !isDecorative ? "true" : "false"}>
              {paragraphs.map((paragraph, index) => (
                <p key={`${article.id}-p-${index}`}>{paragraph}</p>
              ))}
            </div>

            {overflowing && !isDecorative ? (
              <button type="button" className="np-continued" onClick={() => setInsertOpen(true)}>
                <span>{t("newspaper.continued")}</span> ›
              </button>
            ) : null}
          </div>
        </div>

        <footer className="np-footer">
          <div className="np-footer-group">
            {reactionTypes.map((reaction) => (
              <button
                key={reaction}
                type="button"
                className="np-icon-button"
                data-on={activeReaction === reaction ? "true" : "false"}
                onClick={() => onReaction(article.id, reaction)}
                title={t(`newspaper.reactions.${reaction}`)}
                aria-label={t(`newspaper.reactions.${reaction}`)}
                aria-pressed={activeReaction === reaction}
              >
                {reactionIcons[reaction]}
              </button>
            ))}
            {totalReactions > 0 ? <span className="np-count">{totalReactions}</span> : null}
            <button type="button" className="np-icon-button" onClick={() => { void handleShare(); }} title={t("common.share")} aria-label={t("common.share")}>
              <Share2 size={15} />
            </button>
            <button
              type="button"
              className="np-icon-button"
              data-on={isSaved ? "true" : "false"}
              onClick={handleSave}
              title={isSaved ? t("common.saved") : t("common.save")}
              aria-label={isSaved ? t("common.saved") : t("common.save")}
              aria-pressed={isSaved}
            >
              {isSaved ? <BookmarkCheck size={15} /> : <Bookmark size={15} />}
            </button>
          </div>

          <button type="button" className="np-listen" onClick={handleListen} aria-label={listenLabel}>
            {isActive && audioIsPlaying ? <Pause size={15} fill="currentColor" /> : isActive ? <Play size={15} fill="currentColor" /> : <Volume2 size={15} />}
            {listenLabel}
            {isActive && audioIsPlaying ? (
              <span className="np-bars" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            ) : null}
          </button>
        </footer>
      </div>

      <div className="np-sheen" aria-hidden="true" />

      {insertOpen && !isDecorative ? (
        <div className="np-insert" role="dialog" aria-modal="false" aria-label={headline}>
          <div className="np-insert-head">
            <h2 className="np-insert-title">{headline}</h2>
            <button type="button" className="np-icon-button" onClick={() => setInsertOpen(false)} aria-label={t("common.close")} title={t("common.close")}>
              <X size={16} />
            </button>
          </div>
          <div className="np-insert-body">
            {paragraphs.map((paragraph, index) => (
              <p key={`${article.id}-full-${index}`}>{paragraph}</p>
            ))}
            {article.sourceUrl ? (
              <p className="np-insert-source">
                <a href={article.sourceUrl} target="_blank" rel="noopener noreferrer">
                  {t("common.originalSource")} · {article.source}
                  <ExternalLink size={11} />
                </a>
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </article>
  );
});

/* ---- The paper on the desk ------------------------------------------------------------------- */

interface Turn {
  from: number;
  to: number;
  dir: 1 | -1;
  /** "interactive" while the corner is hovered or dragged; "auto" once the page is on its way. */
  mode: "interactive" | "auto";
}

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  moved: boolean;
  lastX: number;
  lastTime: number;
  velocityX: number;
}

interface NewspaperBroadsheetProps {
  /** The page asked for; the paper follows it one turn at a time. */
  pageIndex: number;
  newsData: NewsItem[];
  activeArticleId: string | null;
  edition: Edition;
  canNext: boolean;
  onTurn: (dir: 1 | -1) => void;
  onListen: (item: NewsItem, language?: "ta" | "en") => void;
  onReaction: (articleId: string, reaction: ReactionType) => void;
}

export function NewspaperBroadsheet({
  pageIndex,
  newsData,
  activeArticleId,
  edition,
  canNext,
  onTurn,
  onListen,
  onReaction,
}: NewspaperBroadsheetProps) {
  const { t } = useLanguage();
  const reduceMotion = useReducedMotion();
  const [displayedIndex, setDisplayedIndex] = useState(pageIndex);
  const [turn, setTurn] = useState<Turn | null>(null);
  const [printId, setPrintId] = useState<string | null>(() => newsData[pageIndex]?.id ?? null);

  const bookRef = useRef<HTMLDivElement>(null);
  const leafRef = useRef<HTMLDivElement>(null);
  const flapWrapRef = useRef<HTMLDivElement>(null);
  const flapRef = useRef<HTMLDivElement>(null);
  const flapShadeRef = useRef<HTMLDivElement>(null);
  const revealShadeRef = useRef<HTMLDivElement>(null);
  const sizeRef = useRef({ W: 1, H: 1 });
  /** Where the bottom-right corner of the turning sheet is; null while it lies flat. */
  const cornerRef = useRef<Point | null>(null);
  const animationRef = useRef<ReturnType<typeof animate> | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const hoverRef = useRef(false);

  // The paper follows the requested page one leaf at a time. (State adjusted during render,
  // so a turn starts in the same frame as the request.)
  if (pageIndex !== displayedIndex) {
    if (!turn) {
      if (reduceMotion || !newsData[displayedIndex] || !newsData[pageIndex]) {
        setDisplayedIndex(pageIndex);
      } else {
        setTurn({ from: displayedIndex, to: pageIndex, dir: pageIndex > displayedIndex ? 1 : -1, mode: "auto" });
      }
    } else if (turn.mode === "interactive") {
      // A key or button press while the corner is lifted: finish that turn, or drop it for another.
      setTurn(pageIndex === turn.to ? { ...turn, mode: "auto" } : null);
    }
  }
  // The press animation belongs to the page the paper opened at, not to later visits.
  if (printId && turn?.mode === "auto") setPrintId(null);

  const measure = useCallback(() => {
    const element = bookRef.current;
    if (element) sizeRef.current = { W: element.offsetWidth || 1, H: element.offsetHeight || 1 };
    return sizeRef.current;
  }, []);

  const applyCorner = useCallback((corner: Point) => {
    cornerRef.current = corner;
    const { W, H } = sizeRef.current;
    const leaf = leafRef.current;
    const flap = flapRef.current;
    const flapWrap = flapWrapRef.current;
    const flapShade = flapShadeRef.current;
    const revealShade = revealShadeRef.current;
    const fold = foldFor(corner, W, H);

    if (!fold) {
      if (leaf) leaf.style.clipPath = "";
      if (flapWrap) flapWrap.style.opacity = "0";
      if (revealShade) revealShade.style.opacity = "0";
      return;
    }

    if (leaf) leaf.style.clipPath = halfPlanePolygon(W, H, fold, -1);
    if (flap) {
      flap.style.clipPath = halfPlanePolygon(W, H, fold, 1);
      flap.style.transform = reflectionAcross(fold);
    }

    // Shading strips start on the fold line and run across the lifted side.
    const reach = Math.hypot(W, H) * 1.6;
    const alongFold = `translate(${fold.mx}px, ${fold.my}px) rotate(${Math.atan2(fold.ny, fold.nx)}rad) translate(0px, ${-reach}px)`;
    for (const strip of [flapShade, revealShade]) {
      if (!strip) continue;
      strip.style.width = `${reach}px`;
      strip.style.height = `${reach * 2}px`;
      strip.style.transform = alongFold;
    }

    // Past the spine the sheet is leaving the reader's page: let it fade away.
    const progress = clamp01((W - corner.x) / (2 * W));
    const presence = 1 - smoothstep(0.86, 1, progress);
    if (flapWrap) flapWrap.style.opacity = String(presence);
    if (revealShade) revealShade.style.opacity = String(Math.min(1, fold.dist / 70) * presence);
  }, []);

  const runTo = useCallback((target: Point, options: { duration: number; ease: [number, number, number, number]; lift?: number; onDone?: () => void }) => {
    animationRef.current?.stop();
    const { W, H } = sizeRef.current;
    const from = cornerRef.current ?? { x: W, y: H };
    const lift = options.lift ?? 0;
    const controls = animate(0, 1, {
      duration: options.duration,
      ease: options.ease,
      onUpdate: (v) => applyCorner({
        x: from.x + (target.x - from.x) * v,
        y: from.y + (target.y - from.y) * v - lift * Math.sin(Math.PI * v),
      }),
    });
    animationRef.current = controls;
    void controls.then(() => {
      if (animationRef.current !== controls) return;
      animationRef.current = null;
      options.onDone?.();
    });
  }, [applyCorner]);

  useLayoutEffect(() => {
    if (!turn) return;
    const { W, H } = measure();

    if (turn.mode === "interactive") {
      applyCorner(cornerRef.current ?? { x: W, y: H });
      if (!dragRef.current) runTo({ x: W - PEEK_OFFSET.x, y: H - PEEK_OFFSET.y }, { duration: 0.34, ease: SETTLE_EASE });
      return;
    }

    // Forward: the page lifts from wherever its corner is and lands past the spine.
    // Backward: the previous page comes back from past the spine and lies down on this one.
    applyCorner(turn.dir > 0 ? cornerRef.current ?? { x: W, y: H } : { x: -W, y: H });
    runTo(turn.dir > 0 ? { x: -W, y: H } : { x: W, y: H }, {
      duration: BROADSHEET_TURN_SECONDS,
      ease: TURN_EASE,
      lift: H * TURN_LIFT,
      onDone: () => {
        cornerRef.current = null;
        setDisplayedIndex(turn.to);
        setTurn(null);
      },
    });
  }, [turn, measure, applyCorner, runTo]);

  useEffect(() => () => {
    animationRef.current?.stop();
    animationRef.current = null;
  }, []);

  // Have the neighbouring pages' pictures ready before they are uncovered.
  const safeIndex = Math.max(0, Math.min(displayedIndex, newsData.length - 1));
  useEffect(() => {
    for (const index of [safeIndex + 1, safeIndex - 1]) {
      const item = newsData[index];
      if (!item) continue;
      const image = new Image();
      image.decoding = "async";
      image.src = getNewsIllustrationUrl(item);
    }
  }, [newsData, safeIndex]);

  if (newsData.length === 0) return null;

  const canLift = !reduceMotion && canNext && safeIndex < newsData.length - 1 && (!turn || turn.mode === "interactive");

  const startInteractive = () => {
    if (turn || !canLift) return false;
    measure();
    setTurn({ from: safeIndex, to: safeIndex + 1, dir: 1, mode: "interactive" });
    return true;
  };

  const settle = () => {
    const { W, H } = sizeRef.current;
    if (hoverRef.current) {
      runTo({ x: W - PEEK_OFFSET.x, y: H - PEEK_OFFSET.y }, { duration: 0.3, ease: SETTLE_EASE });
      return;
    }
    runTo({ x: W, y: H }, {
      duration: 0.3,
      ease: SETTLE_EASE,
      onDone: () => {
        cornerRef.current = null;
        setTurn((current) => (current?.mode === "interactive" ? null : current));
      },
    });
  };

  const handlePointerEnter = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse") return;
    hoverRef.current = true;
    if (turn?.mode === "interactive") {
      if (!dragRef.current) settle();
    } else {
      startInteractive();
    }
  };

  const handlePointerLeave = () => {
    hoverRef.current = false;
    if (turn?.mode === "interactive" && !dragRef.current) settle();
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if (!turn) {
      if (!startInteractive()) return;
    } else if (turn.mode !== "interactive") {
      return;
    }
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // The pointer is already gone; the drag simply ends on the next pointerup.
    }
    animationRef.current?.stop();
    animationRef.current = null;
    measure();
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      lastX: event.clientX,
      lastTime: event.timeStamp,
      velocityX: 0,
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const book = bookRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !book) return;
    if (!drag.moved) {
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) return;
      drag.moved = true;
    }
    const elapsed = Math.max(1, event.timeStamp - drag.lastTime);
    drag.velocityX = (event.clientX - drag.lastX) / elapsed;
    drag.lastX = event.clientX;
    drag.lastTime = event.timeStamp;

    const rect = book.getBoundingClientRect();
    const { W, H } = sizeRef.current;
    const local = {
      x: (event.clientX - rect.left) * (W / rect.width),
      y: (event.clientY - rect.top) * (H / rect.height),
    };
    applyCorner(constrainCorner(local, W, H));
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    const { W } = sizeRef.current;
    const cornerX = cornerRef.current?.x ?? W;
    // A click, a pull past a third of the page, or a flick to the left turns it.
    const commit = !drag.moved || W - cornerX > W * 0.3 || drag.velocityX < -0.5;
    if (commit && canNext) {
      setTurn((current) => (current ? { ...current, mode: "auto" } : current));
      onTurn(1);
    } else {
      settle();
    }
  };

  const handlePointerCancel = () => {
    dragRef.current = null;
    settle();
  };

  const turnReady = turn && newsData[turn.from] && newsData[turn.to] ? turn : null;
  const leafIndex = turnReady ? (turnReady.dir > 0 ? turnReady.from : turnReady.to) : -1;
  const underIndex = turnReady ? (turnReady.dir > 0 ? turnReady.to : turnReady.from) : -1;
  const slots: { index: number; role: PageRole }[] = turnReady
    ? [{ index: underIndex, role: "under" }, { index: leafIndex, role: "leaf" }]
    : [{ index: safeIndex, role: "main" }];
  const isLifting = turnReady?.mode === "interactive";
  const remaining = newsData.length - 1 - Math.max(safeIndex, turnReady ? Math.max(turnReady.from, turnReady.to) : 0);
  const stackSheets = Math.max(0, Math.min(3, remaining));

  return (
    <div ref={bookRef} className="np-book">
      {Array.from({ length: stackSheets }, (_, i) => stackSheets - i).map((depth) => (
        <div
          key={depth}
          className="np-stack-sheet"
          aria-hidden="true"
          style={{ transform: `translate(${depth * 3}px, ${depth * 3.5}px) rotate(${(depth % 2 ? 0.35 : -0.25) * depth}deg)` }}
        />
      ))}
      <div className="np-book-shadow" aria-hidden="true" />

      {slots.map(({ index, role }) => {
        const article = newsData[index];
        // Pages are keyed by story, so the page uncovered by a turn is the same element afterwards.
        const interactive = role === "main" || (role === "leaf" && isLifting);
        return (
          <div
            key={article.id}
            ref={role === "leaf" ? leafRef : undefined}
            className="np-slot"
            aria-hidden={interactive ? undefined : true}
            style={{
              zIndex: role === "leaf" ? 3 : 1,
              clipPath: role === "leaf" ? undefined : "none",
              pointerEvents: interactive ? "auto" : "none",
            }}
          >
            <BroadsheetPage
              article={article}
              pageNumber={index + 1}
              totalPages={newsData.length}
              edition={edition}
              role={role}
              isActive={activeArticleId === article.id}
              printIn={article.id === printId}
              onListen={onListen}
              onReaction={onReaction}
            />
          </div>
        );
      })}

      {turnReady ? (
        <>
          <div className="np-peel-clip" style={{ zIndex: 2 }} aria-hidden="true">
            <div ref={revealShadeRef} className="np-fold-gradient" style={{ opacity: 0, background: REVEAL_SHADOW }} />
          </div>
          <div ref={flapWrapRef} className="np-flap-wrap" style={{ zIndex: 4, opacity: 0 }} aria-hidden="true">
            <div ref={flapRef} className="np-flap" style={{ clipPath: "polygon(0px 0px, 0px 0px, 0px 0px)" }}>
              <div className="np-flap-showthrough" inert>
                <BroadsheetPage
                  article={newsData[leafIndex]}
                  pageNumber={leafIndex + 1}
                  totalPages={newsData.length}
                  edition={edition}
                  role="copy"
                  isActive={false}
                  onListen={onListen}
                  onReaction={onReaction}
                />
              </div>
              <div ref={flapShadeRef} className="np-fold-gradient" style={{ background: FLAP_SHADING }} />
            </div>
          </div>
        </>
      ) : null}

      {canLift ? (
        <div
          className="np-corner"
          aria-hidden="true"
          title={t("newspaper.turnHint")}
          onPointerEnter={handlePointerEnter}
          onPointerLeave={handlePointerLeave}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
        >
          {!isLifting ? <span className="np-corner-hint" /> : null}
        </div>
      ) : null}
    </div>
  );
}
