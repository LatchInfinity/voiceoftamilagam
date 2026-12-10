"use client";
import { useEffect } from "react";
import { AudioEngine } from "@/lib/audio-engine";
import { estimateNarrationSeconds } from "@/lib/audio-duration";
import { useAudioStore } from "@/store/audio-store";
import { useLanguage } from "@/components/language-provider";

// Voices load asynchronously (Edge adds its online Tamil voices last): wait this long for them.
const VOICES_WAIT_MS = 2500;
// A narration that "ends" this soon while several seconds of text remained was not spoken.
const SILENT_END_MS = 1500;
const SILENT_END_MIN_REMAINING_SECONDS = 4;

export function useBrowserNarration() {
  const provider = useAudioStore((s) => s.audioProvider);
  const text = useAudioStore((s) => s.narration);
  const language = useAudioStore((s) => s.language);
  const track = useAudioStore((s) => s.currentTrack);
  const { t } = useLanguage();

  useEffect(() => {
    if (provider !== "browser" || !track || !text) return;
    const synth = window.speechSynthesis;
    const state = useAudioStore.getState;
    const duration = Math.max(1, estimateNarrationSeconds(text, language === "en" ? "en" : "ta"));
    let utterance: SpeechSynthesisUtterance | null = null;
    let previousTime = performance.now();
    let speaking = false;
    let voicesWaited = false;
    let voicesTimer: number | undefined;

    function cancel() {
      if (utterance) {
        utterance.onend = null;
        utterance.onerror = null;
        utterance.onstart = null;
      }
      utterance = null;
      speaking = false;
      synth.cancel();
    }

    const voicesFor = (voices: SpeechSynthesisVoice[]) =>
      voices.filter((voice) => voice.lang.toLowerCase().replace("_", "-").startsWith(language));

    function onVoicesReady() {
      synth.removeEventListener("voiceschanged", onVoicesChanged);
      window.clearTimeout(voicesTimer);
      start();
    }

    // Edge lists its local voices first and adds the online ones (its Tamil voices) in later
    // "voiceschanged" events, so keep waiting until a matching voice appears or time runs out.
    function onVoicesChanged() {
      if (voicesFor(synth.getVoices()).length > 0) onVoicesReady();
    }

    function start() {
      cancel();
      const current = state();
      if (!current.isPlaying) return;

      const allVoices = synth.getVoices();
      const voices = voicesFor(allVoices);
      if (!voicesWaited && (allVoices.length === 0 || (language === "ta" && voices.length === 0))) {
        voicesWaited = true;
        synth.addEventListener("voiceschanged", onVoicesChanged);
        voicesTimer = window.setTimeout(onVoicesReady, VOICES_WAIT_MS);
        return;
      }
      // Without a Tamil voice (Chrome, Brave or Firefox on Windows, for example) the browser reads
      // Tamil text with an English voice: it says nothing and skips on to another story. Tell the
      // reader instead of playing the wrong thing.
      if (language === "ta" && voices.length === 0) {
        current.setError(t("audio.noTamilVoice"));
        return;
      }

      const startIndex = Math.min(text.length - 1, Math.floor(current.currentTime / duration * text.length));
      const remainingSeconds = duration * (1 - startIndex / text.length);
      const speech = new SpeechSynthesisUtterance(text.slice(startIndex));
      speech.lang = language === "ta" ? "ta-IN" : "en-IN";
      const preferred = AudioEngine.getInstance().getAvailableVoices(language, current.voiceGender);
      speech.voice = voices.find((voice) => voice.name === current.voice)
        || voices.find((voice) => preferred.some((match) => match.name === voice.name))
        || voices[0] || null;
      speech.rate = current.speed;
      speech.volume = current.volume;
      let startedAt = 0;
      speech.onstart = () => {
        speaking = true;
        previousTime = performance.now();
        startedAt = previousTime;
      };
      speech.onend = () => {
        if (state().currentTrack !== track) return;
        // Ending at once with most of the text left means the voice could not read it: stop with a
        // message rather than race through the queue to a story the voice happens to read.
        const spokenMs = startedAt ? performance.now() - startedAt : 0;
        if (spokenMs < SILENT_END_MS && remainingSeconds > SILENT_END_MIN_REMAINING_SECONDS) {
          state().setError(t("audio.playbackFailed"));
          return;
        }
        state().next();
      };
      speech.onerror = (event) => {
        if (event.error !== "canceled" && event.error !== "interrupted") state().setError(t("audio.playbackFailed"));
      };
      utterance = speech;
      synth.speak(speech);
    }

    const unsubscribe = useAudioStore.subscribe((current, previous) => {
      if (current.currentTrack !== track || current.audioProvider !== "browser") return;
      if (current.requestedSeek !== null) {
        current.clearRequestedSeek();
        start();
      } else if (current.speed !== previous.speed || current.volume !== previous.volume || current.voice !== previous.voice || current.voiceGender !== previous.voiceGender) {
        start();
      } else if (current.isPlaying !== previous.isPlaying) {
        if (!current.isPlaying) synth.pause();
        else if (utterance && synth.paused) {
          previousTime = performance.now();
          synth.resume();
        } else start();
      }
    });
    start();
    const timer = window.setInterval(() => {
      const current = state();
      if (!speaking || !current.isPlaying || current.currentTrack !== track) return;
      const now = performance.now();
      const elapsed = current.currentTime + (now - previousTime) * current.speed / 1000;
      previousTime = now;
      if (current.previewMode && elapsed >= current.previewDuration) current.next();
      else current.updateProgress(elapsed, duration);
    }, 250);
    return () => {
      unsubscribe();
      window.clearInterval(timer);
      synth.removeEventListener("voiceschanged", onVoicesChanged);
      window.clearTimeout(voicesTimer);
      cancel();
    };
  }, [provider, track, text, language, t]);
}
