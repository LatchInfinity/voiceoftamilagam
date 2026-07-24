"use client";
import { useState } from "react";
import { Calendar, Languages, Mail, Phone } from "lucide-react";
import { useUserStore } from "@/store/user-store";
import { useLanguage } from "@/components/language-provider";
import { knownMessageKey } from "@/lib/i18n";
import { isValidDateOfBirth, isValidMobileNumber, normalizeDateOfBirth, normalizeMobileNumber } from "@/lib/auth/validation";

function authErrorMessage(t: (key: string) => string, error: string | undefined): string {
  const key = knownMessageKey(error);
  return key ? t(key) : error || t("auth.loginFailed");
}

export default function LoginForm() {
  const requestOtp = useUserStore((s) => s.requestOtp);
  const verifyOtp = useUserStore((s) => s.verifyOtp);
  const { language, setLanguage, t } = useLanguage();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<"email" | "otp">("email");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setNotice("");
    if (!email.trim()) {
      setError(t("auth.fillAllFields"));
      return;
    }
    if (mode === "signup" && name.trim().length < 2) {
      setError(t("auth.nameRequired"));
      return;
    }
    if (mode === "signup") {
      const normalizedMobile = normalizeMobileNumber(mobileNumber);
      if (!normalizedMobile) {
        setError(t("auth.mobileRequired"));
        return;
      }
      if (!isValidMobileNumber(normalizedMobile)) {
        setError(t("auth.invalidMobileNumber"));
        return;
      }
      const normalizedDateOfBirth = normalizeDateOfBirth(dateOfBirth);
      if (normalizedDateOfBirth && !isValidDateOfBirth(normalizedDateOfBirth)) {
        setError(t("auth.invalidDateOfBirth"));
        return;
      }
    }
    setLoading(true);
    const result = await requestOtp(email);
    setLoading(false);
    if (!result.success) {
      setError(authErrorMessage(t, result.error));
      return;
    }
    setStep("otp");
    setNotice(result.dummy ? t("auth.dummyOtpNotice") : t("auth.codeSent"));
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!otp.trim()) {
      setError(t("auth.fillAllFields"));
      return;
    }
    setLoading(true);
    const result = await verifyOtp(
      email,
      otp,
      mode === "signup" ? name : undefined,
      mode === "signup" ? normalizeMobileNumber(mobileNumber) : undefined,
      mode === "signup" ? normalizeDateOfBirth(dateOfBirth) : undefined,
    );
    setLoading(false);
    if (!result.success) {
      setError(authErrorMessage(t, result.error));
    }
  };

  const handleResend = async () => {
    setError("");
    setNotice("");
    setLoading(true);
    const result = await requestOtp(email);
    setLoading(false);
    if (!result.success) {
      setError(authErrorMessage(t, result.error));
      return;
    }
    setNotice(result.dummy ? t("auth.dummyOtpNotice") : t("auth.codeSent"));
  };

  const switchMode = (nextMode: "signin" | "signup") => {
    setMode(nextMode);
    setStep("email");
    setOtp("");
    setError("");
    setNotice("");
    setMobileNumber("");
    setDateOfBirth("");
  };

  const toggleLanguage = () => {
    setLanguage(language === "ta" ? "en" : "ta");
  };

  return (
    <div className="relative min-h-screen flex items-center justify-center bg-background p-4">
      <button
        type="button"
        onClick={toggleLanguage}
        className="notranslate absolute right-4 top-4 inline-flex items-center gap-1.5 rounded-sm border border-border bg-surface px-3 py-2 text-xs font-semibold text-foreground-secondary transition-colors hover:border-accent/30 hover:text-accent"
        aria-label={language === "ta" ? t("language.switchToEnglish") : t("language.switchToTamil")}
        translate="no"
      >
        <Languages size={13} />
        {language === "ta" ? "English" : "Tamil"}
      </button>
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="w-12 h-12 rounded bg-accent flex items-center justify-center mx-auto mb-3">
            <span className="text-white text-xl font-black tracking-tight">K</span>
          </div>
          <h1 className="text-xl font-bold text-foreground">{t("auth.welcome")}</h1>
          <p className="text-sm text-foreground-secondary/60 mt-1">
            {mode === "signup" ? t("auth.signUpPrompt") : t("auth.signInPrompt")}
          </p>
        </div>

        {step === "email" && (
          <div className="mb-4 grid grid-cols-2 rounded-sm border border-border bg-surface p-1">
            <button
              type="button"
              onClick={() => switchMode("signin")}
              className={`rounded-sm px-3 py-2 text-xs font-semibold transition-colors ${
                mode === "signin" ? "bg-accent text-white" : "text-foreground-secondary hover:text-foreground"
              }`}
            >
              {t("auth.signIn")}
            </button>
            <button
              type="button"
              onClick={() => switchMode("signup")}
              className={`rounded-sm px-3 py-2 text-xs font-semibold transition-colors ${
                mode === "signup" ? "bg-accent text-white" : "text-foreground-secondary hover:text-foreground"
              }`}
            >
              {t("auth.signUp")}
            </button>
          </div>
        )}

        {step === "email" ? (
          <form onSubmit={handleRequestOtp} className="space-y-4">
            {mode === "signup" && (
              <div>
                <label className="block text-xs font-medium text-foreground-secondary mb-1">{t("profile.username")}</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-surface border border-border rounded-sm px-3 py-2.5 text-sm text-foreground placeholder-foreground-secondary/40 outline-none focus:border-accent/50 transition-colors"
                  placeholder={t("auth.namePlaceholder")}
                  autoComplete="name"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-foreground-secondary mb-1">{t("profile.email")}</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-surface border border-border rounded-sm px-3 py-2.5 text-sm text-foreground placeholder-foreground-secondary/40 outline-none focus:border-accent/50 transition-colors"
                placeholder="your@email.com"
                autoComplete="email"
              />
            </div>

            {mode === "signup" && (
              <div>
                <label className="block text-xs font-medium text-foreground-secondary mb-1">{t("profile.mobileNumber")}</label>
                <div className="relative">
                  <Phone size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-foreground-secondary/35" />
                  <input
                    type="tel"
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value.replace(/[^\d+().\s-]/g, ""))}
                    className="w-full bg-surface border border-border rounded-sm py-2.5 pl-9 pr-3 text-sm text-foreground placeholder-foreground-secondary/40 outline-none focus:border-accent/50 transition-colors"
                    placeholder={t("auth.mobilePlaceholder")}
                    autoComplete="tel"
                  />
                </div>
              </div>
            )}

            {mode === "signup" && (
              <div>
                <label className="block text-xs font-medium text-foreground-secondary mb-1">{t("profile.dateOfBirth")}</label>
                <div className="relative">
                  <Calendar size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-foreground-secondary/35" />
                  <input
                    type="date"
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                    max={new Date().toISOString().split("T")[0]}
                    className="w-full bg-surface border border-border rounded-sm py-2.5 pl-9 pr-3 text-sm text-foreground placeholder-foreground-secondary/40 outline-none focus:border-accent/50 transition-colors"
                    autoComplete="bday"
                  />
                </div>
              </div>
            )}

            {error && (
              <p className="text-xs text-accent bg-accent/5 border border-accent/10 rounded-sm px-3 py-2">{error}</p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-sm bg-accent text-white text-sm font-semibold hover:bg-accent-soft transition-colors cursor-pointer disabled:opacity-60"
            >
              {loading ? t("common.loading") : mode === "signup" ? t("auth.createAccount") : t("auth.sendCode")}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div className="flex items-center gap-2 rounded-sm border border-border bg-surface px-3 py-2 text-xs text-foreground-secondary">
              <Mail size={13} />
              <span className="truncate">{email}</span>
            </div>

            <div>
              <label className="block text-xs font-medium text-foreground-secondary mb-1">{t("auth.verificationCode")}</label>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                className="w-full bg-surface border border-border rounded-sm px-3 py-2.5 text-center text-lg tracking-[0.4em] text-foreground placeholder-foreground-secondary/40 outline-none focus:border-accent/50 transition-colors"
                placeholder="000000"
                autoComplete="one-time-code"
              />
            </div>

            {notice && (
              <p className="text-xs text-foreground-secondary/70 bg-surface border border-border rounded-sm px-3 py-2">{notice}</p>
            )}
            {error && (
              <p className="text-xs text-accent bg-accent/5 border border-accent/10 rounded-sm px-3 py-2">{error}</p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-sm bg-accent text-white text-sm font-semibold hover:bg-accent-soft transition-colors cursor-pointer disabled:opacity-60"
            >
              {loading ? t("common.loading") : t("auth.verifyCode")}
            </button>
            <div className="flex items-center justify-between gap-3 text-xs text-foreground-secondary/50">
              <button type="button" onClick={() => { setStep("email"); setOtp(""); setError(""); }} className="hover:text-accent">
                {t("common.back")}
              </button>
              <button type="button" onClick={handleResend} disabled={loading} className="font-semibold text-accent hover:underline disabled:opacity-60">
                {t("auth.resendCode")}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
