"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useAudioStore } from "@/store/audio-store";
import { useUserStore } from "@/store/user-store";
import {
  DEFAULT_INTERFACE_LANGUAGE,
  DEFAULT_LANGUAGE,
  LANGUAGE_COOKIE,
  LANGUAGE_STORAGE_KEY,
  SUPPORTED_LANGUAGES,
  coerceLanguage,
  formatDateForLanguage,
  formatRelativeTime,
  formatTimeForLanguage,
  getStoredLanguage,
  isLanguageCode,
  translate,
  translateCategory,
  type LanguageCode,
} from "@/lib/i18n";

interface LanguageContextValue {
  language: LanguageCode;
  interfaceLanguage: LanguageCode;
  setLanguage: (language: LanguageCode) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
  category: (category: string | null | undefined) => string;
  date: (value: string | Date | undefined, options?: Intl.DateTimeFormatOptions) => string;
  time: (value: string | Date | undefined, options?: Intl.DateTimeFormatOptions) => string;
  relativeTime: (value: string | number | Date | undefined, compact?: boolean) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

function persistLanguage(language: LanguageCode): void {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {}

  try {
    document.cookie = `${LANGUAGE_COOKIE}=${encodeURIComponent(language)}; Path=/; Max-Age=31536000; SameSite=Lax`;
  } catch {}
}

function getLanguageFromLocation(): LanguageCode | null {
  if (typeof window === "undefined") return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get("lang");
    return isLanguageCode(raw) ? raw : null;
  } catch {
    return null;
  }
}

function syncLocationLanguage(language: LanguageCode): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    const current = url.searchParams.get("lang");
    if (current === language) return;
    url.searchParams.set("lang", language);
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  } catch {}
}

function applyDocumentLanguage(language: LanguageCode): void {
  if (typeof document === "undefined") return;
  document.documentElement.lang = language;
  document.documentElement.dataset.language = language;
}

export default function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<LanguageCode>(() => {
    if (typeof window === "undefined") return DEFAULT_LANGUAGE;
    return getLanguageFromLocation() ?? getStoredLanguage();
  });
  const [hydrated, setHydrated] = useState(false);
  const currentUserLanguage = useUserStore((s) => s.currentUser?.language);
  const setProfileLanguage = useUserStore((s) => s.setLanguagePreference);

  useEffect(() => {
    const initial = getLanguageFromLocation() ?? getStoredLanguage();
    setLanguageState((current) => current === initial ? current : initial);
    applyDocumentLanguage(initial);
    useAudioStore.getState().setLanguage(initial);
    useAudioStore.getState().setVoiceGender("female");
    queueMicrotask(() => {
      setHydrated(true);
    });
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    persistLanguage(language);
    syncLocationLanguage(language);
    applyDocumentLanguage(language);
    useAudioStore.getState().setLanguage(language);
    useAudioStore.getState().setVoiceGender("female");
    setProfileLanguage(language);
    window.dispatchEvent(new CustomEvent("kural-language-change", { detail: { language } }));
  }, [hydrated, language, setProfileLanguage]);

  useEffect(() => {
    if (!hydrated) return;
    if (!isLanguageCode(currentUserLanguage) || currentUserLanguage === language) return;
    if (getStoredLanguage() !== currentUserLanguage) return;
    queueMicrotask(() => setLanguageState((current) => current === currentUserLanguage ? current : currentUserLanguage));
  }, [currentUserLanguage, hydrated, language]);

  const setLanguage = useCallback((nextLanguage: LanguageCode) => {
    const normalized = coerceLanguage(nextLanguage);
    persistLanguage(normalized);
    syncLocationLanguage(normalized);
    applyDocumentLanguage(normalized);
    useAudioStore.getState().setLanguage(normalized);
    useAudioStore.getState().setVoiceGender("female");
    setProfileLanguage(normalized);
    setLanguageState((current) => current === normalized ? current : normalized);
  }, [setProfileLanguage]);

  const value = useMemo<LanguageContextValue>(() => {
    const interfaceLanguage = DEFAULT_INTERFACE_LANGUAGE;
    return {
      language,
      interfaceLanguage,
      setLanguage,
      t: (key, params) => translate(interfaceLanguage, key, params),
      category: (categoryValue) => translateCategory(categoryValue, interfaceLanguage),
      date: (valueToFormat, options) => formatDateForLanguage(valueToFormat, interfaceLanguage, options),
      time: (valueToFormat, options) => formatTimeForLanguage(valueToFormat, interfaceLanguage, options),
      relativeTime: (valueToFormat, compact) => formatRelativeTime(valueToFormat, interfaceLanguage, compact),
    };
  }, [language, setLanguage]);

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error("useLanguage must be used within LanguageProvider");
  }
  return context;
}

export { SUPPORTED_LANGUAGES };
