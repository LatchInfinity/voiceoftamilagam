"use client";

import { useEffect, useState, type CSSProperties, type FormEvent, type InputHTMLAttributes, type ReactNode } from "react";
import { CheckCircle2, Eye, EyeOff, Headphones, ImageIcon, Languages, Lock, MessageCircle, Newspaper, Phone, User, XCircle } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { NEWS_NARRATION_DURATION_LABEL } from "@/lib/audio-duration";
import { knownMessageKey } from "@/lib/i18n";
import { illustrationUrl } from "@/lib/news-illustration";
import { TAMIL_NADU_NEWS_CATEGORIES } from "@/lib/news-config";
import {
  fullNameValidationError,
  isValidOtp,
  mobileNumberValidationError,
  normalizeFullName,
  normalizeMobileNumber,
  passwordValidationError,
} from "@/lib/auth/validation";
import { useUserStore } from "@/store/user-store";
import type { DemoCredentials } from "@/lib/auth/demo";

/**
 * signin: mobile number and password. signup: name, mobile number and a new password, then the
 * WhatsApp code that verifies the number and creates the account. reset (Forgot password): the
 * mobile number, then the WhatsApp code with a new password, which also signs the reader in.
 */
type AuthMode = "signin" | "signup" | "reset";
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
  trailing,
  hint,
  className = "",
  ...inputProps
}: Omit<InputHTMLAttributes<HTMLInputElement>, "value"> & {
  label: string;
  value: string;
  error: string;
  submitted: boolean;
  leftIcon?: ReactNode;
  /** A control inside the field's right edge, such as show/hide password. */
  trailing?: ReactNode;
  /** Help shown under the field while it has no error. */
  hint?: string;
}) {
  const showStatus = Boolean(value) || submitted;
  const valid = showStatus && !error;
  const invalid = showStatus && Boolean(error);
  const statusPosition = trailing ? "right-10" : "right-3";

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
          className={`w-full bg-surface border rounded-sm py-2.5 ${leftIcon ? "pl-9" : "pl-3"} ${trailing ? "pr-16" : "pr-9"} text-sm text-foreground placeholder-foreground-secondary/40 outline-none transition-colors ${
            invalid ? "border-red-500/70 focus:border-red-500" : valid ? "border-green-500/60 focus:border-green-500" : "border-border focus:border-accent/50"
          } ${className}`}
        />
        {valid && <CheckCircle2 size={15} className={`pointer-events-none absolute ${statusPosition} top-1/2 -translate-y-1/2 text-green-500`} />}
        {invalid && <XCircle size={15} className={`pointer-events-none absolute ${statusPosition} top-1/2 -translate-y-1/2 text-red-500`} />}
        {trailing && <span className="absolute right-1.5 top-1/2 -translate-y-1/2">{trailing}</span>}
      </div>
      {invalid ? (
        <p className="mt-1.5 flex items-start gap-1.5 text-xs text-red-500">
          <XCircle size={12} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-[11px] leading-snug text-foreground-secondary/60">{hint}</p>
      ) : null}
    </div>
  );
}

