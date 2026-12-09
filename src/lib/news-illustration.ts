import { isIllustrationKey, type IllustrationKey } from "@/lib/illustrations/scenes";

/**
 * Picks the editorial illustration that matches one news story.
 *
 * The story's own words decide the picture: headline terms count three times as
 * much as summary/body terms, and topics that belong to the story's category get a
 * small bonus so a stray word in the body cannot override the category. When no
 * topic matches, the category's default scene is used.
 *
 * Pure and dependency-free so the server (sync, API mapping) and client (cards)
 * resolve the same image for the same story.
 */

export interface NewsIllustrationInput {
  category?: string | null;
  headline?: string | null;
  title?: string | null;
  englishHeadline?: string | null;
  summary?: string | null;
  englishSummary?: string | null;
  content?: string | null;
  keywords?: (string | null | undefined)[];
  isBreaking?: boolean | null;
}

type CategoryBucket =
  | "politics" | "government" | "education" | "business" | "technology" | "sports"
  | "accident" | "crime" | "weather" | "transport" | "agriculture" | "health"
  | "culture" | "local" | "general";

/**
 * Terms: English words match on word boundaries; Tamil terms match as substrings
 * (Tamil words take suffixes). A term starting with "=" must match a whole word.
 */
// Order matters on equal scores: the more specific topic is listed first.
const TOPIC_TERMS: Record<Exclude<IllustrationKey, "broadcast">, string[]> = {
  flood: ["flood", "floods", "flooding", "flooded", "waterlogged", "waterlogging", "inundated", "submerged", "வெள்ளம்", "வெள்ளப்", "நீரில் மூழ்", "தண்ணீர் தேங்", "மழைநீர் தேங்"],
  storm: ["cyclone", "storm", "thunderstorm", "low pressure", "depression", "gale", "lightning", "புயல்", "சூறாவளி", "காற்றழுத்த", "மின்னல்", "சூறைக்காற்று"],
  rain: ["rain", "rains", "rainfall", "monsoon", "downpour", "showers", "drizzle", "orange alert", "red alert", "yellow alert", "மழை", "சாரல்"],
  water: ["drinking water", "water supply", "water scarcity", "pipeline", "reservoir", "dam", "lake", "lakes", "mettur", "groundwater", "water level", "metro water", "குடிநீர்", "தண்ணீர் பஞ்ச", "தண்ணீர் தட்டுப்பாடு", "அணை", "ஏரி", "நீர்த்தேக்க", "நீர்வரத்து", "நீர்மட்ட", "நீர் இருப்பு", "குழாய்"],
  heat: ["heatwave", "heat wave", "heat", "temperature", "scorching", "summer", "வெயில்", "வெப்ப", "கோடை", "அனல்"],
  power: ["electricity", "power cut", "power supply", "outage", "blackout", "tangedco", "tneb", "transformer", "substation", "solar", "மின்சார", "மின்தடை", "மின்வெட்டு", "மின் கட்டண", "மின்வாரிய", "மின் வாரிய", "மின்மாற்றி", "சூரிய மின்"],
  wildlife: ["tiger", "leopard", "elephant", "elephants", "bear", "wildlife", "forest department", "sanctuary", "zoo", "vandalur", "kumki", "புலி", "சிறுத்தை", "யானை", "கரடி", "வனவிலங்கு", "வனத்துறை", "காட்டு யானை", "காட்டுப்பன்றி", "உயிரியல் பூங்கா", "கும்கி"],
  fishing: ["fisherman", "fishermen", "fishing", "trawler", "boat", "sea", "coast", "coastal", "beach", "harbour", "harbor", "port", "மீனவ", "மீன்பிடி", "படகு", "கடல்", "துறைமுக", "கடற்கரை"],
  train: ["train", "trains", "railway", "railways", "rail", "metro", "station", "express", "platform", "irctc", "ரயில்", "இரயில்", "மெட்ரோ", "தொடர்வண்டி"],
  bus: ["bus", "buses", "tnstc", "setc", "mtc", "omni bus", "transport corporation", "பேருந்து", "பஸ்", "அரசுப் போக்குவரத்து"],
  flight: ["airport", "flight", "flights", "airline", "aviation", "aircraft", "runway", "plane", "விமான"],
  road: ["traffic", "highway", "highways", "road", "roads", "flyover", "toll", "vehicle", "vehicles", "nhai", "சாலை", "நெடுஞ்சாலை", "மேம்பால", "நெரிசல்", "சுங்கச்சாவடி", "வாகன"],
  accident: ["accident", "crash", "collision", "collided", "overturned", "mishap", "injured", "killed", "ambulance", "விபத்து", "மோதி", "மோதல்", "கவிழ்ந்", "உயிரிழ", "பலி", "படுகாய", "ஆம்புலன்ஸ்"],
  fire: ["fire", "blaze", "firefighters", "fire service", "gutted", "explosion", "blast", "firecracker", "crackers", "gas leak", "தீ விபத்து", "தீப்பிடி", "தீயணைப்பு", "தீ பற்றி", "தீயில்", "வெடி", "எரிந்து", "பட்டாசு", "வாயு கசிவு"],
  court: ["court", "high court", "supreme court", "hc", "judge", "verdict", "bail", "hearing", "petition", "lawyer", "advocate", "judgment", "sentenced", "நீதிமன்ற", "ஐகோர்ட்", "நீதிபதி", "தீர்ப்பு", "ஜாமீன்", "வழக்கு", "மனு", "வழக்கறிஞர்", "சிறை தண்டனை"],
  investigation: ["police", "cops", "arrest", "arrested", "held with", "murder", "theft", "robbery", "fraud", "scam", "cheating", "smuggle", "smuggled", "smuggling", "drugs", "narcotics", "methamphetamine", "ganja", "seized", "raid", "investigation", "probe", "suspect", "cyber crime", "காவல்", "போலீஸ்", "கைது", "கொலை", "திருட்டு", "கொள்ளை", "மோசடி", "கடத்தல்", "கஞ்சா", "போதைப்பொருள்", "பறிமுதல்", "சோதனை", "விசாரணை", "சைபர்"],
  election: ["election", "elections", "poll", "polls", "polling", "vote", "votes", "voter", "voters", "ballot", "evm", "candidate", "constituency", "bypoll", "by-election", "alliance", "nomination", "manifesto", "தேர்தல்", "வாக்கு", "வேட்பாளர்", "தொகுதி", "கூட்டணி", "வேட்புமனு"],
  parliament: ["assembly", "legislative", "parliament", "lok sabha", "rajya sabha", "bill", "amendment", "speaker", "governor", "ordinance", "mla", "mlas", "mp", "mps", "சட்டப்பேரவை", "சட்டமன்ற", "நாடாளுமன்ற", "மக்களவை", "மாநிலங்களவை", "மசோதா", "சட்டத் திருத்த", "ஆளுநர்", "சபாநாயகர்", "எம்எல்ஏ"],
  rally: ["rally", "protest", "protests", "agitation", "strike", "demonstration", "dharna", "hunger strike", "public meeting", "campaign", "march", "slams", "criticises", "criticizes", "alleges", "press meet", "போராட்ட", "ஆர்ப்பாட்ட", "மறியல்", "உண்ணாவிரத", "வேலைநிறுத்த", "பேரணி", "பொதுக்கூட்ட", "பிரச்சார", "பிரசார", "கண்டனம்", "குற்றச்சாட்டு"],
  welfare: ["scheme", "schemes", "welfare", "subsidy", "ration", "pension", "assistance", "relief", "scholarship", "beneficiaries", "inaugurated", "inaugurates", "launched", "collector", "government order", "திட்ட", "நலத்திட்ட", "மானிய", "ரேஷன்", "நியாய விலை", "ஓய்வூதிய", "உதவித்தொகை", "நிவாரண", "இலவச", "தொடங்கி வைத்", "திறந்து வைத்", "ஆட்சியர்", "அரசாணை"],
  gold: ["gold", "silver", "jewel", "jewellery", "jewelry", "bullion", "sovereign", "தங்கம்", "தங்க விலை", "தங்க நகை", "வெள்ளி விலை", "நகை", "சவரன்", "பவுன்"],
  economy: ["business", "economy", "economic", "market", "price", "prices", "inflation", "gdp", "investment", "investor", "industry", "industrial", "factory", "company", "trade", "export", "exports", "import", "tax", "gst", "bank", "banks", "loan", "rbi", "stock", "sensex", "nifty", "budget", "revenue", "mou", "jobs", "employment", "வணிக", "பொருளாதார", "சந்தை", "விலை", "முதலீ", "தொழிற்சாலை", "நிறுவன", "ஏற்றுமதி", "வரி", "வங்கி", "கடன்", "பங்குச்சந்தை", "பட்ஜெட்", "வேலைவாய்ப்பு"],
  exam: ["exam", "exams", "examination", "neet", "jee", "result", "results", "marks", "hall ticket", "tnpsc", "upsc", "sslc", "hsc", "question paper", "rank list", "தேர்வு", "தேர்ச்சி", "மதிப்பெண்", "வினாத்தாள்", "டிஎன்பிஎஸ்சி"],
  education: ["school", "schools", "college", "colleges", "university", "student", "students", "teacher", "teachers", "education", "admission", "admissions", "campus", "classroom", "syllabus", "degree", "பள்ளி", "கல்லூரி", "பல்கலைக்கழக", "மாணவ", "ஆசிரிய", "கல்வி", "சேர்க்கை", "பாடத்திட்ட"],
  technology: ["technology", "tech", "ai", "artificial intelligence", "app", "software", "digital", "internet", "cyber", "smartphone", "mobile", "it park", "data", "startup", "startups", "5g", "robot", "satellite", "isro", "space", "science", "research", "innovation", "தொழில்நுட்ப", "செயற்கை நுண்ணறிவு", "மென்பொருள்", "டிஜிட்டல்", "இணைய", "கைபேசி", "செயலி", "இஸ்ரோ", "விண்வெளி", "ஆராய்ச்சி", "அறிவியல்"],
  health: ["hospital", "hospitals", "health", "doctor", "doctors", "medical", "medicine", "patient", "patients", "treatment", "disease", "fever", "dengue", "virus", "covid", "vaccine", "vaccination", "surgery", "aiims", "nurse", "outbreak", "cancer", "மருத்துவ", "சுகாதார", "நோய்", "காய்ச்சல்", "டெங்கு", "தடுப்பூசி", "சிகிச்சை", "நோயாளி", "அறுவை", "மருந்து"],
  cricket: ["cricket", "ipl", "t20", "odi", "test match", "bcci", "csk", "wicket", "wickets", "batsman", "batter", "bowler", "கிரிக்கெட்", "சிஎஸ்கே", "ஐபிஎல்", "விக்கெட்"],
  sports: ["sports", "sport", "tournament", "match", "championship", "olympic", "olympics", "medal", "medals", "football", "hockey", "kabaddi", "chess", "athletics", "marathon", "player", "players", "trophy", "league", "badminton", "tennis", "விளையாட்டு", "போட்டி", "சாம்பியன்", "பதக்க", "கால்பந்து", "ஹாக்கி", "கபடி", "சதுரங்க", "செஸ்", "வீரர்", "கோப்பை"],
  farm: ["farmer", "farmers", "farming", "agriculture", "agricultural", "crop", "crops", "paddy", "harvest", "irrigation", "cultivation", "procurement", "fertiliser", "fertilizer", "sugarcane", "banana", "coconut", "cattle", "dairy", "aavin", "விவசாய", "வேளாண்", "பயிர்", "=நெல்", "நெல் கொள்முதல்", "அறுவடை", "சாகுபடி", "பாசன", "உரம்", "கரும்பு", "வாழை", "தென்னை", "கால்நடை", "ஆவின்"],
  temple: ["temple", "temples", "festival", "pongal", "deepavali", "diwali", "kumbabishekam", "car festival", "chariot", "pooja", "devotees", "pilgrims", "culture", "cultural", "heritage", "museum", "karthigai", "கோயில்", "கோவில்", "திருவிழா", "பொங்கல்", "தீபாவளி", "கும்பாபிஷேக", "தேரோட்ட", "பக்தர்", "கலாச்சார", "பண்பாட்டு", "கார்த்திகை", "தீபம்"],
  local: ["district", "village", "villages", "town", "panchayat", "corporation", "municipality", "ward", "drainage", "garbage", "street", "residents", "civic", "மாவட்ட", "கிராம", "ஊராட்சி", "நகராட்சி", "மாநகராட்சி", "வார்டு", "கழிவுநீர்", "குப்பை", "தெரு", "பொதுமக்கள்"],
};

