import type { NextRequest } from "next/server";
import { LANGUAGE_COOKIE, coerceLanguage, type LanguageCode } from "@/lib/i18n";

export function languageFromRequest(request: NextRequest): LanguageCode {
  const url = new URL(request.url);
  const queryLang = url.searchParams.get("lang");
  if (queryLang) return coerceLanguage(queryLang);

  return coerceLanguage(request.cookies.get(LANGUAGE_COOKIE)?.value);
}
