"use client";
import { useEffect } from "react";
import { AudioEngine } from "@/lib/audio-engine";
import { estimateNarrationSeconds } from "@/lib/audio-duration";
import { useAudioStore } from "@/store/audio-store";
import { useLanguage } from "@/components/language-provider";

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
    function start() {
      cancel();
      const current = state();
      if (!current.isPlaying) return;
      const startIndex = Math.min(text.length - 1, Math.floor(current.currentTime / duration * text.length));
      const speech = new SpeechSynthesisUtterance(text.slice(startIndex));
      speech.lang = language === "ta" ? "ta-IN" : "en-IN";
      const voices = synth.getVoices().filter((voice) => voice.lang.toLowerCase().startsWith(language));
      const preferred = AudioEngine.getInstance().getAvailableVoices(language, current.voiceGender);
      speech.voice = voices.find((voice) => voice.name === current.voice)
        || voices.find((voice) => preferred.some((match) => match.name === voice.name))
        || voices[0] || null;
      speech.rate = current.speed;
      speech.volume = current.volume;
      speech.onstart = () => { speaking = true; previousTime = performance.now(); };
      speech.onend = () => { if (state().currentTrack === track) state().next(); };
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
    return () => { unsubscribe(); window.clearInterval(timer); cancel(); };
  }, [provider, track, text, language, t]);
}
