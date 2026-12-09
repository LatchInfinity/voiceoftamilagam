"use client";

import { useMemo, useState, useEffect } from "react";
import { motion } from "framer-motion";
import { useNewsStore } from "@/store/news-store";
import { getArticleHeadlineText } from "@/lib/news-text";
import { useLanguage } from "@/components/language-provider";

export default function BreakingNewsBar() {
  const allArticles = useNewsStore((s) => s.articles);
  const category = useNewsStore((s) => s.categoryFilter);
  const articles = useMemo(() => category ? allArticles.filter((item) => item.category === category) : allArticles, [allArticles, category]);
  const { language, t, relativeTime } = useLanguage();
  const [currentIndex, setCurrentIndex] = useState(0);

  const breakingItems = useMemo(
    () => articles.filter((n) => n.isBreaking || n.retention === "breaking"),
    [articles],
  );

  const items = useMemo(
    () => breakingItems.length > 0 ? breakingItems : articles.slice(0, 10),
    [breakingItems, articles],
  );

  useEffect(() => {
    if (items.length === 0) return;
    const ticker = setInterval(() => {
      setCurrentIndex((i) => (i + 1) % items.length);
    }, 4000);
    return () => {
      clearInterval(ticker);
    };
  }, [items.length]);

  const current = items[currentIndex % items.length];
  const timeLabel = current ? relativeTime(current.publishedAt, true) : "";

  if (items.length === 0) return null;

  return (
    <div className="sticky top-0 z-40 bg-background border-b border-border">
      <div className="flex items-center h-11 px-4 gap-2 overflow-hidden">
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
          <span className="text-[10px] font-black uppercase tracking-[0.12em] text-red-500">
            {t("home.breaking")}
          </span>
        </div>
        <div className="flex-1 min-w-0 overflow-hidden relative h-full flex items-center">
          <motion.div
            key={current?.id}
            initial={{ y: 12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -12, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="flex items-center gap-3 whitespace-nowrap"
          >
            <span className="text-sm font-semibold text-foreground truncate">
              {current ? getArticleHeadlineText(current, language) : ""}
            </span>
            <span className="text-[10px] text-foreground-secondary/50 shrink-0">
              {timeLabel}
            </span>
          </motion.div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {items.slice(0, 5).map((_, i) => (
            <button
              key={i}
              onClick={() => setCurrentIndex(i)}
              className={`w-1.5 h-1.5 rounded-full transition-all ${
                i === currentIndex % items.length
                  ? "bg-red-500 w-3"
                  : "bg-foreground-secondary/20"
              }`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
