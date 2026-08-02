"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import {
  Bookmark,
  BookmarkCheck,
  Camera,
  Clock,
  ExternalLink,
  Heart,
  Headphones,
  Home,
  Languages,
  Lock,
  LogOut,
  Newspaper,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Share2,
  ThumbsUp,
  Trash2,
  Upload,
  User,
  X,
} from "lucide-react";
import { useAppStore } from "@/store/app-store";
import { NEWS_PREVIEW_DURATION_SECONDS, useAudioStore } from "@/store/audio-store";
import { useNewsStore } from "@/store/news-store";
import { useUserStore } from "@/store/user-store";
import { MobileNewspaperView } from "@/components/newspaper/newspaper-intro";
import NewsReactions from "@/components/news-reactions";
import ChangePasswordModal from "@/components/auth/change-password-modal";
import { useLanguage } from "@/components/language-provider";
import type { QueueItem } from "@/lib/audio-engine";
import {
  getArticleContentText,
  getArticleDisplayText,
  getArticleHeadlineText,
  getCategoryDisplayText,
} from "@/lib/news-text";
import { getCategoryGradient } from "@/lib/category-gradients";
import { TAMIL_NADU_NEWS_CATEGORIES } from "@/lib/news-config";
import type { NewsItem, ReactionType } from "@/types";

const PROFILE_IMAGE_ACCEPT = "image/jpeg,image/png,image/webp";
const PROFILE_IMAGE_MAX_SIZE = 5 * 1024 * 1024;

const MOBILE_CATEGORY_FILTERS = [
  { id: "all", category: "all", label: { en: "All topics", ta: "அனைத்தும்" }, terms: [] },
  { id: "business", category: "தமிழ்நாடு வணிகம்", label: { en: "Economy", ta: "வணிகம்" }, terms: ["தமிழ்நாடு வணிகம்", "வணிகம்", "Business", "Economy"] },
  { id: "technology", category: "தமிழ்நாடு தொழில்நுட்பம்", label: { en: "Technology", ta: "தொழில்நுட்பம்" }, terms: ["தமிழ்நாடு தொழில்நுட்பம்", "தொழில்நுட்பம்", "Technology", "AI"] },
  { id: "politics", category: "தமிழ்நாடு அரசியல்", label: { en: "Politics", ta: "அரசியல்" }, terms: ["தமிழ்நாடு அரசியல்", "அரசியல்", "Politics"] },
  { id: "weather", category: "தமிழ்நாடு வானிலை", label: { en: "Weather", ta: "வானிலை" }, terms: ["தமிழ்நாடு வானிலை", "வானிலை", "Weather", "Rain"] },
  { id: "transport", category: "தமிழ்நாடு போக்குவரத்து", label: { en: "Transport", ta: "போக்குவரத்து" }, terms: ["தமிழ்நாடு போக்குவரத்து", "போக்குவரத்து", "Railway", "Train", "Metro", "Bus"] },
  { id: "education", category: "தமிழ்நாடு கல்வி", label: { en: "Education", ta: "கல்வி" }, terms: ["தமிழ்நாடு கல்வி", "கல்வி", "Education", "school", "college"] },
  { id: "local", category: "தமிழ்நாடு உள்ளூர்", label: { en: "Local", ta: "உள்ளூர்" }, terms: ["தமிழ்நாடு உள்ளூர்", "உள்ளூர்", "Local", "Tamil Nadu"] },
] as const;

const MOBILE_NAV_ITEMS = [
  { id: "home", labelKey: "nav.home", icon: Home },
  { id: "newspaper-view", labelKey: "nav.newspaper", icon: Newspaper },
  { id: "audio-news", labelKey: "nav.audioNews", icon: Headphones },
  { id: "saved", labelKey: "nav.saved", icon: Bookmark },
  { id: "profile", labelKey: "nav.profile", icon: User },
] as const;

type MobileCategoryId = (typeof MOBILE_CATEGORY_FILTERS)[number]["id"];
type MobileCategoryFilter = (typeof MOBILE_CATEGORY_FILTERS)[number];
type MobileNavId = (typeof MOBILE_NAV_ITEMS)[number]["id"] | "categories" | "history";

function dedupeById(items: NewsItem[]): NewsItem[] {
  const seen = new Map<string, NewsItem>();
  for (const item of items) seen.set(item.id, item);
  return Array.from(seen.values());
}

function toQueueItem(item: NewsItem): QueueItem {
  return {
    id: item.id,
    headline: item.headline,
    englishHeadline: item.englishHeadline,
    imageUrl: item.imageUrl,
    aiImageUrl: item.aiImageUrl,
    tamilSummary: getArticleDisplayText(item, "ta"),
    englishSummary: getArticleDisplayText(item, "en"),
    content: getArticleContentText(item, "ta"),
    source: item.source,
    sourceUrl: item.sourceUrl,
    category: item.category,
    publishedAt: item.publishedAt,
  };
}

function categoryLabel(item: Pick<NewsItem, "category"> | QueueItem, language: "ta" | "en"): string {
  return getCategoryDisplayText(item.category || "", language);
}

