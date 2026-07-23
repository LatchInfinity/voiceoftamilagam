"use client";
import { useState } from "react";
import { useUserStore } from "@/store/user-store";
import { useLanguage } from "@/components/language-provider";
import { knownMessageKey } from "@/lib/i18n";

export default function LoginForm({ onSwitch }: { onSwitch: () => void }) {
  const login = useUserStore((s) => s.login);
  const { t } = useLanguage();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!email.trim() || !password) {
      setError(t("auth.fillAllFields"));
      return;
    }
    const result = login(email, password);
    if (!result.success) {
      setError(t(knownMessageKey(result.error) || "auth.loginFailed"));
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="w-12 h-12 rounded bg-accent flex items-center justify-center mx-auto mb-3">
            <span className="text-white text-xl font-black tracking-tight">K</span>
          </div>
          <h1 className="text-xl font-bold text-foreground">{t("auth.welcome")}</h1>
          <p className="text-sm text-foreground-secondary/60 mt-1">{t("auth.signInPrompt")}</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-foreground-secondary mb-1">{t("profile.email")}</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-surface border border-border rounded-sm px-3 py-2.5 text-sm text-foreground placeholder-foreground-secondary/40 outline-none focus:border-accent/50 transition-colors"
              placeholder="your@email.com"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground-secondary mb-1">{t("auth.password")}</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-surface border border-border rounded-sm px-3 py-2.5 text-sm text-foreground placeholder-foreground-secondary/40 outline-none focus:border-accent/50 transition-colors"
              placeholder="••••••••"
            />
          </div>

          {error && (
            <p className="text-xs text-accent bg-accent/5 border border-accent/10 rounded-sm px-3 py-2">{error}</p>
          )}

          <button
            type="submit"
            className="w-full py-2.5 rounded-sm bg-accent text-white text-sm font-semibold hover:bg-accent-soft transition-colors cursor-pointer"
          >
            {t("auth.signIn")}
          </button>
        </form>

        <p className="text-xs text-foreground-secondary/50 text-center mt-6">
          {t("auth.noAccountPrompt")}{" "}
          <button onClick={onSwitch} className="text-accent font-semibold hover:underline cursor-pointer">
            {t("auth.createOne")}
          </button>
        </p>
      </div>
    </div>
  );
}
