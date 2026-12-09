"use client";
import { useRef, useEffect } from "react";
import type { CSSProperties } from "react";
import {
  Newspaper, Landmark, Briefcase, Cpu, Trophy, GraduationCap,
  Sprout, CloudSun, Bus, ShieldAlert, MapPin,
} from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { getCategoryGradient } from "@/lib/category-gradients";

type CategoryTabStyle = CSSProperties & Record<
  "--category-tab-bg" | "--category-tab-color" | "--category-tab-border" | "--category-tab-active-border" | "--category-tab-glow",
  string
>;

const ALL_CATEGORIES: { id: string; labelKey?: string; icon: React.ReactNode }[] = [
  { id: "", labelKey: "categories.allNews", icon: <Newspaper size={14} /> },
  { id: "தமிழ்நாடு அரசியல்", icon: <Landmark size={14} /> },
  { id: "தமிழ்நாடு அரசு", icon: <Landmark size={14} /> },
  { id: "தமிழ்நாடு வணிகம்", icon: <Briefcase size={14} /> },
  { id: "தமிழ்நாடு தொழில்நுட்பம்", icon: <Cpu size={14} /> },
  { id: "தமிழ்நாடு விளையாட்டு", icon: <Trophy size={14} /> },
  { id: "தமிழ்நாடு கல்வி", icon: <GraduationCap size={14} /> },
  { id: "தமிழ்நாடு வேளாண்மை", icon: <Sprout size={14} /> },
  { id: "தமிழ்நாடு வானிலை", icon: <CloudSun size={14} /> },
  { id: "தமிழ்நாடு போக்குவரத்து", icon: <Bus size={14} /> },
  { id: "தமிழ்நாடு விபத்து", icon: <ShieldAlert size={14} /> },
  { id: "தமிழ்நாடு குற்றம்", icon: <ShieldAlert size={14} /> },
  { id: "தமிழ்நாடு உள்ளூர்", icon: <MapPin size={14} /> },
];

export default function CategoryTabs({
  active,
  onSelect,
}: {
  active: string;
  onSelect: (cat: string) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const { t, category } = useLanguage();

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const activeBtn = el.querySelector(`[data-cat="${active}"]`) as HTMLElement | null;
    if (activeBtn) {
      activeBtn.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
    }
  }, [active]);

  return (
    <div ref={scrollRef} className="notranslate flex items-center gap-1 overflow-x-auto pb-1 scrollbar-none" translate="no">
      {ALL_CATEGORIES.map((cat) => {
        const isActive = active === cat.id;
        const gradient = getCategoryGradient(cat.id);
        const style: CategoryTabStyle = {
          "--category-tab-bg": gradient.background,
          "--category-tab-color": gradient.ink,
          "--category-tab-border": `color-mix(in oklab, ${gradient.badge} ${isActive ? "34%" : "18%"}, var(--color-border))`,
          "--category-tab-active-border": `color-mix(in oklab, ${gradient.badge} 38%, var(--color-border))`,
          "--category-tab-glow": `color-mix(in oklab, ${gradient.accent} 24%, transparent)`,
        };

        return (
          <button
            key={cat.id}
            type="button"
            data-cat={cat.id}
            onClick={() => onSelect(cat.id)}
            className={`kural-category-tab flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-bold rounded-full whitespace-nowrap cursor-pointer shrink-0 ${isActive ? "is-active" : ""}`}
            style={style}
          >
            {cat.icon}
            {cat.labelKey ? t(cat.labelKey) : category(cat.id)}
          </button>
        );
      })}
    </div>
  );
}
