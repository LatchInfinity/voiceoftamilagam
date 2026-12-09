"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { illustrationUrl } from "@/lib/news-illustration";
import { NEWS_NARRATION_DURATION_SECONDS, formatAudioDuration } from "@/lib/audio-duration";

/**
 * Opening screen: "news becomes voice". A story card cycles through the same
 * editorial illustrations the feed uses while a playhead sweeps its printed lines
 * and turns them into a waveform. The progress bar is an audio scrubber running
 * to the 30-second length of every Kural bulletin.
 *
 * Text is bilingual on purpose: the screen shows before the language preference
 * is known, and Kural speaks both.
 */

const STAGES = [
  { ta: "செய்திகளை சேகரிக்கிறோம்", en: "Gathering today's stories" },
  { ta: "தலைப்புச் செய்திகளை தொகுக்கிறோம்", en: "Arranging the headlines" },
  { ta: "குரல் செய்திகள் தயாராகின்றன", en: "Preparing voice bulletins" },
  { ta: "இன்றைய செய்தி அறிக்கை தயார்", en: "Today's bulletin is ready" },
] as const;

const SLIDES = [
  { key: "rain", ta: "வானிலை", en: "Weather" },
  { key: "election", ta: "அரசியல்", en: "Politics" },
  { key: "cricket", ta: "விளையாட்டு", en: "Sports" },
  { key: "train", ta: "போக்குவரத்து", en: "Transport" },
  { key: "farm", ta: "வேளாண்மை", en: "Farming" },
] as const;

const LINE_WIDTHS = ["94%", "81%", "58%"];
const WAVE_BARS = Array.from({ length: 34 }, (_, index) => index);
const LOAD_DURATION_MS = 2600;

interface KuralLoadingScreenProps {
  exiting?: boolean;
}

export default function KuralLoadingScreen({ exiting = false }: KuralLoadingScreenProps) {
  const [progress, setProgress] = useState(0);
  const visibleProgress = exiting ? 100 : progress;
  const stage = STAGES[Math.min(STAGES.length - 1, Math.floor(visibleProgress / 30))];
  const elapsed = formatAudioDuration(Math.round((visibleProgress / 100) * NEWS_NARRATION_DURATION_SECONDS));
  const total = formatAudioDuration(NEWS_NARRATION_DURATION_SECONDS);

  useEffect(() => {
    // A timer rather than requestAnimationFrame: frames pause in background tabs.
    const startedAt = performance.now();
    const tick = () => {
      const ratio = Math.min(1, (performance.now() - startedAt) / LOAD_DURATION_MS);
      setProgress(Math.round((1 - Math.pow(1 - ratio, 2.4)) * 100));
      if (ratio >= 1) window.clearInterval(timer);
    };
    const timer = window.setInterval(tick, 100);
    tick();
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div
      className={`kl-loader${exiting ? " is-exiting" : ""}`}
      role="status"
      aria-live="polite"
      style={{ "--kl-progress": `${visibleProgress}%` } as CSSProperties}
    >
      <p className="kl-sr-only">
        {stage.ta} · {stage.en} · {visibleProgress}%
      </p>

      <div className="kl-loader-paper" aria-hidden="true" />
      <div className="kl-loader-rings" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>

      <div className="kl-loader-stage" aria-hidden="true">
        <div className="kl-loader-live">
          <span className="kl-live-dot" />
          நேரலை · LIVE
        </div>

        <div className="kl-loader-masthead">
          <h1 className="kl-wordmark" lang="ta">குரல்</h1>
          <div className="kl-masthead-rule">
            <span />
            <strong>KURAL</strong>
            <span />
          </div>
          <p className="kl-loader-tagline">
            <span lang="ta">தமிழ் குரல் செய்திகள்</span>
            <span className="kl-dot-sep" />
            <span>Tamil Voice News</span>
          </p>
        </div>

        <div className="kl-loader-card">
          <div className="kl-loader-art kl-slideshow">
            {SLIDES.map((slide, index) => (
              <div key={slide.key} className="kl-slide" style={{ "--i": index } as CSSProperties}>
                {/* Static SVG artwork served from /illustrations. */}
                <img src={illustrationUrl(slide.key)} alt="" draggable={false} />
                <span className="kl-slide-badge">
                  <span lang="ta">{slide.ta}</span> · {slide.en}
                </span>
              </div>
            ))}
            <span className="kl-loader-duration">▶ {total}</span>
          </div>

          <div className="kl-loader-copy">
            <div className="kl-loader-lines">
              {LINE_WIDTHS.map((width) => (
                <span key={width} style={{ width }} />
              ))}
            </div>
            <div className="kl-loader-voice">
              <div className="kl-loader-wave">
                {WAVE_BARS.map((bar) => (
                  <span key={bar} style={{ "--b": bar } as CSSProperties} />
                ))}
              </div>
            </div>
            <span className="kl-loader-playhead" />
          </div>
        </div>

        <div className="kl-loader-status">
          <p key={stage.en} className="kl-loader-message">
            <span lang="ta">{stage.ta}</span>
            <em>{stage.en}</em>
          </p>
          <div className="kl-scrubber">
            <span className="kl-scrubber-time">{elapsed}</span>
            <div className="kl-scrubber-track">
              <span className="kl-scrubber-fill" />
              <span className="kl-scrubber-knob" />
            </div>
            <span className="kl-scrubber-time">{total}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
