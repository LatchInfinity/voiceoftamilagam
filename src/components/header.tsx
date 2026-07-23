"use client";

import { useState, useEffect } from "react";
import { Newspaper, Headphones, Bookmark, Menu, X, Sun, Moon, Radio } from "lucide-react";
import { useAppStore } from "@/store/app-store";
import { useNewsStore } from "@/store/news-store";
import { useLanguage } from "@/components/language-provider";
import LanguageSwitcher from "@/components/language-switcher";
import ProfileMenu from "@/components/auth/profile-menu";

const navItems = [
  { id: "home", labelKey: "nav.home" },
  { id: "newspaper-view", icon: Newspaper, labelKey: "nav.newspaper" },
  { id: "audio-news", icon: Headphones, labelKey: "nav.audioNews" },
  { id: "saved", icon: Bookmark, labelKey: "nav.saved" },
];

export default function Header() {
  const { activeNav, setActiveNav, theme, toggleTheme } = useAppStore();
  const setCategoryFilter = useNewsStore((s) => s.setCategoryFilter);
  const { t, language } = useLanguage();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  return (
    <header className={`notranslate ${activeNav === "newspaper-view" ? "" : "sticky top-0 z-[60]"}`} translate="no">
      <div className="flex items-center justify-between gap-3 px-4 h-14 border-b border-border bg-background">
        <button
          onClick={() => { setActiveNav("home"); setCategoryFilter(""); }}
          className="flex items-center gap-2 shrink-0 cursor-pointer"
        >
          <div className="flex items-center gap-1">
            <Radio size={18} className="text-red-600" />
            <span className="text-lg font-black tracking-tight text-foreground">KURAL</span>
          </div>
        </button>

        <nav className="hidden md:flex items-center gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.id;
            return (
              <button
                key={item.id}
                onClick={() => { setActiveNav(item.id); if (item.id === "home") setCategoryFilter(""); }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold uppercase tracking-[0.06em] transition-colors"
                style={{
                  color: isActive ? "var(--color-news-red)" : "var(--color-foreground-secondary)",
                  background: isActive ? "var(--color-news-red-muted)" : "transparent",
                }}
              >
                {Icon && <Icon size={13} />}
                <span>{t(item.labelKey)}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1">
          <LanguageSwitcher compact />
          <ProfileMenu />
          <button
            onClick={toggleTheme}
            className="p-2 rounded-md text-foreground-secondary hover:text-foreground hover:bg-surface-highlight transition-colors"
            aria-label={theme === "light" ? t("common.switchToDark") : t("common.switchToLight")}
          >
            {theme === "light" ? <Moon size={14} /> : <Sun size={14} />}
          </button>
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="md:hidden p-2 rounded-md text-foreground-secondary hover:text-foreground hover:bg-surface-highlight transition-colors"
            aria-label={t("common.menu")}
          >
            {mobileOpen ? <X size={16} /> : <Menu size={16} />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-b border-border bg-background px-4 py-2 flex flex-col gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.id;
            return (
              <button
                key={item.id}
                onClick={() => { setActiveNav(item.id); setMobileOpen(false); if (item.id === "home") setCategoryFilter(""); }}
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-md text-sm font-medium transition-colors text-left"
                style={{
                  color: isActive ? "var(--color-news-red)" : "var(--color-foreground-secondary)",
                  background: isActive ? "var(--color-news-red-muted)" : "transparent",
                }}
              >
                {Icon && <Icon size={15} />}
                <span>{t(item.labelKey)}</span>
                <span className="text-foreground-secondary/40 text-xs ml-auto">
                  {language === "ta" ? t("language.english") : t("language.tamil")}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
}
