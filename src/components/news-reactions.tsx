"use client";

import { Heart, ThumbsUp } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { useAppStore } from "@/store/app-store";
import { useUserStore } from "@/store/user-store";
import type { ReactionType } from "@/types";

const REACTION_OPTIONS: { type: ReactionType; labelKey: string; icon: "like" | "love" }[] = [
  { type: "like", labelKey: "reactions.like", icon: "like" },
  { type: "love", labelKey: "reactions.love", icon: "love" },
];

export default function NewsReactions({
  articleId,
  compact = false,
  className = "",
}: {
  articleId: string;
  compact?: boolean;
  className?: string;
}) {
  const { t } = useLanguage();
  const currentUser = useUserStore((s) => s.currentUser);
  const username = currentUser?.username || "anonymous";
  const setReaction = useAppStore((s) => s.setReaction);
  const removeReaction = useAppStore((s) => s.removeReaction);
  const getUserReaction = useAppStore((s) => s.getUserReaction);
  const getReactionCounts = useAppStore((s) => s.getReactionCounts);

  const activeReaction = getUserReaction(articleId, username);
  const counts = getReactionCounts(articleId);

  const handleReaction = (reaction: ReactionType) => {
    if (activeReaction === reaction) {
      removeReaction(articleId);
      return;
    }
    setReaction(articleId, reaction);
  };

  return (
    <div className={`notranslate flex items-center gap-1.5 ${className}`} translate="no">
      {REACTION_OPTIONS.map((reaction) => {
        const isActive = activeReaction === reaction.type;
        const count = counts[reaction.type] || 0;
        const label = t(reaction.labelKey);
        return (
          <button
            key={reaction.type}
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              handleReaction(reaction.type);
            }}
            className={`inline-flex items-center justify-center gap-1 rounded-full border font-black transition-colors ${
              compact ? "h-7 px-2 text-[9px]" : "h-8 px-3 text-[10px]"
            } ${
              isActive
                ? "border-accent bg-accent text-white"
                : "border-border bg-white text-foreground-secondary/70 hover:border-accent/30 hover:bg-accent/10 hover:text-accent"
            }`}
            aria-label={label}
            title={label}
          >
            {reaction.icon === "love" ? (
              <Heart size={compact ? 11 : 13} fill={isActive ? "currentColor" : "none"} />
            ) : (
              <ThumbsUp size={compact ? 11 : 13} fill={isActive ? "currentColor" : "none"} />
            )}
            {!compact && <span>{label}</span>}
            {count > 0 && <span className={compact ? "text-[8px]" : "text-[9px]"}>{count}</span>}
          </button>
        );
      })}
    </div>
  );
}