/** Topics that naturally belong to a category; they get a bonus for stories in it. */
const CATEGORY_TOPICS: Record<CategoryBucket, IllustrationKey[]> = {
  politics: ["election", "parliament", "rally"],
  government: ["welfare", "parliament", "water", "power", "rally"],
  education: ["exam", "education"],
  business: ["economy", "gold"],
  technology: ["technology"],
  sports: ["cricket", "sports"],
  accident: ["accident", "fire", "flood"],
  crime: ["investigation", "court"],
  weather: ["rain", "flood", "storm", "heat", "water"],
  transport: ["train", "bus", "flight", "road"],
  agriculture: ["farm", "water"],
  health: ["health"],
  culture: ["temple"],
  local: ["local", "temple", "water", "power", "road"],
  general: [],
};

/** Scene used when a story's text matches no topic. */
const CATEGORY_DEFAULT: Record<CategoryBucket, IllustrationKey> = {
  politics: "parliament",
  government: "welfare",
  education: "education",
  business: "economy",
  technology: "technology",
  sports: "sports",
  accident: "accident",
  crime: "investigation",
  weather: "rain",
  transport: "bus",
  agriculture: "farm",
  health: "health",
  culture: "temple",
  local: "local",
  general: "broadcast",
};

const TAMIL_RE = /[஀-௿]/;

