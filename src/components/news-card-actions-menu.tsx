"use client";

import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { Bookmark, BookmarkCheck, ExternalLink, Plus, Share2, X } from "lucide-react";
import NewsReactions from "@/components/news-reactions";
import { useLanguage } from "@/components/language-provider";
import { useAppStore } from "@/store/app-store";
import { useUserStore } from "@/store/user-store";
import { getArticleDisplayText, getArticleHeadlineText } from "@/lib/news-text";
import type { NewsItem } from "@/types";

type NewsCardActionsLanguage = "ta" | "en";

export default function NewsCardActionsMenu({
  item,
  language,
}: {
  item: NewsItem;
  language: NewsCardActionsLanguage;
}) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const savedArticles = useAppStore((s) => s.savedArticles);
  const saveArticle = useAppStore((s) => s.saveArticle);
  const unsaveArticle = useAppStore((s) => s.unsaveArticle);
  const addToast = useAppStore((s) => s.addToast);
  const updateDailyTask = useUserStore((s) => s.updateDailyTaskProgress);
  const { t } = useLanguage();
  const isSaved = savedArticles.includes(item.id);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && menuRef.current?.contains(target)) return;
      setOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const handleShare = useCallback(async (event: ReactMouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    updateDailyTask("share-article", 1);

    const title = getArticleHeadlineText(item, language);
    const text = getArticleDisplayText(item, language);
    const url = item.sourceUrl || (typeof window !== "undefined" ? window.location.href : "");

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title, text, url });
        setOpen(false);
        return;
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      addToast(t("toasts.linkCopied"));
      setOpen(false);
    } catch {
      addToast(t("toasts.copyFailed"), "error");
    }
  }, [addToast, item, language, t, updateDailyTask]);

  const handleSave = useCallback((event: ReactMouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();

    if (isSaved) {
      unsaveArticle(item.id);
      addToast(t("toasts.articleRemoved"));
      setOpen(false);
      return;
    }

    saveArticle(item.id);
    addToast(t("toasts.articleSaved"));
    updateDailyTask("save-articles", 1);
    setOpen(false);
  }, [addToast, isSaved, item.id, saveArticle, t, unsaveArticle, updateDailyTask]);

  return (
    <div ref={menuRef} className="notranslate kural-desktop-actions-wrap" translate="no">
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          setOpen((value) => !value);
        }}
        aria-expanded={open}
        aria-label={open ? t("common.close") : t("common.menu")}
        title={open ? t("common.close") : t("common.menu")}
        className={`kural-desktop-plus-button cursor-pointer ${open || isSaved ? "is-active" : ""}`}
      >
        {open ? <X size={18} /> : <Plus size={19} />}
      </button>

      {open ? (
        <div className="kural-desktop-actions-popover" role="menu">
          <NewsReactions articleId={item.id} compact />
          <button
            type="button"
            onClick={handleShare}
            className="kural-desktop-action-icon"
            aria-label={t("common.share")}
            title={t("common.share")}
          >
            <Share2 size={14} />
          </button>
          {item.sourceUrl ? (
            <a
              href={item.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(event) => {
                event.stopPropagation();
                setOpen(false);
              }}
              className="kural-desktop-action-icon"
              aria-label={`${t("common.originalSource")}: ${item.source || t("common.news")}`}
              title={t("common.originalSource")}
            >
              <ExternalLink size={14} />
            </a>
          ) : (
            <span className="kural-desktop-action-icon is-disabled" aria-hidden="true" title={t("common.originalSource")}>
              <ExternalLink size={14} />
            </span>
          )}
          <button
            type="button"
            onClick={handleSave}
            className={`kural-desktop-action-icon ${isSaved ? "is-active" : ""}`}
            aria-label={isSaved ? t("common.saved") : t("common.save")}
            title={isSaved ? t("common.saved") : t("common.save")}
          >
            {isSaved ? <BookmarkCheck size={14} fill="currentColor" /> : <Bookmark size={14} />}
          </button>
        </div>
      ) : null}
    </div>
  );
}