export default function LoginForm({ demo }: { demo: DemoCredentials | null }) {
  const requestOtp = useUserStore((s) => s.requestOtp);
  const verifyOtp = useUserStore((s) => s.verifyOtp);
  const loginWithMobile = useUserStore((s) => s.loginWithMobile);
  const resetMobilePassword = useUserStore((s) => s.resetMobilePassword);
  const { language, setLanguage, t } = useLanguage();

  const [mode, setMode] = useState<AuthMode>("signin");
  const [step, setStep] = useState<AuthStep>("form");
  const [name, setName] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [password, setPassword] = useState(demo?.password ?? "");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [remainingResends, setRemainingResends] = useState<number | null>(null);

  // Field messages come from the shared validators in English; show them in the reader's language.
  const fieldError = (message: string) => (message ? authErrorMessage(t, message) : "");
  const normalizedName = normalizeFullName(name);
  const normalizedMobile = demo?.mobileNumber ?? normalizeMobileNumber(mobileNumber);
  // A new password is chosen on the signup form, and with the code when resetting it.
  const choosingPassword = mode === "signup" ? step === "form" : mode === "reset" && step === "otp";
  const nameError = mode === "signup" ? fieldError(fullNameValidationError(normalizedName)) : "";
  const mobileError = fieldError(mobileNumberValidationError(normalizedMobile));
  const passwordError = choosingPassword
    ? fieldError(passwordValidationError(password))
    : password ? "" : t("auth.passwordRequired");
  const confirmError = !choosingPassword
    ? ""
    : !confirmPassword ? t("auth.confirmPasswordRequired")
      : confirmPassword !== password ? t("profile.passwordMismatch") : "";
  const formValid = mode === "signin"
    ? !mobileError && !passwordError
    : mode === "signup"
      ? !nameError && !mobileError && !passwordError && !confirmError
      : !mobileError;
  const otpValid = isValidOtp(otp);
  const otpFormValid = otpValid && (mode !== "reset" || (!passwordError && !confirmError));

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
    setPassword(nextMode === "signin" ? demo?.password ?? "" : "");
    setConfirmPassword("");
    setShowPassword(false);
    setSubmitted(false);
    setCooldown(0);
    setRemainingResends(null);
    clearMessages();
    if (nextMode !== "signup") setName("");
  };

  const requestOtpForCurrentMode = async () => {
    return requestOtp(mode === "signup"
      ? { mobileNumber: normalizedMobile, purpose: "signup", name: normalizedName, password, confirmPassword }
      : { mobileNumber: normalizedMobile, purpose: "PASSWORD_RESET" });
  };

  const handleSignIn = async () => {
    setLoading(true);
    const result = await loginWithMobile(normalizedMobile, password);
    setLoading(false);
    if (!result.success) setError(authErrorMessage(t, result.error));
  };

  const handleSubmitForm = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    clearMessages();
    if (!formValid) return;
    if (mode === "signin") {
      await handleSignIn();
      return;
    }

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
    if (!result.dummy) {
      setNotice(t("auth.codeSent"));
      applyOtpMeta(result);
    }
  };

  const handleVerifyOtp = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    clearMessages();
    if (!otpValid) {
      setError(t("auth.invalidVerificationCode"));
      return;
    }
    if (!otpFormValid) return;

    setLoading(true);
    if (mode === "signup") {
      const result = await verifyOtp(normalizedMobile, otp, { name: normalizedName, password, confirmPassword });
      setLoading(false);
      if (!result.success) setError(authErrorMessage(t, result.error));
      return;
    }

    const reset = await resetMobilePassword(normalizedMobile, otp, password, confirmPassword);
    if (!reset.success) {
      setLoading(false);
      setError(authErrorMessage(t, reset.error));
      return;
    }
    // The new password is set: sign in with it straight away.
    const result = await loginWithMobile(normalizedMobile, password);
    setLoading(false);
    if (!result.success) {
      switchMode("signin");
      setMobileNumber(normalizedMobile);
      setNotice(t("auth.passwordResetSuccess"));
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || remainingResends === 0 || mobileError) return;
    clearMessages();
    setLoading(true);
    const result = await requestOtpForCurrentMode();
    setLoading(false);
    if (!result.success) {
      setError(authErrorMessage(t, result.error));
      return;
    }
    if (!result.dummy) {
      setNotice(t("auth.codeSent"));
      applyOtpMeta(result);
    }
  };

  const toggleLanguage = () => {
    setLanguage(language === "ta" ? "en" : "ta");
  };

  const renderModeTabs = () => (
    <div className="kl-auth-tabs mb-5" role="tablist" data-mode={mode}>
      <span className="kl-auth-tab-indicator" aria-hidden="true" />
      <button
        type="button"
        role="tab"
        aria-selected={mode === "signin"}
        onClick={() => switchMode("signin")}
        className={mode === "signin" ? "is-active" : ""}
      >
        {t("auth.signIn")}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={mode === "signup"}
        onClick={() => switchMode("signup")}
        className={mode === "signup" ? "is-active" : ""}
      >
        {t("auth.signUp")}
      </button>
    </div>
  );

  const submitLabel = (label: string) => (
    <>
      {loading && (
        <span className="kl-btn-wave" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </span>
      )}
      {loading ? t("common.loading") : label}
    </>
  );

  const passwordToggle = (
    <button
      type="button"
      onClick={() => setShowPassword((value) => !value)}
      className="flex h-7 w-7 items-center justify-center rounded-sm text-foreground-secondary/55 hover:text-accent"
      aria-label={showPassword ? t("auth.hidePassword") : t("auth.showPassword")}
      aria-pressed={showPassword}
    >
      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
    </button>
  );

  const newPasswordFields = (
    <>
      <ValidatedField
        label={mode === "signup" ? t("auth.createPassword") : t("auth.newPassword")}
        type={showPassword ? "text" : "password"}
        value={password}
        error={passwordError}
        submitted={submitted}
        onChange={(event) => setPassword(event.currentTarget.value)}
        placeholder={t("auth.passwordPlaceholder")}
        autoComplete="new-password"
        leftIcon={<Lock size={13} />}
        trailing={passwordToggle}
        hint={t("auth.passwordRules")}
      />
      <ValidatedField
        label={t("auth.confirmPassword")}
        type={showPassword ? "text" : "password"}
        value={confirmPassword}
        error={confirmError}
        submitted={submitted}
        onChange={(event) => setConfirmPassword(event.currentTarget.value)}
        placeholder={t("profile.reenterNewPassword")}
        autoComplete="new-password"
        leftIcon={<Lock size={13} />}
      />
    </>
  );

  const title = mode === "signup" ? t("auth.createYourAccount") : mode === "reset" ? t("auth.resetPassword") : t("auth.welcome");
  const subtitle = mode === "signup"
    ? t("auth.signUpPrompt")
    : mode === "reset"
      ? step === "form" ? t("auth.resetPrompt") : t("auth.resetCodePrompt")
      : demo ? t("auth.demoSignIn", { password: demo.password }) : t("auth.signInPrompt");

  return (
    <div className="kl-auth">
      <button
        type="button"
        onClick={toggleLanguage}
        className="kl-auth-lang notranslate"
        aria-label={language === "ta" ? t("language.switchToEnglish") : t("language.switchToTamil")}
        translate="no"
      >
        <Languages size={13} />
        {language === "ta" ? "English" : "தமிழ்"}
      </button>

      <AuthHero />

      <main className="kl-auth-panel">
      <div className="kl-auth-card">
        <div className="kl-auth-card-head">
          <div className="kl-auth-mark" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
          <p className="kl-auth-eyebrow">{t("auth.formEyebrow")}</p>
          <h1 className="kl-auth-card-title">{title}</h1>
          <p className="kl-auth-card-sub">{subtitle}</p>
        </div>

        {step === "form" && !demo && mode !== "reset" && renderModeTabs()}

        {step === "form" && (
          <form key={`form-${mode}`} onSubmit={handleSubmitForm} className="kl-step space-y-4">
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
              value={demo?.mobileNumber ?? mobileNumber}
              readOnly={Boolean(demo)}
              error={mobileError}
              submitted={submitted}
              onChange={(event) => setMobileNumber(event.currentTarget.value.replace(/\D/g, "").slice(0, 10))}
              onBlur={() => setMobileNumber(normalizedMobile)}
              placeholder={t("auth.mobilePlaceholder")}
              autoComplete={mode === "signin" ? "username" : "tel"}
              leftIcon={<Phone size={13} />}
            />

            {mode === "signin" && (
              <div>
                <ValidatedField
                  label={t("auth.password")}
                  type={showPassword ? "text" : "password"}
                  value={password}
                  error={passwordError}
                  submitted={submitted}
                  onChange={(event) => setPassword(event.currentTarget.value)}
                  autoComplete="current-password"
                  leftIcon={<Lock size={13} />}
                  trailing={passwordToggle}
                />
                {!demo && (
                  <div className="mt-1.5 text-right">
                    <button type="button" onClick={() => switchMode("reset")} className="text-xs font-semibold text-accent hover:underline">
                      {t("auth.forgotPassword")}
                    </button>
                  </div>
                )}
              </div>
            )}

            {mode === "signup" && newPasswordFields}

            {notice && <p className="kl-auth-notice">{notice}</p>}
            {error && <p key={error} className="kl-auth-error kl-shake" role="alert">{error}</p>}

            <button type="submit" disabled={loading || !formValid} className="kl-auth-submit">
              {submitLabel(mode === "signin" ? t("auth.signIn") : mode === "reset" ? t("auth.sendCode") : t("auth.continue"))}
            </button>

            {mode === "reset" && (
              <div className="text-center text-xs">
                <button type="button" onClick={() => switchMode("signin")} className="text-foreground-secondary/60 hover:text-accent">
                  {t("auth.backToSignIn")}
                </button>
              </div>
            )}
          </form>
        )}

        {step === "otp" && (
          <form key={`otp-${mode}`} onSubmit={handleVerifyOtp} className="kl-step space-y-4">
            <div className="flex items-center gap-2 rounded-md border border-border bg-surface px-3 py-2 text-xs text-foreground-secondary">
              <MessageCircle size={13} />
              <span className="truncate">WhatsApp OTP · {normalizedMobile}</span>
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

            {mode === "reset" && newPasswordFields}

            {notice && <p className="kl-auth-notice">{notice}</p>}
            {error && <p key={error} className="kl-auth-error kl-shake" role="alert">{error}</p>}

            <button type="submit" disabled={loading || !otpFormValid} className="kl-auth-submit">
              {submitLabel(mode === "signup" ? t("auth.verifyAndCreate") : t("auth.setPasswordAndSignIn"))}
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
      </main>
    </div>
  );
}

const HERO_SLIDES = ["rain", "election", "cricket", "train", "farm"] as const;
const HERO_FEATURES = [
  { key: "auth.featureThirtySeconds", Icon: Headphones },
  { key: "auth.featureBilingual", Icon: Languages },
  { key: "auth.featureSources", Icon: Newspaper },
  { key: "auth.featureIllustrated", Icon: ImageIcon },
] as const;

/** Brand side of the sign-in screen: what Kural is, shown as a playing voice bulletin. */
function AuthHero() {
  const { t, category } = useLanguage();
  const categories = TAMIL_NADU_NEWS_CATEGORIES.map((value) => category(value));

  return (
    <aside className="kl-auth-hero">
      <div className="kl-auth-hero-inner">
        <div className="kl-auth-brand">
          <span className="kl-auth-logo" lang="ta" aria-hidden="true">கு</span>
          <span>
            <strong>KURAL</strong>
            <em>{t("app.tagline")}</em>
          </span>
        </div>

        <p className="kl-auth-eyebrow kl-rise" style={{ "--d": 1 } as CSSProperties}>{t("auth.heroEyebrow")}</p>
        <h2 className="kl-auth-hero-title kl-rise" style={{ "--d": 2 } as CSSProperties}>{t("auth.heroTitle")}</h2>
        <p className="kl-auth-hero-sub kl-rise" style={{ "--d": 3 } as CSSProperties}>{t("auth.heroSubtitle")}</p>

        <div className="kl-auth-player kl-rise" style={{ "--d": 4 } as CSSProperties} aria-hidden="true">
          <div className="kl-auth-player-art kl-slideshow">
            {HERO_SLIDES.map((key, index) => (
              <div key={key} className="kl-slide" style={{ "--i": index } as CSSProperties}>
                <img src={illustrationUrl(key)} alt="" draggable={false} />
              </div>
            ))}
          </div>
          <div className="kl-auth-player-body">
            <span className="kl-auth-player-chip">
              <span className="kl-eq">
                <span />
                <span />
                <span />
              </span>
              {t("auth.demoNowPlaying")}
            </span>
            <p className="kl-auth-player-headline">{t("auth.demoHeadline")}</p>
            <div className="kl-auth-player-progress">
              <span />
            </div>
            <div className="kl-auth-player-times">
              <span>0:00</span>
              <span>{NEWS_NARRATION_DURATION_LABEL}</span>
            </div>
          </div>
        </div>

        <ul className="kl-auth-features">
          {HERO_FEATURES.map(({ key, Icon }, index) => (
            <li key={key} className="kl-rise" style={{ "--d": 5 + index } as CSSProperties}>
              <span className="kl-auth-feature-icon">
                <Icon size={15} />
              </span>
              {t(key)}
            </li>
          ))}
        </ul>
      </div>

      <div className="kl-auth-ticker" aria-hidden="true">
        <div className="kl-auth-ticker-track">
          {[...categories, ...categories].map((label, index) => (
            <span key={`${label}-${index}`}>{label}</span>
          ))}
        </div>
      </div>
    </aside>
  );
}
