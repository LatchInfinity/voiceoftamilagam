"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { useLanguage } from "@/components/language-provider";

/**
 * "Kural studio": the top part of the mini player, which grows upwards into it while a story's
 * narration is prepared (newspaper-mini-player.tsx opens and closes it).
 *
 * The first listen of a story is recorded by the server (a few seconds); later listens come from
 * the cache and are ready before the player opens it (after 1.5 s), so it only appears when there
 * is a real wait. It reuses the opening screen's "news becomes voice" motif: a playhead sweeps the
 * story's printed lines and turns them into a waveform, while the steps say what is happening. The
 * player mounts a fresh studio for each story, so the steps restart.
 */

const STEPS = [
  { key: "audio.prepReading", at: 0 },
  { key: "audio.prepVoice", at: 2900 },
  { key: "audio.prepRecording", at: 5600 },
  { key: "audio.prepAlmost", at: 10000 },
] as const;

const WAVE_BARS = Array.from({ length: 44 }, (_, index) => index);

export default function NarrationPrepCard() {
  const { t } = useLanguage();
  const [step, setStep] = useState(0);

  useEffect(() => {
    const timers = STEPS.slice(1).map((entry, index) => window.setTimeout(() => setStep(index + 1), entry.at));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, []);

  return (
    <div className="kl-prep" data-step={step} role="status" aria-live="polite">
      <span className="kl-sr-only">{t("common.preparingAudio")}</span>

      <div className="kl-prep-head" aria-hidden="true">
        <span className="kl-prep-medal" lang="ta">
          <span className="kl-prep-ring" />
          <span className="kl-prep-ring" />
          கு
        </span>

        <div className="kl-prep-copy">
          <div className="kl-prep-meta">
            <span className="kl-prep-studio">
              <i />
              {t("audio.prepStudio")}
            </span>
            <span className="kl-prep-dots">
              {STEPS.map((entry, index) => (
                <span key={entry.key} data-on={index <= step ? "" : undefined} data-now={index === step ? "" : undefined} />
              ))}
            </span>
          </div>
          {/* Keyed so each new step slides in. */}
          <p key={step} className="kl-prep-step">{t(STEPS[step].key)}</p>
        </div>
      </div>

      <div className="kl-prep-strip" aria-hidden="true">
        <div className="kl-prep-lines">
          <span />
          <span />
          <span />
        </div>
        <div className="kl-prep-voice">
          <div className="kl-prep-wave">
            {WAVE_BARS.map((bar) => (
              <span key={bar} style={{ "--b": bar } as CSSProperties} />
            ))}
          </div>
        </div>
        <span className="kl-prep-playhead" />
      </div>

      <p className="kl-prep-hint" aria-hidden="true">{t("audio.prepHint")}</p>
      <span className="kl-prep-progress" aria-hidden="true"><span /></span>
    </div>
  );
}

/** Three bouncing bars for a Listen button whose story is being prepared. */
export function PrepEqualizer() {
  return (
    <span className="kl-prep-eq" aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}
