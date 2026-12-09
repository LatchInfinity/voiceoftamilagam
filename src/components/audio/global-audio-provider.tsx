"use client";
import { csrfHeaders } from "@/lib/client-auth";

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useBrowserNarration } from "./use-browser-narration";
import { useAudioStore } from "@/store/audio-store";
import type { AudioProvider, AudioTrack } from "@/lib/audio-engine";
import { getArticleSpeechText, isMostlyTamil } from "@/lib/news-text";
import { useLanguage } from "@/components/language-provider";

interface GlobalAudioProviderProps {
  children: ReactNode;
}

const MEDIA_ERR_ABORTED = 1;
const AUDIO_PROBE_TIMEOUT_MS = 10000;
const AUDIO_READY_TIMEOUT_MS = 30000;
const TTS_GENERATION_SPEED = 1;

interface TtsReadyResponse {
  status?: string;
  audioUrl?: string;
  provider?: AudioProvider;
  contentType?: string;
  voiceName?: string;
  cache?: string;
  cacheKey?: string;
}

function providerFromValue(value: string | null | undefined): AudioProvider {
  if (value === "sarvam" || value === "elevenlabs" || value === "openai" || value === "browser") return value;
  return "none";
}

function isSupportedAudioType(value: string | null | undefined): boolean {
  const contentType = (value || "").split(";")[0].trim().toLowerCase();
  return contentType === "audio/mpeg"
    || contentType === "audio/mp3"
    || contentType === "audio/wav"
    || contentType === "audio/x-wav"
    || contentType === "audio/wave";
}

function audioErrorDetails(audio: HTMLAudioElement): Record<string, unknown> {
  const code = audio.error?.code || 0;
  const messages: Record<number, string> = {
    1: "Media loading was aborted",
    2: "Network error while loading audio",
    3: "Audio decoding failed",
    4: "Audio source is not supported",
  };

  return {
    code,
    message: messages[code] || "Unknown audio error",
    src: audio.currentSrc || audio.src || "",
    networkState: audio.networkState,
    readyState: audio.readyState,
  };
}

function mediaErrorMessage(audio: HTMLAudioElement): string {
  const details = audioErrorDetails(audio);
  return typeof details.message === "string" ? details.message : "Audio playback failed";
}

function resolveAudioUrl(value: string | undefined): string {
  if (!value) throw new Error("Audio API did not return an audio URL");
  const rawUrl = value.trim();
  if (rawUrl.startsWith("/api/tts/audio/")) return rawUrl;

  const url = new URL(rawUrl, window.location.href);
  if (url.origin !== window.location.origin || !url.pathname.startsWith("/api/tts/audio/")) {
    throw new Error("Audio API returned an invalid audio URL");
  }
  return url.href;
}

function abortError(): DOMException {
  return new DOMException("Audio request was aborted", "AbortError");
}

const MEDIA_ERR_DECODE = 3;
const MEDIA_ERR_SRC_NOT_SUPPORTED = 4;

// corrupt: the server's cached file itself is bad, so a forced regeneration can help.
// status: HTTP status of a failed /api/tts call (4xx responses are not retried).
class AudioLoadError extends Error {
  corrupt: boolean;
  status: number;

  constructor(message: string, options: { corrupt?: boolean; status?: number } = {}) {
    super(message);
    this.name = "AudioLoadError";
    this.corrupt = Boolean(options.corrupt);
    this.status = options.status || 0;
  }
}

function isCorruptAudioError(err: unknown): boolean {
  return err instanceof AudioLoadError && err.corrupt;
}

function isRetryableAudioError(err: unknown): boolean {
  return !(err instanceof AudioLoadError && err.status >= 400 && err.status < 500);
}

