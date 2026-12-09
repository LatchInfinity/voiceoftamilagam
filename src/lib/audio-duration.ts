/** Every news narration is written to play for about this long. */
export const NEWS_NARRATION_DURATION_SECONDS = 30;

/**
 * Typical text-to-speech speaking rates. Tamil words are long (agglutinative), so far
 * fewer of them fit in a second than English words. Used to size narrations to
 * NEWS_NARRATION_DURATION_SECONDS and to estimate progress for browser speech.
 */
export const NARRATION_WORDS_PER_SECOND = {
  ta: 1.7,
  en: 2.5,
} as const;

export function estimateNarrationSeconds(text: string, language: keyof typeof NARRATION_WORDS_PER_SECOND): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return words / NARRATION_WORDS_PER_SECOND[language];
}

export function formatAudioDuration(seconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;
  return `${minutes}:${remainingSeconds.toString().padStart(2, "0")}`;
}

export const NEWS_NARRATION_DURATION_LABEL = formatAudioDuration(NEWS_NARRATION_DURATION_SECONDS);
