"use client";

import { useMemo } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import { useAudioStore } from "@/store/audio-store";
import { useLanguage } from "@/components/language-provider";

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const min = Math.floor(seconds / 60);
  const sec = Math.floor(seconds % 60);
  return `${min}:${sec.toString().padStart(2, "0")}`;
}

export default function NewspaperMiniPlayer() {
  const track = useAudioStore((s) => s.currentTrack);
  const title = useAudioStore((s) => s.title);
  const isPlaying = useAudioStore((s) => s.isPlaying);
  const isLoading = useAudioStore((s) => s.isLoading);
  const isPopupOpen = useAudioStore((s) => s.isPopupOpen);
  const currentTime = useAudioStore((s) => s.currentTime);
  const duration = useAudioStore((s) => s.duration);
  const progress = useAudioStore((s) => s.progress);
  const toggle = useAudioStore((s) => s.toggle);
  const prev = useAudioStore((s) => s.prev);
  const next = useAudioStore((s) => s.next);
  const reset = useAudioStore((s) => s.reset);
  const { t } = useLanguage();

  const displayTitle = title || track?.headline || t("common.news");
  const metaLabel = useMemo(() => {
    if (!track) return "";
    const source = track.source || track.category || t("common.news");
    const length = duration > 0 ? formatTime(duration) : "";
    return [source, length].filter(Boolean).join(" · ");
  }, [duration, t, track]);

  if (!track) return null;

  return (
    <AnimatePresence>
      {!isPopupOpen && (
        <motion.div
          key="desktop-newspaper-player"
          role="region"
          initial={{ opacity: 0, y: 28 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 28 }}
          transition={{ type: "spring", stiffness: 320, damping: 28 }}
          className="fixed inset-x-0 bottom-0 z-[160] hidden min-h-11 border-t border-white/10 bg-[#11100d] text-left text-white shadow-[0_-14px_38px_rgba(0,0,0,0.28)] md:block"
          aria-label={t("common.openAudioPlayer")}
        >
          <span className="absolute inset-x-0 top-0 h-px bg-white/10" aria-hidden="true" />
          <span className="absolute inset-x-0 top-0 h-px bg-[var(--color-accent)]" style={{ width: `${progress}%` }} aria-hidden="true" />
          <span className="mx-auto flex h-11 max-w-7xl items-center gap-3 px-4">
            <button
              type="button"
              onClick={prev}
              className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-white/70 transition-colors hover:bg-white/[0.1] hover:text-white"
              aria-label={t("common.previousArticle")}
              title={t("common.previousArticle")}
            >
              <SkipBack size={12} fill="currentColor" />
            </button>

            <button
              type="button"
              onClick={toggle}
              className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[var(--color-accent)] text-white shadow-sm transition-colors hover:bg-[var(--color-accent-soft)]"
              aria-label={isPlaying ? t("common.pauseAudio") : t("common.playAudio")}
              title={isPlaying ? t("common.pauseAudio") : t("common.playAudio")}
            >
              {isLoading ? (
                <span className="h-3 w-3 rounded-full border-2 border-white/35 border-t-white animate-spin" />
              ) : isPlaying ? (
                <Pause size={12} fill="currentColor" />
              ) : (
                <Play size={12} fill="currentColor" />
              )}
            </button>

            <button
              type="button"
              onClick={next}
              className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-white/70 transition-colors hover:bg-white/[0.1] hover:text-white"
              aria-label={t("common.nextArticle")}
              title={t("common.nextArticle")}
            >
              <SkipForward size={12} fill="currentColor" />
            </button>

            <span className="min-w-0 flex-1">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="shrink-0 text-[10px] font-black text-[var(--color-accent-soft)]">
                  {isPlaying ? t("common.nowPlaying") : isLoading ? t("common.loading") : t("common.paused")}
                </span>
                <span className="shrink-0 text-white/35">·</span>
                <span className="truncate text-[11px] font-semibold leading-none text-white">
                  {displayTitle}
                </span>
              </span>
              <span className="mt-0.5 block truncate text-[9px] font-medium leading-none text-white/45">
                {metaLabel}
              </span>
            </span>

            <span className="shrink-0 font-mono text-[10px] tabular-nums text-white/50">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>

            <button
              type="button"
              onClick={reset}
              className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-white/70 transition-colors hover:border-red-400/40 hover:bg-red-500/15 hover:text-red-100"
              aria-label={t("common.close")}
              title={t("common.close")}
            >
              <X size={12} />
            </button>
          </span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