function createEnglishNarration(track: AudioTrack): string {
  const script = (track.script || "").trim();
  if (script && !isMostlyTamil(script)) return script;

  const englishTrack = {
    ...track,
    englishHeadline: track.englishHeadline && !isMostlyTamil(track.englishHeadline) ? track.englishHeadline : "",
    englishSummary: track.englishSummary && !isMostlyTamil(track.englishSummary) ? track.englishSummary : "",
  };
  const narration = getArticleSpeechText(englishTrack, "en").trim();
  if (narration && !isMostlyTamil(narration)) return narration;

  return [
    englishTrack.englishHeadline || track.title || track.headline,
    englishTrack.englishSummary || track.articleText || track.content || script,
  ].filter(Boolean).join(". ").trim();
}

async function probeAudioUrl(audioUrl: string, signal: AbortSignal): Promise<void> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), AUDIO_PROBE_TIMEOUT_MS);
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort, { once: true });

  try {
    const response = await fetch(audioUrl, {
      method: "HEAD",
      cache: "no-store",
      signal: controller.signal,
    });
    const contentType = response.headers.get("content-type");

    console.log("[AUDIO HTTP STATUS]", {
      url: audioUrl,
      status: response.status,
      contentType,
      ok: response.ok,
    });

    if (!response.ok) {
      throw new AudioLoadError(`Audio URL returned HTTP ${response.status}`, { corrupt: response.status === 404 });
    }
    if (!isSupportedAudioType(contentType)) {
      throw new AudioLoadError(`Audio URL returned invalid content-type: ${contentType || "unknown"}`, { corrupt: true });
    }
  } finally {
    window.clearTimeout(timeout);
    signal.removeEventListener("abort", abort);
  }
}

async function requestTtsAudio(
  track: AudioTrack,
  narration: string,
  language: string,
  voiceGender: string,
  speed: number,
  forceRegenerate: boolean,
  signal: AbortSignal,
): Promise<TtsReadyResponse & { audioUrl: string }> {
  const response = await fetch("/api/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...csrfHeaders() },
    body: JSON.stringify({
      newsId: track.articleId,
      text: narration,
      language,
      gender: voiceGender,
      speed,
      forceRegenerate,
    }),
    signal,
  });

  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response.json().catch(() => ({})) as TtsReadyResponse & { error?: string; message?: string }
    : {} as TtsReadyResponse & { error?: string; message?: string };

  console.log("[AUDIO API RESPONSE]", {
    status: response.status,
    ok: response.ok,
    audioStatus: data.status || "error",
    cache: data.cache || null,
    cacheKey: data.cacheKey || null,
    contentType: data.contentType || contentType || null,
    forceRegenerate,
  });

  if (!response.ok) {
    throw new AudioLoadError(data.error || data.message || response.statusText || "Audio request failed", { status: response.status });
  }
  if (data.status !== "ready") {
    throw new Error(`Audio API returned status=${data.status || "unknown"}`);
  }

  if (data.provider === "browser") return { ...data, audioUrl: "" };
  const audioUrl = resolveAudioUrl(data.audioUrl);
  if (!isSupportedAudioType(data.contentType)) {
    throw new AudioLoadError(`Audio API returned invalid content-type: ${data.contentType || "unknown"}`, { corrupt: true });
  }

  console.log("[AUDIO URL]", {
    url: audioUrl,
    cacheKey: data.cacheKey || null,
    provider: data.provider || "none",
  });

  return {
    ...data,
    audioUrl,
  };
}

function waitForAudioCanPlay(audio: HTMLAudioElement, signal: AbortSignal): Promise<void> {
  if (audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error("Audio timed out before it could play"));
    }, AUDIO_READY_TIMEOUT_MS);

    const cleanup = () => {
      window.clearTimeout(timeout);
      audio.removeEventListener("canplay", handleCanPlay);
      audio.removeEventListener("error", handleError);
      signal.removeEventListener("abort", handleAbort);
    };
    const handleCanPlay = () => {
      cleanup();
      resolve();
    };
    const handleError = () => {
      cleanup();
      const code = audio.error?.code || 0;
      reject(new AudioLoadError(mediaErrorMessage(audio), {
        corrupt: code === MEDIA_ERR_DECODE || code === MEDIA_ERR_SRC_NOT_SUPPORTED,
      }));
    };
    const handleAbort = () => {
      cleanup();
      reject(abortError());
    };

    audio.addEventListener("canplay", handleCanPlay, { once: true });
    audio.addEventListener("error", handleError, { once: true });
    signal.addEventListener("abort", handleAbort, { once: true });
  });
}

