import { cleanNewsText, isLikelyBoilerplateText, stripHtml } from "@/lib/news-text";

/**
 * Many feeds (The Hindu, YouTube channels, some category feeds) carry only a
 * headline or a one-line description. Narration needs the story itself, so for
 * those items we open the publisher's page and read the article body.
 */

const FETCH_TIMEOUT_MS = 10000;
const USER_AGENT = "Mozilla/5.0 (compatible; KuralBot/1.0; Tamil Nadu news reader)";
const MAX_BODY_CHARS = 5000;

/** Below this many characters of real text the narration is little more than the headline. */
export const THIN_CONTENT_CHARS = 300;

/**
 * Hosts whose links cannot be opened as an article page: Google News links are
 * redirects that need Google's own client to resolve, and social posts need a login.
 */
const UNFETCHABLE_HOSTS = /(^|\.)(news\.google\.com|facebook\.com|fb\.watch|instagram\.com|x\.com|twitter\.com)$/i;

export function isFetchableArticleUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return /^https?:$/.test(parsed.protocol) && !UNFETCHABLE_HOSTS.test(parsed.hostname);
  } catch {
    return false;
  }
}

/** Words of real story text, ignoring the headline repeated inside it. */
export function storyTextLength(title: string, ...texts: (string | null | undefined)[]): number {
  const headline = cleanNewsText(title, { maxLength: 400 });
  let longest = 0;
  for (const text of texts) {
    let body = cleanNewsText(text || "", { maxLength: MAX_BODY_CHARS });
    if (headline && body.startsWith(headline)) body = body.slice(headline.length);
    body = body.replace(/(^|\s)#[\p{L}\p{M}\p{N}_]+/gu, " ").trim();
    longest = Math.max(longest, body.length);
  }
  return longest;
}

export function needsFullContent(article: { title: string; summary?: string | null; content?: string | null; link?: string | null }): boolean {
  return isFetchableArticleUrl(article.link) && storyTextLength(article.title, article.summary, article.content) < THIN_CONTENT_CHARS;
}

function decodeEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)));
}

function metaContent(html: string, names: string[]): string {
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(
      `<meta\\b(?=[^>]*\\b(?:name|property)=["']${escaped}["'])[^>]*\\bcontent=["']([^"']*)["']`,
      "i",
    );
    const value = html.match(pattern)?.[1];
    if (value) return decodeEntities(value).trim();
  }
  return "";
}

/** schema.org NewsArticle markup carries the full story as plain text on most news sites. */
function jsonLdArticleBody(html: string): string {
  let best = "";
  const visit = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const record = node as Record<string, unknown>;
    if (typeof record.articleBody === "string" && record.articleBody.length > best.length) {
      best = record.articleBody;
    }
    if (record["@graph"]) visit(record["@graph"]);
    if (record.mainEntity) visit(record.mainEntity);
  };

  for (const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      visit(JSON.parse(match[1].trim()));
    } catch {
      // Some sites ship invalid JSON-LD; the paragraph reader below covers them.
    }
  }
  return decodeEntities(stripHtml(best));
}

function stripNonContent(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg|iframe|form|nav|header|footer|aside)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
}

function paragraphText(html: string): string {
  const scope = html.match(/<article\b[\s\S]*<\/article>/i)?.[0] || html;
  const seen = new Set<string>();
  const paragraphs: string[] = [];
  let total = 0;

  for (const match of scope.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
    const text = decodeEntities(cleanNewsText(match[1], { maxLength: 1200, preserveBoilerplateCut: true }));
    if (text.length < 40 || seen.has(text) || isLikelyBoilerplateText(text)) continue;
    seen.add(text);
    paragraphs.push(text);
    total += text.length;
    if (total >= MAX_BODY_CHARS) break;
  }
  return paragraphs.join(" ");
}

function youtubeDescription(html: string): string {
  const raw = html.match(/"shortDescription":"((?:[^"\\]|\\.)*)"/)?.[1];
  if (!raw) return "";
  try {
    return JSON.parse(`"${raw}"`) as string;
  } catch {
    return "";
  }
}

/** Pull the readable story text out of an article page. */
export function extractArticleBody(html: string, url = ""): string {
  const candidates: string[] = [];

  if (/youtube\.com|youtu\.be/i.test(url)) candidates.push(youtubeDescription(html));
  candidates.push(jsonLdArticleBody(html));
  candidates.push(paragraphText(stripNonContent(html)));
  candidates.push(metaContent(html, ["og:description", "description", "twitter:description"]));

  let best = "";
  for (const candidate of candidates) {
    const text = cleanNewsText(candidate, { maxLength: MAX_BODY_CHARS });
    // Prefer the first source that has a real story; fall back to the longest.
    if (text.length >= THIN_CONTENT_CHARS) return text;
    if (text.length > best.length) best = text;
  }
  return best;
}

export async function fetchArticleBody(url: string): Promise<string> {
  if (!isFetchableArticleUrl(url)) return "";
  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "ta,en-IN;q=0.9,en;q=0.7",
      },
      redirect: "follow",
      cache: "no-store",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) return "";
    const type = response.headers.get("content-type") || "";
    if (type && !/html|xml/i.test(type)) return "";
    return extractArticleBody(await response.text(), response.url || url);
  } catch {
    return "";
  }
}

/**
 * Returns the article's summary and content with the publisher's full text filled
 * in when the feed only gave a headline. Leaves the article unchanged otherwise.
 */
export async function enrichArticleContent<T extends { title: string; summary: string; content: string; link: string }>(
  article: T,
): Promise<{ summary: string; content: string; enriched: boolean }> {
  if (!needsFullContent(article)) return { summary: article.summary, content: article.content, enriched: false };

  const body = await fetchArticleBody(article.link);
  const current = storyTextLength(article.title, article.summary, article.content);
  if (storyTextLength(article.title, body) <= current) {
    return { summary: article.summary, content: article.content, enriched: false };
  }

  return {
    summary: cleanNewsText(body, { maxLength: 520 }),
    content: body,
    enriched: true,
  };
}