function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes}:${remainingSeconds.toString().padStart(2, "0")}`;
}

function audioDuration(): string {
  return formatDuration(NEWS_PREVIEW_DURATION_SECONDS);
}

function totalDurationLabel(items: NewsItem[]): string {
  const minutes = Math.max(1, items.length);
  return `${minutes} min`;
}

function matchesTerms(item: NewsItem, terms: readonly string[]): boolean {
  if (terms.length === 0) return true;
  const haystack = [
    item.category,
    item.headline,
    item.englishHeadline,
    item.summary,
    item.tamilSummary,
    item.district,
  ].filter(Boolean).join(" ").toLowerCase();
  return terms.some((term) => haystack.includes(term.toLowerCase()));
}

function filterLabel(filter: (typeof MOBILE_CATEGORY_FILTERS)[number], language: "ta" | "en"): string {
  return filter.label[language];
}

function filterGradient(filter: MobileCategoryFilter, items: NewsItem[] = []) {
  const matchedItem = filter.id === "all" ? undefined : items.find((item) => matchesTerms(item, filter.terms));
  return getCategoryGradient(matchedItem?.category || filter.category);
}

function filterChipStyle(filter: MobileCategoryFilter, items: NewsItem[], active: boolean): CSSProperties {
  const gradient = filterGradient(filter, items);
  return {
    "--chip-bg": gradient.background,
    "--chip-ink": gradient.ink,
    "--chip-border": active
      ? gradient.badge
      : `color-mix(in oklab, ${gradient.badge} 34%, var(--mobile-border))`,
    "--chip-shadow": active
      ? `0 7px 16px color-mix(in oklab, ${gradient.badge} 26%, transparent)`
      : "0 2px 8px rgba(69, 47, 31, 0.04)",
  } as CSSProperties;
}

function filterTileStyle(filter: MobileCategoryFilter, items: NewsItem[]): CSSProperties {
  const gradient = filterGradient(filter, items);
  return {
    "--topic-bg": gradient.background,
    "--topic-ink": gradient.ink,
    "--topic-border": `color-mix(in oklab, ${gradient.badge} 42%, var(--mobile-border))`,
  } as CSSProperties;
}

function greetingFor(
  username: string | undefined,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  const hour = new Date().getHours();
  const name = username?.trim().split(/\s+/)[0] || t("mobile.reader");
  if (hour < 12) return t("mobile.goodMorning", { name });
  if (hour < 17) return t("mobile.goodAfternoon", { name });
  return t("mobile.goodEvening", { name });
}

function resolveNav(activeNav: string): MobileNavId {
  if (
    activeNav === "audio-news"
    || activeNav === "newspaper-view"
    || activeNav === "saved"
    || activeNav === "profile"
    || activeNav === "categories"
    || activeNav === "history"
  ) {
    return activeNav;
  }
  return "home";
}

export default function MobileHome() {
  const { language, interfaceLanguage, setLanguage, t, category: translateCategory, date } = useLanguage();
  const activeNav = useAppStore((s) => s.activeNav);
  const setActiveNav = useAppStore((s) => s.setActiveNav);
  const playNews = useAppStore((s) => s.playNews);
  const savedArticles = useAppStore((s) => s.savedArticles);
  const readingHistory = useAppStore((s) => s.readingHistory);
  const saveArticle = useAppStore((s) => s.saveArticle);
  const unsaveArticle = useAppStore((s) => s.unsaveArticle);
  const addToast = useAppStore((s) => s.addToast);

  const articles = useNewsStore((s) => s.articles);
  const refreshNews = useNewsStore((s) => s.refresh);
  const newsLoading = useNewsStore((s) => s.loading);
  const hasNewArticles = useNewsStore((s) => s.hasNewArticles);
  const newArticlesCount = useNewsStore((s) => s.newArticlesCount);
  const acceptNewArticles = useNewsStore((s) => s.acceptNewArticles);

  const setPopupOpen = useAudioStore((s) => s.setPopupOpen);
  const setPreviewMode = useAudioStore((s) => s.setPreviewMode);
  const setAudioLanguage = useAudioStore((s) => s.setLanguage);

  const currentUser = useUserStore((s) => s.currentUser);
  const logout = useUserStore((s) => s.logout);
  const updateProfileImage = useUserStore((s) => s.updateProfileImage);
  const removeProfileImage = useUserStore((s) => s.removeProfileImage);
  const updateDailyTask = useUserStore((s) => s.updateDailyTaskProgress);
  const trackReading = useUserStore((s) => s.trackReading);

  const [selectedCategory, setSelectedCategory] = useState<MobileCategoryId>("all");
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [profilePanel, setProfilePanel] = useState<"picture" | "password" | null>(null);

  const newsData = useMemo(
    () => dedupeById(articles.filter((item) => item.retention !== "archived")),
    [articles],
  );

  const selectedCategoryConfig = MOBILE_CATEGORY_FILTERS.find((cat) => cat.id === selectedCategory) || MOBILE_CATEGORY_FILTERS[0];

  const filteredNews = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return newsData.filter((item) => {
      const matchesCategory = selectedCategory === "all" || matchesTerms(item, selectedCategoryConfig.terms);
      if (!matchesCategory) return false;
      if (!normalizedQuery) return true;
      const text = language === "en"
        ? [item.englishHeadline, item.englishSummary, item.englishContent, item.source, item.category, item.district]
        : [item.headline, item.summary, item.tamilSummary, item.content, item.source, item.category, item.district];
      return text
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(normalizedQuery);
    });
  }, [language, newsData, query, selectedCategory, selectedCategoryConfig.terms]);

  const featured = filteredNews.find((item) => item.isBreaking || item.trending) || filteredNews[0];
  const latest = filteredNews.slice(0, 18);
  const orbitItems = useMemo(
    () => latest.filter((item) => item.id !== featured?.id).slice(0, 5),
    [featured?.id, latest],
  );
  const savedItems = useMemo(
    () => dedupeById(newsData.filter((item) => savedArticles.includes(item.id))),
    [newsData, savedArticles],
  );
  const historyItems = useMemo(() => {
    const byId = new Map(newsData.map((item) => [item.id, item]));
    const seen = new Set<string>();
    return readingHistory
      .map((entry) => entry.articleId)
      .filter((id) => {
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      })
      .map((id) => byId.get(id))
      .filter((item): item is NewsItem => Boolean(item));
  }, [newsData, readingHistory]);
  const groupedSections = useMemo(() => {
    return TAMIL_NADU_NEWS_CATEGORIES.map((cat) => ({
      category: cat,
      items: newsData
        .filter((item) => item.category === cat)
        .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
        .slice(0, 3),
    })).filter((group) => group.items.length > 0);
  }, [newsData]);

  const visibleSections = selectedCategory === "all"
    ? groupedSections.slice(0, 5)
    : groupedSections.filter((group) => matchesTerms(group.items[0], selectedCategoryConfig.terms)).slice(0, 2);

  const nav = resolveNav(activeNav);

  const playItem = useCallback((item: NewsItem, queue: NewsItem[] = latest, index = 0) => {
    const scopedQueue = queue.length > 0 ? queue : [item];
    const queueIndex = Math.max(0, Math.min(index, scopedQueue.length - 1));
    setPreviewMode(true, NEWS_PREVIEW_DURATION_SECONDS);
    setAudioLanguage(language);
    trackReading(item.id);
    playNews(toQueueItem(item), queueIndex, scopedQueue.map(toQueueItem));
    setPopupOpen(false);
  }, [language, latest, playNews, setAudioLanguage, setPopupOpen, setPreviewMode, trackReading]);

  const playAll = useCallback((items: NewsItem[]) => {
    if (!items[0]) return;
    playItem(items[0], items, 0);
  }, [playItem]);

  const toggleSave = useCallback((item: NewsItem) => {
    if (savedArticles.includes(item.id)) {
      unsaveArticle(item.id);
      addToast(t("toasts.articleRemoved"));
      return;
    }
    saveArticle(item.id);
    addToast(t("toasts.articleSaved"));
    updateDailyTask("save-articles", 1);
  }, [addToast, saveArticle, savedArticles, t, unsaveArticle, updateDailyTask]);

  const shareItem = useCallback(async (item: NewsItem) => {
    updateDailyTask("share-article", 1);
    const title = getArticleHeadlineText(item, language);
    const text = getArticleDisplayText(item, language);
    const url = item.sourceUrl || (typeof window !== "undefined" ? window.location.href : "");

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      addToast(t("toasts.linkCopied"));
    } catch {
      addToast(t("toasts.copyFailed"), "error");
    }
  }, [addToast, language, t, updateDailyTask]);

  useEffect(() => {
    const syncNewspaperUrl = () => {
      if (typeof window === "undefined" || window.innerWidth >= 768) return;
      const params = new URLSearchParams(window.location.search);
      const wantsNewspaper = params.get("view") === "newspaper" || Boolean(params.get("article") || params.get("news"));
      const currentNav = useAppStore.getState().activeNav;
      if (wantsNewspaper && currentNav !== "newspaper-view") {
        setActiveNav("newspaper-view");
      } else if (!wantsNewspaper && currentNav === "newspaper-view") {
        setActiveNav("home");
      }
    };

    syncNewspaperUrl();
    window.addEventListener("popstate", syncNewspaperUrl);
    return () => window.removeEventListener("popstate", syncNewspaperUrl);
  }, [setActiveNav]);

  if (nav === "newspaper-view") {
    return <MobileNewspaperView />;
  }

  return (
    <div className="kural-mobile-shell mobile-layout notranslate" translate="no">
      <MobileTopHeader
        query={query}
        searchOpen={searchOpen}
        username={currentUser?.username}
        hasNewArticles={hasNewArticles}
        newArticlesCount={newArticlesCount}
        onQueryChange={setQuery}
        onToggleSearch={() => setSearchOpen((open) => !open)}
        onHome={() => setActiveNav("home")}
        onProfile={() => setActiveNav("profile")}
      />

      {nav === "home" && (
        <main className="kural-mobile-main">
          <MobileGreeting
            dateLabel={date(new Date(), { weekday: "short", month: "short", day: "numeric" })}
            greeting={greetingFor(currentUser?.username, t)}
            loading={newsLoading}
            onRefresh={() => { void refreshNews(language); }}
          />
          <MobileCategoryChips selected={selectedCategory} articles={newsData} onSelect={setSelectedCategory} />

          {hasNewArticles && (
            <MobileUpdateBanner count={newArticlesCount} onAccept={acceptNewArticles} />
          )}

          {featured ? (
            <MobileLeadStory
              item={featured}
              queue={latest}
              index={0}
              onPlay={playItem}
              onShare={(item) => { void shareItem(item); }}
            />
          ) : (
            <EmptyMobileState title={t("audio.noStories")} />
          )}

          <MobileOrbitSection
            title={t("mobile.inYourOrbit")}
            items={orbitItems}
            savedArticles={savedArticles}
            onPlay={playItem}
            onPlayAll={playAll}
            onSave={toggleSave}
            onShare={(item) => { void shareItem(item); }}
          />

          {visibleSections.map((group) => (
            <MobileCategoryBlock
              key={group.category}
              title={translateCategory(group.category)}
              items={group.items}
              savedArticles={savedArticles}
              onPlay={playItem}
              onSave={toggleSave}
              onShare={(item) => { void shareItem(item); }}
            />
          ))}
        </main>
      )}

      {nav === "audio-news" && (
        <main className="kural-mobile-main">
          <MobilePageTitle eyebrow={t("mobile.kuralAudio")} title={t("mobile.audioNews")} count={latest.length} />
          <MobileCategoryChips selected={selectedCategory} articles={newsData} onSelect={setSelectedCategory} />
          <MobileOrbitSection
            title={t("mobile.latestAudioBriefings")}
            items={latest.slice(0, 10)}
            savedArticles={savedArticles}
            onPlay={playItem}
            onPlayAll={playAll}
            onSave={toggleSave}
            onShare={(item) => { void shareItem(item); }}
          />
        </main>
      )}

      {nav === "saved" && (
        <main className="kural-mobile-main">
          <MobilePageTitle eyebrow={t("common.saved")} title={t("common.savedArticles")} count={savedItems.length} />
          {savedItems.length > 0 ? (
            <MobileArticleList
              items={savedItems}
              savedArticles={savedArticles}
              onPlay={playItem}
              onSave={toggleSave}
              onShare={(item) => { void shareItem(item); }}
            />
          ) : (
            <EmptyMobileState title={t("home.noSavedArticles")} />
          )}
        </main>
      )}

      {nav === "history" && (
        <main className="kural-mobile-main">
          <MobilePageTitle eyebrow={t("common.profile")} title={t("common.readingHistory")} count={historyItems.length} />
          {historyItems.length > 0 ? (
            <MobileArticleList
              items={historyItems}
              savedArticles={savedArticles}
              onPlay={playItem}
              onSave={toggleSave}
              onShare={(item) => { void shareItem(item); }}
            />
          ) : (
            <EmptyMobileState title={t("home.noReadingHistory")} />
          )}
        </main>
      )}

      {nav === "categories" && (
        <main className="kural-mobile-main">
          <MobilePageTitle eyebrow={t("common.browse")} title={t("common.categories")} count={MOBILE_CATEGORY_FILTERS.length - 1} />
          <div className="grid grid-cols-2 gap-2.5">
            {MOBILE_CATEGORY_FILTERS.filter((cat) => cat.id !== "all").map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setSelectedCategory(cat.id);
                  setActiveNav("home");
                }}
                className="kural-mobile-topic-tile"
                style={filterTileStyle(cat, newsData)}
              >
                <span>{filterLabel(cat, interfaceLanguage)}</span>
                <small>{t("common.news")}</small>
              </button>
            ))}
          </div>
        </main>
      )}

      {nav === "profile" && (
        <main className="kural-mobile-main">
          <MobilePageTitle eyebrow={t("mobile.listener")} title={t("common.profile")} count={savedArticles.length} />
          <section className="kural-mobile-profile-card">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setProfilePanel((panel) => panel === "picture" ? null : "picture")}
                className="kural-mobile-profile-avatar"
                aria-label={t("profile.picture")}
              >
                {currentUser?.profileImage ? (
                  <img src={currentUser.profileImage} alt="" className="h-full w-full object-cover" />
                ) : (
                  (currentUser?.username || "K").slice(0, 1).toUpperCase()
                )}
                <span className="kural-mobile-avatar-camera">
                  <Camera size={11} />
                </span>
              </button>
              <div className="min-w-0">
                <h2 className="truncate text-lg font-black text-[var(--mobile-ink)]">{currentUser?.username || t("mobile.profileFallback")}</h2>
                <p className="truncate text-xs font-semibold text-[var(--mobile-muted)]">
                  {currentUser?.mobileNumber || currentUser?.email || t("mobile.profileFallback")}
                </p>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() => setProfilePanel((panel) => panel === "picture" ? null : "picture")}
                className="kural-mobile-account-action"
              >
                <Camera size={14} />
                <span>{t("profile.picture")}</span>
              </button>
              {currentUser?.hasPassword && (
                <button
                  type="button"
                  onClick={() => setProfilePanel((panel) => panel === "password" ? null : "password")}
                  className="kural-mobile-account-action"
                >
                  <Lock size={14} />
                  <span>{t("profile.changePassword")}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveNav("saved")}
                className="kural-mobile-account-action"
              >
                <Bookmark size={14} />
                <span>{t("common.savedArticles")}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveNav("history")}
                className="kural-mobile-account-action"
              >
                <Clock size={14} />
                <span>{t("common.readingHistory")}</span>
              </button>
            </div>
            {currentUser && profilePanel === "picture" && (
              <MobileProfilePicturePanel
                currentAvatar={currentUser.profileImage}
                onClose={() => setProfilePanel(null)}
                updateProfileImage={updateProfileImage}
                removeProfileImage={removeProfileImage}
              />
            )}
            {profilePanel === "password" && (
              <ChangePasswordModal onClose={() => setProfilePanel(null)} />
            )}
            <button
              type="button"
              onClick={() => setLanguage(language === "ta" ? "en" : "ta")}
              className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-full border border-[var(--mobile-border)] bg-white text-xs font-black text-[var(--mobile-ink)]"
            >
              <Languages size={14} />
              {language === "ta" ? t("language.switchToEnglish") : t("language.switchToTamil")}
            </button>
            <button
              type="button"
              onClick={logout}
              className="mt-2 inline-flex h-10 w-full items-center justify-center gap-2 rounded-full border border-[var(--mobile-border)] bg-white text-xs font-black text-[var(--mobile-ink)]"
            >
              <LogOut size={14} />
              {t("profile.logout")}
            </button>
          </section>
        </main>
      )}

      <MobileMiniPlayer />
      <MobileBottomNav active={nav} onNav={setActiveNav} />
    </div>
  );
}

function MobileTopHeader({
  query,
  searchOpen,
  username,
  hasNewArticles,
  newArticlesCount,
  onQueryChange,
  onToggleSearch,
  onHome,
  onProfile,
}: {
  query: string;
  searchOpen: boolean;
  username?: string;
  hasNewArticles: boolean;
  newArticlesCount: number;
  onQueryChange: (value: string) => void;
  onToggleSearch: () => void;
  onHome: () => void;
  onProfile: () => void;
}) {
  const { language, setLanguage, t } = useLanguage();
  const languageLabel = language === "ta" ? t("language.switchToEnglish") : t("language.switchToTamil");
  return (
    <header className="kural-mobile-header">
      <div className="flex h-12 items-center justify-between gap-3 px-3">
        <button type="button" className="flex items-center gap-1.5" onClick={onHome}>
          <Radio size={13} className="text-[var(--mobile-red)]" />
          <span className="text-[11px] font-black tracking-[0.08em] text-[var(--mobile-ink)]">KURAL</span>
          {hasNewArticles && (
            <span className="grid min-h-4 min-w-4 place-items-center rounded-full bg-[var(--mobile-red)] px-1 text-[8px] font-black text-white">
              {Math.min(newArticlesCount, 9)}
            </span>
          )}
        </button>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setLanguage(language === "ta" ? "en" : "ta")}
            className="kural-mobile-icon-button"
            aria-label={languageLabel}
            title={languageLabel}
          >
            <Languages size={13} />
          </button>
          <button
            type="button"
            onClick={onToggleSearch}
            className="kural-mobile-icon-button"
            aria-label={searchOpen ? t("common.close") : t("common.search")}
          >
            {searchOpen ? <X size={13} /> : <Search size={13} />}
          </button>
          <button
            type="button"
            onClick={onProfile}
            className="grid h-7 w-7 place-items-center rounded-full bg-[#4774bd] text-[10px] font-black text-white shadow-sm"
            aria-label={t("common.profile")}
          >
            {(username || "M").slice(0, 1).toUpperCase()}
          </button>
        </div>
      </div>
      {searchOpen && (
        <div className="px-3 pb-2">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--mobile-muted)]" size={13} />
            <input
              autoFocus
              value={query}
              onChange={(event) => onQueryChange(event.currentTarget.value)}
              placeholder={t("common.search")}
              className="h-9 w-full rounded-full border border-[var(--mobile-border)] bg-white pl-9 pr-3 text-xs font-semibold text-[var(--mobile-ink)] outline-none placeholder:text-[var(--mobile-muted)]"
            />
          </label>
        </div>
      )}
    </header>
  );
}

function MobileGreeting({
  dateLabel,
  greeting,
  loading,
  onRefresh,
}: {
  dateLabel: string;
  greeting: string;
  loading: boolean;
  onRefresh: () => void;
}) {
  const { t } = useLanguage();
  return (
    <section className="flex items-end justify-between gap-3 pt-1">
      <div className="min-w-0">
        <p className="text-[8px] font-black uppercase tracking-[0.18em] text-[var(--mobile-muted)]">{dateLabel}</p>
        <h1 className="mt-0.5 truncate text-[16px] font-black leading-tight text-[var(--mobile-ink)]">{greeting}</h1>
      </div>
      <button type="button" onClick={onRefresh} className="kural-mobile-icon-button" aria-label={t("home.refreshFeed")}>
        <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
      </button>
    </section>
  );
}

function MobileCategoryChips({
  selected,
  articles,
  onSelect,
}: {
  selected: MobileCategoryId;
  articles: NewsItem[];
  onSelect: (id: MobileCategoryId) => void;
}) {
  const { interfaceLanguage } = useLanguage();
  return (
    <section className="-mx-3 overflow-x-auto px-3 scrollbar-none">
      <div className="flex w-max gap-1.5 py-1">
        {MOBILE_CATEGORY_FILTERS.map((filter) => {
          const isActive = selected === filter.id;
          return (
            <button
              key={filter.id}
              type="button"
              onClick={() => onSelect(filter.id)}
              className={`kural-mobile-topic-chip ${isActive ? "is-active" : ""}`}
              style={filterChipStyle(filter, articles, isActive)}
            >
              {filterLabel(filter, interfaceLanguage)}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function MobileUpdateBanner({ count, onAccept }: { count: number; onAccept: () => void }) {
  const { t } = useLanguage();
  return (
    <section className="flex items-center gap-2 rounded-lg border border-[var(--mobile-border)] bg-white px-3 py-2 shadow-sm">
      <span className="h-1.5 w-1.5 rounded-full bg-[var(--mobile-red)]" />
      <p className="min-w-0 flex-1 text-[11px] font-bold text-[var(--mobile-ink)]">
        {t("home.newStoriesAvailable", { count })}
      </p>
      <button type="button" onClick={onAccept} className="rounded-full bg-[var(--mobile-ink)] px-2.5 py-1 text-[10px] font-black text-white">
        {t("common.update")}
      </button>
    </section>
  );
}

function MobileLeadStory({
  item,
  queue,
  index,
  onPlay,
  onShare,
}: {
  item: NewsItem;
  queue: NewsItem[];
  index: number;
  onPlay: (item: NewsItem, queue: NewsItem[], index: number) => void;
  onShare: (item: NewsItem) => void;
}) {
  const { language, t, relativeTime } = useLanguage();
  const queueLabel = t("mobile.queue");
  return (
    <article className="kural-mobile-lead-card">
      <MobileGradientArt item={item} className="h-[132px]" badgeSize="large">
        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded bg-black/60 px-2 py-1 text-[8px] font-black text-white">
          <Play size={9} fill="currentColor" />
          {audioDuration()}
        </span>
      </MobileGradientArt>
      <div className="p-3">
        <h2 className="line-clamp-2 text-[15px] font-black leading-tight text-[var(--mobile-ink)]">
          {getArticleHeadlineText(item, language)}
        </h2>
        <p className="mt-1.5 line-clamp-2 text-[11px] font-medium leading-4 text-[var(--mobile-muted)]">
          {getArticleDisplayText(item, language)}
        </p>
        <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[8px] font-black text-[var(--mobile-muted)]">
          {item.sourceUrl ? (
            <a
              href={item.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[var(--mobile-red)]"
              aria-label={`${t("common.originalSource")}: ${item.source || t("common.news")}`}
            >
              <span>{item.source || t("common.news")}</span>
              <ExternalLink size={9} />
            </a>
          ) : (
            <span>{item.source || t("common.news")}</span>
          )}
          <span>{relativeTime(item.publishedAt, true)}</span>
          <span>{audioDuration()} {t("common.audio")}</span>
        </div>
        <NewsReactions articleId={item.id} compact className="mt-2.5" />
        <div className="mt-3 flex items-center gap-2">
          <button type="button" onClick={() => onPlay(item, queue, index)} className="kural-mobile-listen-button">
            <Play size={11} fill="currentColor" />
            {t("common.listenNow")}
          </button>
          <button type="button" onClick={() => onPlay(item, queue, index)} className="kural-mobile-secondary-button">
            <Plus size={12} />
            {queueLabel}
          </button>
          <button type="button" onClick={() => onShare(item)} className="kural-mobile-icon-button ml-auto" aria-label={t("common.share")}>
            <Share2 size={12} />
          </button>
        </div>
      </div>
    </article>
  );
}

function MobileOrbitSection({
  title,
  items,
  savedArticles,
  onPlay,
  onPlayAll,
  onSave,
  onShare,
}: {
  title: string;
  items: NewsItem[];
  savedArticles: string[];
  onPlay: (item: NewsItem, queue: NewsItem[], index: number) => void;
  onPlayAll: (items: NewsItem[]) => void;
  onSave: (item: NewsItem) => void;
  onShare: (item: NewsItem) => void;
}) {
  const { t } = useLanguage();
  const allLabel = t("common.all").toLowerCase();
  if (items.length === 0) return null;
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-black tracking-tight text-[var(--mobile-ink)]">{title}</h2>
        <button type="button" onClick={() => onPlayAll(items)} className="inline-flex items-center gap-1 text-[9px] font-black text-[var(--mobile-red)]">
          <Play size={9} fill="currentColor" />
          {t("common.play")} {allLabel} · {totalDurationLabel(items)}
        </button>
      </div>
      <MobileArticleList
        items={items}
        savedArticles={savedArticles}
        onPlay={onPlay}
        onSave={onSave}
        onShare={onShare}
      />
    </section>
  );
}

function MobileCategoryBlock({
  title,
  items,
  savedArticles,
  onPlay,
  onSave,
  onShare,
}: {
  title: string;
  items: NewsItem[];
  savedArticles: string[];
  onPlay: (item: NewsItem, queue: NewsItem[], index: number) => void;
  onSave: (item: NewsItem) => void;
  onShare: (item: NewsItem) => void;
}) {
  const { t } = useLanguage();
  if (items.length === 0) return null;
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-[14px] font-black text-[var(--mobile-ink)]">{title}</h2>
          <p className="text-[8px] font-semibold text-[var(--mobile-muted)]">{items.length} {t("common.news").toLowerCase()}</p>
        </div>
        <span className="h-2 w-16 rounded-full bg-[var(--mobile-soft)]" />
      </div>
      <MobileArticleList
        items={items}
        savedArticles={savedArticles}
        onPlay={onPlay}
        onSave={onSave}
        onShare={onShare}
        compact
      />
    </section>
  );
}

function MobileArticleList({
  items,
  savedArticles,
  onPlay,
  onSave,
  onShare,
  compact = false,
}: {
  items: NewsItem[];
  savedArticles: string[];
  onPlay: (item: NewsItem, queue: NewsItem[], index: number) => void;
  onSave: (item: NewsItem) => void;
  onShare: (item: NewsItem) => void;
  compact?: boolean;
}) {
  return (
    <div className="space-y-2">
      {items.map((item, index) => (
        <MobileOrbitCard
          key={item.id}
          item={item}
          queue={items}
          index={index}
          compact={compact}
          isSaved={savedArticles.includes(item.id)}
          onPlay={onPlay}
          onSave={onSave}
          onShare={onShare}
        />
      ))}
    </div>
  );
}

function MobileOrbitCard({
  item,
  queue,
  index,
  compact,
  isSaved,
  onPlay,
  onSave,
  onShare,
}: {
  item: NewsItem;
  queue: NewsItem[];
  index: number;
  compact?: boolean;
  isSaved: boolean;
  onPlay: (item: NewsItem, queue: NewsItem[], index: number) => void;
  onSave: (item: NewsItem) => void;
  onShare: (item: NewsItem) => void;
}) {
  const { language, interfaceLanguage, t } = useLanguage();
  const currentTrack = useAudioStore((s) => s.currentTrack);
  const isPlaying = useAudioStore((s) => s.isPlaying);
  const isLoading = useAudioStore((s) => s.isLoading);
  const currentUser = useUserStore((s) => s.currentUser);
  const setReaction = useAppStore((s) => s.setReaction);
  const removeReaction = useAppStore((s) => s.removeReaction);
  const getUserReaction = useAppStore((s) => s.getUserReaction);
  const [actionsOpen, setActionsOpen] = useState(false);
  const username = currentUser?.username || "anonymous";
  const activeReaction = getUserReaction(item.id, username);
  const isCurrent = currentTrack?.articleId === item.id;
  const playLabel = isCurrent && isLoading
    ? t("common.loading")
    : isCurrent
      ? t("common.nowPlaying")
      : t("common.play");
  const handleReaction = (reaction: ReactionType) => {
    if (activeReaction === reaction) {
      removeReaction(item.id);
      return;
    }
    setReaction(item.id, reaction);
  };

  return (
    <article className={`kural-mobile-orbit-card items-stretch ${compact ? "is-compact" : ""} ${actionsOpen ? "is-actions-open" : ""}`}>
      <button
        type="button"
        onClick={() => onPlay(item, queue, index)}
        className="grid w-[38%] shrink-0 self-stretch overflow-hidden rounded-l-[7px] text-left"
        aria-label={`${t("common.play")} ${getArticleHeadlineText(item, language)}`}
      >
        <MobileGradientArt item={item} className="h-full min-h-[106px] w-full" />
      </button>
      <div className="flex min-w-0 flex-1 flex-col p-2.5 pr-2">
        {isCurrent ? (
          <p className="notranslate inline-flex items-center gap-1 truncate text-[7px] font-black uppercase tracking-[0.11em] text-[var(--mobile-red)]" translate="no">
            <span className="grid h-2.5 w-2.5 place-items-center">
              <span className={`h-2 w-1 rounded-full bg-[var(--mobile-red)] ${isPlaying || isLoading ? "animate-pulse" : ""}`} />
            </span>
            {t("common.nowPlaying")}
          </p>
        ) : null}
        <p className="truncate text-[7px] font-black uppercase tracking-[0.11em] text-[var(--mobile-red)]">
          {categoryLabel(item, interfaceLanguage)}
        </p>
        <h3 className="mt-1 line-clamp-2 text-[12px] font-black leading-snug text-[var(--mobile-ink)]">
          {getArticleHeadlineText(item, language)}
        </h3>
        <div className="mt-auto flex items-center justify-between gap-1 pt-2">
          <button type="button" onClick={() => onPlay(item, queue, index)} className="kural-mobile-card-play">
            {isCurrent ? <Radio size={8} fill="currentColor" /> : <Play size={8} fill="currentColor" />}
            {playLabel}
          </button>
          <div className="relative flex items-center gap-1">
            <button
              type="button"
              onClick={() => setActionsOpen((open) => !open)}
              className="kural-mobile-card-icon"
              aria-expanded={actionsOpen}
              aria-label={actionsOpen ? t("common.close") : t("common.menu")}
            >
              {actionsOpen ? <X size={10} /> : <Plus size={10} />}
            </button>
          </div>
        </div>
      </div>
      {actionsOpen && (
        <div className="notranslate kural-mobile-card-actions-popover" translate="no">
          <button
            type="button"
            onClick={() => handleReaction("like")}
            className={`kural-mobile-card-icon ${activeReaction === "like" ? "is-active" : ""}`}
            aria-label={t("reactions.like")}
            title={t("reactions.like")}
          >
            <ThumbsUp size={10} fill={activeReaction === "like" ? "currentColor" : "none"} />
          </button>
          <button
            type="button"
            onClick={() => handleReaction("love")}
            className={`kural-mobile-card-icon ${activeReaction === "love" ? "is-active" : ""}`}
            aria-label={t("reactions.love")}
            title={t("reactions.love")}
          >
            <Heart size={10} fill={activeReaction === "love" ? "currentColor" : "none"} />
          </button>
          <button type="button" onClick={() => onShare(item)} className="kural-mobile-card-icon" aria-label={t("common.share")}>
            <Share2 size={10} />
          </button>
          {item.sourceUrl ? (
            <a
              href={item.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="kural-mobile-card-icon"
              aria-label={`${t("common.originalSource")}: ${item.source || t("common.news")}`}
            >
              <ExternalLink size={10} />
            </a>
          ) : null}
          <button type="button" onClick={() => onSave(item)} className="kural-mobile-card-icon" aria-label={isSaved ? t("common.saved") : t("common.save")}>
            {isSaved ? <BookmarkCheck size={10} fill="currentColor" /> : <Bookmark size={10} />}
          </button>
        </div>
      )}
    </article>
  );
}

function MobileGradientArt({
  item,
  className,
  children,
  badgeSize = "small",
}: {
  item: Pick<NewsItem, "category">;
  className: string;
  children?: React.ReactNode;
  badgeSize?: "small" | "large";
}) {
  const { interfaceLanguage } = useLanguage();
  const gradient = getCategoryGradient(item.category);
  return (
    <div className={`kural-mobile-gradient-art ${className}`} style={{ background: gradient.background }}>
      <div className="absolute inset-0 kural-thumb-grid" aria-hidden="true" />
      <div className="absolute inset-0 bg-gradient-to-t from-black/10 via-transparent to-white/15" aria-hidden="true" />
      <span
        className={badgeSize === "large" ? "kural-mobile-art-badge is-large" : "kural-mobile-art-badge"}
        style={{ background: gradient.badge }}
      >
        {categoryLabel(item, interfaceLanguage)}
      </span>
      {children}
    </div>
  );
}

function MobileProfilePicturePanel({
  currentAvatar,
  onClose,
  updateProfileImage,
  removeProfileImage,
}: {
  currentAvatar: string;
  onClose: () => void;
  updateProfileImage: (url: string) => void;
  removeProfileImage: () => void;
}) {
  const { t } = useLanguage();
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleFile = (file: File) => {
    setError("");
    if (!PROFILE_IMAGE_ACCEPT.includes(file.type)) {
      setError(t("profile.acceptedFormats"));
      return;
    }
    if (file.size > PROFILE_IMAGE_MAX_SIZE) {
      setError(t("profile.fileTooLarge"));
      return;
    }
    setSelectedFile(file);
    const reader = new FileReader();
    reader.onload = (event) => setPreview(String(event.target?.result || ""));
    reader.readAsDataURL(file);
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setLoading(true);
    setError("");
    const form = new FormData();
    form.append("file", selectedFile);
    try {
      const response = await fetch("/api/upload/profile", { method: "POST", body: form });
      const data = await response.json() as { url?: string };
      if (!response.ok || !data.url) {
        setError(t("profile.uploadFailed"));
        setLoading(false);
        return;
      }
      updateProfileImage(data.url);
      onClose();
    } catch {
      setError(t("profile.uploadFailed"));
      setLoading(false);
    }
  };

  return (
    <div className="kural-mobile-account-panel">
      <div className="mb-3 flex items-center gap-2">
        <Camera size={13} className="text-[var(--mobile-red)]" />
        <span className="text-xs font-black text-[var(--mobile-ink)]">{t("profile.picture")}</span>
        <button type="button" onClick={onClose} className="kural-mobile-card-icon ml-auto" aria-label={t("common.close")}>
          <X size={11} />
        </button>
      </div>
      <div className="flex flex-col items-center gap-3">
        <div className="kural-mobile-picture-preview">
          {preview || currentAvatar ? (
            <img src={preview || currentAvatar} alt="" className="h-full w-full object-cover" />
          ) : (
            <Camera size={22} className="text-[var(--mobile-muted)]" />
          )}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={PROFILE_IMAGE_ACCEPT}
          className="hidden"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (file) handleFile(file);
          }}
        />
        {!preview ? (
          <button type="button" onClick={() => inputRef.current?.click()} className="kural-mobile-account-primary">
            <Upload size={13} />
            {t("profile.chooseImage")}
          </button>
        ) : (
          <div className="grid w-full grid-cols-2 gap-2">
            <button type="button" onClick={handleUpload} disabled={loading} className="kural-mobile-account-primary disabled:opacity-50">
              {loading ? t("profile.uploading") : t("common.save")}
            </button>
            <button
              type="button"
              onClick={() => {
                setPreview(null);
                setSelectedFile(null);
                if (inputRef.current) inputRef.current.value = "";
              }}
              className="kural-mobile-account-secondary"
            >
              {t("common.cancel")}
            </button>
          </div>
        )}
        {currentAvatar && !preview && (
          <button
            type="button"
            onClick={() => {
              removeProfileImage();
              onClose();
            }}
            className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--mobile-muted)]"
          >
            <Trash2 size={11} />
            {t("profile.removeImage")}
          </button>
        )}
        {error && <p className="text-center text-[10px] font-bold text-red-600">{error}</p>}
      </div>
    </div>
  );
}

function MobileMiniPlayer() {
  const track = useAudioStore((s) => s.currentTrack);
  const isPopupOpen = useAudioStore((s) => s.isPopupOpen);
  const isPlaying = useAudioStore((s) => s.isPlaying);
  const isLoading = useAudioStore((s) => s.isLoading);
  const toggle = useAudioStore((s) => s.toggle);
  const setPopupOpen = useAudioStore((s) => s.setPopupOpen);
  const { interfaceLanguage, t } = useLanguage();

  if (!track || isPopupOpen) return null;

  return (
    <div className="kural-mobile-mini-player">
      <div className="flex items-center gap-2 rounded-lg border border-black/10 bg-[var(--mobile-ink)] p-2 text-white shadow-2xl shadow-black/20">
        <button type="button" onClick={() => setPopupOpen(true)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-white/10">
            <Headphones size={15} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="line-clamp-1 text-[11px] font-black leading-tight">{track.title}</span>
            <span className="mt-0.5 block text-[8px] font-bold text-white/60">
              {isLoading ? t("common.loading") : isPlaying ? t("common.playing") : t("common.paused")} · {categoryLabel(track, interfaceLanguage)}
            </span>
          </span>
        </button>
        <button
          type="button"
          onClick={toggle}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-[var(--mobile-ink)]"
          aria-label={isPlaying ? t("common.pause") : t("common.play")}
        >
          {isPlaying ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
        </button>
      </div>
    </div>
  );
}

function MobileBottomNav({
  active,
  onNav,
}: {
  active: string;
  onNav: (id: string) => void;
}) {
  const { t } = useLanguage();
  return (
    <nav className="kural-mobile-bottom-nav" aria-label={t("common.mobileNavigation")}>
      <div className="grid grid-cols-5 border-t border-[var(--mobile-border)] bg-[var(--mobile-card)] px-1.5 pb-[calc(0.35rem+env(safe-area-inset-bottom))] pt-1.5 shadow-[0_-12px_30px_rgba(64,43,30,0.10)]">
        {MOBILE_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNav(item.id)}
              className="flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-md px-1 py-1.5"
              style={{
                color: isActive ? "var(--mobile-red)" : "var(--mobile-muted)",
                background: isActive ? "var(--mobile-soft)" : "transparent",
              }}
            >
              <Icon size={15} strokeWidth={isActive ? 2.8 : 2.1} />
              <span className="w-full truncate text-center text-[8px] font-black">{t(item.labelKey)}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

function MobilePageTitle({ eyebrow, title, count }: { eyebrow: string; title: string; count: number }) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[8px] font-black uppercase tracking-[0.18em] text-[var(--mobile-red)]">{eyebrow}</p>
        <h1 className="truncate text-[20px] font-black tracking-tight text-[var(--mobile-ink)]">{title}</h1>
      </div>
      <span className="rounded-full border border-[var(--mobile-border)] bg-white px-2.5 py-1 text-[10px] font-black text-[var(--mobile-muted)]">
        {count}
      </span>
    </div>
  );
}

function EmptyMobileState({ title }: { title: string }) {
  return (
    <section className="rounded-lg border border-[var(--mobile-border)] bg-white p-8 text-center shadow-sm">
      <Headphones size={28} className="mx-auto text-[var(--mobile-muted)]" />
      <p className="mt-3 text-xs font-black text-[var(--mobile-muted)]">{title}</p>
    </section>
  );
}
