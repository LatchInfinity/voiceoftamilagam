import type { RSSSourceConfig } from "./types";

export function publisherFeed(
  id: string, name: string, nameTa: string, feedUrl: string,
  websiteUrl = new URL(feedUrl).origin,
): RSSSourceConfig {
  return {
    id, name, nameTa, feedUrl, websiteUrl,
    logoUrl: new URL("/favicon.ico", websiteUrl).href,
    category: "general",
    active: true,
  };
}

export function channelFeed(id: string, name: string, nameTa: string, channelId: string): RSSSourceConfig {
  return publisherFeed(id, name, nameTa,
    `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`,
    `https://www.youtube.com/channel/${channelId}`);
}

export function indexedPublisherFeed(id: string, name: string, nameTa: string, websiteUrl: string): RSSSourceConfig {
  const site = new URL(websiteUrl);
  const domain = site.hostname.replace(/^www\./, "");
  const query = encodeURIComponent(`site:${domain}${site.pathname.replace(/\/$/, "")} when:2d`);
  return {
    ...publisherFeed(id, name, nameTa, `https://news.google.com/rss/search?q=${query}&hl=ta&gl=IN&ceid=IN:ta`, websiteUrl),
    publisher: name,
  };
}

export function parseRelativeDate(text: string): string | null {
  const now = new Date();
  const lower = text.toLowerCase();
  if (lower.includes("just now") || lower.includes("இப்போது")) return now.toISOString();
  const minMatch = lower.match(/(\d+)\s*(min|நிமிட|m\b)/);
  if (minMatch) return new Date(now.getTime() - parseInt(minMatch[1]) * 60000).toISOString();
  const hourMatch = lower.match(/(\d+)\s*(hour|மணி|h\b)/);
  if (hourMatch) return new Date(now.getTime() - parseInt(hourMatch[1]) * 3600000).toISOString();
  const dayMatch = lower.match(/(\d+)\s*(day|நாள்|d\b)/);
  if (dayMatch) return new Date(now.getTime() - parseInt(dayMatch[1]) * 86400000).toISOString();
  return null;
}
