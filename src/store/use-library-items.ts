"use client";
import { useMemo } from "react";
import { useAppStore } from "./app-store";
import type { NewsItem } from "@/types";

export function useLibraryItems(feed: NewsItem[]) {
  const stored = useAppStore((s) => s.libraryArticles);
  const saved = useAppStore((s) => s.savedArticles);
  const history = useAppStore((s) => s.readingHistory);
  return useMemo(() => {
    const articles = new Map(Object.entries(stored));
    for (const item of feed) articles.set(item.id, item);
    const resolve = (ids: string[]) => [...new Set(ids)].map((id) => articles.get(id)).filter((item): item is NewsItem => Boolean(item));
    return { savedItems: resolve(saved), historyItems: resolve(history.map((entry) => entry.articleId)) };
  }, [feed, stored, saved, history]);
}
