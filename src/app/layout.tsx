import type { Metadata } from "next";
import { cookies } from "next/headers";
import GlobalAudioProvider from "@/components/audio/global-audio-provider";
import AudioPlayerPopup from "@/components/audio-player-popup";
import LanguageProvider from "@/components/language-provider";
import MotionEffects from "@/components/motion-effects";
import NewspaperMiniPlayer from "@/components/newspaper/newspaper-mini-player";
import { LANGUAGE_COOKIE, coerceLanguage, translate, type LanguageCode } from "@/lib/i18n";
import "./globals.css";
import "./kural-motion.css";
import "./newspaper-broadsheet.css";

async function getRequestLanguage(): Promise<LanguageCode> {
  const cookieStore = await cookies();
  return coerceLanguage(cookieStore.get(LANGUAGE_COOKIE)?.value);
}

export async function generateMetadata(): Promise<Metadata> {
  const contentLanguage = await getRequestLanguage();
  const title = translate(contentLanguage, "app.metadataTitle");
  const description = translate(contentLanguage, "app.metadataDescription");

  return {
    title,
    description,
    alternates: {
      languages: {
        "ta-IN": "/",
        "en-IN": "/?lang=en",
      },
    },
    openGraph: {
      title,
      description,
      locale: contentLanguage === "ta" ? "ta_IN" : "en_IN",
      alternateLocale: [contentLanguage === "ta" ? "en_IN" : "ta_IN"],
      type: "website",
    },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const contentLanguage = await getRequestLanguage();

  return (
    <html lang={contentLanguage} data-language={contentLanguage} className="h-full antialiased" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&family=Noto+Sans+Tamil:wght@300;400;500;600;700;800;900&display=swap"
          rel="stylesheet"
        />
        {/* Newspaper type (newspaper-broadsheet.css): condensed Tamil serif and an English display serif.
            A separate request, so a failure here cannot take the interface fonts with it. */}
        <link
          href="https://fonts.googleapis.com/css2?family=Noto+Serif+Tamil:wdth,wght@62.5..100,400..900&family=Playfair+Display:wght@700;900&display=swap"
          rel="stylesheet"
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var stored = localStorage.getItem("kural-app-storage");
                  if (stored) {
                    var parsed = JSON.parse(stored);
                    var theme = parsed.state && parsed.state.theme;
                    if (theme === "dark") {
                      document.documentElement.setAttribute("data-theme", "dark");
                    }
                  }
                  var match = document.cookie.match(/(?:^|; )kural-language=([^;]*)/);
                  var cookieLang = match ? decodeURIComponent(match[1]) : "";
                  var localLang = localStorage.getItem("kural-language");
                  var lang = (localLang === "en" || localLang === "ta") ? localLang : ((cookieLang === "en" || cookieLang === "ta") ? cookieLang : "ta");
                  document.documentElement.lang = lang;
                  document.documentElement.setAttribute("data-language", lang);
                } catch(e) {}
              })();
            `,
          }}
        />
      </head>
      <body className="min-h-full bg-background text-foreground font-sans">
        <LanguageProvider>
          <GlobalAudioProvider>
            {children}
            <NewspaperMiniPlayer />
            <AudioPlayerPopup />
            <MotionEffects />
          </GlobalAudioProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
