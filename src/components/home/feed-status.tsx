"use client";

import { useLanguage } from "@/components/language-provider";
import { useNewsStore } from "@/store/news-store";

export default function FeedStatus() {
  const { t } = useLanguage();
  const loading = useNewsStore((s) => s.loading);
  const error = useNewsStore((s) => s.error);
  const hasStories = useNewsStore((s) => s.articles.length > 0);

  let message = "home.waitingForStories";
  if (hasStories) message = "home.noMatchingStories";
  else if (loading) message = "common.loading";
  else if (error) message = "home.feedUnavailable";

  return (
    <p role="status" className="rounded-lg border border-border bg-surface p-6 text-center text-sm text-foreground-secondary">
      {t(message)}
    </p>
  );
}
