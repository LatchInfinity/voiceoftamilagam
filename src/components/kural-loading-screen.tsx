"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  AudioLines,
  Coffee,
  FileText,
  Headphones,
  Mic,
  NotebookPen,
  Radio,
  SlidersHorizontal,
} from "lucide-react";

const LOADING_MESSAGES = [
  "Connecting to News Desk...",
  "Loading Headlines...",
  "Preparing Voice Broadcast...",
  "Checking Latest Updates...",
  "Finalizing Today's Bulletin...",
  "Ready...",
];

const HEADLINE_CARDS = [
  "Politics",
  "Business",
  "Sports",
  "Technology",
  "Education",
  "Weather",
  "Transport",
  "Local",
];

const WAVE_BARS = Array.from({ length: 46 }, (_, index) => index);

interface KuralLoadingScreenProps {
  exiting?: boolean;
}

export default function KuralLoadingScreen({ exiting = false }: KuralLoadingScreenProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [messageIndex, setMessageIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const visibleProgress = exiting ? 100 : progress;

  useEffect(() => {
    const messageTimer = window.setInterval(() => {
      setMessageIndex((current) => (current + 1) % LOADING_MESSAGES.length);
    }, 620);

    return () => window.clearInterval(messageTimer);
  }, []);

  useEffect(() => {
    const startedAt = performance.now();
    const duration = 2600;
    let progressTimer = 0;

    const updateProgress = () => {
      const elapsed = performance.now() - startedAt;
      const ratio = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - ratio, 2.4);
      setProgress(Math.min(100, Math.round(eased * 100)));
      if (ratio >= 1 && progressTimer) {
        window.clearInterval(progressTimer);
      }
    };

    updateProgress();
    progressTimer = window.setInterval(updateProgress, 110);
    return () => window.clearInterval(progressTimer);
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (media.matches) return;

    let frame = 0;
    const handlePointerMove = (event: PointerEvent) => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const x = (event.clientX / Math.max(window.innerWidth, 1) - 0.5) * 10;
        const y = (event.clientY / Math.max(window.innerHeight, 1) - 0.5) * 8;
        rootRef.current?.style.setProperty("--studio-x", `${x}px`);
        rootRef.current?.style.setProperty("--studio-y", `${y}px`);
      });
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div
      ref={rootRef}
      className={`kural-loading-screen kural-studio-loading${exiting ? " is-exiting" : ""}`}
      role="status"
      aria-live="polite"
      aria-label={`${LOADING_MESSAGES[messageIndex]} ${visibleProgress}%`}
      style={{ "--studio-progress": `${visibleProgress}%` } as CSSProperties}
    >
      <p className="kural-loading-screen-reader">
        {LOADING_MESSAGES[messageIndex]} {visibleProgress}%
      </p>

      <div className="kural-studio-grain" aria-hidden="true" />

      <div className="kural-studio-stage">
        <div className="kural-studio-decor" aria-hidden="true">
          <div className="kural-studio-object kural-studio-headphones">
            <Headphones size={62} strokeWidth={1.15} />
          </div>
          <div className="kural-studio-object kural-studio-mixer">
            <SlidersHorizontal size={58} strokeWidth={1.15} />
          </div>
          <div className="kural-studio-object kural-studio-script">
            <FileText size={44} strokeWidth={1.1} />
          </div>
          <div className="kural-studio-object kural-studio-coffee">
            <Coffee size={38} strokeWidth={1.15} />
          </div>
          <div className="kural-studio-object kural-studio-notebook">
            <NotebookPen size={42} strokeWidth={1.15} />
          </div>
        </div>

        <div className="kural-studio-recording" aria-hidden="true">
          <span />
          <strong>LIVE</strong>
        </div>

        <div className="kural-studio-microphone-wrap" aria-hidden="true">
          <div className="kural-studio-spotlight" />
          <div className="kural-studio-mic-shadow" />
          <div className="kural-studio-microphone">
            <div className="kural-studio-mic-head">
              <Mic size={86} strokeWidth={1.2} />
              <span />
              <span />
              <span />
            </div>
            <div className="kural-studio-mic-neck" />
            <div className="kural-studio-mic-base" />
            <div className="kural-studio-mic-light" />
          </div>

          <div className="kural-studio-rings">
            <span />
            <span />
            <span />
          </div>
        </div>

        <div className="kural-studio-brand">
          <AudioLines size={34} strokeWidth={1.35} aria-hidden="true" />
          <h1>KURAL</h1>
          <p>Voice News</p>
        </div>

        <div className="kural-studio-headline-track" aria-hidden="true">
          {HEADLINE_CARDS.map((card, index) => (
            <span key={card} style={{ "--card-index": index } as CSSProperties}>
              {card}
            </span>
          ))}
        </div>

        <div className="kural-studio-status">
          <div className="kural-studio-live-text">
            <span aria-hidden="true" />
            <strong>LIVE</strong>
            <em key={messageIndex}>{LOADING_MESSAGES[messageIndex]}</em>
          </div>

          <div className="kural-studio-progress-wave" aria-hidden="true">
            {WAVE_BARS.map((bar) => (
              <span key={bar} style={{ "--wave-index": bar } as CSSProperties} />
            ))}
          </div>

          <div className="kural-studio-percent">{visibleProgress}%</div>
        </div>

        <div className="kural-studio-broadcast-line" aria-hidden="true">
          <Radio size={16} strokeWidth={1.4} />
          <span />
        </div>
      </div>
    </div>
  );
}