function categoryBucket(category = ""): CategoryBucket {
  const value = category.toLowerCase();
  if (!value) return "general";
  if (value.includes("அரசியல்") || value.includes("politic")) return "politics";
  if (value.includes("விபத்து") || value.includes("accident")) return "accident";
  if (value.includes("குற்றம்") || value.includes("crime")) return "crime";
  if (value.includes("வானிலை") || value.includes("weather")) return "weather";
  if (value.includes("போக்குவரத்து") || value.includes("transport")) return "transport";
  if (value.includes("வேளாண்") || value.includes("agri") || value.includes("farm")) return "agriculture";
  if (value.includes("கல்வி") || value.includes("education")) return "education";
  if (value.includes("வணிக") || value.includes("business") || value.includes("econom")) return "business";
  if (value.includes("தொழில்நுட்ப") || value.includes("tech") || value.includes("science") || value.includes("அறிவியல்")) return "technology";
  if (value.includes("விளையாட்டு") || value.includes("sport")) return "sports";
  if (value.includes("சுகாதார") || value.includes("health")) return "health";
  if (value.includes("கலாச்சார") || value.includes("culture") || value.includes("ஆன்மிக") || value.includes("spiritual")) return "culture";
  if (value.includes("அரசு") || value.includes("government")) return "government";
  if (value.includes("உள்ளூர்") || value.includes("local")) return "local";
  return "general";
}

