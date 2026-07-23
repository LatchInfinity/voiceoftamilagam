"use client";

import { Languages } from "lucide-react";
import { SUPPORTED_LANGUAGES, useLanguage } from "@/components/language-provider";
import type { LanguageCode } from "@/lib/i18n";

export default function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const { language, setLanguage, t } = useLanguage();

  return (
    <label className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1.5 text-xs font-semibold text-foreground-secondary transition-colors hover:border-accent/30 hover:text-foreground">
      <Languages size={13} aria-hidden="true" />
      {!compact && <span className="hidden sm:inline">{t("language.label")}</span>}
      <select
        value={language}
        onChange={(event) => setLanguage(event.currentTarget.value as LanguageCode)}
        className="bg-transparent text-xs font-bold text-foreground outline-none cursor-pointer"
        aria-label={t("language.label")}
      >
        {SUPPORTED_LANGUAGES.map((option) => (
          <option key={option.code} value={option.code}>
            {option.nativeLabel}
          </option>
        ))}
      </select>
    </label>
  );
}