export default function GlobalAudioProvider({ children }: GlobalAudioProviderProps) {
  useBrowserNarration();
  const audioProvider = useAudioStore((s) => s.audioProvider);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastEndedAdvanceRef = useRef<string>("");
  const autoPlayTrackRef = useRef<string>("");
  const { t } = useLanguage();

  const currentTrack = useAudioStore((s) => s.currentTrack);
  const language = useAudioStore((s) => s.language);
  const voiceGender = useAudioStore((s) => s.voiceGender);
  const speed = useAudioStore((s) => s.speed);
  const volume = useAudioStore((s) => s.volume);
  const isPlaying = useAudioStore((s) => s.isPlaying);
  const audioUrl = useAudioStore((s) => s.audioUrl);
  const requestedSeek = useAudioStore((s) => s.requestedSeek);
  const setAudioLoading = useAudioStore((s) => s.setAudioLoading);
  const setAudioReady = useAudioStore((s) => s.setAudioReady);
  const setError = useAudioStore((s) => s.setError);
  const updateProgress = useAudioStore((s) => s.updateProgress);
  const clearRequestedSeek = useAudioStore((s) => s.clearRequestedSeek);

  const trackKey = useMemo(() => {
    if (!currentTrack) return "";
    return [
      currentTrack.articleId,
      currentTrack.title,
      language,
      voiceGender,
    ].join("|");
  }, [currentTrack, language, voiceGender]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    audio.volume = volume;
  }, [volume]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    // load() resets playbackRate to defaultPlaybackRate, so set both to keep the speed across tracks.
    audio.defaultPlaybackRate = speed;
    audio.playbackRate = speed;
  }, [speed]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleProgress = () => {
      const current = audio.currentTime || 0;
      const dur = audio.duration || 0;
      const state = useAudioStore.getState();
      const previewLimit = state.previewMode ? state.previewDuration : 0;
      const displayDuration = previewLimit > 0 ? previewLimit : dur;
      updateProgress(current, displayDuration);

      if (previewLimit > 0 && current >= previewLimit && state.isPlaying) {
        const previewKey = [
          "preview",
          state.currentTrack?.articleId || "",
          state.currentIndex,
          previewLimit,
        ].join("|");
        if (!state.currentTrack || lastEndedAdvanceRef.current === previewKey) return;
        lastEndedAdvanceRef.current = previewKey;
        audio.pause();

        if (state.currentIndex < state.queue.length - 1) {
          const nextTrack = state.queue[state.currentIndex + 1];
          autoPlayTrackRef.current = nextTrack?.articleId || nextTrack?.id || "";
          state.next();
        } else {
          autoPlayTrackRef.current = "";
          state.finishTrack();
        }
      }
    };
    const logLoaded = (event: string) => {
      console.log("[AUDIO LOADED]", {
        event,
        url: audio.currentSrc || audio.src || "",
        duration: Number.isFinite(audio.duration) ? audio.duration : null,
        readyState: audio.readyState,
        networkState: audio.networkState,
      });
    };
    const resumeIfUnexpectedlyPaused = () => {
      const state = useAudioStore.getState();
      if (!state.isPlaying || state.isLoading || !audio.src || audio.ended) return;

      const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
      if (duration > 0 && audio.currentTime >= duration - 0.35) return;

      void audio.play().catch(() => undefined);
    };
    const handleExternalPause = () => {
      const state = useAudioStore.getState();
      if (!state.isPlaying || state.isLoading || !audio.src || audio.ended) return;

      const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
      if (duration > 0 && audio.currentTime >= duration - 0.35) return;

      // The OS, headset or lock screen paused the element: sync the store instead of resuming.
      state.pause();
    };
    const handleReady = () => {
      logLoaded("canplay");
      useAudioStore.getState().setAudioLoading(false);
      handleProgress();
    };
    const handleLoadedMetadata = () => {
      logLoaded("loadedmetadata");
      handleProgress();
    };
    const handlePlaying = () => {
      console.log("[AUDIO PLAYING]", {
        url: audio.currentSrc || audio.src || "",
        currentTime: audio.currentTime || 0,
        duration: Number.isFinite(audio.duration) ? audio.duration : null,
      });
      useAudioStore.getState().setAudioLoading(false);
      handleProgress();
    };
    const handleEnded = () => {
      const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
      if (!audio.ended && duration > 0 && audio.currentTime < duration - 0.5 && useAudioStore.getState().isPlaying) {
        resumeIfUnexpectedlyPaused();
        return;
      }

      handleProgress();
      const state = useAudioStore.getState();
      const endedKey = [
        state.currentTrack?.articleId || "",
        state.currentIndex,
        audio.currentSrc || audio.src || "",
      ].join("|");
      if (!state.currentTrack || lastEndedAdvanceRef.current === endedKey) return;
      lastEndedAdvanceRef.current = endedKey;

      if (state.currentIndex < state.queue.length - 1) {
        const nextTrack = state.queue[state.currentIndex + 1];
        autoPlayTrackRef.current = nextTrack?.articleId || nextTrack?.id || "";
        state.next();
      } else {
        autoPlayTrackRef.current = "";
        state.finishTrack();
      }
    };
    const handleError = () => {
      if (!audio.src) return;
      if (audio.error?.code === MEDIA_ERR_ABORTED) return;
      console.error("[AUDIO ERROR]", audioErrorDetails(audio));
      useAudioStore.getState().setError(t("audio.playbackFailed"));
      // The element is now in an error state; clearing the URL makes the next Play reload the track.
      useAudioStore.setState({ audioUrl: "" });
    };

    audio.addEventListener("loadedmetadata", handleLoadedMetadata);
    audio.addEventListener("durationchange", handleProgress);
    audio.addEventListener("timeupdate", handleProgress);
    audio.addEventListener("canplay", handleReady);
    audio.addEventListener("playing", handlePlaying);
    audio.addEventListener("pause", handleExternalPause);
    audio.addEventListener("ended", handleEnded);
    audio.addEventListener("error", handleError);

    return () => {
      audio.removeEventListener("loadedmetadata", handleLoadedMetadata);
      audio.removeEventListener("durationchange", handleProgress);
      audio.removeEventListener("timeupdate", handleProgress);
      audio.removeEventListener("canplay", handleReady);
      audio.removeEventListener("playing", handlePlaying);
      audio.removeEventListener("pause", handleExternalPause);
      audio.removeEventListener("ended", handleEnded);
      audio.removeEventListener("error", handleError);
    };
  }, [t, updateProgress]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audioProvider === "browser" || !audio || requestedSeek === null) return;

    const target = Math.max(0, Math.min(requestedSeek, Number.isFinite(audio.duration) ? audio.duration : requestedSeek));
    audio.currentTime = target;
    updateProgress(target, audio.duration || undefined);
    clearRequestedSeek();
  }, [audioProvider, clearRequestedSeek, requestedSeek, updateProgress]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    abortRef.current?.abort();
    lastEndedAdvanceRef.current = "";

    if (!currentTrack) {
      autoPlayTrackRef.current = "";
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();

    const loadAudio = async () => {
      setAudioLoading(true);

      try {
        const narration = language === "ta"
          ? (currentTrack.script || getArticleSpeechText(currentTrack, "ta")).trim()
          : createEnglishNarration(currentTrack);

        if (controller.signal.aborted) return;

        let lastError: unknown = null;
        let regenerate = false;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          // Only ask the server to regenerate (paid) when its cached file was actually bad.
          const forceRegenerate = regenerate;
          try {
            console.log("[AUDIO START]", {
              articleId: currentTrack.articleId,
              attempt: attempt + 1,
              forceRegenerate,
            });

            const ready = await requestTtsAudio(
              currentTrack,
              narration,
              language,
              voiceGender,
              TTS_GENERATION_SPEED,
              forceRegenerate,
              controller.signal,
            );

            if (controller.signal.aborted) return;
            if (ready.provider === "browser") {
              if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
                setError(t("audio.playbackFailed"));
                return;
              }
              setAudioReady("", narration, "browser");
              return;
            }
            await probeAudioUrl(ready.audioUrl, controller.signal);
            if (controller.signal.aborted) return;

            console.log("[AUDIO URL]", {
              url: ready.audioUrl,
              attempt: attempt + 1,
            });

            audio.preload = "auto";
            audio.src = ready.audioUrl;
            audio.load();
            await waitForAudioCanPlay(audio, controller.signal);
            if (controller.signal.aborted) return;
            audio.playbackRate = useAudioStore.getState().speed;

            const provider = providerFromValue(ready.provider);
            const notice = ready.voiceName ? t("audio.voiceNotice", { name: ready.voiceName }) : null;
            setAudioReady(ready.audioUrl, narration, provider, notice);

            const shouldPlay = useAudioStore.getState().isPlaying || autoPlayTrackRef.current === currentTrack.articleId;
            if (shouldPlay) {
              try {
                useAudioStore.getState().play();
                audio.currentTime = 0;
                await audio.play();
                autoPlayTrackRef.current = "";
              } catch (err) {
                const name = err instanceof DOMException ? err.name : "";
                if (name === "NotAllowedError") {
                  setError(t("audio.tapPlay"));
                  return;
                }
                // play() was interrupted by pause(); the audio is fine, so don't retry.
                if (name === "AbortError") return;
                throw err;
              }
            }

            return;
          } catch (err) {
            if (controller.signal.aborted) return;
            lastError = err;
            const retrying = attempt === 0 && isRetryableAudioError(err);
            regenerate = isCorruptAudioError(err);
            console.error("[AUDIO ERROR]", {
              articleId: currentTrack.articleId,
              attempt: attempt + 1,
              retrying,
              regenerate: retrying && regenerate,
              message: err instanceof Error ? err.message : String(err),
            });
            audio.pause();
            audio.removeAttribute("src");
            audio.load();
            if (!retrying) break;
          }
        }

        throw lastError instanceof Error ? lastError : new Error("Unable to generate audio.");
      } catch {
        if (controller.signal.aborted) return;
        setError(t("audio.generateFailed"));
      }
    };

    void loadAudio();

    return () => controller.abort();
  }, [currentTrack, language, setAudioLoading, setAudioReady, setError, t, trackKey, voiceGender]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audioProvider === "browser" || !audio || !currentTrack) return;

    if (!isPlaying) {
      audio.pause();
      return;
    }

    if (!audioUrl) {
      setAudioLoading(true);
      return;
    }

    console.log("[AUDIO START]", {
      action: "resume",
      url: audioUrl,
    });
    console.log("[AUDIO URL]", {
      url: audioUrl,
    });
    void audio.play().catch((err) => {
      const name = err instanceof DOMException ? err.name : "";
      console.error("[AUDIO ERROR]", {
        action: "resume",
        url: audioUrl,
        message: err instanceof Error ? err.message : String(err),
      });
      setError(name === "NotAllowedError" ? t("audio.tapPlay") : t("audio.playbackCouldNotStart"));
    });
  }, [audioProvider, audioUrl, currentTrack, isPlaying, setAudioLoading, setError, t]);

  useEffect(() => () => {
    abortRef.current?.abort();
  }, []);

  return (
    <>
      {children}
      <audio ref={audioRef} preload="auto" aria-hidden="true" />
    </>
  );
}