function normalize(value: string): string {
  return ` ${value
    .toLowerCase()
    .replace(/<[^>]+>/g, " ")
    .replace(/[^\w\s஀-௿-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()} `;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

type Matcher = (text: string) => boolean;

function buildMatcher(term: string): Matcher {
  if (term.startsWith("=")) {
    const word = term.slice(1);
    return (text) => text.includes(` ${word} `);
  }
  if (TAMIL_RE.test(term)) return (text) => text.includes(term);
  const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(term)}(?:$|[^a-z0-9])`);
  return (text) => re.test(text);
}

const TOPIC_MATCHERS = (Object.entries(TOPIC_TERMS) as [IllustrationKey, string[]][]).map(
  ([key, terms]) => ({ key, matchers: terms.map(buildMatcher) }),
);

function countHits(matchers: Matcher[], text: string): number {
  if (text.trim().length === 0) return 0;
  let hits = 0;
  for (const match of matchers) {
    if (match(text)) hits += 1;
  }
  return hits;
}

// Auto-generated English fallbacks ("Tamil Nadu health, transport update from this report.")
// are built from classifier hints, not the story itself, so they must not pick the picture.
const GENERIC_ENGLISH_RE = /update from this report|key references include|figures mentioned include|open the source for the full details/i;

function storyText(value: string | null | undefined): string {
  return value && !GENERIC_ENGLISH_RE.test(value) ? value : "";
}

export function resolveNewsIllustrationKey(input: NewsIllustrationInput): IllustrationKey {
  const bucket = categoryBucket(input.category || "");
  const headline = normalize([input.headline, input.title, storyText(input.englishHeadline)].filter(Boolean).join(" "));
  const body = normalize([
    input.summary,
    storyText(input.englishSummary),
    input.content,
    ...(input.keywords || []),
  ].filter(Boolean).join(" "));
  const categoryTopics = new Set(CATEGORY_TOPICS[bucket]);

  let best: IllustrationKey | null = null;
  let bestScore = 0;
  for (const { key, matchers } of TOPIC_MATCHERS) {
    const headlineHits = countHits(matchers, headline);
    const bodyHits = countHits(matchers, body);
    if (headlineHits === 0 && bodyHits === 0) continue;
    const inCategory = categoryTopics.has(key);
    // A topic outside the story's category needs the headline, or strong body evidence.
    if (!inCategory && headlineHits === 0 && bodyHits < 3) continue;
    let score = headlineHits * 3 + Math.min(bodyHits, 4);
    if (inCategory) score += 2;
    // "local" is a catch-all; only pick it when nothing more specific is present.
    if (key === "local") score -= 1;
    if (score > bestScore) {
      bestScore = score;
      best = key;
    }
  }

  if (best && bestScore >= 2) return best;
  if (bucket === "general" && input.isBreaking) return "broadcast";
  return CATEGORY_DEFAULT[bucket];
}

const ILLUSTRATION_PREFIX = "/illustrations/";

export function illustrationUrl(key: IllustrationKey): string {
  return `${ILLUSTRATION_PREFIX}${key}.svg`;
}

export function isIllustrationUrl(url: string | null | undefined): boolean {
  if (!url || !url.startsWith(ILLUSTRATION_PREFIX)) return false;
  return isIllustrationKey(url.slice(ILLUSTRATION_PREFIX.length).replace(/\.svg$/, ""));
}

/** The illustration URL for a story; reuses a stored illustration URL when present. */
export function getNewsIllustrationUrl(input: NewsIllustrationInput & { imageUrl?: string | null; aiImageUrl?: string | null }): string {
  if (isIllustrationUrl(input.imageUrl)) return input.imageUrl as string;
  if (isIllustrationUrl(input.aiImageUrl)) return input.aiImageUrl as string;
  return illustrationUrl(resolveNewsIllustrationKey(input));
}
