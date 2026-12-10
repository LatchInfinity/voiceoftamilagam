"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import { useAudioStore } from "@/store/audio-store";
import { useLanguage } from "@/components/language-provider";
import NarrationPrepCard from "@/components/audio/narration-prep-card";

const secondaryButton = "grid size-8 shrink-0 place-items-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white";

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const min = Math.floor(seconds / 60);
  const sec = Math.floor(seconds % 60);
  return `${min}:${sec.toString().padStart(2, "0")}`;
}

export default function NewspaperMiniPlayer() {
  const track = useAudioStore((s) => s.currentTrack);
  const isPlaying = useAudioStore((s) => s.isPlaying);
  const isLoading = useAudioStore((s) => s.isLoading);
  const error = useAudioStore((s) => s.error);
  const isPopupOpen = useAudioStore((s) => s.isPopupOpen);
  const currentTime = useAudioStore((s) => s.currentTime);
  const duration = useAudioStore((s) => s.duration);
  const progress = useAudioStore((s) => s.progress);
  const toggle = useAudioStore((s) => s.toggle);
  const prev = useAudioStore((s) => s.prev);
  const next = useAudioStore((s) => s.next);
  const reset = useAudioStore((s) => s.reset);
  const setPopupOpen = useAudioStore((s) => s.setPopupOpen);
  const { t, category } = useLanguage();
  const reduceMotion = useReducedMotion();

  if (!track || isPopupOpen) return null;

  const title = track.title || track.headline || t("common.news");
  const source = track.source || category(track.category);
  const status = isLoading ? t("common.loading") : isPlaying ? t("common.nowPlaying") : t("common.paused");
  const playLabel = isPlaying ? t("common.pauseAudio") : t("common.playAudio");

  return (
    <motion.section
      aria-label={t("audio.miniPlayer")}
      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="kural-mini-player flex items-center gap-1.5 rounded-full border border-white/15 bg-[#211b16]/95 p-1 pr-1.5 text-white shadow-[0_6px_24px_rgba(30,20,12,0.28)] backdrop-blur-md"
    >
      {/* While the story's narration is prepared; a fresh card (and step sequence) per story. */}
      <AnimatePresence mode="wait">
        {isLoading && !error && (
          <motion.div
            key={track.id}
            className="kl-prep-dock"
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.98 }}
            transition={{ duration: 0.18 }}
          >
            <NarrationPrepCard />
          </motion.div>
        )}
      </AnimatePresence>

      <button
        type="button"
        onClick={toggle}
        className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-white transition-colors hover:bg-accent-soft"
        aria-label={playLabel}
        title={playLabel}
      >
        {isLoading ? (
          <span className="size-3.5 rounded-full border-2 border-white/35 border-t-white motion-safe:animate-spin" />
        ) : isPlaying ? (
          <Pause size={15} fill="currentColor" />
        ) : (
          <Play size={15} fill="currentColor" />
        )}
      </button>

      <button
        type="button"
        onClick={() => setPopupOpen(true)}
        aria-label={`${t("common.openFullPlayer")}, ${title}`}
        title={title}
        className="min-w-0 flex-1 rounded px-1 text-left"
      >
        <span className="block truncate text-xs font-semibold leading-4">{title}</span>
        {error ? (
          // Why playback stopped (e.g. no Tamil voice in this browser); otherwise it just says "Paused".
          <span role="alert" title={error} className="line-clamp-2 whitespace-normal text-[10px] leading-4 text-amber-200">
            {error}
          </span>
        ) : (
          <span className="flex items-baseline gap-2 text-[10px] leading-4 text-white/65">
            <span className="truncate">{status} · {source}</span>
            <span className="shrink-0 tabular-nums">{formatTime(currentTime)} / {formatTime(duration)}</span>
          </span>
        )}
      </button>

      <div className="hidden shrink-0 items-center md:flex">
        <button
          type="button"
          onClick={prev}
          className={secondaryButton}
          aria-label={t("common.previousArticle")}
          title={t("common.previousArticle")}
        >
          <SkipBack size={14} fill="currentColor" />
        </button>
        <button
          type="button"
          onClick={next}
          className={secondaryButton}
          aria-label={t("common.nextArticle")}
          title={t("common.nextArticle")}
        >
          <SkipForward size={14} fill="currentColor" />
        </button>
      </div>

      <button
        type="button"
        onClick={reset}
        className={secondaryButton}
        aria-label={t("common.close")}
        title={t("common.close")}
      >
        <X size={15} />
      </button>

      <span aria-hidden="true" className="pointer-events-none absolute inset-x-6 bottom-0 h-0.5 overflow-hidden rounded-full bg-white/10">
        <span className="block h-full bg-accent-soft" style={{ width: `${progress}%` }} />
      </span>
    </motion.section>
  );
}
