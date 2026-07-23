export interface CategoryGradient {
  accent: string;
  secondary: string;
  end: string;
  ink: string;
  badge: string;
  background: string;
}

const PALETTE: Record<string, Omit<CategoryGradient, "background">> = {
  all: { accent: "#d8ccc2", secondary: "#c5d7d2", end: "#eadfcb", ink: "#302821", badge: "#8b6b52" },
  politics: { accent: "#dbc1c9", secondary: "#c9c2dd", end: "#d8dce7", ink: "#382a34", badge: "#8f6071" },
  government: { accent: "#c3d5e4", secondary: "#c8d8cf", end: "#e1d4bd", ink: "#263747", badge: "#63829a" },
  education: { accent: "#c6d4e7", secondary: "#d6c7d9", end: "#ead9c5", ink: "#2b3444", badge: "#7789aa" },
  business: { accent: "#c4d6b7", secondary: "#ded3a5", end: "#eadcc8", ink: "#2d3726", badge: "#799164" },
  technology: { accent: "#c0d3e8", secondary: "#c6c8e5", end: "#d9d5c5", ink: "#26364a", badge: "#6d83a4" },
  sports: { accent: "#dcc3a5", secondary: "#d8d8ac", end: "#cad9ba", ink: "#3e3123", badge: "#a68153" },
  accident: { accent: "#dfc2bc", secondary: "#e2cfb0", end: "#cbd2dd", ink: "#3c2928", badge: "#a67870" },
  crime: { accent: "#d9bbc0", secondary: "#c6ceda", end: "#dfceb8", ink: "#39282d", badge: "#946a73" },
  weather: { accent: "#bfd5e3", secondary: "#c1d8d1", end: "#e5dbc2", ink: "#263842", badge: "#6f91a2" },
  transport: { accent: "#cbd3dd", secondary: "#e0c8ad", end: "#e9dccd", ink: "#30343b", badge: "#7d8794" },
  agriculture: { accent: "#bad3b7", secondary: "#d8d7ae", end: "#eadfc0", ink: "#283827", badge: "#78966d" },
  health: { accent: "#bcd8c8", secondary: "#c4d8d5", end: "#e4dbc3", ink: "#253a34", badge: "#6b9a85" },
  culture: { accent: "#d7c2da", secondary: "#e0cab0", end: "#e6d9c8", ink: "#3d2d40", badge: "#97739d" },
  science: { accent: "#bdd4e3", secondary: "#c2d8ca", end: "#e0ddc5", ink: "#243a45", badge: "#7094a7" },
  world: { accent: "#c1cde3", secondary: "#d7c5d4", end: "#e5d8c8", ink: "#2c3448", badge: "#7483a8" },
  local: { accent: "#c3d8d5", secondary: "#dec9b8", end: "#e8d9ca", ink: "#263b39", badge: "#6f9691" },
};

function categoryBucket(category = ""): keyof typeof PALETTE {
  const value = category.toLowerCase();
  if (!value) return "all";
  if (value.includes("அரசியல்") || value.includes("politic")) return "politics";
  if (value.includes("அரசு") || value.includes("government")) return "government";
  if (value.includes("கல்வி") || value.includes("education")) return "education";
  if (value.includes("வணிகம்") || value.includes("business") || value.includes("economy")) return "business";
  if (value.includes("தொழில்நுட்ப") || value.includes("tech")) return "technology";
  if (value.includes("விளையாட்டு") || value.includes("sport")) return "sports";
  if (value.includes("சுகாதாரம்") || value.includes("health")) return "health";
  if (value.includes("கலாச்சாரம்") || value.includes("culture")) return "culture";
  if (value.includes("அறிவியல்") || value.includes("science")) return "science";
  if (value.includes("உலக") || value.includes("world")) return "world";
  if (value.includes("விபத்து") || value.includes("accident")) return "accident";
  if (value.includes("குற்றம்") || value.includes("crime")) return "crime";
  if (value.includes("வானிலை") || value.includes("weather")) return "weather";
  if (value.includes("போக்குவரத்து") || value.includes("transport") || value.includes("rail")) return "transport";
  if (value.includes("வேளாண்மை") || value.includes("agriculture") || value.includes("farm")) return "agriculture";
  return "local";
}

export function getCategoryGradient(category = ""): CategoryGradient {
  const colors = PALETTE[categoryBucket(category)];
  return {
    ...colors,
    background: [
      `radial-gradient(circle at 16% 18%, rgba(255,255,255,0.5), transparent 24%)`,
      `radial-gradient(circle at 86% 14%, color-mix(in oklab, ${colors.secondary} 30%, transparent), transparent 28%)`,
      `linear-gradient(135deg, color-mix(in oklab, ${colors.accent} 68%, var(--color-surface) 32%) 0%, color-mix(in oklab, ${colors.secondary} 58%, var(--color-surface) 42%) 55%, color-mix(in oklab, ${colors.end} 68%, var(--color-surface) 32%) 100%)`,
    ].join(", "),
  };
}
