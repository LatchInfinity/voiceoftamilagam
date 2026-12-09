import type { NewsItem } from "@/types";
import {
  buildEnglishSummary,
  buildNewsContent,
  buildNewsSummary,
  cleanNewsText,
  cleanNewsTitle,
  getArticleContentText,
  getArticleDisplayText,
  getArticleHeadlineText,
} from "@/lib/news-text";
import { resolveArticleVideo } from "@/lib/news-video";
import { illustrationUrl, resolveNewsIllustrationKey } from "@/lib/news-illustration";
import type { LanguageCode } from "@/lib/i18n";

export interface ArticleDbRow {
  id: string;
  title: string;
  headline: string | null;
  summary: string | null;
  content: string | null;
  english_title?: string | null;
  english_headline?: string | null;
  english_summary?: string | null;
  english_content?: string | null;
  translation_provider?: string | null;
  translation_updated_at?: string | null;
  source: string;
  source_url: string | null;
  source_logo_url: string | null;
  image_url: string | null;
  image_source?: string | null;
  ai_image_url: string | null;
  ai_image_prompt?: string | null;
  ai_image_generated_at?: string | null;
  ai_video_url?: string | null;
  video_status?: NewsItem["videoStatus"] | null;
  video_prompt?: string | null;
  video_generated_at?: string | null;
  video_duration?: number | null;
  video_thumbnail?: string | null;
  animation_scene?: string | null;
  animation_embed_url?: string | null;
  district: string | null;
  plays_count: number | null;
  shares_count: number | null;
  saves_count: number | null;
  reactions_count: number | null;
  category: string | null;
  published_at: string;
  language?: string | null;
  audio_generated?: number | null;
  retention: NewsItem["retention"] | null;
  created_at?: string | null;
  updated_at?: string | null;
  slug?: string | null;
  search_keywords?: string | null;
  tags?: string | null;
}

export interface ArticleApiItem extends NewsItem {
  imageSource?: string;
  slug?: string;
  searchKeywords?: string;
  tags?: string;
}

const TAMIL_TEXT_RE = /[\u0B80-\u0BFF]/;

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function errorStack(error: unknown): string {
  return error instanceof Error ? error.stack || error.message : String(error);
}

function firstReadableEnglishSentence(value: string, maxLength = 180): string {
  const text = cleanNewsText(value, { maxLength: Math.max(maxLength * 2, 260) });
  if (!text || TAMIL_TEXT_RE.test(text)) return "";
  const boundary = text.search(/[.!?](?:\s|$)/);
  const sentence = boundary >= 40 ? text.slice(0, boundary + 1) : text;
  if (sentence.length <= maxLength) return sentence;
  return `${sentence.slice(0, maxLength - 3).trim()}...`;
}

function isShortTitleTag(value: string): boolean {
  const text = value.trim();
  return Boolean(text) && text.length <= 25 && text.split(/\s+/).length <= 2;
}

