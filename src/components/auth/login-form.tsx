"use client";

import { useEffect, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from "react";
import { CheckCircle2, Languages, MessageCircle, Phone, User, XCircle } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { knownMessageKey } from "@/lib/i18n";
import {
  fullNameValidationError,
  isValidOtp,
  mobileNumberValidationError,
  normalizeFullName,
  normalizeMobileNumber,
} from "@/lib/auth/validation";
import { useUserStore } from "@/store/user-store";

type AuthMode = "signin" | "signup";
type AuthStep = "form" | "otp";
type Translate = (key: string, params?: Record<string, string | number>) => string;

function authErrorMessage(t: Translate, error: string | undefined): string {
  const key = knownMessageKey(error);
  return key ? t(key) : error || t("auth.loginFailed");
}

function ValidatedField({
  label,
  value,
  error,
  submitted,
  leftIcon,
  className = "",
  ...inputProps
}: Omit<InputHTMLAttributes<HTMLInputElement>, "value"> & {
  label: string;
  value: string;
  error: string;
  submitted: boolean;
  leftIcon?: ReactNode;
}) {
  const showStatus = Boolean(value) || submitted;
  const valid = showStatus && !error;
  const invalid = showStatus && Boolean(error);

  return (
    <div>
      <label className="block text-xs font-medium text-foreground-secondary mb-1">{label}</label>
      <div className="relative">
        {leftIcon && (
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-foreground-secondary/35">
            {leftIcon}
          </span>
        )}
        <input
          {...inputProps}
          value={value}
          aria-invalid={invalid}
          className={`w-full bg-surface border rounded-sm py-2.5 ${leftIcon ? "pl-9" : "pl-3"} pr-9 text-sm text-foreground placeholder-foreground-secondary/40 outline-none transition-colors ${
            invalid ? "border-red-500/70 focus:border-red-500" : valid ? "border-green-500/60 focus:border-green-500" : "border-border focus:border-accent/50"
          } ${className}`}
        />
        {valid && <CheckCircle2 size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-green-500" />}
        {invalid && <XCircle size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-red-500" />}
      </div>
      {invalid && (
        <p className="mt-1.5 flex items-start gap-1.5 text-xs text-red-500">
          <XCircle size={12} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

export default function LoginForm() {
  const requestOtp = useUserStore((s) => s.requestOtp);
  const verifyOtp = useUserStore((s) => s.verifyOtp);
  const { language, setLanguage, t } = useLanguage();

  const [mode, setMode] = useState<AuthMode>("signin");
  const [step, setStep] = useState<AuthStep>("form");
  const [name, setName] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [remainingResends, setRemainingResends] = useState<number | null>(null);

  const normalizedName = normalizeFullName(name);
  const normalizedMobile = normalizeMobileNumber(mobileNumber);
  const nameError = mode === "signup" ? fullNameValidationError(normalizedName) : "";
  const mobileError = mobileNumberValidationError(normalizedMobile);
  const formValid = mode === "signup" ? !nameError && !mobileError : !mobileError;
  const otpValid = isValidOtp(otp);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const clearMessages = () => {
    setError("");
    setNotice("");
  };

  const applyOtpMeta = (result: { resendCooldownSeconds?: number; remainingResends?: number }) => {
    setCooldown(result.resendCooldownSeconds || 60);
    setRemainingResends(typeof result.remainingResends === "number" ? result.remainingResends : null);
  };

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setStep("form");
    setOtp("");
    setSubmitted(false);
    setCooldown(0);
    setRemainingResends(null);
    clearMessages();
    if (nextMode === "signin") setName("");
  };

  const requestOtpForCurrentMode = async () => {
    return requestOtp({
      mobileNumber: normalizedMobile,
      purpose: mode === "signup" ? "signup" : "LOGIN",
      name: mode === "signup" ? normalizedName : undefined,
    });
  };

  const handleRequestOtp = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    clearMessages();
    if (!formValid) return;

    setLoading(true);
    const result = await requestOtpForCurrentMode();
    setLoading(false);
    if (!result.success) {
      setError(authErrorMessage(t, result.error));
      return;
    }

    setName(normalizedName);
    setMobileNumber(normalizedMobile);
    setOtp("");
    setStep("otp");
    setSubmitted(false);
    setNotice(result.dummy ? t("auth.dummyOtpNotice") : `${t("auth.codeSent")} ${t("auth.otpExpires")}`);
    applyOtpMeta(result);
  };

  const handleVerifyOtp = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    clearMessages();
    if (!otpValid) {
      setError(t("auth.invalidVerificationCode"));
      return;
    }

    setLoading(true);
    const result = await verifyOtp(normalizedMobile, otp, mode === "signup" ? normalizedName : undefined);
    setLoading(false);
    if (!result.success) {
      setError(authErrorMessage(t, result.error));
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || remainingResends === 0 || !formValid) return;
    clearMessages();
    setLoading(true);
    const result = await requestOtpForCurrentMode();
    setLoading(false);
    if (!result.success) {
      setError(authErrorMessage(t, result.error));
      return;
    }
    setNotice(result.dummy ? t("auth.dummyOtpNotice") : `${t("auth.codeSent")} ${t("auth.otpExpires")}`);
    applyOtpMeta(result);
  };

  const toggleLanguage = () => {
    setLanguage(language === "ta" ? "en" : "ta");
  };

  const renderModeTabs = () => (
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
  );

  return (
    <div className="relative min-h-screen flex items-center justify-center bg-background p-4 py-8">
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

        {step === "form" && renderModeTabs()}

        {step === "form" && (
          <form onSubmit={handleRequestOtp} className="space-y-4">
            {mode === "signup" && (
              <ValidatedField
                label={t("auth.fullName")}
                type="text"
                value={name}
                error={nameError}
                submitted={submitted}
                onChange={(event) => setName(event.currentTarget.value)}
                onBlur={() => setName(normalizedName)}
                placeholder={t("auth.namePlaceholder")}
                autoComplete="name"
                leftIcon={<User size={13} />}
              />
            )}

            <ValidatedField
              label={t("profile.mobileNumber")}
              type="tel"
              inputMode="numeric"
              value={mobileNumber}
              error={mobileError}
              submitted={submitted}
              onChange={(event) => setMobileNumber(event.currentTarget.value.replace(/\D/g, "").slice(0, 10))}
              onBlur={() => setMobileNumber(normalizedMobile)}
              placeholder={t("auth.mobilePlaceholder")}
              autoComplete="tel"
              leftIcon={<Phone size={13} />}
            />

            {notice && <p className="text-xs text-foreground-secondary/70 bg-surface border border-border rounded-sm px-3 py-2">{notice}</p>}
            {error && <p className="text-xs text-accent bg-accent/5 border border-accent/10 rounded-sm px-3 py-2">{error}</p>}

            <button
              type="submit"
              disabled={loading || !formValid}
              className="w-full py-2.5 rounded-sm bg-accent text-white text-sm font-semibold hover:bg-accent-soft transition-colors cursor-pointer disabled:opacity-60"
            >
              {loading ? t("common.loading") : t("auth.continue")}
            </button>
          </form>
        )}

        {step === "otp" && (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div className="flex items-center gap-2 rounded-sm border border-border bg-surface px-3 py-2 text-xs text-foreground-secondary">
              <MessageCircle size={13} />
              <span className="truncate">WhatsApp OTP: {normalizedMobile}</span>
            </div>

            <ValidatedField
              label={t("auth.verificationCode")}
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              value={otp}
              error={otpValid ? "" : t("auth.invalidVerificationCode")}
              submitted={submitted}
              onChange={(event) => setOtp(event.currentTarget.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000"
              autoComplete="one-time-code"
              className="text-center text-lg tracking-[0.4em]"
            />

            {notice && <p className="text-xs text-foreground-secondary/70 bg-surface border border-border rounded-sm px-3 py-2">{notice}</p>}
            {error && <p className="text-xs text-accent bg-accent/5 border border-accent/10 rounded-sm px-3 py-2">{error}</p>}

            <button
              type="submit"
              disabled={loading || !otpValid}
              className="w-full py-2.5 rounded-sm bg-accent text-white text-sm font-semibold hover:bg-accent-soft transition-colors cursor-pointer disabled:opacity-60"
            >
              {loading ? t("common.loading") : mode === "signup" ? t("auth.verifyAndCreate") : t("auth.verifyCode")}
            </button>

            <div className="flex items-center justify-between gap-3 text-xs text-foreground-secondary/50">
              <button type="button" onClick={() => { setStep("form"); setOtp(""); setSubmitted(false); clearMessages(); }} className="hover:text-accent">
                {t("common.back")}
              </button>
              <button
                type="button"
                onClick={handleResend}
                disabled={loading || cooldown > 0 || remainingResends === 0}
                className="font-semibold text-accent hover:underline disabled:opacity-60"
              >
                {remainingResends === 0 ? t("auth.resendLimitReached") : cooldown > 0 ? t("auth.resendIn", { seconds: cooldown }) : t("auth.resendCode")}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
