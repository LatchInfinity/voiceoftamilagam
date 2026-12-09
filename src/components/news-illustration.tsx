"use client";

import { useMemo } from "react";
import { Play } from "lucide-react";
import { getNewsIllustrationUrl, type NewsIllustrationInput } from "@/lib/news-illustration";
import { NEWS_NARRATION_DURATION_LABEL } from "@/lib/audio-duration";

type NewsIllustrationProps = {
  item: NewsIllustrationInput & { imageUrl?: string | null; aiImageUrl?: string | null };
  className?: string;
  /** Load immediately (above-the-fold hero); cards lazy-load. */
  priority?: boolean;
};

/** The story-specific editorial illustration, filling its positioned parent. */
export default function NewsIllustration({ item, className = "", priority = false }: NewsIllustrationProps) {
  const src = useMemo(() => getNewsIllustrationUrl(item), [item]);

  return (
    // Static SVG artwork: next/image optimisation adds nothing for vector files.
    <img
      src={src}
      alt=""
      aria-hidden="true"
      draggable={false}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      className={`absolute inset-0 h-full w-full object-cover ${className}`}
    />
  );
}

/**
 * Image header for the padded (p-5) audio news cards: the story illustration bleeding
 * to the card edges, with the category badge and narration length on top.
 */
export function NewsCardIllustrationHeader({ item, categoryLabel }: { item: NewsIllustrationProps["item"]; categoryLabel: string }) {
  return (
    <div className="kl-art relative -mx-5 -mt-5 mb-4 aspect-[16/9] overflow-hidden border-b border-border bg-[#F7ECDD]">
      <NewsIllustration item={item} className="kl-art-image" />
      <span className="kl-art-sheen" aria-hidden="true" />
      <span className="notranslate absolute left-3 top-3 rounded bg-[#2b2722]/85 px-2 py-1 text-[9px] font-black uppercase tracking-[0.1em] text-white" translate="no">
        {categoryLabel}
      </span>
      <span className="kl-art-duration notranslate absolute right-3 top-3 inline-flex items-center gap-1 rounded bg-white/90 px-2 py-1 text-[9px] font-bold text-[#2b2722]" translate="no">
        <Play size={9} fill="currentColor" />
        {NEWS_NARRATION_DURATION_LABEL}
      </span>
    </div>
  );
}