// Rows ingested before cleanNewsTitle handled "Place | Headline" video titles were
// stored with only the place tag ("Salem"). Their summary still carries the full
// feed text, so recover the real headline from it at read time.
function recoverTruncatedTitle(title: string, rawSummary: string | null | undefined): string {
  if (!isShortTitleTag(title) || !rawSummary) return "";
  const head = rawSummary.split(/\s#|\n/)[0]?.trim() || "";
  if (!head) return "";
  const pipe = head.match(/^([^|]{1,25}?)\s*\|\s*(.+)$/);
  if (pipe) {
    if (pipe[1].trim().toLowerCase() !== title.toLowerCase()) return "";
    const recovered = cleanNewsTitle(pipe[2]);
    return recovered && !isShortTitleTag(recovered) ? recovered : "";
  }
  // Video feeds without the prefix: "<Tamil headline> #tag #tag" under a Latin tag title.
  if (TAMIL_TEXT_RE.test(title) || !TAMIL_TEXT_RE.test(head) || !/\s#/.test(rawSummary) || head.length > 180) return "";
  const recovered = cleanNewsTitle(head);
  return recovered && !isShortTitleTag(recovered) ? recovered : "";
}

function readableEnglishHeadline(candidate: string, englishSummary: string): string {
  // Video-feed summaries end in "#tag #tag" runs that do not belong in a headline.
  const headline = cleanNewsTitle(candidate.split(/\s#\p{L}/u)[0] || candidate);
  if (headline && !TAMIL_TEXT_RE.test(headline)) return headline;
  const summaryText = englishSummary.split(/\s#[\p{L}\p{N}_]/u)[0] || englishSummary;
  return firstReadableEnglishSentence(summaryText) || "Tamil Nadu News";
}

export function localizeStaticNewsItem(item: NewsItem, language: LanguageCode): NewsItem {
  const title = cleanNewsTitle(item.title || item.headline || "Tamil Nadu News");
  const headline = cleanNewsTitle(item.headline || title);
  const tamilSummary = buildNewsSummary(item.summary || item.tamilSummary || "", item.content || "", headline);
  const tamilContent = buildNewsContent(item.summary || item.tamilSummary || "", item.content || "", headline);
  const base = {
    ...item,
    title,
    headline,
    summary: tamilSummary,
    tamilSummary,
    content: tamilContent,
  };
  const englishSummary = getArticleDisplayText(base, "en");
  const englishHeadline = readableEnglishHeadline(
    item.englishHeadline || getArticleHeadlineText({ ...base, englishSummary }, "en"),
    englishSummary,
  );
  const cachedEnglishContent = cleanNewsText(item.englishContent || "", { maxLength: 1200 });
  const englishContent = cachedEnglishContent && !TAMIL_TEXT_RE.test(cachedEnglishContent)
    ? cachedEnglishContent
    : getArticleContentText({ ...base, englishHeadline, englishSummary }, "en");
  const localizedTitle = language === "en" ? (englishHeadline || title) : title;
  const localizedHeadline = language === "en" ? (englishHeadline || headline) : headline;
  const localizedSummary = language === "en" ? (englishSummary || tamilSummary) : tamilSummary;
  const localizedContent = language === "en" ? (englishContent || localizedSummary) : tamilContent;

  return {
    ...base,
    title: localizedTitle,
    headline: localizedHeadline,
    summary: localizedSummary,
    tamilSummary,
    englishHeadline,
    englishSummary,
    englishContent,
    content: localizedContent,
    source: item.source || "Kural",
    sourceUrl: item.sourceUrl || "",
    sourceLogoUrl: item.sourceLogoUrl || "",
    imageUrl: item.imageUrl || item.aiImageUrl || "",
    aiImageUrl: item.aiImageUrl || item.imageUrl || "",
    videoThumbnail: item.videoThumbnail || item.imageUrl || item.aiImageUrl || "",
    retention: item.retention || (item.isBreaking ? "breaking" : "latest"),
    isBreaking: Boolean(item.isBreaking || item.retention === "breaking"),
    trending: Boolean(item.trending || item.retention === "breaking"),
  };
}

export function mapArticleRow(
  row: ArticleDbRow,
  options: { resolveImage?: (row: ArticleDbRow) => string; language?: LanguageCode } = {},
): ArticleApiItem {
  const language = options.language || "ta";
  const storedTitle = cleanNewsTitle(row.title);
  const storedHeadline = cleanNewsTitle(row.headline || row.title);
  const recoveredTitle = recoverTruncatedTitle(storedHeadline, row.summary);
  const headline = recoveredTitle || storedHeadline;
  const title = recoveredTitle && isShortTitleTag(storedTitle) ? recoveredTitle : storedTitle;
  const content = buildNewsContent(row.summary || "", row.content || "", headline);
  const summary = buildNewsSummary(row.summary || "", content, headline);
  const category = (row.category || "தமிழ்நாடு உள்ளூர்") as NewsItem["category"];
  const retention = row.retention || "recent";
  // The story's own words pick its illustration, so every article (old or new) gets a matching image.
  const topicImage = {
    url: illustrationUrl(resolveNewsIllustrationKey({
      headline,
      title,
      englishHeadline: row.english_headline || row.english_title || "",
      summary,
      englishSummary: row.english_summary || "",
      content,
      category,
      keywords: [row.search_keywords || "", row.tags || ""],
      isBreaking: retention === "breaking",
    })),
  };
  // A cached English headline translated from a truncated tag title ("Salem") is stale once the real headline is recovered.
  const isStaleEnglishTitle = (value: string | null | undefined) =>
    Boolean(recoveredTitle) && isShortTitleTag(cleanNewsTitle(value || ""));
  const cachedEnglishTitle = isStaleEnglishTitle(row.english_title) ? "" : row.english_title || "";
  const cachedEnglishHeadline = cleanNewsTitle(
    (isStaleEnglishTitle(row.english_headline) ? "" : row.english_headline) || cachedEnglishTitle,
  );
  const cachedEnglishSummary = cleanNewsText(row.english_summary || "", { maxLength: 520 });
  const cachedEnglishContent = cleanNewsText(row.english_content || "", { maxLength: 5000 });
  const englishSummary = cachedEnglishSummary && !TAMIL_TEXT_RE.test(cachedEnglishSummary)
    ? cachedEnglishSummary
    : buildEnglishSummary({ headline, summary, content, category });
  const englishHeadline = readableEnglishHeadline(
    cachedEnglishHeadline || getArticleHeadlineText({ headline, title, summary, content, englishSummary, category }, "en"),
    englishSummary,
  );
  const englishContent = cachedEnglishContent && !TAMIL_TEXT_RE.test(cachedEnglishContent)
    ? cachedEnglishContent
    : englishSummary;
  const localizedTitle = language === "en" ? readableEnglishHeadline(cachedEnglishTitle || englishHeadline, englishSummary) : title;
  const localizedHeadline = language === "en" ? (englishHeadline || headline) : headline;
  const localizedSummary = language === "en" ? (englishSummary || summary) : summary;
  const localizedContent = language === "en" ? (englishContent || localizedSummary) : content;
  const resolvedVideo = resolveArticleVideo({
    id: row.id,
    title,
    headline,
    summary,
    content,
    category,
    district: row.district || "",
    keywords: [row.search_keywords || "", row.tags || ""],
    thumbnailUrl: topicImage.url,
  });
  const aiVideoUrl = row.ai_video_url || resolvedVideo.aiVideoUrl;
  const videoThumbnail = topicImage.url;

  return {
    id: row.id,
    title: localizedTitle,
    headline: localizedHeadline,
    summary: localizedSummary,
    tamilSummary: summary,
    englishHeadline,
    englishSummary,
    englishContent,
    content: localizedContent,
    source: row.source,
    sourceUrl: row.source_url || "",
    sourceLogoUrl: row.source_logo_url || "",
    imageUrl: topicImage.url,
    aiImageUrl: topicImage.url,
    aiVideoUrl,
    videoStatus: row.video_status || resolvedVideo.videoStatus,
    videoPrompt: row.video_prompt || resolvedVideo.videoPrompt,
    videoGeneratedAt: row.video_generated_at || row.created_at || resolvedVideo.videoGeneratedAt,
    videoDuration: row.video_duration || resolvedVideo.videoDuration,
    videoThumbnail,
    animationScene: row.animation_scene || "",
    animationEmbedUrl: row.animation_embed_url || "",
    district: row.district || "",
    playsCount: row.plays_count || 0,
    sharesCount: row.shares_count || 0,
    savesCount: row.saves_count || 0,
    reactionsCount: row.reactions_count || 0,
    category,
    publishedAt: row.published_at,
    publishedHour: new Date(row.published_at).getHours(),
    retention,
    audioDuration: "",
    isBreaking: retention === "breaking",
    trending: retention === "breaking",
    imageSource: row.image_source || "",
    slug: row.slug || "",
    searchKeywords: row.search_keywords || "",
    tags: row.tags || "",
  };
}
