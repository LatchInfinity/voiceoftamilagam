import { channelFeed, indexedPublisherFeed, publisherFeed } from "./helpers";
import type { RSSSourceConfig } from "./types";

export const regionalPublisherFeeds: RSSSourceConfig[] = [
  publisherFeed("news7-tamil", "News7 Tamil", "நியூஸ்7 தமிழ்", "https://news7tamil.live/category/tamilnadu/feed/"),
  publisherFeed("nakkheeran", "Nakkheeran", "நக்கீரன்", "https://www.nakkheeran.in/rss"),
  publisherFeed("abp-nadu", "ABP Nadu", "ஏபிபி நாடு", "https://tamil.abplive.com/tamil-nadu/feed"),
  publisherFeed("asianet-tamil", "Asianet News Tamil", "ஏசியாநெட் நியூஸ் தமிழ்", "https://tamil.asianetnews.com/rss"),
  publisherFeed("indian-express-tamil", "Indian Express Tamil", "இந்தியன் எக்ஸ்பிரஸ் தமிழ்", "https://tamil.indianexpress.com/rss"),
  publisherFeed("tv9-tamil", "TV9 Tamil", "டிவி9 தமிழ்", "https://www.tv9tamilnews.com/feedapi/tamil-nadu/"),
  publisherFeed("kalaignar-seithigal", "Kalaignar Seithigal", "கலைஞர் செய்திகள்", "https://www.kalaignarseithigal.com/stories.rss"),
  publisherFeed("sathiyam-tv", "Sathiyam TV", "சத்தியம் டிவி", "https://sathiyam.tv/feed/"),
  publisherFeed("prajai-times", "Prajai Times", "பிரஜை டைம்ஸ்", "https://www.tamil.prajaitimes.in/rss/category/tamilnadu-news"),
  publisherFeed("arasiyal-today", "Arasiyal Today", "அரசியல் டுடே", "https://arasiyaltoday.com/feed/"),
  publisherFeed("aanthai-reporter", "Aanthai Reporter", "ஆந்தை ரிப்போர்ட்டர்", "https://www.aanthaireporter.in/feed/"),
  publisherFeed("dinaseval", "Dinaseval", "தினசேவல்", "https://dinaseval.com/feed/"),
  publisherFeed("covai-mail", "The Covai Mail", "தி கோவை மெயில்", "https://covaimail.com/feed/"),
  indexedPublisherFeed("theekkathir", "Theekkathir", "தீக்கதிர்", "https://theekkathir.in"),

  channelFeed("sun-news", "Sun News", "சன் நியூஸ்", "UCYlh4lH762HvHt6mmiecyWQ"),
  channelFeed("dd-tamil-news", "DD Tamil News", "டிடி தமிழ் செய்திகள்", "UCcTKQnC3lRA4aira95_a1pw"),
  channelFeed("jaya-plus", "Jaya Plus", "ஜெயா பிளஸ்", "UCOP4Gbw-T1ofcW8vyL89ZDw"),
  channelFeed("raj-news-tamil", "Raj News Tamil", "ராஜ் நியூஸ் தமிழ்", "UC1mkFVHzP87YQ87PSMxo9MQ"),
  channelFeed("news-j", "News J", "நியூஸ் ஜெ", "UCsfh2Zb7-m4qzT8jLhK_Fzw"),
  channelFeed("zee-tamil-news", "Zee Tamil News", "ஜீ தமிழ் செய்திகள்", "UCxRRfF6qIoYntp3zNOozonQ"),
  channelFeed("etv-bharat-tamil", "ETV Bharat Tamil Nadu", "ஈடிவி பாரத் தமிழ்நாடு", "UCQfHBgLUVbAHu-9O89kSjQw"),
  channelFeed("minnambalam", "Minnambalam", "மின்னம்பலம்", "UCgFSoS8vu0ONak4z5OBORHw"),

  publisherFeed("the-hindu-tn", "The Hindu", "தி இந்து", "https://www.thehindu.com/news/national/tamil-nadu/feeder/default.rss"),
  publisherFeed("tnie-tn", "The New Indian Express", "தி நியூ இந்தியன் எக்ஸ்பிரஸ்", "https://www.newindianexpress.com/stories.rss?section=tamil-nadu"),
  publisherFeed("dt-next", "DT Next", "டிடி நெக்ஸ்ட்", "https://www.dtnext.in/stories.rss?section=tamilnadu"),
  publisherFeed("the-federal-tn", "The Federal", "தி ஃபெடரல்", "https://thefederal.com/category/category/states/south/tamil-nadu/google_feeds.xml"),
  publisherFeed("citizen-matters", "Citizen Matters", "சிட்டிசன் மேட்டர்ஸ்", "https://citizenmatters.in/feed/"),
  publisherFeed("the-commune", "The Commune", "தி கம்யூன்", "https://thecommunemag.com/feed/"),
];

export const districtFeeds: RSSSourceConfig[] = [
  { ...publisherFeed("dinamani-districts", "Dinamani District Editions", "தினமணி மாவட்டப் பதிப்புகள்", "https://www.dinamani.com/stories.rss?section=all-editions"), publisher: "Dinamani" },
  { ...channelFeed("news7-districts", "News7 Tamil District", "நியூஸ்7 தமிழ் மாவட்ட செய்திகள்", "UCqDfTqY_WelbfaU1oh0H2aQ"), publisher: "News7 Tamil" },
  { ...publisherFeed("dt-next-chennai", "DT Next Chennai", "டிடி நெக்ஸ்ட் சென்னை", "https://www.dtnext.in/stories.rss?section=chennai"), publisher: "DT Next" },
  ...[
    ["chennai", "Chennai", "சென்னை"],
    ["Coimbatore", "Coimbatore", "கோயம்புத்தூர்"],
    ["Madurai", "Madurai", "மதுரை"],
    ["Tiruchirapalli", "Trichy", "திருச்சி"],
  ].map(([section, name, nameTa]) => ({
    ...publisherFeed(`the-hindu-${name.toLowerCase()}`, `The Hindu ${name}`, `தி இந்து ${nameTa}`,
      `https://www.thehindu.com/news/cities/${section}/feeder/default.rss`),
    publisher: "The Hindu",
  })),
];
